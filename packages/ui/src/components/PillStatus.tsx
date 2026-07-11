import { type HTMLAttributes } from 'react';
import { cn } from '../lib/cn';

export type PillTone = 'conforme' | 'reprova' | 'janela' | 'neutro';

const toneClasses: Record<PillTone, string> = {
  conforme: 'bg-conforme/10 text-conforme',
  reprova: 'bg-reprova/10 text-reprova',
  janela: 'bg-janela/15 text-janela',
  neutro: 'bg-aco/15 text-aco',
};

export interface PillStatusProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: PillTone;
}

/**
 * PillStatus (doc 07 §8) — cor semântica nunca é a única codificação: sempre
 * acompanhar de ícone+texto (WCAG, doc 07 §7). O `children` traz o rótulo.
 */
export function PillStatus({ tone = 'neutro', className, children, ...props }: PillStatusProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-pill px-2.5 py-0.5 text-xs font-medium uppercase tracking-wide',
        toneClasses[tone],
        className,
      )}
      {...props}
    >
      {children}
    </span>
  );
}
