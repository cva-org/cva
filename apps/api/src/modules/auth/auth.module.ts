import {
  Global,
  type MiddlewareConsumer,
  Module,
  type NestModule,
  RequestMethod,
} from '@nestjs/common';
import { ClientsModule } from '#/clients/clients.module.js';
import { NotificationClient } from '#/clients/notification.client.js';
import { SessionChecker } from '#/common/auth/session-checker.js';
import { ConfigService } from '#/config/config.service.js';
import { Database } from '#/database/database.service.js';
import { EmailChangeMailer } from '../users/ports/email-change-mailer.js';
import { EmailChangeOtp } from '../users/ports/email-change-otp.js';
import { PasswordCredentials } from '../users/ports/password-credentials.js';
import { SignInMethods } from '../users/ports/sign-in-methods.js';
import { UserSessions } from '../users/ports/user-sessions.js';
import { UsersDataModule } from '../users/users-data.module.js';
import { AuthPasswordController } from './auth-password.controller.js';
import { AuthRegistrationController } from './auth-registration.controller.js';
import { AuthController } from './auth.controller.js';
import { noStore, RequireAllowedOrigin } from './auth.middleware.js';
import { AuthRepository } from './auth.repository.js';
import { AuthService } from './auth.service.js';
import { GoogleIdTokenVerifier } from './google-id-token.verifier.js';
import { GoogleSignInService } from './google-sign-in.service.js';
import { MeSessionsController } from './me-sessions.controller.js';
import { OtpService } from './otp.service.js';
import { PasswordService } from './password.service.js';
import { AuthMailer } from './ports/auth-mailer.js';
import { RedisOtpStore } from './redis-otp.store.js';
import { RefreshCookies } from './refresh-cookies.js';
import { RegistrationService } from './registration.service.js';
import { CurrentSessionChecker } from './session-checker.service.js';
import { SessionsService } from './sessions.service.js';
import { SignInMethodsReader } from './sign-in-methods.reader.js';

/** Global: the API-wide auth guard needs `SessionChecker`. */
@Global()
@Module({
  imports: [UsersDataModule, ClientsModule],
  controllers: [
    AuthRegistrationController,
    AuthController,
    AuthPasswordController,
    MeSessionsController,
  ],
  providers: [
    {
      provide: AuthRepository,
      inject: [Database],
      useFactory: ({ client }: Database) => new AuthRepository(client),
    },
    {
      provide: OtpService,
      inject: [RedisOtpStore, ConfigService],
      useFactory: (store: RedisOtpStore, { auth }: ConfigService) =>
        new OtpService(store, auth.otp),
    },
    {
      provide: GoogleIdTokenVerifier,
      inject: [ConfigService],
      useFactory: ({ auth }: ConfigService) => new GoogleIdTokenVerifier(auth.google.clientId),
    },
    RedisOtpStore,
    RefreshCookies,
    AuthService,
    GoogleSignInService,
    PasswordService,
    RegistrationService,
    SessionsService,
    { provide: AuthMailer, useExisting: NotificationClient },
    { provide: SessionChecker, useClass: CurrentSessionChecker },
    // Ports of the users module.
    { provide: UserSessions, useExisting: AuthService },
    { provide: PasswordCredentials, useExisting: PasswordService },
    { provide: SignInMethods, useClass: SignInMethodsReader },
    { provide: EmailChangeOtp, useExisting: OtpService },
    { provide: EmailChangeMailer, useExisting: NotificationClient },
  ],
  exports: [
    SessionChecker,
    UserSessions,
    PasswordCredentials,
    SignInMethods,
    EmailChangeOtp,
    EmailChangeMailer,
  ],
})
export class AuthModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply(noStore)
      .forRoutes(AuthRegistrationController, AuthController, AuthPasswordController);
    consumer
      .apply(RequireAllowedOrigin)
      .forRoutes(
        { path: 'auth/refresh', method: RequestMethod.POST },
        { path: 'auth/logout', method: RequestMethod.POST },
      );
  }
}
