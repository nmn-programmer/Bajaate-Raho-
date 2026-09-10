'use client';

import React, { useState, useEffect, useRef } from 'react';
import { AlertTriangle, Trash2 } from 'lucide-react';
import { Dialog } from '@/components/ui/Dialog';
import { Button } from '@/components/ui/Button';

interface DeletePlaylistModalProps {
  isOpen: boolean;
  playlistName: string;
  onClose: () => void;
  onConfirm: () => void;
}

export function DeletePlaylistModal({
  isOpen,
  playlistName,
  onClose,
  onConfirm,
}: DeletePlaylistModalProps) {
  const [confirmText, setConfirmText] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const isConfirmed = confirmText === 'DELETE';

  const handleClose = () => {
    setConfirmText('');
    onClose();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isConfirmed) {
      onConfirm();
      handleClose();
    }
  };

  return (
    <Dialog
      isOpen={isOpen}
      onClose={handleClose}
      ariaLabel="Delete Playlist"
      showCloseButton={true}
      initialFocusRef={inputRef}
      className="max-w-md bg-slate-900 border-slate-800 rounded-3xl p-6 space-y-5 overflow-hidden"
    >
      {/* Top Warning Accent */}
      <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-rose-500 via-red-500 to-amber-500" />

      <div className="flex items-start justify-between pt-2">
        <div className="flex items-center gap-3">
          <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-400 shrink-0">
            <AlertTriangle className="h-6 w-6" aria-hidden="true" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-white">Delete Playlist</h3>
            <p className="text-xs text-rose-400 font-semibold truncate max-w-[220px]">
              &ldquo;{playlistName}&rdquo;
            </p>
          </div>
        </div>
      </div>

      <div className="rounded-2xl bg-rose-950/30 border border-rose-900/50 p-4 space-y-2 text-xs">
        <p className="text-rose-200 font-medium">
          This action cannot be undone. Please type <span className="font-mono font-bold text-rose-400 select-all">&apos;DELETE&apos;</span> to confirm playlist deletion.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="delete-confirm-input" className="block text-xs font-semibold text-slate-300">
            Confirmation Input
          </label>
          <input
            id="delete-confirm-input"
            ref={inputRef}
            type="text"
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            placeholder="Type DELETE to confirm"
            className="w-full rounded-2xl bg-slate-950 border border-slate-800 px-4 py-3 text-sm font-mono text-white placeholder:text-slate-600 focus:outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-500 transition-colors"
          />
        </div>

        <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-800/80">
          <Button
            type="button"
            variant="outline"
            onClick={handleClose}
            className="rounded-2xl text-xs font-bold"
          >
            Cancel
          </Button>

          <Button
            type="submit"
            variant="danger"
            disabled={!isConfirmed}
            className="rounded-2xl px-5 text-xs font-bold"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            <span>Confirm Delete</span>
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
