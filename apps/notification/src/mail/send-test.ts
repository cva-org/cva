// Sends every email template to Mailpit (http://localhost:8025).
// Usage: node --env-file-if-exists=.env dist/mail/send-test.js [recipient]
import 'reflect-metadata';
import { OTP_EMAIL_TEMPLATES } from '@repo/backend';
import { loadEnv } from '#/config/env.js';
import { renderEmailTemplate } from '#/modules/emails/emails.templates.js';
import { createMailer } from './mailer.js';

const to = process.argv[2] ?? 'test@cinema.local';
const mailer = createMailer(loadEnv());

for (const [index, template] of OTP_EMAIL_TEMPLATES.entries()) {
  const code = String((index + 1) * 111111);
  const rendered = renderEmailTemplate(
    template,
    { fullName: 'Nguyen Van A', code, expiresInMinutes: 10 },
    to,
  );
  const { messageId } = await mailer.send({ to, ...rendered });
  console.log(`Sent ${template} email to ${to} (${messageId})`);
}
