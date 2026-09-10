'use client';

import React, { useState, useMemo, useRef } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { Track } from '@/types/audio';
import { notify } from '@/lib/toast';
import { Dialog } from '@/components/ui/Dialog';
import {
  Youtube,
  Link,
  Sparkles,
  Play,
  Plus,
  X,
  CheckCircle2,
  AlertCircle,
  Clock,
  Music,
  Loader2,
  ExternalLink,
  Edit3,
} from 'lucide-react';

interface YouTubeImportModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function YouTubeImportModal({ isOpen, onClose }: YouTubeImportModalProps) {
  const actions = usePlayerStore((s) => s)[1];

  const [inputUrl, setInputUrl] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [currentStep, setCurrentStep] = useState<number>(0);
  const [statusMessage, setStatusMessage] = useState('');
  const [extractedTrack, setExtractedTrack] = useState<Track | null>(null);
  const [editedTitle, setEditedTitle] = useState('');
  const [editedArtist, setEditedArtist] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Sample quick URLs for user convenience
  const sampleUrls = [
    { label: 'Synthwave Radio', url: 'https://www.youtube.com/watch?v=4xDzrJKXOOY' },
    { label: 'Lo-Fi Chill Beats', url: 'https://youtu.be/jfKfPfyJRdk' },
    { label: 'Cyberpunk Drive', url: 'https://music.youtube.com/watch?v=dQw4w9WgXcQ' },
  ];

  const resetForm = () => {
    setInputUrl('');
    setExtractedTrack(null);
    setIsLoading(false);
    setCurrentStep(0);
    setErrorMessage(null);
    setEditedTitle('');
    setEditedArtist('');
  };

  const prevIsOpenRef = React.useRef(isOpen);
  React.useEffect(() => {
    if (!prevIsOpenRef.current && isOpen) {
      setInputUrl('');
      setExtractedTrack(null);
      setIsLoading(false);
      setCurrentStep(0);
      setErrorMessage(null);
      setEditedTitle('');
      setEditedArtist('');
    }
    prevIsOpenRef.current = isOpen;
  }, [isOpen]);

  // Derive validation status
  const isValidUrl = useMemo<boolean | null>(() => {
    const trimmed = inputUrl.trim();
    if (!trimmed) return null;
    const ytRegex = /^(https?:\/\/)?(www\.|music\.)?(youtube\.com\/(watch\?v=|embed\/|v\/|shorts\/)|youtu\.be\/)[a-zA-Z0-9_-]{11}(.*)?$/;
    const isCleanId = /^[a-zA-Z0-9_-]{11}$/.test(trimmed);
    return ytRegex.test(trimmed) || isCleanId;
  }, [inputUrl]);

  const handleModalClose = () => {
    resetForm();
    onClose();
  };

  if (!isOpen) return null;

