import { apiFetch } from '@/lib/api';

/** Converte a chave pública VAPID (base64url) para o formato do PushManager. */
function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const normalized = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(normalized);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export type PushResult =
  | { ok: true }
  | { ok: false; reason: 'unsupported' | 'disabled' | 'denied' | 'error' };

/**
 * Opt-in de Web Push (E07, RN-H01): pede permissão, inscreve no PushManager com a
 * chave VAPID do servidor e registra a inscrição. Idempotente — reinscrever o
 * mesmo dispositivo faz upsert no servidor.
 */
export async function enablePush(token: string | null): Promise<PushResult> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)) {
    return { ok: false, reason: 'unsupported' };
  }
  try {
    const vapid = await apiFetch<{ publicKey: string; enabled: boolean }>(
      '/notifications/vapid-public-key',
      { token },
    );
    if (!vapid.enabled || !vapid.publicKey) return { ok: false, reason: 'disabled' };

    const permission = await Notification.requestPermission();
    if (permission !== 'granted') return { ok: false, reason: 'denied' };

    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapid.publicKey),
    });
    const json = sub.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
    if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) return { ok: false, reason: 'error' };

    await apiFetch('/notifications/push/subscribe', {
      method: 'POST',
      token,
      body: { endpoint: json.endpoint, keys: { p256dh: json.keys.p256dh, auth: json.keys.auth } },
    });
    return { ok: true };
  } catch {
    return { ok: false, reason: 'error' };
  }
}
