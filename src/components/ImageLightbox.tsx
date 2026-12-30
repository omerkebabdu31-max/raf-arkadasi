import { useEffect, useRef, useState, type PointerEvent, type WheelEvent } from 'react';
import { createPortal } from 'react-dom';
import { X, ZoomIn, ZoomOut, RotateCcw } from 'lucide-react';

interface ImageLightboxProps {
  src: string;
  alt: string;
  title?: string;
  badge?: string;
  onClose: () => void;
}

const MIN_SCALE = 1;
const MAX_SCALE = 4;
const STEP = 0.5;

export function ImageLightbox({ src, alt, title, badge, onClose }: ImageLightboxProps) {
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const movedRef = useRef(false);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === '+' || e.key === '=') {
        setScale((s) => Math.min(MAX_SCALE, Number((s + STEP).toFixed(2))));
      } else if (e.key === '-') {
        setScale((s) => {
          const next = Math.max(MIN_SCALE, Number((s - STEP).toFixed(2)));
          if (next === 1) setOffset({ x: 0, y: 0 });
          return next;
        });
      } else if (e.key === '0') {
        setScale(1);
        setOffset({ x: 0, y: 0 });
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  function zoomIn() {
    setScale((s) => Math.min(MAX_SCALE, Number((s + STEP).toFixed(2))));
  }

  function zoomOut() {
    setScale((s) => {
      const next = Math.max(MIN_SCALE, Number((s - STEP).toFixed(2)));
      if (next === 1) setOffset({ x: 0, y: 0 });
      return next;
    });
  }

  function resetZoom() {
    setScale(1);
    setOffset({ x: 0, y: 0 });
  }

  function toggleZoom() {
    if (scale > 1) {
      resetZoom();
    } else {
      setScale(2);
    }
  }

  function handleWheel(e: WheelEvent<HTMLDivElement>) {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.35 : -0.35;
    setScale((prev) => {
      const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, Number((prev + delta).toFixed(2))));
      if (next === 1) setOffset({ x: 0, y: 0 });
      return next;
    });
  }

  function handlePointerDown(e: PointerEvent<HTMLImageElement>) {
    if (scale <= 1) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    movedRef.current = false;
    setDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      ox: offset.x,
      oy: offset.y,
    };
  }

  function handlePointerMove(e: PointerEvent<HTMLImageElement>) {
    if (!dragging || !dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
      movedRef.current = true;
    }
    setOffset({
      x: dragStartRef.current.ox + dx,
      y: dragStartRef.current.oy + dy,
    });
  }

  function handlePointerUp(e: PointerEvent<HTMLImageElement>) {
    if (dragging) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      setDragging(false);
      dragStartRef.current = null;
    }
  }

  function handleImageClick() {
    if (movedRef.current) {
      movedRef.current = false;
      return;
    }
    toggleZoom();
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title ? `${title} fotoğrafı` : alt}
      onWheel={handleWheel}
      className="fixed inset-0 z-[100] bg-[#1f1813]/88 backdrop-blur-xs flex flex-col select-none"
    >
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-3 px-4 py-3 bg-[#1f1813]/70 border-b border-[#fffdf7]/10 text-[#fffdf7] shrink-0">
        <div className="min-w-0 flex items-center gap-2.5">
          {title && (
            <h2 className="text-sm sm:text-base font-semibold truncate">{title}</h2>
          )}
          {badge && (
            <span className="shrink-0 bg-[#a9503a] text-[#fffdf7] text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded">
              {badge}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={zoomOut}
            disabled={scale <= MIN_SCALE}
            aria-label="Uzaklaştır"
            title="Uzaklaştır (-)"
            className="p-2 rounded-lg bg-[#fffdf7]/10 hover:bg-[#fffdf7]/20 disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
          >
            <ZoomOut className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={resetZoom}
            aria-label="Yakınlaştırmayı sıfırla"
            title="Sıfırla (0)"
            className="min-w-[52px] px-2 py-1.5 rounded-lg bg-[#fffdf7]/10 hover:bg-[#fffdf7]/20 text-xs font-semibold tabular-nums transition-colors"
          >
            %{Math.round(scale * 100)}
          </button>

          <button
            type="button"
            onClick={zoomIn}
            disabled={scale >= MAX_SCALE}
            aria-label="Yakınlaştır"
            title="Yakınlaştır (+)"
            className="p-2 rounded-lg bg-[#fffdf7]/10 hover:bg-[#fffdf7]/20 disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
          >
            <ZoomIn className="w-4 h-4" />
          </button>

          {scale > 1 && (
            <button
              type="button"
              onClick={resetZoom}
              aria-label="Sığdır"
              title="Ekrana sığdır"
              className="p-2 rounded-lg bg-[#fffdf7]/10 hover:bg-[#fffdf7]/20 transition-colors hidden sm:inline-flex"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            title="Kapat (Esc)"
            className="ml-1 p-2 rounded-lg bg-[#fffdf7]/15 hover:bg-[#a9503a] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Image Canvas */}
      <div
        onClick={onClose}
        className="flex-1 min-h-0 flex items-center justify-center overflow-hidden p-4 sm:p-8"
      >
        <img
          src={src}
          alt={alt}
          referrerPolicy="no-referrer"
          draggable={false}
          onClick={(e) => {
            e.stopPropagation();
            handleImageClick();
          }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          style={{
            transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})`,
            touchAction: scale > 1 ? 'none' : 'auto',
          }}
          className={`max-w-full max-h-full object-contain rounded-lg shadow-2xl ${
            dragging ? 'transition-none cursor-grabbing' : 'transition-transform duration-200 ease-out'
          } ${scale > 1 ? (dragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-zoom-in'}`}
        />
      </div>

      {/* Subtle Hint */}
      <div className="px-4 py-2 text-center text-[11px] text-[#fffdf7]/70 pointer-events-none shrink-0">
        {scale > 1
          ? 'Sürükleyerek gezinebilir, tıklayarak sıfırlayabilirsiniz.'
          : 'Yakınlaştırmak için fotoğrafa tıklayın veya tekerleği kullanın.'}
      </div>
    </div>,
    document.body
  );
}
