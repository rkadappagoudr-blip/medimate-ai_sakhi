// ============================================
// MediMate AI - Sakhi AI Registered Tool Registry
// Strictly allowlisted, Zod-validated, user-scoped tools
// ============================================

import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { query, queryOne, execute } from '../db/helpers.js';

export interface ToolExecutionContext {
  userId?: string;
  activeRole?: string;
  deviceContacts?: Array<{ name: string; phone: string; relation?: string }>;
  sessionMemory?: {
    lastReferencedContact?: { id?: string; name: string; phone: string; relation?: string };
    lastReferencedReport?: { reportId: string; reportName: string; reportDate?: string };
    lastReferencedAppointment?: { id: string; doctorName?: string; date: string; timeSlot: string; status: string };
    lastReferencedReminder?: { id: string; title: string; remindAt: string };
  };
}

export interface ClientActionInstruction {
  type:
    | 'confirm_call'
    | 'confirm_sms'
    | 'confirm_message'
    | 'confirm_open_website'
    | 'navigate_app'
    | 'schedule_reminder_notification'
    | 'cancel_reminder_notification'
    | 'disambiguate_contact'
    | 'set_report_context';
  requiresConfirmation?: boolean;
  label?: string;
  payload: Record<string, any>;
}

export interface ToolExecutionOutput {
  toolName: string;
  ok: boolean;
  result: Record<string, any>;
  clientAction?: ClientActionInstruction;
  memoryPatch?: Record<string, any>;
}

// Strict Route Allowlist
const APP_PAGE_ALLOWLIST: Record<
  string,
  { path: string; label: string; roles: string[] }
> = {
  home: { path: '/patient/dashboard', label: 'Patient Dashboard', roles: ['patient'] },
  dashboard: { path: '/patient/dashboard', label: 'Patient Dashboard', roles: ['patient'] },
  profile: { path: '/patient/profile', label: 'My Profile', roles: ['patient'] },
  documents: { path: '/patient/documents', label: 'Documents', roles: ['patient'] },
  reports: { path: '/patient/reports', label: 'Medical Reports', roles: ['patient'] },
  medical_reports: { path: '/patient/reports', label: 'Medical Reports', roles: ['patient'] },
  medications: { path: '/patient/medications', label: 'Medicines', roles: ['patient'] },
  medicines: { path: '/patient/medications', label: 'Medicines', roles: ['patient'] },
  appointments: { path: '/patient/appointments', label: 'Appointments', roles: ['patient'] },
  consult: { path: '/patient/consult', label: 'Consult a Doctor', roles: ['patient'] },
  consult_doctor: { path: '/patient/consult', label: 'Consult a Doctor', roles: ['patient'] },
  diet: { path: '/patient/diet', label: 'Diet & Nutrition', roles: ['patient'] },
  guardians: { path: '/patient/guardians', label: 'My Guardians', roles: ['patient'] },
  sakhi: { path: '/sakhi', label: 'Sakhi AI Assistant', roles: ['patient', 'guardian', 'doctor'] },
  guardian_home: { path: '/guardian/dashboard', label: 'Guardian Dashboard', roles: ['guardian'] },
  guardian_patients: { path: '/guardian/patients', label: 'Patient Records', roles: ['guardian'] },
  guardian_care: { path: '/guardian/care', label: 'Care Coordination', roles: ['guardian'] },
  guardian_profile: { path: '/guardian/profile', label: 'Guardian Profile', roles: ['guardian'] },
  doctor_home: { path: '/doctor/dashboard', label: 'Doctor Dashboard', roles: ['doctor'] },
  doctor_patients: { path: '/doctor/patients', label: 'Doctor Patient Records', roles: ['doctor'] },
  doctor_consultations: { path: '/doctor/consultations', label: 'Doctor Consultations', roles: ['doctor'] },
  doctor_profile: { path: '/doctor/profile', label: 'Doctor Profile', roles: ['doctor'] },
};

