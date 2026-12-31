/**
 * Email Automation Utilities
 *
 * Builds task digest emails and opens the user's mail client via mailto.
 * Also exposes an optional Supabase edge-function call for server-side sending.
 */

import { format, isPast, isToday, isTomorrow, parseISO, startOfDay, isBefore } from 'date-fns';
import { supabase } from '@/integrations/supabase/client';

export interface EmailTaskLike {
  id: string;
  title: string;
  description?: string | null;
  scheduled_at?: string | null;
  deadline?: string | null;
  status?: string;
  priority?: string;
  workspace?: { name?: string } | null;
  source?: 'personal' | 'team';
}

export interface EmailDigest {
  subject: string;
  text: string;
  html: string;
}

function dueDateOf(task: EmailTaskLike): Date | null {
  const raw = task.scheduled_at ?? task.deadline ?? null;
  if (!raw) return null;
  const d = new Date(raw);
  return isNaN(d.getTime()) ? null : d;
}

function formatDue(d: Date): string {
  if (isToday(d)) return `Today, ${format(d, 'h:mm a')}`;
  if (isTomorrow(d)) return `Tomorrow, ${format(d, 'h:mm a')}`;
  return format(d, 'EEE, MMM d, h:mm a');
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Build a plain-text + HTML digest of personal and team tasks.
 */
export function buildEmailDigest(
  personal: EmailTaskLike[],
  assigned: EmailTaskLike[] = [],
  opts?: { userName?: string; includeCompleted?: boolean }
): EmailDigest {
  const includeCompleted = opts?.includeCompleted ?? false;
  const now = new Date();
  const todayStart = startOfDay(now);

  type Entry = { task: EmailTaskLike; due: Date | null; kind: 'personal' | 'team' };
  const entries: Entry[] = [
    ...personal.map((task) => ({ task, due: dueDateOf(task), kind: 'personal' as const })),
    ...assigned.map((task) => ({ task, due: dueDateOf(task), kind: 'team' as const })),
  ].filter((e) => includeCompleted || e.task.status !== 'completed');

  const overdue: Entry[] = [];
  const today: Entry[] = [];
  const upcoming: Entry[] = [];
  const noDate: Entry[] = [];

  for (const entry of entries) {
    if (!entry.due) {
      noDate.push(entry);
      continue;
    }
    if (isToday(entry.due)) {
      today.push(entry);
    } else if (isBefore(startOfDay(entry.due), todayStart)) {
      overdue.push(entry);
    } else if (isPast(entry.due) && !isToday(entry.due)) {
      overdue.push(entry);
    } else {
      upcoming.push(entry);
    }
  }

  const sortByDue = (a: Entry, b: Entry) =>
    (a.due?.getTime() ?? 0) - (b.due?.getTime() ?? 0);
  overdue.sort(sortByDue);
  today.sort(sortByDue);
  upcoming.sort(sortByDue);

  const subject = `FlowDesk plan — ${today.length} due today, ${overdue.length} overdue (${format(now, 'MMM d')})`;

  const lines: string[] = [];
  lines.push(`Hi${opts?.userName ? ` ${opts.userName}` : ''},`);
  lines.push('');
  lines.push(`Here is your FlowDesk plan for ${format(now, 'EEEE, MMM d, yyyy')}.`);
  lines.push('');

  const section = (title: string, items: Entry[]) => {
    if (items.length === 0) return;
    lines.push(`${title} (${items.length})`);
    items.forEach(({ task, due, kind }) => {
      const tags: string[] = [];
      if (kind === 'team') tags.push('Team');
      if (task.priority) tags.push(task.priority);
      if (task.workspace?.name) tags.push(task.workspace.name);
      const tagStr = tags.length ? ` [${tags.join(' · ')}]` : '';
      const dueStr = due ? ` — ${formatDue(due)}` : '';
      lines.push(`- ${task.title}${tagStr}${dueStr}`);
      if (task.description) lines.push(`  ${task.description}`);
    });
    lines.push('');
  };

  section('Overdue', overdue);
  section('Today', today);
  section('Upcoming', upcoming);
  section('No date', noDate);

  if (overdue.length + today.length + upcoming.length + noDate.length === 0) {
    lines.push('You have no open tasks. 🎉');
    lines.push('');
  }

  lines.push('— Sent from FlowDesk');
  const text = lines.join('\n');

  // HTML version
  const htmlSection = (title: string, items: Entry[], color: string) => {
    if (items.length === 0) return '';
    const rows = items
      .map(({ task, due, kind }) => {
        const meta = [
          kind === 'team' ? 'Team' : 'Personal',
          task.priority ? task.priority : '',
          task.workspace?.name ?? '',
          due ? formatDue(due) : 'No date',
        ]
          .filter(Boolean)
          .join(' · ');
        return `<li style="margin:0 0 10px 0;line-height:1.4">
          <strong>${escapeHtml(task.title)}</strong>
          <div style="font-size:12px;color:#667085">${escapeHtml(meta)}</div>
          ${task.description ? `<div style="font-size:13px;color:#475467">${escapeHtml(task.description)}</div>` : ''}
        </li>`;
      })
      .join('');
    return `<h3 style="margin:18px 0 6px;font-size:14px;text-transform:uppercase;letter-spacing:.04em;color:${color}">${escapeHtml(title)} (${items.length})</h3>
      <ul style="padding-left:18px;margin:0">${rows}</ul>`;
  };

  const html = `<!doctype html>
  <html><body style="font-family:Inter,Arial,sans-serif;color:#101828;background:#f9fafb;padding:24px">
    <div style="max-width:640px;margin:0 auto;background:#ffffff;border-radius:12px;padding:24px;border:1px solid #eaecf0">
      <h2 style="margin:0 0 8px;font-size:20px">Your FlowDesk plan</h2>
      <p style="margin:0 0 4px;color:#475467">${escapeHtml(format(now, 'EEEE, MMM d, yyyy'))}</p>
      <p style="margin:0 0 12px;color:#475467;font-size:13px">${today.length} due today · ${overdue.length} overdue · ${upcoming.length} upcoming</p>
      ${htmlSection('Overdue', overdue, '#b42318')}
      ${htmlSection('Today', today, '#175cd3')}
      ${htmlSection('Upcoming', upcoming, '#027a48')}
      ${htmlSection('No date', noDate, '#667085')}
      ${
        overdue.length + today.length + upcoming.length + noDate.length === 0
          ? '<p style="color:#475467">You have no open tasks. 🎉</p>'
          : ''
      }
      <p style="margin:24px 0 0;font-size:12px;color:#98a2b3">Sent from FlowDesk</p>
    </div>
  </body></html>`;

  return { subject, text, html };
}

/**
 * Build a mailto: URL with the digest prefilled.
 */
export function buildMailtoUrl(digest: EmailDigest, to = ''): string {
  // Keep body reasonably sized for mailto clients
  const maxBody = 1800;
  const body =
    digest.text.length > maxBody
      ? digest.text.slice(0, maxBody - 30) + '\n…(truncated — open FlowDesk for full plan)'
      : digest.text;
  const params = new URLSearchParams({
    subject: digest.subject,
    body,
  });
  return `mailto:${encodeURIComponent(to)}?${params.toString()}`;
}

/**
 * Open the user's default mail client with the digest pre-filled.
 */
export function openMailDigest(digest: EmailDigest, to = ''): void {
  window.location.href = buildMailtoUrl(digest, to);
}

/**
 * Send the digest server-side through the `send-email-digest` Supabase edge function.
 * Requires RESEND_API_KEY (and optional EMAIL_FROM) configured in Supabase secrets.
 */
export async function sendEmailDigestViaServer(
  digest: EmailDigest,
  to: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const { data, error } = await supabase.functions.invoke('send-email-digest', {
      body: { to, subject: digest.subject, text: digest.text, html: digest.html },
    });
    if (error) return { ok: false, error: error.message };
    if (data?.error) return { ok: false, error: data.error };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Could not send email' };
  }
}