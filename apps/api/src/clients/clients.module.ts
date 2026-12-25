import { Module } from '@nestjs/common';
import { NotificationClient } from './notification.client.js';

@Module({
  providers: [NotificationClient],
  exports: [NotificationClient],
})
export class ClientsModule {}
