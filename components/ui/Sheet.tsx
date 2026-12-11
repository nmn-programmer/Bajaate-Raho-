'use client';

/*
 * Render the Sheet interface in the shared interface elements area.
 * Show this component’s content and handle its user actions.
 * Used by `components/RightContextPanel.tsx`, `components/ui/BatchSelectionDock.tsx`; imports `lib/utils.ts`, `lib/hooks/useFocusTrap.ts`.
 */

import React, { useEffect, useRef, useId, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { cn } from '@/lib/utils';
import { X } from 'lucide-react';
import { useFocusTrap } from '@/lib/hooks/useFocusTrap';
import { useReducedMotion } from '@/lib/hooks/useReducedMotion';
import { useIsClient } from '@/lib/hooks/useIsClient';

export interface SheetProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  description?: string;
  ariaLabel?: string;
  side?: 'bottom' | 'right' | 'left';
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'full';
  footer?: React.ReactNode;
  closeOnOverlayClick?: boolean;
  children: React.ReactNode;
  className?: string;
  overlayClassName?: string;
  showCloseButton?: boolean;
  showHandle?: boolean;
  initialFocusRef?: React.RefObject<HTMLElement | null>;
  restoreFocus?: boolean;
}

const sheetSizeClasses: Record<NonNullable<SheetProps['size']>, string> = {
  sm: 'sm:max-w-sm',
  md: 'sm:max-w-md',
  lg: 'sm:max-w-lg',
  xl: 'sm:max-w-xl',
  full: 'w-full max-w-full',
};

