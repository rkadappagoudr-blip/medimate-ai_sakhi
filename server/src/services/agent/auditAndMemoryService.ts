// ============================================
// MediMate AI — Sakhi Persistent Session, Long-Term Memory & Audit Log Service
// Stores multi-turn conversation history, task state, consented memory,
// and verifiable audit logs in SQLite.
// ============================================

import { v4 as uuidv4 } from 'uuid';
import { execute, query, queryOne } from '../../db/helpers.js';
import type { AgentAuditRecord, AgentTaskPlan } from '../../../../shared/types.js';

export function recordAuditLog(
  userId: string | undefined,
  action: string,
  resourceType?: string,
  resourceId?: string,
  details?: Record<string, any> | string,
  ipAddress?: string
): string {
  const id = uuidv4();
  const detailStr =
    typeof details === 'string'
      ? details
      : details
      ? JSON.stringify(details)
      : null;

  try {
    execute(
      `INSERT INTO audit_logs (id, user_id, action, resource_type, resource_id, details, ip_address)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, userId || null, action, resourceType || null, resourceId || null, detailStr, ipAddress || null]
    );
  } catch (err) {
    console.warn('[AuditLog] Failed to persist audit log:', err);
  }
  return id;
}

export function getAuditLogsForUser(userId: string, limit = 25): AgentAuditRecord[] {
  const rows = query(
    `SELECT id, action, resource_type, resource_id, details, created_at
     FROM audit_logs
     WHERE user_id = ?
     ORDER BY created_at DESC
     LIMIT ?`,
    [userId, limit]
  );
  return rows.map(r => ({
    id: r.id,
    action: r.action,
    resourceType: r.resource_type || undefined,
    resourceId: r.resource_id || undefined,
    details: r.details || undefined,
    createdAt: r.created_at,
  }));
}

export interface SakhiAttachmentMeta {
  documentId?: string;
  reportId?: string;
  fileName: string;
  mimeType: string;
  fileSize?: number;
}

export interface SakhiSessionSummary {
  id: string;
  title: string;
  summary: string;
  messageCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface PersistedSakhiSession {
  id: string;
  userId: string;
  title: string;
  summary: string;
  taskState: Record<string, any>;
  sessionMemory: Record<string, any>;
  messages: Array<{
    id: string;
    sender: 'user' | 'sakhi';
    text: string;
    taskPlan?: AgentTaskPlan;
    toolsUsed?: string[];
    attachment?: SakhiAttachmentMeta;
    createdAt: string;
  }>;
}

export function listSakhiSessions(userId: string): SakhiSessionSummary[] {
  const rows = query(
    `SELECT
       s.id,
       s.title,
       s.summary,
       s.created_at,
       s.updated_at,
       (SELECT COUNT(*) FROM sakhi_messages m WHERE m.session_id = s.id) as message_count
     FROM sakhi_sessions s
     WHERE s.user_id = ?
     ORDER BY s.updated_at DESC, s.created_at DESC`,
    [userId]
  );

  return rows.map(r => ({
    id: r.id,
    title: r.title || 'Sakhi Conversation',
    summary: r.summary || '',
    messageCount: Number(r.message_count || 0),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

export function deleteSakhiSession(userId: string, sessionId: string): boolean {
  const existing = queryOne('SELECT id FROM sakhi_sessions WHERE id = ? AND user_id = ?', [sessionId, userId]);
  if (!existing) return false;
  execute('DELETE FROM sakhi_messages WHERE session_id = ? AND user_id = ?', [sessionId, userId]);
  execute('DELETE FROM sakhi_sessions WHERE id = ? AND user_id = ?', [sessionId, userId]);
  return true;
}

export function loadOrCreateSakhiSession(userId: string, sessionId?: string): PersistedSakhiSession {
  let row: any = null;
  if (sessionId) {
    row = queryOne('SELECT * FROM sakhi_sessions WHERE id = ? AND user_id = ?', [sessionId, userId]);
  }
  if (!row) {
    row = queryOne(
      'SELECT * FROM sakhi_sessions WHERE user_id = ? ORDER BY updated_at DESC LIMIT 1',
      [userId]
    );
  }

  if (!row) {
    const newId = sessionId || uuidv4();
    execute(
      `INSERT INTO sakhi_sessions (id, user_id, title, summary, task_state_json, session_memory_json)
       VALUES (?, ?, 'Sakhi Assistant Session', '', '{}', '{}')`,
      [newId, userId]
    );
    row = queryOne('SELECT * FROM sakhi_sessions WHERE id = ?', [newId]);
  }

  let taskState: Record<string, any> = {};
  let sessionMemory: Record<string, any> = {};
  try {
    taskState = JSON.parse(row?.task_state_json || '{}');
  } catch {}
  try {
    sessionMemory = JSON.parse(row?.session_memory_json || '{}');
  } catch {}

  const msgRows = query(
    `SELECT id, sender, text, task_plan_json, tools_used_json, attachment_json, created_at
     FROM sakhi_messages
     WHERE session_id = ? AND user_id = ?
     ORDER BY rowid DESC
     LIMIT 80`,
    [row.id, userId]
  ).reverse();

  const messages = msgRows.map(m => {
    let taskPlan: AgentTaskPlan | undefined;
    let toolsUsed: string[] | undefined;
    let attachment: SakhiAttachmentMeta | undefined;
    try {
      if (m.task_plan_json) taskPlan = JSON.parse(m.task_plan_json);
    } catch {}
    try {
      if (m.tools_used_json) toolsUsed = JSON.parse(m.tools_used_json);
    } catch {}
    try {
      if (m.attachment_json) attachment = JSON.parse(m.attachment_json);
    } catch {}
    return {
      id: m.id,
      sender: m.sender as 'user' | 'sakhi',
      text: m.text,
      taskPlan,
      toolsUsed,
      attachment,
      createdAt: m.created_at,
    };
  });

  return {
    id: row.id,
    userId,
    title: row.title || 'Sakhi Assistant Session',
    summary: row.summary || '',
    taskState,
    sessionMemory,
    messages,
  };
}

export function resetSakhiSession(userId: string): PersistedSakhiSession {
  const newId = uuidv4();
  execute(
    `INSERT INTO sakhi_sessions (id, user_id, title, summary, task_state_json, session_memory_json)
     VALUES (?, ?, 'Sakhi Assistant Session', '', '{}', '{}')`,
    [newId, userId]
  );
  return loadOrCreateSakhiSession(userId, newId);
}

export function persistSakhiTurn(params: {
  sessionId: string;
  userId: string;
  userMessage: string;
  sakhiReply: string;
  taskState?: Record<string, any>;
  sessionMemory?: Record<string, any>;
  taskPlan?: AgentTaskPlan;
  toolsUsed?: string[];
  attachment?: SakhiAttachmentMeta;
}): void {
  const { sessionId, userId, userMessage, sakhiReply, taskState, sessionMemory, taskPlan, toolsUsed, attachment } = params;

  try {
    const existing = queryOne('SELECT id, title, summary FROM sakhi_sessions WHERE id = ? AND user_id = ?', [
      sessionId,
      userId,
    ]);
    if (!existing) {
      execute(
        `INSERT INTO sakhi_sessions (id, user_id, title, summary, task_state_json, session_memory_json)
         VALUES (?, ?, 'Sakhi Assistant Session', '', '{}', '{}')`,
        [sessionId, userId]
      );
    }

    execute(
      `INSERT INTO sakhi_messages (id, session_id, user_id, sender, text, attachment_json)
       VALUES (?, ?, ?, 'user', ?, ?)`,
      [uuidv4(), sessionId, userId, userMessage, attachment ? JSON.stringify(attachment) : null]
    );
    execute(
      `INSERT INTO sakhi_messages (id, session_id, user_id, sender, text, task_plan_json, tools_used_json)
       VALUES (?, ?, ?, 'sakhi', ?, ?, ?)`,
      [
        uuidv4(),
        sessionId,
        userId,
        sakhiReply,
        taskPlan ? JSON.stringify(taskPlan) : null,
        toolsUsed && toolsUsed.length > 0 ? JSON.stringify(toolsUsed) : null,
      ]
    );

    const compactSummary = `Last request: ${userMessage.slice(0, 100)}${
      taskPlan?.goal ? ` | Goal: ${taskPlan.goal}` : ''
    }`;

    const shouldSetTitle = !existing?.title || existing.title === 'Sakhi Assistant Session';
    const derivedTitle = shouldSetTitle
      ? (attachment ? `File: ${attachment.fileName}` : userMessage).replace(/\s+/g, ' ').trim().slice(0, 56) ||
        'Sakhi Conversation'
      : existing.title;

    execute(
      `UPDATE sakhi_sessions
       SET title = ?,
           task_state_json = ?,
           session_memory_json = ?,
           summary = ?,
           updated_at = datetime('now')
       WHERE id = ? AND user_id = ?`,
      [
        derivedTitle,
        JSON.stringify(taskState || {}),
        JSON.stringify(sessionMemory || {}),
        compactSummary,
        sessionId,
        userId,
      ]
    );
  } catch (err) {
    console.warn('[SakhiPersistence] Failed to save turn:', err);
  }
}

export function saveUserMemoryWithConsent(
  userId: string,
  memoryKey: string,
  memoryValue: string,
  consentGranted: boolean
): { ok: boolean; error?: string } {
  if (!consentGranted) {
    return { ok: false, error: 'Explicit consent is required to save personal memory.' };
  }
  const cleanKey = memoryKey.trim().toLowerCase().slice(0, 80);
  const cleanVal = memoryValue.trim().slice(0, 1500);
  if (!cleanKey || !cleanVal) {
    return { ok: false, error: 'Memory key and value are required.' };
  }

  const existing = queryOne(
    'SELECT id FROM sakhi_user_memory WHERE user_id = ? AND memory_key = ?',
    [userId, cleanKey]
  );
  if (existing) {
    execute(
      `UPDATE sakhi_user_memory SET memory_value = ?, consent_granted = 1, updated_at = datetime('now') WHERE id = ?`,
      [cleanVal, existing.id]
    );
  } else {
    execute(
      `INSERT INTO sakhi_user_memory (id, user_id, memory_key, memory_value, consent_granted)
       VALUES (?, ?, ?, ?, 1)`,
      [uuidv4(), userId, cleanKey, cleanVal]
    );
  }

  recordAuditLog(userId, 'sakhi_memory_saved', 'sakhi_user_memory', cleanKey, { key: cleanKey });
  return { ok: true };
}

export function getUserMemories(userId: string): Array<{ key: string; value: string; updatedAt: string }> {
  const rows = query(
    'SELECT memory_key, memory_value, updated_at FROM sakhi_user_memory WHERE user_id = ? AND consent_granted = 1 ORDER BY updated_at DESC',
    [userId]
  );
  return rows.map(r => ({
    key: r.memory_key,
    value: r.memory_value,
    updatedAt: r.updated_at,
  }));
}

export function deleteUserMemory(userId: string, memoryKey: string): boolean {
  const existing = queryOne('SELECT id FROM sakhi_user_memory WHERE user_id = ? AND memory_key = ?', [
    userId,
    memoryKey.trim().toLowerCase(),
  ]);
  if (!existing) return false;
  execute('DELETE FROM sakhi_user_memory WHERE id = ?', [existing.id]);
  recordAuditLog(userId, 'sakhi_memory_deleted', 'sakhi_user_memory', memoryKey);
  return true;
}
