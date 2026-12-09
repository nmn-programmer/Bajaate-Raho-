'use client';

/*
 * Render the Duplicate Manager Modal interface in the dialogs area.
 * Show this component’s content and handle its user actions.
 * Used by `app/page.tsx`; imports `components/ui/index.ts`, `components/settings/DuplicateManagerSection.tsx`.
 */

import { Dialog } from '@/components/ui';
import { DuplicateManagerSection } from '@/components/settings/DuplicateManagerSection';

interface DuplicateManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function DuplicateManagerModal({ isOpen, onClose }: DuplicateManagerModalProps) {
  return (
    <Dialog
      isOpen={isOpen}
      onClose={onClose}
      title="Duplicate Manager"
      description="Review possible matches, protect the copy you want to keep, and safely clean up extras."
      size="2xl"
      overlayClassName="items-stretch p-0 sm:items-center sm:p-4"
      className="!h-[100dvh] !max-h-[100dvh] !w-full !max-w-none !rounded-none !border-0 !p-3 sm:!h-[min(90dvh,900px)] sm:!max-h-[90dvh] sm:!max-w-6xl sm:!rounded-3xl sm:!border sm:!p-5"
      contentClassName="overflow-x-hidden overscroll-contain"
    >
      <DuplicateManagerSection />
    </Dialog>
  );
}

