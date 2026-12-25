import nodemailer from 'nodemailer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMailer, SMTP_TIMEOUT_MS } from '#/mail/mailer.js';
import { SEND_LEASE_MS } from '#/modules/emails/emails.policy.js';
import { testEnv } from '../helpers.js';

describe('createMailer', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('sets connection, greeting, and socket timeouts well below the 60s outbox send lease', async () => {
    const sendMail = vi.fn(async () => ({ messageId: '<msg-1@cinema.local>' }));
    const createTransportSpy = vi
      .spyOn(nodemailer, 'createTransport')
      .mockReturnValue({ sendMail } as unknown as ReturnType<typeof nodemailer.createTransport>);

    const mailer = createMailer(testEnv({ SMTP_HOST: 'smtp.cinema.local' }));
    const result = await mailer.send({
      to: 'user@cinema.local',
      subject: 'Hello',
      text: 'Plain body',
      html: '<p>HTML body</p>',
    });

    expect(SMTP_TIMEOUT_MS).toBe(10_000);
    expect(SMTP_TIMEOUT_MS * 3).toBeLessThan(SEND_LEASE_MS);
    expect(createTransportSpy).toHaveBeenCalledWith({
      host: 'smtp.cinema.local',
      port: 1025,
      secure: false,
      auth: undefined,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 10_000,
    });
    expect(sendMail).toHaveBeenCalledWith({
      from: 'Cinema <no-reply@cinema.local>',
      to: 'user@cinema.local',
      subject: 'Hello',
      text: 'Plain body',
      html: '<p>HTML body</p>',
    });
    expect(result).toEqual({ messageId: '<msg-1@cinema.local>' });
  });
});
