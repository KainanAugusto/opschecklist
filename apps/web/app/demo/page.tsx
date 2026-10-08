'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Carimbo, Folha, PillStatus } from '@opsck/ui';
import { DEMO_ITEMS, DemoStore, type DemoRun } from '@/lib/demo';

const actionClass = 'min-h-12 rounded-folha border border-aco/30 px-4 py-3 font-medium transition-colors hover:bg-azulejo focus-visible:outline focus-visible:outline-2 focus-visible:outline-tinta disabled:cursor-not-allowed disabled:opacity-50';

export default function PublicDemoPage() {
  const t = useTranslations('publicDemo');
  const store = useRef<DemoStore | null>(null);
  const [run, setRun] = useState<DemoRun | null>(null);
  const [pending, setPending] = useState(0);
  const [offline, setOffline] = useState(true);
  const [busy, setBusy] = useState(false);
  const [offlineReady, setOfflineReady] = useState(false);
  const [signature, setSignature] = useState('');
  const [notice, setNotice] = useState('');

  async function refresh(db: DemoStore) {
    setRun(await db.readRun());
    setPending((await db.queue.pending()).length);
  }

  useEffect(() => {
    let active = true;
    const db = new DemoStore();
    store.current = db;
    void db.readRun().then(async (saved) => {
      if (!active) return;
      setRun(saved);
      setSignature(saved.signature);
      setPending((await db.queue.pending()).length);
    }).catch(() => { if (active) setNotice(t('storageError')); });
    if (process.env.NEXT_PUBLIC_OPS_DEMO === 'true' && 'serviceWorker' in navigator) {
      void navigator.serviceWorker.register('/portfolio/opschecklist/demo-sw.js', { scope: '/portfolio/opschecklist/' }).then(() => navigator.serviceWorker.ready).then(() => { if (active) setOfflineReady(true); }).catch(() => {});
    }
    return () => { active = false; store.current = null; db.close(); };
  }, [t]);

  async function perform(action: (db: DemoStore) => Promise<unknown>, message: string) {
    const db = store.current;
    if (!db || busy) return;
    setBusy(true);
    try { await action(db); await refresh(db); setNotice(message); }
    catch { setNotice(t('storageError')); }
    finally { setBusy(false); }
  }

  const answered = run ? Object.keys(run.answers).length : 0;
  const failed = run ? Object.values(run.answers).filter((value) => value === 'fail').length : 0;
  return (
    <main className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6">
      <header className="space-y-4">
        <Link href="/" className="inline-flex min-h-12 items-center font-mono text-sm text-conforme">← OpsChecklist</Link>
        <p className="font-mono text-xs uppercase tracking-widest text-aco">{t('eyebrow')}</p>
        <h1 className="font-display text-3xl font-black uppercase text-tinta sm:text-4xl">{t('title')}</h1>
        <p className="max-w-3xl text-aco">{t('scope')}</p>
      </header>
      <Folha className="flex flex-wrap items-center justify-between gap-4 p-4">
        <div><p className="font-display font-bold uppercase text-tinta">{t('shift')}</p><p className="mt-1 text-sm text-aco">{t('operator')}</p></div>
        <PillStatus tone={offline ? 'janela' : 'conforme'}>{offline ? t('offline') : t('online')}</PillStatus>
        <button className={actionClass} disabled={busy} onClick={() => { setOffline(!offline); setNotice(t('connectionScope')); }}>{offline ? t('reconnect') : t('disconnect')}</button>
      </Folha>
      {process.env.NEXT_PUBLIC_OPS_DEMO === 'true' && <p className="text-sm text-aco">{offlineReady ? t('offlineReady') : t('offlinePreparing')}</p>}
      <p role="status" aria-live="polite" className="min-h-6 text-sm text-aco">{notice || t('instructions')}</p>
      <div className="grid items-start gap-8 lg:grid-cols-[1.3fr_1fr]">
        <Folha className="space-y-6 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-display text-xl font-bold uppercase">{t('checklist')}</h2><PillStatus tone="neutro">{answered}/3 {t('answered')}</PillStatus></div>
          <progress className="h-3 w-full accent-conforme" max={3} value={answered} aria-label={t('progress')} />
          {!run ? <p>{t('loading')}</p> : DEMO_ITEMS.map((item) => (
            <fieldset key={item.id} disabled={busy || !!run.completedAt} className="space-y-3 border-b border-dashed border-aco/30 pb-5">
              <legend className="mb-3 text-lg font-medium">{t(item.label)}</legend>
              <div className="grid grid-cols-2 gap-3">{(['pass', 'fail'] as const).map((value) => (
                <button key={value} aria-pressed={run.answers[item.id] === value} className={`${actionClass} ${run.answers[item.id] === value ? value === 'pass' ? 'border-conforme bg-conforme text-loza hover:bg-conforme' : 'border-reprova bg-reprova text-loza hover:bg-reprova' : ''}`} onClick={() => void perform((db) => db.answer(item.id, value), t('saved'))}>{value === 'pass' ? '✓ ' : '✕ '}{t(value)}</button>
              ))}</div>
            </fieldset>
          ))}
          {!run?.completedAt ? <div className="space-y-3"><label htmlFor="demo-signature" className="block font-medium">{t('signature')}</label><input id="demo-signature" value={signature} maxLength={60} onChange={(event) => setSignature(event.target.value)} placeholder={t('signaturePlaceholder')} className="min-h-12 w-full rounded-folha border border-aco/40 bg-loza px-3 text-tinta" /><button className={`${actionClass} w-full bg-conforme text-loza hover:bg-conforme`} disabled={busy || answered !== 3 || signature.trim().length < 2} onClick={() => void perform((db) => db.complete(signature), t('completedLocal'))}>{t('complete')}</button></div> : <Carimbo title={failed ? t('partialStamp') : t('stamp')} who={run.signature} time={new Date(run.completedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} summary={t('summary', { count: 3 - failed })} tone={failed ? 'parcial' : 'conforme'} animate />}
        </Folha>
        <aside className="space-y-5">
          <Folha className="space-y-5 p-5 sm:p-6"><h2 className="font-display text-xl font-bold uppercase">{t('proofTitle')}</h2><dl className="grid grid-cols-2 gap-5"><div><dt className="text-sm text-aco">{t('pending')}</dt><dd className="font-display text-4xl font-black">{pending}</dd></div><div><dt className="text-sm text-aco">{t('accepted')}</dt><dd className="font-display text-4xl font-black text-conforme">{run?.acceptedIds.length ?? 0}</dd></div></dl><p className="text-sm text-aco">{t('queueExplanation')}</p><button className={`${actionClass} w-full`} disabled={!run || busy || offline || pending === 0} onClick={() => void perform((db) => db.synchronize(), t('synchronized'))}>{t('sync')}</button><button className={`${actionClass} w-full`} disabled={!run?.syncedAt || busy || offline || pending > 0} onClick={() => void perform((db) => db.retry(), t('replayed'))}>{t('retry')}</button><p className="text-sm text-aco">{t('retryExplanation')}</p></Folha>
          <Folha className="space-y-4 p-5"><h2 className="font-display font-bold uppercase">{t('businessTitle')}</h2><p className="text-sm text-aco">{t('businessExplanation')}</p>{failed > 0 && <PillStatus tone="reprova">{t('failures', { count: failed })}</PillStatus>}<button className={actionClass} disabled={busy} onClick={() => void perform(async (db) => { await db.resetDemo(); setSignature(''); }, t('resetDone'))}>{t('reset')}</button></Folha>
        </aside>
      </div>
    </main>
  );
}
