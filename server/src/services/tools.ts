// ============================================
// MediMate AI - Sakhi AI Registered Tool Registry
// Strictly allowlisted, Zod-validated, user-scoped tools
// ============================================

import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { query, queryOne, execute } from '../db/helpers.js';
import {
  recordAuditLog,
  saveUserMemoryWithConsent,
} from './agent/auditAndMemoryService.js';
import {
  searchAvailableAppointments,
  findEarliestAvailableAppointment,
  bookAppointmentVerified,
  cancelAppointmentVerified,
  rescheduleAppointmentVerified,
  resolveUserAppointment,
} from './agent/tools/appointmentTools.js';
import {
  searchWebInformation,
  summarizePublicWebpage,
} from './agent/tools/searchAndSummaryTools.js';
import {
  getDailySchedule,
  getAuthorizedUserProfile,
  buildDoctorVisitPreparation,
  getAndManageNotifications,
} from './agent/tools/calendarAndProfileTools.js';
import {
  resolveNaturalDate,
  resolveNaturalTime,
  getIstTodayYyyyMmDd,
} from './agent/dateTimeParser.js';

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
    | 'set_report_context'
    | 'request_location_choice'
    | 'show_clinic_discovery'
    | 'show_appointment_options'
    | 'confirm_agent_action'
    | 'show_booking_confirmation'
    | 'switch_language';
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

function resolveAuthorizedPatientId(
  ctx: ToolExecutionContext,
  requestedPatientId?: string,
  requiredPermission?: 'viewReports' | 'viewMedications' | 'viewAppointments' | 'bookAppointments'
): { ok: boolean; patientUserId?: string; error?: string } {
  if (!ctx.userId) {
    return { ok: false, error: 'Authentication required to access patient data.' };
  }
  const target = (requestedPatientId || '').trim();
  if (!target || target === ctx.userId) {
    return { ok: true, patientUserId: ctx.userId };
  }
  if (ctx.activeRole === 'doctor') {
    const appt = queryOne('SELECT id FROM appointments WHERE patient_id = ? AND doctor_id = ?', [
      target,
      ctx.userId,
    ]);
    if (appt) return { ok: true, patientUserId: target };
    return { ok: false, error: 'Unauthorized: patient has no linked consultation with your doctor account.' };
  }
  const rel = queryOne(
    `SELECT permissions FROM guardian_relationships
     WHERE patient_user_id = ? AND guardian_user_id = ? AND status = 'accepted'`,
    [target, ctx.userId]
  );
  if (!rel) {
    return { ok: false, error: 'Unauthorized: you do not have accepted guardian permission for this patient.' };
  }
  if (requiredPermission) {
    try {
      const perms = JSON.parse(rel.permissions || '{}');
      if (perms[requiredPermission] === false) {
        return { ok: false, error: `Permission denied: "${requiredPermission}" is disabled for your guardian link.` };
      }
    } catch {}
  }
  return { ok: true, patientUserId: target };
}
// Strict Route Allowlist
const APP_PAGE_ALLOWLIST: Record<
  string,
  { path: string; label: string; roles: string[] }
