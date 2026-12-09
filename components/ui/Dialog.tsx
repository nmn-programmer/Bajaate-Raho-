'use client';

/*
 * Render the Dialog interface in the shared interface elements area.
 * Show this component’s content and handle its user actions.
 * Used by `components/modals/EqualizerModal.tsx`, `components/modals/KeyboardShortcutsModal.tsx`; imports `lib/utils.ts`, `lib/hooks/useFocusTrap.ts`.
 */

import React, { useEffect, useRef, useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { cn } from '@/lib/utils';
import { X } from 'lucide-react';
import { useFocusTrap } from '@/lib/hooks/useFocusTrap';
import { useReducedMotion } from '@/lib/hooks/useReducedMotion';

export interface DialogProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  description?: string;
  ariaLabel?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl' | '2xl';
  footer?: React.ReactNode;
  closeOnOverlayClick?: boolean;
  children: React.ReactNode;
  className?: string;
  contentClassName?: string;
  overlayClassName?: string;
  showCloseButton?: boolean;
  closeButtonAriaLabel?: string;
  initialFocusRef?: React.RefObject<HTMLElement | null>;
  restoreFocus?: boolean;
}

const dialogSizeClasses: Record<NonNullable<DialogProps['size']>, string> = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-lg',
  xl: 'max-w-xl',
  '2xl': 'max-w-2xl',
};

export function Dialog({
  isOpen,
  onClose,
  title,
  description,
  ariaLabel,
  size = 'lg',
  footer,
  closeOnOverlayClick = true,
  children,
  className,
  overlayClassName,
  contentClassName,
  showCloseButton = true,
  closeButtonAriaLabel = 'Close dialog',
  initialFocusRef,
  restoreFocus = true,
}: DialogProps) {
  const [mounted, setMounted] = useState(false);
  const dialogId = useId();
  const titleId = title ? `${dialogId}-title` : undefined;
  const descId = description ? `${dialogId}-desc` : undefined;
  const contentRef = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotion();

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

  const dialogContent = (
    <AnimatePresence>
      {isOpen && (
        <div
          role="presentation"
          className={cn(
            'fixed inset-0 z-60 flex items-center justify-center p-3 sm:p-4 bg-black/85 pointer-events-auto',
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
            aria-label={!titleId ? (ariaLabel || 'Dialog') : undefined}
            tabIndex={-1}
            onKeyDown={handleKeyDown}
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.95, y: 10 }}
            animate={reduceMotion ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.95, y: 10 }}
            transition={reduceMotion ? { duration: 0.1 } : { duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className={cn(
              'relative w-full bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl p-5 sm:p-6 text-slate-100 outline-none focus:outline-none max-h-[90dvh] flex flex-col',
              dialogSizeClasses[size],
              className
            )}
          >
            {showCloseButton && (
              <button
                type="button"
                onClick={onClose}
                aria-label={closeButtonAriaLabel}
                className="absolute top-4 right-4 p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-900 transition-colors cursor-pointer z-10"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            )}

            {title && (
              <div className="mb-4 pr-8 shrink-0">
                <h2 id={titleId} className="text-base sm:text-lg font-bold text-white tracking-tight flex items-center gap-2">
                  {title}
                </h2>
                {description && (
                  <p id={descId} className="text-xs text-slate-400 mt-1 leading-relaxed">
                    {description}
                  </p>
                )}
              </div>
            )}

            <div className={cn("flex-1 min-h-0 overflow-y-auto scrollbar-spotify", contentClassName)}>
              {children}
            </div>

            {footer && (
              <div className="mt-5 pt-4 border-t border-slate-800/80 flex items-center justify-end gap-2 shrink-0">
                {footer}
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );

  if (!mounted) return null;
  return createPortal(dialogContent, document.body);
}