  const handleFetchMetadata = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!inputUrl.trim() || isValidUrl === false) return;

    setIsLoading(true);
    setErrorMessage(null);
    setExtractedTrack(null);
    setCurrentStep(1);
    setStatusMessage('Fetching video metadata & thumbnail...');

    try {
      // Step 1: Call API
      const res = await fetch('/api/youtube/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: inputUrl.trim() }),
      });

      // Step 2: Stream extraction simulation for progress UX
      setCurrentStep(2);
      setStatusMessage('Resolving audio stream & high-res artwork...');
      await new Promise((r) => setTimeout(r, 400));

      const data = await res.json();

      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to extract video information');
      }

      // Step 3: Track parsed
      setCurrentStep(3);
      setStatusMessage('Audio stream ready!');
      setExtractedTrack(data.track);
      setEditedTitle(data.track.title);
      setEditedArtist(data.track.artist);
    } catch (err: any) {
      setErrorMessage(err.message || 'Could not import YouTube video. Please verify the URL.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleConfirmImport = async (autoPlay: boolean, importAnother: boolean = false) => {
    if (!extractedTrack) return;

    const finalTrack: Track = {
      ...extractedTrack,
      title: editedTitle.trim() || extractedTrack.title,
      artist: editedArtist.trim() || extractedTrack.artist,
    };

    await actions.addImportedYouTubeTrack(finalTrack, autoPlay);
    
    if (importAnother) {
      resetForm();
    } else {
      handleModalClose();
    }
  };

  const handlePasteClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setInputUrl(text);
      }
    } catch {
      notify.info('Clipboard Access', 'Please paste the URL directly into the input field');
    }
  };

  return (
    <Dialog
      isOpen={isOpen}
      onClose={handleModalClose}
      ariaLabel="Import YouTube Songs"
      showCloseButton={false}
      initialFocusRef={inputRef}
      className="max-w-lg overflow-hidden rounded-3xl border border-slate-800/80 bg-gradient-to-b from-slate-900/95 via-slate-900/90 to-slate-950 p-5 sm:p-7 shadow-2xl shadow-rose-950/20"
    >
      <div id="youtube-import-modal" className="relative w-full">
        {/* Glowing Top Ambient Line */}
        <div className="absolute -top-5 sm:-top-7 -left-5 sm:-left-7 -right-5 sm:-right-7 h-1 bg-gradient-to-r from-red-500 via-orange-500 to-rose-500" />

        {/* Modal Header */}
        <div className="flex items-start justify-between gap-3 mb-5">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-tr from-red-600 to-rose-500 text-white shadow-lg shadow-red-500/25">
              <Youtube className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-lg font-black tracking-tight text-white flex items-center gap-2">
                Import YouTube Songs
                <span className="rounded-full bg-red-500/15 border border-red-500/30 px-2 py-0.5 text-[10px] font-bold text-red-400">
                  Lossless Stream
                </span>
              </h2>
              <p className="text-xs text-slate-400">
                Extract audio stream & high-res metadata directly into your library
              </p>
            </div>
          </div>

          <button
            type="button"
            id="btn-close-youtube-modal"
            onClick={handleModalClose}
            aria-label="Close dialog"
            className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-800 bg-slate-900/80 text-slate-400 hover:text-white hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 transition-all"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* URL Input Form */}
        <form onSubmit={handleFetchMetadata} className="space-y-4">
          <div className="space-y-2">
            <label htmlFor="youtube-url-input" className="block text-xs font-bold uppercase tracking-wider text-slate-400">
              YouTube or YouTube Music Link
            </label>
            <div className="relative">
              <Link className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" aria-hidden="true" />
              <input
                ref={inputRef}
                id="youtube-url-input"
                type="text"
                value={inputUrl}
                onChange={(e) => setInputUrl(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=... or youtu.be/..."
                disabled={isLoading}
                className={`w-full rounded-2xl bg-slate-950/80 border py-3 pl-10 pr-24 text-xs font-medium text-white placeholder-slate-500 focus:outline-none transition-all ${
                  isValidUrl === true
                    ? 'border-emerald-500/80 focus:ring-2 focus:ring-emerald-500/20'
                    : isValidUrl === false
                    ? 'border-rose-500/80 focus:ring-2 focus:ring-rose-500/20'
                    : 'border-slate-800 focus:border-red-500/80 focus:ring-2 focus:ring-red-500/20'
                }`}
              />
              <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                {inputUrl ? (
                  <button
                    type="button"
                    onClick={() => setInputUrl('')}
                    className="p-1.5 text-slate-400 hover:text-white transition-colors"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handlePasteClipboard}
                    className="px-2.5 py-1 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-[11px] font-bold text-slate-300 transition-colors"
                  >
                    Paste
                  </button>
                )}
              </div>
            </div>

            {/* Error message */}
            {errorMessage && (
              <div className="flex items-center gap-1.5 text-xs text-rose-400 mt-1">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                <span>{errorMessage}</span>
              </div>
            )}
          </div>

          {/* Quick Demo Pre-fills */}
          {!extractedTrack && !isLoading && (
            <div className="space-y-1.5">
              <span className="text-[11px] font-medium text-slate-500">Quick Test Samples:</span>
              <div className="flex flex-wrap gap-1.5">
                {sampleUrls.map((sample) => (
                  <button
                    key={sample.label}
                    type="button"
                    onClick={() => {
                      setInputUrl(sample.url);
                    }}
                    className="rounded-xl border border-slate-800/80 bg-slate-900/60 px-2.5 py-1 text-[11px] font-medium text-slate-300 hover:border-orange-500/40 hover:bg-orange-500/10 hover:text-orange-300 transition-all"
                  >
                    {sample.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Stepper Progress Indicator during extraction */}
          {isLoading && (
            <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4 space-y-3">
              <div className="flex items-center justify-between text-xs font-bold text-slate-300">
                <span className="flex items-center gap-2 text-rose-400">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {statusMessage}
                </span>
                <span className="font-mono text-slate-400">Step {currentStep} of 3</span>
              </div>

              {/* Progress bar line */}
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full bg-gradient-to-r from-red-500 via-orange-500 to-rose-500 transition-all duration-300"
                  style={{ width: `${(currentStep / 3) * 100}%` }}
                />
              </div>
            </div>
          )}

          {/* Extracted Preview Card */}
          {extractedTrack && (
            <div className="rounded-2xl border border-slate-800/80 bg-slate-950/70 p-4 space-y-3.5 animate-fade-in">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-bold text-emerald-400">
                  <CheckCircle2 className="h-4 w-4" />
                  Stream Extracted Successfully
                </span>
                <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-mono font-bold text-slate-300">
                  {extractedTrack.format.toUpperCase()} • Web Audio
                </span>
              </div>

              <div className="flex gap-3.5 items-start">
                {/* Artwork Thumbnail */}
                <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-xl border border-slate-800 shadow-md">
                  <img
                    src={extractedTrack.coverArt}
                    alt={extractedTrack.title}
                    className="h-full w-full object-cover"
                  />
                  <div className="absolute inset-0 bg-black/20 flex items-center justify-center">
                    <Music className="h-6 w-6 text-white/70" />
                  </div>
                </div>

                {/* Metadata Fields with Quick-Edit */}
                <div className="flex-1 space-y-2 min-w-0">
                  <div>
                    <label className="text-[10px] uppercase font-bold text-slate-500">Track Title</label>
                    <input
                      type="text"
                      value={editedTitle}
                      onChange={(e) => setEditedTitle(e.target.value)}
                      className="w-full rounded-lg bg-slate-900 border border-slate-800 px-2.5 py-1 text-xs font-bold text-white focus:border-orange-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="text-[10px] uppercase font-bold text-slate-500">Artist / Channel</label>
                    <input
                      type="text"
                      value={editedArtist}
                      onChange={(e) => setEditedArtist(e.target.value)}
                      className="w-full rounded-lg bg-slate-900 border border-slate-800 px-2.5 py-1 text-xs font-medium text-slate-300 focus:border-orange-500 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* YouTube Source Badge */}
              <div className="flex items-center justify-between text-[11px] text-slate-400 pt-2 border-t border-slate-800/80">
                <span className="flex items-center gap-1.5">
                  <Youtube className="h-3.5 w-3.5 text-red-500" />
                  ID: <span className="font-mono text-slate-300">{extractedTrack.youtubeId}</span>
                </span>
                <a
                  href={extractedTrack.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1 text-slate-400 hover:text-white transition-colors"
                >
                  <span>Open Video</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
            {!extractedTrack ? (
              <>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-2xl border border-slate-800 bg-slate-900/80 px-4 py-2.5 text-xs font-semibold text-slate-300 hover:bg-slate-800 hover:text-white transition-all active:scale-95"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!inputUrl.trim() || isValidUrl === false || isLoading}
                  className="flex items-center gap-2 rounded-2xl bg-gradient-to-r from-red-600 via-rose-500 to-orange-500 px-5 py-2.5 text-xs font-bold text-white shadow-lg shadow-red-500/20 hover:opacity-95 transition-all disabled:opacity-50 disabled:cursor-not-allowed active:scale-95"
                >
                  {isLoading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Extracting...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" />
                      <span>Fetch Track Info</span>
                    </>
                  )}
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={resetForm}
                  className="rounded-2xl border border-slate-800 bg-slate-900/80 px-3.5 py-2 text-xs font-medium text-slate-400 hover:bg-slate-800 hover:text-white transition-all active:scale-95"
                >
                  New Link
                </button>
                <button
                  type="button"
                  onClick={() => handleConfirmImport(false, false)}
                  className="flex items-center gap-1.5 rounded-2xl border border-slate-700 bg-slate-800/80 px-3.5 py-2 text-xs font-bold text-slate-200 hover:bg-slate-700 hover:text-white transition-all active:scale-95"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Only</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleConfirmImport(false, true)}
                  className="flex items-center gap-1.5 rounded-2xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2 text-xs font-bold text-rose-300 hover:bg-rose-500/20 hover:text-rose-200 transition-all active:scale-95"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Add & Import Another</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleConfirmImport(true, false)}
                  className="flex items-center gap-1.5 rounded-2xl bg-gradient-to-r from-red-600 via-rose-500 to-orange-500 px-4 py-2 text-xs font-extrabold text-white shadow-lg shadow-red-500/25 hover:opacity-95 transition-all active:scale-95"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  <span>Import & Play</span>
                </button>
              </>
            )}
          </div>
        </form>
      </div>
    </Dialog>
  );
}
