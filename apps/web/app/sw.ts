import { defaultCache } from '@serwist/next/worker';
import type { PrecacheEntry, SerwistGlobalConfig } from 'serwist';
import { Serwist } from 'serwist';

/**
 * Service Worker do OpsChecklist (S04.2, doc 10 §3). Precache do shell (manifest
 * do build) + runtime caching dos assets do Next → o app abre e navega sem rede
 * no Chrome/Android. As mutações do operador já persistem na fila Dexie; o SW
 * garante que a própria casca do app está disponível offline. Compilado pelo
 * @serwist/next à parte (excluído do tsconfig do app).
 */
declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: defaultCache,
});

serwist.addEventListeners();

/**
 * Web Push (E07, RN-H01). O servidor envia `{ title, body, link }`; o SW mostra a
 * notificação e, no clique, foca/abre o app no link direto ao recurso (S07.2).
 */
self.addEventListener('push', (event) => {
  let data: { title?: string; body?: string; link?: string } = {};
  try {
    data = event.data?.json() ?? {};
  } catch {
    data = { body: event.data?.text() };
  }
  event.waitUntil(
    self.registration.showNotification(data.title ?? 'OpsChecklist', {
      body: data.body ?? '',
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      data: { link: data.link ?? '/notificacoes' },
      tag: data.link ?? 'opsck',
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const link = (event.notification.data as { link?: string } | undefined)?.link ?? '/notificacoes';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          void client.focus();
          if ('navigate' in client) void (client as WindowClient).navigate(link);
          return;
        }
      }
      return self.clients.openWindow(link);
    }),
  );
});
