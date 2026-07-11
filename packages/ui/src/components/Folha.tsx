import { type HTMLAttributes } from 'react';
import { cn } from '../lib/cn';

/**
 * Folha (doc 07 §8) — o cartão base: uma "folha" de papel sobre o azulejo.
 * Hierarquia por borda e camada de cor, sombra quase nula.
 */
export function Folha({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn('rounded-folha border border-aco/20 bg-loza shadow-folha', className)}
      {...props}
    />
  );
}
