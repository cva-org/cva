import { type DynamicModule, Global, Module } from '@nestjs/common';
import { AppLogger } from './app-logger.js';

@Global()
@Module({})
export class LoggerModule {
  /** `inject` lists the providers passed to `create`, for example the config service. */
  static forRootAsync<T>(options: {
    inject: (new (...args: never[]) => T)[];
    create: (config: T) => AppLogger;
  }): DynamicModule {
    return {
      module: LoggerModule,
      providers: [{ provide: AppLogger, inject: options.inject, useFactory: options.create }],
      exports: [AppLogger],
    };
  }
}
