'use client';

import { useState, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { compressImage, imageToBase64 } from '@/lib/image-compression';

export interface PhotoCaptureHandle {
  getPhotos: () => Array<{ key: string; blob: Blob; width: number; height: number }>;
  clear: () => void;
}

export interface PhotoCaptureProps {
  disabled: boolean;
  onPhotoCapture: (photo: { base64: string; contentType: string; width: number; height: number }) => Promise<void>;
  existingPhotos?: Array<{ key: string; url: string }>;
  maxPhotos?: number;
}

/**
 * Captura de foto com câmera ou galeria (RN-E09).
 * Comprime no cliente antes de enviar para upload.
 */
export function PhotoCapture({
  disabled,
  onPhotoCapture,
  existingPhotos = [],
  maxPhotos = 10,
}: PhotoCaptureProps) {
  const t = useTranslations('exec');
  const [capturing, setCapturing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  const handleFileSelect = async (file: File) => {
    if (existingPhotos.length >= maxPhotos) {
      setError(t('maxPhotosReached'));
      return;
    }

    setCapturing(true);
    setError(null);

    try {
      const compressed = await compressImage(file);
      const base64 = await imageToBase64(compressed);
      await onPhotoCapture({
        base64,
        contentType: compressed.contentType,
        width: compressed.width,
        height: compressed.height,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : t('photoCaptureFailed'));
    } finally {
      setCapturing(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <button
          type="button"
          disabled={disabled || capturing || existingPhotos.length >= maxPhotos}
          onClick={() => cameraInputRef.current?.click()}
          className="flex-1 min-h-[48px] rounded-folha bg-tinta/10 px-3 py-2 text-sm font-semibold text-tinta transition-colors hover:bg-tinta/20 disabled:opacity-60"
        >
          📷 {t('takePhoto')}
        </button>
        <button
          type="button"
          disabled={disabled || capturing || existingPhotos.length >= maxPhotos}
          onClick={() => fileInputRef.current?.click()}
          className="flex-1 min-h-[48px] rounded-folha bg-tinta/10 px-3 py-2 text-sm font-semibold text-tinta transition-colors hover:bg-tinta/20 disabled:opacity-60"
        >
          🖼️ {t('uploadPhoto')}
        </button>
      </div>

      {error && <div className="rounded-folha bg-reprova/10 p-2 text-sm text-reprova">{error}</div>}

      {existingPhotos.length > 0 && (
        <div className="space-y-1">
          <p className="text-xs text-aco">
            {existingPhotos.length} / {maxPhotos}
          </p>
          <div className="grid grid-cols-3 gap-2">
            {existingPhotos.map((photo) => (
              <img
                key={photo.key}
                src={photo.url}
                alt={t('photoCaptureAlt')}
                className="aspect-square rounded-folha object-cover shadow-folha"
              />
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
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={(e) => e.target.files?.[0] && handleFileSelect(e.target.files[0])}
        className="hidden"
      />
    </div>
  );
}
