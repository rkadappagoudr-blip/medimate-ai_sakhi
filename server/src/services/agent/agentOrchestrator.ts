// ============================================
// MediMate AI — Sakhi Autonomous Multi-Step Agent Orchestrator
// Handles multi-turn planning, slot search/booking/rescheduling/cancellation,
// natural reminder scheduling, schedule checks, visit prep, web research,
// reference resolution ("that one", "second option", "change it to 11 AM"),
// and strict confirmation + database verification.
// ============================================

import type {
  AgentTaskPlan,
  AgentTaskState,
  AppointmentOptionCard,
  PendingAgentConfirmation,
} from '../../../../shared/types.js';

function toPendingConfirmation(payload?: Record<string, any>): PendingAgentConfirmation | null {
  if (!payload || !payload.kind) return null;
  return {
    id: String(payload.id || `conf-${Date.now()}`),
    kind: payload.kind,
    title: String(payload.title || 'Confirm Action'),
    summary: String(payload.summary || ''),
    details: payload.details || {},
  };
}
import { executeRegisteredTool, ClientActionInstruction, ToolExecutionContext } from '../tools.js';
import {
  resolveNaturalDate,
  resolveNaturalTime,
  formatReadableTime,
  formatIstIso,
} from './dateTimeParser.js';
import { recordAuditLog } from './auditAndMemoryService.js';
import {
  searchAvailableAppointments,
  resolveUserAppointment,
} from './tools/appointmentTools.js';

export interface AgentOrchestrationOutput {
  handled: boolean;
  reply: string;
  actions: ClientActionInstruction[];
  toolsUsed: string[];
  taskPlan?: AgentTaskPlan;
  taskState: AgentTaskState;
  memoryPatch: Record<string, any>;
}

const SPECIALTY_PATTERNS: Array<{ pattern: RegExp; specialty: string }> = [
  { pattern: /\b(cardiologist|heart\s*specialist|heart\s*doctor)\b/i, specialty: 'Cardiologist' },
  { pattern: /\b(general\s*physician|family\s*doctor|gp|general\s*doctor|physician)\b/i, specialty: 'General Physician' },
  { pattern: /\b(dermatologist|skin\s*doctor|skin\s*specialist)\b/i, specialty: 'Dermatologist' },
  { pattern: /\b(dentist|dental)\b/i, specialty: 'Dentist' },
  { pattern: /\b(ophthalmologist|eye\s*doctor|eye\s*specialist)\b/i, specialty: 'Ophthalmologist' },
  { pattern: /\b(orthopedic|orthopaedic|bone\s*doctor|joint\s*specialist)\b/i, specialty: 'Orthopedic Specialist' },
  { pattern: /\b(ent(\s*specialist)?|ear\s*nose\s*throat)\b/i, specialty: 'ENT Specialist' },
  { pattern: /\b(psychiatrist|psychologist|mental\s*health)\b/i, specialty: 'Mental Health Specialist' },
  { pattern: /\b(pediatrician|child\s*specialist)\b/i, specialty: 'Pediatrician' },
  { pattern: /\b(gynecologist|gynaecologist)\b/i, specialty: 'Gynecologist' },
  { pattern: /\b(gastroenterologist|stomach\s*specialist)\b/i, specialty: 'Gastroenterologist' },
];

export function extractSpecialtyFromText(text: string): string | undefined {
  for (const item of SPECIALTY_PATTERNS) {
    if (item.pattern.test(text)) return item.specialty;
  }
  return undefined;
}

function isAffirmative(text: string): boolean {
  return /^(yes|yeah|yep|yup|sure|ok|okay|confirm|book\s+it|go\s+ahead|do\s+it|proceed|please\s+do|yes\s+please|correct|sounds\s+good|houdu|howdu|sari|ಹೌದು|ಸರಿ|ಖಂಡಿತ)[\!\.\s]*$/i.test(
    text.trim()
  );
}

function isNegative(text: string): boolean {
  return /^(no|nope|cancel|stop|don'?t|nevermind|never\s+mind|abort|no\s+thanks|illa|beda|ಬೇಡ|ಇಲ್ಲ|ರದ್ದು)[\!\.\s]*$/i.test(
    text.trim()
  );
}

function resolveOptionSelection(text: string, options: AppointmentOptionCard[]): AppointmentOptionCard | null {
  if (!options || options.length === 0) return null;
  const lower = text.toLowerCase();

  if (/\b(second|2nd|option\s*2|number\s*2)\b/i.test(lower) && options[1]) return options[1];
  if (/\b(third|3rd|option\s*3|number\s*3)\b/i.test(lower) && options[2]) return options[2];
  if (/\b(first|1st|option\s*1|number\s*1|that\s*one|this\s*one|book\s+that)\b/i.test(lower)) {
    return options[0];
  }

  for (const opt of options) {
    if (opt.doctorName && lower.includes(opt.doctorName.toLowerCase())) {
      return opt;
    }
  }
  return null;
}

