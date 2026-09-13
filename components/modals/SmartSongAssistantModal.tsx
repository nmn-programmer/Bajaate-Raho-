'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { motion } from 'motion/react';
import { usePlayerStore, useCurrentTime } from '@/lib/store/playerStore';
import { Track, SyncedLyricLine } from '@/types/audio';
import { Dialog } from '@/components/ui/Dialog';
import { parseLrcLyrics } from '@/lib/audio/tagParser';
import { extractArtworkColors, applyThemeVariablesToDocument, DynamicThemeColors } from '@/lib/audio/colorExtractor';
import { audioEngine } from '@/lib/audio/audioEngine';
import { audioStorage } from '@/lib/storage/indexedDb';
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
  RotateCcw,
  Palette,
  Clock,
  ShieldCheck,
  AlertTriangle,
  Volume2,
  Upload,
  Link as LinkIcon,
  Globe,
} from 'lucide-react';

interface AssistantResult {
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
  };
}

interface ModalContentProps {
  track: Track;
  onClose: () => void;
}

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

  // Stages: 'configure' | 'diff'
  const [stage, setStage] = useState<'configure' | 'diff'>('configure');

  // Query Option Checkboxes
  const [options, setOptions] = useState({
    extractMetadata: true,
    extractArtwork: true,
    extractLyrics: true,
    extractAcoustics: true,
  });

  // Optional inputs & Identification Strategy Mode
  const [userInputLyrics, setUserInputLyrics] = useState('');
  const [useSnippetAnalysis, setUseSnippetAnalysis] = useState(false);
  const [identificationMode, setIdentificationMode] = useState<'auto' | 'lyric-first' | 'instrumental'>('auto');

  // Execution state
  const [isLoading, setIsLoading] = useState(false);
  const [loadingStepText, setLoadingStepText] = useState('Resolving track details...');
  const [result, setResult] = useState<AssistantResult | null>(null);

  // Field selection toggles in Diff view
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

  // Theme preview state
  const [isPreviewingTheme, setIsPreviewingTheme] = useState(false);
  const originalColorsRef = useRef<DynamicThemeColors>(dynamicColors);

  // Lyrics calibration nudge (in seconds)
  const [lyricsCalibrationOffset, setLyricsCalibrationOffset] = useState<number>(0);

  // Manual scrub line fallback
  const [manualScrubIndex, setManualScrubIndex] = useState<number>(-1);

  // Custom thumbnail URL / local file upload state
  const [customImageUrl, setCustomImageUrl] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Handler to select an artwork alternative
  const handleSelectArtworkOption = (altUrl: string, altSource: string, altDimensions: string) => {
    setResult((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        artwork: {
          url: altUrl,
          source: altSource,
          dimensions: altDimensions,
          alternatives: prev.artwork?.alternatives,
        },
      };
    });
    setSelectedFields((prev) => ({ ...prev, artwork: true }));
    notify.success('Thumbnail Selected', `Switched thumbnail source to ${altSource}`);
    if (isPreviewingTheme) {
      extractArtworkColors(altUrl).then(applyThemeVariablesToDocument).catch(() => {});
    }
  };

  // Handler to set custom image URL
  const handleApplyCustomImageUrl = () => {
    if (!customImageUrl.trim()) return;
    const url = customImageUrl.trim();
    setResult((prev) => {
      const existingAlts = prev?.artwork?.alternatives || [];
      const updatedAlts = [
        ...existingAlts,
        { url, source: 'Custom Image URL', dimensions: 'Custom Link', label: 'Custom Image Link' },
      ];
      return {
        ...(prev || {
          success: true,
          trackId: track.id,
          confidenceScore: 90,
          sourceSummary: 'Custom Upload',
        }),
        artwork: {
          url,
          source: 'Custom Image URL',
          dimensions: 'Custom Link',
          alternatives: updatedAlts,
        },
      };
    });
    setSelectedFields((prev) => ({ ...prev, artwork: true }));
    setCustomImageUrl('');
    notify.success('Custom Thumbnail Set', 'Updated song artwork from image link.');
    if (isPreviewingTheme) {
      extractArtworkColors(url).then(applyThemeVariablesToDocument).catch(() => {});
    }
  };

  // Handler for local file upload
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      notify.error('Invalid File', 'Please upload a valid image file (PNG, JPG, WEBP).');
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const dataUrl = event.target?.result as string;
      if (!dataUrl) return;

      setResult((prev) => {
        const existingAlts = prev?.artwork?.alternatives || [];
        const updatedAlts = [
          ...existingAlts,
          {
            url: dataUrl,
            source: `Uploaded (${file.name})`,
            dimensions: 'Local File',
            label: `Uploaded File (${file.name})`,
          },
        ];
        return {
          ...(prev || {
            success: true,
            trackId: track.id,
            confidenceScore: 95,
            sourceSummary: 'Local File Upload',
          }),
          artwork: {
            url: dataUrl,
            source: `Uploaded (${file.name})`,
            dimensions: `${(file.size / 1024).toFixed(0)}KB`,
            alternatives: updatedAlts,
          },
        };
      });
      setSelectedFields((prev) => ({ ...prev, artwork: true }));
      notify.success('Thumbnail Uploaded', `Applied ${file.name} as song thumbnail.`);
      if (isPreviewingTheme) {
        extractArtworkColors(dataUrl).then(applyThemeVariablesToDocument).catch(() => {});
      }
    };
    reader.readAsDataURL(file);
  };

  // Restore theme on unmount / modal close
  useEffect(() => {
    const savedColors = originalColorsRef.current;
    return () => {
      if (savedColors) {
        applyThemeVariablesToDocument(savedColors);
      }
    };
  }, []);

  const handleClose = () => {
    if (isPreviewingTheme && originalColorsRef.current) {
      applyThemeVariablesToDocument(originalColorsRef.current);
      setIsPreviewingTheme(false);
    }
    onClose();
  };

  // Run the Smart Assistant API
  const handleExecuteAssistant = async () => {
    if (
      !options.extractMetadata &&
      !options.extractArtwork &&
      !options.extractLyrics &&
      !options.extractAcoustics
    ) {
      notify.warning('Select At Least One Item', 'Choose metadata, artwork, lyrics, or acoustics.');
      return;
    }

    setIsLoading(true);

    try {
      // 1. Pillar 5: Check IndexedDB Cache First
      if (track.fingerprint) {
        setLoadingStepText('Checking local IndexedDB fingerprint cache...');
        const cached = await audioStorage.findCachedIdentification(track.fingerprint, track.duration || 180);
        if (cached) {
          const cachedResult: AssistantResult = {
            success: true,
            trackId: track.id,
            confidenceScore: cached.confidence || 98,
            sourceSummary: `⚡ Instant Fingerprint Cache Hit (0ms) — Verified via ${cached.verifiedSource || 'Local Vault'}`,
            metadata: {
              title: cached.title,
              artist: cached.artist,
              album: cached.album,
              year: cached.year,
              genre: cached.genre,
            },
            acoustics: {
              bpm: cached.bpm,
              musicalKey: cached.musicalKey,
              energy: cached.energy,
            },
            artwork: cached.coverArtUrl
              ? {
                  url: cached.coverArtUrl,
                  previewUrl: cached.coverArtUrl,
                  source: 'Apple Music Studio Master (Cached)',
                  dimensions: '1400×1400',
                }
              : undefined,
            lyrics: cached.lrcLyrics
              ? {
                  syncedLyrics: cached.lrcLyrics,
                  plainLyrics: cached.lrcLyrics.replace(/\[\d{2}:\d{2}\.\d{2}\]/g, ''),
                  source: 'LRCLIB Synchronized Vault',
                }
              : undefined,
          };

          setResult(cachedResult);
          setSelectedFields({
            title: Boolean(cached.title && cached.title !== track.title),
            artist: Boolean(cached.artist && cached.artist !== track.artist),
            album: Boolean(cached.album && cached.album !== track.album),
            year: Boolean(cached.year && cached.year !== track.year),
            genre: Boolean(cached.genre && cached.genre !== track.genre),
            artwork: Boolean(cached.coverArtUrl && cached.coverArtUrl !== track.coverArt),
            lyrics: Boolean(cached.lrcLyrics),
            bpm: Boolean(cached.bpm && cached.bpm !== track.bpm),
            musicalKey: Boolean(cached.musicalKey && cached.musicalKey !== track.musicalKey),
            energy: Boolean(cached.energy && cached.energy !== track.energy),
          });

          setStage('diff');
          notify.success('Instant Fingerprint Match', `Found canonical metadata for "${cached.title}" in local vault (0ms).`);
          setIsLoading(false);
          return;
        }
      }

      // 2. Pillars 1, 2, 3: Extract acoustic profile with 80Hz/10kHz DSP filters, HPSS separation, and Chromaprint
      let acousticProfile: {
        snippets: Array<{ label: string; timestampSec: number; base64Audio: string; energyRms: number }>;
        vocalOnsetEstimateSec: number;
        detectedBpm: number;
        durationSec: number;
        fingerprint?: string;
        fingerprintHash?: string;
        acoustIdMatch?: { matched: boolean; title?: string; artist?: string; album?: string; score?: number };
        hpssMetrics?: { hprRatio: number; transientDensity: number };
      } | null = null;

      if (useSnippetAnalysis || options.extractAcoustics || options.extractMetadata) {
        setLoadingStepText('Running 80Hz/10kHz DSP filters & HPSS Harmonic-Percussive Source Separation...');
        try {
          acousticProfile = await audioEngine.extractMultiPointAcousticProfile(track.url, 4);

          // Re-check cache if new fingerprint was generated
          if (acousticProfile.fingerprint) {
            const cached = await audioStorage.findCachedIdentification(
              acousticProfile.fingerprint,
              track.duration || acousticProfile.durationSec
            );
            if (cached) {
              const cachedResult: AssistantResult = {
                success: true,
                trackId: track.id,
                confidenceScore: cached.confidence || 98,
                sourceSummary: `⚡ Instant Fingerprint Cache Hit (0ms) — Verified via ${cached.verifiedSource || 'Local Vault'}`,
                metadata: {
                  title: cached.title,
                  artist: cached.artist,
                  album: cached.album,
                  year: cached.year,
                  genre: cached.genre,
                },
                acoustics: {
                  bpm: cached.bpm,
                  musicalKey: cached.musicalKey,
                  energy: cached.energy,
                },
                artwork: cached.coverArtUrl
                  ? {
                      url: cached.coverArtUrl,
                      previewUrl: cached.coverArtUrl,
                      source: 'Apple Music Studio Master (Cached)',
                      dimensions: '1400×1400',
                    }
                  : undefined,
                lyrics: cached.lrcLyrics
                  ? {
                      syncedLyrics: cached.lrcLyrics,
                      plainLyrics: cached.lrcLyrics.replace(/\[\d{2}:\d{2}\.\d{2}\]/g, ''),
                      source: 'LRCLIB Synchronized Vault',
                    }
                  : undefined,
              };

              setResult(cachedResult);
              setSelectedFields({
                title: Boolean(cached.title && cached.title !== track.title),
                artist: Boolean(cached.artist && cached.artist !== track.artist),
                album: Boolean(cached.album && cached.album !== track.album),
                year: Boolean(cached.year && cached.year !== track.year),
                genre: Boolean(cached.genre && cached.genre !== track.genre),
                artwork: Boolean(cached.coverArtUrl && cached.coverArtUrl !== track.coverArt),
                lyrics: Boolean(cached.lrcLyrics),
                bpm: Boolean(cached.bpm && cached.bpm !== track.bpm),
                musicalKey: Boolean(cached.musicalKey && cached.musicalKey !== track.musicalKey),
                energy: Boolean(cached.energy && cached.energy !== track.energy),
              });

              setStage('diff');
              notify.success('Instant Fingerprint Match', `Found canonical metadata for "${cached.title}" in local vault (0ms).`);
              setIsLoading(false);
              return;
            }
          }
        } catch (dspErr) {
          console.warn('Acoustic profile extraction error in modal:', dspErr);
        }
      }

      if (identificationMode === 'lyric-first') {
        setLoadingStepText('Searching YouTube by opening lyrics & fetching official Closed Captions...');
      } else if (identificationMode === 'instrumental') {
        setLoadingStepText('Running Chromaprint WASM & HPSS instrumental acoustic profiling...');
      } else if (options.extractMetadata) {
        setLoadingStepText('Cross-referencing YouTube Closed Captions, LRCLIB & Google Search Grounding...');
      } else if (options.extractArtwork) {
        setLoadingStepText('Querying Apple Music / iTunes Studio CDN for 1400x1400 cover art...');
      } else if (options.extractLyrics) {
        setLoadingStepText('Connecting to YouTube CC & LRCLIB for line-by-line synchronized lyrics...');
      }

      // Sanitize cover art: avoid sending massive base64 strings (> 50KB) over HTTP API
      const sanitizedCoverArt =
        track.coverArt && track.coverArt.startsWith('http')
          ? track.coverArt
          : undefined;

      // Sanitize acoustic snippets to prevent exceeding Vercel 4.5MB payload limit
      const sanitizedSnippets = acousticProfile?.snippets
        ? acousticProfile.snippets.slice(0, 2).map((s) => ({
            label: s.label,
            timestampSec: s.timestampSec,
            base64Audio: s.base64Audio && s.base64Audio.length < 700000 ? s.base64Audio : '',
            energyRms: s.energyRms,
          })).filter((s) => Boolean(s.base64Audio))
        : undefined;

      let response = await fetch('/api/ai/song-assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          trackId: track.id,
          currentTitle: track.title,
          currentArtist: track.artist,
          currentAlbum: track.album,
          youtubeId: track.youtubeId || (track.id.startsWith('yt_') ? track.id.replace('yt_', '') : undefined),
          currentCoverArt: sanitizedCoverArt,
          sourceUrl: track.sourceUrl,
          identificationMode,
          options,
          userInputLyrics: userInputLyrics.trim() || undefined,
          audioSnippetBase64: useSnippetAnalysis ? 'active_playback_context' : undefined,
          multiPointSnippets: sanitizedSnippets,
          hpssMetrics: acousticProfile?.hpssMetrics,
          fingerprint: acousticProfile?.fingerprint || track.fingerprint,
          acoustIdMatch: acousticProfile?.acoustIdMatch,
          duration: track.duration || acousticProfile?.durationSec,
          keyConfig: apiKeyConfig,
        }),
      });

      // Gracefully recover from 413 Payload Too Large with lightweight metadata lookup
      if (response.status === 413) {
        console.warn('Payload exceeded server limit (413). Retrying with lightweight metadata request...');
        setLoadingStepText('Audio payload large — fallback to Apple Music & Google Search Grounding...');
        response = await fetch('/api/ai/song-assistant', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            trackId: track.id,
            currentTitle: track.title,
            currentArtist: track.artist,
            currentAlbum: track.album,
            youtubeId: track.youtubeId || (track.id.startsWith('yt_') ? track.id.replace('yt_', '') : undefined),
            identificationMode,
            options,
            userInputLyrics: userInputLyrics.trim() || undefined,
            fingerprint: acousticProfile?.fingerprint || track.fingerprint,
            duration: track.duration || acousticProfile?.durationSec,
            keyConfig: apiKeyConfig,
          }),
        });
      }

      if (!response.ok) {
        const errorText = await response.text().catch(() => 'Server error');
        let errorMsg = `Assistant request failed (${response.status})`;
        try {
          const errJson = JSON.parse(errorText);
          if (errJson.error) errorMsg = errJson.error;
        } catch {
          if (errorText.length < 150) errorMsg = errorText;
        }
        throw new Error(errorMsg);
      }

      const data: AssistantResult = await response.json();

      if (!data.success) {
        throw new Error((data as any)?.error || 'Assistant failed to analyze track.');
      }

      setResult(data);
      setLyricsCalibrationOffset(0);

      // Auto-select checkboxes for returned fields only
      setSelectedFields({
        title: Boolean(data.metadata?.title && data.metadata.title !== track.title),
        artist: Boolean(data.metadata?.artist && data.metadata.artist !== track.artist),
        album: Boolean(data.metadata?.album && data.metadata.album !== track.album),
        year: Boolean(data.metadata?.year && data.metadata.year !== track.year),
        genre: Boolean(data.metadata?.genre && data.metadata.genre !== track.genre),
        artwork: Boolean(data.artwork?.url && data.artwork.url !== track.coverArt),
        lyrics: Boolean(data.lyrics?.syncedLyrics || data.lyrics?.plainLyrics),
        bpm: Boolean(data.acoustics?.bpm && data.acoustics.bpm !== track.bpm),
        musicalKey: Boolean(data.acoustics?.musicalKey && data.acoustics.musicalKey !== track.musicalKey),
        energy: Boolean(data.acoustics?.energy && data.acoustics.energy !== track.energy),
      });

      setStage('diff');
    } catch (err: any) {
      console.error('Smart Song Assistant error:', err);
      notify.error('Analysis Incomplete', err?.message || 'Failed to query assistant APIs.');
    } finally {
      setIsLoading(false);
    }
  };

  // Dynamic Theme Palette Preview Toggle
  const handleToggleThemePreview = async () => {
    if (!result?.artwork?.url) return;

    if (isPreviewingTheme) {
      // Revert to original
      if (originalColorsRef.current) {
        applyThemeVariablesToDocument(originalColorsRef.current);
      }
      setIsPreviewingTheme(false);
      notify.info('Theme Reset', 'Restored previous interface ambient palette.');
    } else {
      // Extract vibrant colors from the 1400x1400 artwork
      try {
        const previewColors = await extractArtworkColors(result.artwork.url);
        applyThemeVariablesToDocument(previewColors);
        setIsPreviewingTheme(true);
        notify.success('Theme Preview Active', 'Background glowing with new studio artwork palette.');
      } catch (err) {
        console.warn('Theme preview extraction error:', err);
      }
    }
  };

  // Calibrate synced lyrics by nudging seconds
  const rawSyncedLyrics = result?.lyrics?.syncedLyrics;
  const calibratedLyricsLines: SyncedLyricLine[] = useMemo(() => {
    if (!rawSyncedLyrics) return [];
    const baseLines = parseLrcLyrics(rawSyncedLyrics);
    if (lyricsCalibrationOffset === 0) return baseLines;

    const offsetMs = lyricsCalibrationOffset * 1000;
    return baseLines.map((line) => ({
      ...line,
      timeMs: Math.max(0, line.timeMs + offsetMs),
    }));
  }, [rawSyncedLyrics, lyricsCalibrationOffset]);

  // Format calibrated lines back to .lrc string
  const calibratedLrcString = useMemo(() => {
    if (calibratedLyricsLines.length === 0) return rawSyncedLyrics;
    return calibratedLyricsLines
      .map((line) => {
        const totalSec = Math.floor(line.timeMs / 1000);
        const min = Math.floor(totalSec / 60)
          .toString()
          .padStart(2, '0');
        const sec = (totalSec % 60).toString().padStart(2, '0');
        const cs = Math.floor((line.timeMs % 1000) / 10)
          .toString()
          .padStart(2, '0');
        return `[${min}:${sec}.${cs}]${line.text}`;
      })
      .join('\n');
  }, [calibratedLyricsLines, rawSyncedLyrics]);

  // Derive the active scrub line index directly during render
  const activeScrubIndex = useMemo(() => {
    if (stage !== 'diff' || currentTrack?.id !== track.id || calibratedLyricsLines.length === 0) {
      return manualScrubIndex;
    }
    const curMs = currentTime * 1000;
    let matchedIdx = -1;
    for (let i = 0; i < calibratedLyricsLines.length; i++) {
      if (calibratedLyricsLines[i].timeMs <= curMs) {
        matchedIdx = i;
      } else {
        break;
      }
    }
    return matchedIdx !== -1 ? matchedIdx : manualScrubIndex;
  }, [stage, currentTrack?.id, track.id, calibratedLyricsLines, currentTime, manualScrubIndex]);

  // Live scrub seek
  const handleScrubSeek = (timeMs: number, idx: number) => {
    setManualScrubIndex(idx);
    const targetSeconds = timeMs / 1000;

    // If track is already playing, seek to timestamp
    if (currentTrack?.id === track.id) {
      actions.seekTo(targetSeconds);
      if (!isPlaying) {
        actions.togglePlayPause();
      }
    } else {
      // Start track and seek
      actions.playTrack(track);
      setTimeout(() => actions.seekTo(targetSeconds), 300);
    }
    notify.info(
      'Karaoke Scrub Seek',
      `Jumped to ${Math.floor(targetSeconds / 60)}:${Math.floor(targetSeconds % 60)
        .toString()
        .padStart(2, '0')}`
    );
  };

  // Apply selected updates to store
  const handleApplyUpdates = async () => {
    if (!result) return;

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
    if (selectedFields.bpm && typeof result.acoustics?.bpm === 'number') {
      updates.bpm = result.acoustics.bpm;
    }
    if (selectedFields.musicalKey && result.acoustics?.musicalKey) {
      updates.musicalKey = result.acoustics.musicalKey;
    }
    if (selectedFields.energy && typeof result.acoustics?.energy === 'number') {
      updates.energy = result.acoustics.energy;
    }
    if (selectedFields.lyrics && (calibratedLrcString || result.lyrics?.syncedLyrics)) {
      updates.lrcLyrics = calibratedLrcString || result.lyrics?.syncedLyrics;
      updates.parsedLyrics = calibratedLyricsLines;
    }

    updates.aiConfidence = result.confidenceScore;

    await actions.applySongAssistantUpdates(track.id, updates);

    // Save to IndexedDB Fingerprint Cache (Pillar 5)
    try {
      const finalTitle = updates.title || track.title;
      const finalArtist = updates.artist || track.artist;
      const fp = track.fingerprint || `hash_${track.id}_${Math.round(track.duration || 180)}`;
      await audioStorage.cacheSongIdentification({
        fingerprintHash: fp.slice(0, 32),
        fingerprint: fp,
        durationSec: track.duration || 180,
        title: finalTitle,
        artist: finalArtist,
        album: updates.album || track.album,
        year: updates.year || track.year,
        genre: updates.genre || track.genre,
        bpm: updates.bpm || track.bpm,
        energy: updates.energy || track.energy,
        musicalKey: updates.musicalKey || track.musicalKey,
        lrcLyrics: updates.lrcLyrics || track.lrcLyrics,
        coverArtUrl: updates.coverArt || track.coverArt,
        verifiedSource: result.sourceSummary || 'Smart Identifier Assistant',
        confidence: result.confidenceScore || 95,
        timestamp: Date.now(),
      });
    } catch (cacheErr) {
      console.warn('Cache write warning:', cacheErr);
    }
  };

  const toggleField = (field: string) => {
    setSelectedFields((prev) => ({ ...prev, [field]: !prev[field] }));
  };

  const selectedCount = Object.values(selectedFields).filter(Boolean).length;
  const isLowConfidence = result ? result.confidenceScore < 70 : false;

  return (
    <Dialog
      isOpen={true}
      onClose={onClose}
      ariaLabel="Smart Identifier AI Discography & Lyrics Engine"
      showCloseButton={false}
      className="p-0 max-w-4xl max-h-[92vh] rounded-3xl border-slate-800/90 bg-slate-900/95 shadow-2xl shadow-orange-500/10 overflow-hidden flex flex-col"
    >
      <div className="relative flex flex-col w-full h-full overflow-hidden text-slate-100">
        {/* MODAL HEADER */}
        <div className="flex items-center justify-between border-b border-slate-800/80 px-5 py-4 bg-slate-950/60 shrink-0">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-orange-500 to-rose-500 text-slate-950 shadow-lg shadow-orange-500/25">
              <Sparkles className="h-5 w-5 fill-slate-950" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-black tracking-tight text-white">
                  Smart Identifier
                </h2>
                <span className="rounded-full border border-orange-500/40 bg-orange-500/10 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-orange-400">
                  AI Discography & Lyrics Engine
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Studio Artwork (1400px) • LRC Karaoke Sync • Grounded Metadata • Acoustic DSP
              </p>
            </div>
          </div>

          <button
            onClick={handleClose}
            className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-800 bg-slate-900 text-slate-400 hover:text-white hover:border-slate-700 transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* MODAL BODY (Scrollable) */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6 scrollbar-spotify">
          {/* TRACK IDENTITY SUMMARY BAR */}
          <div className="flex items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-950/40 p-3.5">
            <div className="flex items-center gap-3.5 min-w-0">
              <img
                src={track.coverArt}
                alt={track.title}
                className="h-12 w-12 rounded-xl object-cover border border-slate-800 shrink-0 shadow-md"
              />
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-white truncate">{track.title}</h3>
                  <span className="text-[10px] font-mono uppercase text-slate-400 bg-slate-800 px-1.5 py-0.5 rounded">
                    {track.format}
                  </span>
                </div>
                <p className="text-xs text-slate-400 truncate">
                  {track.artist} {track.album ? `• ${track.album}` : ''}
                </p>
              </div>
            </div>

            {stage === 'diff' && result && (
              <button
                onClick={() => setStage('configure')}
                className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/90 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:text-white hover:border-slate-700 transition-all shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5 text-orange-400" />
                <span>Back to Search</span>
              </button>
            )}
          </div>

          {/* STAGE 1: CONFIGURE & SEARCH */}
          {stage === 'configure' && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              className="space-y-6"
            >
              {/* SELECTIVE ENRICHMENT CHECKBOX CARDS */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-2.5">
                  Select Data Domains to Query & Update
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Option 1: Metadata */}
                  <div
                    onClick={() =>
                      setOptions((prev) => ({ ...prev, extractMetadata: !prev.extractMetadata }))
                    }
                    className={`cursor-pointer flex items-start gap-3 rounded-2xl border p-3.5 transition-all ${
                      options.extractMetadata
                        ? 'border-orange-500/50 bg-orange-500/10 shadow-md shadow-orange-500/5'
                        : 'border-slate-800/80 bg-slate-950/30 hover:border-slate-700'
                    }`}
                  >
                    <div
                      className={`mt-0.5 flex h-5 w-5 items-center justify-center rounded-lg border transition-colors ${
                        options.extractMetadata
                          ? 'border-orange-500 bg-orange-500 text-slate-950'
                          : 'border-slate-700 bg-slate-800'
                      }`}
                    >
                      {options.extractMetadata && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                    </div>
                    <div>
                      <div className="flex items-center gap-1.5 text-sm font-bold text-white">
                        <FileText className="h-4 w-4 text-orange-400" />
                        <span>Canonical Metadata</span>
                      </div>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Resolves official Title, primary Artist, official Album, Year, and Genre via Gemini Google Search Grounding.
                      </p>
                    </div>
                  </div>

                  {/* Option 2: Studio Artwork */}
                  <div
                    onClick={() =>
                      setOptions((prev) => ({ ...prev, extractArtwork: !prev.extractArtwork }))
                    }
                    className={`cursor-pointer flex items-start gap-3 rounded-2xl border p-3.5 transition-all ${
                      options.extractArtwork
                        ? 'border-rose-500/50 bg-rose-500/10 shadow-md shadow-rose-500/5'
                        : 'border-slate-800/80 bg-slate-950/30 hover:border-slate-700'
                    }`}
                  >
                    <div
                      className={`mt-0.5 flex h-5 w-5 items-center justify-center rounded-lg border transition-colors ${
                        options.extractArtwork
                          ? 'border-rose-500 bg-rose-500 text-white'
                          : 'border-slate-700 bg-slate-800'
                      }`}
                    >
                      {options.extractArtwork && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                    </div>
                    <div>
                      <div className="flex items-center gap-1.5 text-sm font-bold text-white">
                        <ImageIcon className="h-4 w-4 text-rose-400" />
                        <span>Studio Master Artwork</span>
                      </div>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Direct query to Apple Music / iTunes CDN for 1400x1400 high-resolution official album covers.
                      </p>
                    </div>
                  </div>

                  {/* Option 3: Synchronized Lyrics */}
                  <div
                    onClick={() =>
                      setOptions((prev) => ({ ...prev, extractLyrics: !prev.extractLyrics }))
                    }
                    className={`cursor-pointer flex items-start gap-3 rounded-2xl border p-3.5 transition-all ${
                      options.extractLyrics
                        ? 'border-emerald-500/50 bg-emerald-500/10 shadow-md shadow-emerald-500/5'
                        : 'border-slate-800/80 bg-slate-950/30 hover:border-slate-700'
                    }`}
                  >
                    <div
                      className={`mt-0.5 flex h-5 w-5 items-center justify-center rounded-lg border transition-colors ${
                        options.extractLyrics
                          ? 'border-emerald-500 bg-emerald-500 text-slate-950'
                          : 'border-slate-700 bg-slate-800'
                      }`}
                    >
                      {options.extractLyrics && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                    </div>
                    <div>
                      <div className="flex items-center gap-1.5 text-sm font-bold text-white">
                        <Music className="h-4 w-4 text-emerald-400" />
                        <span>Synchronized Lyrics (.lrc)</span>
                      </div>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Fetches line-by-line synced karaoke timestamps from LRCLIB community database (with Gemini AI fallback).
                      </p>
                    </div>
                  </div>

                  {/* Option 4: Acoustic Key & BPM */}
                  <div
                    onClick={() =>
                      setOptions((prev) => ({ ...prev, extractAcoustics: !prev.extractAcoustics }))
                    }
                    className={`cursor-pointer flex items-start gap-3 rounded-2xl border p-3.5 transition-all ${
                      options.extractAcoustics
                        ? 'border-cyan-500/50 bg-cyan-500/10 shadow-md shadow-cyan-500/5'
                        : 'border-slate-800/80 bg-slate-950/30 hover:border-slate-700'
                    }`}
                  >
                    <div
                      className={`mt-0.5 flex h-5 w-5 items-center justify-center rounded-lg border transition-colors ${
                        options.extractAcoustics
                          ? 'border-cyan-500 bg-cyan-500 text-slate-950'
                          : 'border-slate-700 bg-slate-800'
                      }`}
                    >
                      {options.extractAcoustics && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                    </div>
                    <div>
                      <div className="flex items-center gap-1.5 text-sm font-bold text-white">
                        <Activity className="h-4 w-4 text-cyan-400" />
                        <span>Acoustic Key & BPM</span>
                      </div>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Detects musical key signature (e.g. C# Minor), BPM tempo rate, and estimated energy rating (0-100).
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* IDENTIFICATION STRATEGY & SEARCH MODE SELECTOR */}
              <div className="rounded-2xl border border-slate-800/80 bg-slate-950/40 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                    <Sparkles className="h-4 w-4 text-orange-400" />
                    <span>Identification Strategy Mode</span>
                  </label>
                  <span className="text-[10px] text-slate-400">Select target analysis engine</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {/* Auto Mode */}
                  <button
                    type="button"
                    onClick={() => setIdentificationMode('auto')}
                    className={`flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition-all ${
                      identificationMode === 'auto'
                        ? 'border-orange-500 bg-orange-500/10 shadow-md shadow-orange-500/10 ring-1 ring-orange-500/50'
                        : 'border-slate-800/80 bg-slate-900/40 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                      <Sparkles className="h-3.5 w-3.5 text-orange-400 shrink-0" />
                      <span>Auto Smart Detect</span>
                    </div>
                    <p className="text-[10px] text-slate-400 leading-tight">
                      Hybrid AI pipeline auto-detects vocals vs instrumental acoustic features.
                    </p>
                  </button>

                  {/* Lyric-First Mode */}
                  <button
                    type="button"
                    onClick={() => setIdentificationMode('lyric-first')}
                    className={`flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition-all ${
                      identificationMode === 'lyric-first'
                        ? 'border-emerald-500 bg-emerald-500/10 shadow-md shadow-emerald-500/10 ring-1 ring-emerald-500/50'
                        : 'border-slate-800/80 bg-slate-900/40 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                      <Globe className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                      <span>Lyric-First Search</span>
                    </div>
                    <p className="text-[10px] text-slate-400 leading-tight">
                      Searches YouTube by verbatim opening lyrics & extracts YouTube Closed Captions (CC).
                    </p>
                  </button>

                  {/* Instrumental Mode */}
                  <button
                    type="button"
                    onClick={() => setIdentificationMode('instrumental')}
                    className={`flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition-all ${
                      identificationMode === 'instrumental'
                        ? 'border-cyan-500 bg-cyan-500/10 shadow-md shadow-cyan-500/10 ring-1 ring-cyan-500/50'
                        : 'border-slate-800/80 bg-slate-900/40 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                      <Activity className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
                      <span>Instrumental & OST</span>
                    </div>
                    <p className="text-[10px] text-slate-400 leading-tight">
                      Spectral & Chromaprint WASM fingerprinting for non-lyrical / OST audio.
                    </p>
                  </button>
                </div>
              </div>

              {/* CONTEXT CLUES & PHONETIC SEARCH (OPTIONAL) */}
              <div className="rounded-2xl border border-slate-800/80 bg-slate-950/40 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                    <Search className="h-3.5 w-3.5 text-orange-400" />
                    <span>Phonetic Hints or Remembered Lyrics (Optional)</span>
                  </label>
                  <span className="text-[10px] text-slate-500">Helps identify mislabeled tracks</span>
                </div>
                <input
                  type="text"
                  placeholder='e.g. "I wanna dance with somebody with somebody who loves me" or Hindi catchphrase'
                  value={userInputLyrics}
                  onChange={(e) => setUserInputLyrics(e.target.value)}
                  className="w-full rounded-xl bg-slate-900 border border-slate-800 px-3.5 py-2.5 text-xs text-white placeholder-slate-500 focus:border-orange-500 focus:outline-none transition-colors"
                />

                {/* 5-POINT ACOUSTIC IDENTIFICATION ENGINE CONTROLS */}
                <div className="pt-2 border-t border-slate-800/60 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Volume2 className="h-4 w-4 text-orange-400" />
                      <div>
                        <span className="text-xs font-bold text-slate-200">
                          HPSS Vocal Stems & Chromaprint WASM Fingerprint
                        </span>
                        <p className="text-[11px] text-slate-400">
                          Extracts 3 harmonic slices (Intro, Chorus, Climax) with 80Hz/10kHz DSP & median-filtered HPSS vocal separation
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setUseSnippetAnalysis((prev) => !prev)}
                      className={`rounded-full px-3.5 py-1 text-[11px] font-bold border transition-all shrink-0 ${
                        useSnippetAnalysis
                          ? 'border-orange-500 bg-orange-500 text-slate-950 shadow-md shadow-orange-500/25'
                          : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {useSnippetAnalysis ? 'HPSS Active' : 'Off'}
                    </button>
                  </div>

                  {/* 5 PILLAR ARCHITECTURE HUD */}
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 pt-1">
                    <div className="rounded-xl border border-purple-500/20 bg-purple-500/5 px-2.5 py-1.5 text-center">
                      <p className="text-[9px] font-black uppercase tracking-wider text-purple-400">Pillar 1</p>
                      <p className="text-[10px] font-bold text-slate-200">AcoustID WASM</p>
                    </div>
                    <div className="rounded-xl border border-indigo-500/20 bg-indigo-500/5 px-2.5 py-1.5 text-center">
                      <p className="text-[9px] font-black uppercase tracking-wider text-indigo-400">Pillar 2</p>
                      <p className="text-[10px] font-bold text-slate-200">HPSS Separation</p>
                    </div>
                    <div className="rounded-xl border border-cyan-500/20 bg-cyan-500/5 px-2.5 py-1.5 text-center">
                      <p className="text-[9px] font-black uppercase tracking-wider text-cyan-400">Pillar 3</p>
                      <p className="text-[10px] font-bold text-slate-200">DSP Filter Chain</p>
                    </div>
                    <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 px-2.5 py-1.5 text-center">
                      <p className="text-[9px] font-black uppercase tracking-wider text-emerald-400">Pillar 4</p>
                      <p className="text-[10px] font-bold text-slate-200">Hybrid AI Verification</p>
                    </div>
                    <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 px-2.5 py-1.5 text-center col-span-2 sm:col-span-1">
                      <p className="text-[9px] font-black uppercase tracking-wider text-amber-400">Pillar 5</p>
                      <p className="text-[10px] font-bold text-slate-200">IndexedDB Vault</p>
                    </div>
                  </div>
                </div>
              </div>

              {/* ACTION FOOTER */}
              <div className="flex items-center justify-between pt-2">
                <p className="text-xs text-slate-500">
                  Zero extra API keys needed: free public LRCLIB + Apple Music CDN + Gemini Flash.
                </p>

                <button
                  onClick={handleExecuteAssistant}
                  disabled={isLoading}
                  className="flex items-center gap-2 rounded-2xl bg-gradient-to-r from-orange-500 via-rose-500 to-pink-500 px-6 py-3 text-sm font-extrabold text-white shadow-xl shadow-orange-500/25 hover:opacity-95 active:scale-95 transition-all disabled:opacity-50"
                >
                  <Sparkles className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
                  <span>{isLoading ? 'Analyzing Track...' : 'Search & Analyze'}</span>
                </button>
              </div>

              {/* LOADING OVERLAY STATE */}
              {isLoading && (
                <div className="rounded-2xl border border-orange-500/30 bg-orange-500/5 p-4 flex items-center gap-3.5 animate-pulse">
                  <div className="h-5 w-5 rounded-full border-2 border-orange-400 border-t-transparent animate-spin shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-orange-400">{loadingStepText}</p>
                    <p className="text-[11px] text-slate-400">
                      Querying LRCLIB, Apple Music iTunes Search, and Google Discography...
                    </p>
                  </div>
                </div>
              )}
            </motion.div>
          )}

          {/* STAGE 2: INTERACTIVE DIFF & PICK CARDS */}
          {stage === 'diff' && result && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              className="space-y-6"
            >
              {/* CONFIDENCE BADGE & SOURCE INDICATOR */}
              <div
                className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 ${
                  isLowConfidence
                    ? 'border-amber-500/40 bg-amber-500/10'
                    : 'border-emerald-500/40 bg-emerald-500/10'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div
                    className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                      isLowConfidence
                        ? 'bg-amber-500/20 text-amber-400'
                        : 'bg-emerald-500/20 text-emerald-400'
                    }`}
                  >
                    {isLowConfidence ? (
                      <AlertTriangle className="h-5 w-5" />
                    ) : (
                      <ShieldCheck className="h-5 w-5" />
                    )}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-sm font-black ${
                          isLowConfidence ? 'text-amber-400' : 'text-emerald-400'
                        }`}
                      >
                        {result.confidenceScore}% Confidence Match
                      </span>
                      {isLowConfidence && (
                        <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                          Verification Recommended
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-300">
                      Verified via <span className="font-semibold text-white">{result.sourceSummary}</span>
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <span className="font-medium">
                    {selectedCount} of {Object.keys(selectedFields).length} fields selected
                  </span>
                </div>
              </div>

              {/* SECTION A: SONG THUMBNAIL & STUDIO ARTWORK MANAGER */}
              <div
                className={`rounded-2xl border p-4 space-y-4 ${
                  isLowConfidence ? 'border-amber-500/30 bg-slate-950/60' : 'border-slate-800 bg-slate-950/60'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedFields.artwork}
                        onChange={() => toggleField('artwork')}
                        className="h-4 w-4 rounded accent-orange-500 cursor-pointer"
                      />
                      <span className="text-xs font-black uppercase tracking-wider text-slate-200 flex items-center gap-1.5">
                        <ImageIcon className="h-4 w-4 text-rose-400" />
                        <span>Song Thumbnail & Studio Artwork</span>
                      </span>
                    </label>
                    <span className="rounded-full border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[10px] font-bold text-rose-400">
                      {result.artwork?.dimensions || 'Custom'}
                    </span>
                  </div>

                  {/* THEME PALETTE PREVIEW TOGGLE */}
                  <button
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

                {/* COMPARISON CARDS */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Left: Current Song Thumbnail */}
                  <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 flex flex-col items-center text-center space-y-2">
                    <span className="text-[11px] font-bold text-slate-400">Current Song Artwork</span>
                    <img
                      src={track.coverArt || 'https://picsum.photos/seed/placeholder/300/300'}
                      alt="Current"
                      className="h-36 w-36 rounded-xl object-cover border border-slate-700/60 shadow-lg"
                    />
                    <span className="text-[10px] font-mono text-slate-500 truncate max-w-full">
                      {track.source.toUpperCase()} Source
                    </span>
                  </div>

                  {/* Right: Selected Target Thumbnail */}
                  <div
                    className={`rounded-xl border p-3 flex flex-col items-center text-center space-y-2 relative overflow-hidden transition-all ${
                      selectedFields.artwork
                        ? 'border-orange-500/60 bg-orange-500/5 shadow-lg shadow-orange-500/10'
                        : 'border-slate-800 bg-slate-900/40 opacity-60'
                    }`}
                  >
                    <div className="flex items-center gap-1 text-[11px] font-bold text-orange-400">
                      <Sparkles className="h-3 w-3" />
                      <span>Selected Target Thumbnail</span>
                    </div>
                    <img
                      src={result.artwork?.url || track.coverArt || 'https://picsum.photos/seed/placeholder/300/300'}
                      alt="Selected Target Thumbnail"
                      className="h-36 w-36 rounded-xl object-cover border border-orange-500/30 shadow-2xl"
                    />
                    <span className="text-[10px] font-mono text-slate-300 truncate max-w-full">
                      {result.artwork?.source || 'Selected Thumbnail'}
                    </span>
                  </div>
                </div>

                {/* THUMBNAIL ALTERNATIVES GALLERY */}
                {result.artwork?.alternatives && result.artwork.alternatives.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-slate-800/80">
                    <span className="text-[11px] font-bold text-slate-300 flex items-center gap-1.5">
                      <ImageIcon className="h-3.5 w-3.5 text-orange-400" />
                      <span>Extracted Thumbnail Options (Click to Select):</span>
                    </span>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {result.artwork.alternatives.map((alt, idx) => {
                        const isSelected = result.artwork?.url === alt.url;
                        return (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => handleSelectArtworkOption(alt.url, alt.source, alt.dimensions)}
                            className={`flex flex-col items-center p-2 rounded-xl border text-left transition-all ${
                              isSelected
                                ? 'border-orange-500 bg-orange-500/20 text-white shadow-md'
                                : 'border-slate-800 bg-slate-900/50 hover:border-slate-700 text-slate-300'
                            }`}
                          >
                            <img
                              src={alt.url}
                              alt={alt.label}
                              className="h-16 w-16 rounded-lg object-cover border border-slate-700 mb-1.5"
                            />
                            <span className="text-[10px] font-bold line-clamp-1 text-center w-full">
                              {alt.label}
                            </span>
                            <span className="text-[9px] font-mono text-slate-400">{alt.dimensions}</span>
                            {isSelected && (
                              <span className="mt-1 flex items-center gap-1 text-[9px] font-black text-orange-400 uppercase">
                                <Check className="h-2.5 w-2.5" /> Active
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* CUSTOM THUMBNAIL URL & FILE UPLOAD TOOLBAR */}
                <div className="space-y-2 pt-2 border-t border-slate-800/80">
                  <span className="text-[11px] font-bold text-slate-300 flex items-center gap-1.5">
                    <Upload className="h-3.5 w-3.5 text-rose-400" />
                    <span>Custom Image URL or Local File Upload:</span>
                  </span>

                  <div className="flex flex-col sm:flex-row items-center gap-2">
                    <div className="flex-1 flex items-center gap-2 w-full">
                      <input
                        type="url"
                        placeholder="Paste direct thumbnail image URL (e.g. https://...)"
                        value={customImageUrl}
                        onChange={(e) => setCustomImageUrl(e.target.value)}
                        className="flex-1 rounded-xl bg-slate-900 border border-slate-800 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-orange-500 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={handleApplyCustomImageUrl}
                        disabled={!customImageUrl.trim()}
                        className="shrink-0 rounded-xl bg-orange-500 hover:bg-orange-400 disabled:opacity-40 text-slate-950 font-extrabold px-3 py-2 text-xs transition-colors"
                      >
                        Apply URL
                      </button>
                    </div>

                    <div className="shrink-0 w-full sm:w-auto">
                      <input
                        type="file"
                        ref={fileInputRef}
                        accept="image/*"
                        onChange={handleFileUpload}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="w-full sm:w-auto flex items-center justify-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 font-bold px-3.5 py-2 text-xs transition-colors"
                      >
                        <Upload className="h-3.5 w-3.5" />
                        <span>Upload Image File</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* SECTION B: METADATA & ACOUSTICS DIFF ROWS */}
              <div
                className={`rounded-2xl border p-4 space-y-3 ${
                  isLowConfidence ? 'border-amber-500/30 bg-slate-950/60' : 'border-slate-800 bg-slate-950/60'
                }`}
              >
                <div className="flex items-center justify-between pb-2 border-b border-slate-800/80">
                  <div className="flex items-center gap-2">
                    <FileText className="h-4 w-4 text-orange-400" />
                    <span className="text-xs font-black uppercase tracking-wider text-slate-200">
                      Metadata & Acoustics Diff
                    </span>
                  </div>
                  <button
                    onClick={() => {
                      const allSelected = Object.values(selectedFields).every(Boolean);
                      const nextState: Record<string, boolean> = {};
                      Object.keys(selectedFields).forEach((k) => (nextState[k] = !allSelected));
                      setSelectedFields(nextState);
                    }}
                    className="text-[11px] font-bold text-orange-400 hover:text-orange-300"
                  >
                    Toggle All Fields
                  </button>
                </div>

                <div className="space-y-2 text-xs">
                  {/* Title Diff */}
                  {result.metadata?.title && (
                    <div
                      onClick={() => toggleField('title')}
                      className={`cursor-pointer flex items-center justify-between gap-3 rounded-xl p-2.5 transition-all ${
                        selectedFields.title
                          ? 'bg-slate-800/90 border border-slate-700'
                          : 'bg-slate-900/40 border border-transparent opacity-60'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={selectedFields.title}
                          onChange={() => {}}
                          className="h-4 w-4 rounded accent-orange-500"
                        />
                        <span className="w-20 font-bold text-slate-400 shrink-0">Title</span>
                        <div className="flex items-center gap-2 truncate">
                          <span className="text-slate-400 line-through truncate">{track.title}</span>
                          <ArrowRight className="h-3 w-3 text-slate-500 shrink-0" />
                          <span className="font-bold text-white truncate">{result.metadata.title}</span>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Artist Diff */}
                  {result.metadata?.artist && (
                    <div
                      onClick={() => toggleField('artist')}
                      className={`cursor-pointer flex items-center justify-between gap-3 rounded-xl p-2.5 transition-all ${
                        selectedFields.artist
                          ? 'bg-slate-800/90 border border-slate-700'
                          : 'bg-slate-900/40 border border-transparent opacity-60'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={selectedFields.artist}
                          onChange={() => {}}
                          className="h-4 w-4 rounded accent-orange-500"
                        />
                        <span className="w-20 font-bold text-slate-400 shrink-0">Artist</span>
                        <div className="flex items-center gap-2 truncate">
                          <span className="text-slate-400 line-through truncate">{track.artist}</span>
                          <ArrowRight className="h-3 w-3 text-slate-500 shrink-0" />
                          <span className="font-bold text-white truncate">{result.metadata.artist}</span>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Album Diff */}
                  {result.metadata?.album && (
                    <div
                      onClick={() => toggleField('album')}
                      className={`cursor-pointer flex items-center justify-between gap-3 rounded-xl p-2.5 transition-all ${
                        selectedFields.album
                          ? 'bg-slate-800/90 border border-slate-700'
                          : 'bg-slate-900/40 border border-transparent opacity-60'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={selectedFields.album}
                          onChange={() => {}}
                          className="h-4 w-4 rounded accent-orange-500"
                        />
                        <span className="w-20 font-bold text-slate-400 shrink-0">Album</span>
                        <div className="flex items-center gap-2 truncate">
                          <span className="text-slate-400 line-through truncate">
                            {track.album || '(None)'}
                          </span>
                          <ArrowRight className="h-3 w-3 text-slate-500 shrink-0" />
                          <span className="font-bold text-white truncate">{result.metadata.album}</span>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Year Diff */}
                  {result.metadata?.year && (
                    <div
                      onClick={() => toggleField('year')}
                      className={`cursor-pointer flex items-center justify-between gap-3 rounded-xl p-2.5 transition-all ${
                        selectedFields.year
                          ? 'bg-slate-800/90 border border-slate-700'
                          : 'bg-slate-900/40 border border-transparent opacity-60'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={selectedFields.year}
                          onChange={() => {}}
                          className="h-4 w-4 rounded accent-orange-500"
                        />
                        <span className="w-20 font-bold text-slate-400 shrink-0">Year</span>
                        <div className="flex items-center gap-2 truncate">
                          <span className="text-slate-400 line-through">{track.year || 'Unknown'}</span>
                          <ArrowRight className="h-3 w-3 text-slate-500 shrink-0" />
                          <span className="font-bold text-white">{result.metadata.year}</span>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Genre Diff */}
                  {result.metadata?.genre && (
                    <div
                      onClick={() => toggleField('genre')}
                      className={`cursor-pointer flex items-center justify-between gap-3 rounded-xl p-2.5 transition-all ${
                        selectedFields.genre
                          ? 'bg-slate-800/90 border border-slate-700'
                          : 'bg-slate-900/40 border border-transparent opacity-60'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={selectedFields.genre}
                          onChange={() => {}}
                          className="h-4 w-4 rounded accent-orange-500"
                        />
                        <span className="w-20 font-bold text-slate-400 shrink-0">Genre</span>
                        <div className="flex items-center gap-2 truncate">
                          <span className="text-slate-400 line-through">{track.genre || 'General'}</span>
                          <ArrowRight className="h-3 w-3 text-slate-500 shrink-0" />
                          <span className="font-bold text-white">{result.metadata.genre}</span>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Acoustics: BPM, Key & Energy */}
                  {result.acoustics && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-slate-800/60">
                      {result.acoustics.bpm && (
                        <div
                          onClick={() => toggleField('bpm')}
                          className={`cursor-pointer flex items-center gap-2 rounded-xl p-2 transition-all ${
                            selectedFields.bpm ? 'bg-slate-800/80 border border-slate-700' : 'opacity-60'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={selectedFields.bpm}
                            onChange={() => {}}
                            className="h-3.5 w-3.5 rounded accent-orange-500"
                          />
                          <div>
                            <span className="text-[10px] text-slate-400 block font-semibold">BPM</span>
                            <span className="font-bold text-white text-xs">{result.acoustics.bpm} BPM</span>
                          </div>
                        </div>
                      )}

                      {result.acoustics.musicalKey && (
                        <div
                          onClick={() => toggleField('musicalKey')}
                          className={`cursor-pointer flex items-center gap-2 rounded-xl p-2 transition-all ${
                            selectedFields.musicalKey ? 'bg-slate-800/80 border border-slate-700' : 'opacity-60'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={selectedFields.musicalKey}
                            onChange={() => {}}
                            className="h-3.5 w-3.5 rounded accent-orange-500"
                          />
                          <div>
                            <span className="text-[10px] text-slate-400 block font-semibold">Musical Key</span>
                            <span className="font-bold text-white text-xs">{result.acoustics.musicalKey}</span>
                          </div>
                        </div>
                      )}

                      {typeof result.acoustics.energy === 'number' && (
                        <div
                          onClick={() => toggleField('energy')}
                          className={`cursor-pointer flex items-center gap-2 rounded-xl p-2 transition-all ${
                            selectedFields.energy ? 'bg-slate-800/80 border border-slate-700' : 'opacity-60'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={selectedFields.energy}
                            onChange={() => {}}
                            className="h-3.5 w-3.5 rounded accent-orange-500"
                          />
                          <div>
                            <span className="text-[10px] text-slate-400 block font-semibold">Energy</span>
                            <span className="font-bold text-white text-xs">{result.acoustics.energy}%</span>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* SECTION C: LIVE KARAOKE LYRICS SCRUB PREVIEW */}
              {result.lyrics && (
                <div
                  className={`rounded-2xl border p-4 space-y-3 ${
                    isLowConfidence ? 'border-amber-500/30 bg-slate-950/60' : 'border-slate-800 bg-slate-950/60'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800/80">
                    <div className="flex items-center gap-2">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={selectedFields.lyrics}
                          onChange={() => toggleField('lyrics')}
                          className="h-4 w-4 rounded accent-orange-500 cursor-pointer"
                        />
                        <span className="text-xs font-black uppercase tracking-wider text-slate-200 flex items-center gap-1.5">
                          <Music className="h-3.5 w-3.5 text-emerald-400" />
                          <span>Live Karaoke Scrub Preview</span>
                        </span>
                      </label>
                      <span className="rounded-full bg-emerald-500/10 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-bold text-emerald-400">
                        {calibratedLyricsLines.length} Synced Lines
                      </span>
                    </div>

                    {/* TIMESTAMP CALIBRATION NUDGE */}
                    <div className="flex items-center gap-1.5 text-xs">
                      <span className="text-[11px] font-bold text-slate-400 flex items-center gap-1">
                        <Clock className="h-3 w-3 text-orange-400" /> Sync Nudge:
                      </span>
                      <div className="flex items-center rounded-xl bg-slate-900 border border-slate-800 p-0.5">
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
                            lyricsCalibrationOffset === 0
                              ? 'text-slate-500'
                              : 'text-orange-400 hover:bg-slate-800 font-extrabold'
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
                    Click any lyric line below to scrub the audio player directly to that exact timestamp to verify sync.
                  </p>

                  {/* Interactive Karaoke Scrub Box */}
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
                                ? 'bg-gradient-to-r from-orange-500/25 via-rose-500/20 to-pink-500/15 border border-orange-500/40 text-white font-black scale-[1.01] shadow-lg shadow-orange-500/10'
                                : 'hover:bg-slate-900 text-slate-300'
                            }`}
                          >
                            <span
                              className={`text-xs ${
                                isActive
                                  ? 'font-bold text-transparent bg-clip-text bg-gradient-to-r from-orange-300 to-rose-300 text-sm'
                                  : 'text-slate-300'
                              }`}
                            >
                              {line.text}
                            </span>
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
            </motion.div>
          )}
        </div>

        {/* MODAL FOOTER ACTIONS */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 px-5 py-4 bg-slate-950/80 shrink-0">
          <button
            onClick={handleClose}
            className="rounded-2xl border border-slate-800 bg-slate-900/90 px-4 py-2.5 text-xs font-bold text-slate-300 hover:text-white hover:border-slate-700 transition-colors"
          >
            Cancel
          </button>

          {stage === 'diff' && result && (
            <div className="flex items-center gap-3">
              <span className="text-xs text-slate-400 hidden sm:inline">
                {selectedCount} field{selectedCount === 1 ? '' : 's'} will be committed
              </span>
              <button
                onClick={handleApplyUpdates}
                disabled={selectedCount === 0}
                className="flex items-center gap-2 rounded-2xl bg-gradient-to-r from-orange-500 via-rose-500 to-pink-500 px-6 py-2.5 text-xs font-extrabold text-white shadow-xl shadow-orange-500/25 hover:opacity-95 active:scale-95 transition-all disabled:opacity-40"
              >
                <Check className="h-4 w-4 stroke-[3]" />
                <span>Apply Selected Updates ({selectedCount})</span>
              </button>
            </div>
          )}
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
