'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { PhotoConfig } from '@opsck/shared';
import { fileUrl } from '@/lib/api';
import { compressImage, imageToBase64 } from '@/lib/image-compression';
import { getUploadQueue } from '@/lib/photo-store';
import type { ExecItem } from './execution-item';

export interface ServerPhoto {
  id: string;
  key: string;
  width: number;
  height: number;
}

interface PhotoCaptureControlProps {
  item: ExecItem;
  executionId: string;
  serverPhotos: ServerPhoto[];
  disabled: boolean;
  /** Avisa a tela de execução que há foto nova para sincronizar. */
  onCaptured: () => void;
}

interface ShownPhoto {
  key: string;
  url: string;
  pending: boolean; // ainda no aparelho, aguardando upload
}

const MAX_PHOTOS = 10;

/**
 * Captura de foto offline-first (RN-E09). A foto é comprimida no cliente, gravada
 * no IndexedDB (fila de upload) e sobe por retry exponencial ao reconectar; a
 * execução conclui sem esperar (doc 05 §4). Exibe as já sincronizadas (do servidor)
 * e as pendentes (do aparelho) lado a lado, com marcador de pendência.
 */
export function PhotoCaptureControl({
  item,
  executionId,
  serverPhotos,
  disabled,
  onCaptured,
}: PhotoCaptureControlProps) {
  const t = useTranslations('exec');
  const config = item.config as PhotoConfig;
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [localPhotos, setLocalPhotos] = useState<ShownPhoto[]>([]);
  const [capturing, setCapturing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Carrega as fotos que ainda não foram confirmadas pelo servidor (pendentes ou
  // recém-enviadas cuja mutação ainda não voltou no refetch), montando um preview
  // local a partir do base64 guardado no IndexedDB.
  const refreshLocal = useCallback(async () => {
    const serverKeys = new Set(serverPhotos.map((p) => p.key));
    const stored = await getUploadQueue().byItem(executionId, item.id);
    const shown: ShownPhoto[] = stored
      .filter((s) => !(s.uploadKey && serverKeys.has(s.uploadKey)))
      .map((s) => ({
        key: `local-${s.id}`,
        url: `data:${s.contentType};base64,${s.base64}`,
        pending: s.uploadedAt == null,
      }));
    setLocalPhotos(shown);
  }, [executionId, item.id, serverPhotos]);

  useEffect(() => {
    void refreshLocal();
  }, [refreshLocal]);

  const totalShown = serverPhotos.length + localPhotos.length;

  const handleFileSelect = async (file: File) => {
    if (totalShown >= MAX_PHOTOS) {
      setError(t('maxPhotosReached'));
      return;
    }
    setCapturing(true);
    setError(null);
    try {
      const compressed = await compressImage(file);
      const base64 = await imageToBase64(compressed);
      await getUploadQueue().add({
        mutationUuid: crypto.randomUUID(),
        kind: 'photo',
        executionId,
        itemId: item.id,
        base64,
        contentType: compressed.contentType,
        width: compressed.width,
        height: compressed.height,
        bytes: compressed.bytes,
      });
      await refreshLocal();
      onCaptured(); // dispara o upload/sync na tela de execução
    } catch (err) {
      setError(err instanceof Error ? err.message : t('photoCaptureFailed'));
    } finally {
      setCapturing(false);
      if (cameraInputRef.current) cameraInputRef.current.value = '';
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const allShown: ShownPhoto[] = [
    ...serverPhotos.map((p) => ({ key: p.id, url: fileUrl(p.key), pending: false })),
    ...localPhotos,
  ];

  return (
    <div className="space-y-3">
      {!disabled && (
        <div className="flex gap-2">
          <button
            type="button"
            disabled={capturing || totalShown >= MAX_PHOTOS}
            onClick={() => cameraInputRef.current?.click()}
            className="flex-1 min-h-[48px] rounded-folha bg-tinta/10 px-3 py-2 text-sm font-semibold text-tinta transition-colors hover:bg-tinta/20 disabled:opacity-60"
          >
            {t('takePhoto')}
          </button>
          {!config.cameraOnly && (
            <button
              type="button"
              disabled={capturing || totalShown >= MAX_PHOTOS}
              onClick={() => fileInputRef.current?.click()}
              className="flex-1 min-h-[48px] rounded-folha bg-tinta/10 px-3 py-2 text-sm font-semibold text-tinta transition-colors hover:bg-tinta/20 disabled:opacity-60"
            >
              {t('uploadPhoto')}
            </button>
          )}
        </div>
      )}

      {error && <div className="rounded-folha bg-reprova/10 p-2 text-sm text-reprova">{error}</div>}

      {allShown.length > 0 && (
        <div className="space-y-1">
          <p className="text-xs text-aco">
            {allShown.length} / {MAX_PHOTOS}
          </p>
          <div className="grid grid-cols-3 gap-2">
            {allShown.map((photo) => (
              <div key={photo.key} className="relative aspect-square">
                <img
                  src={photo.url}
                  alt={t('photoAlt')}
                  className="aspect-square h-full w-full rounded-folha object-cover shadow-folha"
                />
                {photo.pending && (
                  <span className="absolute bottom-1 left-1 rounded-pill bg-janela-forte/90 px-1.5 py-0.5 text-[10px] font-semibold text-[#182830]">
                    ◷ {t('photoPending')}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {capturing && <div className="text-center text-xs text-aco">⏳ {t('compressing')}</div>}

      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(e) => e.target.files?.[0] && handleFileSelect(e.target.files[0])}
        className="hidden"
      />
      {!config.cameraOnly && (
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={(e) => e.target.files?.[0] && handleFileSelect(e.target.files[0])}
          className="hidden"
        />
      )}
    </div>
  );
}
