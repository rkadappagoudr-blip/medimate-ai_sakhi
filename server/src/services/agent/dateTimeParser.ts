// ============================================
// MediMate AI — Natural Date & Time Resolver (Asia/Kolkata IST)
// Deterministic parsing for phrases like "today", "tomorrow",
// "next Monday", "10 AM", "around 11:30 AM", "8 PM".
// Always grounded in Asia/Kolkata regardless of server OS timezone.
// ============================================

const WEEKDAY_NAMES: Record<string, number> = {
  sunday: 0,
  monday: 1,
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
  friday: 5,
  saturday: 6,
};

const WEEKDAY_SHORT_INDEX: Record<string, number> = {
  sun: 0,
  mon: 1,
  tue: 2,
  wed: 3,
  thu: 4,
  fri: 5,
  sat: 6,
};

export function getIstNowParts(now = new Date()): {
  dateStr: string;
  dayOfWeek: number;
  hour: number;
  minute: number;
} {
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

  const get = (t: string) => parts.find(p => p.type === t)?.value || '';
  const year = get('year');
  const month = get('month');
  const day = get('day');
  const wd = get('weekday').slice(0, 3).toLowerCase();
  return {
    dateStr: `${year}-${month}-${day}`,
    dayOfWeek: WEEKDAY_SHORT_INDEX[wd] ?? now.getDay(),
    hour: parseInt(get('hour'), 10) % 24,
    minute: parseInt(get('minute'), 10),
  };
}

export function getIstTodayYyyyMmDd(now = new Date()): string {
  return getIstNowParts(now).dateStr;
}

export function addDaysYyyyMmDd(baseYyyyMmDd: string, days: number): string {
  const [y, m, d] = baseYyyyMmDd.split('-').map(Number);
  const utc = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  utc.setUTCDate(utc.getUTCDate() + days);
  return utc.toISOString().split('T')[0];
}

export function formatIstIso(dateYyyyMmDd: string, hhmm: string): string {
  const dt = new Date(`${dateYyyyMmDd}T${hhmm}:00+05:30`);
  if (!isNaN(dt.getTime())) {
    return dt.toISOString();
  }
  return new Date().toISOString();
}

export function resolveNaturalDate(input: string, now = new Date()): string | null {
  const text = (input || '').toLowerCase().trim();
  if (!text) return null;

  // Exact YYYY-MM-DD
  const isoMatch = text.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (isoMatch) return isoMatch[1];

  const ist = getIstNowParts(now);

  // Today / tonight / earliest
  if (/\b(today|tonight|this\s+evening|this\s+afternoon|this\s+morning)\b/i.test(text)) {
    return ist.dateStr;
  }

  // Day after tomorrow
  if (/\bday\s+after\s+tomorrow\b/i.test(text)) {
    return addDaysYyyyMmDd(ist.dateStr, 2);
  }

  // Tomorrow
  if (/\btomorrow\b/i.test(text)) {
    return addDaysYyyyMmDd(ist.dateStr, 1);
  }

  // "next <weekday>" or "on <weekday>" or standalone weekday
  const wdMatch = text.match(/\b(?:(next|this)\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/i);
  if (wdMatch) {
    const modifier = (wdMatch[1] || '').toLowerCase();
    const targetDay = WEEKDAY_NAMES[wdMatch[2].toLowerCase()];
    let delta = (targetDay - ist.dayOfWeek + 7) % 7;
    if (delta === 0 || modifier === 'next') {
      delta = delta === 0 ? 7 : delta;
    }
    return addDaysYyyyMmDd(ist.dateStr, delta);
  }

  // "in N days"
  const inDaysMatch = text.match(/\bin\s+(\d{1,2})\s+days?\b/i);
  if (inDaysMatch) {
    return addDaysYyyyMmDd(ist.dateStr, parseInt(inDaysMatch[1], 10));
  }

  return null;
}

export function resolveNaturalTime(input: string): string | null {
  const text = (input || '').toLowerCase().trim();
  if (!text) return null;

  // Match 10 AM, 10:30 AM, 2:00 pm, around 11 am
  const timeMatch = text.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)\b/i);
  if (timeMatch) {
    let hr = parseInt(timeMatch[1], 10);
    const min = parseInt(timeMatch[2] || '0', 10);
    const mer = timeMatch[3].replace(/\./g, '').toLowerCase();
    if (hr < 1 || hr > 12 || min < 0 || min > 59) return null;
    if (mer === 'pm' && hr < 12) hr += 12;
    if (mer === 'am' && hr === 12) hr = 0;
    return `${String(hr).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
  }

  // Match 24h HH:MM
  const h24 = text.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  if (h24) {
    return `${String(parseInt(h24[1], 10)).padStart(2, '0')}:${h24[2]}`;
  }

  if (/\bmorning\b/i.test(text)) return '10:00';
  if (/\bafternoon\b/i.test(text)) return '14:30';
  if (/\bevening\b/i.test(text)) return '17:00';

  return null;
}

export function formatReadableTime(hhmm: string): string {
  const m = (hhmm || '').match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return hhmm;
  const h = parseInt(m[1], 10);
  const min = m[2];
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${min} ${suffix}`;
}
