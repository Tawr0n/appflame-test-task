import { type DynamicModule, Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { AuthModule, type AuthModuleOptions } from './auth/auth.module.js';
import { CatalogModule } from './catalog/catalog.module.js';
import { ProblemDetailsFilter } from './common/problem-details.filter.js';
import { ENV, type Env } from './config/env.js';
import { DbModule } from './db/db.module.js';
import { HealthModule } from './health/health.module.js';

@Module({})
export class AppModule {
  static forRoot(env: Env, auth: AuthModuleOptions = {}): DynamicModule {
    return {
      module: AppModule,
      global: true,
      imports: [
        DbModule,
        AuthModule.forRoot(auth),
        HealthModule,
        CatalogModule,
      ],
      providers: [
        { provide: ENV, useValue: env },
        { provide: APP_FILTER, useClass: ProblemDetailsFilter },
      ],
      exports: [ENV],
    };
  }
}