function defaultTomorrowStr(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export async function runAgenticOrchestrator(params: {
  message: string;
  language?: 'en' | 'kn';
  taskState?: AgentTaskState;
  toolCtx: ToolExecutionContext;
}): Promise<AgentOrchestrationOutput | null> {
  const { message, toolCtx } = params;
  const isKn = params.language === 'kn';
  const trimmed = message.trim();
  const lower = trimmed.toLowerCase();
  const state: AgentTaskState = { workflow: 'idle', ...(params.taskState || {}) };
  const actions: ClientActionInstruction[] = [];
  const toolsUsed: string[] = [];
  const memoryPatch: Record<string, any> = {};

  // ==========================================================
  // 0. EMERGENCY ASSISTANCE DIALER (Section 4 — India 112)
  // Never claims an ambulance was dispatched silently; opens tel:112 dialer prompt.
  // ==========================================================
  if (
    /\b(call\s+(an?\s+)?ambulance|call\s+emergency(\s+services)?|dial\s+112|call\s+112|i\s+need\s+emergency\s+help|emergency\s+help)\b/i.test(
      lower
    ) ||
    /(ಆಂಬ್ಯುಲೆನ್ಸ್|ತುರ್ತು\s*ಸಹಾಯ|112\s*ಕರೆ)/.test(trimmed)
  ) {
    recordAuditLog(toolCtx.userId, 'sakhi_emergency_dialer_prompted', 'emergency', '112', {
      query: trimmed.slice(0, 120),
    });
    const emergencyAction: ClientActionInstruction = {
      type: 'confirm_call',
      requiresConfirmation: false,
      label: isKn ? 'ತುರ್ತು ಸೇವೆಗೆ ಕರೆ ಮಾಡಿ (112)' : 'Call Emergency Services (112)',
      payload: {
        name: 'India Emergency Services (112)',
        phone: '112',
        relation: 'National Emergency Helpline',
        isEmergency: true,
        autoDial: true,
      },
    };
    return {
      handled: true,
      reply: isKn
        ? `🚨 **ತುರ್ತು ಸಹಾಯ (ಭಾರತ 112):**\n` +
          `**112** ಗೆ ಕರೆ ಮಾಡಲು ನಾನು ಡಯಲರ್ ಸಿದ್ಧಪಡಿಸಿದ್ದೇನೆ. ದಯವಿಟ್ಟು ಕೆಳಗಿನ **Call 112 Now** ಬಟನ್ ಒತ್ತಿ ನಿಮ್ಮ ಫೋನ್ ಡಯಲರ್ ತೆರೆಯಿರಿ.\n\n` +
          `ಸಾಧ್ಯವಾದರೆ ತಕ್ಷಣ ಹತ್ತಿರದ ಆಸ್ಪತ್ರೆಯ ತುರ್ತು ವಿಭಾಗಕ್ಕೆ (Emergency Room) ತೆರಳಿ.`
        : `🚨 **Emergency Assistance (India 112):**\n` +
          `I have prepared the emergency phone dialer for **112**. Please tap **Call 112 Now** below to open your device dialer and **complete the call yourself** — a web browser cannot silently place phone calls or dispatch an ambulance automatically.\n\n` +
          `If possible, go to the nearest hospital Emergency Room immediately.`,
      actions: [emergencyAction],
      toolsUsed: ['emergency_dialer_112'],
      taskPlan: {
        goal: 'Immediate Emergency Dialer (112)',
        phase: 'awaiting_confirmation',
        currentStepIndex: 0,
        steps: [
          { id: '1', label: 'Prepared emergency helpline tel:112 dialer', status: 'awaiting_confirmation' },
        ],
      },
      taskState: { workflow: 'idle', pendingConfirmation: null },
      memoryPatch: {},
    };
  }

  // ==========================================================
  // 1. HANDLE ACTIVE PENDING CONFIRMATION ("Yes" / "No" / "Confirm")
  // ==========================================================
  if (state.pendingConfirmation) {
    const pending = state.pendingConfirmation;

    if (isNegative(trimmed)) {
      return {
        handled: true,
        reply: isKn
          ? `ಸರಿ, ಬಾಕಿ ಇದ್ದ "${pending.title}" ಕ್ರಿಯೆಯನ್ನು ರದ್ದುಗೊಳಿಸಲಾಗಿದೆ. ಯಾವುದೇ ಬದಲಾವಣೆಗಳನ್ನು ಮಾಡಲಾಗಿಲ್ಲ.`
          : `Okay, I have cancelled the pending ${pending.title.toLowerCase()}. No changes were made.`,
        actions: [],
        toolsUsed: [],
        taskPlan: {
          goal: pending.title,
          phase: 'completed',
          currentStepIndex: 1,
          steps: [
            { id: '1', label: pending.title, status: 'failed', detail: 'Cancelled by user' },
          ],
        },
        taskState: { workflow: 'idle', pendingConfirmation: null },
        memoryPatch: {},
      };
    }

    if (isAffirmative(trimmed)) {
      if (pending.kind === 'book_appointment') {
        const out = await executeRegisteredTool(
          'book_appointment',
          { ...pending.details, confirmed: true },
          toolCtx
        );
        toolsUsed.push(out.toolName);
        if (out.clientAction) actions.push(out.clientAction);
        if (out.memoryPatch) Object.assign(memoryPatch, out.memoryPatch);

        if (out.ok && out.result?.booked) {
          const doctorName = out.result.doctorName || pending.details.doctorName || 'your doctor';
          return {
            handled: true,
            reply: isKn
              ? `${doctorName} ಅವರೊಂದಿಗೆ ${out.result.date} ರಂದು ${formatReadableTime(out.result.timeSlot)} ಸಮಯಕ್ಕೆ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ವಿನಂತಿ ಸಲ್ಲಿಸಲಾಗಿದೆ. ವೈದ್ಯರ ದೃಢೀಕರಣಕ್ಕಾಗಿ ವಿನಂತಿ ಕಾಯುತ್ತಿದೆ; ಇದು ಇನ್ನೂ ದೃಢೀಕೃತ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಅಲ್ಲ. ಉಲ್ಲೇಖ ಸಂಖ್ಯೆ: **${out.result.bookingReference}**.`
              : `Your appointment request with ${doctorName} for ${out.result.date} at ${formatReadableTime(
                  out.result.timeSlot
                )} has been submitted and is pending doctor confirmation. This is not yet a confirmed appointment. Booking Reference: **${out.result.bookingReference}**.`,
            actions,
            toolsUsed,
            taskPlan: {
              goal: 'Book Doctor Appointment',
              phase: 'completed',
              currentStepIndex: 2,
              steps: [
                { id: '1', label: 'Verify slot availability', tool: 'search_available_appointments', status: 'completed' },
                { id: '2', label: 'User confirmation received', status: 'completed' },
                {
                  id: '3',
                  label: isKn
                    ? `ಬುಕ್ಕಿಂಗ್ ವಿನಂತಿ ಸಲ್ಲಿಸಲಾಗಿದೆ (${out.result.bookingReference})`
                    : `Booking request submitted (${out.result.bookingReference})`,
                  tool: 'book_appointment',
                  status: 'completed',
                },
              ],
            },
            taskState: {
              workflow: 'idle',
              lastBookedAppointmentId: out.result.appointmentId,
              lastBookedReference: out.result.bookingReference,
              pendingConfirmation: null,
            },
            memoryPatch,
          };
        }

        return {
          handled: true,
          reply: `I could not complete your booking: ${out.result?.error || out.result?.message || 'Booking service rejected the request.'} Your appointment has not been booked.`,
          actions,
          toolsUsed,
          taskPlan: {
            goal: 'Book Doctor Appointment',
            phase: 'failed',
            currentStepIndex: 2,
            steps: [
              { id: '1', label: 'Verify slot availability', status: 'completed' },
              { id: '2', label: 'Submit verified booking', tool: 'book_appointment', status: 'failed', detail: out.result?.error || out.result?.message },
            ],
          },
          taskState: { workflow: 'idle', pendingConfirmation: null },
          memoryPatch,
        };
      }

      if (pending.kind === 'cancel_appointment') {
        const out = await executeRegisteredTool(
          'cancel_appointment',
          { ...pending.details, confirmed: true },
          toolCtx
        );
        toolsUsed.push(out.toolName);
        if (out.ok) {
          return {
            handled: true,
            reply: `Your appointment with ${out.result.appointment.doctor_name} on ${out.result.appointment.date} at ${formatReadableTime(
              out.result.appointment.time_slot
            )} has been cancelled.`,
            actions,
            toolsUsed,
            taskPlan: {
              goal: 'Cancel Appointment',
              phase: 'completed',
              currentStepIndex: 1,
              steps: [
                { id: '1', label: 'Locate appointment & verify ownership', status: 'completed' },
                { id: '2', label: 'Cancel appointment in database', tool: 'cancel_appointment', status: 'completed' },
              ],
            },
            taskState: { workflow: 'idle', pendingConfirmation: null },
            memoryPatch,
          };
        }
        return {
          handled: true,
          reply: out.result?.error || 'Could not cancel the appointment.',
          actions,
          toolsUsed,
          taskPlan: {
            goal: 'Cancel Appointment',
            phase: 'failed',
            currentStepIndex: 1,
            steps: [{ id: '1', label: 'Cancel appointment', tool: 'cancel_appointment', status: 'failed', detail: out.result?.error }],
          },
          taskState: { workflow: 'idle', pendingConfirmation: null },
          memoryPatch,
        };
      }

      if (pending.kind === 'reschedule_appointment') {
        const out = await executeRegisteredTool(
          'reschedule_appointment',
          { ...pending.details, confirmed: true },
          toolCtx
        );
        toolsUsed.push(out.toolName);
        if (out.memoryPatch) Object.assign(memoryPatch, out.memoryPatch);
        if (out.ok) {
          return {
            handled: true,
            reply: `Your appointment with ${out.result.appointment.doctor_name} has been rescheduled to ${out.result.appointment.date} at ${formatReadableTime(
              out.result.appointment.time_slot
            )}.`,
            actions,
            toolsUsed,
            taskPlan: {
              goal: 'Reschedule Appointment',
              phase: 'completed',
              currentStepIndex: 2,
              steps: [
                { id: '1', label: 'Verify target time slot', status: 'completed' },
                { id: '2', label: 'Update appointment in database', tool: 'reschedule_appointment', status: 'completed' },
              ],
            },
            taskState: { workflow: 'idle', pendingConfirmation: null },
            memoryPatch,
          };
        }
        return {
          handled: true,
          reply: out.result?.error || 'Could not reschedule the appointment.',
          actions,
          toolsUsed,
          taskPlan: {
            goal: 'Reschedule Appointment',
            phase: 'failed',
            currentStepIndex: 1,
            steps: [{ id: '1', label: 'Reschedule appointment', tool: 'reschedule_appointment', status: 'failed', detail: out.result?.error }],
          },
          taskState: { workflow: 'idle', pendingConfirmation: null },
          memoryPatch,
        };
      }

      if (pending.kind === 'delete_reminder') {
        const out = await executeRegisteredTool(
          'delete_reminder',
          { ...pending.details, confirmed: true },
          toolCtx
        );
        toolsUsed.push(out.toolName);
        if (out.clientAction) actions.push(out.clientAction);
        if (out.ok) {
          return {
            handled: true,
            reply: `Done! I deleted your reminder **"${out.result.title}"**.`,
            actions,
            toolsUsed,
            taskPlan: {
              goal: 'Delete Reminder',
              phase: 'completed',
              currentStepIndex: 1,
              steps: [
                { id: '1', label: 'Confirm reminder deletion', status: 'completed' },
                { id: '2', label: `Deleted "${out.result.title}"`, tool: 'delete_reminder', status: 'completed' },
              ],
            },
            taskState: { workflow: 'idle', pendingConfirmation: null },
            memoryPatch,
          };
        }
        return {
          handled: true,
          reply: out.result?.error || 'Could not delete reminder.',
          actions,
          toolsUsed,
          taskPlan: {
            goal: 'Delete Reminder',
            phase: 'failed',
            currentStepIndex: 1,
            steps: [{ id: '1', label: 'Delete reminder', tool: 'delete_reminder', status: 'failed', detail: out.result?.error }],
          },
          taskState: { workflow: 'idle', pendingConfirmation: null },
          memoryPatch,
        };
      }
    }
  }

  // ==========================================================
  // 1B. EARLIEST AVAILABLE APPOINTMENT BOOKING (Section 2 Autonomous Agent)
  // ("Book me the earliest available doctor appointment")
  // Checks profile -> finds chronologically earliest open IST slot -> asks 1 confirmation!
  // ==========================================================
  if (
    /\b(earliest|soonest|first\s+available|next\s+available)\b.*\b(appointment|doctor|slot|visit|cardiologist|physician|dermatologist)\b|\b(book|schedule)\b.*\b(earliest|soonest)\b/i.test(
      lower
    )
  ) {
    if (!toolCtx.userId) {
      return {
        handled: true,
        reply: 'Please sign in first so I can check your saved profile and book the earliest available appointment.',
        actions: [],
        toolsUsed: [],
        taskState: { workflow: 'idle' },
        memoryPatch: {},
      };
    }

    const profOut = await executeRegisteredTool('get_user_profile', {}, toolCtx);
    toolsUsed.push(profOut.toolName);
    const requestedSpec = extractSpecialtyFromText(trimmed);

    const earliestOut = await executeRegisteredTool(
      'find_earliest_appointment',
      { specialty: requestedSpec },
      toolCtx
    );
    toolsUsed.push(earliestOut.toolName);

    if (!earliestOut.ok || !earliestOut.result?.option) {
      return {
        handled: true,
        reply: earliestOut.result?.error || 'No open doctor slots were found in the next 7 days.',
        actions: [],
        toolsUsed,
        taskPlan: {
          goal: 'Book Earliest Available Appointment',
          phase: 'failed',
          currentStepIndex: 1,
          steps: [
            { id: '1', label: 'Checked saved user profile', tool: 'get_user_profile', status: 'completed' },
            { id: '2', label: 'Search earliest verified doctor slot', tool: 'find_earliest_appointment', status: 'failed', detail: earliestOut.result?.error },
          ],
        },
        taskState: { workflow: 'idle' },
        memoryPatch: {},
      };
    }

    const opt: AppointmentOptionCard = earliestOut.result.option;
    const confirmOut = await executeRegisteredTool(
      'book_appointment',
      {
        doctorId: opt.doctorId,
        date: opt.date,
        timeSlot: opt.timeSlot,
        symptoms: profOut.ok && profOut.result?.chronicConditions?.length
          ? `${opt.specialization} consultation (History: ${profOut.result.chronicConditions.join(', ')})`
          : `${opt.specialization} earliest consultation`,
        confirmed: false,
      },
      toolCtx
    );
    toolsUsed.push(confirmOut.toolName);
    if (confirmOut.clientAction) actions.push(confirmOut.clientAction);

    return {
      handled: true,
      reply: `I checked your saved profile and found the earliest available slot:\n\n**${opt.doctorName}** (${opt.specialization})\n• **Clinic:** ${opt.clinicName}\n• **Date & Time:** ${opt.date} at **${formatReadableTime(
        opt.timeSlot
      )}**\n• **Consultation Fee:** ${
        opt.consultationFee !== null ? `₹${opt.consultationFee}` : 'Fee not available'
      }\n\nShall I confirm this appointment booking for you?`,
      actions,
      toolsUsed,
      taskPlan: {
        goal: 'Book Earliest Available Appointment',
        phase: 'awaiting_confirmation',
        currentStepIndex: 2,
        steps: [
          { id: '1', label: 'Reviewed saved profile & preferences', tool: 'get_user_profile', status: 'completed' },
          { id: '2', label: `Found earliest slot (${opt.date} ${formatReadableTime(opt.timeSlot)})`, tool: 'find_earliest_appointment', status: 'completed' },
          { id: '3', label: 'Final confirmation before booking', status: 'awaiting_confirmation' },
        ],
      },
      taskState: {
        workflow: 'direct_booking',
        specialty: opt.specialization,
        preferredDate: opt.date,
        preferredTime: opt.timeSlot,
        candidateOptions: [opt],
        selectedOption: opt,
        pendingConfirmation: toPendingConfirmation(confirmOut.clientAction?.payload),
      },
      memoryPatch: {},
    };
  }

  // ==========================================================
  // 1C. DELETE REMINDER WITH MANDATORY CONFIRMATION (Section 9)
  // ==========================================================
  const delRemMatch = lower.match(/(?:delete|cancel|remove)\s+(?:my\s+)?(.+?)\s+reminder/);
  if (delRemMatch || /\b(delete|cancel|remove)\s+(?:the\s+|that\s+|my\s+)?reminder\b/i.test(lower)) {
    if (!toolCtx.userId) {
      return {
        handled: true,
        reply: 'Please sign in first to manage your reminders.',
        actions: [],
        toolsUsed: [],
        taskState: { workflow: 'idle' },
        memoryPatch: {},
      };
    }
    const out = await executeRegisteredTool(
      'delete_reminder',
      { titleQuery: delRemMatch?.[1] || '', confirmed: false },
      toolCtx
    );
    toolsUsed.push(out.toolName);
    if (!out.ok) {
      return {
        handled: true,
        reply: out.result?.error || 'Could not locate that reminder.',
        actions: [],
        toolsUsed,
        taskState: { workflow: 'idle' },
        memoryPatch: {},
      };
    }
    if (out.clientAction) actions.push(out.clientAction);
    return {
      handled: true,
      reply: `I found your reminder **"${out.result.reminder.title}"**. Should I delete it?`,
      actions,
      toolsUsed,
      taskPlan: {
        goal: 'Delete Reminder',
        phase: 'awaiting_confirmation',
        currentStepIndex: 1,
        steps: [
          { id: '1', label: `Located "${out.result.reminder.title}"`, status: 'completed' },
          { id: '2', label: 'Confirm deletion', status: 'awaiting_confirmation' },
        ],
      },
      taskState: {
        workflow: 'idle',
        pendingConfirmation: toPendingConfirmation(out.clientAction?.payload),
      },
      memoryPatch: {},
    };
  }

  // ==========================================================
  // 2. CANCEL APPOINTMENT INTENT ("Cancel my appointment", "Cancel my previous booking")
  // ==========================================================
  if (/\b(cancel|abort)\b.*\b(appointment|booking|visit|consultation)\b/i.test(lower)) {
    if (!toolCtx.userId) {
      return {
        handled: true,
        reply: 'Please sign in first so I can verify and manage your appointments safely.',
        actions: [],
        toolsUsed: [],
        taskState: { workflow: 'idle' },
        memoryPatch: {},
      };
    }
    const targetDate = resolveNaturalDate(trimmed) || undefined;
    const target = resolveUserAppointment(toolCtx.userId, {
      appointmentId: state.lastBookedAppointmentId || toolCtx.sessionMemory?.lastReferencedAppointment?.id,
      targetDate,
    });
    if (!target) {
      return {
        handled: true,
        reply: 'I checked your account and found no active upcoming appointments to cancel.',
        actions: [],
        toolsUsed: ['cancel_appointment'],
        taskPlan: {
          goal: 'Cancel Appointment',
          phase: 'failed',
          currentStepIndex: 0,
          steps: [{ id: '1', label: 'Find active booking', status: 'failed', detail: 'No upcoming booking found' }],
        },
        taskState: { workflow: 'idle' },
        memoryPatch: {},
      };
    }

    const out = await executeRegisteredTool(
      'cancel_appointment',
      { appointmentId: target.id, confirmed: false },
      toolCtx
    );
    toolsUsed.push(out.toolName);
    if (out.clientAction) actions.push(out.clientAction);

    const pendingConf = out.clientAction?.payload;
    return {
      handled: true,
      reply: `I found your appointment with **${target.doctor_name}** on **${target.date}** at **${formatReadableTime(
        target.time_slot
      )}**. Should I cancel this appointment?`,
      actions,
      toolsUsed,
      taskPlan: {
        goal: 'Cancel Appointment',
        phase: 'awaiting_confirmation',
        currentStepIndex: 1,
        steps: [
          { id: '1', label: `Found booking with ${target.doctor_name}`, status: 'completed' },
          { id: '2', label: 'Awaiting your confirmation to cancel', status: 'awaiting_confirmation' },
        ],
      },
      taskState: {
        workflow: 'cancel_appointment',
        targetAppointmentId: target.id,
        pendingConfirmation: toPendingConfirmation(pendingConf),
      },
      memoryPatch: {
        lastReferencedAppointment: {
          id: target.id,
          doctorName: target.doctor_name,
          date: target.date,
          timeSlot: target.time_slot,
          status: target.status,
        },
      },
    };
  }

  // ==========================================================
  // 3. RESCHEDULE APPOINTMENT INTENT ("Reschedule...", "Change it to 11 AM" when NOT picking slots in direct_booking)
  // ==========================================================
  const isRescheduleIntent =
    /\b(reschedule|move|postpone|prepone)\b.*\b(appointment|booking|visit)\b/i.test(lower) ||
    (state.workflow !== 'direct_booking' &&
      /\b(change|move|shift)\s+(it|my\s+appointment|that)\s+to\b/i.test(lower));

  if (isRescheduleIntent) {
    if (!toolCtx.userId) {
      return {
        handled: true,
        reply: 'Please sign in first so I can verify and reschedule your appointment.',
        actions: [],
        toolsUsed: [],
        taskState: { workflow: 'idle' },
        memoryPatch: {},
      };
    }

    const target = resolveUserAppointment(toolCtx.userId, {
      appointmentId: state.targetAppointmentId || state.lastBookedAppointmentId || toolCtx.sessionMemory?.lastReferencedAppointment?.id,
    });
    if (!target) {
      return {
        handled: true,
        reply: 'I could not find an active upcoming appointment on your account to reschedule.',
        actions: [],
        toolsUsed: ['reschedule_appointment'],
        taskState: { workflow: 'idle' },
        memoryPatch: {},
      };
    }

    const newDate = resolveNaturalDate(trimmed) || target.date;
    const newTime = resolveNaturalTime(trimmed);
    if (!newTime) {
      return {
        handled: true,
        reply: `Sure — I found your appointment with **${target.doctor_name}** on **${target.date}** at **${formatReadableTime(
          target.time_slot
        )}**. What new date or time would you prefer?`,
        actions: [],
        toolsUsed: [],
        taskPlan: {
          goal: 'Reschedule Appointment',
          phase: 'collecting_info',
          currentStepIndex: 1,
          steps: [
            { id: '1', label: `Selected ${target.doctor_name}`, status: 'completed' },
            { id: '2', label: 'Ask for new date/time', status: 'in_progress' },
          ],
        },
        taskState: {
          workflow: 'reschedule_appointment',
          targetAppointmentId: target.id,
        },
        memoryPatch: {},
      };
    }

    const out = await executeRegisteredTool(
      'reschedule_appointment',
      { appointmentId: target.id, newDate, newTime, confirmed: false },
      toolCtx
    );
    toolsUsed.push(out.toolName);
    if (out.clientAction) actions.push(out.clientAction);

    return {
      handled: true,
      reply: `Your appointment with **${target.doctor_name}** can be moved to **${newDate}** at **${formatReadableTime(
        newTime
      )}**. Would you like me to confirm this reschedule?`,
      actions,
      toolsUsed,
      taskPlan: {
        goal: 'Reschedule Appointment',
        phase: 'awaiting_confirmation',
        currentStepIndex: 1,
        steps: [
          { id: '1', label: `Locate ${target.doctor_name} appointment`, status: 'completed' },
          { id: '2', label: `Confirm reschedule to ${newDate} ${formatReadableTime(newTime)}`, status: 'awaiting_confirmation' },
        ],
      },
      taskState: {
        workflow: 'reschedule_appointment',
        targetAppointmentId: target.id,
        pendingConfirmation: toPendingConfirmation(out.clientAction?.payload),
      },
      memoryPatch: {},
    };
  }

  // ==========================================================
  // 4. CONTINUATION OF RESCHEDULE FLOW
  // ==========================================================
  if (state.workflow === 'reschedule_appointment' && state.targetAppointmentId) {
    const newTime = resolveNaturalTime(trimmed);
    const newDate = resolveNaturalDate(trimmed);
    if (newTime || newDate) {
      const target = resolveUserAppointment(toolCtx.userId!, { appointmentId: state.targetAppointmentId });
      if (target) {
        const finalDate = newDate || target.date;
        const finalTime = newTime || target.time_slot;
        const out = await executeRegisteredTool(
          'reschedule_appointment',
          { appointmentId: target.id, newDate: finalDate, newTime: finalTime, confirmed: false },
          toolCtx
        );
        toolsUsed.push(out.toolName);
        if (out.clientAction) actions.push(out.clientAction);
        return {
          handled: true,
          reply: `Ready to reschedule **${target.doctor_name}** to **${finalDate}** at **${formatReadableTime(
            finalTime
          )}**. Shall I confirm?`,
          actions,
          toolsUsed,
          taskState: {
            ...state,
            pendingConfirmation: toPendingConfirmation(out.clientAction?.payload),
          },
          memoryPatch: {},
        };
      }
    }
  }

  // ==========================================================
  // 5. MULTI-STEP DIRECT APPOINTMENT BOOKING WORKFLOW
  // (Supports: "book an appointment with a doctor tomorrow", "I need a cardiologist",
  //  "Tomorrow", "Around 10 AM", "What about 11 AM?", "Okay book that one", "Second option")
  // Note: If user describes physical symptoms or asks for "nearby" / "near me" / "hospital",
  // allow Smart Clinic Discovery in ai.ts to handle clinic/hospital geolocation discovery!
  // ==========================================================
  const explicitNearbyHospitalOrSymptoms =
    /\b(near\s*me|nearby|nearest|clinic\s+near|hospital\s+near|around\s+me|pincode|pin\s*code)\b/i.test(lower) ||
    /\b(fever|pain|rash|cough|cold|itch|acne|headache|bleeding|dizzy|nausea|nauseous|symptom|hurt|swelling|infection)\b/i.test(lower);

  const detectedSpec = extractSpecialtyFromText(trimmed);
  const detectedDate = resolveNaturalDate(trimmed);
  const detectedTime = resolveNaturalTime(trimmed);
  const isDirectBookingStart =
    !explicitNearbyHospitalOrSymptoms &&
    ((/\b(book|schedule)\b.*\b(appointment|doctor|visit|consultation)\b/i.test(lower) &&
      Boolean(detectedSpec || detectedDate || detectedTime || /\bwith\s+a\s+doctor\b/i.test(lower))) ||
      (state.workflow === 'idle' && Boolean(detectedSpec) && /\bneed\s+a\b|\bwant\s+to\s+see\b|\bbook\b/i.test(lower)));

  if (isDirectBookingStart || state.workflow === 'direct_booking') {
    const nextState: AgentTaskState = {
      ...state,
      workflow: 'direct_booking',
      specialty: detectedSpec || state.specialty,
      preferredDate: detectedDate || state.preferredDate,
      preferredTime: detectedTime || state.preferredTime,
    };

    // Check if user selected one of the shown candidate options ("book that one", "second option")
    if (nextState.candidateOptions && nextState.candidateOptions.length > 0) {
      const picked = resolveOptionSelection(trimmed, nextState.candidateOptions);
      if (picked && (/\b(book|select|choose|pick|take|confirm|that\s+one|second|first|third|option)\b/i.test(lower))) {
        const confirmOut = await executeRegisteredTool(
          'book_appointment',
          {
            doctorId: picked.doctorId,
            date: picked.date,
            timeSlot: picked.timeSlot,
            symptoms: nextState.symptoms || `${picked.specialization} consultation`,
            confirmed: false,
          },
          toolCtx
        );
        toolsUsed.push(confirmOut.toolName);
        if (confirmOut.clientAction) actions.push(confirmOut.clientAction);

        return {
          handled: true,
          reply: `You selected **${picked.doctorName}** (${picked.specialization}) at **${picked.clinicName}** on **${picked.date}** at **${formatReadableTime(
            picked.timeSlot
          )}**${
            picked.consultationFee !== null ? ` (Fee: ₹${picked.consultationFee})` : ''
          }. Shall I confirm the booking?`,
          actions,
          toolsUsed,
          taskPlan: {
            goal: 'Book Doctor Appointment',
            phase: 'awaiting_confirmation',
            currentStepIndex: 2,
            steps: [
              { id: '1', label: `Collect ${picked.specialization} requirements`, status: 'completed' },
              { id: '2', label: 'Check live available slots', tool: 'search_available_appointments', status: 'completed' },
              { id: '3', label: 'Confirm appointment booking', status: 'awaiting_confirmation' },
            ],
          },
          taskState: {
            ...nextState,
            selectedOption: picked,
            pendingConfirmation: toPendingConfirmation(confirmOut.clientAction?.payload),
          },
          memoryPatch: {},
        };
      }
    }

    // Check missing specialist
    if (!nextState.specialty) {
      return {
        handled: true,
        reply: 'Sure! Which medical specialist would you like to see (for example, a Cardiologist, General Physician, or Dermatologist)?',
        actions: [],
        toolsUsed: [],
        taskPlan: {
          goal: 'Book Doctor Appointment',
          phase: 'collecting_info',
          currentStepIndex: 0,
          steps: [
            { id: '1', label: 'Identify required medical specialist', status: 'in_progress' },
            { id: '2', label: 'Choose date & preferred time', status: 'pending' },
            { id: '3', label: 'Check real available slots', status: 'pending' },
            { id: '4', label: 'Confirm & book appointment', status: 'pending' },
          ],
        },
        taskState: nextState,
        memoryPatch: {},
      };
    }

    // Check missing date
    if (!nextState.preferredDate) {
      return {
        handled: true,
        reply: `Got it — a **${nextState.specialty}**. What date would you prefer (e.g., today, tomorrow, or next Monday)?`,
        actions: [],
        toolsUsed: [],
        taskPlan: {
          goal: `Book ${nextState.specialty} Appointment`,
          phase: 'collecting_info',
          currentStepIndex: 1,
          steps: [
            { id: '1', label: `Specialist: ${nextState.specialty}`, status: 'completed' },
            { id: '2', label: 'Collect preferred date & time', status: 'in_progress' },
            { id: '3', label: 'Check live doctor slots', status: 'pending' },
            { id: '4', label: 'Confirm booking', status: 'pending' },
          ],
        },
        taskState: nextState,
        memoryPatch: {},
      };
    }

    // Check missing time when user hasn't asked to just search the whole day
    if (!nextState.preferredTime && !/\b(any\s*time|show\s*slots|available)\b/i.test(lower)) {
      return {
        handled: true,
        reply: `What time works best for your **${nextState.specialty}** appointment on **${nextState.preferredDate}** (for example, 10 AM or 4 PM)?`,
        actions: [],
        toolsUsed: [],
        taskPlan: {
          goal: `Book ${nextState.specialty} Appointment`,
          phase: 'collecting_info',
          currentStepIndex: 1,
          steps: [
            { id: '1', label: `Specialist: ${nextState.specialty}`, status: 'completed' },
            { id: '2', label: `Date: ${nextState.preferredDate} — awaiting time`, status: 'in_progress' },
            { id: '3', label: 'Check live doctor slots', status: 'pending' },
            { id: '4', label: 'Confirm booking', status: 'pending' },
          ],
        },
        taskState: nextState,
        memoryPatch: {},
      };
    }

    // Search real verified MediMate doctors & slots for specialty + date + time!
    const searchOut = await executeRegisteredTool(
      'search_available_appointments',
      {
        specialty: nextState.specialty,
        date: nextState.preferredDate,
        preferredTime: nextState.preferredTime,
      },
      toolCtx
    );
    toolsUsed.push(searchOut.toolName);
    if (searchOut.clientAction) actions.push(searchOut.clientAction);

    const options: AppointmentOptionCard[] = searchOut.result?.options || [];
    if (!searchOut.ok || options.length === 0) {
      // Fallback honestly if specialty isn't registered locally: suggest nearby discovery
      return {
        handled: true,
        reply: `${searchOut.result?.message || `No live MediMate slots were found for ${nextState.specialty} on ${nextState.preferredDate}.`} Would you like me to search nearby external clinics/hospitals in your area instead?`,
        actions: [],
        toolsUsed,
        taskPlan: {
          goal: `Book ${nextState.specialty} Appointment`,
          phase: 'failed',
          currentStepIndex: 2,
          steps: [
            { id: '1', label: `Specialist: ${nextState.specialty}`, status: 'completed' },
            { id: '2', label: 'Check live doctor slots', tool: 'search_available_appointments', status: 'failed', detail: searchOut.result?.message },
          ],
        },
        taskState: { ...nextState, candidateOptions: [] },
        memoryPatch: {},
      };
    }

    const summaryLines = options
      .map(
        o =>
          `Option ${o.optionNumber}: **${o.doctorName}** (${o.specialization}) at ${o.clinicName} — **${formatReadableTime(
            o.timeSlot
          )}**${o.consultationFee !== null ? ` • ₹${o.consultationFee}` : ''} (Other slots: ${o.availableSlots
            .slice(0, 4)
            .map(formatReadableTime)
            .join(', ')})`
      )
      .join('\n');

    return {
      handled: true,
      reply: `I checked live availability for **${nextState.specialty}** on **${nextState.preferredDate}**${
        nextState.preferredTime ? ` around **${formatReadableTime(nextState.preferredTime)}**` : ''
      }:\n\n${summaryLines}\n\nSay **"Book that one"** or pick an option card below (or ask for another time like *"What about 11 AM?"*).`,
      actions,
      toolsUsed,
      taskPlan: {
        goal: `Book ${nextState.specialty} Appointment`,
        phase: 'executing',
        currentStepIndex: 2,
        steps: [
          { id: '1', label: `Specialist: ${nextState.specialty}`, status: 'completed' },
          { id: '2', label: `Target: ${nextState.preferredDate}`, status: 'completed' },
          { id: '3', label: `Found ${options.length} available doctor(s)`, tool: 'search_available_appointments', status: 'completed' },
          { id: '4', label: 'Select option & confirm booking', status: 'in_progress' },
        ],
      },
      taskState: {
        ...nextState,
        candidateOptions: options,
      },
      memoryPatch: {},
    };
  }

  // ==========================================================
  // 6. MULTI-STEP DOCTOR VISIT PREPARATION WORKFLOW (Section 6 Example 1)
  // ==========================================================
  if (
    /\b(prepare|prep|get\s+ready)\b.*\b(appointment|doctor|visit|consultation)\b/i.test(lower)
  ) {
    if (!toolCtx.userId) {
      return {
        handled: true,
        reply: 'Please sign in so I can retrieve your upcoming appointment and medical records to prepare your visit.',
        actions: [],
        toolsUsed: [],
        taskState: { workflow: 'idle' },
        memoryPatch: {},
      };
    }
    const targetDate = resolveNaturalDate(trimmed) || undefined;
    const prepOut = await executeRegisteredTool(
      'prepare_doctor_visit',
      { date: targetDate, saveNotes: /\b(save|store|note)\b/i.test(lower) },
      toolCtx
    );
    toolsUsed.push(prepOut.toolName);

    const prep = prepOut.result;
    const reply =
      `${prep.notes}\n\n**Recommended Questions for Your Doctor:**\n${prep.questions
        .map((q: string, i: number) => `${i + 1}. ${q}`)
        .join('\n')}` +
      (prep.savedNote
        ? '\n\n✅ I have saved these preparation notes to your Sakhi profile memory.'
        : '\n\nWould you like me to save these preparation notes or set a reminder before your appointment?');

    return {
      handled: true,
      reply,
      actions: [],
      toolsUsed,
      taskPlan: {
        goal: 'Prepare for Doctor Appointment',
        phase: 'completed',
        currentStepIndex: 2,
        steps: [
          { id: '1', label: 'Retrieve upcoming appointment', status: 'completed' },
          { id: '2', label: 'Compile allergies, medications & reports', tool: 'prepare_doctor_visit', status: 'completed' },
          { id: '3', label: 'Organize doctor questions', status: 'completed' },
        ],
      },
      taskState: {
        workflow: 'visit_preparation',
        visitPrepNotes: `${prep.notes}\n${prep.questions.join('\n')}`,
      },
      memoryPatch: {},
    };
  }

  // Save preparation notes on follow-up ("save these notes" / "yes save it")
  if (state.workflow === 'visit_preparation' && /\b(save|store|remember|keep)\b/i.test(lower) && state.visitPrepNotes && toolCtx.userId) {
    const out = await executeRegisteredTool(
      'save_user_memory',
      { key: `visit_prep_${new Date().toISOString().split('T')[0]}`, value: state.visitPrepNotes, consentGranted: true },
      toolCtx
    );
    toolsUsed.push(out.toolName);
    return {
      handled: true,
      reply: out.ok
        ? 'Done! I saved your doctor visit preparation notes securely to your Sakhi memory.'
        : out.result?.error || 'Could not save preparation notes.',
      actions: [],
      toolsUsed,
      taskState: { workflow: 'idle' },
      memoryPatch: {},
    };
  }

  // ==========================================================
  // 7. DAILY SCHEDULE & CALENDAR ("What appointments do I have tomorrow?", "Check my schedule")
  // ==========================================================
  if (
    /\b(what\s+appointments\s+do\s+i\s+have|check\s+my\s+schedule|my\s+schedule|daily\s+schedule|today'?s\s+schedule|tomorrow'?s\s+schedule|what'?s\s+on\s+my\s+calendar)\b/i.test(
      lower
    )
  ) {
    if (!toolCtx.userId) {
      return {
        handled: true,
        reply: 'Please sign in so I can inspect your personal schedule and appointments.',
        actions: [],
        toolsUsed: [],
        taskState: { workflow: 'idle' },
        memoryPatch: {},
      };
    }
    const targetDate = resolveNaturalDate(trimmed) || defaultTomorrowStr();
    const effectiveDate = /\btoday\b/i.test(lower)
      ? resolveNaturalDate('today')!
      : resolveNaturalDate(trimmed) || resolveNaturalDate('today')!;

    const out = await executeRegisteredTool('get_daily_schedule', { date: effectiveDate }, toolCtx);
    toolsUsed.push(out.toolName);
    const s = out.result;

    const parts: string[] = [`📅 **Your Schedule for ${s.date}:**`];
    parts.push(
      s.appointments.length > 0
        ? `• **Appointments (${s.appointments.length}):** ${s.appointments
            .map((a: any) => `${a.doctor_name} at ${formatReadableTime(a.time_slot)} (${a.status})`)
            .join('; ')}`
        : '• **Appointments:** None scheduled for this date.'
    );
    parts.push(
      s.reminders.length > 0
        ? `• **Reminders (${s.reminders.length}):** ${s.reminders.map((r: any) => r.title).join('; ')}`
        : `• **Reminders on ${s.date}:** None (${s.totalPendingReminders} total pending).`
    );
    if (s.medications.length > 0) {
      parts.push(
        `• **Active Medications (${s.medications.length}):** ${s.medications
          .map((m: any) => `${m.name} (${m.dosage})`)
          .join(', ')}`
      );
    }

    return {
      handled: true,
      reply: parts.join('\n'),
      actions: [],
      toolsUsed,
      taskPlan: {
        goal: `Retrieve Schedule for ${s.date}`,
        phase: 'completed',
        currentStepIndex: 0,
        steps: [
          { id: '1', label: 'Query appointments, reminders & medications', tool: 'get_daily_schedule', status: 'completed' },
        ],
      },
      taskState: { workflow: 'idle' },
      memoryPatch: {},
    };
  }

  // ==========================================================
  // 8. NATURAL REMINDER CREATION ("Remind me about my meeting tomorrow", "Create a reminder for next Monday")
  // ==========================================================
  const remCreateMatch =
    trimmed.match(/\bremind\s+me\s+(?:about|to)\s+(.+)$/i) ||
    trimmed.match(/\b(?:create|set|add)\s+(?:a\s+)?reminder\s+(?:for|about|to)?\s*(.+)$/i);
  if (remCreateMatch && !/\b(show|list|delete|cancel|remove|what\s+are)\b/i.test(lower)) {
    if (!toolCtx.userId) {
      return {
        handled: true,
        reply: 'Please sign in so I can store and schedule your reminders.',
        actions: [],
        toolsUsed: [],
        taskState: { workflow: 'idle' },
        memoryPatch: {},
      };
    }

    const rawRemainder = remCreateMatch[1].trim();
    const resolvedDateStr = resolveNaturalDate(rawRemainder) || resolveNaturalDate('today')!;
    const resolvedTimeStr = resolveNaturalTime(rawRemainder) || '09:00';

    const cleanTitle = rawRemainder
      .replace(/\b(for|at|on)\s+(today|tomorrow|next\s+\w+|this\s+\w+|\d{4}-\d{2}-\d{2})\b/gi, '')
      .replace(/\b(at|around|by)\s+\d{1,2}(?::\d{2})?\s*(?:am|pm|a\.m\.|p\.m\.)?\b/gi, '')
      .replace(/\b(today|tomorrow|tonight|next\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday))\b/gi, '')
      .replace(/^my\s+/i, '')
      .replace(/\s+/g, ' ')
      .trim() || 'Health Reminder';

    const targetIso = formatIstIso(resolvedDateStr, resolvedTimeStr);
    const out = await executeRegisteredTool(
      'create_reminder',
      { title: cleanTitle, remindAtIso: targetIso },
      toolCtx
    );
    toolsUsed.push(out.toolName);
    if (out.clientAction) actions.push(out.clientAction);
    if (out.memoryPatch) Object.assign(memoryPatch, out.memoryPatch);

    return {
      handled: true,
      reply: out.ok
        ? `Done! I scheduled a reminder **"${cleanTitle}"** for **${resolvedDateStr}** at **${formatReadableTime(
            resolvedTimeStr
          )}**.`
        : out.result?.error || 'Could not create reminder.',
      actions,
      toolsUsed,
      taskPlan: {
        goal: 'Create & Schedule Reminder',
        phase: out.ok ? 'completed' : 'failed',
        currentStepIndex: 0,
        steps: [
          {
            id: '1',
            label: `Schedule "${cleanTitle}" on ${resolvedDateStr} ${formatReadableTime(resolvedTimeStr)}`,
            tool: 'create_reminder',
            status: out.ok ? 'completed' : 'failed',
          },
        ],
      },
      taskState: { workflow: 'idle' },
      memoryPatch,
    };
  }

  // ==========================================================
  // 9. REAL WEB SEARCH & WEBPAGE SUMMARIZATION (Section 2C)
  // ==========================================================
  const summarizeMatch = trimmed.match(/\b(?:summarize|summary\s+of|read)\s+(https?:\/\/\S+|[a-z0-9.-]+\.[a-z]{2,}\S*)/i);
  if (summarizeMatch) {
    const out = await executeRegisteredTool('summarize_webpage', { url: summarizeMatch[1] }, toolCtx);
    toolsUsed.push(out.toolName);
    return {
      handled: true,
      reply: out.ok
        ? `📄 **Webpage Summary — ${out.result.title}** (${out.result.url}):\n\n${out.result.summary}`
        : `I could not summarize that webpage: ${out.result?.error}`,
      actions: [],
      toolsUsed,
      taskPlan: {
        goal: 'Summarize Public Webpage',
        phase: out.ok ? 'completed' : 'failed',
        currentStepIndex: 0,
        steps: [
          { id: '1', label: `Fetch & summarize ${summarizeMatch[1]}`, tool: 'summarize_webpage', status: out.ok ? 'completed' : 'failed' },
        ],
      },
      taskState: { workflow: 'idle' },
      memoryPatch: {},
    };
  }

  const webSearchMatch = trimmed.match(
    /^(?:search(?:\s+the\s+web|\s+online)?\s+for|look\s+up|find\s+information\s+about|latest\s+medical\s+research\s+on)\s+(.+)$/i
  );
  if (webSearchMatch && !/\b(hospital|clinic|doctor|nearby|near\s*me)\b/i.test(lower)) {
    const queryTopic = webSearchMatch[1].trim();
    const out = await executeRegisteredTool('search_web_info', { query: queryTopic }, toolCtx);
    toolsUsed.push(out.toolName);
    const items: any[] = out.result?.results || [];
    return {
      handled: true,
      reply:
        out.ok && items.length > 0
          ? `🔎 **Verified Search Results for "${queryTopic}":**\n\n${items
              .map(
                (r, i) =>
                  `${i + 1}. **${r.title}** (${r.source.toUpperCase()})\n   ${r.snippet}\n   Source: ${r.url}`
              )
              .join('\n\n')}`
          : out.result?.error || `No live search results were returned for "${queryTopic}".`,
      actions: [],
      toolsUsed,
      taskPlan: {
        goal: `Search Live Information: "${queryTopic}"`,
        phase: out.ok ? 'completed' : 'failed',
        currentStepIndex: 0,
        steps: [
          { id: '1', label: 'Query PubMed / Wikipedia / DuckDuckGo', tool: 'search_web_info', status: out.ok ? 'completed' : 'failed' },
        ],
      },
      taskState: { workflow: 'idle' },
      memoryPatch: {},
    };
  }

  return null;
}
