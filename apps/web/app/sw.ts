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
