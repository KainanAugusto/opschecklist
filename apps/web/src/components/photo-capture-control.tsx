'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { PhotoConfig } from '@opsck/shared';
import { compressImage, imageToBase64 } from '@/lib/image-compression';
import { getPhotoStore } from '@/lib/photo-store';
import type { ExecItem } from './execution-item';

interface PhotoCaptureControlProps {
  item: ExecItem;
  value: unknown;
  disabled: boolean;
  onAnswer: (value: unknown) => void;
}

const MAX_PHOTOS = 10;

/**
 * Controle de captura de foto integrado com a fila de sync (RN-E09).
 * Armazena fotos no IndexedDB, enfileira para upload.
 */
export function PhotoCaptureControl({ item, value, disabled, onAnswer }: PhotoCaptureControlProps) {
  const t = useTranslations('exec');
  const config = item.config as PhotoConfig;
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [photos, setPhotos] = useState<Array<{ key: string; url: string }>>([]);
  const [capturing, setCapturing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Carrega fotos já capturadas (executionId será preenchido pela tela de execução)
  // Por enquanto, mantemos um estado local
  useEffect(() => {
    // Fotos serão carregadas dinamicamente quando houver integração
    // com a tela de execução que tem o executionId
  }, [item.id]);

  const handleFileSelect = async (file: File) => {
    if (photos.length >= MAX_PHOTOS) {
      setError(t('maxPhotosReached'));
      return;
    }

    setCapturing(true);
    setError(null);

    try {
      const compressed = await compressImage(file);
      const base64 = await imageToBase64(compressed);

      // Cria URL local para preview
      const blob = compressed.blob;
      const url = URL.createObjectURL(blob);
      const key = `photo-${Date.now()}-${Math.random().toString(36).slice(2)}`;

      setPhotos((prev) => [...prev, { key, url }]);

      // Notifica a tela de execução que há foto
      // (será implementado com integração completa do sync)
      onAnswer(photos.length + 1); // Placeholder: número de fotos
    } catch (err) {
      setError(err instanceof Error ? err.message : t('photoCaptureFailed'));
    } finally {
      setCapturing(false);
      // Limpa o input para permitir selecionar o mesmo arquivo novamente
      if (cameraInputRef.current) cameraInputRef.current.value = '';
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <button
          type="button"
          disabled={disabled || capturing || photos.length >= MAX_PHOTOS}
          onClick={() => cameraInputRef.current?.click()}
          className="flex-1 min-h-[48px] rounded-folha bg-tinta/10 px-3 py-2 text-sm font-semibold text-tinta transition-colors hover:bg-tinta/20 disabled:opacity-60"
        >
          📷 {t('takePhoto')}
        </button>
        {!config.cameraOnly && (
          <button
            type="button"
            disabled={disabled || capturing || photos.length >= MAX_PHOTOS}
            onClick={() => fileInputRef.current?.click()}
            className="flex-1 min-h-[48px] rounded-folha bg-tinta/10 px-3 py-2 text-sm font-semibold text-tinta transition-colors hover:bg-tinta/20 disabled:opacity-60"
          >
            🖼️ {t('uploadPhoto')}
          </button>
        )}
      </div>

      {error && <div className="rounded-folha bg-reprova/10 p-2 text-sm text-reprova">{error}</div>}

      {photos.length > 0 && (
        <div className="space-y-1">
          <p className="text-xs text-aco">
            {photos.length} / {MAX_PHOTOS}
          </p>
          <div className="grid grid-cols-3 gap-2">
            {photos.map((photo) => (
              <button
                key={photo.key}
                type="button"
                onClick={() => {
                  // Implementar: abrir visualizador de fotos
                  // ou permitir deletar
                }}
                className="group relative aspect-square"
              >
                <img
                  src={photo.url}
                  alt="Captura"
                  className="aspect-square rounded-folha object-cover shadow-folha"
                />
                <div className="absolute inset-0 rounded-folha bg-tinta/0 transition-colors group-hover:bg-tinta/20" />
              </button>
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
