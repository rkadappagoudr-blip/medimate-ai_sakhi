// ============================================
// ClinicAvailabilityService
// Strictly separates:
// 1. Clinic currently open (open / closed / unverified)
// 2. Doctor currently available (available / unavailable / unverified)
// 3. Appointment slots available (slots_available / no_slots / booking_unsupported)
// Never caches stale availability; always checks live time & live DB slots.
// ============================================

import { query, queryOne } from '../../db/helpers.js';
import type {
  AppointmentSlotStatus,
  ClinicOpenStatus,
  DoctorAvailabilityStatus,
} from '../../../../shared/types.js';
import type { RawClinicCandidate } from './NearbyClinicDiscoveryService.js';

export interface ClinicAvailabilitySnapshot {
  clinicOpenStatus: ClinicOpenStatus;
  operatingHoursText: string | null;
  doctorAvailabilityStatus: DoctorAvailabilityStatus;
  appointmentSlotStatus: AppointmentSlotStatus;
  availableSlotsCount: number | null;
  nextAvailableSlot: string | null;
}

const DAY_TOKENS = ['su', 'mo', 'tu', 'we', 'th', 'fr', 'sa'];
const DEFAULT_MEDIMATE_SLOTS = [
  '09:00', '09:30', '10:00', '10:30', '11:00', '11:30',
  '14:00', '14:30', '15:00', '15:30', '16:00', '16:30',
];

function getIstDateTimeParts(now: Date): {
  dateStr: string;
  dayOfWeek: number;
  minutesOfDay: number;
} {
  // Format reliably in Asia/Kolkata regardless of server OS timezone
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const get = (type: string) => parts.find(p => p.type === type)?.value || '';
  const year = get('year');
  const month = get('month');
  const day = get('day');
  const wdShort = get('weekday').slice(0, 2).toLowerCase();
  const dayOfWeek = Math.max(0, DAY_TOKENS.indexOf(wdShort));
  const hour = parseInt(get('hour'), 10) % 24;
  const minute = parseInt(get('minute'), 10);

  return {
    dateStr: `${year}-${month}-${day}`,
    dayOfWeek,
    minutesOfDay: hour * 60 + minute,
  };
}

function parseTimeToMinutes(hhmm: string): number | null {
  const m = hhmm.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = parseInt(m[1], 10);
  const min = parseInt(m[2], 10);
  if (h < 0 || h > 24 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

function expandDayRange(expr: string): number[] | null {
  const clean = expr.trim().toLowerCase();
  if (!clean) return [0, 1, 2, 3, 4, 5, 6];
  const days = new Set<number>();
  for (const part of clean.split(',')) {
    const p = part.trim();
    const rangeMatch = p.match(/^([a-z]{2})\s*-\s*([a-z]{2})$/);
    if (rangeMatch) {
      const start = DAY_TOKENS.indexOf(rangeMatch[1]);
      const end = DAY_TOKENS.indexOf(rangeMatch[2]);
      if (start === -1 || end === -1) return null;
      let i = start;
      for (let guard = 0; guard < 7; guard++) {
        days.add(i);
        if (i === end) break;
        i = (i + 1) % 7;
      }
    } else if (DAY_TOKENS.includes(p)) {
      days.add(DAY_TOKENS.indexOf(p));
    } else {
      return null;
    }
  }
  return Array.from(days);
}

/**
 * Evaluate standard OSM-style opening_hours strings (e.g. "24/7", "Mo-Sa 09:00-18:00", "Mo-Fr 09:00-13:00,17:00-20:00; Su off").
 */
export function evaluateOpeningHoursString(
  hoursText: string | null | undefined,
  now = new Date()
): ClinicOpenStatus {
  const raw = (hoursText || '').trim();
  if (!raw) return 'unverified';
  if (/^24\s*\/\s*7$/i.test(raw)) return 'open';

  const { dayOfWeek, minutesOfDay } = getIstDateTimeParts(now);
  const rules = raw.split(';').map(r => r.trim()).filter(Boolean);
  let matchedRule = false;
  let isOpen = false;

  for (const rule of rules) {
    // Match optional day expression + time ranges or "off"
    const m = rule.match(/^(?:([A-Za-z,\-\s]+?)\s+)?(off|closed|\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2}(?:\s*,\s*\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2})*)$/i);
    if (!m) continue;

    const dayExpr = (m[1] || '').trim();
    const days = dayExpr ? expandDayRange(dayExpr) : [0, 1, 2, 3, 4, 5, 6];
    if (!days) continue;

    if (!days.includes(dayOfWeek)) continue;
    matchedRule = true;

    const timePart = m[2].trim().toLowerCase();
    if (timePart === 'off' || timePart === 'closed') {
      isOpen = false;
      continue;
    }

    for (const span of timePart.split(',')) {
      const [sStr, eStr] = span.split('-');
      const sMin = parseTimeToMinutes(sStr || '');
      const eMin = parseTimeToMinutes(eStr || '');
      if (sMin === null || eMin === null) continue;
      if (eMin >= sMin) {
        if (minutesOfDay >= sMin && minutesOfDay < eMin) isOpen = true;
      } else {
        // Overnight shift
        if (minutesOfDay >= sMin || minutesOfDay < eMin) isOpen = true;
      }
    }
  }

  if (!matchedRule) {
    // Check if there were rules for other days (like Mo-Fr when today is Su)
    const parsedAnyRule = rules.some(rule =>
      /^(?:([A-Za-z,\-\s]+?)\s+)?(off|closed|\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2})/i.test(rule)
    );
    return parsedAnyRule ? 'closed' : 'unverified';
  }

  return isOpen ? 'open' : 'closed';
}

