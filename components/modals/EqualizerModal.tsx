'use client';

/*
 * Render the Equalizer Modal interface in the dialogs area.
 * Show this component’s content and handle its user actions.
 * Used by `app/page.tsx`; imports `components/ui/Dialog.tsx`, `components/workspace/EqualizerView.tsx`.
 */

import { Dialog } from '@/components/ui/Dialog';
import { EqualizerView } from '@/components/workspace/EqualizerView';

interface EqualizerModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function EqualizerModal({ isOpen, onClose }: EqualizerModalProps) {
  return (
    <Dialog
      isOpen={isOpen}
      onClose={onClose}
      title="Studio 10-Band Equalizer"
      ariaLabel="Studio 10-Band Equalizer"
      size="2xl"
      className="w-full max-w-4xl max-h-[min(90dvh,56rem)] rounded-3xl border border-slate-700/80 bg-slate-900/98 p-3 shadow-2xl sm:p-5"
      contentClassName="overscroll-contain"
    >
      <EqualizerView compact />
    </Dialog>
  );
}
