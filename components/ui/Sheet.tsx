'use client';

import React, { useEffect, useRef, useId, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { cn } from '@/lib/utils';
import { X } from 'lucide-react';
import { useFocusTrap } from '@/lib/hooks/useFocusTrap';
import { useReducedMotion } from '@/lib/hooks/useReducedMotion';

export interface SheetProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  description?: string;
  ariaLabel?: string;
  children: React.ReactNode;
  className?: string;
  overlayClassName?: string;
  showCloseButton?: boolean;
  showHandle?: boolean;
  initialFocusRef?: React.RefObject<HTMLElement | null>;
  restoreFocus?: boolean;
}

export function Sheet({
  isOpen,
  onClose,
  title,
  description,
  ariaLabel,
  children,
  className,
  overlayClassName,
  showCloseButton = true,
  showHandle = true,
  initialFocusRef,
  restoreFocus = true,
}: SheetProps) {
  const [mounted, setMounted] = useState(false);
  const sheetId = useId();
  const titleId = title ? `${sheetId}-title` : undefined;
  const descId = description ? `${sheetId}-desc` : undefined;
  const contentRef = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotion();

  // Drag-to-dismiss states
  const dragStartRef = useRef<{ y: number; time: number } | null>(null);
  const [dragY, setDragY] = useState(0);
  const [isDraggingHandle, setIsDraggingHandle] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const { handleKeyDown } = useFocusTrap({
    isOpen,
    onClose,
    containerRef: contentRef,
    initialFocusRef,
    restoreFocus,
  });

  const handlePointerDown = useCallback((e: React.PointerEvent) => {
    // Only drag on handle or header
    dragStartRef.current = { y: e.clientY, time: Date.now() };
    setIsDraggingHandle(true);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }, []);

  const handlePointerMove = useCallback((e: React.PointerEvent) => {
    if (!dragStartRef.current) return;
    const dy = Math.max(0, e.clientY - dragStartRef.current.y);
    setDragY(dy);
  }, []);

  const handlePointerUp = useCallback(
    (e: React.PointerEvent) => {
      if (!dragStartRef.current) return;
      const dy = Math.max(0, e.clientY - dragStartRef.current.y);
      const dt = Math.max(1, Date.now() - dragStartRef.current.time);
      const velocity = dy / dt;

      dragStartRef.current = null;
      setIsDraggingHandle(false);

      if (dy > 120 || velocity > 0.6) {
        onClose();
        setDragY(0);
      } else {
        setDragY(0);
      }
    },
    [onClose]
  );

  const sheetContent = (
    <AnimatePresence>
      {isOpen && (
        <div
          role="presentation"
          className={cn(
            'fixed inset-0 z-60 flex flex-col justify-end sm:justify-center sm:items-center p-0 sm:p-4 bg-black/80 backdrop-blur-md pointer-events-auto',
            overlayClassName
          )}
          onClick={(e) => {
            if (e.target === e.currentTarget) {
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
            initial={{ opacity: 0, y: '100%' }}
            animate={{
              opacity: 1,
              y: dragY > 0 ? `${dragY}px` : '0%',
              scale: 1,
            }}
            exit={{ opacity: 0, y: '100%' }}
            transition={
              isDraggingHandle
                ? { duration: 0 }
                : reduceMotion
                ? { duration: 0.1 }
                : { type: 'spring', damping: 28, stiffness: 320, mass: 0.8 }
            }
            style={{
              paddingBottom: 'calc(1rem + env(safe-area-inset-bottom, 0px))',
            }}
            className={cn(
              'relative w-full sm:max-w-lg max-h-[85dvh] bg-slate-900 border border-slate-800 rounded-t-3xl sm:rounded-3xl shadow-2xl p-5 sm:p-6 text-slate-100 flex flex-col overflow-hidden outline-none focus:outline-none',
              className
            )}
          >
            {/* Grab handle bar for touch drag-to-dismiss */}
            {showHandle && (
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
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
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
                    onClick={onClose}
                    aria-label="Close sheet"
                    className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 transition-colors cursor-pointer shrink-0"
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
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );

  if (!mounted) return null;
  return createPortal(sheetContent, document.body);
}
