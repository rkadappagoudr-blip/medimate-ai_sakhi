// ============================================
// MediMate AI — Real Web Search & Webpage Summarization Tools
// Uses DuckDuckGo Instant Answer, Wikipedia REST API, PubMed E-utilities,
// and SSRF-protected HTTPS webpage extraction. Never invents search results.
// ============================================

export interface WebSearchResultItem {
  title: string;
  snippet: string;
  url: string;
  source: 'pubmed' | 'wikipedia' | 'duckduckgo';
}

export interface SearchWebOutcome {
  ok: boolean;
  query: string;
  results: WebSearchResultItem[];
  error?: string;
}

function isBlockedPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return (
    host === 'localhost' ||
    host.startsWith('127.') ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    host.startsWith('169.254.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local')
  );
}

async function fetchJson(url: string, timeoutMs = 6000): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'MediMate-Sakhi-AI/1.0' },
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

export async function searchWebInformation(queryText: string): Promise<SearchWebOutcome> {
  const q = (queryText || '').trim();
  if (!q) {
    return { ok: false, query: q, results: [], error: 'Search query cannot be empty.' };
  }

  const results: WebSearchResultItem[] = [];
  const errors: string[] = [];

  // 1. PubMed for medical / medicine / clinical research topics
  if (/\b(research|study|medicine|drug|symptom|disease|treatment|therapy|medical|health|diabetes|cardio|fever|infection|vitamin|tablet)\b/i.test(q)) {
    try {
      const esearchUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&term=${encodeURIComponent(
        q
      )}&retmode=json&retmax=3`;
      const es = await fetchJson(esearchUrl);
      const ids: string[] = es?.esearchresult?.idlist || [];
      if (ids.length > 0) {
        const esumUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&id=${ids.join(
          ','
        )}&retmode=json`;
        const sumData = await fetchJson(esumUrl);
        for (const id of ids) {
          const item = sumData?.result?.[id];
          if (item?.title) {
            results.push({
              title: item.title,
              snippet: `${item.fulljournalname || 'PubMed'} (${item.pubdate || 'Recent'})`,
              url: `https://pubmed.ncbi.nlm.nih.gov/${id}/`,
              source: 'pubmed',
            });
          }
        }
      }
    } catch (err: any) {
      errors.push(`PubMed: ${err?.message || 'unreachable'}`);
    }
  }

  // 2. Wikipedia OpenSearch + Summary
  try {
    const wikiUrl = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
      q.replace(/\s+/g, '_')
    )}`;
    const w = await fetchJson(wikiUrl);
    if (w?.extract && w?.content_urls?.desktop?.page) {
      results.push({
        title: w.title || q,
        snippet: String(w.extract).slice(0, 420),
        url: w.content_urls.desktop.page,
        source: 'wikipedia',
      });
    }
  } catch (err: any) {
    errors.push(`Wikipedia: ${err?.message || 'unreachable'}`);
  }

  // 3. DuckDuckGo Instant Answer API
  if (results.length < 2) {
    try {
      const ddgUrl = `https://api.duckduckgo.com/?q=${encodeURIComponent(q)}&format=json&no_html=1&skip_disambig=1`;
      const ddg = await fetchJson(ddgUrl);
      if (ddg?.AbstractText && ddg?.AbstractURL) {
        results.push({
          title: ddg.Heading || q,
          snippet: String(ddg.AbstractText).slice(0, 420),
          url: ddg.AbstractURL,
          source: 'duckduckgo',
        });
      }
    } catch (err: any) {
      errors.push(`DuckDuckGo: ${err?.message || 'unreachable'}`);
    }
  }

  if (results.length === 0) {
    return {
      ok: false,
      query: q,
      results: [],
      error: `Live external search services could not be reached right now (${errors.join('; ') || 'no matches'}). Check internet connectivity or retry.`,
    };
  }

  return { ok: true, query: q, results: results.slice(0, 5) };
}

export async function summarizePublicWebpage(rawUrl: string): Promise<{
  ok: boolean;
  url?: string;
  title?: string;
  summary?: string;
  error?: string;
}> {
  let parsed: URL;
  try {
    const normalized = /^https?:\/\//i.test(rawUrl.trim()) ? rawUrl.trim() : `https://${rawUrl.trim()}`;
    parsed = new URL(normalized);
  } catch {
    return { ok: false, error: 'Please provide a valid HTTPS website URL to summarize.' };
  }

  if (parsed.protocol !== 'https:' || isBlockedPrivateHost(parsed.hostname)) {
    return { ok: false, error: 'Only public HTTPS webpages can be fetched and summarized safely.' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch(parsed.toString(), {
      headers: { 'User-Agent': 'MediMate-Sakhi-AI/1.0' },
      signal: controller.signal,
    });
    if (!res.ok) {
      return { ok: false, error: `Webpage returned HTTP ${res.status}.` };
    }
    const html = await res.text();
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = (titleMatch?.[1] || parsed.hostname).replace(/\s+/g, ' ').trim();

    const stripped = html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/\s+/g, ' ')
      .trim();

    if (!stripped || stripped.length < 40) {
      return { ok: false, error: 'The webpage contained no readable text content to summarize.' };
    }

    return {
      ok: true,
      url: parsed.toString(),
      title,
      summary: stripped.slice(0, 700) + (stripped.length > 700 ? '...' : ''),
    };
  } catch (err: any) {
    return {
      ok: false,
      error: `Unable to fetch "${parsed.hostname}": ${err?.message || 'network unavailable'}.`,
    };
  } finally {
    clearTimeout(timer);
  }
}
