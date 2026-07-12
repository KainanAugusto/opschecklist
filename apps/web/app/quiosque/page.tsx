'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { ApiError, apiFetch } from '@/lib/api';
import { useSession } from '@/lib/session';

const DEVICE_KEY = 'opsck_kiosk_device';
const KIOSK_FLAG = 'opsck_kiosk';
const PIN_MAX = 6;

interface KioskLoginResponse {
  accessToken: string;
  operator: { id: string; name: string };
  unit: { id: string };
}

/**
 * Shell do modo quiosque (RN-A07, S01.4). O tablet é pareado uma vez com o token do
 * dispositivo (gerado pelo Gestor em /equipe) e guardado no aparelho; a partir daí,
 * operadores entram por PIN. A sessão de operador é curta (15 min) e o próprio login
 * a substitui a cada troca de operador. Alvos de toque grandes (chão de loja).
 */
export default function QuiosquePage() {
  const t = useTranslations('kiosk');
  const router = useRouter();
  const { setToken, ready } = useSession();

  const [deviceToken, setDeviceToken] = useState<string | null>(null);
  const [pairInput, setPairInput] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setDeviceToken(localStorage.getItem(DEVICE_KEY));
  }, []);

  function pair() {
    const value = pairInput.trim();
    if (!value) return;
    localStorage.setItem(DEVICE_KEY, value);
    setDeviceToken(value);
    setPairInput('');
  }

  function unpair() {
    localStorage.removeItem(DEVICE_KEY);
    setDeviceToken(null);
    setPin('');
    setError(null);
  }

  function pressDigit(d: string) {
    setError(null);
    setPin((p) => (p.length >= PIN_MAX ? p : p + d));
  }

  async function submitPin() {
    if (pin.length < 4 || !deviceToken) return;
    setBusy(true);
    setError(null);
    try {
      const r = await apiFetch<KioskLoginResponse>('/kiosk/login', {
        method: 'POST',
        body: { deviceToken, pin },
      });
      setToken(r.accessToken);
      localStorage.setItem(KIOSK_FLAG, '1');
      router.push('/fila');
    } catch (e) {
      setPin('');
      setError(
        e instanceof ApiError
          ? e.problem.type === 'device_revoked'
            ? t('deviceRevoked')
            : e.problem.type === 'invalid_device'
              ? t('deviceInvalid')
              : t('pinInvalid')
          : t('pinInvalid'),
      );
    } finally {
      setBusy(false);
    }
  }

  if (!ready) return null;

  // Ainda não pareado: o Gestor cola o token do dispositivo (gerado em Equipe).
  if (!deviceToken) {
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6">
        <h1 className="font-display text-2xl font-black uppercase tracking-tight text-tinta">
          {t('pairTitle')}
        </h1>
        <p className="mt-2 text-sm text-aco">{t('pairHint')}</p>
        <textarea
          value={pairInput}
          onChange={(e) => setPairInput(e.target.value)}
          rows={3}
          placeholder={t('pairPlaceholder')}
          className="mt-4 w-full rounded-folha border border-aco/30 bg-loza p-3 font-mono text-sm text-tinta"
        />
        <button
          onClick={pair}
          disabled={!pairInput.trim()}
          className="mt-3 min-h-[52px] rounded-folha bg-tinta px-4 text-lg font-bold uppercase tracking-wide text-loza hover:opacity-90 disabled:opacity-40"
        >
          {t('pairSubmit')}
        </button>
      </main>
    );
  }

  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'clear', '0', 'enter'];

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center px-6">
      <h1 className="text-center font-display text-2xl font-black uppercase tracking-tight text-tinta">
        {t('pinTitle')}
      </h1>
      <p className="mt-1 text-center text-sm text-aco">{t('pinHint')}</p>

      <div className="mt-6 flex justify-center gap-2" aria-label={t('pinTitle')}>
        {Array.from({ length: PIN_MAX }).map((_, i) => (
          <span
            key={i}
            className={`h-4 w-4 rounded-full border ${
              i < pin.length ? 'border-tinta bg-tinta' : 'border-aco/40'
            }`}
          />
        ))}
      </div>

      {error ? <p className="mt-4 text-center text-sm text-reprova">{error}</p> : null}

      <div className="mt-6 grid grid-cols-3 gap-3">
        {keys.map((k) =>
          k === 'clear' ? (
            <button
              key={k}
              onClick={() => setPin('')}
              className="min-h-[64px] rounded-folha border border-aco/30 text-lg text-aco hover:bg-loza"
            >
              {t('clear')}
            </button>
          ) : k === 'enter' ? (
            <button
              key={k}
              onClick={submitPin}
              disabled={pin.length < 4 || busy}
              className="min-h-[64px] rounded-folha bg-conforme text-lg font-bold text-loza hover:opacity-90 disabled:opacity-40"
            >
              {busy ? '…' : t('enter')}
            </button>
          ) : (
            <button
              key={k}
              onClick={() => pressDigit(k)}
              className="min-h-[64px] rounded-folha bg-loza text-2xl font-bold text-tinta shadow-folha hover:bg-azulejo"
            >
              {k}
            </button>
          ),
        )}
      </div>

      <button onClick={unpair} className="mt-8 text-center text-xs text-aco hover:underline">
        {t('unpair')}
      </button>
    </main>
  );
}
