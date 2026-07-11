'use client';

import { useState, type DragEvent } from 'react';
import { useTranslations } from 'next-intl';
import { Folha } from '@opsck/ui';
import {
  ITEM_TYPES,
  newItem,
  toApiItem,
  type ApiItem,
  type EditorItem,
  type ItemType,
} from '@/lib/template-model';
import { ChecklistPreview } from '@/components/checklist-preview';

const inputCls =
  'w-full rounded-folha border border-aco/40 bg-loza px-3 py-2 text-sm text-tinta outline-none focus:border-conforme focus:ring-2 focus:ring-conforme/30';

interface TemplateEditorProps {
  title: string;
  initial?: { name: string; description: string; items: EditorItem[] };
  onSubmit: (payload: { name: string; description?: string; items: ApiItem[] }) => Promise<void>;
}

export function TemplateEditor({ title, initial, onSubmit }: TemplateEditorProps) {
  const t = useTranslations('editor');
  const [name, setName] = useState(initial?.name ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [items, setItems] = useState<EditorItem[]>(initial?.items ?? [newItem()]);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const typeLabel = (ty: ItemType) =>
    t(
      ty === 'yes_no'
        ? 'typeYesNo'
        : ty === 'choice'
          ? 'typeChoice'
          : ty === 'number'
            ? 'typeNumber'
            : ty === 'text'
              ? 'typeText'
              : 'typePhoto',
    );

  function patch(key: string, changes: Partial<EditorItem>) {
    setItems((prev) => prev.map((it) => (it.key === key ? { ...it, ...changes } : it)));
  }
  function move(from: number, to: number) {
    if (to < 0 || to >= items.length) return;
    setItems((prev) => {
      const arr = [...prev];
      const [m] = arr.splice(from, 1);
      if (m) arr.splice(to, 0, m);
      return arr;
    });
  }
  function onDrop(e: DragEvent, to: number) {
    e.preventDefault();
    if (dragIndex !== null && dragIndex !== to) move(dragIndex, to);
    setDragIndex(null);
  }

  async function onSave() {
    setError(null);
    if (!name.trim() || items.length === 0 || items.some((it) => !it.label.trim())) {
      setError(t('saveError'));
      return;
    }
    setSaving(true);
    try {
      await onSubmit({
        name: name.trim(),
        description: description.trim() || undefined,
        items: items.map(toApiItem),
      });
    } catch {
      setError(t('saveError'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_360px]">
      <div>
        <h1 className="font-display text-3xl font-black uppercase tracking-tight text-tinta">
          {title}
        </h1>

        <div className="mt-5 space-y-3">
          <input
            className={inputCls}
            placeholder={t('name')}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <input
            className={inputCls}
            placeholder={t('description')}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>

        <div className="mt-6 flex items-center justify-between">
          <h2 className="font-display text-lg font-bold uppercase tracking-wide text-tinta">
            {t('itemsTitle')}
          </h2>
          <span className="text-xs text-aco">{t('dragHint')}</span>
        </div>

        <ul className="mt-3 space-y-3">
          {items.map((item, index) => (
            <li
              key={item.key}
              draggable
              onDragStart={() => setDragIndex(index)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => onDrop(e, index)}
            >
              <Folha className="p-4">
                <div className="flex items-center gap-2">
                  <span className="cursor-grab select-none text-aco" title={t('dragHint')}>
                    ⠿
                  </span>
                  <select
                    className={inputCls}
                    value={item.type}
                    onChange={(e) => patch(item.key, { type: e.target.value as ItemType })}
                  >
                    {ITEM_TYPES.map((ty) => (
                      <option key={ty} value={ty}>
                        {typeLabel(ty)}
                      </option>
                    ))}
                  </select>
                  <div className="flex shrink-0 gap-1">
                    <button
                      type="button"
                      onClick={() => move(index, index - 1)}
                      className="rounded-folha border border-aco/30 px-2 text-tinta hover:bg-azulejo"
                      aria-label="↑"
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      onClick={() => move(index, index + 1)}
                      className="rounded-folha border border-aco/30 px-2 text-tinta hover:bg-azulejo"
                      aria-label="↓"
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      onClick={() => setItems((p) => p.filter((x) => x.key !== item.key))}
                      className="rounded-folha border border-reprova/30 px-2 text-reprova hover:bg-reprova/5"
                    >
                      {t('remove')}
                    </button>
                  </div>
                </div>

                <input
                  className={`${inputCls} mt-3`}
                  placeholder={t('itemLabel')}
                  value={item.label}
                  onChange={(e) => patch(item.key, { label: e.target.value })}
                />

                <ItemConfig item={item} patch={(c) => patch(item.key, c)} />

                <div className="mt-3 flex flex-wrap gap-4 text-sm">
                  <label className="flex items-center gap-2 text-tinta">
                    <input
                      type="checkbox"
                      checked={item.critical}
                      onChange={(e) => patch(item.key, { critical: e.target.checked })}
                    />
                    {t('critical')}
                  </label>
                  <label className="flex items-center gap-2 text-tinta">
                    <input
                      type="checkbox"
                      checked={item.allowNa}
                      onChange={(e) => patch(item.key, { allowNa: e.target.checked })}
                    />
                    {t('allowNa')}
                  </label>
                </div>
              </Folha>
            </li>
          ))}
        </ul>

        <button
          type="button"
          onClick={() => setItems((p) => [...p, newItem()])}
          className="mt-3 rounded-folha border border-dashed border-aco/50 px-4 py-2 text-sm text-tinta hover:bg-loza"
        >
          + {t('addItem')}
        </button>

        <div className="mt-6 flex items-center gap-3">
          <button
            type="button"
            onClick={onSave}
            disabled={saving}
            className="rounded-folha bg-conforme px-5 py-2.5 font-medium text-loza hover:opacity-90 disabled:opacity-60"
          >
            {saving ? t('saving') : t('save')}
          </button>
          {error ? <span className="text-sm text-reprova">{error}</span> : null}
        </div>
      </div>

      <aside className="lg:sticky lg:top-8 lg:self-start">
        <p className="mb-2 font-mono text-xs uppercase tracking-wide text-aco">{t('preview')}</p>
        <ChecklistPreview name={name} items={items} />
      </aside>
    </div>
  );
}

function ItemConfig({
  item,
  patch,
}: {
  item: EditorItem;
  patch: (changes: Partial<EditorItem>) => void;
}) {
  const t = useTranslations('editor');

  if (item.type === 'yes_no') {
    return (
      <fieldset className="mt-3 text-sm">
        <legend className="mb-1 text-aco">{t('failOnLabel')}</legend>
        <div className="flex gap-4">
          {(['no', 'yes'] as const).map((v) => (
            <label key={v} className="flex items-center gap-2 text-tinta">
              <input
                type="radio"
                name={`failOn-${item.key}`}
                checked={item.failOn === v}
                onChange={() => patch({ failOn: v })}
              />
              {v === 'no' ? t('failOnNo') : t('failOnYes')}
            </label>
          ))}
        </div>
      </fieldset>
    );
  }

  if (item.type === 'choice') {
    return (
      <div className="mt-3 space-y-2">
        {item.options.map((o) => (
          <div key={o.id} className="flex items-center gap-2">
            <input
              className={inputCls}
              placeholder={t('optionPlaceholder')}
              value={o.label}
              onChange={(e) =>
                patch({
                  options: item.options.map((x) =>
                    x.id === o.id ? { ...x, label: e.target.value } : x,
                  ),
                })
              }
            />
            <label className="flex shrink-0 items-center gap-1 text-xs text-reprova">
              <input
                type="checkbox"
                checked={o.fails}
                onChange={(e) =>
                  patch({
                    options: item.options.map((x) =>
                      x.id === o.id ? { ...x, fails: e.target.checked } : x,
                    ),
                  })
                }
              />
              {t('optionFails')}
            </label>
            <button
              type="button"
              onClick={() => patch({ options: item.options.filter((x) => x.id !== o.id) })}
              className="shrink-0 px-2 text-aco hover:text-reprova"
            >
              ×
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={() =>
            patch({
              options: [...item.options, { id: crypto.randomUUID(), label: '', fails: false }],
            })
          }
          className="text-sm text-conforme hover:underline"
        >
          + {t('addOption')}
        </button>
      </div>
    );
  }

  if (item.type === 'number') {
    return (
      <div className="mt-3 grid grid-cols-3 gap-2">
        <input
          className={inputCls}
          type="number"
          placeholder={t('min')}
          value={item.min}
          onChange={(e) => patch({ min: e.target.value })}
        />
        <input
          className={inputCls}
          type="number"
          placeholder={t('max')}
          value={item.max}
          onChange={(e) => patch({ max: e.target.value })}
        />
        <input
          className={inputCls}
          placeholder={t('unit')}
          value={item.unit}
          onChange={(e) => patch({ unit: e.target.value })}
        />
      </div>
    );
  }

  if (item.type === 'photo') {
    return (
      <label className="mt-3 flex items-center gap-2 text-sm text-tinta">
        <input
          type="checkbox"
          checked={item.cameraOnly}
          onChange={(e) => patch({ cameraOnly: e.target.checked })}
        />
        {t('cameraOnly')}
      </label>
    );
  }

  return null;
}