// Known Safe Website Map
const SAFE_WEBSITE_SHORTCUTS: Record<string, string> = {
  google: 'https://www.google.com',
  wikipedia: 'https://en.wikipedia.org',
  youtube: 'https://www.youtube.com',
  who: 'https://www.who.int',
  pubmed: 'https://pubmed.ncbi.nlm.nih.gov',
  medlineplus: 'https://medlineplus.gov',
  webmd: 'https://www.webmd.com',
  mayo: 'https://www.mayoclinic.org',
  mayoclinic: 'https://www.mayoclinic.org',
  mohfw: 'https://www.mohfw.gov.in',
};

function validateSafeHttpsUrl(rawInput: string): { valid: boolean; url?: string; error?: string } {
  const trimmed = (rawInput || '').trim();
  const key = trimmed.toLowerCase().replace(/\s+/g, '');
  if (SAFE_WEBSITE_SHORTCUTS[key]) {
    return { valid: true, url: SAFE_WEBSITE_SHORTCUTS[key] };
  }

  let candidate = trimmed;
  if (!/^https?:\/\//i.test(candidate) && /^[a-z0-9.-]+\.[a-z]{2,}/i.test(candidate)) {
    candidate = `https://${candidate}`;
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:') {
      return { valid: false, error: 'Only secure HTTPS websites can be opened.' };
    }
    const host = parsed.hostname.toLowerCase();
    // Block localhost, loopback, private LAN IPs, link-local
    if (
      host === 'localhost' ||
      host.startsWith('127.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      host === '0.0.0.0' ||
      host.endsWith('.local')
    ) {
      return { valid: false, error: 'Local or private network URLs are not permitted.' };
    }
    return { valid: true, url: parsed.toString() };
  } catch {
    return { valid: false, error: `Could not validate destination "${rawInput}". Specify a valid site name like "Google" or an HTTPS URL.` };
  }
}

function findMatchingContacts(queryText: string, ctx: ToolExecutionContext) {
  const q = (queryText || '').toLowerCase().trim();

  // Pronoun / contextual memory resolution ("him", "her", "that contact", "them")
  if (
    (/^(him|her|them|that\s*contact|that\s*person|same\s*person)$/i.test(q) || !q) &&
    ctx.sessionMemory?.lastReferencedContact
  ) {
    return [ctx.sessionMemory.lastReferencedContact];
  }

  const combined: Array<{ id?: string; name: string; phone: string; relation?: string }> = [];
  if (ctx.userId) {
    const rows = query('SELECT id, name, relation, phone FROM contacts WHERE user_id = ?', [ctx.userId]);
    for (const r of rows) {
      combined.push({ id: r.id, name: r.name, relation: r.relation || '', phone: r.phone });
    }
  }
  if (Array.isArray(ctx.deviceContacts)) {
    for (const dc of ctx.deviceContacts) {
      if (dc.name && dc.phone && !combined.some(c => c.phone === dc.phone)) {
        combined.push({ name: dc.name, phone: dc.phone, relation: dc.relation || 'Device Contact' });
      }
    }
  }

  if (!q) return combined;

  const tokens = q.replace(/\b(my|the|call|message|text|to)\b/gi, '').trim().split(/\s+/).filter(Boolean);
  return combined.filter(c => {
    const hay = `${c.name} ${c.relation || ''}`.toLowerCase();
    return tokens.every(t => hay.includes(t)) || hay.includes(q);
  });
}

