import { useTranslations } from 'next-intl';
import { PillStatus } from '@opsck/ui';
import type { EditorItem } from '@/lib/template-model';

function TypePreview({ item }: { item: EditorItem }) {
  const t = useTranslations('editor');
  switch (item.type) {
    case 'yes_no':
      return (
        <div className="grid grid-cols-2 gap-2">
          <span className="rounded-folha bg-conforme/10 py-3 text-center font-bold text-conforme">
            {t('previewYes')}
          </span>
          <span className="rounded-folha bg-reprova/10 py-3 text-center font-bold text-reprova">
            {t('previewNo')}
          </span>
        </div>
      );
    case 'choice':
      return (
        <div className="space-y-1.5">
          {item.options
            .filter((o) => o.label.trim())
            .map((o) => (
              <span key={o.id} className="block rounded-folha border border-aco/30 px-3 py-2 text-sm">
                {o.label}
              </span>
            ))}
        </div>
      );
    case 'number':
      return (
        <div className="rounded-folha border border-aco/30 px-3 py-3 text-sm text-aco">
          {item.unit ? `___ ${item.unit}` : '___'}
          {item.min || item.max ? ` (${item.min || '−∞'}–${item.max || '∞'})` : ''}
        </div>
      );
    case 'text':
      return <div className="rounded-folha border border-aco/30 px-3 py-6 text-sm text-aco">…</div>;
    case 'photo':
      return (
        <div className="rounded-folha bg-tinta/5 py-4 text-center text-sm font-medium text-tinta">
          📷 {t('previewPhoto')}
        </div>
      );
  }
}

/** Prévia do checklist como o operador vê no celular (doc 07 §4). */
export function ChecklistPreview({ name, items }: { name: string; items: EditorItem[] }) {
  const t = useTranslations('editor');
  return (
    <div className="mx-auto w-full max-w-[340px] rounded-[28px] border-[6px] border-tinta/70 bg-azulejo p-3">
      <div className="rounded-folha bg-tinta px-3 py-2">
        <p className="font-display text-sm font-bold uppercase tracking-wide text-loza">
          {name || '—'}
        </p>
      </div>
      {items.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-aco">{t('previewEmpty')}</p>
      ) : (
        <ul className="mt-3 space-y-3">
          {items.map((it, i) => (
            <li key={it.key} className="rounded-folha bg-loza p-3 shadow-folha">
              <div className="mb-2 flex items-start justify-between gap-2">
                <span className="text-sm font-medium text-tinta">
                  {i + 1}. {it.label || '—'}
                </span>
                {it.critical ? <PillStatus tone="reprova">{t('criticalBadge')}</PillStatus> : null}
              </div>
              <TypePreview item={it} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
