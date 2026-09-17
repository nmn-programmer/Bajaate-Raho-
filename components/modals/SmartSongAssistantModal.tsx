'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { usePlayerStore, useCurrentTime } from '@/lib/store/playerStore';
import { Track, SyncedLyricLine } from '@/types/audio';
import { Dialog } from '@/components/ui/Dialog';
import { parseLrcLyrics } from '@/lib/audio/tagParser';
import { extractArtworkColors, applyThemeVariablesToDocument, DynamicThemeColors } from '@/lib/audio/colorExtractor';
import { audioEngine } from '@/lib/audio/audioEngine';
import { audioStorage } from '@/lib/storage/indexedDb';
import { desktopBridge, isTauri, supportsFileSystemAccess } from '@/lib/native/desktopBridge';
import { resolveSongCandidates, enrichSongAssets, transcribeAudioLyrics } from '@/lib/ai/songAssistantClient';
import { smartIdManager } from '@/lib/smart-id/SmartIdentificationManager';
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
  Mic,
  Disc,
  Radio,
  ExternalLink,
  Layers,
  CheckCircle2,
  Sliders,
  Flame,
  Volume2,
} from 'lucide-react';

export interface SongCandidate {
  id: string;
  title: string;
  artist: string;
  album?: string;
  year?: number;
  genre?: string;
  confidenceScore: number;
  matchedLyricsSnippet?: string;
  youtubeVideoId?: string;
  coverArtUrl?: string;
  previewAudioUrl?: string;
  whyMatched?: string;
  provenance: string;
}

export interface AssistantResult {
  success: boolean;
  trackId: string;
  confidenceScore: number;
  sourceSummary: string;
  metadata?: {
    title?: string;
    artist?: string;
    album?: string;
    year?: number;
    genre?: string;
  };
  acoustics?: {
    bpm?: number;
    musicalKey?: string;
    energy?: number;
  };
  artwork?: {
    url: string;
    previewUrl?: string;
    source: string;
    dimensions: string;
    alternatives?: Array<{
      url: string;
      previewUrl?: string;
      source: string;
      dimensions: string;
      label: string;
    }>;
  };
  lyrics?: {
    syncedLyrics?: string;
    plainLyrics?: string;
    source: string;
    isEstimatedSync?: boolean;
  };
}

interface ModalContentProps {
  track: Track;
  onClose: () => void;
}

type WizardStep = 1 | 2 | 3 | 4 | 5;