export function getDoctorAvailableSlotsForDate(
  doctorId: string,
  dateStr: string,
  now = new Date()
): { slots: Array<{ time: string; available: boolean }>; doctorHasSchedule: boolean } {
  const dayOfWeek = new Date(`${dateStr}T00:00:00`).getDay();
  const avail = queryOne(
    'SELECT * FROM doctor_availability WHERE doctor_id = ? AND day_of_week = ?',
    [doctorId, dayOfWeek]
  );

  // If doctor explicitly marked this day inactive
  if (avail && avail.is_active === 0) {
    return { slots: [], doctorHasSchedule: false };
  }

  let candidateSlots = DEFAULT_MEDIMATE_SLOTS;
  if (avail && avail.is_active === 1 && avail.start_time && avail.end_time) {
    const sMin = parseTimeToMinutes(avail.start_time);
    const eMin = parseTimeToMinutes(avail.end_time);
    const dur = Number(avail.slot_duration) > 0 ? Number(avail.slot_duration) : 30;
    if (sMin !== null && eMin !== null && eMin > sMin) {
      const generated: string[] = [];
      for (let m = sMin; m + dur <= eMin; m += dur) {
        const hh = String(Math.floor(m / 60)).padStart(2, '0');
        const mm = String(m % 60).padStart(2, '0');
        generated.push(`${hh}:${mm}`);
      }
      if (generated.length > 0) candidateSlots = generated;
    }
  }

  const booked = query(
    "SELECT time_slot FROM appointments WHERE doctor_id = ? AND date = ? AND status NOT IN ('cancelled')",
    [doctorId, dateStr]
  ).map(b => b.time_slot);

  const istNow = getIstDateTimeParts(now);
  const isToday = dateStr === istNow.dateStr;

  const slots = candidateSlots.map(time => {
    const tMin = parseTimeToMinutes(time) ?? 0;
    const isPastToday = isToday && tMin <= istNow.minutesOfDay;
    return {
      time,
      available: !booked.includes(time) && !isPastToday,
    };
  });

  return { slots, doctorHasSchedule: true };
}

function addDaysToIsoDate(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().split('T')[0];
}

