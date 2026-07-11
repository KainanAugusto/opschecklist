import { cn } from '../lib/cn';

export type CarimboTone = 'conforme' | 'parcial' | 'reprova';

const toneClasses: Record<CarimboTone, string> = {
  conforme: 'text-conforme border-conforme',
  parcial: 'text-janela border-janela',
  reprova: 'text-reprova border-reprova',
};

export interface CarimboProps {
  /** Ex.: "CONCLUÍDO" ou "NÃO EXECUTADO". */
  title: string;
  /** Carimbo de hora, ex.: "06:47". */
  time?: string;
  /** Autor e setor, ex.: "Jean A. — Cozinha". */
  who?: string;
  /** Resumo, ex.: "18/18 conformes". */
  summary?: string;
  tone?: CarimboTone;
  /** Estampa ao concluir (1.15→1, 250ms). Desativada sob prefers-reduced-motion. */
  animate?: boolean;
  className?: string;
}

/**
 * Carimbo (doc 07 §3) — a assinatura visual única do produto. Selo retangular
 * levemente rotacionado (−2°), borda dupla, em Plex Mono. O mesmo artefato viaja
 * da tela para o PDF de auditoria e para o e-mail de resumo: a identidade
 * acompanha a prova.
 */
export function Carimbo({
  title,
  time,
  who,
  summary,
  tone = 'conforme',
  animate = false,
  className,
}: CarimboProps) {
  const label = ['Carimbo', title, time, summary].filter(Boolean).join(' ');
  return (
    <div
      role="img"
      aria-label={label}
      className={cn(
        '-rotate-2 select-none rounded-[2px] border-2 px-3 py-2 font-mono text-sm leading-tight',
        // borda dupla: anel interno separado por uma faixa da cor da "folha"
        'shadow-[inset_0_0_0_2px_var(--color-loza),inset_0_0_0_3px_currentColor]',
        toneClasses[tone],
        animate && 'animate-carimbo',
        className,
      )}
    >
      <div className="font-semibold tracking-wider">
        {title}
        {time ? ` · ${time}` : ''}
      </div>
      {who ? <div className="opacity-90">{who}</div> : null}
      {summary ? <div className="opacity-90">{summary}</div> : null}
    </div>
  );
}
