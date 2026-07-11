import type { ItemType } from '@opsck/shared';

export type { ItemType };

export interface EditorOption {
  id: string;
  label: string;
  fails: boolean;
}

/** Estado de edição de um item (mais frouxo que a API; convertido ao salvar). */
export interface EditorItem {
  key: string;
  type: ItemType;
  label: string;
  critical: boolean;
  allowNa: boolean;
  failOn: 'no' | 'yes';
  options: EditorOption[];
  min: string;
  max: string;
  unit: string;
  cameraOnly: boolean;
}

export const ITEM_TYPES: ItemType[] = ['yes_no', 'choice', 'number', 'text', 'photo'];

function defaultOptions(): EditorOption[] {
  return [
    { id: crypto.randomUUID(), label: '', fails: false },
    { id: crypto.randomUUID(), label: '', fails: true },
  ];
}

export function newItem(type: ItemType = 'yes_no'): EditorItem {
  return {
    key: crypto.randomUUID(),
    type,
    label: '',
    critical: false,
    allowNa: false,
    failOn: 'no',
    options: defaultOptions(),
    min: '',
    max: '',
    unit: '',
    cameraOnly: false,
  };
}

export interface ApiItem {
  type: ItemType;
  label: string;
  critical: boolean;
  config: Record<string, unknown>;
}

/** EditorItem → payload da API (config por tipo, RN-C02). */
export function toApiItem(item: EditorItem): ApiItem {
  const base: Record<string, unknown> = { allowNa: item.allowNa };
  let config: Record<string, unknown>;
  switch (item.type) {
    case 'yes_no':
      config = { ...base, failOn: item.failOn };
      break;
    case 'choice':
      config = {
        ...base,
        options: item.options
          .filter((o) => o.label.trim())
          .map((o) => ({ id: o.id, label: o.label.trim(), fails: o.fails })),
      };
      break;
    case 'number':
      config = {
        ...base,
        min: item.min === '' ? null : Number(item.min),
        max: item.max === '' ? null : Number(item.max),
        ...(item.unit ? { unit: item.unit } : {}),
      };
      break;
    case 'photo':
      config = { ...base, cameraOnly: item.cameraOnly };
      break;
    case 'text':
    default:
      config = { ...base };
  }
  return { type: item.type, label: item.label.trim(), critical: item.critical, config };
}

interface ApiDetailItem {
  type: ItemType;
  label: string;
  critical: boolean;
  config: unknown;
}

/** Item vindo do detalhe da API → EditorItem. */
export function fromApiItem(it: ApiDetailItem): EditorItem {
  const c = (it.config ?? {}) as Record<string, unknown>;
  const rawOptions = Array.isArray(c.options) ? (c.options as Array<Record<string, unknown>>) : [];
  return {
    key: crypto.randomUUID(),
    type: it.type,
    label: it.label,
    critical: it.critical,
    allowNa: c.allowNa === true,
    failOn: c.failOn === 'yes' ? 'yes' : 'no',
    options: rawOptions.length
      ? rawOptions.map((o) => ({
          id: typeof o.id === 'string' ? o.id : crypto.randomUUID(),
          label: typeof o.label === 'string' ? o.label : '',
          fails: o.fails === true,
        }))
      : defaultOptions(),
    min: typeof c.min === 'number' ? String(c.min) : '',
    max: typeof c.max === 'number' ? String(c.max) : '',
    unit: typeof c.unit === 'string' ? c.unit : '',
    cameraOnly: c.cameraOnly === true,
  };
}
