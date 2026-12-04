// ============================================
// MediMate Sakhi AI - Cross-Platform Device Actions
// Safely bridges Laptop Browser & Android (Web + Native)
// ============================================

export interface AndroidBridgeInterface {
  isNativeApp?: () => boolean;
  isWakeWordServiceRunning?: () => boolean;
  startWakeWordService?: () => void;
  stopWakeWordService?: () => void;
  setListeningLanguage?: (lang: string) => void;
  openDialer?: (phoneNumber: string) => boolean;
  openSmsComposer?: (phoneNumber: string, messageBody: string) => boolean;
  hasContactsPermission?: () => boolean;
  requestContactsPermission?: () => void;
  getDeviceContactsJson?: () => string;
  scheduleLocalNotification?: (id: string, title: string, body: string, triggerAtMillis: number) => boolean;
  hasMicrophonePermission?: () => boolean;
  requestMicrophonePermission?: () => void;
}

export function getAndroidBridge(): AndroidBridgeInterface | null {
  if (typeof window === 'undefined') return null;
  const bridge = (window as any).AndroidSakhiBridge as AndroidBridgeInterface | undefined;
  return bridge || null;
}

export function isNativeAndroidHost(): boolean {
  const bridge = getAndroidBridge();
  if (!bridge) return false;
  if (typeof bridge.isNativeApp === 'function') {
    return bridge.isNativeApp();
  }
  return true;
}

export function isAndroidBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /android/i.test(navigator.userAgent);
}

export function sanitizePhoneNumber(phone: string): string {
  return (phone || '').replace(/[^\d+*#]/g, '');
}

function triggerHiddenAnchor(href: string, targetBlank = false): boolean {
  try {
    const a = document.createElement('a');
    a.href = href;
    if (targetBlank) {
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
    }
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    return true;
  } catch {
    return false;
  }
}

export function launchPhoneDialer(phone: string): { ok: boolean; method: string; message: string } {
  const clean = sanitizePhoneNumber(phone);
  if (!clean) {
    return { ok: false, method: 'none', message: 'No valid phone number was provided.' };
  }

  const bridge = getAndroidBridge();
  if (bridge?.openDialer) {
    try {
      const opened = bridge.openDialer(clean);
      if (opened) {
        return { ok: true, method: 'android_native_dialer', message: `Opened phone dialer for ${phone}.` };
      }
    } catch {
      // Fallback to tel: link below
    }
  }

  const launched = triggerHiddenAnchor(`tel:${clean}`);
  if (launched) {
    return {
      ok: true,
      method: 'tel_link',
      message: `Dialer prompt launched for ${phone}. Complete the call in your device's phone handler.`,
    };
  }
  return { ok: false, method: 'failed', message: 'Unable to launch phone dialer in this browser.' };
}

export function launchSmsComposer(phone: string, body: string): { ok: boolean; method: string; message: string } {
  const clean = sanitizePhoneNumber(phone);
  if (!clean) {
    return { ok: false, method: 'none', message: 'Recipient phone number is missing.' };
  }

  const bridge = getAndroidBridge();
  if (bridge?.openSmsComposer) {
    try {
      const opened = bridge.openSmsComposer(clean, body);
      if (opened) {
        return { ok: true, method: 'android_native_sms', message: `Opened SMS composer for ${phone}. Review and tap Send.` };
      }
    } catch {
      // Fallback to sms: URI
    }
  }

  const sep = /iphone|ipad|ipod/i.test(navigator.userAgent) ? '&' : '?';
  const smsUri = `sms:${clean}${sep}body=${encodeURIComponent(body || '')}`;
  const launched = triggerHiddenAnchor(smsUri);
  if (launched) {
    return {
      ok: true,
      method: 'sms_uri',
      message: `Prepared SMS composer for ${phone}. Review the message and confirm sending in your SMS app.`,
    };
  }
  return { ok: false, method: 'failed', message: 'Unable to open SMS messaging app on this device.' };
}

export function launchWhatsAppComposer(phone: string, body: string): { ok: boolean; message: string } {
  const digits = (phone || '').replace(/[^\d]/g, '');
  if (!digits) {
    return { ok: false, message: 'Recipient phone number is missing for WhatsApp.' };
  }
  const url = `https://wa.me/${digits}?text=${encodeURIComponent(body || '')}`;
  const win = window.open(url, '_blank', 'noopener,noreferrer');
  if (!win) {
    return {
      ok: false,
      message: 'Browser popup blocker prevented opening WhatsApp. Please allow popups or use the Open Link button.',
    };
  }
  return { ok: true, message: `Opened messaging window for ${phone}. Tap Send inside WhatsApp to deliver it.` };
}

export function launchSafeExternalWebsite(url: string): { ok: boolean; message: string } {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') {
      return { ok: false, message: 'Blocked non-HTTPS destination for your security.' };
    }
    const win = window.open(parsed.toString(), '_blank', 'noopener,noreferrer');
    if (!win) {
      return {
        ok: false,
        message: `Your browser blocked the new tab for ${parsed.hostname}. Please allow popups or tap the link directly.`,
      };
    }
    return { ok: true, message: `Opened ${parsed.hostname} in a new tab.` };
  } catch {
    return { ok: false, message: 'Invalid website URL.' };
  }
}

