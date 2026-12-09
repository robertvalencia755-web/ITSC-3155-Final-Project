import { Resend } from 'resend';

// Outgoing mail. Uses Resend when RESEND_API_KEY is configured (outside of tests);
// otherwise falls back to logging messages to the server console.

export interface Mail {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

const DEFAULT_FROM = 'CourseLens <noreply@courselens.shop>';

function getResendClient(): Resend | null {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey || process.env.NODE_ENV === 'test') {
    return null;
  }
  return new Resend(apiKey);
}

export async function sendMail(mail: Mail): Promise<void> {
  const resend = getResendClient();
  if (!resend) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('RESEND_API_KEY is not configured');
    }
    console.log(`[mail] to=${mail.to} subject="${mail.subject}"\n${mail.text}`);
    return;
  }

  const { error } = await resend.emails.send({
    from: process.env.RESEND_FROM_EMAIL || DEFAULT_FROM,
    to: mail.to,
    subject: mail.subject,
    text: mail.text,
    ...(mail.html ? { html: mail.html } : {}),
  });

  if (error) {
    throw new Error(`Failed to send email: ${error.message}`);
  }
}

// True while mail only goes to the console. The API then also returns the code in its
// response so the page can be tested without reading server logs. Never true in production.
export function mailIsConsoleOnly(): boolean {
  if (process.env.NODE_ENV === 'production') {
    return false;
  }
  return !process.env.RESEND_API_KEY || process.env.NODE_ENV === 'test';
}
