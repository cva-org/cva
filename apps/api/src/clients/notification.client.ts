import { Injectable } from '@nestjs/common';
import {
  AppLogger,
  createServiceClient,
  createServiceTokenSigner,
  importServicePrivateKey,
  SendEmailDto,
  type SendEmailBody,
  type ServiceClient,
} from '@repo/backend';
import { ConfigService } from '#/config/config.service.js';
import { SERVICE_NAME } from '#/config/constants.js';

type SendEmailInput = SendEmailBody & { requestId?: string };

/** Call after commit. The caller decides how to handle an unconfirmed submission. */
@Injectable()
export class NotificationClient {
  private readonly signToken: ReturnType<typeof createServiceTokenSigner>;
  private readonly call: ServiceClient;

  constructor(
    { notification }: ConfigService,
    private readonly logger: AppLogger,
  ) {
    this.signToken = createServiceTokenSigner(
      SERVICE_NAME,
      importServicePrivateKey(notification.servicePrivateKey),
    );
    // `baseUrl` ends with `/api/v1`, so the path is `/internal/emails`.
    this.call = createServiceClient({
      baseUrl: notification.baseUrl,
      timeoutMs: notification.timeoutMs,
    });
  }

  async send({
    template,
    to,
    data,
    idempotencyKey,
    requestId,
  }: SendEmailInput): Promise<SendEmailDto | undefined> {
    try {
      // A fresh token per request: service tokens live 60 seconds.
      const token = await this.signToken('notification', 'emails:send');
      return await this.call(SendEmailDto, {
        method: 'POST',
        url: '/internal/emails',
        headers: { Authorization: `Bearer ${token}` },
        data: { template, to, data, idempotencyKey },
        requestId,
      });
    } catch (err) {
      // `data` holds the OTP code, so it stays out of the log.
      this.logger.pino.error(
        { reason: err instanceof Error ? err.name : 'unknown', template, requestId },
        'failed to send email via notification service',
      );
      return undefined;
    }
  }
}
