'use client';

/*
 * Render the Manual Metadata Modal interface in the dialogs area.
 * Show this component’s content and handle its user actions.
 * Used by `app/page.tsx`; imports `lib/store/playerStore.ts`, `components/ui/index.ts`.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Disc3,
  FileText,
  Image as ImageIcon,
  Pencil,
  RotateCcw,
  Save,
  Sparkles,
  Tag,
  Upload,
} from 'lucide-react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { Dialog, Button, Input, ArtworkImage } from '@/components/ui';
import { parseLrcLyrics } from '@/lib/audio/tagParser';
import { isTauri } from '@/lib/native/desktopBridge';
import { getResolvedKeymap, KEYMAP_UPDATED_EVENT, matchesShortcut } from '@/lib/shortcuts/keymap';
import { notify } from '@/lib/toast';
import { TrackMetadata } from '@/types/audio';

function resizeImageFileToDataUrl(file: File, maxDimension = 800): Promise<string> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const scale = Math.min(1, maxDimension / Math.max(img.width || 1, img.height || 1));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          throw new Error('Could not initialize image canvas.');
        }
        ctx.drawImage(img, 0, 0, width, height);
        const outputMime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        const dataUrl = canvas.toDataURL(outputMime, 0.9);
        URL.revokeObjectURL(objectUrl);
        resolve(dataUrl);
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Selected file could not be decoded as an image.'));
    };
    img.src = objectUrl;
  });
}

export function ManualMetadataModal() {
  const [isOpen, actions] = usePlayerStore((s) => s.isMetadataEditorModalOpen);
  const [track] = usePlayerStore((s) => s.metadataEditorTargetTrack);

  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [album, setAlbum] = useState('');
  const [albumArtist, setAlbumArtist] = useState('');
  const [year, setYear] = useState('');
  const [genre, setGenre] = useState('');
  const [trackNumber, setTrackNumber] = useState('');
  const [bpm, setBpm] = useState('');
  const [musicalKey, setMusicalKey] = useState('');
  const [comment, setComment] = useState('');
  const [coverArt, setCoverArt] = useState('');
  const [lrcLyrics, setLrcLyrics] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isProcessingCover, setIsProcessingCover] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (!isOpen || !track) return;
    const rafId = requestAnimationFrame(() => {
      setTitle(track.title || '');
      setArtist(track.artist || '');
      setAlbum(track.album || '');
      setAlbumArtist(track.albumArtist || '');
      setYear(track.year ? String(track.year) : '');
      setGenre(track.genre || '');
      setTrackNumber(track.trackNumber ? String(track.trackNumber) : '');
      setBpm(track.bpm ? String(track.bpm) : '');
      setMusicalKey(track.musicalKey || '');
      setComment(track.comment || '');
      setCoverArt(track.coverArt || '');
      setLrcLyrics(track.lrcLyrics || track.lyrics || '');
    });
    return () => cancelAnimationFrame(rafId);
  }, [isOpen, track]);

  useEffect(() => {
    if (!isOpen || !track || !isTauri()) return;

    let resolvedMap = getResolvedKeymap();
    const syncKeymap = () => {
      resolvedMap = getResolvedKeymap();
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || !matchesShortcut(e, resolvedMap.save_metadata)) return;
      e.preventDefault();
      e.stopPropagation();
      if (!isSaving) formRef.current?.requestSubmit();
    };

    window.addEventListener(KEYMAP_UPDATED_EVENT, syncKeymap);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener(KEYMAP_UPDATED_EVENT, syncKeymap);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [isOpen, track, isSaving]);

  const parsedLines = useMemo(() => parseLrcLyrics(lrcLyrics), [lrcLyrics]);

  if (!track) return null;

  const isLocalBacked = Boolean((isTauri() && track.filePath) || track.localFileHandleId || track.source === 'local_dir');

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsProcessingCover(true);
    try {
      const dataUrl = await resizeImageFileToDataUrl(file, 800);
      setCoverArt(dataUrl);
      notify.success('Artwork Ready', 'Custom cover art loaded. Click Save Metadata to apply.');
    } catch (err: any) {
      notify.error('Artwork Error', err?.message || 'Could not process the selected image.');
    } finally {
      setIsProcessingCover(false);
      if (e.target) e.target.value = '';
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;

    const cleanTitle = title.trim();
    if (!cleanTitle) {
      notify.error('Title Required', 'Please enter a track title before saving.');
      return;
    }

    const parsedYear = year.trim() ? parseInt(year.trim(), 10) : undefined;
    const parsedTrackNo = trackNumber.trim() ? parseInt(trackNumber.trim(), 10) : undefined;
    const parsedBpm = bpm.trim() ? parseInt(bpm.trim(), 10) : undefined;
    const trimmedLyrics = lrcLyrics.trim();
    const synced = parseLrcLyrics(trimmedLyrics);

    const updates: Partial<TrackMetadata> & { coverArt?: string } = {
      title: cleanTitle,
      artist: artist.trim() || 'Unknown Artist',
      album: album.trim() || 'Unknown Album',
      albumArtist: albumArtist.trim() || undefined,
      year: parsedYear && Number.isFinite(parsedYear) ? parsedYear : undefined,
      genre: genre.trim() || undefined,
      trackNumber: parsedTrackNo && Number.isFinite(parsedTrackNo) ? parsedTrackNo : undefined,
      bpm: parsedBpm && Number.isFinite(parsedBpm) ? parsedBpm : undefined,
      musicalKey: musicalKey.trim() || undefined,
      comment: comment.trim() || undefined,
      coverArt: coverArt.trim() || track.coverArt,
      lrcLyrics: trimmedLyrics,
      lyrics: trimmedLyrics
        ? synced.length > 0
          ? synced.map((line) => line.text).join('\n')
          : trimmedLyrics
        : '',
    };

    setIsSaving(true);
    try {
      await actions.saveTrackMetadataLocally(track.id, updates);
      actions.closeMetadataEditor();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog
      isOpen={isOpen}
      onClose={() => {
        if (!isSaving) actions.closeMetadataEditor();
      }}
      title="Edit Media Metadata"
      description={
        isLocalBacked
          ? 'Changes update your library immediately and write directly to the audio file tags on disk.'
          : 'Changes update your Bajaate Raho library and offline cache.'
      }
      size="2xl"
      initialFocusRef={titleInputRef}
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <Button
            type="button"
            variant="soft"
            size="sm"
            disabled={isSaving}
            onClick={() => {
              const target = track;
              actions.closeMetadataEditor();
              actions.openSongAssistant(target);
            }}
            leftIcon={<Sparkles className="h-3.5 w-3.5" />}
          >
            AI Smart Tagging
          </Button>
          <div className="flex items-center gap-2 ml-auto">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={isSaving}
              onClick={() => actions.closeMetadataEditor()}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="manual-metadata-editor-form"
              variant="primary"
              size="sm"
              isLoading={isSaving}
              title={isTauri() ? 'Save metadata changes (Alt+S)' : undefined}
              leftIcon={<Save className="h-3.5 w-3.5" />}
            >
              {isLocalBacked ? 'Save to File' : 'Save Metadata'}
            </Button>
          </div>
        </div>
      }
    >
      <form ref={formRef} id="manual-metadata-editor-form" onSubmit={handleSave} className="space-y-5 pr-0.5">
        {/* Top Artwork + Core Identity Row */}
        <div className="flex flex-col sm:flex-row gap-4 rounded-2xl border border-slate-800/80 bg-slate-950/60 p-3.5">
          <div className="flex flex-col items-center gap-2 shrink-0">
            <ArtworkImage
              src={coverArt || track.coverArt}
              coverKey={!coverArt || coverArt === track.coverArt ? track.coverKey : undefined}
              alt={title || track.title}
              width={112}
              height={112}
              containerClassName="h-28 w-28 rounded-2xl border border-slate-800 bg-slate-900 shadow-lg"
              className="rounded-2xl"
            />
            <div className="flex items-center gap-1.5">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="hidden"
                onChange={handleCoverUpload}
              />
              <Button
                type="button"
                variant="secondary"
                size="xs"
                isLoading={isProcessingCover}
                onClick={() => fileInputRef.current?.click()}
                leftIcon={<Upload className="h-3 w-3" />}
              >
                Upload Art
              </Button>
              {coverArt !== track.coverArt && (
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={() => setCoverArt(track.coverArt || '')}
                  title="Reset artwork to original"
                  leftIcon={<RotateCcw className="h-3 w-3" />}
                >
                  Reset
                </Button>
              )}
            </div>
          </div>

          <div className="flex-1 min-w-0 space-y-3">
            <div className="space-y-1">
              <label htmlFor="meta-title-input" className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                <Pencil className="h-3 w-3 text-amber-400" /> Track Title
              </label>
              <Input
                id="meta-title-input"
                ref={titleInputRef}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Song title..."
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="meta-artist-input" className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Artist
                </label>
                <Input
                  id="meta-artist-input"
                  value={artist}
                  onChange={(e) => setArtist(e.target.value)}
                  placeholder="Artist name..."
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="meta-album-input" className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Album
                </label>
                <Input
                  id="meta-album-input"
                  value={album}
                  onChange={(e) => setAlbum(e.target.value)}
                  placeholder="Album or Single..."
                />
              </div>
            </div>
          </div>
        </div>

        {/* Extended Tags Grid */}
        <div className="space-y-3">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-300">
            <Tag className="h-3.5 w-3.5 text-orange-400" />
            <span>ID3 & Catalog Details</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div className="space-y-1 col-span-2 sm:col-span-1">
              <label htmlFor="meta-album-artist-input" className="text-[11px] font-semibold text-slate-400">
                Album Artist
              </label>
              <Input
                id="meta-album-artist-input"
                size="sm"
                value={albumArtist}
                onChange={(e) => setAlbumArtist(e.target.value)}
                placeholder="Optional"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="meta-genre-input" className="text-[11px] font-semibold text-slate-400">
                Genre
              </label>
              <Input
                id="meta-genre-input"
                size="sm"
                value={genre}
                onChange={(e) => setGenre(e.target.value)}
                placeholder="e.g. Indie Pop"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="meta-year-input" className="text-[11px] font-semibold text-slate-400">
                Release Year
              </label>
              <Input
                id="meta-year-input"
                size="sm"
                type="number"
                min={1900}
                max={2100}
                value={year}
                onChange={(e) => setYear(e.target.value)}
                placeholder="2024"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="meta-track-num-input" className="text-[11px] font-semibold text-slate-400">
                Track #
              </label>
              <Input
                id="meta-track-num-input"
                size="sm"
                type="number"
                min={1}
                max={999}
                value={trackNumber}
                onChange={(e) => setTrackNumber(e.target.value)}
                placeholder="1"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="meta-bpm-input" className="text-[11px] font-semibold text-slate-400">
                BPM
              </label>
              <Input
                id="meta-bpm-input"
                size="sm"
                type="number"
                min={20}
                max={350}
                value={bpm}
                onChange={(e) => setBpm(e.target.value)}
                placeholder="120"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="meta-key-input" className="text-[11px] font-semibold text-slate-400">
                Musical Key
              </label>
              <Input
                id="meta-key-input"
                size="sm"
                value={musicalKey}
                onChange={(e) => setMusicalKey(e.target.value)}
                placeholder="e.g. Am, C#"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label htmlFor="meta-cover-url-input" className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-400">
                <ImageIcon className="h-3 w-3" /> Cover Art URL or Data URI
              </label>
              <Input
                id="meta-cover-url-input"
                size="sm"
                value={coverArt}
                onChange={(e) => setCoverArt(e.target.value)}
                placeholder="https://... or uploaded image"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="meta-comment-input" className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-400">
                <Disc3 className="h-3 w-3" /> Comment / Notes
              </label>
              <Input
                id="meta-comment-input"
                size="sm"
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Personal note or mastering info..."
              />
            </div>
          </div>
        </div>

        {/* Lyrics Editor */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="meta-lyrics-input" className="flex items-center gap-1.5 text-xs font-bold text-slate-300">
              <FileText className="h-3.5 w-3.5 text-emerald-400" />
              <span>Lyrics (.LRC Synced or Plain Text)</span>
            </label>
            <span className="text-2xs font-mono text-slate-400">
              {parsedLines.length > 0
                ? `${parsedLines.length} synced LRC lines`
                : lrcLyrics.trim()
                ? 'Plain text lyrics'
                : 'Empty'}
            </span>
          </div>
          <textarea
            id="meta-lyrics-input"
            rows={5}
            value={lrcLyrics}
            onChange={(e) => setLrcLyrics(e.target.value)}
            placeholder="[00:12.40] Paste LRC timestamps or plain lyrics here..."
            className="w-full rounded-xl border border-slate-800 bg-slate-950/80 px-3.5 py-2.5 text-xs font-mono text-slate-100 placeholder-slate-500 transition-colors focus:border-orange-500/60 focus:outline-none focus:ring-1 focus:ring-orange-500/30 resize-y"
          />
        </div>
      </form>
    </Dialog>
  );
}

export default ManualMetadataModal;
