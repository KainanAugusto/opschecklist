import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from 'react';

const fieldClass =
  'w-full rounded-folha border border-aco/40 bg-loza px-3 py-2 text-tinta outline-none transition-colors focus:border-conforme focus:ring-2 focus:ring-conforme/30';

export function TextField({
  label,
  ...props
}: { label: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-tinta">{label}</span>
      <input className={fieldClass} {...props} />
    </label>
  );
}

export function SelectField({
  label,
  children,
  ...props
}: { label: string; children: ReactNode } & SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-tinta">{label}</span>
      <select className={fieldClass} {...props}>
        {children}
      </select>
    </label>
  );
}
