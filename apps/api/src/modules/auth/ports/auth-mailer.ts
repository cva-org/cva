import type { SendEmailBody, SendEmailDto } from '@repo/backend';

export type AuthEmailTemplate = 'email-verification' | 'password-reset';

export type AuthEmailInput = Omit<SendEmailBody, 'template'> & {
  template: AuthEmailTemplate;
  requestId?: string;
};

/** Implemented by the notification client. */
export abstract class AuthMailer {
  /** Undefined when the notification service did not confirm it accepted the email. */
  abstract send(input: AuthEmailInput): Promise<SendEmailDto | undefined>;
}