> = {
  home: { path: '/patient/dashboard', label: 'Patient Dashboard', roles: ['patient'] },
  dashboard: { path: '/patient/dashboard', label: 'Patient Dashboard', roles: ['patient'] },
  profile: { path: '/patient/profile', label: 'My Profile', roles: ['patient'] },
  settings: { path: '/patient/profile', label: 'Profile & Settings', roles: ['patient'] },
  account_settings: { path: '/patient/profile', label: 'Profile & Settings', roles: ['patient'] },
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
    description: 'Delete an existing reminder for the authenticated user ONLY after explicit confirmation.',
    parameters: {
      type: 'OBJECT',
      properties: {
        reminderId: { type: 'STRING', description: 'Reminder ID if known.' },
        titleQuery: { type: 'STRING', description: 'Title keywords of reminder to delete.' },
        confirmed: { type: 'BOOLEAN', description: 'Must be true only after user confirms deletion.' },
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
  {
    name: 'get_medications',
    description:
      'Retrieve the authenticated user active medications, dosages, frequencies, scheduled times, and instructions.',
    parameters: {
      type: 'OBJECT',
      properties: {
        activeOnly: { type: 'BOOLEAN', description: 'Whether to return only currently active medications (default true).' },
      },
    },
  },
  {
    name: 'get_reminders',
    description:
      'Retrieve the authenticated user pending or scheduled health and medication reminders.',
    parameters: {
      type: 'OBJECT',
      properties: {
        status: { type: 'STRING', description: 'pending, all, or completed.' },
      },
    },
  },
  {
    name: 'find_earliest_appointment',
    description:
      'Find the chronologically earliest open doctor slot across today and the next 6 days (Asia/Kolkata) using the user specialty or saved medical profile.',
    parameters: {
      type: 'OBJECT',
      properties: {
        specialty: { type: 'STRING', description: 'Optional medical specialty e.g. Cardiologist or General Physician.' },
        doctorName: { type: 'STRING', description: 'Optional doctor name.' },
      },
    },
  },
  {
    name: 'search_available_appointments',
    description:
      'Search real available MediMate doctor appointment slots by specialty (e.g. Cardiologist, General Physician), date (e.g. tomorrow, YYYY-MM-DD), and optional preferred time (e.g. 10:00, 11 AM).',
    parameters: {
      type: 'OBJECT',
      properties: {
        specialty: { type: 'STRING', description: 'Medical specialization such as Cardiologist or General Physician.' },
        date: { type: 'STRING', description: 'Preferred date (today, tomorrow, next Monday, or YYYY-MM-DD).' },
        preferredTime: { type: 'STRING', description: 'Preferred time e.g. 10:00 AM or 11:00.' },
      },
    },
  },
  {
    name: 'book_appointment',
    description:
      'Book an appointment with a verified MediMate doctor ONLY after explicit user confirmation. Stores booking and returns verified MED reference.',
    parameters: {
      type: 'OBJECT',
      properties: {
        doctorId: { type: 'STRING', description: 'Verified doctor user ID.' },
        date: { type: 'STRING', description: 'Appointment date YYYY-MM-DD.' },
        timeSlot: { type: 'STRING', description: 'Time slot HH:MM e.g. 11:00.' },
        symptoms: { type: 'STRING', description: 'Reason or symptoms.' },
        confirmed: { type: 'BOOLEAN', description: 'Must be true only after user explicitly confirmed booking.' },
      },
      required: ['doctorId', 'date', 'timeSlot'],
    },
  },
  {
    name: 'cancel_appointment',
    description:
      'Cancel an existing appointment by ID or latest/previous booking ONLY after explicit confirmation.',
    parameters: {
      type: 'OBJECT',
      properties: {
        appointmentId: { type: 'STRING', description: 'Appointment ID or leave blank for previous active booking.' },
        date: { type: 'STRING', description: 'Optional date hint.' },
        reason: { type: 'STRING', description: 'Cancellation reason.' },
        confirmed: { type: 'BOOLEAN', description: 'Must be true only after user confirmed cancellation.' },
      },
    },
  },
  {
    name: 'reschedule_appointment',
    description:
      'Reschedule an active appointment to a new date/time slot after verifying availability and obtaining confirmation.',
    parameters: {
      type: 'OBJECT',
      properties: {
        appointmentId: { type: 'STRING', description: 'Appointment ID or blank for latest booking.' },
        newDate: { type: 'STRING', description: 'New date (today, tomorrow, or YYYY-MM-DD).' },
        newTime: { type: 'STRING', description: 'New time (e.g. 11:00 AM).' },
        confirmed: { type: 'BOOLEAN', description: 'Must be true only after user confirmed rescheduling.' },
      },
      required: ['newTime'],
    },
  },
  {
    name: 'get_daily_schedule',
    description:
      'Retrieve combined daily schedule of appointments, pending reminders, and active medications for today, tomorrow, or a specified date.',
    parameters: {
      type: 'OBJECT',
      properties: {
        date: { type: 'STRING', description: 'today, tomorrow, next Monday, or YYYY-MM-DD.' },
      },
    },
  },
  {
    name: 'get_user_profile',
    description: 'Retrieve authenticated user profile, medical allergies, chronic conditions, and saved memories.',
    parameters: { type: 'OBJECT', properties: {} },
  },
  {
    name: 'prepare_doctor_visit',
    description:
      'Retrieve upcoming appointment details, active medications, allergies, and reports to build organized doctor-visit preparation notes and questions.',
    parameters: {
      type: 'OBJECT',
      properties: {
        date: { type: 'STRING', description: 'Optional target appointment date.' },
        saveNotes: { type: 'BOOLEAN', description: 'Whether to save the preparation notes into user memory.' },
      },
    },
  },
  {
    name: 'search_web_info',
    description:
      'Search live public medical/scientific & general references via PubMed, Wikipedia, and DuckDuckGo APIs.',
    parameters: {
      type: 'OBJECT',
      properties: {
        query: { type: 'STRING', description: 'Topic, medicine, or research search query.' },
      },
      required: ['query'],
    },
  },
  {
    name: 'summarize_webpage',
    description: 'Fetch and summarize a public HTTPS webpage URL.',
    parameters: {
      type: 'OBJECT',
      properties: {
        url: { type: 'STRING', description: 'Public HTTPS URL to summarize.' },
      },
      required: ['url'],
    },
  },
  {
    name: 'draft_email',
    description:
      'Draft an email message and ask explicit confirmation before opening the mail composer (reports honestly that direct SMTP sending is not connected).',
    parameters: {
      type: 'OBJECT',
      properties: {
        recipientEmail: { type: 'STRING', description: 'Recipient email address.' },
        subject: { type: 'STRING', description: 'Email subject line.' },
        body: { type: 'STRING', description: 'Email body content.' },
      },
      required: ['subject', 'body'],
    },
  },
  {
    name: 'save_user_memory',
    description: 'Save a persistent user preference or personal care note after consent.',
    parameters: {
      type: 'OBJECT',
      properties: {
        key: { type: 'STRING', description: 'Memory key e.g. preferred_clinic or visit_note.' },
        value: { type: 'STRING', description: 'Memory value text.' },
        consentGranted: { type: 'BOOLEAN', description: 'Must be true.' },
      },
      required: ['key', 'value', 'consentGranted'],
    },
  },
  {
    name: 'get_notifications',
    description: 'Fetch recent MediMate notifications or mark them read.',
    parameters: {
      type: 'OBJECT',
      properties: {
        markAllRead: { type: 'BOOLEAN', description: 'Set true to mark notifications read.' },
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
      recordAuditLog(ctx.userId, 'sakhi_reminder_created', 'reminder', id, {
        title: parsed.data.title,
        remindAt: iso,
      });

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

      if (rawArgs.confirmed !== true) {
        return {
          toolName,
          ok: true,
          result: { status: 'confirmation_required', reminder: { id: target.id, title: target.title } },
          clientAction: {
            type: 'confirm_agent_action',
            requiresConfirmation: true,
            label: `Delete Reminder "${target.title}"`,
            payload: {
              kind: 'delete_reminder',
              title: 'Confirm Reminder Deletion',
              summary: `Delete your reminder "${target.title}"?`,
              details: { reminderId: target.id, title: target.title },
            },
          },
        };
      }

      execute('DELETE FROM reminders WHERE id = ? AND user_id = ?', [target.id, ctx.userId]);
      recordAuditLog(ctx.userId, 'sakhi_reminder_deleted', 'reminder', target.id, { title: target.title });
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

      if (!target.roles.includes(role)) {
        return {
          toolName,
          ok: false,
          result: { error: `${target.label} is restricted to ${target.roles.join(' or ')} accounts. Please switch portal roles if authorized.` },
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
      const auth = resolveAuthorizedPatientId(ctx, rawArgs.patientId, 'viewAppointments');
      if (!auth.ok || !auth.patientUserId) {
        return { toolName, ok: false, result: { error: auth.error || 'Please sign in to check your appointments.' } };
      }
      const targetUserId = auth.patientUserId;
      const filter = String(rawArgs.filter || 'all').toLowerCase();
      const rows =
        ctx.activeRole === 'doctor' && targetUserId === ctx.userId
          ? query(
              `SELECT a.*, u.full_name as other_name FROM appointments a JOIN users u ON a.patient_id = u.id WHERE a.doctor_id = ? ORDER BY a.date DESC, a.time_slot DESC`,
              [ctx.userId]
            )
          : query(
              `SELECT a.*, u.full_name as other_name, dp.specialization FROM appointments a JOIN users u ON a.doctor_id = u.id LEFT JOIN doctor_profiles dp ON dp.user_id = u.id WHERE a.patient_id = ? ORDER BY a.date DESC, a.time_slot DESC`,
              [targetUserId]
            );

      const today = getIstTodayYyyyMmDd();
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
      const auth = resolveAuthorizedPatientId(ctx, rawArgs.patientId, 'viewReports');
      if (!auth.ok || !auth.patientUserId) {
        return { toolName, ok: false, result: { error: auth.error || 'Please sign in to access your medical reports.' } };
      }
      const targetUserId = auth.patientUserId;
      const q = String(rawArgs.query || '').trim().toLowerCase();

      if (
        (/^(that|that\s*report|the\s*report|it|previous)$/i.test(q)) &&
        ctx.sessionMemory?.lastReferencedReport
      ) {
        const rep = queryOne('SELECT * FROM medical_reports WHERE id = ? AND patient_id = ?', [
          ctx.sessionMemory.lastReferencedReport.reportId,
          targetUserId,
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
                aiSummaryEn: rep.ai_summary || '',
                aiSummaryKn: rep.ai_summary_kn || '',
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
                aiSummaryEn: rep.ai_summary || '',
                aiSummaryKn: rep.ai_summary_kn || '',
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
        targetUserId,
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
            aiSummaryEn: selected.ai_summary || '',
            aiSummaryKn: selected.ai_summary_kn || '',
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
            aiSummaryEn: selected.ai_summary || '',
            aiSummaryKn: selected.ai_summary_kn || '',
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

    case 'get_medications': {
      const auth = resolveAuthorizedPatientId(ctx, rawArgs.patientId, 'viewMedications');
      if (!auth.ok || !auth.patientUserId) {
        return { toolName, ok: false, result: { error: auth.error || 'Please sign in to access your medications.' } };
      }
      const activeOnly = rawArgs.activeOnly !== false;
      const rows = activeOnly
        ? query('SELECT * FROM medications WHERE patient_id = ? AND is_active = 1 ORDER BY created_at DESC', [
            auth.patientUserId,
          ])
        : query('SELECT * FROM medications WHERE patient_id = ? ORDER BY created_at DESC', [auth.patientUserId]);

      const items = rows.slice(0, 8).map(m => {
        let times: string[] = [];
        try {
          times = JSON.parse(m.scheduled_times || '[]');
        } catch {}
        return {
          id: m.id,
          name: m.name,
          dosage: m.dosage,
          frequency: m.frequency,
          scheduledTimes: times,
          instructions: m.instructions || '',
          isActive: Boolean(m.is_active),
        };
      });

      return {
        toolName,
        ok: true,
        result: { count: items.length, medications: items },
      };
    }

    case 'get_reminders': {
      if (!ctx.userId) {
        return { toolName, ok: false, result: { error: 'Please sign in to access your reminders.' } };
      }
      const statusFilter = String(rawArgs.status || 'pending').toLowerCase();
      const rows =
        statusFilter === 'all'
          ? query("SELECT * FROM reminders WHERE user_id = ? AND status != 'cancelled' ORDER BY remind_at ASC", [
              ctx.userId,
            ])
          : query('SELECT * FROM reminders WHERE user_id = ? AND status = ? ORDER BY remind_at ASC', [
              ctx.userId,
              statusFilter,
            ]);

      const items = rows.slice(0, 8).map(r => ({
        id: r.id,
        title: r.title,
        remindAt: r.remind_at,
        status: r.status,
        repeatRule: r.repeat_rule,
      }));

      return {
        toolName,
        ok: true,
        result: { count: items.length, reminders: items },
        memoryPatch: items[0] ? { lastReferencedReminder: items[0] } : undefined,
      };
    }

    case 'find_earliest_appointment': {
      const auth = resolveAuthorizedPatientId(ctx, rawArgs.patientId, 'bookAppointments');
      if (!auth.ok) return { toolName, ok: false, result: { error: auth.error } };
      const earliest = findEarliestAvailableAppointment({
        specialty: rawArgs.specialty ? String(rawArgs.specialty) : undefined,
        doctorName: rawArgs.doctorName ? String(rawArgs.doctorName) : undefined,
      });
      if (!earliest.ok || !earliest.option) {
        return { toolName, ok: false, result: { error: earliest.message } };
      }
      return {
        toolName,
        ok: true,
        result: { option: earliest.option, message: earliest.message },
        clientAction: {
          type: 'show_appointment_options',
          label: 'Earliest Available Slot',
          payload: { options: [earliest.option], date: earliest.option.date },
        },
      };
    }

    case 'search_available_appointments': {
      const dateStr =
        resolveNaturalDate(String(rawArgs.date || 'tomorrow')) || getIstTodayYyyyMmDd();
      const prefTime = rawArgs.preferredTime ? resolveNaturalTime(String(rawArgs.preferredTime)) || undefined : undefined;
      const searchRes = searchAvailableAppointments({
        specialty: rawArgs.specialty ? String(rawArgs.specialty) : undefined,
        doctorName: rawArgs.doctorName ? String(rawArgs.doctorName) : undefined,
        date: dateStr,
        preferredTime: prefTime,
      });
      return {
        toolName,
        ok: searchRes.ok,
        result: { date: dateStr, preferredTime: prefTime, options: searchRes.options, message: searchRes.message },
        clientAction:
          searchRes.ok && searchRes.options.length > 0
            ? {
                type: 'show_appointment_options',
                label: 'Available Appointment Slots',
                payload: { options: searchRes.options, date: dateStr },
              }
            : undefined,
      };
    }

    case 'book_appointment': {
      if (!ctx.userId) {
        return { toolName, ok: false, result: { error: 'Please sign in before booking an appointment.' } };
      }
      const doctorId = String(rawArgs.doctorId || '').trim();
      const date = resolveNaturalDate(String(rawArgs.date || '')) || String(rawArgs.date || '').trim();
      const timeSlot = resolveNaturalTime(String(rawArgs.timeSlot || '')) || String(rawArgs.timeSlot || '').trim();
      if (!doctorId || !date || !timeSlot) {
        return { toolName, ok: false, result: { error: 'Doctor, date, and time slot are required to book.' } };
      }

      const docRow = queryOne(
        `SELECT u.id as doctor_id, u.full_name, dp.specialization, dp.clinic_name, dp.clinic_address, dp.consultation_fee
         FROM users u JOIN doctor_profiles dp ON dp.user_id = u.id WHERE u.id = ?`,
        [doctorId]
      );
      if (!docRow) {
        return { toolName, ok: false, result: { error: 'Selected verified doctor was not found.' } };
      }

      if (rawArgs.confirmed !== true) {
        return {
          toolName,
          ok: true,
          result: {
            status: 'confirmation_required',
            doctorName: docRow.full_name,
            date,
            timeSlot,
          },
          clientAction: {
            type: 'confirm_agent_action',
            requiresConfirmation: true,
            label: `Confirm Booking with ${docRow.full_name}`,
            payload: {
              kind: 'book_appointment',
              title: 'Confirm Appointment Booking',
              summary: `Book ${docRow.full_name} (${docRow.specialization}) on ${date} at ${timeSlot}?`,
              details: { doctorId, doctorName: docRow.full_name, date, timeSlot, symptoms: rawArgs.symptoms || '' },
            },
          },
        };
      }

      const booked = await bookAppointmentVerified({
        patientUserId: ctx.userId,
        option: {
          optionNumber: 1,
          doctorId,
          doctorName: docRow.full_name,
          specialization: docRow.specialization,
          clinicName: docRow.clinic_name || `${docRow.full_name} Clinic`,
          clinicAddress: docRow.clinic_address || 'Bengaluru',
          date,
          timeSlot,
          availableSlots: [timeSlot],
          consultationFee: typeof docRow.consultation_fee === 'number' ? docRow.consultation_fee : null,
          consultationType: 'in_person',
        },
        symptoms: rawArgs.symptoms ? String(rawArgs.symptoms) : undefined,
        consentGranted: true,
      });

      return {
        toolName,
        ok: booked.booked,
        result: booked,
        clientAction: booked.booked
          ? {
              type: 'show_booking_confirmation',
              label: 'Appointment Request Submitted',
              payload: booked,
            }
          : undefined,
        memoryPatch: booked.booked && booked.appointmentId
          ? {
              lastReferencedAppointment: {
                id: booked.appointmentId,
                doctorName: docRow.full_name,
                date,
                timeSlot,
                status: 'pending',
              },
            }
          : undefined,
      };
    }

    case 'cancel_appointment': {
      if (!ctx.userId) {
        return { toolName, ok: false, result: { error: 'Please sign in to cancel an appointment.' } };
      }
      const target = resolveUserAppointment(ctx.userId, {
        appointmentId: rawArgs.appointmentId
          ? String(rawArgs.appointmentId)
          : ctx.sessionMemory?.lastReferencedAppointment?.id,
        targetDate: rawArgs.date ? resolveNaturalDate(String(rawArgs.date)) || undefined : undefined,
      });
      if (!target) {
        return { toolName, ok: false, result: { error: 'No active upcoming appointment was found to cancel.' } };
      }

      if (rawArgs.confirmed !== true) {
        return {
          toolName,
          ok: true,
          result: { status: 'confirmation_required', appointment: target },
          clientAction: {
            type: 'confirm_agent_action',
            requiresConfirmation: true,
            label: `Cancel Appointment with ${target.doctor_name}`,
            payload: {
              kind: 'cancel_appointment',
              title: 'Confirm Appointment Cancellation',
              summary: `Cancel your appointment with ${target.doctor_name} on ${target.date} at ${target.time_slot}?`,
              details: { appointmentId: target.id, reason: rawArgs.reason || '' },
            },
          },
        };
      }

      const cancelRes = cancelAppointmentVerified({
        userId: ctx.userId,
        appointmentId: target.id,
        reason: rawArgs.reason ? String(rawArgs.reason) : undefined,
      });
      return {
        toolName,
        ok: cancelRes.ok,
        result: cancelRes,
      };
    }

    case 'reschedule_appointment': {
      if (!ctx.userId) {
        return { toolName, ok: false, result: { error: 'Please sign in to reschedule an appointment.' } };
      }
      const target = resolveUserAppointment(ctx.userId, {
        appointmentId: rawArgs.appointmentId
          ? String(rawArgs.appointmentId)
          : ctx.sessionMemory?.lastReferencedAppointment?.id,
      });
      if (!target) {
        return { toolName, ok: false, result: { error: 'No active upcoming appointment was found to reschedule.' } };
      }

      const newDate = rawArgs.newDate
        ? resolveNaturalDate(String(rawArgs.newDate)) || target.date
        : target.date;
      const newTime = resolveNaturalTime(String(rawArgs.newTime || '')) || String(rawArgs.newTime || '').trim();
      if (!newTime) {
        return { toolName, ok: false, result: { error: 'Please specify the new time you would like.' } };
      }

      if (rawArgs.confirmed !== true) {
        return {
          toolName,
          ok: true,
          result: { status: 'confirmation_required', appointment: target, newDate, newTime },
          clientAction: {
            type: 'confirm_agent_action',
            requiresConfirmation: true,
            label: `Reschedule to ${newDate} at ${newTime}`,
            payload: {
              kind: 'reschedule_appointment',
              title: 'Confirm Reschedule',
              summary: `Move your appointment with ${target.doctor_name} to ${newDate} at ${newTime}?`,
              details: { appointmentId: target.id, newDate, newTime },
            },
          },
        };
      }

      const resched = rescheduleAppointmentVerified({
        userId: ctx.userId,
        appointmentId: target.id,
        newDate,
        newTimeSlot: newTime,
      });
      return {
        toolName,
        ok: resched.ok,
        result: resched,
        memoryPatch: resched.ok
          ? {
              lastReferencedAppointment: {
                id: target.id,
                doctorName: target.doctor_name,
                date: newDate,
                timeSlot: newTime,
                status: target.status,
              },
            }
          : undefined,
      };
    }

    case 'get_daily_schedule': {
      const auth = resolveAuthorizedPatientId(ctx, rawArgs.patientId, 'viewAppointments');
      if (!auth.ok || !auth.patientUserId) {
        return { toolName, ok: false, result: { error: auth.error || 'Please sign in to view your schedule.' } };
      }
      const targetDate = resolveNaturalDate(String(rawArgs.date || 'today')) || getIstTodayYyyyMmDd();
      const schedule = getDailySchedule(auth.patientUserId, targetDate);
      return { toolName, ok: true, result: schedule };
    }

    case 'get_user_profile': {
      const auth = resolveAuthorizedPatientId(ctx, rawArgs.patientId);
      if (!auth.ok || !auth.patientUserId) {
        return { toolName, ok: false, result: { error: auth.error || 'Please sign in to access your profile.' } };
      }
      const prof = getAuthorizedUserProfile(auth.patientUserId);
      if (!prof) {
        return { toolName, ok: false, result: { error: 'User profile not found.' } };
      }
      return { toolName, ok: true, result: prof };
    }

    case 'prepare_doctor_visit': {
      if (!ctx.userId) {
        return { toolName, ok: false, result: { error: 'Please sign in so I can retrieve your appointments and health notes.' } };
      }
      const targetDate = rawArgs.date ? resolveNaturalDate(String(rawArgs.date)) || undefined : undefined;
      const prep = buildDoctorVisitPreparation({
        userId: ctx.userId,
        targetDate,
        saveToMemory: Boolean(rawArgs.saveNotes),
      });
      return { toolName, ok: prep.ok, result: prep };
    }

    case 'search_web_info': {
      const searchRes = await searchWebInformation(String(rawArgs.query || ''));
      return { toolName, ok: searchRes.ok, result: searchRes };
    }

    case 'summarize_webpage': {
      const sumRes = await summarizePublicWebpage(String(rawArgs.url || ''));
      return { toolName, ok: sumRes.ok, result: sumRes };
    }

    case 'draft_email': {
      const subject = String(rawArgs.subject || '').trim();
      const body = String(rawArgs.body || '').trim();
      const recipientEmail = String(rawArgs.recipientEmail || '').trim();
      if (!subject || !body) {
        return { toolName, ok: false, result: { error: 'Email subject and body are required.' } };
      }
      recordAuditLog(ctx.userId, 'sakhi_email_drafted', 'email', recipientEmail || 'draft', { subject });
      return {
        toolName,
        ok: true,
        result: {
          status: 'draft_ready_confirmation_required',
          recipientEmail: recipientEmail || '(Select in email client)',
          subject,
          body,
          smtpConnected: false,
        },
        clientAction: {
          type: 'confirm_agent_action',
          requiresConfirmation: true,
          label: `Open Email Draft (${subject})`,
          payload: {
            kind: 'draft_email',
            title: 'Confirm Email Draft',
            summary: `Direct SMTP/Gmail sending is not configured on this server, so Sakhi prepared a draft for "${subject}". Open your device email app?`,
            details: { recipientEmail, subject, body },
          },
        },
      };
    }

    case 'save_user_memory': {
      if (!ctx.userId) {
        return { toolName, ok: false, result: { error: 'Please sign in to store personal memory.' } };
      }
      const res = saveUserMemoryWithConsent(
        ctx.userId,
        String(rawArgs.key || ''),
        String(rawArgs.value || ''),
        Boolean(rawArgs.consentGranted)
      );
      return { toolName, ok: res.ok, result: res };
    }

    case 'get_notifications': {
      if (!ctx.userId) {
        return { toolName, ok: false, result: { error: 'Please sign in to access notifications.' } };
      }
      const data = getAndManageNotifications(ctx.userId, Boolean(rawArgs.markAllRead));
      return { toolName, ok: true, result: data };
    }

    default:
      return {
        toolName,
        ok: false,
        result: { error: `Tool "${toolName}" is not registered on the allowlist.` },
      };
  }
}