// Gemini Function Declarations matching the 10 registered tools
export const SAKHI_TOOL_DECLARATIONS = [
  {
    name: 'call_contact',
    description:
      'Look up an authorized contact by name or relation (e.g. "project guide", "Dr. Sharma", "guardian", "him") and ask user confirmation before launching the phone dialer.',
    parameters: {
      type: 'OBJECT',
      properties: {
        contactQuery: { type: 'STRING', description: 'Name, relation, or phone number of contact to call.' },
      },
      required: ['contactQuery'],
    },
  },
  {
    name: 'prepare_sms',
    description:
      'Prepare an SMS text message for an authorized contact, show recipient and message text for user confirmation, then launch the SMS composer.',
    parameters: {
      type: 'OBJECT',
      properties: {
        recipientQuery: { type: 'STRING', description: 'Recipient name or relation.' },
        messageBody: { type: 'STRING', description: 'Exact message text to prefill.' },
      },
      required: ['recipientQuery', 'messageBody'],
    },
  },
  {
    name: 'prepare_message',
    description:
      'Prepare a WhatsApp or SMS message for a contact and ask user confirmation before opening the messaging app.',
    parameters: {
      type: 'OBJECT',
      properties: {
        recipientQuery: { type: 'STRING', description: 'Recipient name or relation.' },
        messageBody: { type: 'STRING', description: 'Message content to send.' },
        channel: { type: 'STRING', description: 'Preferred channel: whatsapp or sms.' },
      },
      required: ['recipientQuery', 'messageBody'],
    },
  },
  {
    name: 'create_reminder',
    description:
      'Create and persist a scheduled reminder in the database and schedule a notification. Ask user if date or time is unclear.',
    parameters: {
      type: 'OBJECT',
      properties: {
        title: { type: 'STRING', description: 'Short reminder title (e.g. "Study", "Take Metformin").' },
        remindAtIso: {
          type: 'STRING',
          description: 'ISO-8601 date/time string resolved from user request using current server date/time.',
        },
        description: { type: 'STRING', description: 'Optional extra note.' },
        repeatRule: { type: 'STRING', description: 'none, daily, or weekly.' },
      },
      required: ['title', 'remindAtIso'],
    },
  },
  {
    name: 'delete_reminder',
    description: 'Delete an existing reminder for the authenticated user by ID or title match.',
    parameters: {
      type: 'OBJECT',
      properties: {
        reminderId: { type: 'STRING', description: 'Reminder ID if known.' },
        titleQuery: { type: 'STRING', description: 'Title keywords of reminder to delete.' },
      },
    },
  },
  {
    name: 'open_application_page',
    description:
      'Navigate to an authorized page inside MediMate AI (home, profile, documents, medical_reports, medications, appointments, consult_doctor, diet, guardians, sakhi).',
    parameters: {
      type: 'OBJECT',
      properties: {
        pageKey: {
          type: 'STRING',
          description:
            'Target page key: home, profile, documents, medical_reports, medications, appointments, consult_doctor, diet, guardians, sakhi, doctor_consultations, guardian_patients.',
        },
      },
      required: ['pageKey'],
    },
  },
  {
    name: 'open_website',
    description:
      'Safely open a trusted public HTTPS website (e.g., Google, Wikipedia, WHO, PubMed) in a new browser tab.',
    parameters: {
      type: 'OBJECT',
      properties: {
        siteNameOrUrl: { type: 'STRING', description: 'Website name (e.g. "Google") or full HTTPS URL.' },
      },
      required: ['siteNameOrUrl'],
    },
  },
  {
    name: 'search_information',
    description:
      'Provide a safe Google search link or look up trusted informational query URL when the user explicitly asks to search online.',
    parameters: {
      type: 'OBJECT',
      properties: {
        query: { type: 'STRING', description: 'Search query string.' },
      },
      required: ['query'],
    },
  },
  {
    name: 'get_appointments',
    description:
      'Retrieve the authenticated user appointments (upcoming, completed, previous, or all).',
    parameters: {
      type: 'OBJECT',
      properties: {
        filter: { type: 'STRING', description: 'all, upcoming, previous, or pending.' },
      },
    },
  },
  {
    name: 'search_medical_reports',
    description:
      'Search and retrieve authorized uploaded medical reports and extracted lab values/summaries for the authenticated user.',
    parameters: {
      type: 'OBJECT',
      properties: {
        query: { type: 'STRING', description: 'Report name, category keyword, or "latest" / "that report".' },
      },
    },
  },
];

