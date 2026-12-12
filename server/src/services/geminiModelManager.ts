// ============================================
// MediMate AI — Centralized Dynamic Gemini Model Manager
// Discovers available Gemini models from Google's official Model Listing API,
// filters by supportedGenerationMethods and task compatibility, caches & refreshes
// availability, ranks by task requirements/latency/cost/reliability, and
// performs bounded automatic fallback on 404, quota (429), or transient errors.
// ============================================

import '../config/env.js';

export type GeminiTaskType =
  | 'chat'
  | 'agent_tools'
  | 'report_summary'
  | 'vision_ocr'
  | 'audio_transcription';

export interface DiscoveredGeminiModel {
  id: string;
  name: string;
  displayName?: string;
  description?: string;
  supportedGenerationMethods: string[];
  inputTokenLimit?: number;
  outputTokenLimit?: number;
}

export interface GeminiAttemptOutcome<T> {
  ok: boolean;
  data?: T;
  httpStatus?: number;
  errorMessage?: string;
  retryable?: boolean;
  unsupportedModel?: boolean;
}

export interface GeminiExecutionResult<T> {
  ok: boolean;
  data?: T;
  modelUsed?: string;
  attempts: Array<{ model: string; status?: number; error?: string }>;
}

interface ModelCooldownState {
  until: number;
  reason: string;
  status?: number;
  failures: number;
}

interface ModelCatalogCache {
  models: DiscoveredGeminiModel[];
  fetchedAt: number;
}

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';

let catalogCache: ModelCatalogCache | null = null;
let inFlightDiscovery: Promise<DiscoveredGeminiModel[]> | null = null;
const cooldownMap = new Map<string, ModelCooldownState>();
let lastSuccessfulModel: string | null = null;
let lastDiscoveryError: string | null = null;
const recentSwitches: Array<{ from: string; to: string; reason: string; at: string }> = [];

type CatalogFetcher = (apiKey: string, timeoutMs: number) => Promise<DiscoveredGeminiModel[]>;
let customCatalogFetcher: CatalogFetcher | null = null;

