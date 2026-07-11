'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { PillStatus } from '@opsck/ui';
import type { ItemType } from '@opsck/shared';

export type AnswerValue = boolean | string[] | number | string | null;

export interface AnswerState {
  value: AnswerValue;
  result: 'pass' | 'fail' | 'na' | null;
  note: string;
  saving: boolean;
  saved: boolean;
  error: boolean;
}

export interface ExecItem {
  id: string;
  position: number;
  type: ItemType;
  label: string;
  critical: boolean;
  config: Record<string, unknown>;
}

interface Props {
  index: number;
  item: ExecItem;
  state: AnswerState | undefined;
  disabled: boolean;
  onAnswer: (value: AnswerValue) => void;
  onNote: (note: string) => void;
}

// Alvo de toque nunca abaixo de 48px (doc 07 §4 — "luvas finas, sem gestos de precisão").
const BTN = 'min-h-[48px] rounded-folha px-4 text-base font-semibold transition-colors';

/** Um item = um bloco, resposta em botões gigantes (doc 07 §4). */
export function ExecutionItem({ index, item, state, disabled, onAnswer, onNote }: Props) {
  const t = useTranslations('exec');
  const [showNote, setShowNote] = useState(!!state?.note);
  const requireNote = item.config.requireNote === true;
  const value = state?.value ?? null;

  return (
    <li className="rounded-folha bg-loza p-4 shadow-folha">
      <div className="mb-3 flex items-start justify-between gap-2">
        <span className="text-base font-medium text-tinta">
          {index}. {item.label}
        </span>
        <span className="flex shrink-0 items-center gap-1.5">
          {item.critical ? <PillStatus tone="reprova">{t('critical')}</PillStatus> : null}
          {state?.result === 'fail' ? (
            <PillStatus tone="reprova">✕ {t('failed')}</PillStatus>
          ) : state?.saving ? (
            <PillStatus tone="neutro">◷ {t('saving')}</PillStatus>
          ) : state?.error ? (
            <PillStatus tone="janela">{t('saveRetry')}</PillStatus>
          ) : state?.saved ? (
            <PillStatus tone="conforme">✓</PillStatus>
          ) : null}
        </span>
      </div>

      <AnswerControl item={item} value={value} disabled={disabled} onAnswer={onAnswer} />

      {requireNote || showNote ? (
        <textarea
          value={state?.note ?? ''}
          onChange={(e) => onNote(e.target.value)}
          disabled={disabled}
          placeholder={t('notePlaceholder')}
          className="mt-3 w-full rounded-folha border border-aco/30 bg-loza p-3 text-sm text-tinta disabled:opacity-60"
          rows={2}
        />
      ) : (
        !disabled && (
          <button
            type="button"
            onClick={() => setShowNote(true)}
            className="mt-2 text-xs text-aco hover:underline"
          >
            + {t('addNote')}
          </button>
        )
      )}
    </li>
  );
}

function AnswerControl({
  item,
  value,
  disabled,
  onAnswer,
}: {
  item: ExecItem;
  value: AnswerValue;
  disabled: boolean;
  onAnswer: (value: AnswerValue) => void;
}) {
  const t = useTranslations('exec');

  switch (item.type) {
    case 'yes_no':
      return (
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            disabled={disabled}
            onClick={() => onAnswer(true)}
            aria-pressed={value === true}
            className={`${BTN} ${
              value === true
                ? 'bg-conforme text-loza'
                : 'bg-conforme/10 text-conforme hover:bg-conforme/20'
            } disabled:opacity-60`}
          >
            {t('yes')}
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onAnswer(false)}
            aria-pressed={value === false}
            className={`${BTN} ${
              value === false
                ? 'bg-reprova text-loza'
                : 'bg-reprova/10 text-reprova hover:bg-reprova/20'
            } disabled:opacity-60`}
          >
            {t('no')}
          </button>
        </div>
      );

    case 'choice': {
      const options = Array.isArray(item.config.options)
        ? (item.config.options as Array<{ id: string; label: string }>)
        : [];
      const multiple = item.config.multiple === true;
      const selected = Array.isArray(value) ? (value as string[]) : [];
      const toggle = (id: string) => {
        if (multiple) {
          onAnswer(selected.includes(id) ? selected.filter((s) => s !== id) : [...selected, id]);
        } else {
          onAnswer([id]);
        }
      };
      return (
        <div className="space-y-2">
          {options.map((o) => {
            const on = selected.includes(o.id);
            return (
              <button
                key={o.id}
                type="button"
                disabled={disabled}
                onClick={() => toggle(o.id)}
                aria-pressed={on}
                className={`${BTN} flex w-full items-center gap-3 text-left ${
                  on ? 'bg-tinta text-loza' : 'border border-aco/30 text-tinta hover:bg-azulejo'
                } disabled:opacity-60`}
              >
                <span
                  aria-hidden
                  className={`inline-block h-4 w-4 shrink-0 ${multiple ? 'rounded-sm' : 'rounded-full'} border ${
                    on ? 'border-loza bg-loza' : 'border-aco/50'
                  }`}
                />
                {o.label}
              </button>
            );
          })}
        </div>
      );
    }

    case 'number': {
      const unit = typeof item.config.unit === 'string' ? item.config.unit : '';
      return (
        <div className="flex items-center gap-2">
          <input
            type="number"
            inputMode="decimal"
            disabled={disabled}
            defaultValue={typeof value === 'number' ? value : ''}
            onBlur={(e) => {
              const raw = e.target.value.trim();
              if (raw !== '') onAnswer(Number(raw));
            }}
            className="min-h-[48px] w-full rounded-folha border border-aco/30 bg-loza px-4 text-lg text-tinta disabled:opacity-60"
          />
          {unit ? <span className="text-sm text-aco">{unit}</span> : null}
        </div>
      );
    }

    case 'text':
      return (
        <textarea
          disabled={disabled}
          defaultValue={typeof value === 'string' ? value : ''}
          onBlur={(e) => onAnswer(e.target.value)}
          rows={3}
          className="w-full rounded-folha border border-aco/30 bg-loza p-3 text-base text-tinta disabled:opacity-60"
        />
      );

    case 'photo':
      // Câmera + upload com retry pertencem ao S04.2 (offline). Aqui o item fica
      // visível e explicado, sem bloquear a conclusão do checklist.
      return (
        <div className="rounded-folha border border-dashed border-aco/40 bg-tinta/5 p-4 text-center text-sm text-aco">
          📷 {t('photoSoon')}
        </div>
      );
  }
}
