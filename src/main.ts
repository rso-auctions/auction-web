import { registerLocaleData } from '@angular/common';
import localeSl from '@angular/common/locales/sl';
import { bootstrapApplication } from '@angular/platform-browser';
import { App } from './app/app';
import { appConfig } from './app/app.config';
import { loadAppConfig, resolveKeycloakUrl } from './app/core/config/app-config';
import { resolveTenant } from './app/core/tenant/tenant';

registerLocaleData(localeSl);

async function start(): Promise<void> {
  const config = await loadAppConfig();
  const tenant = resolveTenant(window.location.hostname, config);
  if (!tenant) {
    showStartupError('Ta naslov ne pripada nobeni dražbeni hiši. Preverite naslov strani.');
    return;
  }
  const keycloakUrl = resolveKeycloakUrl(config, window.location);
  if (!keycloakUrl) {
    throw new Error('/config.json: keycloak.url is required on this host');
  }
  // On <html>, so the colour tokens derived from it in styles.css (dark mode, focus ring) pick it up too.
  document.documentElement.style.setProperty('--tenant-accent', tenant.accent);
  await bootstrapApplication(
    App,
    appConfig(config, tenant, { ...config.keycloak, url: keycloakUrl }),
  );
}

/** Plain text instead of the app, for failures before Angular runs. */
function showStartupError(message: string): void {
  const paragraph = document.createElement('p');
  paragraph.className = 'mx-auto max-w-xl p-6 text-lg';
  paragraph.textContent = message;
  document.body.replaceChildren(paragraph);
}

start().catch((error: unknown) => {
  console.error(error);
  showStartupError('Aplikacije ni bilo mogoče zagnati. Osvežite stran čez nekaj minut.');
});