function SmartSongAssistantModalContent({ track, onClose }: ModalContentProps) {
  const [
    {
      currentTrack,
      isPlaying,
      dynamicColors,
      apiKeyConfig,
    },
    actions,
  ] = usePlayerStore((s) => ({
    currentTrack: s.currentTrack,
    isPlaying: s.isPlaying,
    dynamicColors: s.dynamicColors,
    apiKeyConfig: s.apiKeyConfig,
  }));

  const currentTime = useCurrentTime();

  // 5-Step Stepper Wizard state
  const [step, setStep] = useState<WizardStep>(1);

  // Step 1 State: Input / Listen
  const [inputMode, setInputMode] = useState<'type' | 'listen'>('type');
  const [typedLyrics, setTypedLyrics] = useState('');
  const [includeTitleHint, setIncludeTitleHint] = useState(true);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [transcriptionError, setTranscriptionError] = useState<string | null>(null);
  const [transcriptionResult, setTranscriptionResult] = useState<{
    lyrics: string;
    language: string;
    vocalConfidence: number;
    isInstrumental: boolean;
    summary: string;
  } | null>(null);

  // Step 2 State: Candidates
  const [isSearchingCandidates, setIsSearchingCandidates] = useState(false);
  const [candidatesError, setCandidatesError] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<SongCandidate[]>([]);
  const [selectedCandidate, setSelectedCandidate] = useState<SongCandidate | null>(null);
  const [candidateSummary, setCandidateSummary] = useState('');

  // Audio Preview Player for Candidates
  const [playingPreviewCandidateId, setPlayingPreviewCandidateId] = useState<string | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

  // Step 3 State: Deep Asset Enrichment
  const [enrichmentStageText, setEnrichmentStageText] = useState('Initiating multi-source catalog query...');
  const [enrichmentCheckpoints, setEnrichmentCheckpoints] = useState<Array<{ text: string; done: boolean }>>([
    { text: 'YouTube Closed Captions & LRCLIB Synced Timestamps', done: false },
    { text: 'Apple Music CDN 1400×1400 Studio Master Artwork', done: false },
    { text: 'Acoustic Profiling (BPM, Musical Key, Energy)', done: false },
    { text: 'Cross-Source Catalog Verification & Consensus Scoring', done: false },
  ]);

  // Step 4 & 5 State: Enriched Result & Selection
  const [result, setResult] = useState<AssistantResult | null>(null);
  const [customImageUrl, setCustomImageUrl] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isPreviewingTheme, setIsPreviewingTheme] = useState(false);
  const [originalColors, setOriginalColors] = useState<DynamicThemeColors | null>(null);
  const [lyricsCalibrationOffset, setLyricsCalibrationOffset] = useState<number>(0);
  const [activeScrubIndex, setActiveScrubIndex] = useState<number | null>(null);

  // Step 5: Selective Apply Checkboxes
  const [selectedFields, setSelectedFields] = useState<Record<string, boolean>>({
    title: true,
    artist: true,
    album: true,
    year: true,
    genre: true,
    artwork: true,
    lyrics: true,
    bpm: true,
    musicalKey: true,
    energy: true,
  });

  const [isCommitting, setIsCommitting] = useState(false);
  const [isSmartIdentifying, setIsSmartIdentifying] = useState(false);

  // Instant zero-cost 5-stage client-side Smart Identification
  const handleRunSmartIdentification = async () => {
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

      const adaptedResult: AssistantResult = {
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
              source: art.source,
              dimensions: `${art.width}x${art.height}`,
              alternatives: (meta.alternativeArtworks || []).map((a) => ({
                url: a.url,
                source: a.source,
                dimensions: `${a.width}x${a.height}`,
                label: `${a.source.toUpperCase()} (${a.width}px)`,
              })),
            }
          : undefined,
        lyrics: lyrics
          ? {
              syncedLyrics: lyrics.syncedLyrics,
              plainLyrics: lyrics.plainLyrics,
              source: lyrics.sourceProvider,
              isEstimatedSync: lyrics.isEstimatedSync,
            }
          : undefined,
      };

      setResult(adaptedResult);
      setStep(4);
      notify.success(
        smartRes.fromCache ? 'Loaded from Local Cache' : 'Smart Identification Complete',
        `${meta.artist} — ${meta.title} (${smartRes.compositeConfidence}% match)`
      );
    } catch (err: any) {
      console.error('Smart identification error:', err);
      notify.error('Smart Identification Error', err?.message || 'Could not resolve track metadata.');
    } finally {
      setIsSmartIdentifying(false);
    }
  };

  // Stop candidate audio preview on unmount or candidate switch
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

  // STEP 1 HANDLERS: Transcribe Audio
  const handleAutoTranscribeFromTrack = async () => {
    setIsTranscribing(true);
    setTranscriptionError(null);

    try {
      // 1. Resolve playable audio URL or blob for the track
      let audioUrl = track.url;
      if (!audioUrl || audioUrl.startsWith('asset://')) {
        const resolved = await desktopBridge.resolveTrackAudioUrl(track);
        if (resolved) audioUrl = resolved;
      }

      if (!audioUrl) {
        throw new Error('Track audio source is not accessible for transcription.');
      }

      // 2. Extract a 15-second vocal audio snippet (from current playhead or ~30% into song)
      const offsetSeconds = isPlaying && currentTime > 5 ? Math.max(0, currentTime - 2) : undefined;
      const snippet = await audioEngine.extractAudioSnippet(audioUrl, 15, offsetSeconds);

      if (!snippet.base64Audio) {
        throw new Error('Failed to generate audio slice from track.');
      }

      // 3. Transcribe Lyrics via Client / API Engine
      const data = await transcribeAudioLyrics({
        audioSnippetBase64: snippet.base64Audio,
        audioMimeType: 'audio/wav',
        vocalLanguageHint: undefined,
        keyConfig: apiKeyConfig,
      });

      setTranscriptionResult({
        lyrics: data.transcribedLyrics || '',
        language: data.language || 'English',
        vocalConfidence: data.vocalConfidence || 90,
        isInstrumental: Boolean(data.isInstrumental),
        summary: data.summary || 'Vocal transcription completed.',
      });

      if (data.transcribedLyrics) {
        setTypedLyrics(data.transcribedLyrics);
      }

      notify.success('Vocal Transcription Complete', `Transcribed ${data.language || ''} vocal lines.`);
    } catch (err: any) {
      console.error('Transcription error:', err);
      setTranscriptionError(err.message || 'Could not transcribe lyrics from audio.');
      notify.error('Transcription Failed', err.message || 'Check audio source.');
    } finally {
      setIsTranscribing(false);
    }
  };

  // STEP 1 -> STEP 2: Search Candidates
  const handleSearchCandidates = async () => {
    const query = typedLyrics.trim();
    if (!query && !track.title) {
      notify.error('Lyrics Required', 'Please enter or transcribe a few lines of lyrics first.');
      return;
    }

    setIsSearchingCandidates(true);
    setCandidatesError(null);
    setCandidates([]);
    setStep(2);

    try {
      const res = await fetch('/api/ai/song-assistant/resolve-candidates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lyricsSnippet: query,
          currentTitle: includeTitleHint ? track.title : undefined,
          currentArtist: includeTitleHint ? track.artist : undefined,
          duration: track.duration,
          languageHint: transcriptionResult?.language,
          keyConfig: apiKeyConfig,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success || !data.candidates || data.candidates.length === 0) {
        throw new Error(data.error || 'No matching songs found for these lyrics.');
      }

      setCandidates(data.candidates);
      setCandidateSummary(data.searchSummary || `Found ${data.candidates.length} verified candidate(s).`);
      setSelectedCandidate(data.candidates[0]); // Default to highest confidence match
    } catch (err: any) {
      console.error('Resolve candidates error:', err);
      setCandidatesError(err.message || 'Failed to resolve song candidates.');
    } finally {
      setIsSearchingCandidates(false);
    }
  };

  // STEP 2 -> STEP 3: Confirm Candidate & Enrich
  const handleConfirmCandidate = async (candidate: SongCandidate) => {
    setSelectedCandidate(candidate);
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      setPlayingPreviewCandidateId(null);
    }

    setStep(3);
    setEnrichmentStageText('Locking canonical song identity...');

    // Progress simulation for visual delight
    const timer1 = setTimeout(() => {
      setEnrichmentCheckpoints((prev) => [
        { ...prev[0], done: true },
        prev[1],
        prev[2],
        prev[3],
      ]);
      setEnrichmentStageText('Querying Apple Music & Deezer for 1400×1400 studio master artwork...');
    }, 400);

    const timer2 = setTimeout(() => {
      setEnrichmentCheckpoints((prev) => [
        prev[0],
        { ...prev[1], done: true },
        prev[2],
        prev[3],
      ]);
      setEnrichmentStageText('Calculating musical key, tempo BPM, and acoustic profile...');
    }, 900);

    try {
      const res = await fetch('/api/ai/song-assistant/enrich-assets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          trackId: track.id,
          confirmedTitle: candidate.title,
          confirmedArtist: candidate.artist,
          confirmedAlbum: candidate.album,
          youtubeVideoId: candidate.youtubeVideoId,
          duration: track.duration,
          keyConfig: apiKeyConfig,
        }),
      });

      const data: AssistantResult = await res.json();
      if (!res.ok || !data.success) {
        throw new Error((data as any).error || 'Failed to enrich song assets.');
      }

      clearTimeout(timer1);
      clearTimeout(timer2);

      setEnrichmentCheckpoints([
        { text: 'YouTube Closed Captions & LRCLIB Synced Timestamps', done: true },
        { text: 'Apple Music CDN 1400×1400 Studio Master Artwork', done: true },
        { text: 'Acoustic Profiling (BPM, Musical Key, Energy)', done: true },
        { text: 'Cross-Source Catalog Verification & Consensus Scoring', done: true },
      ]);

      setResult(data);

      // Brief delay so user sees all green checkmarks
      setTimeout(() => {
        setStep(4);
      }, 500);
    } catch (err: any) {
      console.error('Enrichment error:', err);
      notify.error('Enrichment Failed', err.message || 'Could not retrieve all assets.');
      // Return to candidates on failure
      setStep(2);
    }
  };

  // STEP 4: Calibrated lyrics lines
  const calibratedLyricsLines = useMemo<SyncedLyricLine[]>(() => {
    if (!result?.lyrics?.syncedLyrics) return [];
    try {
      const parsed = parseLrcLyrics(result.lyrics.syncedLyrics);
      if (lyricsCalibrationOffset === 0) return parsed;
      return parsed.map((line) => ({
        ...line,
        timeMs: Math.max(0, line.timeMs + lyricsCalibrationOffset * 1000),
      }));
    } catch {
      return [];
    }
  }, [result, lyricsCalibrationOffset]);

  // Scrub audio to lyric line
  const handleScrubSeek = (timeMs: number, index: number) => {
    const seconds = timeMs / 1000;
    actions.seekTo(seconds);
    setActiveScrubIndex(index);
    if (!isPlaying) {
      actions.togglePlayPause();
    }
  };

  // Artwork selection
  const handleSelectArtworkOption = (url: string, source: string, dimensions: string) => {
    if (!result) return;
    setResult({
      ...result,
      artwork: {
        ...result.artwork!,
        url,
        source,
        dimensions,
      },
    });
    notify.success('Artwork Selected', `Applied ${dimensions} from ${source}`);
  };

  // Custom Image URL
  const handleApplyCustomImageUrl = () => {
    if (!customImageUrl.trim() || !result) return;
    handleSelectArtworkOption(customImageUrl.trim(), 'Custom Image URL', 'External');
    setCustomImageUrl('');
  };

  // Custom File Upload
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !result) return;
    const objectUrl = URL.createObjectURL(file);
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
        updates.coverArt = result.artwork.url;
      }
      if (selectedFields.lyrics && result.lyrics) {
        if (result.lyrics.syncedLyrics) {
          updates.lrcLyrics = result.lyrics.syncedLyrics;
          updates.parsedLyrics = calibratedLyricsLines;
        }
        if (result.lyrics.plainLyrics) {
          updates.lyrics = result.lyrics.plainLyrics;
        }
      }
      if (selectedFields.bpm && typeof result.acoustics?.bpm === 'number') {
        updates.bpm = result.acoustics.bpm;
      }
      if (selectedFields.musicalKey && result.acoustics?.musicalKey) {
        updates.musicalKey = result.acoustics.musicalKey;
      }
      if (selectedFields.energy && typeof result.acoustics?.energy === 'number') {
        updates.energy = result.acoustics.energy;
      }

      updates.aiConfidence = result.confidenceScore;
      updates.aiIdentified = true;

      // 1. Commit to Redux/IndexedDB store
      await actions.applySongAssistantUpdates(track.id, updates);

      // 2. If running on Desktop (Tauri or File System Access), write physical ID3 tags & artwork to disk!
      if (track.filePath || (track.source === 'local_dir' && supportsFileSystemAccess())) {
        try {
          await desktopBridge.writeTagsToDisk(track, {
            title: updates.title,
            artist: updates.artist,
            album: updates.album,
            year: updates.year,
            genre: updates.genre,
            bpm: updates.bpm,
            musicalKey: updates.musicalKey,
            lrcLyrics: updates.lrcLyrics,
            coverArt: updates.coverArt,
          });

          if (updates.coverArt) {
            await desktopBridge.writeCoverArtToDisk(track, updates.coverArt);
          }
          notify.success('Physical File Updated', 'Tags written directly to audio file on your hard drive.');
        } catch (diskErr) {
          console.warn('Physical disk write note:', diskErr);
        }
      }

      onClose();
    } catch (err: any) {
      console.error('Apply updates error:', err);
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
    <Dialog isOpen={true} onClose={handleClose} showCloseButton={false}>
      <div
        id="smart-song-assistant-modal"
        className="relative flex flex-col w-full max-w-4xl max-h-[92vh] overflow-hidden rounded-3xl bg-slate-950/95 border border-slate-800/90 text-white shadow-2xl backdrop-blur-2xl"
      >
        {/* HEADER & 5-STEP STEPPER BAR */}
        <div className="border-b border-slate-800/80 px-6 py-4 bg-slate-900/50 shrink-0">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-tr from-orange-500 to-rose-500 text-white shadow-lg shadow-orange-500/25">
                <Sparkles className="h-5 w-5 stroke-[2.5]" />
              </div>
              <div>
                <h2 className="text-base font-black tracking-tight text-white flex items-center gap-2">
                  <span>Smart Song Identification Engine</span>
                  <span className="rounded-full bg-orange-500/20 px-2 py-0.5 text-[10px] font-bold text-orange-400 border border-orange-500/30">
                    Google Search Grounded
                  </span>
                </h2>
                <p className="text-xs text-slate-400">
                  Target: <span className="font-semibold text-slate-200">{track.title}</span> •{' '}
                  <span className="text-slate-300">{track.artist}</span>
                </p>
              </div>
            </div>

            <button
              onClick={handleClose}
              className="rounded-full p-2 text-slate-400 hover:bg-slate-800 hover:text-white transition-colors"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* 5-STEP WIZARD PROGRESS BAR */}
          <div className="grid grid-cols-5 gap-2 pt-1">
            {[
              { num: 1, label: 'Input Lyrics' },
              { num: 2, label: 'Select Song' },
              { num: 3, label: 'Enriching' },
              { num: 4, label: 'Verify Sync' },
              { num: 5, label: 'Apply' },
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
                        ? 'bg-gradient-to-r from-orange-500 to-rose-500 shadow-sm shadow-orange-500/40'
                        : 'bg-slate-800'
                    }`}
                  />
                  <span
                    className={`text-[10px] font-bold truncate max-w-full ${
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
          {/* STEP 1: INPUT / LISTEN */}
          {step === 1 && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="space-y-6"
            >
              {/* Zero-Cost Client-Side Spotube Smart Identification Hero */}
              <div className="rounded-2xl border border-orange-500/40 bg-gradient-to-br from-orange-500/10 via-slate-900/80 to-slate-950 p-5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-orange-500 text-slate-950 font-black text-xs">
                        ⚡
                      </span>
                      <h4 className="text-sm font-black text-white tracking-wide">
                        Zero-Cost Smart Identification
                      </h4>
                      <span className="rounded-full bg-emerald-500/20 border border-emerald-500/30 px-2 py-0.5 text-[9px] font-mono font-bold text-emerald-300">
                        NO API KEY REQUIRED
                      </span>
                    </div>
                    <p className="text-xs text-slate-300">
                      Runs the client-side 5-stage Spotube pipeline: tag normalization, canonical metadata, 1400px artwork, ±5s audio matching, and synced .lrc lyrics.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={handleRunSmartIdentification}
                    disabled={isSmartIdentifying}
                    className="flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 px-4 py-2.5 text-xs font-black text-slate-950 shadow-lg shadow-orange-500/20 active:scale-95 transition-all shrink-0 disabled:opacity-50"
                  >
                    <Sparkles className={`h-4 w-4 ${isSmartIdentifying ? 'animate-spin' : ''}`} />
                    <span>{isSmartIdentifying ? 'Resolving Pipeline...' : 'Run Smart ID Now'}</span>
                  </button>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-black uppercase tracking-wider text-slate-200 flex items-center gap-2">
                    <Disc className="h-4 w-4 text-orange-400" />
                    <span>How would you like to identify this song?</span>
                  </h3>
                  <div className="flex rounded-xl bg-slate-950 p-1 border border-slate-800">
                    <button
                      type="button"
                      onClick={() => setInputMode('type')}
                      className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                        inputMode === 'type'
                          ? 'bg-orange-500 text-slate-950 shadow-md'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      <FileText className="h-3.5 w-3.5" />
                      <span>Type Lyric Lines</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setInputMode('listen')}
                      className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                        inputMode === 'listen'
                          ? 'bg-rose-500 text-white shadow-md'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      <Mic className="h-3.5 w-3.5" />
                      <span>AI Auto-Listen</span>
                    </button>
                  </div>
                </div>

                {inputMode === 'type' ? (
                  <div className="space-y-3">
                    <p className="text-xs text-slate-300">
                      Enter a few words or lines you remember (especially from the hook or chorus).
                      Gemini will search official lyrics across Genius, YouTube, and Spotify to find the canonical match:
                    </p>
                    <textarea
                      value={typedLyrics}
                      onChange={(e) => setTypedLyrics(e.target.value)}
                      placeholder="e.g. 'I want it that way, tell me why' or 'Apna bana le piya, dil ke nagar mein'..."
                      rows={4}
                      className="w-full rounded-2xl border border-slate-800 bg-slate-950 p-4 text-sm text-white placeholder-slate-500 focus:border-orange-500 focus:outline-none focus:ring-1 focus:ring-orange-500 font-sans"
                    />

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                      <label className="flex items-center gap-2 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={includeTitleHint}
                          onChange={(e) => setIncludeTitleHint(e.target.checked)}
                          className="h-4 w-4 rounded accent-orange-500"
                        />
                        <span>Include raw filename/title clue as hint ({track.title})</span>
                      </label>
                      <span className="text-[11px] text-slate-500">
                        Multilingual support: English, Hindi, Spanish, Punjabi, Korean, etc.
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <p className="text-xs text-slate-300">
                      Let Gemini listen to a 15-second vocal slice of this track to automatically transcribe
                      the exact sung lyrics and detect the language:
                    </p>

                    <div className="rounded-2xl border border-slate-800 bg-slate-950 p-6 flex flex-col items-center text-center space-y-4">
                      <div
                        className={`flex h-16 w-16 items-center justify-center rounded-full border ${
                          isTranscribing
                            ? 'border-rose-500 bg-rose-500/20 text-rose-400 animate-pulse'
                            : 'border-slate-700 bg-slate-800 text-slate-300'
                        }`}
                      >
                        <Mic className="h-8 w-8" />
                      </div>

                      {isTranscribing ? (
                        <div className="space-y-1">
                          <span className="text-sm font-bold text-white flex items-center justify-center gap-2">
                            <span className="h-2 w-2 rounded-full bg-rose-500 animate-ping" />
                            Slicing audio & transcribing vocals with Gemini...
                          </span>
                          <p className="text-xs text-slate-400">
                            Analyzing vocal frequencies from the audio stream.
                          </p>
                        </div>
                      ) : transcriptionResult ? (
                        <div className="w-full space-y-3 text-left">
                          <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                            <span className="text-xs font-bold text-emerald-400 flex items-center gap-1.5">
                              <CheckCircle2 className="h-4 w-4" /> Transcribed Lyrics ({transcriptionResult.language})
                            </span>
                            <span className="rounded-full bg-emerald-500/10 border border-emerald-500/30 px-2.5 py-0.5 text-[10px] font-bold text-emerald-400">
                              {transcriptionResult.vocalConfidence}% Vocal Confidence
                            </span>
                          </div>
                          <div className="rounded-xl bg-slate-900/80 p-3 font-mono text-xs text-slate-200 border border-slate-800">
                            {transcriptionResult.lyrics || 'No vocals detected.'}
                          </div>
                          <button
                            type="button"
                            onClick={handleAutoTranscribeFromTrack}
                            className="text-xs text-slate-400 hover:text-white underline"
                          >
                            Listen to a different 15s slice
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          <p className="text-xs text-slate-400 max-w-md">
                            Click below to capture a 15-second snippet around the chorus of &quot;{track.title}&quot;
                            and feed it directly to the AI model.
                          </p>
                          <button
                            type="button"
                            onClick={handleAutoTranscribeFromTrack}
                            className="flex items-center gap-2 rounded-2xl bg-gradient-to-r from-rose-500 to-pink-500 px-6 py-3 text-xs font-extrabold text-white shadow-lg shadow-rose-500/25 hover:opacity-95 active:scale-95 transition-all"
                          >
                            <Radio className="h-4 w-4" />
                            <span>Capture Vocal Snippet & Transcribe</span>
                          </button>
                        </div>
                      )}

                      {transcriptionError && (
                        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
                          {transcriptionError}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* API KEY INDICATOR */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800/80 bg-slate-900/40 p-4 text-xs text-slate-400">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-emerald-400" />
                  <span>
                    Gemini AI Engine:{' '}
                    <span className="font-semibold text-slate-200">
                      {apiKeyConfig?.primaryKey ? 'User API Key Active' : 'Internal Engine Ready'}
                    </span>
                  </span>
                </div>
                <span className="text-[11px] text-slate-500">
                  Rate-limit protected with memory caching & round-robin failover.
                </span>
              </div>
            </motion.div>
          )}

          {/* STEP 2: CANDIDATE MATCHING & SELECTION GATE */}
          {step === 2 && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="space-y-6"
            >
              {isSearchingCandidates ? (
                <div className="py-16 flex flex-col items-center justify-center text-center space-y-4">
                  <div className="h-12 w-12 rounded-2xl bg-gradient-to-tr from-orange-500 to-rose-500 p-0.5 animate-spin">
                    <div className="h-full w-full rounded-2xl bg-slate-950 flex items-center justify-center">
                      <Search className="h-5 w-5 text-orange-400" />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-base font-bold text-white">Searching Music Discographies...</h3>
                    <p className="text-xs text-slate-400 max-w-md">
                      Gemini is querying Genius, YouTube Official Audio, Spotify, and Apple Music
                      with Google Search Grounding to identify authentic candidate releases.
                    </p>
                  </div>
                </div>
              ) : candidatesError ? (
                <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-center space-y-4">
                  <AlertTriangle className="h-8 w-8 text-rose-400 mx-auto" />
                  <div className="space-y-1">
                    <h4 className="text-sm font-bold text-rose-300">Identification Unsuccessful</h4>
                    <p className="text-xs text-slate-300">{candidatesError}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="inline-flex items-center gap-2 rounded-xl bg-slate-900 border border-slate-700 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    <span>Return to Edit Lyrics</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800">
                    <div>
                      <h3 className="text-sm font-black uppercase tracking-wider text-slate-200 flex items-center gap-2">
                        <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                        <span>Select Verified Song Identity</span>
                      </h3>
                      <p className="text-xs text-slate-400">{candidateSummary}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setStep(1)}
                      className="text-xs text-orange-400 hover:text-orange-300 font-bold flex items-center gap-1"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" /> Refine Search Query
                    </button>
                  </div>

                  {/* CANDIDATES LIST */}
                  <div className="grid grid-cols-1 gap-3.5">
                    {candidates.map((cand, idx) => {
                      const isSelected = selectedCandidate?.id === cand.id;
                      const isHighConf = cand.confidenceScore >= 90;
                      const isMidConf = cand.confidenceScore >= 75 && cand.confidenceScore < 90;
                      const isPreviewPlaying = playingPreviewCandidateId === cand.id;

                      return (
                        <div
                          key={cand.id}
                          className={`relative rounded-2xl border p-4 transition-all ${
                            isSelected
                              ? 'border-orange-500 bg-orange-500/10 shadow-lg shadow-orange-500/10'
                              : 'border-slate-800 bg-slate-900/60 hover:border-slate-700'
                          }`}
                        >
                          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                            {/* Left: Artwork + Title + Artist */}
                            <div className="flex items-center gap-3.5 flex-1 min-w-0">
                              <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-slate-700/80 shadow-md">
                                <img
                                  src={cand.coverArtUrl || 'https://picsum.photos/seed/song/200/200'}
                                  alt={cand.title}
                                  className="h-full w-full object-cover"
                                />
                                {cand.previewAudioUrl && (
                                  <button
                                    type="button"
                                    onClick={() => toggleCandidateAudioPreview(cand)}
                                    title="Listen to 30s audio sample to verify"
                                    className={`absolute inset-0 flex items-center justify-center bg-black/60 transition-opacity ${
                                      isPreviewPlaying ? 'opacity-100' : 'opacity-0 hover:opacity-100'
                                    }`}
                                  >
                                    {isPreviewPlaying ? (
                                      <Pause className="h-6 w-6 text-orange-400 fill-orange-400" />
                                    ) : (
                                      <Play className="h-6 w-6 text-white fill-white ml-0.5" />
                                    )}
                                  </button>
                                )}
                              </div>

                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="text-sm font-black text-white truncate">
                                    {cand.title}
                                  </span>
                                  <span
                                    className={`rounded-full px-2 py-0.5 text-[10px] font-black ${
                                      isHighConf
                                        ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                                        : isMidConf
                                        ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                                        : 'bg-slate-800 text-slate-300'
                                    }`}
                                  >
                                    {cand.confidenceScore}% Match
                                  </span>
                                  {idx === 0 && (
                                    <span className="rounded-full bg-orange-500/20 px-2 py-0.5 text-[9px] font-black text-orange-400 uppercase tracking-wider">
                                      Canonical
                                    </span>
                                  )}
                                </div>

                                <p className="text-xs font-semibold text-slate-300 truncate">
                                  {cand.artist}
                                  {cand.album ? ` • ${cand.album}` : ''}
                                  {cand.year ? ` (${cand.year})` : ''}
                                </p>

                                {cand.matchedLyricsSnippet && (
                                  <p className="mt-1 text-[11px] text-slate-400 italic line-clamp-1 border-l-2 border-orange-500/50 pl-2">
                                    &quot;{cand.matchedLyricsSnippet}&quot;
                                  </p>
                                )}
                              </div>
                            </div>

                            {/* Right: Audio preview button + Confirm CTA */}
                            <div className="flex items-center gap-2.5 shrink-0 w-full sm:w-auto justify-end">
                              {cand.previewAudioUrl && (
                                <button
                                  type="button"
                                  onClick={() => toggleCandidateAudioPreview(cand)}
                                  className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition-colors ${
                                    isPreviewPlaying
                                      ? 'border-orange-500 bg-orange-500/20 text-orange-300'
                                      : 'border-slate-700 bg-slate-800/80 text-slate-300 hover:text-white'
                                  }`}
                                >
                                  {isPreviewPlaying ? (
                                    <>
                                      <Pause className="h-3.5 w-3.5 fill-current" />
                                      <span>Playing Sample</span>
                                    </>
                                  ) : (
                                    <>
                                      <Play className="h-3.5 w-3.5 fill-current" />
                                      <span>Listen Sample</span>
                                    </>
                                  )}
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => handleConfirmCandidate(cand)}
                                className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-orange-500 via-rose-500 to-pink-500 px-4 py-2 text-xs font-black text-white shadow-md shadow-orange-500/20 hover:opacity-95 active:scale-95 transition-all"
                              >
                                <Check className="h-4 w-4 stroke-[3]" />
                                <span>Confirm Song</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </motion.div>
          )}

          {/* STEP 3: DEEP ASSET ENRICHMENT (ANIMATED LOADER) */}
          {step === 3 && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="py-12 flex flex-col items-center justify-center text-center space-y-6"
            >
              <div className="relative">
                <div className="h-20 w-20 rounded-3xl bg-gradient-to-tr from-orange-500 to-rose-500 p-1 animate-spin">
                  <div className="h-full w-full rounded-2xl bg-slate-950 flex items-center justify-center">
                    <Disc className="h-8 w-8 text-orange-400" />
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="text-lg font-black text-white">
                  Enriching Canonical Song Assets
                </h3>
                <p className="text-xs text-slate-300 font-medium">{enrichmentStageText}</p>
                {selectedCandidate && (
                  <p className="text-xs font-mono text-orange-400">
                    {selectedCandidate.title} — {selectedCandidate.artist}
                  </p>
                )}
              </div>

              {/* SEQUENTIAL CHECKPOINTS */}
              <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-2.5 text-left text-xs">
                {enrichmentCheckpoints.map((cp, idx) => (
                  <div key={idx} className="flex items-center gap-3">
                    <div
                      className={`flex h-5 w-5 items-center justify-center rounded-full border transition-all ${
                        cp.done
                          ? 'border-emerald-500 bg-emerald-500 text-slate-950'
                          : 'border-slate-700 bg-slate-800 text-slate-500'
                      }`}
                    >
                      {cp.done ? <Check className="h-3 w-3 stroke-[3]" /> : <span className="text-[10px]">{idx + 1}</span>}
                    </div>
                    <span className={cp.done ? 'font-bold text-white' : 'text-slate-400'}>
                      {cp.text}
                    </span>
                  </div>
                ))}
              </div>
            </motion.div>
          )}

          {/* STEP 4: VERIFICATION & LYRICS / ARTWORK INSPECTOR */}
          {step === 4 && result && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="space-y-6"
            >
              {/* SUMMARY HEADER */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-400">
                    <ShieldCheck className="h-6 w-6" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-black text-emerald-400">
                        {result.confidenceScore}% Verified Canonical Match
                      </span>
                    </div>
                    <p className="text-xs text-slate-300">
                      Multi-Source Consensus: <span className="font-semibold text-white">{result.sourceSummary}</span>
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    className="text-xs text-slate-400 hover:text-white underline font-semibold"
                  >
                    Change Selected Candidate
                  </button>
                </div>
              </div>

              {/* SECTION A: STUDIO ARTWORK INSPECTOR & THEME PREVIEW */}
              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-black uppercase tracking-wider text-slate-200 flex items-center gap-1.5">
                    <ImageIcon className="h-4 w-4 text-rose-400" />
                    <span>Studio Artwork & Theme Palette Manager</span>
                  </span>

                  <button
                    type="button"
                    onClick={handleToggleThemePreview}
                    disabled={!result.artwork?.url}
                    className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition-all shadow-md active:scale-95 ${
                      isPreviewingTheme
                        ? 'border-orange-400 bg-orange-500 text-slate-950 font-extrabold shadow-orange-500/20'
                        : 'border-slate-700 bg-slate-800/80 text-slate-200 hover:border-slate-600 hover:text-white'
                    }`}
                  >
                    <Palette className="h-3.5 w-3.5" />
                    <span>{isPreviewingTheme ? 'Theme Preview Active' : 'Preview Theme Glow'}</span>
                  </button>
                </div>

                {/* SIDE-BY-SIDE ARTWORK COMPARISON */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 flex flex-col items-center text-center space-y-2">
                    <span className="text-[11px] font-bold text-slate-400">Current Artwork</span>
                    <img
                      src={track.coverArt || 'https://picsum.photos/seed/placeholder/300/300'}
                      alt="Current"
                      className="h-36 w-36 rounded-xl object-cover border border-slate-700/60 shadow-lg"
                    />
                    <span className="text-[10px] font-mono text-slate-500 truncate max-w-full">
                      {track.source.toUpperCase()}
                    </span>
                  </div>

                  <div className="rounded-xl border border-orange-500/40 bg-orange-500/5 p-3 flex flex-col items-center text-center space-y-2">
                    <span className="text-[11px] font-bold text-orange-400 flex items-center gap-1">
                      <Sparkles className="h-3.5 w-3.5" /> Enriched 1400×1400 Studio Master
                    </span>
                    <img
                      src={result.artwork?.url || 'https://picsum.photos/seed/placeholder/300/300'}
                      alt="Enriched Studio Master"
                      className="h-36 w-36 rounded-xl object-cover border border-orange-500/30 shadow-2xl"
                    />
                    <span className="text-[10px] font-mono text-slate-300 truncate max-w-full">
                      {result.artwork?.source || 'Apple Music CDN'}
                    </span>
                  </div>
                </div>

                {/* EXTRACTED ARTWORK ALTERNATIVES GALLERY */}
                {result.artwork?.alternatives && result.artwork.alternatives.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-slate-800">
                    <span className="text-[11px] font-bold text-slate-300">
                      Alternative Resolution Sources (Click to Switch):
                    </span>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {result.artwork.alternatives.map((alt, idx) => {
                        const isSelected = result.artwork?.url === alt.url;
                        return (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => handleSelectArtworkOption(alt.url, alt.source, alt.dimensions)}
                            className={`flex flex-col items-center p-2 rounded-xl border text-left transition-all ${
                              isSelected
                                ? 'border-orange-500 bg-orange-500/20 text-white'
                                : 'border-slate-800 bg-slate-900/50 hover:border-slate-700 text-slate-300'
                            }`}
                          >
                            <img
                              src={alt.url}
                              alt={alt.label}
                              className="h-14 w-14 rounded-lg object-cover border border-slate-700 mb-1"
                            />
                            <span className="text-[10px] font-bold line-clamp-1">{alt.label}</span>
                            <span className="text-[9px] font-mono text-slate-400">{alt.dimensions}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* SECTION B: LIVE KARAOKE LYRICS SCRUB PREVIEW */}
              {result.lyrics && (
                <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800">
                    <div className="flex items-center gap-2">
                      <Music className="h-4 w-4 text-emerald-400" />
                      <span className="text-xs font-black uppercase tracking-wider text-slate-200">
                        Synchronized Karaoke Lyrics Sheet
                      </span>
                      <span className="rounded-full bg-emerald-500/10 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-bold text-emerald-400">
                        {calibratedLyricsLines.length} Synced Lines ({result.lyrics.source})
                      </span>
                    </div>

                    {/* TIMING CALIBRATION NUDGE */}
                    <div className="flex items-center gap-1.5 text-xs">
                      <span className="text-[11px] font-bold text-slate-400 flex items-center gap-1">
                        <Clock className="h-3 w-3 text-orange-400" /> Sync Nudge:
                      </span>
                      <div className="flex items-center rounded-xl bg-slate-950 border border-slate-800 p-0.5">
                        <button
                          type="button"
                          onClick={() => setLyricsCalibrationOffset((prev) => prev - 0.5)}
                          className="rounded-lg px-2 py-1 text-[10px] font-bold text-slate-300 hover:bg-slate-800 hover:text-white"
                        >
                          -0.5s
                        </button>
                        <button
                          type="button"
                          onClick={() => setLyricsCalibrationOffset(0)}
                          className={`rounded-lg px-2 py-1 text-[10px] font-bold ${
                            lyricsCalibrationOffset === 0 ? 'text-slate-500' : 'text-orange-400 font-extrabold'
                          }`}
                        >
                          {lyricsCalibrationOffset === 0
                            ? 'Reset'
                            : `${lyricsCalibrationOffset > 0 ? '+' : ''}${lyricsCalibrationOffset.toFixed(1)}s`}
                        </button>
                        <button
                          type="button"
                          onClick={() => setLyricsCalibrationOffset((prev) => prev + 0.5)}
                          className="rounded-lg px-2 py-1 text-[10px] font-bold text-slate-300 hover:bg-slate-800 hover:text-white"
                        >
                          +0.5s
                        </button>
                      </div>
                    </div>
                  </div>

                  <p className="text-[11px] text-slate-400">
                    Click any lyric line below to scrub the audio player to that exact timestamp to verify synchronization.
                  </p>

                  <div className="max-h-56 overflow-y-auto space-y-1.5 p-2 rounded-xl bg-slate-950/80 border border-slate-800/80 scrollbar-spotify">
                    {calibratedLyricsLines.length > 0 ? (
                      calibratedLyricsLines.map((line, idx) => {
                        const isActive = idx === activeScrubIndex;
                        return (
                          <div
                            key={`${line.timeMs}-${idx}`}
                            onClick={() => handleScrubSeek(line.timeMs, idx)}
                            className={`cursor-pointer flex items-center justify-between rounded-xl px-3 py-2 text-left transition-all ${
                              isActive
                                ? 'bg-orange-500/20 border border-orange-500/40 text-white font-black scale-[1.01]'
                                : 'hover:bg-slate-900 text-slate-300'
                            }`}
                          >
                            <span className="text-xs">{line.text}</span>
                            <span className="text-[10px] font-mono text-slate-500 shrink-0 ml-2">
                              {Math.floor(line.timeMs / 60000)}:
                              {Math.floor((line.timeMs % 60000) / 1000)
                                .toString()
                                .padStart(2, '0')}
                            </span>
                          </div>
                        );
                      })
                    ) : (
                      <div className="p-4 text-center text-xs text-slate-400">
                        {result.lyrics.plainLyrics ? (
                          <pre className="whitespace-pre-wrap font-sans text-xs text-slate-300">
                            {result.lyrics.plainLyrics}
                          </pre>
                        ) : (
                          'No lyrics returned for this query.'
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* SECTION C: ACOUSTIC PROFILE */}
              {result.acoustics && (
                <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-3">
                  <span className="text-xs font-black uppercase tracking-wider text-slate-200 flex items-center gap-1.5">
                    <Activity className="h-4 w-4 text-orange-400" />
                    <span>Acoustic Metrics & Harmonics</span>
                  </span>
                  <div className="grid grid-cols-3 gap-3">
                    {result.acoustics.bpm && (
                      <div className="rounded-xl bg-slate-950 p-3 border border-slate-800">
                        <span className="text-[10px] font-semibold text-slate-400 block">Tempo (BPM)</span>
                        <span className="text-sm font-black text-white">{result.acoustics.bpm} BPM</span>
                      </div>
                    )}
                    {result.acoustics.musicalKey && (
                      <div className="rounded-xl bg-slate-950 p-3 border border-slate-800">
                        <span className="text-[10px] font-semibold text-slate-400 block">Musical Key</span>
                        <span className="text-sm font-black text-white">{result.acoustics.musicalKey}</span>
                      </div>
                    )}
                    {typeof result.acoustics.energy === 'number' && (
                      <div className="rounded-xl bg-slate-950 p-3 border border-slate-800">
                        <span className="text-[10px] font-semibold text-slate-400 block">Energy</span>
                        <span className="text-sm font-black text-white">{result.acoustics.energy}%</span>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </motion.div>
          )}

          {/* STEP 5: SELECTIVE COMMIT & DIFF REVIEW */}
          {step === 5 && result && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="space-y-6"
            >
              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-4">
                <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                  <div className="flex items-center gap-2">
                    <Sliders className="h-4 w-4 text-orange-400" />
                    <span className="text-xs font-black uppercase tracking-wider text-slate-200">
                      Selective Field Commit & Diff
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const allSelected = Object.values(selectedFields).every(Boolean);
                      const next: Record<string, boolean> = {};
                      Object.keys(selectedFields).forEach((k) => (next[k] = !allSelected));
                      setSelectedFields(next);
                    }}
                    className="text-[11px] font-bold text-orange-400 hover:text-orange-300"
                  >
                    Toggle All Fields
                  </button>
                </div>

                <p className="text-xs text-slate-300">
                  Select which enriched properties you would like to apply to this track:
                </p>

                {/* DIFF TABLE */}
                <div className="space-y-2.5 text-xs">
                  {/* Title Diff */}
                  {result.metadata?.title && (
                    <div
                      onClick={() => toggleField('title')}
                      className={`cursor-pointer rounded-xl border p-3 flex items-center justify-between gap-3 transition-all ${
                        selectedFields.title ? 'border-orange-500/50 bg-orange-500/5' : 'border-slate-800 bg-slate-950/40 opacity-60'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={selectedFields.title}
                          onChange={() => {}}
                          className="h-4 w-4 rounded accent-orange-500 cursor-pointer"
                        />
                        <div>
                          <span className="font-bold text-slate-400 block text-[10px] uppercase">Song Title</span>
                          <span className="font-bold text-white text-xs">{result.metadata.title}</span>
                        </div>
                      </div>
                      <span className="text-[11px] text-slate-500 line-through truncate max-w-[180px]">
                        {track.title}
                      </span>
                    </div>
                  )}

                  {/* Artist Diff */}
                  {result.metadata?.artist && (
                    <div
                      onClick={() => toggleField('artist')}
                      className={`cursor-pointer rounded-xl border p-3 flex items-center justify-between gap-3 transition-all ${
                        selectedFields.artist ? 'border-orange-500/50 bg-orange-500/5' : 'border-slate-800 bg-slate-950/40 opacity-60'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={selectedFields.artist}
                          onChange={() => {}}
                          className="h-4 w-4 rounded accent-orange-500 cursor-pointer"
                        />
                        <div>
                          <span className="font-bold text-slate-400 block text-[10px] uppercase">Artist</span>
                          <span className="font-bold text-white text-xs">{result.metadata.artist}</span>
                        </div>
                      </div>
                      <span className="text-[11px] text-slate-500 line-through truncate max-w-[180px]">
                        {track.artist}
                      </span>
                    </div>
                  )}

                  {/* Album Diff */}
                  {result.metadata?.album && (
                    <div
                      onClick={() => toggleField('album')}
                      className={`cursor-pointer rounded-xl border p-3 flex items-center justify-between gap-3 transition-all ${
                        selectedFields.album ? 'border-orange-500/50 bg-orange-500/5' : 'border-slate-800 bg-slate-950/40 opacity-60'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={selectedFields.album}
                          onChange={() => {}}
                          className="h-4 w-4 rounded accent-orange-500 cursor-pointer"
                        />
                        <div>
                          <span className="font-bold text-slate-400 block text-[10px] uppercase">Album</span>
                          <span className="font-bold text-white text-xs">{result.metadata.album}</span>
                        </div>
                      </div>
                      <span className="text-[11px] text-slate-500 line-through truncate max-w-[180px]">
                        {track.album || 'Unknown'}
                      </span>
                    </div>
                  )}

                  {/* Year & Genre */}
                  {(result.metadata?.year || result.metadata?.genre) && (
                    <div className="grid grid-cols-2 gap-2">
                      {result.metadata?.year && (
                        <div
                          onClick={() => toggleField('year')}
                          className={`cursor-pointer rounded-xl border p-3 flex items-center gap-2.5 transition-all ${
                            selectedFields.year ? 'border-orange-500/50 bg-orange-500/5' : 'border-slate-800 bg-slate-950/40 opacity-60'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={selectedFields.year}
                            onChange={() => {}}
                            className="h-4 w-4 rounded accent-orange-500 cursor-pointer"
                          />
                          <div>
                            <span className="font-bold text-slate-400 block text-[10px] uppercase">Release Year</span>
                            <span className="font-bold text-white text-xs">{result.metadata.year}</span>
                          </div>
                        </div>
                      )}

                      {result.metadata?.genre && (
                        <div
                          onClick={() => toggleField('genre')}
                          className={`cursor-pointer rounded-xl border p-3 flex items-center gap-2.5 transition-all ${
                            selectedFields.genre ? 'border-orange-500/50 bg-orange-500/5' : 'border-slate-800 bg-slate-950/40 opacity-60'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={selectedFields.genre}
                            onChange={() => {}}
                            className="h-4 w-4 rounded accent-orange-500 cursor-pointer"
                          />
                          <div>
                            <span className="font-bold text-slate-400 block text-[10px] uppercase">Genre</span>
                            <span className="font-bold text-white text-xs">{result.metadata.genre}</span>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Artwork Checkbox */}
                  {result.artwork?.url && (
                    <div
                      onClick={() => toggleField('artwork')}
                      className={`cursor-pointer rounded-xl border p-3 flex items-center justify-between gap-3 transition-all ${
                        selectedFields.artwork ? 'border-orange-500/50 bg-orange-500/5' : 'border-slate-800 bg-slate-950/40 opacity-60'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={selectedFields.artwork}
                          onChange={() => {}}
                          className="h-4 w-4 rounded accent-orange-500 cursor-pointer"
                        />
                        <img src={result.artwork.url} alt="Target Artwork" className="h-9 w-9 rounded-lg object-cover" />
                        <div>
                          <span className="font-bold text-slate-400 block text-[10px] uppercase">Cover Artwork</span>
                          <span className="font-bold text-white text-xs">
                            {result.artwork.dimensions || '1400×1400'} Studio Master
                          </span>
                        </div>
                      </div>
                      <span className="text-[11px] text-slate-400">{result.artwork.source}</span>
                    </div>
                  )}

                  {/* Synced Lyrics Checkbox */}
                  {result.lyrics && (
                    <div
                      onClick={() => toggleField('lyrics')}
                      className={`cursor-pointer rounded-xl border p-3 flex items-center justify-between gap-3 transition-all ${
                        selectedFields.lyrics ? 'border-orange-500/50 bg-orange-500/5' : 'border-slate-800 bg-slate-950/40 opacity-60'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={selectedFields.lyrics}
                          onChange={() => {}}
                          className="h-4 w-4 rounded accent-orange-500 cursor-pointer"
                        />
                        <div>
                          <span className="font-bold text-slate-400 block text-[10px] uppercase">Karaoke Lyrics</span>
                          <span className="font-bold text-white text-xs">
                            {calibratedLyricsLines.length} Timestamp-Synced Lines (.lrc)
                          </span>
                        </div>
                      </div>
                      <span className="text-[11px] text-slate-400">{result.lyrics.source}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* DISK SYNC NOTICE IF DESKTOP MODE */}
              {(track.filePath || track.source === 'local_dir') && (
                <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-300 flex items-center gap-3">
                  <Layers className="h-5 w-5 shrink-0 text-rose-400" />
                  <span>
                    <strong>Physical Disk Sync:</strong> These updates will be written directly into the audio file
                    (ID3v2 tags & embedded artwork) on your device storage.
                  </span>
                </div>
              )}
            </motion.div>
          )}
        </div>

        {/* MODAL FOOTER ACTIONS */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 px-6 py-4 bg-slate-900/60 shrink-0">
          <div>
            {step > 1 && step !== 3 && (
              <button
                type="button"
                onClick={() => setStep((prev) => Math.max(1, prev - 1) as WizardStep)}
                className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 px-4 py-2 text-xs font-bold text-slate-300 hover:text-white"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Back</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleClose}
              className="rounded-xl border border-slate-800 bg-slate-900 px-4 py-2 text-xs font-bold text-slate-400 hover:text-white"
            >
              Cancel
            </button>

            {step === 1 && (
              <button
                type="button"
                onClick={handleSearchCandidates}
                disabled={!typedLyrics.trim() && !track.title}
                className="flex items-center gap-2 rounded-2xl bg-gradient-to-r from-orange-500 via-rose-500 to-pink-500 px-6 py-2.5 text-xs font-extrabold text-white shadow-lg shadow-orange-500/25 hover:opacity-95 active:scale-95 transition-all disabled:opacity-40"
              >
                <Sparkles className="h-4 w-4 stroke-[2.5]" />
                <span>Search Candidates</span>
              </button>
            )}

            {step === 4 && (
              <button
                type="button"
                onClick={() => setStep(5)}
                className="flex items-center gap-2 rounded-2xl bg-gradient-to-r from-orange-500 via-rose-500 to-pink-500 px-6 py-2.5 text-xs font-extrabold text-white shadow-lg shadow-orange-500/25 hover:opacity-95 active:scale-95 transition-all"
              >
                <span>Proceed to Selective Apply</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            )}

            {step === 5 && (
              <button
                type="button"
                onClick={handleApplyUpdates}
                disabled={selectedCount === 0 || isCommitting}
                className="flex items-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 px-6 py-2.5 text-xs font-extrabold text-slate-950 shadow-lg shadow-emerald-500/25 hover:opacity-95 active:scale-95 transition-all disabled:opacity-40"
              >
                <Check className="h-4 w-4 stroke-[3]" />
                <span>{isCommitting ? 'Writing Tags...' : `Apply & Save (${selectedCount} fields)`}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </Dialog>
  );
}

export function SmartSongAssistantModal() {
  const [
    {
      isSongAssistantModalOpen,
      songAssistantTargetTrack,
      currentTrack,
    },
    actions,
  ] = usePlayerStore((s) => ({
    isSongAssistantModalOpen: s.isSongAssistantModalOpen,
    songAssistantTargetTrack: s.songAssistantTargetTrack,
    currentTrack: s.currentTrack,
  }));

  const track = songAssistantTargetTrack || currentTrack;

  if (!isSongAssistantModalOpen || !track) return null;

  return (
    <SmartSongAssistantModalContent
      key={`${track.id}-${isSongAssistantModalOpen}`}
      track={track}
      onClose={() => actions.closeSongAssistant()}
    />
  );
}
