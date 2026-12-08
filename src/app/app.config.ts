import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { ApplicationConfig, LOCALE_ID, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, TitleStrategy, withComponentInputBinding } from '@angular/router';
import { includeBearerTokenInterceptor } from 'keycloak-angular';
import { routes } from './app.routes';
import { provideAuth } from './core/auth/auth';
import { APP_CONFIG, AppConfig, KeycloakSettings } from './core/config/app-config';
import { Tenant, TENANT } from './core/tenant/tenant';
import { TenantTitleStrategy } from './core/tenant/tenant-title.strategy';

export function appConfig(
  config: AppConfig,
  tenant: Tenant,
  keycloak: KeycloakSettings,
): ApplicationConfig {
  return {
    providers: [
      provideBrowserGlobalErrorListeners(),
      provideRouter(routes, withComponentInputBinding()),
      provideHttpClient(withFetch(), withInterceptors([includeBearerTokenInterceptor])),
      { provide: APP_CONFIG, useValue: config },
      { provide: TENANT, useValue: tenant },
      { provide: LOCALE_ID, useValue: 'sl' },
      { provide: TitleStrategy, useClass: TenantTitleStrategy },
      provideAuth(keycloak),
    ],
  };
}
