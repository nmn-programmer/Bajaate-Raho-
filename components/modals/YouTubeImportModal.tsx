'use client';

/*
 * Render the You Tube Import Modal interface in the dialogs area.
 * Show this component’s content and handle its user actions.
 * Used by its parent screen; imports `lib/store/playerStore.ts`, `types/audio.ts`.
 */

import React, { useState, useMemo, useRef } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { Track } from '@/types/audio';
import { importYouTubeTrackClient } from '@/lib/remote/youtubeClient';
import { notify } from '@/lib/toast';
import { Dialog, Button, IconButton, Spinner, Input, Field } from '@/components/ui';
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
      // Route through the shared client so static Tauri exports use native HTTP.
      const data = await importYouTubeTrackClient(inputUrl.trim());

      // Step 2: Stream extraction simulation for progress UX
      setCurrentStep(2);
      setStatusMessage('Resolving audio stream & high-res artwork...');
      await new Promise((r) => setTimeout(r, 400));

      if (!data.success || !data.track) {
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
                <span className="rounded-full bg-red-500/15 border border-red-500/30 px-2 py-0.5 text-2xs font-bold text-red-400">
                  Lossless Stream
                </span>
              </h2>
              <p className="text-xs text-slate-400">
                Extract audio stream & high-res metadata directly into your library
              </p>
            </div>
          </div>

          <IconButton
            type="button"
            id="btn-close-youtube-modal"
            size="sm"
            variant="secondary"
            onClick={handleModalClose}
            aria-label="Close dialog"
            tooltip="Close dialog"
            icon={<X className="h-4 w-4" aria-hidden="true" />}
          />
        </div>

        {/* URL Input Form */}
        <form onSubmit={handleFetchMetadata} className="space-y-4">
          <Field
            label="YouTube or YouTube Music Link"
            htmlFor="youtube-url-input"
            error={errorMessage || undefined}
          >
            <Input
              ref={inputRef}
              id="youtube-url-input"
              type="text"
              value={inputUrl}
              onChange={(e) => setInputUrl(e.target.value)}
              placeholder="https://www.youtube.com/watch?v=... or youtu.be/..."
              disabled={isLoading}
              leftAddon={<Link className="h-4 w-4" aria-hidden="true" />}
              rightAddon={
                inputUrl ? (
                  <button
                    type="button"
                    onClick={() => setInputUrl('')}
                    aria-label="Clear YouTube URL"
                    className="focus-ring hit-44 p-1.5 text-slate-400 hover:text-white transition-colors pointer-events-auto cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handlePasteClipboard}
                    className="focus-ring hit-44 px-2.5 py-1 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-[11px] font-bold text-slate-300 transition-colors pointer-events-auto cursor-pointer"
                  >
                    Paste
                  </button>
                )
              }
              className={
                isValidUrl === true
                  ? 'border-emerald-500/80'
                  : isValidUrl === false
                  ? 'border-rose-500/80'
                  : undefined
              }
            />
          </Field>

          {/* Quick Demo Pre-fills */}
          {!extractedTrack && !isLoading && (
            <div className="space-y-1.5">
              <span className="text-[11px] font-medium text-slate-500">Quick Test Samples:</span>
              <div className="flex flex-wrap gap-1.5">
                {sampleUrls.map((sample) => (
                  <Button
                    key={sample.label}
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={() => {
                      setInputUrl(sample.url);
                    }}
                  >
                    {sample.label}
                  </Button>
                ))}
              </div>
            </div>
          )}

          {/* Stepper Progress Indicator during extraction */}
          {isLoading && (
            <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4 space-y-3">
              <div className="flex items-center justify-between text-xs font-bold text-slate-300">
                <span className="flex items-center gap-2 text-rose-400">
                  <Spinner size="md" />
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
                <span className="rounded-full bg-slate-800 px-2 py-0.5 text-2xs font-mono font-bold text-slate-300">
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
                  <Field label="Track Title" htmlFor="yt-edit-title">
                    <Input
                      id="yt-edit-title"
                      type="text"
                      value={editedTitle}
                      onChange={(e) => setEditedTitle(e.target.value)}
                    />
                  </Field>

                  <Field label="Artist / Channel" htmlFor="yt-edit-artist">
                    <Input
                      id="yt-edit-artist"
                      type="text"
                      value={editedArtist}
                      onChange={(e) => setEditedArtist(e.target.value)}
                    />
                  </Field>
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
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  onClick={onClose}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="accent"
                  size="md"
                  isLoading={isLoading}
                  disabled={!inputUrl.trim() || isValidUrl === false || isLoading}
                  leftIcon={<Sparkles className="h-4 w-4" />}
                >
                  {isLoading ? 'Extracting...' : 'Fetch Track Info'}
                </Button>
              </>
            ) : (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={resetForm}
                >
                  New Link
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => handleConfirmImport(false, false)}
                  leftIcon={<Plus className="h-3.5 w-3.5" />}
                >
                  Add Only
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="soft"
                  onClick={() => handleConfirmImport(false, true)}
                  leftIcon={<Sparkles className="h-3.5 w-3.5" />}
                >
                  Add & Import Another
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  onClick={() => handleConfirmImport(true, false)}
                  leftIcon={<Play className="h-3.5 w-3.5 fill-current" />}
                >
                  Import & Play
                </Button>
              </>
            )}
          </div>
        </form>
      </div>
    </Dialog>
  );
}