// Validation & Execution Switch (Strictly allowlisted, no arbitrary code execution)
export async function executeRegisteredTool(
  toolName: string,
  rawArgs: Record<string, any>,
  ctx: ToolExecutionContext
): Promise<ToolExecutionOutput> {
  switch (toolName) {
    case 'call_contact': {
      const schema = z.object({ contactQuery: z.string().trim().min(1) });
      const parsed = schema.safeParse(rawArgs);
      if (!parsed.success) {
        return { toolName, ok: false, result: { error: 'Please specify who you want to call.' } };
      }
      if (!ctx.userId) {
        return { toolName, ok: false, result: { error: 'Please sign in to access your saved contacts.' } };
      }

      // Allow direct explicit phone number if user spoke digits cleanly
      const digits = parsed.data.contactQuery.replace(/[^\d+]/g, '');
      if (digits.length >= 7 && /^\+?[\d\s\-()]{7,20}$/.test(parsed.data.contactQuery)) {
        const contact = { name: parsed.data.contactQuery, phone: digits, relation: 'Entered Number' };
        return {
          toolName,
          ok: true,
          result: { status: 'confirmation_required', contact },
          clientAction: {
            type: 'confirm_call',
            requiresConfirmation: true,
            label: `Call ${contact.phone}`,
            payload: contact,
          },
          memoryPatch: { lastReferencedContact: contact },
        };
      }

      const matches = findMatchingContacts(parsed.data.contactQuery, ctx);
      if (matches.length === 0) {
        return {
          toolName,
          ok: false,
          result: {
            error: `I couldn't find "${parsed.data.contactQuery}" in your contacts. You can add them under the Contacts panel in Sakhi or tell me their phone number.`,
          },
        };
      }
      if (matches.length > 1) {
        return {
          toolName,
          ok: true,
          result: {
            status: 'multiple_matches',
            matches,
          },
          clientAction: {
            type: 'disambiguate_contact',
            payload: { actionType: 'call_contact', matches },
          },
        };
      }

      const contact = matches[0];
      return {
        toolName,
        ok: true,
        result: { status: 'confirmation_required', contact },
        clientAction: {
          type: 'confirm_call',
          requiresConfirmation: true,
          label: `Call ${contact.name} (${contact.phone})`,
          payload: contact,
        },
        memoryPatch: { lastReferencedContact: contact },
      };
    }

    case 'prepare_sms':
    case 'prepare_message': {
      const schema = z.object({
        recipientQuery: z.string().trim().min(1),
        messageBody: z.string().trim().min(1).max(500),
        channel: z.enum(['sms', 'whatsapp']).optional(),
      });
      const parsed = schema.safeParse(rawArgs);
      if (!parsed.success) {
        return {
          toolName,
          ok: false,
          result: { error: 'Please provide both the recipient and the message text you want to prepare.' },
        };
      }
      if (!ctx.userId) {
        return { toolName, ok: false, result: { error: 'Please sign in to access your contacts.' } };
      }

      const matches = findMatchingContacts(parsed.data.recipientQuery, ctx);
      if (matches.length === 0) {
        return {
          toolName,
          ok: false,
          result: {
            error: `I couldn't find "${parsed.data.recipientQuery}" in your contacts. Add their contact details in Sakhi Contacts first.`,
          },
        };
      }
      if (matches.length > 1) {
        return {
          toolName,
          ok: true,
          result: { status: 'multiple_matches', matches, messageBody: parsed.data.messageBody },
          clientAction: {
            type: 'disambiguate_contact',
            payload: {
              actionType: toolName,
              matches,
              messageBody: parsed.data.messageBody,
              channel: parsed.data.channel || 'sms',
            },
          },
        };
      }

      const recipient = matches[0];
      const channel = toolName === 'prepare_sms' ? 'sms' : parsed.data.channel || 'sms';
      return {
        toolName,
        ok: true,
        result: {
          status: 'confirmation_required',
          recipient,
          messageBody: parsed.data.messageBody,
          channel,
        },
        clientAction: {
          type: channel === 'whatsapp' ? 'confirm_message' : 'confirm_sms',
          requiresConfirmation: true,
          label: `Open ${channel === 'whatsapp' ? 'WhatsApp' : 'SMS'} to ${recipient.name}`,
          payload: {
            name: recipient.name,
            phone: recipient.phone,
            relation: recipient.relation,
            messageBody: parsed.data.messageBody,
            channel,
          },
        },
        memoryPatch: { lastReferencedContact: recipient },
      };
    }

    case 'create_reminder': {
      if (!ctx.userId) {
        return { toolName, ok: false, result: { error: 'Please sign in to save reminders.' } };
      }
      const schema = z.object({
        title: z.string().trim().min(1).max(200),
        remindAtIso: z.string().trim().min(4),
        description: z.string().trim().max(400).optional(),
        repeatRule: z.enum(['none', 'daily', 'weekly']).optional(),
      });
      const parsed = schema.safeParse(rawArgs);
      if (!parsed.success) {
        return {
          toolName,
          ok: false,
          result: { error: 'Please tell me what the reminder is for and the exact date or time.' },
        };
      }
      const d = new Date(parsed.data.remindAtIso);
      if (isNaN(d.getTime())) {
        return {
          toolName,
          ok: false,
          result: { error: 'Could not understand the reminder time. Please specify e.g. "today at 7:00 PM".' },
        };
      }

      const id = uuidv4();
      const iso = d.toISOString();
      execute(
        `INSERT INTO reminders (id, user_id, title, description, remind_at, status, repeat_rule)
         VALUES (?, ?, ?, ?, ?, 'pending', ?)`,
        [id, ctx.userId, parsed.data.title, parsed.data.description || null, iso, parsed.data.repeatRule || 'none']
      );
      execute(
        `INSERT INTO notifications (id, user_id, type, title, message, related_id)
         VALUES (?, ?, 'general', 'Reminder Scheduled', ?, ?)`,
        [uuidv4(), ctx.userId, `Reminder "${parsed.data.title}" set for ${d.toLocaleString()}.`, id]
      );

      const reminder = {
        id,
        title: parsed.data.title,
        description: parsed.data.description || '',
        remindAt: iso,
        repeatRule: parsed.data.repeatRule || 'none',
      };

      return {
        toolName,
        ok: true,
        result: { status: 'saved', reminder },
        clientAction: {
          type: 'schedule_reminder_notification',
          payload: reminder,
        },
        memoryPatch: { lastReferencedReminder: reminder },
      };
    }

    case 'delete_reminder': {
      if (!ctx.userId) {
        return { toolName, ok: false, result: { error: 'Please sign in to manage reminders.' } };
      }
      const reminderId = typeof rawArgs.reminderId === 'string' ? rawArgs.reminderId.trim() : '';
      const titleQuery = typeof rawArgs.titleQuery === 'string' ? rawArgs.titleQuery.trim().toLowerCase() : '';

      let target: any = null;
      if (reminderId) {
        target = queryOne('SELECT * FROM reminders WHERE id = ? AND user_id = ?', [reminderId, ctx.userId]);
      } else if (
        (/^(that|it|last|previous)$/i.test(titleQuery) || !titleQuery) &&
        ctx.sessionMemory?.lastReferencedReminder
      ) {
        target = queryOne('SELECT * FROM reminders WHERE id = ? AND user_id = ?', [
          ctx.sessionMemory.lastReferencedReminder.id,
          ctx.userId,
        ]);
      } else if (titleQuery) {
        const all = query("SELECT * FROM reminders WHERE user_id = ? AND status != 'cancelled'", [ctx.userId]);
        const matched = all.filter(r => r.title.toLowerCase().includes(titleQuery));
        if (matched.length > 1) {
          return {
            toolName,
            ok: false,
            result: {
              error: `Multiple reminders matched "${titleQuery}": ${matched.map(m => m.title).join(', ')}. Which one would you like to delete?`,
            },
          };
        }
        target = matched[0] || null;
      }

      if (!target) {
        return { toolName, ok: false, result: { error: 'No matching active reminder was found to delete.' } };
      }

      execute('DELETE FROM reminders WHERE id = ? AND user_id = ?', [target.id, ctx.userId]);
      return {
        toolName,
        ok: true,
        result: { status: 'deleted', deletedId: target.id, title: target.title },
        clientAction: {
          type: 'cancel_reminder_notification',
          payload: { id: target.id, title: target.title },
        },
      };
    }

    case 'open_application_page': {
      const key = String(rawArgs.pageKey || '')
        .toLowerCase()
        .replace(/[\s-]+/g, '_');
      const role = ctx.activeRole || 'patient';

      let target = APP_PAGE_ALLOWLIST[key];
      // Smart role-aware adjustment for generic keys like "home", "profile", "appointments"
      if (!target && key.includes('report')) target = APP_PAGE_ALLOWLIST.medical_reports;
      if (!target && key.includes('med')) target = APP_PAGE_ALLOWLIST.medications;
      if (!target && key.includes('consult')) target = APP_PAGE_ALLOWLIST.consult_doctor;

      if (role === 'doctor' && key === 'home') target = APP_PAGE_ALLOWLIST.doctor_home;
      if (role === 'guardian' && key === 'home') target = APP_PAGE_ALLOWLIST.guardian_home;
      if (role === 'doctor' && key === 'consultations') target = APP_PAGE_ALLOWLIST.doctor_consultations;

      if (!target) {
        return {
          toolName,
          ok: false,
          result: { error: `Unknown page "${rawArgs.pageKey}". Available sections: Dashboard, Medical Reports, Medicines, Appointments, Consult a Doctor, Documents, Diet, Guardians, Sakhi.` },
        };
      }

      if (!target.roles.includes(role) && !target.roles.includes('patient')) {
        return {
          toolName,
          ok: false,
          result: { error: `${target.label} requires switching to the ${target.roles.join(' or ')} portal.` },
        };
      }

      return {
        toolName,
        ok: true,
        result: { status: 'navigating', path: target.path, label: target.label },
        clientAction: {
          type: 'navigate_app',
          payload: { path: target.path, label: target.label },
        },
      };
    }

    case 'open_website': {
      const check = validateSafeHttpsUrl(String(rawArgs.siteNameOrUrl || ''));
      if (!check.valid || !check.url) {
        return { toolName, ok: false, result: { error: check.error || 'Unsafe or invalid URL.' } };
      }

      const isKnownShortcut = Object.values(SAFE_WEBSITE_SHORTCUTS).some(u => check.url!.startsWith(u));
      return {
        toolName,
        ok: true,
        result: { status: isKnownShortcut ? 'ready_to_open' : 'confirmation_required', url: check.url },
        clientAction: {
          type: 'confirm_open_website',
          requiresConfirmation: !isKnownShortcut,
          label: `Open ${check.url}`,
          payload: { url: check.url, autoOpen: isKnownShortcut },
        },
      };
    }

    case 'search_information': {
      const q = String(rawArgs.query || '').trim();
      if (!q) {
        return { toolName, ok: false, result: { error: 'Please provide a search topic.' } };
      }
      const searchUrl = `https://www.google.com/search?q=${encodeURIComponent(q)}`;
      return {
        toolName,
        ok: true,
        result: { query: q, searchUrl },
        clientAction: {
          type: 'confirm_open_website',
          requiresConfirmation: true,
          label: `Search Google for "${q}"`,
          payload: { url: searchUrl, query: q, autoOpen: false },
        },
      };
    }

    case 'get_appointments': {
      if (!ctx.userId) {
        return { toolName, ok: false, result: { error: 'Please sign in to check your appointments.' } };
      }
      const filter = String(rawArgs.filter || 'all').toLowerCase();
      const rows =
        ctx.activeRole === 'doctor'
          ? query(
              `SELECT a.*, u.full_name as other_name FROM appointments a JOIN users u ON a.patient_id = u.id WHERE a.doctor_id = ? ORDER BY a.date DESC, a.time_slot DESC`,
              [ctx.userId]
            )
          : query(
              `SELECT a.*, u.full_name as other_name, dp.specialization FROM appointments a JOIN users u ON a.doctor_id = u.id LEFT JOIN doctor_profiles dp ON dp.user_id = u.id WHERE a.patient_id = ? ORDER BY a.date DESC, a.time_slot DESC`,
              [ctx.userId]
            );

      const today = new Date().toISOString().split('T')[0];
      let filtered = rows;
      if (filter === 'upcoming') {
        filtered = rows.filter(r => r.date >= today && r.status !== 'cancelled' && r.status !== 'completed');
      } else if (filter === 'previous' || filter === 'completed') {
        filtered = rows.filter(r => r.status === 'completed' || r.date < today);
      } else if (filter === 'pending') {
        filtered = rows.filter(r => r.status === 'pending');
      }

      const items = filtered.slice(0, 5).map(r => ({
        id: r.id,
        doctorName: r.other_name,
        specialization: r.specialization || '',
        date: r.date,
        timeSlot: r.time_slot,
        status: r.status,
        consultationType: r.consultation_type,
        symptoms: r.symptoms || '',
      }));

      return {
        toolName,
        ok: true,
        result: { count: items.length, appointments: items },
        memoryPatch: items[0] ? { lastReferencedAppointment: items[0] } : undefined,
      };
    }

    case 'search_medical_reports': {
      if (!ctx.userId) {
        return { toolName, ok: false, result: { error: 'Please sign in to access your medical reports.' } };
      }
      const q = String(rawArgs.query || '').trim().toLowerCase();

      if (
        (/^(that|that\s*report|the\s*report|it|previous)$/i.test(q)) &&
        ctx.sessionMemory?.lastReferencedReport
      ) {
        const rep = queryOne('SELECT * FROM medical_reports WHERE id = ? AND patient_id = ?', [
          ctx.sessionMemory.lastReferencedReport.reportId,
          ctx.userId,
        ]);
        if (rep) {
          return {
            toolName,
            ok: true,
            result: {
              report: {
                id: rep.id,
                reportName: rep.report_name,
                category: rep.category,
                reportDate: rep.report_date,
                processingStatus: rep.processing_status,
                extractedText: rep.extracted_text || '',
                aiSummary: rep.ai_summary || '',
                findings: rep.findings || '',
              },
            },
            clientAction: {
              type: 'set_report_context',
              payload: {
                reportId: rep.id,
                reportName: rep.report_name,
                category: rep.category,
                reportDate: rep.report_date,
                extractedText: rep.extracted_text || '',
                aiSummary: rep.ai_summary || '',
                findings: rep.findings || '',
              },
            },
            memoryPatch: {
              lastReferencedReport: { reportId: rep.id, reportName: rep.report_name, reportDate: rep.report_date },
            },
          };
        }
      }

      const reports = query('SELECT * FROM medical_reports WHERE patient_id = ? ORDER BY created_at DESC', [
        ctx.userId,
      ]);

      if (reports.length === 0) {
        return {
          toolName,
          ok: false,
          result: { error: 'You have not uploaded any medical reports yet. You can upload a PDF or photo in Medical Reports.' },
        };
      }

      let selected = reports[0];
      if (q && !/latest|recent|last|newest|all/i.test(q)) {
        const match = reports.find(
          r =>
            r.report_name.toLowerCase().includes(q) ||
            (r.category || '').toLowerCase().includes(q) ||
            (r.extracted_text || '').toLowerCase().includes(q)
        );
        if (match) selected = match;
      }

      return {
        toolName,
        ok: true,
        result: {
          totalReports: reports.length,
          selectedReport: {
            id: selected.id,
            reportName: selected.report_name,
            category: selected.category,
            reportDate: selected.report_date,
            processingStatus: selected.processing_status,
            extractedText: selected.extracted_text || '',
            aiSummary: selected.ai_summary || '',
            findings: selected.findings || '',
          },
        },
        clientAction: {
          type: 'set_report_context',
          payload: {
            reportId: selected.id,
            reportName: selected.report_name,
            category: selected.category,
            reportDate: selected.report_date,
            extractedText: selected.extracted_text || '',
            aiSummary: selected.ai_summary || '',
            findings: selected.findings || '',
          },
        },
        memoryPatch: {
          lastReferencedReport: {
            reportId: selected.id,
            reportName: selected.report_name,
            reportDate: selected.report_date,
          },
        },
      };
    }

    default:
      return {
        toolName,
        ok: false,
        result: { error: `Tool "${toolName}" is not registered on the allowlist.` },
      };
  }
}
