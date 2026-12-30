/**
 * Calendar Sync Utilities
 * Generates iCalendar (.ics) files and Google Calendar links for tasks.
 */

import { format } from 'date-fns';

/**
 * Convert a task to a CalendarEvent.
 * Uses scheduled_at for personal tasks, deadline for team tasks.
 */
export function taskToEvent(task: TaskLike): CalendarEvent | null {
  const dateStr = task.scheduled_at ?? task.deadline ?? null;
  if (!dateStr) return null;

  const start = new Date(dateStr);
  if (isNaN(start.getTime())) return null;

  // Default 1-hour duration if no end time
  const end = new Date(start.getTime() + 60 * 60 * 1000);

  const workspaceInfo = task.workspace ? ` • ${task.workspace.name}` : '';
  const sourceLabel = task.source === 'team' ? 'Team' : 'Personal';
  const priorityLabel = task.priority ? ` [${task.priority}]` : '';
  const statusLabel = task.status ? ` • ${task.status}` : '';

  return {
    id: `${task.source || 'task'}-${task.id}`,
    title: `${sourceLabel}: ${task.title}${priorityLabel}`,
    description: [
      task.description,
      workspaceInfo,
      statusLabel,
      task.url ? `View: ${task.url}` : '',
    ]
      .filter(Boolean)
      .join('\n'),
    start,
    end,
    allDay: false,
    url: task.url,
  };
}

/**
 * Generate a full iCalendar (.ics) string from events.
 * Compatible with Google Calendar, Outlook, Apple Calendar, etc.
 */
export function generateICS(events: CalendarEvent[], opts?: {
  prodId?: string;
  calName?: string;
  calDescription?: string;
  timeZone?: string;
}): string {
  const {
    prodId = '-//TeamFlow//Calendar Sync//EN',
    calName = 'TeamFlow Tasks',
    calDescription = 'Synced from TeamFlow schedule',
    timeZone = 'UTC',
  } = opts ?? {};

  const now = new Date();
  const dtstamp = formatUTC(now);

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:${prodId}`,
    `X-WR-CALNAME:${calName}`,
    `X-WR-CALDESC:${calDescription}`,
    `CALSCALE:GREGORIAN`,
    `METHOD:PUBLISH`,
    `X-WR-TIMEZONE:${timeZone}`,
  ];

  for (const ev of events) {
    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${ev.id}@teamflow`);
    lines.push(`DTSTAMP:${dtstamp}`);
    lines.push(`DTSTART:${formatDateTime(ev.start)}`);
    if (ev.end) {
      lines.push(`DTEND:${formatDateTime(ev.end)}`);
    }
    lines.push(`SUMMARY:${escapeICSText(ev.title)}`);
    if (ev.description) {
      lines.push(`DESCRIPTION:${escapeICSText(ev.description)}`);
    }
    if (ev.location) {
      lines.push(`LOCATION:${escapeICSText(ev.location)}`);
    }
    if (ev.url) {
      lines.push(`URL:${ev.url}`);
    }
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

/**
 * Trigger a download of the .ics file in the browser.
 */
export function downloadICS(content: string, filename = 'teamflow-tasks.ics'): void {
  const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Generate a Google Calendar "Create Event" URL for a single event.
 * Opens in a new tab with pre-filled event details.
 */
export function buildGoogleCalendarUrl(event: CalendarEvent): string {
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: event.title,
    dates: `${formatDateTime(event.start)}/${formatDateTime(event.end ?? new Date(event.start.getTime() + 3600_000))}`,
    details: event.description ?? '',
    location: event.location ?? '',
    trp: 'true', // "true" shows in recipient's timezone
  });
  if (event.url) {
    params.set('sprop', event.url);
    params.set('sprop', 'name:TeamFlow');
  }
  return `https://www.google.com/calendar/render?${params.toString()}`;
}

/**
 * Open Google Calendar create-event page for a task.
 */
export function openInGoogleCalendar(event: CalendarEvent): void {
  const url = buildGoogleCalendarUrl(event);
  window.open(url, '_blank', 'noopener,noreferrer');
}

/**
 * Generate an Outlook Calendar (Office 365) "Create Event" URL.
 */
export function buildOutlookCalendarUrl(event: CalendarEvent): string {
  const params = new URLSearchParams({
    subject: event.title,
    startdt: formatUTC(event.start),
    enddt: formatUTC(event.end ?? new Date(event.start.getTime() + 3600_000)),
    body: event.description ?? '',
    location: event.location ?? '',
    allday: 'false',
  });
  if (event.url) {
    params.set('url', event.url);
  }
  return `https://outlook.live.com/calendar/0/deeplink/compose?${params.toString()}`;
}

/**
 * Format a Date as an RFC 5545 iCal date-time string in UTC.
 */
function formatDate(date: Date): string {
  return format(date, "yyyyMMdd'T'HHmmss'Z'", { utc: true });
}

/**
 * Escape text for iCalendar format (RFC 5545).
 * Handles newlines, commas, semicolons, backslashes.
 */
function escapeICSText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '');
}

/**
 * Convenience: Build ICS for all tasks at once and download.
 * Accepts mixed array of personal + team tasks.
 */
export function syncAllToCalendar(
  tasks: TaskLike[],
  options?: { filename?: string; prodId?: string }
): { events: CalendarEvent[]; ics: string } {
  const events = tasks.map(taskToEvent).filter((e): e is CalendarEvent => e !== null);
  const ics = generateICS(events, { prodId: options?.prodId });
  if (options?.filename) {
    downloadICS(ics, options.filename);
  }
  return { events, ics };
}