function clampInt(raw: string | undefined, fallback: number, min: number, max: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

export function getGeminiRuntimeConfig() {
  return {
    apiKey: (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '').trim(),
    timeoutMs: clampInt(process.env.GEMINI_TIMEOUT_MS, 12000, 2000, 60000),
    audioTimeoutMs: clampInt(process.env.GEMINI_AUDIO_TIMEOUT_MS, 10000, 2000, 60000),
    maxOutputTokens: clampInt(process.env.GEMINI_MAX_OUTPUT_TOKENS, 2048, 128, 8192),
    maxFallbackAttempts: clampInt(process.env.GEMINI_MAX_FALLBACK_ATTEMPTS, 4, 1, 6),
    cacheTtlMs: clampInt(process.env.GEMINI_MODEL_CACHE_TTL_MS, 15 * 60 * 1000, 10_000, 24 * 60 * 60 * 1000),
    transientCooldownMs: clampInt(process.env.GEMINI_MODEL_COOLDOWN_MS, 2 * 60 * 1000, 5_000, 60 * 60 * 1000),
    unavailableCooldownMs: clampInt(process.env.GEMINI_UNAVAILABLE_COOLDOWN_MS, 60 * 60 * 1000, 60_000, 24 * 60 * 60 * 1000),
  };
}

export function normalizeModelId(raw: string): string {
  return (raw || '').trim().replace(/^models\//i, '');
}

function getConfiguredPreferencesForTask(task: GeminiTaskType): string[] {
  const taskEnvMap: Record<GeminiTaskType, string | undefined> = {
    chat: process.env.GEMINI_MODEL_CHAT,
    agent_tools: process.env.GEMINI_MODEL_TOOLS,
    report_summary: process.env.GEMINI_MODEL_SUMMARY,
    vision_ocr: process.env.GEMINI_MODEL_OCR,
    audio_transcription: process.env.GEMINI_MODEL_AUDIO,
  };

  const candidates: string[] = [];
  const pushIfExplicit = (val: string | undefined) => {
    const clean = normalizeModelId(val || '');
    if (!clean || clean.toLowerCase() === 'auto' || clean.toLowerCase() === 'dynamic') return;
    if (!candidates.includes(clean)) candidates.push(clean);
  };

  pushIfExplicit(taskEnvMap[task]);
  pushIfExplicit(process.env.GEMINI_MODEL);
  pushIfExplicit(process.env.AI_MODEL);

  const listRaw = (process.env.GEMINI_MODEL_PREFERENCES || '').trim();
  if (listRaw) {
    for (const item of listRaw.split(',')) {
      pushIfExplicit(item);
    }
  }

  return candidates;
}

/**
 * Determine whether a discovered model is compatible with the requested MediMate task.
 */
export function isModelCompatibleWithTask(
  model: Pick<DiscoveredGeminiModel, 'id' | 'supportedGenerationMethods'>,
  task: GeminiTaskType
): boolean {
  const id = normalizeModelId(model.id).toLowerCase();
  if (!id) return false;

  // Must support generateContent
  if (
    Array.isArray(model.supportedGenerationMethods) &&
    model.supportedGenerationMethods.length > 0 &&
    !model.supportedGenerationMethods.includes('generateContent')
  ) {
    return false;
  }

  // Exclude incompatible specialized families
  if (/^gemma-/i.test(id)) return false;
  if (/(-tts\b|preview-tts|embedding|aqa\b|imagen|veo|lyria|robotics|computer-use|deep-research)/i.test(id)) {
    return false;
  }
  if (/(-image\b|image-preview|nano-banana)/i.test(id)) {
    return false;
  }

  // Dedicated transcription models are only compatible with audio_transcription
  const isTranscribeOnly = /-transcribe\b/i.test(id);
  if (isTranscribeOnly && task !== 'audio_transcription') {
    return false;
  }

  // Custom-tools variants are reserved for agent_tools
  if (/-customtools\b/i.test(id) && task !== 'agent_tools') {
    return false;
  }

  return true;
}

function parseVersionScore(id: string): number {
  // Extract semantic generation numbers dynamically, e.g. gemini-3.5-flash-lite -> 3.5
  const m = id.match(/gemini-(\d+(?:\.\d+)?)/i);
  if (m) {
    const v = parseFloat(m[1]);
    if (Number.isFinite(v)) return v;
  }
  if (/latest$/i.test(id)) return 3.2;
  return 1.0;
}

function scoreModelForTask(
  model: DiscoveredGeminiModel,
  task: GeminiTaskType,
  configuredPrefs: string[]
): number {
  const id = normalizeModelId(model.id).toLowerCase();
  let score = 0;

  // 1. Explicit user configuration priority
  const prefIdx = configuredPrefs.findIndex(p => p.toLowerCase() === id);
  if (prefIdx !== -1) {
    score += 5000 - prefIdx * 200;
  }

  // 2. Generation recency (prefers newer active generations dynamically without overriding fast/cost-effective tiers within same generation)
  score += parseVersionScore(id) * 100;

  // 3. Task-specific latency / cost / capability profile
  const isFlashLite = /flash-lite/i.test(id);
  const isFlash = /flash/i.test(id) && !isFlashLite;
  const isPro = /\bpro\b/i.test(id);
  const isTranscribe = /transcribe/i.test(id);
  const isPreviewOrExp = /(preview|exp|experimental|customtools|omni)/i.test(id);
  const isLatestAlias = /-latest$/i.test(id);

  if (task === 'audio_transcription') {
    if (isTranscribe) score += 320;
    else if (isFlashLite) score += 265;
    else if (isFlash) score += 215;
    else if (isPro) score += 80;
  } else if (task === 'agent_tools') {
    if (isFlashLite) score += 265;
    else if (isFlash) score += 225;
    else if (isPro) score += 120;
  } else {
    // chat, report_summary, vision_ocr -> optimize latency & cost first, then quality
    if (isFlashLite) score += 265;
    else if (isFlash) score += 215;
    else if (isPro) score += 100;
  }

  // Prefer GA/stable models over preview/experimental
  if (isPreviewOrExp) score -= 90;
  // Slightly prefer explicit versioned model IDs over generic -latest alias when scores tie
  if (isLatestAlias) score -= 25;

  // Prefer previously proven working model for consistency
  if (lastSuccessfulModel && lastSuccessfulModel.toLowerCase() === id) {
    score += 40;
  }

  return score;
}

async function fetchModelsFromGoogleApi(apiKey: string, timeoutMs: number): Promise<DiscoveredGeminiModel[]> {
  const discovered: DiscoveredGeminiModel[] = [];
  let pageToken: string | undefined;

  for (let page = 0; page < 3; page++) {
    const params = new URLSearchParams({ key: apiKey, pageSize: '100' });
    if (pageToken) params.set('pageToken', pageToken);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.min(timeoutMs, 7000));
    try {
      const res = await fetch(`${GEMINI_API_BASE}/models?${params.toString()}`, {
        method: 'GET',
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`Model listing HTTP ${res.status}`);
      }
      const data: any = await res.json();
      const rawModels: any[] = Array.isArray(data?.models) ? data.models : [];
      for (const m of rawModels) {
        const name = String(m?.name || '');
        const id = normalizeModelId(name);
        if (!id) continue;
        discovered.push({
          id,
          name,
          displayName: m?.displayName ? String(m.displayName) : undefined,
          description: m?.description ? String(m.description) : undefined,
          supportedGenerationMethods: Array.isArray(m?.supportedGenerationMethods)
            ? m.supportedGenerationMethods.map((s: any) => String(s))
            : [],
          inputTokenLimit: typeof m?.inputTokenLimit === 'number' ? m.inputTokenLimit : undefined,
          outputTokenLimit: typeof m?.outputTokenLimit === 'number' ? m.outputTokenLimit : undefined,
        });
      }

      pageToken = typeof data?.nextPageToken === 'string' && data.nextPageToken ? data.nextPageToken : undefined;
      if (!pageToken) break;
    } finally {
      clearTimeout(timer);
    }
  }

  return discovered;
}

/**
 * Refresh and return the cached catalog of available Gemini models from Google's Model Listing API.
 */
export async function discoverAvailableModels(forceRefresh = false): Promise<DiscoveredGeminiModel[]> {
  const cfg = getGeminiRuntimeConfig();
  if (!cfg.apiKey) return [];

  const now = Date.now();
  if (!forceRefresh && catalogCache && now - catalogCache.fetchedAt < cfg.cacheTtlMs) {
    return catalogCache.models;
  }

  if (inFlightDiscovery) {
    return inFlightDiscovery;
  }

  inFlightDiscovery = (async () => {
    try {
      const fetcher = customCatalogFetcher || fetchModelsFromGoogleApi;
      const models = await fetcher(cfg.apiKey, cfg.timeoutMs);
      if (models.length > 0) {
        catalogCache = { models, fetchedAt: Date.now() };
        lastDiscoveryError = null;
        return models;
      }
      return catalogCache?.models || [];
    } catch (err: any) {
      lastDiscoveryError = err?.message || 'Model discovery failed';
      console.warn(`[GeminiModelManager] Model discovery failed: ${lastDiscoveryError}`);
      return catalogCache?.models || [];
    } finally {
      inFlightDiscovery = null;
    }
  })();

  return inFlightDiscovery;
}

function isModelInCooldown(modelId: string): boolean {
  const entry = cooldownMap.get(normalizeModelId(modelId).toLowerCase());
  if (!entry) return false;
  if (Date.now() >= entry.until) {
    cooldownMap.delete(normalizeModelId(modelId).toLowerCase());
    return false;
  }
  return true;
}

export function markModelUnavailable(
  modelId: string,
  reason: string,
  options: { httpStatus?: number; permanentOrDeprecated?: boolean } = {}
): void {
  const key = normalizeModelId(modelId).toLowerCase();
  if (!key) return;
  const cfg = getGeminiRuntimeConfig();
  const prev = cooldownMap.get(key);
  const failures = (prev?.failures || 0) + 1;
  const duration = options.permanentOrDeprecated
    ? cfg.unavailableCooldownMs
    : Math.min(cfg.unavailableCooldownMs, cfg.transientCooldownMs * Math.min(4, failures));

  cooldownMap.set(key, {
    until: Date.now() + duration,
    reason,
    status: options.httpStatus,
    failures,
  });
}

/**
 * Return an ordered list of compatible candidate models for the given task,
 * honoring configurable preferences, capability checks, and cooldown exclusions.
 */
export async function getRankedCandidateModels(
  task: GeminiTaskType = 'chat',
  options: { forceRefresh?: boolean } = {}
): Promise<string[]> {
  const cfg = getGeminiRuntimeConfig();
  if (!cfg.apiKey) return [];

  const configuredPrefs = getConfiguredPreferencesForTask(task);
  const discovered = await discoverAvailableModels(options.forceRefresh);

  const compatibleDiscovered = discovered.filter(m => isModelCompatibleWithTask(m, task));

  // Build candidate map keyed by lowercase ID
  const candidateMap = new Map<string, DiscoveredGeminiModel>();
  for (const m of compatibleDiscovered) {
    candidateMap.set(m.id.toLowerCase(), m);
  }

  // If discovery temporarily returned empty (e.g., offline), seed from explicit env preferences only
  if (candidateMap.size === 0) {
    for (const pref of configuredPrefs) {
      const synthetic: DiscoveredGeminiModel = {
        id: pref,
        name: `models/${pref}`,
        supportedGenerationMethods: ['generateContent'],
      };
      if (isModelCompatibleWithTask(synthetic, task)) {
        candidateMap.set(pref.toLowerCase(), synthetic);
      }
    }
  }

  // Exclude models currently in cooldown (unless everything is in cooldown, then include least-recently-failed)
  const allCandidates = Array.from(candidateMap.values());
  const healthy = allCandidates.filter(m => !isModelInCooldown(m.id));
  const pool = healthy.length > 0 ? healthy : allCandidates;

  const ranked = pool
    .sort((a, b) => scoreModelForTask(b, task, configuredPrefs) - scoreModelForTask(a, task, configuredPrefs))
    .map(m => m.id);

  // If user configured an explicit preference that wasn't in catalog yet (e.g., custom preview) and not in cooldown, ensure it can be tried first
  const ordered: string[] = [];
  for (const pref of configuredPrefs) {
    const lowerPref = pref.toLowerCase();
    const inPool = ranked.find(r => r.toLowerCase() === lowerPref);
    if (inPool && !ordered.includes(inPool)) {
      ordered.push(inPool);
    } else if (!inPool && !isModelInCooldown(pref) && isModelCompatibleWithTask({ id: pref, supportedGenerationMethods: ['generateContent'] }, task)) {
      ordered.push(pref);
    }
  }
  for (const r of ranked) {
    if (!ordered.some(o => o.toLowerCase() === r.toLowerCase())) {
      ordered.push(r);
    }
  }

  return ordered;
}

/**
 * Select the single best currently available model for a task.
 */
export async function selectBestGeminiModel(task: GeminiTaskType = 'chat'): Promise<string | null> {
  const candidates = await getRankedCandidateModels(task);
  return candidates[0] || null;
}

/**
 * Synchronous best-effort accessor for status displays & non-async callers.
 * Never hardcodes a permanent model ID.
 */
export function getPreferredModelSync(task: GeminiTaskType = 'chat'): string {
  const prefs = getConfiguredPreferencesForTask(task);
  const healthyPref = prefs.find(p => !isModelInCooldown(p));
  if (healthyPref) return healthyPref;

  if (lastSuccessfulModel && !isModelInCooldown(lastSuccessfulModel)) {
    return lastSuccessfulModel;
  }

  if (catalogCache && catalogCache.models.length > 0) {
    const compatible = catalogCache.models.filter(
      m => isModelCompatibleWithTask(m, task) && !isModelInCooldown(m.id)
    );
    if (compatible.length > 0) {
      compatible.sort((a, b) => scoreModelForTask(b, task, prefs) - scoreModelForTask(a, task, prefs));
      return compatible[0].id;
    }
  }

  return prefs[0] || 'auto-discovered';
}

export function shouldUseThinkingConfig(modelId: string): boolean {
  const id = normalizeModelId(modelId).toLowerCase();
  return id.startsWith('gemini-2.5') && !id.includes('tts') && !id.includes('image');
}

/**
 * Execute a Gemini API call with bounded automatic model fallback across compatible models.
 * Avoids infinite retries and model switching loops via a visited Set and maxFallbackAttempts cap.
 */
export async function executeGeminiWithFallback<T>(
  task: GeminiTaskType,
  executor: (modelId: string) => Promise<GeminiAttemptOutcome<T>>
): Promise<GeminiExecutionResult<T>> {
  const cfg = getGeminiRuntimeConfig();
  const attempts: Array<{ model: string; status?: number; error?: string }> = [];
  if (!cfg.apiKey) {
    return { ok: false, attempts };
  }

  const candidates = await getRankedCandidateModels(task);
  if (candidates.length === 0) {
    return { ok: false, attempts };
  }

  const tried = new Set<string>();
  const maxAttempts = Math.min(candidates.length, cfg.maxFallbackAttempts);
  let lastFailedModel: string | null = null;
  let lastFailReason = '';

  for (let i = 0; i < candidates.length && tried.size < maxAttempts; i++) {
    const modelId = candidates[i];
    const key = modelId.toLowerCase();
    if (tried.has(key)) continue;
    tried.add(key);

    if (lastFailedModel) {
      console.warn(
        `[GeminiModelManager] Switching ${task} model from "${lastFailedModel}" to "${modelId}" (reason: ${lastFailReason})`
      );
      recentSwitches.unshift({
        from: lastFailedModel,
        to: modelId,
        reason: lastFailReason,
        at: new Date().toISOString(),
      });
      if (recentSwitches.length > 20) recentSwitches.pop();
    }

    try {
      const outcome = await executor(modelId);
      if (outcome.ok && outcome.data !== undefined) {
        lastSuccessfulModel = modelId;
        return {
          ok: true,
          data: outcome.data,
          modelUsed: modelId,
          attempts,
        };
      }

      const status = outcome.httpStatus;
      const errMsg = outcome.errorMessage || `HTTP ${status || 'error'}`;
      attempts.push({ model: modelId, status, error: errMsg });

      const is404 = status === 404 || outcome.unsupportedModel || /no longer available|not found|not supported/i.test(errMsg);
      const isQuotaOrTransient =
        status === 429 ||
        status === 500 ||
        status === 502 ||
        status === 503 ||
        status === 504 ||
        Boolean(outcome.retryable);

      if (is404 || isQuotaOrTransient) {
        markModelUnavailable(modelId, errMsg, {
          httpStatus: status,
          permanentOrDeprecated: is404,
        });
        console.warn(`[GeminiModelManager] Model "${modelId}" failed for ${task} (${errMsg}).`);
        lastFailedModel = modelId;
        lastFailReason = errMsg.slice(0, 120);
        continue;
      }

      // Non-retryable client payload issue (e.g. 400 malformed request unrelated to model)
      console.warn(`[GeminiModelManager] Non-retryable error on "${modelId}" (${errMsg}).`);
      break;
    } catch (err: any) {
      const errMsg = err?.message || 'network/timeout';
      attempts.push({ model: modelId, error: errMsg });
      markModelUnavailable(modelId, errMsg, { permanentOrDeprecated: false });
      console.warn(`[GeminiModelManager] Exception on "${modelId}" for ${task}: ${errMsg}`);
      lastFailedModel = modelId;
      lastFailReason = errMsg.slice(0, 120);
    }
  }

  return { ok: false, attempts };
}

export async function getModelManagerStatus(task: GeminiTaskType = 'chat') {
  const cfg = getGeminiRuntimeConfig();
  const discovered = cfg.apiKey ? await discoverAvailableModels(false) : [];
  const candidates = cfg.apiKey ? await getRankedCandidateModels(task) : [];
  const activeCooldowns = Array.from(cooldownMap.entries())
    .filter(([, v]) => Date.now() < v.until)
    .map(([model, v]) => ({
      model,
      reason: v.reason,
      status: v.status,
      retryAfterSeconds: Math.max(1, Math.round((v.until - Date.now()) / 1000)),
    }));

  return {
    configured: Boolean(cfg.apiKey),
    activeModel: candidates[0] || getPreferredModelSync(task),
    candidateModels: candidates.slice(0, 6),
    discoveredCount: discovered.length,
    compatibleChatCount: discovered.filter(m => isModelCompatibleWithTask(m, 'chat')).length,
    lastSuccessfulModel,
    lastDiscoveryError,
    activeCooldowns,
    recentSwitches: recentSwitches.slice(0, 5),
    cacheAgeSeconds: catalogCache ? Math.round((Date.now() - catalogCache.fetchedAt) / 1000) : null,
  };
}

// Testing helpers
export function setCatalogFetcherForTesting(fetcher: CatalogFetcher | null): void {
  customCatalogFetcher = fetcher;
}

export function resetModelManagerForTesting(): void {
  catalogCache = null;
  inFlightDiscovery = null;
  cooldownMap.clear();
  lastSuccessfulModel = null;
  lastDiscoveryError = null;
  recentSwitches.length = 0;
  customCatalogFetcher = null;
}
