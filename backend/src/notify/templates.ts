import { esc } from '../lib/sanitize.js';

/**
 * Email content. Two rules keep these from being used for phishing:
 *  1. No clickable links at all. Every message tells the reader to return to the
 *     page they were already on, so there is nothing to hijack or spoof.
 *  2. Every dynamic value passes through esc(); the only user-supplied text is a
 *     first name that already passed strict validation.
 * Each message carries the applicant's reference so they can tell genuine
 * messages from look-alikes.
 */

export interface Rendered {
  subject: string;
  text: string;
  html: string;
}

const NEVER = 'We will never ask for a password, payment or a code by reply, phone or text message, and our emails never contain links to sign in.';

function layout(site: string, title: string, paragraphs: string[], code?: string, reference?: string): Pick<Rendered, 'html'> {
  const body = paragraphs.map((p) => `<p style="margin:0 0 16px;line-height:1.55">${esc(p)}</p>`).join('');
  const codeBlock = code
    ? `<p style="margin:24px 0;font:600 32px/1.2 ui-monospace,Menlo,Consolas,monospace;letter-spacing:.35em;color:#111">${esc(code)}</p>`
    : '';
  const ref = reference ? `<p style="margin:24px 0 0;font-size:13px;color:#555">Reference: <strong>${esc(reference)}</strong></p>` : '';
  return {
    html: `<!doctype html><html lang="en"><body style="margin:0;padding:32px;background:#f4f1ea;color:#1b1b1b;font:16px/1.5 Georgia,'Times New Roman',serif"><div style="max-width:520px;margin:0 auto;background:#fff;padding:32px;border:1px solid #ddd"><p style="margin:0 0 24px;font-size:13px;letter-spacing:.3em;text-transform:uppercase">${esc(site)}</p><h1 style="margin:0 0 20px;font-size:22px;font-weight:600">${esc(title)}</h1>${body}${codeBlock}${ref}<hr style="border:0;border-top:1px solid #ddd;margin:28px 0 16px"><p style="margin:0;font-size:12px;color:#666;line-height:1.5">${esc(NEVER)}</p></div></body></html>`,
  };
}

export function otpEmail(p: { site: string; firstName: string; code: string; reference: string; minutes: number }): Rendered {
  const intro = `Hello ${p.firstName}, here is the code to confirm your email address. It works for ${p.minutes} minutes.`;
  const after = 'Enter it on the page where you made your request. If you did not make a request, ignore this message; nothing has been created for you.';
  return {
    subject: `${p.site}: your verification code`,
    text: `${p.site}\n\n${intro}\n\n    ${p.code}\n\n${after}\n\nReference: ${p.reference}\n\n${NEVER}`,
    html: layout(p.site, 'Confirm your email address', [intro, after], p.code, p.reference).html,
  };
}

export function receivedEmail(p: { site: string; firstName: string; reference: string; kind: 'application' | 'viewing' }): Rendered {
  const what = p.kind === 'viewing' ? 'request for a private viewing' : 'membership application';
  const lines = [`Hello ${p.firstName}, thank you. We have your ${what} and your email address is confirmed.`, 'A member of the team will reply personally. Please keep this reference if you contact us.'];
  return {
    subject: `${p.site}: we have your ${p.kind === 'viewing' ? 'request' : 'application'}`,
    text: `${p.site}\n\n${lines.join('\n\n')}\n\nReference: ${p.reference}\n\n${NEVER}`,
    html: layout(p.site, 'We have received it', lines, undefined, p.reference).html,
  };
}

export function duplicateEmail(p: { site: string; firstName: string; reference: string }): Rendered {
  const lines = [
    `Hello ${p.firstName}, someone (possibly you) just tried to apply using this email address or phone number, and we already have an application on file.`,
    'There is nothing you need to do. If it was not you, you can ignore this message.',
  ];
  return {
    subject: `${p.site}: we already have your details`,
    text: `${p.site}\n\n${lines.join('\n\n')}\n\nExisting reference: ${p.reference}\n\n${NEVER}`,
    html: layout(p.site, 'We already have an application for you', lines, undefined, p.reference).html,
  };
}

/** Sent to staff. Reference only: personal details stay inside the staff console. */
export function staffEmail(p: { site: string; reference: string; kind: 'application' | 'viewing' | 'visit request'; flags: string[] }): Rendered {
  const lines = [`A new ${p.kind} is ready for review.`, p.flags.length ? `Flags: ${p.flags.join(', ')}` : 'No flags.', 'Sign in to the staff console to read it.'];
  return {
    subject: `${p.site}: new ${p.kind} ${p.reference}`,
    text: `${lines.join('\n\n')}\n\nReference: ${p.reference}`,
    html: layout(p.site, `New ${p.kind}`, lines, undefined, p.reference).html,
  };
}

export const smsText = (site: string, code: string, minutes: number): string => `${site}: your code is ${code}. It expires in ${minutes} minutes. We never ask you to read it out to anyone.`;
