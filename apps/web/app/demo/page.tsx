'use client';

import { appLocale } from '@/lib/locale';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Carimbo, Folha, PillStatus, cn } from '@opsck/ui';
import { DEMO_ITEMS, DemoStore, type DemoRun } from '@/lib/demo';

const actionClass = 'min-h-12 rounded-folha border border-aco/30 px-4 py-3 font-medium transition-colors hover:bg-azulejo focus-visible:outline focus-visible:outline-2 focus-visible:outline-tinta disabled:cursor-not-allowed disabled:opacity-50';

export default function PublicDemoPage() {
  const t = useTranslations('publicDemo');
  const store = useRef<DemoStore | null>(null);
  const inFlight = useRef(false);
  const [run, setRun] = useState<DemoRun | null>(null);
  const [pending, setPending] = useState(0);
  const [paused, setPaused] = useState(false);
  const [connected, setConnected] = useState(true);
  const [busy, setBusy] = useState(false);
  const [offlineReady, setOfflineReady] = useState(false);
  const [signature, setSignature] = useState('');
  const [notice, setNotice] = useState('');
  const offline = paused || !connected;

  async function refresh(db: DemoStore) {
    setRun(await db.readRun());
    setPending((await db.queue.pending()).length);
  }

  useEffect(() => {
    let active = true;
    const db = new DemoStore();
    store.current = db;
    setConnected(navigator.onLine);
    const onOnline = () => setConnected(true);
    const onOffline = () => setConnected(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    void db.readRun().then(async (saved) => {
      if (!active) return;
      setRun(saved);
      setSignature(saved.signature);
      setPending((await db.queue.pending()).length);
    }).catch(() => { if (active) setNotice(t('storageError')); });
    if (process.env.NEXT_PUBLIC_OPS_DEMO === 'true' && 'serviceWorker' in navigator) {
      void navigator.serviceWorker.register('/portfolio/opschecklist/demo-sw.js', { scope: '/portfolio/opschecklist/' }).then(() => navigator.serviceWorker.ready).then(() => { if (active) setOfflineReady(true); }).catch(() => {});
    }
    return () => {
      active = false; store.current = null; db.close();
      window.removeEventListener('online', onOnline); window.removeEventListener('offline', onOffline);
    };
  }, [t]);

  // Foreground reconciliation covers reload, reconnection and resuming queued work.
  useEffect(() => {
    const db = store.current;
    if (!db || offline || !pending || inFlight.current) return;
    inFlight.current = true; setBusy(true);
    void db.synchronize().then((result) => setNotice(t(result.rejected ? 'syncError' : 'synchronized')))
      .catch(() => setNotice(t('syncError')))
      .finally(async () => { await refresh(db); inFlight.current = false; setBusy(false); });
  }, [offline, pending, t]);

  async function perform(action: (db: DemoStore) => Promise<void | { accepted: number; rejected: number }>, message: string, sync = true) {
    const db = store.current;
    if (!db || inFlight.current) return;
    inFlight.current = true; setBusy(true);
    try {
      const actionResult = await action(db);
      setNotice(!sync && actionResult && actionResult.rejected > 0 ? t('syncError') : message);
      if (sync && !offline) {
        try { const result = await db.synchronize(); if (result.rejected) setNotice(t('syncError')); }
        catch { setNotice(t('syncError')); }
      }
      await refresh(db);
    } catch (error) { setNotice(t(error instanceof Error && error.message === 'runLimit' ? 'runLimit' : sync ? 'storageError' : 'syncError')); }
    finally { inFlight.current = false; setBusy(false); }
  }

  function downloadReceipt() {
    if (!run?.serverCompletedAt) return;
    const report = { checklist: 'kitchen-opening', answers: run.serverAnswers, signature: run.signature,
      completedAt: run.serverCompletedAt, server: { receiptId: run.receiptId, syncedAt: run.syncedAt, acceptedIds: run.acceptedIds } };
    const url = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a'); link.href = url; link.download = 'opschecklist-comprovante.json'; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const answered = run ? Object.keys(run.answers).length : 0;
  const failed = run ? Object.values(run.answers).filter((value) => value === 'fail').length : 0;
  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-10">
      <Link href="/" className="inline-flex min-h-12 items-center font-mono text-sm text-conforme">← OpsChecklist</Link>
      <header className="relative overflow-hidden rounded-folha border border-conforme bg-conforme p-6 text-loza sm:p-10">
        <div className="grid items-end gap-8 md:grid-cols-[1.5fr_1fr]">
          <div className="space-y-4"><p className="font-mono text-xs uppercase tracking-widest">{t('eyebrow')}</p>
            <h1 className="max-w-xl text-balance font-display text-3xl font-black uppercase leading-tight sm:text-5xl">{t('title')}</h1>
            <p className="max-w-xl text-pretty leading-relaxed">{t('scope')}</p>
          </div>
          <div className="rounded-folha border border-loza/30 p-5"><p className="font-mono text-xs uppercase">{t('stages')}</p>
            <p className="mt-4 font-display text-6xl tabular-nums">{answered}<span className="text-2xl opacity-70">/3</span></p>
            <p className="mt-2 text-sm">{t('answered')}</p>
            <progress className="mt-4 h-2 w-full accent-loza" max={3} value={answered} aria-label={t('progress')} />
          </div>
        </div>
      </header>
      <Folha className="flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5">
        <div><p className="font-display font-bold uppercase text-tinta">{t('shift')}</p><p className="mt-1 text-sm text-aco">{t('operator')}</p></div>
        <div className="flex flex-wrap items-center gap-3"><PillStatus tone={offline ? 'janela' : 'conforme'}>{offline ? t('offline') : t('online')}</PillStatus>
          <button className={actionClass} disabled={busy} aria-pressed={paused} onClick={() => { setPaused(!paused); setNotice(t('connectionScope')); }}>{paused ? t('reconnect') : t('disconnect')}</button></div>
      </Folha>
      <p role="status" aria-live="polite" className="min-h-6 text-sm text-aco">{notice || t('instructions')}</p>
      <div className="grid items-start gap-6 lg:grid-cols-[1.3fr_1fr]">
        <Folha className="space-y-6 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-display text-xl font-bold uppercase">{t('checklist')}</h2><PillStatus tone="neutro">{answered}/3 {t('answered')}</PillStatus></div>
          {!run ? <p>{t('loading')}</p> : DEMO_ITEMS.map((item, index) => (
            <fieldset key={item.id} disabled={busy || !!run.completedAt} className="space-y-3 border-b border-dashed border-aco/30 pb-5">
              <legend className="mb-3 text-lg font-medium"><span className="mr-3 font-mono text-sm tabular-nums text-conforme">0{index + 1}</span>{t(item.label)}</legend>
              <div className="grid grid-cols-2 gap-3">{(['pass', 'fail'] as const).map((value) => (
                <button key={value} aria-pressed={run.answers[item.id] === value} className={cn(actionClass, run.answers[item.id] === value && (value === 'pass' ? 'border-conforme bg-conforme text-loza hover:bg-conforme' : 'border-reprova bg-reprova text-loza hover:bg-reprova'))} onClick={() => void perform((db) => db.answer(item.id, value), t('saved'))}>{value === 'pass' ? '✓ ' : '✕ '}{t(value)}</button>
              ))}</div>
            </fieldset>
          ))}
          {!run?.completedAt ? <div className="space-y-3"><label htmlFor="demo-signature" className="block font-medium">{t('signature')}</label><input id="demo-signature" autoComplete="off" value={signature} maxLength={60} onChange={(event) => setSignature(event.target.value)} placeholder={t('signaturePlaceholder')} className="min-h-12 w-full rounded-folha border border-aco/40 bg-loza px-3 text-tinta focus-visible:outline focus-visible:outline-2 focus-visible:outline-conforme" /><button className={cn(actionClass, 'w-full bg-conforme text-loza hover:bg-conforme')} disabled={busy || answered !== 3 || signature.trim().length < 2} onClick={() => void perform((db) => db.complete(signature), t('completedLocal'))}>{t('complete')}</button></div> : <><Carimbo title={run.serverCompletedAt ? (failed ? t('partialStamp') : t('stamp')) : t('localStamp')} who={run.signature} time={new Date(run.serverCompletedAt ?? run.completedAt).toLocaleTimeString(appLocale(), { hour: '2-digit', minute: '2-digit' })} summary={t('summary', { count: 3 - failed })} tone={failed ? 'parcial' : 'conforme'} animate /><p className="text-sm text-aco">{t(run.serverCompletedAt ? 'serverConfirmed' : 'receiptPending')}</p><button className={cn(actionClass, 'w-full')} disabled={!run.serverCompletedAt} onClick={downloadReceipt}>{t('download')} ↓</button></>}
        </Folha>
        <aside className="space-y-5">
          <Folha className="space-y-5 p-5 sm:p-6"><h2 className="font-display text-xl font-bold uppercase">{t('proofTitle')}</h2><dl className="grid grid-cols-2 gap-5"><div><dt className="text-sm text-aco">{t('pending')}</dt><dd className="font-display text-4xl font-black tabular-nums">{pending}</dd></div><div><dt className="text-sm text-aco">{t('accepted')}</dt><dd className="font-display text-4xl font-black tabular-nums text-conforme">{run?.acceptedIds.length ?? 0}</dd></div></dl><p className="text-sm leading-relaxed text-aco">{t('queueExplanation')}</p>
            {run?.receiptId && <div className="rounded-folha border border-conforme/30 bg-conforme/5 p-3"><p className="text-xs text-aco">{t('receipt')}</p><p className="mt-1 break-all font-mono text-sm text-conforme">{run.receiptId}</p></div>}
            <button className={cn(actionClass, 'w-full')} disabled={!run || busy || offline || pending === 0} onClick={() => void perform((db) => db.synchronize(), t('synchronized'), false)}>{t('sync')}</button><button className={cn(actionClass, 'w-full')} disabled={!run?.syncedAt || busy || offline || pending > 0} onClick={() => void perform((db) => db.retry(), t('replayed'), false)}>{t('retry')}</button><p className="text-sm text-aco">{t('retryExplanation')}</p></Folha>
          <Folha className="space-y-4 p-5"><h2 className="font-display font-bold uppercase">{t('businessTitle')}</h2><p className="text-sm leading-relaxed text-aco">{t('businessExplanation')}</p>{failed > 0 && <PillStatus tone="reprova">{t('failures', { count: failed })}</PillStatus>}<button className={actionClass} disabled={busy} onClick={() => void perform(async (db) => { await db.resetDemo(); setSignature(''); }, t('resetDone'), false)}>{t('reset')}</button><p className="text-xs leading-relaxed text-aco">{t('privacy')}</p></Folha>
        </aside>
      </div>
      {process.env.NEXT_PUBLIC_OPS_DEMO === 'true' && <p className="text-sm text-aco">{offlineReady ? t('offlineReady') : t('offlinePreparing')}</p>}
    </main>
  );
}
