/**
 * Compressão de imagem no cliente (RN-E09).
 * Alvo: máx 1920px, ~200–400KB JPEG.
 */

export interface CompressedImage {
  blob: Blob;
  width: number;
  height: number;
  bytes: number;
  contentType: 'image/jpeg' | 'image/webp' | 'image/png';
}

const MAX_DIMENSION = 1920;
const TARGET_QUALITY = 0.75;

export async function compressImage(file: File): Promise<CompressedImage> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          let { width, height } = img;

          // Redimensiona mantendo aspect ratio se necessário
          if (width > MAX_DIMENSION || height > MAX_DIMENSION) {
            const ratio = Math.min(MAX_DIMENSION / width, MAX_DIMENSION / height);
            width = Math.round(width * ratio);
            height = Math.round(height * ratio);
          }

          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) throw new Error('Falha ao obter contexto 2D');

          ctx.drawImage(img, 0, 0, width, height);

          // Tenta JPEG primeiro (melhor compressão para fotos), fallback para PNG
          canvas.toBlob(
            (blob) => {
              if (!blob) throw new Error('Falha ao gerar blob');
              resolve({
                blob,
                width,
                height,
                bytes: blob.size,
                contentType: 'image/jpeg',
              });
            },
            'image/jpeg',
            TARGET_QUALITY,
          );
        } catch (err) {
          reject(err);
        }
      };
      img.onerror = () => reject(new Error('Falha ao carregar imagem'));
      img.src = e.target?.result as string;
    };
    reader.onerror = () => reject(new Error('Falha ao ler arquivo'));
    reader.readAsDataURL(file);
  });
}

/** Converte compressed image para base64 para upload via POST /v1/uploads */
export async function imageToBase64(compressed: CompressedImage): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const base64 = (reader.result as string).split(',')[1];
      if (!base64) {
        reject(new Error('Falha ao converter para base64'));
        return;
      }
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('Falha ao ler blob'));
    reader.readAsDataURL(compressed.blob);
  });
}