export function findNextAvailableSlots(
  doctorId: string,
  fromDateStr: string,
  now = new Date(),
  maxDaysLookahead = 7
): {
  date: string;
  slots: Array<{ time: string; available: boolean }>;
  openSlots: Array<{ time: string; available: boolean }>;
} | null {
  for (let offset = 0; offset <= maxDaysLookahead; offset++) {
    const candidateDate = addDaysToIsoDate(fromDateStr, offset);
    const { slots, doctorHasSchedule } = getDoctorAvailableSlotsForDate(doctorId, candidateDate, now);
    if (!doctorHasSchedule) continue;
    const openSlots = slots.filter(s => s.available);
    if (openSlots.length > 0) {
      return { date: candidateDate, slots, openSlots };
    }
  }
  return null;
}

export function evaluateClinicAvailability(
  candidate: RawClinicCandidate,
  now = new Date()
): ClinicAvailabilitySnapshot {
  const istNow = getIstDateTimeParts(now);

  // 1. Clinic Open/Closed Status
  let clinicOpenStatus: ClinicOpenStatus = 'unverified';
  if (typeof candidate.providerOpenNow === 'boolean') {
    clinicOpenStatus = candidate.providerOpenNow ? 'open' : 'closed';
  } else if (candidate.operatingHoursText) {
    clinicOpenStatus = evaluateOpeningHoursString(candidate.operatingHoursText, now);
  }

  // 2 & 3. Doctor Availability & Live Appointment Slots (Strictly separate from clinic open status!)
  if (candidate.bookingMode === 'medimate_live' && candidate.doctorId) {
    const { slots, doctorHasSchedule } = getDoctorAvailableSlotsForDate(
      candidate.doctorId,
      istNow.dateStr,
      now
    );

    const openSlots = slots.filter(s => s.available);
    if (doctorHasSchedule && openSlots.length > 0) {
      return {
        clinicOpenStatus,
        operatingHoursText: candidate.operatingHoursText,
        doctorAvailabilityStatus: 'available',
        appointmentSlotStatus: 'slots_available',
        availableSlotsCount: openSlots.length,
        nextAvailableSlot: `${istNow.dateStr} ${openSlots[0].time}`,
      };
    }

    // Look ahead across the next 7 days if today's slots have passed or are full
    const upcoming = findNextAvailableSlots(candidate.doctorId, addDaysToIsoDate(istNow.dateStr, 1), now, 6);
    if (upcoming) {
      return {
        clinicOpenStatus,
        operatingHoursText: candidate.operatingHoursText,
        doctorAvailabilityStatus: 'available',
        appointmentSlotStatus: 'slots_available',
        availableSlotsCount: upcoming.openSlots.length,
        nextAvailableSlot: `${upcoming.date} ${upcoming.openSlots[0].time}`,
      };
    }

    return {
      clinicOpenStatus,
      operatingHoursText: candidate.operatingHoursText,
      doctorAvailabilityStatus: 'unavailable',
      appointmentSlotStatus: 'no_slots',
      availableSlotsCount: 0,
      nextAvailableSlot: null,
    };
  }

  // External directory clinics (unless a connected external provider gave verified availability)
  if (typeof candidate.externalDoctorAvailable === 'boolean') {
    const availStatus: DoctorAvailabilityStatus = candidate.externalDoctorAvailable ? 'available' : 'unavailable';
    const slotsCount = candidate.externalSlotsCount ?? null;
    return {
      clinicOpenStatus,
      operatingHoursText: candidate.operatingHoursText,
      doctorAvailabilityStatus: availStatus,
      appointmentSlotStatus:
        slotsCount !== null ? (slotsCount > 0 ? 'slots_available' : 'no_slots') : 'booking_unsupported',
      availableSlotsCount: slotsCount,
      nextAvailableSlot: null,
    };
  }

  return {
    clinicOpenStatus,
    operatingHoursText: candidate.operatingHoursText,
    doctorAvailabilityStatus: 'unverified',
    appointmentSlotStatus: 'booking_unsupported',
    availableSlotsCount: null,
    nextAvailableSlot: null,
  };
}
