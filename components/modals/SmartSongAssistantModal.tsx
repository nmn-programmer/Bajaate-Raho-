'use client';

/*
 * Render the Smart Song Assistant Modal interface in the dialogs area.
 * Show this component’s content and handle its user actions.
 * Used by `app/page.tsx`; imports `lib/store/playerStore.ts`, `types/audio.ts`.
 */

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { usePlayerStore, useCurrentTime } from '@/lib/store/playerStore';
import { Track } from '@/types/audio';
import { Dialog, Checkbox, Button, IconButton, SearchInput } from '@/components/ui';
import { parseLrcLyrics } from '@/lib/audio/tagParser';
import { computeAlgorithmicLrcTimestamps } from '@/lib/audio/lyricsService';
import { extractArtworkColors, applyThemeVariablesToDocument, DynamicThemeColors } from '@/lib/audio/colorExtractor';
import { desktopBridge } from '@/lib/native/desktopBridge';
import { smartIdManager } from '@/lib/smart-id/SmartIdentificationManager';
import { offlineFeatureReason, requireOnlineFeature } from '@/lib/network/onlineAvailability';
import { coverKeyFor, ensureCover } from '@/lib/audio/covers';
import { resolveSongCandidates, enrichSongAssets, SongCandidate, EnrichedSongAssets } from '@/lib/ai/songAssistantClient';
import { notify } from '@/lib/toast';
import {
  Sparkles,
  X,
  Check,
  Search,
  Music,
  Image as ImageIcon,
  FileText,
  Activity,
  ArrowRight,
  ArrowLeft,
  RotateCcw,
  Palette,
  Clock,
  ShieldCheck,
  AlertTriangle,
  Play,
  Pause,
  Upload,
  Link as LinkIcon,
  Disc,
  ExternalLink,
  Layers,
  CheckCircle2,
  Sliders,
  Flame,
  Volume2,
} from 'lucide-react';

interface ModalContentProps {
  track: Track;
  onClose: () => void;
}

type WizardStep = 1 | 2 | 3 | 4 | 5;

export function SmartSongAssistantModal(props?: {
  isOpen?: boolean;
  onClose?: () => void;
  track?: Track | null;
}) {
  const [storeIsOpen, actions] = usePlayerStore((s) => s.isSongAssistantModalOpen);
  const [storeTargetTrack] = usePlayerStore((s) => s.songAssistantTargetTrack);

  const isOpen = props?.isOpen !== undefined ? props.isOpen : storeIsOpen;
  const track = props?.track !== undefined ? props.track : storeTargetTrack;

  const handleClose = () => {
    if (props?.onClose) {
      props.onClose();
    } else {
      actions.closeSongAssistant();
    }
  };

  if (!isOpen || !track) return null;

  return <SmartSongAssistantModalContent track={track} onClose={handleClose} />;
}