// Active Reminder Timers Map
const activeReminderTimers = new Map<string, ReturnType<typeof setTimeout>>();

export async function requestAppNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission === 'default') {
    try {
      return await Notification.requestPermission();
    } catch {
      return Notification.permission;
    }
  }
  return Notification.permission;
}

export async function showInstantNotification(title: string, body: string): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        await reg.showNotification(title, {
          body,
          icon: '/medimate-logo.svg',
          badge: '/medimate-logo.svg',
        });
        return true;
      }
    }
    new Notification(title, { body, icon: '/medimate-logo.svg' });
    return true;
  } catch {
    return false;
  }
}

export async function scheduleReminderNotification(
  reminder: { id: string; title: string; remindAt: string; description?: string },
  onFire?: (reminder: { id: string; title: string; remindAt: string; description?: string }) => void
): Promise<{ scheduled: boolean; permission: string }> {
  const triggerAtMs = new Date(reminder.remindAt).getTime();
  if (isNaN(triggerAtMs)) {
    return { scheduled: false, permission: 'invalid_date' };
  }

  // Cancel existing timer for this ID
  cancelScheduledReminder(reminder.id);

  // Use native Android alarm/notification if running in Android host
  const bridge = getAndroidBridge();
  if (bridge?.scheduleLocalNotification) {
    try {
      bridge.scheduleLocalNotification(
        reminder.id,
        `MediMate Reminder: ${reminder.title}`,
        reminder.description || 'Scheduled by Sakhi AI',
        triggerAtMs
      );
    } catch {
      // Continue with web fallback timer
    }
  }

  const permission = await requestAppNotificationPermission();
  const delayMs = Math.max(0, triggerAtMs - Date.now());

  // Schedule web timer if within ~24 days (browser setTimeout safe max)
  if (delayMs <= 2147483647) {
    const timer = setTimeout(() => {
      activeReminderTimers.delete(reminder.id);
      showInstantNotification(
        `Sakhi Reminder: ${reminder.title}`,
        reminder.description || 'It is time for your scheduled reminder.'
      );
      onFire?.(reminder);
    }, delayMs);
    activeReminderTimers.set(reminder.id, timer);
  }

  return { scheduled: true, permission };
}

export function cancelScheduledReminder(reminderId: string): void {
  const existing = activeReminderTimers.get(reminderId);
  if (existing) {
    clearTimeout(existing);
    activeReminderTimers.delete(reminderId);
  }
}

export async function importDeviceContactsIfSupported(): Promise<{
  supported: boolean;
  contacts: Array<{ name: string; phone: string; relation?: string }>;
  error?: string;
}> {
  // 1. Native Android Bridge Contacts
  const bridge = getAndroidBridge();
  if (bridge?.getDeviceContactsJson) {
    if (bridge.hasContactsPermission && !bridge.hasContactsPermission()) {
      bridge.requestContactsPermission?.();
      return {
        supported: true,
        contacts: [],
        error: 'Please approve Contacts permission in Android and tap Import again.',
      };
    }
    try {
      const jsonStr = bridge.getDeviceContactsJson();
      const parsed = JSON.parse(jsonStr || '[]');
      return { supported: true, contacts: Array.isArray(parsed) ? parsed : [] };
    } catch {
      return { supported: true, contacts: [], error: 'Unable to read Android contacts.' };
    }
  }

  // 2. Web Contact Picker API (Supported in Chrome on Android)
  const navContacts = (navigator as any).contacts;
  if (navContacts && typeof navContacts.select === 'function') {
    try {
      const picked = await navContacts.select(['name', 'tel'], { multiple: true });
      const formatted = (picked || [])
        .filter((p: any) => p.tel?.length > 0)
        .map((p: any) => ({
          name: p.name?.[0] || p.tel[0],
          phone: p.tel[0],
          relation: 'Imported Contact',
        }));
      return { supported: true, contacts: formatted };
    } catch (err: any) {
      return { supported: true, contacts: [], error: err?.message || 'Contact picker cancelled.' };
    }
  }

  return {
    supported: false,
    contacts: [],
    error: 'Device contact picker is only supported on Android Chrome or the Android app. Add contacts manually below.',
  };
}
