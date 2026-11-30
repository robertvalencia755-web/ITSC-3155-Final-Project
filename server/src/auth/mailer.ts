// Outgoing mail. The project has no mail provider yet, so messages are printed to the server
// console, where a developer can copy the code. Swap the body of sendMail for a real provider
// (SMTP, Resend, SendGrid) when one is set up; callers do not need to change.

export interface Mail {
  to: string;
  subject: string;
  text: string;
}

export async function sendMail(mail: Mail): Promise<void> {
  console.log(`[mail] to=${mail.to} subject="${mail.subject}"\n${mail.text}`);
}

// True while mail only goes to the console. The API then also returns the code in its
// response so the page can be tested without reading server logs. Never true in production.
export function mailIsConsoleOnly(): boolean {
  return process.env.NODE_ENV !== 'production';
}
