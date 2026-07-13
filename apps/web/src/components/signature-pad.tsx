'use client';

import { forwardRef, useImperativeHandle, useRef, type PointerEvent } from 'react';

export interface SignaturePadHandle {
  /** PNG em base64 puro (sem prefixo data:), ou null se em branco. */
  toBase64: () => string | null;
  clear: () => void;
}

/**
 * Assinatura por traço no canvas (RN-E04). Resolução fixa 600×200; exibição
 * responsiva. `touch-none` evita rolar a tela ao assinar com o dedo.
 */
export const SignaturePad = forwardRef<SignaturePadHandle, { onInk?: (has: boolean) => void }>(
  function SignaturePad({ onInk }, ref) {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const drawing = useRef(false);
    const inked = useRef(false);

    useImperativeHandle(ref, () => ({
      toBase64: () => {
        const c = canvasRef.current;
        if (!c || !inked.current) return null;
        return c.toDataURL('image/png').split(',')[1] ?? null;
      },
      clear: () => {
        const c = canvasRef.current;
        const ctx = c?.getContext('2d');
        if (c && ctx) ctx.clearRect(0, 0, c.width, c.height);
        inked.current = false;
        onInk?.(false);
      },
    }));

    function at(e: PointerEvent<HTMLCanvasElement>) {
      const c = canvasRef.current!;
      const r = c.getBoundingClientRect();
      return { x: (e.clientX - r.left) * (c.width / r.width), y: (e.clientY - r.top) * (c.height / r.height) };
    }
    function down(e: PointerEvent<HTMLCanvasElement>) {
      drawing.current = true;
      const { x, y } = at(e);
      const ctx = canvasRef.current!.getContext('2d')!;
      ctx.beginPath();
      ctx.moveTo(x, y);
      try {
        canvasRef.current!.setPointerCapture(e.pointerId);
      } catch {
        // pointer sintético/sem captura disponível — desenho segue normal.
      }
    }
    function move(e: PointerEvent<HTMLCanvasElement>) {
      if (!drawing.current) return;
      const { x, y } = at(e);
      const ctx = canvasRef.current!.getContext('2d')!;
      ctx.lineTo(x, y);
      ctx.strokeStyle = '#182830'; // = token `tinta` (grafite da caneta)
      ctx.lineWidth = 2.5;
      ctx.lineCap = 'round';
      ctx.stroke();
      if (!inked.current) {
        inked.current = true;
        onInk?.(true);
      }
    }
    function up() {
      drawing.current = false;
    }

    return (
      <canvas
        ref={canvasRef}
        width={600}
        height={200}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerLeave={up}
        className="h-40 w-full touch-none rounded-folha border border-aco/40 bg-loza"
      />
    );
  },
);