export function Sheet({
  isOpen,
  onClose,
  title,
  description,
  ariaLabel,
  side = 'bottom',
  size = 'lg',
  footer,
  closeOnOverlayClick = true,
  children,
  className,
  overlayClassName,
  showCloseButton = true,
  showHandle = true,
  initialFocusRef,
  restoreFocus = true,
}: SheetProps) {
  const mounted = useIsClient();
  const sheetId = useId();
  const titleId = title ? `${sheetId}-title` : undefined;
  const descId = description ? `${sheetId}-desc` : undefined;
  const contentRef = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotion();

  // Drag-to-dismiss states for bottom sheets
  const dragStartRef = useRef<{ y: number; time: number; pointerId: number } | null>(null);
  const pointerCapturedRef = useRef(false);
  const [dragY, setDragY] = useState(0);
  const [isDraggingHandle, setIsDraggingHandle] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      dragStartRef.current = null;
      pointerCapturedRef.current = false;
      const rafId = requestAnimationFrame(() => {
        setIsDraggingHandle(false);
        setDragY(0);
      });
      return () => cancelAnimationFrame(rafId);
    }
  }, [isOpen]);

  const { handleKeyDown } = useFocusTrap({
    isOpen,
    onClose,
    containerRef: contentRef,
    initialFocusRef,
    restoreFocus,
  });

  const handlePointerDown = useCallback((e: React.PointerEvent) => {
    if (side !== 'bottom') return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a, input, select, textarea, [role="button"], [data-no-sheet-drag]')) {
      return;
    }
    dragStartRef.current = { y: e.clientY, time: Date.now(), pointerId: e.pointerId };
    pointerCapturedRef.current = false;
  }, [side]);

  const handlePointerMove = useCallback((e: React.PointerEvent) => {
    if (side !== 'bottom' || !dragStartRef.current) return;
    const dy = Math.max(0, e.clientY - dragStartRef.current.y);
    if (dy > 6) {
      if (!pointerCapturedRef.current) {
        try {
          (e.currentTarget as HTMLElement).setPointerCapture(dragStartRef.current.pointerId);
        } catch {}
        pointerCapturedRef.current = true;
        setIsDraggingHandle(true);
      }
      setDragY(dy);
    }
  }, [side]);

  const handlePointerUp = useCallback(
    (e: React.PointerEvent) => {
      if (side !== 'bottom' || !dragStartRef.current) return;
      const dy = Math.max(0, e.clientY - dragStartRef.current.y);
      const dt = Math.max(1, Date.now() - dragStartRef.current.time);
      const velocity = dy / dt;

      if (pointerCapturedRef.current) {
        try {
          (e.currentTarget as HTMLElement).releasePointerCapture(dragStartRef.current.pointerId);
        } catch {}
      }
      dragStartRef.current = null;
      pointerCapturedRef.current = false;
      setIsDraggingHandle(false);

      if (dy > 120 || velocity > 0.6) {
        onClose();
        setDragY(0);
      } else {
        setDragY(0);
      }
    },
    [onClose, side]
  );

  const isSideRight = side === 'right';
  const isSideLeft = side === 'left';

  const motionInitial = isSideRight
    ? { opacity: 0, x: '100%' }
    : isSideLeft
    ? { opacity: 0, x: '-100%' }
    : { opacity: 0, y: '100%' };

  const motionAnimate = isSideRight
    ? { opacity: 1, x: 0 }
    : isSideLeft
    ? { opacity: 1, x: 0 }
    : {
        opacity: 1,
        y: dragY > 0 ? `${dragY}px` : '0%',
      };

  const motionExit = isSideRight
    ? { opacity: 0, x: '100%' }
    : isSideLeft
    ? { opacity: 0, x: '-100%' }
    : { opacity: 0, y: '100%' };

  const sheetContent = (
    <AnimatePresence>
      {isOpen && (
        <div
          role="presentation"
          className={cn(
            'fixed inset-0 z-60 bg-black/85 pointer-events-auto flex',
            isSideRight
              ? 'justify-end items-stretch p-0'
              : isSideLeft
              ? 'justify-start items-stretch p-0'
              : 'flex-col justify-end sm:justify-center sm:items-center p-0 sm:p-4',
            overlayClassName
          )}
          onClick={(e) => {
            if (closeOnOverlayClick && e.target === e.currentTarget) {
              onClose();
            }
          }}
        >
          <motion.div
            ref={contentRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={descId}
            aria-label={!titleId ? (ariaLabel || 'Sheet') : undefined}
            tabIndex={-1}
            onKeyDown={handleKeyDown}
            initial={motionInitial}
            animate={motionAnimate}
            exit={motionExit}
            transition={
              isDraggingHandle
                ? { duration: 0 }
                : reduceMotion
                ? { duration: 0.1 }
                : { type: 'spring', damping: 28, stiffness: 320, mass: 0.8 }
            }
            style={{
              paddingBottom: isSideRight || isSideLeft ? undefined : 'calc(1rem + env(safe-area-inset-bottom, 0px))',
            }}
            className={cn(
              'relative bg-slate-900 border-slate-800 shadow-2xl text-slate-100 flex flex-col overflow-hidden outline-none focus:outline-none',
              isSideRight
                ? 'w-full max-w-md h-full max-h-full rounded-l-3xl rounded-r-none border-l p-5 sm:p-6'
                : isSideLeft
                ? 'w-full max-w-md h-full max-h-full rounded-r-3xl rounded-l-none border-r p-5 sm:p-6'
                : cn('w-full max-h-[85dvh] border rounded-t-3xl sm:rounded-3xl p-5 sm:p-6', sheetSizeClasses[size]),
              className
            )}
          >
            {/* Grab handle bar for touch drag-to-dismiss on bottom sheets */}
            {side === 'bottom' && showHandle && (
              <div
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className="w-full flex items-center justify-center pb-3 pt-1 touch-none cursor-grab active:cursor-grabbing sm:hidden"
                aria-label="Swipe down to dismiss"
              >
                <div className="h-1.5 w-12 rounded-full bg-slate-700 hover:bg-slate-500 transition-colors" />
              </div>
            )}

            {/* Header */}
            {(title || showCloseButton) && (
              <div
                onPointerDown={side === 'bottom' ? handlePointerDown : undefined}
                onPointerMove={side === 'bottom' ? handlePointerMove : undefined}
                onPointerUp={side === 'bottom' ? handlePointerUp : undefined}
                onPointerCancel={side === 'bottom' ? handlePointerUp : undefined}
                className="flex items-center justify-between pb-3 border-b border-slate-800/80 shrink-0 touch-none select-none"
              >
                {title ? (
                  <div className="min-w-0 pr-4">
                    <h2 id={titleId} className="text-base sm:text-lg font-bold text-white tracking-tight truncate">
                      {title}
                    </h2>
                    {description && (
                      <p id={descId} className="text-2xs sm:text-xs text-slate-400 mt-0.5 truncate">
                        {description}
                      </p>
                    )}
                  </div>
                ) : <div />}

                {showCloseButton && (
                  <button
                    type="button"
                    data-no-sheet-drag="true"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={onClose}
                    aria-label="Close sheet"
                    className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 focus-ring hit-44 transition-colors cursor-pointer shrink-0"
                  >
                    <X className="w-5 h-5" aria-hidden="true" />
                  </button>
                )}
              </div>
            )}

            {/* Scrollable content container */}
            <div className="flex-1 overflow-y-auto min-h-0 pt-2 scrollbar-spotify">
              {children}
            </div>

            {footer && (
              <div className="mt-4 pt-3 border-t border-slate-800/80 flex items-center justify-end gap-2 shrink-0">
                {footer}
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );

  if (!mounted) return null;
  return createPortal(sheetContent, document.body);
}
