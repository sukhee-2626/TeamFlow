/**
 * Real-life reminder / alarm utilities.
 *
 * Uses the browser Notification API to alert users about upcoming and overdue tasks.
 * Settings and fired-alert keys are stored in localStorage.
 */

import { differenceInMinutes } from 'date-fns';

export interface ReminderSettings {
  enabled: boolean;
  /** Notify this many minutes before the due time. */
  leadMinutes: number;
  /** Also notify when a task becomes overdue. */
  overdueAlerts: boolean;
}

export interface ReminderTask {
  id: string;
  title: string;
  description?: string | null;
  scheduled_at?: string | null;
  deadline?: string | null;
  status?: string;
  priority?: string;
}

const SETTINGS_KEY = 'flowdesk_reminder_settings';
const FIRED_KEY = 'flowdesk_reminder_fired';

const DEFAULT_SETTINGS: ReminderSettings = {
  enabled: false,
  leadMinutes: 30,
  overdueAlerts: true,
};

export function loadReminderSettings(): ReminderSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveReminderSettings(settings: ReminderSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    /* ignore quota errors */
  }
}

export function notificationsSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function notificationPermission(): NotificationPermission | 'unsupported' {
  if (!notificationsSupported()) return 'unsupported';
  return Notification.permission;
}

export async function requestNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (!notificationsSupported()) return 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  if (Notification.permission === 'denied') return 'denied';
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

function loadFiredKeys(): Set<string> {
  try {
    const raw = localStorage.getItem(FIRED_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return new Set(Array.isArray(arr) ? arr : []);
  } catch {
    return new Set();
  }
}

function saveFiredKeys(keys: Set<string>): void {
  try {
    // keep the last 300 keys to avoid unbounded growth
    localStorage.setItem(FIRED_KEY, JSON.stringify(Array.from(keys).slice(-300)));
  } catch {
    /* ignore */
  }
}

/**
 * Check tasks and fire browser notifications for due-soon / overdue tasks.
 * Returns the number of notifications fired.
 */
export function checkReminders(
  tasks: ReminderTask[],
  settings: ReminderSettings,
  now: Date = new Date()
): number {
  if (!settings.enabled) return 0;
  if (!notificationsSupported() || Notification.permission !== 'granted') return 0;

  const fired = loadFiredKeys();
  let notified = 0;

  for (const task of tasks) {
    if (task.status === 'completed') continue;

    const raw = task.scheduled_at ?? task.deadline ?? null;
    if (!raw) continue;

    const due = new Date(raw);
    if (isNaN(due.getTime())) continue;

    const diffMin = differenceInMinutes(due, now); // positive = in future
    const isOverdue = diffMin < 0;
    const isDueSoon = diffMin >= 0 && diffMin <= settings.leadMinutes;
    const key = `${task.id}:${raw}`;

    if (fired.has(key)) continue;

    try {
      if (isOverdue && settings.overdueAlerts) {
        new Notification('FlowDesk — task overdue', {
          body: `${task.title} was due ${Math.abs(diffMin)} min ago`,
          tag: key,
        });
        fired.add(key);
        notified++;
      } else if (isDueSoon) {
        new Notification('FlowDesk — task due soon', {
          body: `${task.title} is due in ${diffMin} min`,
          tag: key,
        });
        fired.add(key);
        notified++;
      }
    } catch {
      /* Notification constructor may throw in some environments */
    }
  }

  if (notified > 0) saveFiredKeys(fired);
  return notified;
}

/**
 * Start a lightweight interval that checks tasks every 30 seconds.
 * Returns a cleanup function.
 */
export function startReminderWatcher(
  getTasks: () => ReminderTask[],
  getSettings: () => ReminderSettings
): () => void {
  const run = () => {
    try {
      checkReminders(getTasks(), getSettings());
    } catch {
      /* never break the app because of reminders */
    }
  };

  // Initial check + interval
  run();
  const interval = window.setInterval(run, 30_000);
  return () => window.clearInterval(interval);
}