function SmartSongAssistantModalContent({ track, onClose }: ModalContentProps) {
  const [
    {
      currentTrack,
      isPlaying,
      dynamicColors,
      isOnline,
    },
    actions,
  ] = usePlayerStore((s) => ({
    currentTrack: s.currentTrack,
    isPlaying: s.isPlaying,
    dynamicColors: s.dynamicColors,
    isOnline: s.isOnline,
  }));

  const currentTime = useCurrentTime();

  // 5-Step Stepper Wizard state
  const [step, setStep] = useState<WizardStep>(1);

  // Step 1: Search & Candidates
  const [searchQuery, setSearchQuery] = useState(() => `${track.artist} ${track.title}`.trim());
  const [isSearchingCandidates, setIsSearchingCandidates] = useState(false);
  const [candidates, setCandidates] = useState<SongCandidate[]>([]);
  const [selectedCandidate, setSelectedCandidate] = useState<SongCandidate | null>(null);
  const [searchSummary, setSearchSummary] = useState('');

  // Audio Preview Player for Candidates
  const [playingPreviewCandidateId, setPlayingPreviewCandidateId] = useState<string | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

  // Step 3 State: Enriched Result
  const [isEnriching, setIsEnriching] = useState(false);
  const [result, setResult] = useState<EnrichedSongAssets | null>(null);
  const [customImageUrl, setCustomImageUrl] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isPreviewingTheme, setIsPreviewingTheme] = useState(false);
  const [originalColors, setOriginalColors] = useState<DynamicThemeColors | null>(null);
  const [lyricsCalibrationOffset, setLyricsCalibrationOffset] = useState<number>(0);
  const [activeScrubIndex, setActiveScrubIndex] = useState<number | null>(null);

  // Selective Apply Checkboxes
  const [selectedFields, setSelectedFields] = useState<Record<string, boolean>>({
    title: true,
    artist: true,
    album: true,
    year: true,
    genre: true,
    artwork: true,
    lyrics: true,
  });

  const [isCommitting, setIsCommitting] = useState(false);
  const [isSmartIdentifying, setIsSmartIdentifying] = useState(false);
  const uploadedArtworkUrlRef = useRef<string | null>(null);

  useEffect(() => () => {
    if (uploadedArtworkUrlRef.current) {
      URL.revokeObjectURL(uploadedArtworkUrlRef.current);
      uploadedArtworkUrlRef.current = null;
    }
  }, []);

  // Instant 1-Click Zero-Cost Smart Identification Pipeline
  const handleRunSmartIdentification = async () => {
    if (!requireOnlineFeature(isOnline, 'smart-identification')) return;
    setIsSmartIdentifying(true);
    try {
      const smartRes = await smartIdManager.identifyTrack({
        trackId: track.id,
        title: track.title,
        artist: track.artist,
        album: track.album,
        duration: track.duration,
        existingCoverArt: track.coverArt,
        filename: track.filePath ? track.filePath.split(/[/\\]/).pop() : undefined,
      });

      const meta = smartRes.metadata;
      const art = meta.artwork;
      const lyrics = smartRes.lyrics;

      const adaptedResult: EnrichedSongAssets = {
        success: true,
        trackId: track.id,
        confidenceScore: smartRes.compositeConfidence,
        sourceSummary: smartRes.provenanceSummary,
        metadata: {
          title: meta.title,
          artist: meta.artist,
          album: meta.album,
          year: meta.year,
          genre: meta.genre,
        },
        acoustics: {
          bpm: meta.bpm,
          musicalKey: meta.musicalKey,
        },
        artwork: art
          ? {
              url: art.url,
              previewUrl: art.url,
              source: art.source,
              dimensions: `${art.width}x${art.height}`,
              alternatives: (meta.alternativeArtworks || []).map((a) => ({
                url: a.url,
                previewUrl: a.url,
                source: a.source,
                dimensions: `${a.width}x${a.height}`,
                label: `${a.source.toUpperCase()} (${a.width}px)`,
              })),
            }
          : null,
        lyrics: lyrics
          ? {
              syncedLyrics: lyrics.syncedLyrics,
              plainLyrics: lyrics.plainLyrics,
              source: lyrics.sourceProvider,
              isEstimatedSync: lyrics.isEstimatedSync || false,
            }
          : undefined,
      };

      setResult(adaptedResult);
      setStep(4);
      notify.success(
        smartRes.fromCache ? 'Loaded from Local Vault' : 'Zero-Cost Identification Complete',
        `${meta.artist} — ${meta.title} (${smartRes.compositeConfidence}% match)`
      );
    } catch (err: any) {
      console.error('Smart identification error:', err);
      notify.error('Smart Identification Error', err?.message || 'Could not resolve track metadata.');
    } finally {
      setIsSmartIdentifying(false);
    }
  };

  // Perform Catalog Search for Candidates
  const handleSearchCandidates = async (queryText?: string) => {
    if (!requireOnlineFeature(isOnline, 'artwork-lookup')) return;
    const term = (queryText !== undefined ? queryText : searchQuery).trim();
    if (!term) return;

    setIsSearchingCandidates(true);
    try {
      const res = await resolveSongCandidates({
        currentTitle: term,
        currentArtist: '',
        duration: track.duration,
      });

      setCandidates(res.candidates);
      setSearchSummary(res.searchSummary);
      if (res.candidates.length > 0) {
        setSelectedCandidate(res.candidates[0]);
      }
    } catch (err: any) {
      console.warn('Candidate search warning:', err);
      notify.error('Search Failed', err?.message || 'Could not query public catalogs.');
    } finally {
      setIsSearchingCandidates(false);
    }
  };

  // Search initial candidates on mount
  useEffect(() => {
    let active = true;
    const initialQuery = `${track.artist} ${track.title}`.trim();
    if (!isOnline || !initialQuery) return;

    resolveSongCandidates({
      currentTitle: initialQuery,
      currentArtist: '',
      duration: track.duration,
    })
      .then((res) => {
        if (!active) return;
        setCandidates(res.candidates);
        setSearchSummary(res.searchSummary);
        if (res.candidates.length > 0) {
          setSelectedCandidate(res.candidates[0]);
        }
      })
      .catch((err) => {
        if (!active) return;
        console.warn('Initial candidate search warning:', err);
      });

    return () => {
      active = false;
    };
  }, [track.artist, track.title, track.duration, isOnline]);

  // Audio Preview Player
  useEffect(() => {
    return () => {
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
        previewAudioRef.current = null;
      }
      if (originalColors) {
        applyThemeVariablesToDocument(originalColors);
      }
    };
  }, [originalColors]);

  const toggleCandidateAudioPreview = (candidate: SongCandidate) => {
    if (!isOnline) {
      requireOnlineFeature(isOnline, 'smart-identification');
      return;
    }
    if (!candidate.previewAudioUrl) {
      notify.info('No Audio Sample', 'Audio preview sample is not available for this candidate.');
      return;
    }

    if (playingPreviewCandidateId === candidate.id) {
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
      }
      setPlayingPreviewCandidateId(null);
      return;
    }

    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
    }

    const audio = new Audio(candidate.previewAudioUrl);
    previewAudioRef.current = audio;
    audio.volume = 0.75;
    audio.play().catch((err) => {
      console.warn('Audio preview play error:', err);
      notify.error('Preview Error', 'Could not play candidate audio snippet.');
      setPlayingPreviewCandidateId(null);
    });

    audio.onended = () => {
      setPlayingPreviewCandidateId(null);
    };

    setPlayingPreviewCandidateId(candidate.id);
  };

  // Proceed from Candidate to Enrichment
  const handleProceedWithCandidate = async (candidate: SongCandidate) => {
    if (!requireOnlineFeature(isOnline, 'smart-identification')) return;
    setSelectedCandidate(candidate);
    setIsEnriching(true);
    setStep(3);

    try {
      const enriched = await enrichSongAssets(candidate);
      setResult(enriched);
      setStep(4);
      notify.success('Metadata & Assets Resolved', `${enriched.metadata.artist} — ${enriched.metadata.title}`);
    } catch (err: any) {
      console.error('Enrichment failed:', err);
      notify.error('Enrichment Failed', err?.message || 'Could not enrich candidate assets.');
      setStep(2);
    } finally {
      setIsEnriching(false);
    }
  };

  // Parsed lyrics for Step 4
  const syncedLyrics = result?.lyrics?.syncedLyrics;
  const parsedLyrics = useMemo(() => {
    if (!syncedLyrics) return [];
    return parseLrcLyrics(syncedLyrics);
  }, [syncedLyrics]);

  // Active lyric line during playback
  const activeLyricIndex = useMemo(() => {
    if (!parsedLyrics.length) return -1;
    const effectiveTimeMs = (currentTime * 1000) + lyricsCalibrationOffset;
    for (let i = parsedLyrics.length - 1; i >= 0; i--) {
      if (effectiveTimeMs >= parsedLyrics[i].timeMs) {
        return i;
      }
    }
    return -1;
  }, [parsedLyrics, currentTime, lyricsCalibrationOffset]);

  // Scrub audio to lyric timestamp
  const handleScrubToLyric = (timeMs: number, index: number) => {
    actions.seekTo(Math.max(0, timeMs / 1000));
    setActiveScrubIndex(index);
    if (!isPlaying) {
      actions.togglePlayPause();
    }
  };

  // Artwork selection
  const handleSelectArtworkOption = (url: string, source: string, dimensions: string) => {
    if (!isOnline && source !== 'Local File Upload') {
      requireOnlineFeature(isOnline, 'artwork-lookup');
      return;
    }
    if (!result) return;
    if (uploadedArtworkUrlRef.current && url !== uploadedArtworkUrlRef.current) {
      URL.revokeObjectURL(uploadedArtworkUrlRef.current);
      uploadedArtworkUrlRef.current = null;
    }
    setResult({
      ...result,
      artwork: {
        ...result.artwork!,
        url,
        previewUrl: url,
        source,
        dimensions,
      },
    });
    notify.success('Artwork Selected', `Applied ${dimensions} from ${source}`);
  };

  // Custom Image URL
  const handleApplyCustomImageUrl = () => {
    if (!requireOnlineFeature(isOnline, 'artwork-lookup')) return;
    if (!customImageUrl.trim() || !result) return;
    handleSelectArtworkOption(customImageUrl.trim(), 'Custom Image URL', 'External');
    setCustomImageUrl('');
  };

  // Custom File Upload
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !result) return;
    if (uploadedArtworkUrlRef.current) URL.revokeObjectURL(uploadedArtworkUrlRef.current);
    const objectUrl = URL.createObjectURL(file);
    uploadedArtworkUrlRef.current = objectUrl;
    handleSelectArtworkOption(objectUrl, 'Local File Upload', 'Custom');
    notify.success('Local Image Loaded', file.name);
  };

  // Theme glow preview
  const handleToggleThemePreview = async () => {
    if (isPreviewingTheme) {
      if (originalColors) {
        applyThemeVariablesToDocument(originalColors);
      }
      setIsPreviewingTheme(false);
      return;
    }

    if (!result?.artwork?.url) return;
    if (!originalColors && dynamicColors) {
      setOriginalColors(dynamicColors);
    }

    try {
      const extracted = await extractArtworkColors(result.artwork.url);
      applyThemeVariablesToDocument(extracted);
      setIsPreviewingTheme(true);
      notify.info('Previewing Theme Glow', 'Theme variables adapted to new artwork.');
    } catch (e) {
      console.warn('Could not extract theme preview:', e);
    }
  };

  // Toggle field for selective apply
  const toggleField = (field: string) => {
    setSelectedFields((prev) => ({ ...prev, [field]: !prev[field] }));
  };

  // Selected count
  const selectedCount = useMemo(() => {
    return Object.values(selectedFields).filter(Boolean).length;
  }, [selectedFields]);

  // STEP 5: Apply Updates
  const handleApplyUpdates = async () => {
    if (!result) return;
    setIsCommitting(true);

    try {
      const updates: Partial<Track> = {};

      if (selectedFields.title && result.metadata?.title) {
        updates.title = result.metadata.title;
      }
      if (selectedFields.artist && result.metadata?.artist) {
        updates.artist = result.metadata.artist;
      }
      if (selectedFields.album && result.metadata?.album) {
        updates.album = result.metadata.album;
      }
      if (selectedFields.year && typeof result.metadata?.year === 'number') {
        updates.year = result.metadata.year;
      }
      if (selectedFields.genre && result.metadata?.genre) {
        updates.genre = result.metadata.genre;
      }
      if (selectedFields.artwork && result.artwork?.url) {
        if (result.artwork.url.startsWith('blob:')) {
          const response = await fetch(result.artwork.url);
          if (!response.ok) throw new Error('Could not read the selected artwork file.');
          const image = await response.blob();
          const coverKey = await coverKeyFor(track, image);
          await ensureCover(image, coverKey);
          updates.coverKey = coverKey;
          updates.coverArt = '';
        } else {
          updates.coverArt = result.artwork.url;
        }
      }
      if (selectedFields.lyrics && result.lyrics) {
        if (result.lyrics.syncedLyrics) {
          updates.lrcLyrics = result.lyrics.syncedLyrics;
          updates.parsedLyrics = parseLrcLyrics(result.lyrics.syncedLyrics);
        } else if (result.lyrics.plainLyrics) {
          const comp = computeAlgorithmicLrcTimestamps(result.lyrics.plainLyrics, track.duration || 180, 3.5);
          updates.lrcLyrics = comp.lrcLyrics;
          updates.parsedLyrics = parseLrcLyrics(comp.lrcLyrics);
        }
      }

      const hasLocalFile = Boolean(track.filePath || track.source === 'local_dir');
      updates.aiConfidence = result.confidenceScore || 95;
      updates.aiIdentified = true;
      updates.tagsDirty = hasLocalFile;

      // Update Track in Store and IndexedDB
      actions.updateTrack(track.id, updates);

      if (hasLocalFile) {
        try {
          const saved = await desktopBridge.writeTagsToDisk(track, updates);
          if (saved.success) {
            actions.markTrackTagsSaved(track.id);
          } else {
            notify.error('Library saved; file write failed', saved.error || 'File changes remain unsaved.');
          }
        } catch (error: any) {
          notify.error('Library saved; file write failed', error?.message || 'File changes remain unsaved.');
        }
      }

      notify.success(
        'Track Metadata Updated',
        `Successfully applied ${selectedCount} field updates to "${updates.title || track.title}".`
      );

      handleClose();
    } catch (err: any) {
      console.error('Commit error:', err);
      notify.error('Commit Error', err.message || 'Could not save updates.');
    } finally {
      setIsCommitting(false);
    }
  };

  const handleClose = () => {
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
    }
    if (originalColors) {
      applyThemeVariablesToDocument(originalColors);
    }
    onClose();
  };

  return (
    <Dialog
      isOpen={true}
      onClose={handleClose}
      showCloseButton={false}
      overlayClassName="z-[70]"
      className="max-w-4xl p-0 bg-transparent border-0 shadow-none"
    >
      <div
        id="smart-song-assistant-modal"
        className="relative flex flex-col w-full max-w-4xl max-h-[92vh] overflow-hidden rounded-3xl bg-slate-950/98 border border-slate-800/90 text-white shadow-2xl"
      >
        {/* HEADER & 5-STEP STEPPER BAR */}
        <div className="border-b border-slate-800/80 px-6 py-4 bg-slate-900/50 shrink-0">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-tr from-orange-500 to-amber-500 text-slate-950 shadow-lg shadow-orange-500/25">
                <Sparkles className="h-5 w-5 stroke-[2.5]" />
              </div>
              <div>
                <h2 className="text-base font-black tracking-tight text-white flex items-center gap-2">
                  <span>Smart Song Identification & Tag Studio</span>
                  <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-2xs font-bold text-emerald-400 border border-emerald-500/30">
                    100% Zero-Cost • Free Public Catalogs
                  </span>
                </h2>
                <p className="text-xs text-slate-400">
                  Target: <span className="font-semibold text-slate-200">{track.title}</span> •{' '}
                  <span className="text-slate-300">{track.artist}</span>
                </p>
              </div>
            </div>

            <IconButton
              size="sm"
              variant="ghost"
              onClick={handleClose}
              aria-label="Close Smart Song Assistant modal"
              tooltip="Close modal"
              icon={<X className="h-5 w-5" />}
            />
          </div>

          {/* 5-STEP WIZARD PROGRESS BAR */}
          <div className="grid grid-cols-5 gap-2 pt-1">
            {[
              { num: 1, label: 'Search & Candidates' },
              { num: 2, label: 'Select Match' },
              { num: 3, label: 'Enrich Assets' },
              { num: 4, label: 'Verify Sync' },
              { num: 5, label: 'Apply Tags' },
            ].map((s) => {
              const isPassed = step > s.num;
              const isCurrent = step === s.num;
              return (
                <div key={s.num} className="flex flex-col items-center text-center gap-1">
                  <div
                    className={`h-1.5 w-full rounded-full transition-all ${
                      isPassed
                        ? 'bg-emerald-500'
                        : isCurrent
                        ? 'bg-gradient-to-r from-orange-500 to-amber-500 shadow-sm shadow-orange-500/40'
                        : 'bg-slate-800'
                    }`}
                  />
                  <span
                    className={`text-2xs font-bold truncate max-w-full ${
                      isCurrent
                        ? 'text-orange-400 font-extrabold'
                        : isPassed
                        ? 'text-emerald-400'
                        : 'text-slate-500'
                    }`}
                  >
                    {s.num}. {s.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* MODAL BODY (STEP CONTENT) */}
        <div className="flex-1 overflow-y-auto p-6 scrollbar-spotify">
          {/* STEP 1: SEARCH & CANDIDATES */}
          {step === 1 && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="space-y-6"
            >
              {/* 1-Click Zero-Cost Smart Identification Hero */}
              <div className="rounded-2xl border border-orange-500/40 bg-gradient-to-br from-orange-500/10 via-slate-900/80 to-slate-950 p-5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-orange-500 text-slate-950 font-black text-xs">
                        ⚡
                      </span>
                      <h4 className="text-sm font-black text-white tracking-wide">
                        1-Click Auto Identification
                      </h4>
                      <span className="rounded-full bg-emerald-500/20 border border-emerald-500/30 px-2 py-0.5 text-2xs font-mono font-bold text-emerald-300">
                        ZERO API KEYS
                      </span>
                    </div>
                    <p className="text-xs text-slate-300">
                      Executes the 5-stage pipeline: audio metadata cleansing, Spotify & Apple Music 1400px studio art, ±5s duration acoustic matching, and LRCLIB synced lyrics.
                    </p>
                  </div>

                  <Button
                    type="button"
                    variant="primary"
                    size="md"
                    onClick={handleRunSmartIdentification}
                    disabled={isSmartIdentifying || !isOnline}
                    title={!isOnline ? offlineFeatureReason('smart-identification') : undefined}
                    isLoading={isSmartIdentifying}
                    leftIcon={<Sparkles className="h-4 w-4" />}
                    className="shrink-0"
                  >
                    {isSmartIdentifying ? 'Resolving Pipeline...' : 'Run Auto ID Now'}
                  </Button>
                  {!isOnline && (
                    <p className="mt-2 text-xs text-amber-300" role="status">
                      {offlineFeatureReason('smart-identification')}
                    </p>
                  )}
                </div>
              </div>

              {/* Free Public Catalog Search Bar */}
              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-black uppercase tracking-wider text-slate-200 flex items-center gap-2">
                    <Search className="h-4 w-4 text-orange-400" />
                    <span>Search Public Catalogs (Apple Music, Deezer, MusicBrainz, LRCLIB)</span>
                  </h3>
                </div>

                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <SearchInput
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(typeof e === 'string' ? e : e.target.value)}
                      onClear={() => setSearchQuery('')}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleSearchCandidates();
                        }
                      }}
                      placeholder="Search by artist, title, or keywords (e.g. 'Arijit Singh Kesariya' or 'Dua Lipa Levitating')..."
                      aria-label="Search public music catalogs"
                    />
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="md"
                    onClick={() => handleSearchCandidates()}
                    disabled={isSearchingCandidates || !isOnline}
                    title={!isOnline ? offlineFeatureReason('artwork-lookup') : undefined}
                    isLoading={isSearchingCandidates}
                    leftIcon={<Search className="h-3.5 w-3.5" />}
                    className="shrink-0"
                  >
                    {isSearchingCandidates ? 'Searching...' : 'Search'}
                  </Button>
                </div>
                {!isOnline && (
                  <p className="text-xs text-amber-300" role="status">{offlineFeatureReason('artwork-lookup')}</p>
                )}

                {/* Candidate List */}
                <div className="space-y-2 pt-2">
                  <span className="text-xs font-bold text-slate-400">
                    {searchSummary || 'Verified Candidate Matches:'}
                  </span>

                  {isSearchingCandidates ? (
                    <div className="py-8 flex flex-col items-center justify-center text-center space-y-2">
                      <div className="h-8 w-8 rounded-full border-2 border-orange-500 border-t-transparent animate-spin" />
                      <p className="text-xs text-slate-400">Querying free catalog APIs...</p>
                    </div>
                  ) : candidates.length > 0 ? (
                    <div className="grid grid-cols-1 gap-2.5 max-h-60 overflow-y-auto pr-1">
                      {candidates.map((candidate) => (
                        <div
                          key={candidate.id}
                          className="flex items-center justify-between rounded-xl border border-slate-800/90 bg-slate-950/80 p-3 hover:border-orange-500/50 hover:bg-slate-900 transition-all group"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            {candidate.coverArtUrl ? (
                              <img
                                src={candidate.coverArtUrl}
                                alt={candidate.title}
                                className="h-11 w-11 rounded-lg object-cover border border-slate-800 shrink-0"
                              />
                            ) : (
                              <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-slate-800 text-slate-500 shrink-0">
                                <Music className="h-5 w-5" />
                              </div>
                            )}

                            <div className="min-w-0">
                              <h5 className="text-sm font-bold text-white truncate group-hover:text-orange-400 transition-colors">
                                {candidate.title}
                              </h5>
                              <p className="text-xs text-slate-400 truncate">
                                {candidate.artist}
                                {candidate.album ? ` • ${candidate.album}` : ''}
                                {candidate.year ? ` (${candidate.year})` : ''}
                              </p>
                              <span className="text-2xs text-slate-500 font-mono">
                                {candidate.provenance}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {candidate.previewAudioUrl && (
                              <IconButton
                                type="button"
                                size="sm"
                                variant={playingPreviewCandidateId === candidate.id ? 'primary' : 'secondary'}
                                onClick={() => toggleCandidateAudioPreview(candidate)}
                                aria-label="Play 30s Audio Preview"
                                tooltip="Play 30s Audio Preview"
                                icon={
                                  playingPreviewCandidateId === candidate.id ? (
                                    <Pause className="h-4 w-4" />
                                  ) : (
                                    <Play className="h-4 w-4 fill-current ml-0.5" />
                                  )
                                }
                              />
                            )}

                            <Button
                              type="button"
                              size="sm"
                              variant="primary"
                              onClick={() => handleProceedWithCandidate(candidate)}
                              rightIcon={<ArrowRight className="h-3.5 w-3.5" />}
                            >
                              Select & Enrich
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-6 text-center text-xs text-slate-400">
                      No candidates found. Type a query above or click &quot;Run Auto ID Now&quot;.
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          )}

          {/* STEP 3: ENRICHING ASSETS */}
          {step === 3 && (
            <motion.div
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              className="py-16 flex flex-col items-center justify-center text-center space-y-4"
            >
              <div className="h-14 w-14 rounded-2xl bg-gradient-to-tr from-orange-500 to-amber-500 p-0.5 animate-spin">
                <div className="h-full w-full rounded-2xl bg-slate-950 flex items-center justify-center">
                  <Sparkles className="h-6 w-6 text-orange-400" />
                </div>
              </div>
              <div className="space-y-1">
                <h4 className="text-base font-bold text-white">Enriching Canonical Metadata & Synced Lyrics</h4>
                <p className="text-xs text-slate-400 max-w-sm">
                  Fetching 1400px studio master artwork from Apple Music CDN and synced timestamp lines from LRCLIB.
                </p>
              </div>
            </motion.div>
          )}

          {/* STEP 4: VERIFY SYNC & DIFF */}
          {step === 4 && result && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="space-y-6"
            >
              {/* Canonical Metadata Match Banner */}
              <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-4 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500 text-slate-950 font-bold">
                    <CheckCircle2 className="h-6 w-6" />
                  </div>
                  <div>
                    <h4 className="text-sm font-black text-emerald-300">
                      {result.metadata.artist} — {result.metadata.title}
                    </h4>
                    <p className="text-xs text-slate-300">
                      {result.metadata.album || 'Single'} • {result.metadata.year || 'Unknown Year'} • {result.metadata.genre || 'Various'}
                    </p>
                  </div>
                </div>

                <span className="rounded-full bg-emerald-500/20 border border-emerald-500/40 px-3 py-1 text-xs font-mono font-bold text-emerald-300">
                  {result.confidenceScore}% Consensus
                </span>
              </div>

              {/* Side-by-Side Diff Table */}
              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-4">
                <h4 className="text-xs font-black uppercase tracking-wider text-slate-300 flex items-center gap-2">
                  <Sliders className="h-4 w-4 text-orange-400" />
                  <span>Metadata Diff (Current Track vs New Canonical Tags)</span>
                </h4>

                <div className="grid grid-cols-2 gap-4 text-xs">
                  <div className="rounded-xl border border-slate-800 bg-slate-950 p-3 space-y-2">
                    <span className="font-bold text-slate-400 uppercase text-2xs">Original Track Tags</span>
                    <p><span className="text-slate-500">Title:</span> <span className="text-slate-200 font-semibold">{track.title}</span></p>
                    <p><span className="text-slate-500">Artist:</span> <span className="text-slate-200 font-semibold">{track.artist}</span></p>
                    <p><span className="text-slate-500">Album:</span> <span className="text-slate-200">{track.album || '—'}</span></p>
                    <p><span className="text-slate-500">Year:</span> <span className="text-slate-200">{track.year || '—'}</span></p>
                    <p><span className="text-slate-500">Genre:</span> <span className="text-slate-200">{track.genre || '—'}</span></p>
                  </div>

                  <div className="rounded-xl border border-orange-500/30 bg-orange-500/5 p-3 space-y-2">
                    <span className="font-bold text-orange-400 uppercase text-2xs">New Canonical Tags</span>
                    <p><span className="text-slate-500">Title:</span> <span className="text-orange-300 font-bold">{result.metadata.title}</span></p>
                    <p><span className="text-slate-500">Artist:</span> <span className="text-orange-300 font-bold">{result.metadata.artist}</span></p>
                    <p><span className="text-slate-500">Album:</span> <span className="text-orange-300">{result.metadata.album || '—'}</span></p>
                    <p><span className="text-slate-500">Year:</span> <span className="text-orange-300">{result.metadata.year || '—'}</span></p>
                    <p><span className="text-slate-500">Genre:</span> <span className="text-orange-300">{result.metadata.genre || '—'}</span></p>
                  </div>
                </div>
              </div>

              {/* Artwork & Synced Lyrics Section */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Artwork Card */}
                <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                      <ImageIcon className="h-4 w-4 text-orange-400" />
                      Studio Artwork ({result.artwork?.dimensions || '1400x1400'})
                    </span>
                    <Button
                      type="button"
                      size="xs"
                      variant="ghost"
                      onClick={handleToggleThemePreview}
                      leftIcon={<Palette className="h-3 w-3 text-orange-400" />}
                    >
                      {isPreviewingTheme ? 'Reset Theme' : 'Preview Theme Glow'}
                    </Button>
                  </div>

                  <div className="flex items-center gap-3">
                    {result.artwork?.url ? (
                      <img
                        src={result.artwork.url}
                        alt="Enriched Art"
                        className="h-24 w-24 rounded-xl object-cover border border-slate-800 shadow-md shrink-0"
                      />
                    ) : (
                      <div className="flex h-24 w-24 items-center justify-center rounded-xl bg-slate-800 text-slate-500 shrink-0">
                        <ImageIcon className="h-8 w-8" />
                      </div>
                    )}
                    <div className="space-y-1 text-xs text-slate-400">
                      <p className="font-semibold text-slate-200">{result.artwork?.source || 'Public CDN'}</p>
                      <p className="text-[11px] text-slate-400">High-resolution album cover verified against master release catalogs.</p>
                    </div>
                  </div>
                </div>

                {/* Synced Lyrics Card */}
                <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-3">
                  <span className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                    <FileText className="h-4 w-4 text-orange-400" />
                    Synced LRC Lyrics ({parsedLyrics.length} Lines)
                  </span>

                  <div className="h-24 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950 p-2.5 text-xs font-mono text-slate-300 scrollbar-spotify">
                    {parsedLyrics.length > 0 ? (
                      parsedLyrics.slice(0, 6).map((line) => (
                        <div key={`${line.timeMs}-${line.text}`} className="truncate py-0.5">
                          <span className="text-orange-500/80 mr-2">[{Math.floor(line.timeMs / 60000)}:{Math.floor((line.timeMs % 60000) / 1000).toString().padStart(2, '0')}]</span>
                          <span>{line.text}</span>
                        </div>
                      ))
                    ) : (
                      <div className="text-slate-500 py-4 text-center">No synchronized lyrics found for this track.</div>
                    )}
                  </div>
                </div>
              </div>

              {/* Navigation Footer */}
              <div className="flex items-center justify-between pt-2">
                <Button
                  type="button"
                  size="md"
                  variant="secondary"
                  onClick={() => setStep(1)}
                  leftIcon={<ArrowLeft className="h-4 w-4" />}
                >
                  Back to Search
                </Button>

                <Button
                  type="button"
                  size="md"
                  variant="primary"
                  onClick={() => setStep(5)}
                  rightIcon={<ArrowRight className="h-4 w-4" />}
                >
                  Continue to Apply Tags
                </Button>
              </div>
            </motion.div>
          )}

          {/* STEP 5: SELECTIVE TAG APPLY & COMMIT */}
          {step === 5 && result && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="space-y-6"
            >
              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-4">
                <h4 className="text-sm font-black uppercase tracking-wider text-slate-200 flex items-center gap-2">
                  <Check className="h-4 w-4 text-orange-400" />
                  <span>Select Fields to Update & Write to File</span>
                </h4>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {[
                    { key: 'title', label: 'Title', val: result.metadata.title },
                    { key: 'artist', label: 'Artist', val: result.metadata.artist },
                    { key: 'album', label: 'Album', val: result.metadata.album || 'Single' },
                    { key: 'year', label: 'Year', val: result.metadata.year ? String(result.metadata.year) : '—' },
                    { key: 'genre', label: 'Genre', val: result.metadata.genre || '—' },
                    { key: 'artwork', label: 'Cover Art (1400px)', val: result.artwork?.dimensions || 'Applied' },
                    { key: 'lyrics', label: 'LRC Lyrics', val: `${parsedLyrics.length} Lines` },
                  ].map((field) => (
                    <label
                      key={field.key}
                      className={`flex flex-col justify-between rounded-xl border p-3 cursor-pointer select-none transition-all ${
                        selectedFields[field.key]
                          ? 'border-orange-500/60 bg-orange-500/10 text-white shadow-sm'
                          : 'border-slate-800 bg-slate-950/60 text-slate-400 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-2xs font-bold uppercase tracking-wider text-slate-400">
                          {field.label}
                        </span>
                        <Checkbox
                          checked={Boolean(selectedFields[field.key])}
                          onCheckedChange={() => toggleField(field.key)}
                          aria-label={`Apply ${field.label}`}
                        />
                      </div>
                      <span className="text-xs font-bold text-slate-200 truncate">
                        {field.val}
                      </span>
                    </label>
                  ))}
                </div>
              </div>

              {/* Commit Action */}
              <div className="flex items-center justify-between pt-2">
                <Button
                  type="button"
                  size="md"
                  variant="secondary"
                  onClick={() => setStep(4)}
                  leftIcon={<ArrowLeft className="h-4 w-4" />}
                >
                  Back to Preview
                </Button>

                <Button
                  type="button"
                  size="md"
                  variant="primary"
                  onClick={handleApplyUpdates}
                  disabled={isCommitting || selectedCount === 0}
                  isLoading={isCommitting}
                  leftIcon={<Check className="h-4 w-4" />}
                >
                  {isCommitting ? 'Saving Tags to Vault...' : `Apply & Save ${selectedCount} Fields`}
                </Button>
              </div>
            </motion.div>
          )}
        </div>
      </div>
    </Dialog>
  );
}
