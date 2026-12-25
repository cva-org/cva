import type { SendEmailBody, SendEmailDto } from '@repo/backend';

export type EmailChangeEmailInput = Omit<SendEmailBody, 'template'> & {
  template: 'email-change';
  requestId?: string;
};

export abstract class EmailChangeMailer {
  /** Undefined when the notification service did not confirm it accepted the email. */
  abstract send(input: EmailChangeEmailInput): Promise<SendEmailDto | undefined>;
}
