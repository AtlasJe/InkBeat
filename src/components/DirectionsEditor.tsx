import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Circle,
  ClipboardCopy,
  ClipboardPaste,
  CopyPlus,
  Download,
  FlipHorizontal2,
  Magnet,
  Pause,
  PenTool,
  Play,
  Redo2,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Undo2,
  Volume2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { AudioEngine } from '../lib/audioEngine';
import { formatTime } from '../lib/format';
import { localizeDirectionName, useLanguage } from '../lib/i18n';
import { InkTrailEngine } from '../lib/inkTrail';
import {
  DIRECTIONS,
  normalizeFlickEvents,
  normalizeStretchDuration,
  vectorToDirection,
  type BgDimZone,
  type DirectionIndex,
  type FlickKind,
  type FlickNote,
  type LevelAmbientEffect,
  type LevelDifficulty,
  type LevelPaperTint,
  type LevelRecord,
  type PenChangeZone,
  type PenConfig,
  type VideoFileRecord,
  type VideoOnlyZone,
} from '../types/game';
import {
  LevelCustomizationModal,
  type LevelCustomizationPatch,
} from './LevelCustomizationModal';
import { LevelCustomizePanel } from './LevelCustomizePanel';

interface DirectionsEditorProps {
  level: LevelRecord;
  audioData: ArrayBuffer;
  initialPeaks?: number[];
  theme?: 'desk' | 'classic';
  activePenConfig?: PenConfig;
  onSave: (updated: LevelRecord, updatedVideo?: VideoFileRecord | null) => Promise<void>;
  onExport?: (updated: LevelRecord) => Promise<void>;
  onTestPlay: (updated: LevelRecord) => Promise<void>;
  onBack: () => void;
}

const COMPASS_GRID: Array<DirectionIndex | null> = [
  7, 0, 1,
  6, null, 2,
  5, 4, 3,
];

export function DirectionsEditor({
  level,
  audioData,
  initialPeaks,
  theme = 'classic',
  activePenConfig,
  onSave,
  onExport,
  onTestPlay,
  onBack,
}: DirectionsEditorProps) {
  const isDesk = theme === 'desk';
  const { lang, tr } = useLanguage();
  const isDeskRef = useRef(isDesk);
  isDeskRef.current = isDesk;
  const [title, setTitle] = useState(level.title);
  const [songArtist, setSongArtist] = useState<string | undefined>(level.songArtist);
  const [author, setAuthor] = useState<string | undefined>(level.author);
  const [difficulty, setDifficulty] = useState<LevelDifficulty>(level.difficulty ?? 'normal');
  const [coverImage, setCoverImage] = useState<string | undefined>(level.coverImage);
  const [hasBackgroundVideo, setHasBackgroundVideo] = useState(Boolean(level.hasBackgroundVideo));
  const [videoFileName, setVideoFileName] = useState<string | undefined>(level.videoFileName);
  const [videoOpacity, setVideoOpacity] = useState<number>(level.videoOpacity ?? 42);
  const [videoMuted, setVideoMuted] = useState<boolean>(level.videoMuted ?? true);
  const [suggestedPen, setSuggestedPen] = useState<PenConfig | undefined>(level.suggestedPen);
  const [suggestedPenLabel, setSuggestedPenLabel] = useState<string | undefined>(
    level.suggestedPenLabel
  );
  const [ambientEffect, setAmbientEffect] = useState<LevelAmbientEffect>(
    level.ambientEffect ?? 'none'
  );
  const [ambientIntensity, setAmbientIntensity] = useState<number>(
    level.ambientIntensity ?? 35
  );
  const [paperTint, setPaperTint] = useState<LevelPaperTint>(level.paperTint ?? 'default');
  const [subtleVignette, setSubtleVignette] = useState<boolean>(
    Boolean(level.subtleVignette)
  );
  const [subtleBeatPulse, setSubtleBeatPulse] = useState<boolean>(
    Boolean(level.subtleBeatPulse)
  );
  const [leadInSec, setLeadInSec] = useState<number>(
    typeof level.leadInSec === 'number' && level.leadInSec >= 1
      ? Math.min(5, Math.round(level.leadInSec))
      : 2
  );
  const [bgDimZones, setBgDimZones] = useState<BgDimZone[]>(
    () => (Array.isArray(level.bgDimZones) ? level.bgDimZones : [])
  );
  const [penChangeZones, setPenChangeZones] = useState<PenChangeZone[]>(
    () => (Array.isArray(level.penChangeZones) ? level.penChangeZones : [])
  );
  const [videoOnlyZones, setVideoOnlyZones] = useState<VideoOnlyZone[]>(
    () => (Array.isArray(level.videoOnlyZones) ? level.videoOnlyZones : [])
  );
  const [minimalPlayUi, setMinimalPlayUi] = useState<boolean>(Boolean(level.minimalPlayUi));
  const [showCustomizeModal, setShowCustomizeModal] = useState(false);
  const [editorMode, setEditorMode] = useState<'chart' | 'visual'>('chart');
  const [selectedVisualId, setSelectedVisualId] = useState<string | null>(null);

  const [bpm, setBpm] = useState(level.bpm || 120);
  const [snapDivisor, setSnapDivisor] = useState<0 | 1 | 2 | 4>(2);
  const [events, setEvents] = useState<FlickNote[]>(() =>
    normalizeFlickEvents(level.directionEvents)
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [insertKind, setInsertKind] = useState<FlickKind>('flick');
  const [insertStretchSec, setInsertStretchSec] = useState<number>(0.9);
  const [timelineCursor, setTimelineCursor] = useState<'crosshair' | 'grab' | 'grabbing' | 'ew-resize'>('crosshair');
  const [playbackRate, setPlaybackRate] = useState<0.5 | 0.75 | 1>(1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(level.duration);
  const [peaks, setPeaks] = useState<number[]>(initialPeaks ?? []);
  const [pxPerSec, setPxPerSec] = useState(110);
  const [liveRecordMode, setLiveRecordMode] = useState(false);
  const [metronomeEnabled, setMetronomeEnabled] = useState(false);
  const [previewNoteClicks, setPreviewNoteClicks] = useState(true);
  const [compassStepMode, setCompassStepMode] = useState<'grid' | 'beat' | 'stay'>('grid');
  const [copiedPattern, setCopiedPattern] = useState<
    Array<{ offset: number; direction: DirectionIndex; kind?: FlickKind; durationSec?: number }>
  >([]);
  const [historyFlags, setHistoryFlags] = useState({ canUndo: false, canRedo: false });
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  const audioRef = useRef<AudioEngine | null>(null);
  const timelineCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const timelineScrollRef = useRef<HTMLDivElement | null>(null);
  const overviewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const overviewDraggingRef = useRef(false);
  const padCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const inkRef = useRef(new InkTrailEngine());

  const eventsRef = useRef(events);
  eventsRef.current = events;
  const metronomeRef = useRef(metronomeEnabled);
  metronomeRef.current = metronomeEnabled;
  const previewNoteClicksRef = useRef(previewNoteClicks);
  previewNoteClicksRef.current = previewNoteClicks;
  const bpmRef = useRef(bpm);
  bpmRef.current = bpm;
  const insertKindRef = useRef(insertKind);
  insertKindRef.current = insertKind;
  const insertStretchSecRef = useRef(insertStretchSec);
  insertStretchSecRef.current = insertStretchSec;
  const editorModeRef = useRef(editorMode);
  editorModeRef.current = editorMode;
  const selectedVisualIdRef = useRef(selectedVisualId);
  selectedVisualIdRef.current = selectedVisualId;
  const bgDimZonesRef = useRef(bgDimZones);
  bgDimZonesRef.current = bgDimZones;
  const penChangeZonesRef = useRef(penChangeZones);
  penChangeZonesRef.current = penChangeZones;
  const videoOnlyZonesRef = useRef(videoOnlyZones);
  videoOnlyZonesRef.current = videoOnlyZones;
  const currentTimeRef = useRef(0);
  const timeLabelRef = useRef<HTMLSpanElement | null>(null);
  const lastUiSyncMsRef = useRef(0);
  const lastTimelineSigRef = useRef('');
  const lastOverviewSigRef = useRef('');
  const drawFrameRef = useRef<() => void>(() => {});
  const lastMetronomeBeatRef = useRef(-1);
  const prevPlayTimeRef = useRef(0);
  const keyActionsRef = useRef<{
    togglePlay: () => void;
    save: () => void;
    deleteSelected: () => void;
    duplicateSelected: () => void;
    seekBy: (delta: number) => void;
    nudgeSelected: (delta: number) => void;
    setKind: (kind: FlickKind) => void;
  }>({
    togglePlay: () => {},
    save: () => {},
    deleteSelected: () => {},
    duplicateSelected: () => {},
    seekBy: () => {},
    nudgeSelected: () => {},
    setKind: () => {},
  });

  useEffect(() => {
    lastTimelineSigRef.current = '';
    lastOverviewSigRef.current = '';
  }, [events, bgDimZones, penChangeZones, videoOnlyZones, peaks, editorMode, selectedId, selectedVisualId, pxPerSec, bpm, snapDivisor, duration]);

  const historyRef = useRef<{ past: FlickNote[][]; future: FlickNote[][] }>({
    past: [],
    future: [],
  });

  // Drag state on timeline
  const dragStateRef = useRef<{
    kind:
      | 'scrub'
      | 'move-flick'
      | 'resize-stretch'
      | 'visual-dim-move'
      | 'visual-dim-start'
      | 'visual-dim-end'
      | 'visual-video-move'
      | 'visual-video-start'
      | 'visual-video-end'
      | 'visual-pen-move';
    eventId?: string;
    visualId?: string;
    initialMouseX: number;
    initialTime: number;
    initialEndTime?: number;
    initialDuration?: number;
    snapshotBeforeDrag?: FlickNote[];
  } | null>(null);

  // Live pad gesture tracking (supports flick swipe, hold-still catch, drag-around catch stream, and stretch duration)
  const livePadRef = useRef<{
    isDown: boolean;
    downX: number;
    downY: number;
    curX: number;
    curY: number;
    downTime: number;
    downMs: number;
    movedPastSwipe: boolean;
    mode: 'pending' | 'flick' | 'catch-stream' | 'stretch';
    sectorDir: DirectionIndex | null;
    lastCatchSector: DirectionIndex | null;
    lastCatchMs: number;
    holdTimerId: number | null;
  }>({
    isDown: false,
    downX: 0,
    downY: 0,
    curX: 0,
    curY: 0,
    downTime: 0,
    downMs: 0,
    movedPastSwipe: false,
    mode: 'pending',
    sectorDir: null,
    lastCatchSector: null,
    lastCatchMs: 0,
    holdTimerId: null,
  });

  const syncHistoryFlags = useCallback(() => {
    setHistoryFlags({
      canUndo: historyRef.current.past.length > 0,
      canRedo: historyRef.current.future.length > 0,
    });
  }, []);

  const pushHistorySnapshot = useCallback(
    (snapshot: FlickNote[]) => {
      const cloned = structuredClone(snapshot);
      historyRef.current.past = [...historyRef.current.past.slice(-39), cloned];
      historyRef.current.future = [];
      syncHistoryFlags();
    },
    [syncHistoryFlags]
  );

  const handleUndo = useCallback(() => {
    const prev = historyRef.current.past.pop();
    if (!prev) return;
    historyRef.current.future.push(structuredClone(eventsRef.current));
    setEvents(prev);
    setSelectedId(null);
    syncHistoryFlags();
  }, [syncHistoryFlags]);

  const handleRedo = useCallback(() => {
    const next = historyRef.current.future.pop();
    if (!next) return;
    historyRef.current.past.push(structuredClone(eventsRef.current));
    setEvents(next);
    setSelectedId(null);
    syncHistoryFlags();
  }, [syncHistoryFlags]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return;

      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (mod && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if (mod && key === 'y') {
        e.preventDefault();
        handleRedo();
      } else if (mod && key === 's') {
        e.preventDefault();
        keyActionsRef.current.save();
      } else if (!mod && e.code === 'Space') {
        e.preventDefault();
        keyActionsRef.current.togglePlay();
      } else if (!mod && (e.key === 'Delete' || e.key === 'Backspace')) {
        e.preventDefault();
        keyActionsRef.current.deleteSelected();
      } else if (!mod && e.key === 'ArrowLeft') {
        e.preventDefault();
        if (e.altKey) keyActionsRef.current.nudgeSelected(e.shiftKey ? -0.05 : -0.02);
        else keyActionsRef.current.seekBy(e.shiftKey ? -0.05 : -0.5);
      } else if (!mod && e.key === 'ArrowRight') {
        e.preventDefault();
        if (e.altKey) keyActionsRef.current.nudgeSelected(e.shiftKey ? 0.05 : 0.02);
        else keyActionsRef.current.seekBy(e.shiftKey ? 0.05 : 0.5);
      } else if (!mod && key === '1') {
        keyActionsRef.current.setKind('flick');
      } else if (!mod && key === '2') {
        keyActionsRef.current.setKind('catch');
      } else if (!mod && key === '3') {
        keyActionsRef.current.setKind('stretch');
      } else if (!mod && key === 'd') {
        keyActionsRef.current.duplicateSelected();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo]);

  useEffect(() => {
    const engine = new AudioEngine();
    audioRef.current = engine;
    let cancelled = false;

    void engine.loadArrayBuffer(audioData).then((res) => {
      if (cancelled) return;
      setDuration(res.duration);
      setPeaks(res.peaks);
    });

    engine.setOnEnded(() => {
      setIsPlaying(false);
      setCurrentTime(engine.getDuration());
    });

    return () => {
      cancelled = true;
      engine.dispose();
    };
  }, [audioData]);

  const snapTime = useCallback(
    (t: number): number => {
      const clamped = Math.max(0, Math.min(duration, t));
      if (snapDivisor === 0 || bpm <= 0) return Number(clamped.toFixed(3));
      const step = 60 / bpm / snapDivisor;
      return Number((Math.round(clamped / step) * step).toFixed(3));
    },
    [bpm, duration, snapDivisor]
  );

  // Animation loop for playhead + timeline + live ink pad (mounted once to eliminate rAF teardown jitter)
  drawFrameRef.current = () => {
    const engine = audioRef.current;
    const playing = Boolean(engine && engine.isPlaying());
    const nowTime = engine && playing ? engine.getCurrentTime() : currentTimeRef.current;
    if (playing) {
      currentTimeRef.current = nowTime;

      // Update visible time readout directly in DOM (zero React re-render per frame)
      if (timeLabelRef.current) {
        timeLabelRef.current.textContent = formatTime(nowTime);
      }

      // Throttle React state sync to ~8Hz while playing (keeps seek buttons accurate without lag)
      const nowMs = performance.now();
      if (nowMs - lastUiSyncMsRef.current > 125) {
        lastUiSyncMsRef.current = nowMs;
        setCurrentTime(nowTime);
      }

      if (metronomeRef.current && bpmRef.current > 0) {
        const beatSec = 60 / Math.max(40, bpmRef.current);
        const beatIdx = Math.floor((nowTime + 0.006) / beatSec);
        if (beatIdx > lastMetronomeBeatRef.current) {
          lastMetronomeBeatRef.current = beatIdx;
          engine!.playMetronomeClick(beatIdx % 4 === 0);
        }
      }

      if (previewNoteClicksRef.current) {
        const prevT = prevPlayTimeRef.current;
        if (nowTime > prevT) {
          for (const ev of eventsRef.current) {
            if (ev.time > prevT && ev.time <= nowTime) {
              engine!.playSfx('tick');
              break;
            }
          }
        }
      }
      prevPlayTimeRef.current = nowTime;

      // Auto-scroll timeline to keep playhead visible
      const container = timelineScrollRef.current;
      if (container) {
        const playheadX = nowTime * pxPerSec;
        const viewLeft = container.scrollLeft;
        const viewRight = viewLeft + container.clientWidth;
        if (playheadX > viewRight - 100 || playheadX < viewLeft) {
          container.scrollLeft = Math.max(0, playheadX - container.clientWidth * 0.25);
        }
      }
    }

    const container = timelineScrollRef.current;
    const scrollL = container ? Math.round(container.scrollLeft) : 0;
    const viewW = container ? container.clientWidth : 900;
    const activeDrag = dragStateRef.current;
    const visualDragKey = activeDrag?.visualId ? `${activeDrag.kind}:${activeDrag.visualId}` : '';
    const tSig = `${nowTime.toFixed(3)}|${scrollL}|${viewW}|${pxPerSec}|${duration}|${events.length}|${selectedId ?? ''}|${selectedVisualIdRef.current ?? ''}|${editorModeRef.current}|${bpm}|${snapDivisor}|${peaks.length}|${bgDimZones.length}|${penChangeZones.length}|${videoOnlyZones.length}|${activeDrag ? `${activeDrag.kind}:${activeDrag.eventId ?? ''}:${visualDragKey}` : ''}|${isDeskRef.current ? 1 : 0}`;
    if (tSig !== lastTimelineSigRef.current) {
      lastTimelineSigRef.current = tSig;
      drawTimeline(nowTime);
    }

    const oSig = `${nowTime.toFixed(2)}|${scrollL}|${viewW}|${pxPerSec}|${duration}|${events.length}|${peaks.length}|${isDeskRef.current ? 1 : 0}`;
    if (oSig !== lastOverviewSigRef.current) {
      lastOverviewSigRef.current = oSig;
      drawOverview(nowTime);
    }

    if (editorMode === 'chart') {
      drawLivePad();
    }
  };

  useEffect(() => {
    let raf = 0;
    const renderLoop = () => {
      drawFrameRef.current();
      raf = requestAnimationFrame(renderLoop);
    };
    raf = requestAnimationFrame(renderLoop);
    return () => cancelAnimationFrame(raf);
  }, []);

  const drawTimeline = (playheadTime: number) => {
    const canvas = timelineCanvasRef.current;
    if (!canvas) return;
    const totalWidth = Math.max(800, Math.ceil(duration * pxPerSec) + 120);
    const height = 210;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    if (canvas.width !== Math.floor(totalWidth * dpr) || canvas.height !== Math.floor(height * dpr)) {
      canvas.width = Math.floor(totalWidth * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${totalWidth}px`;
      canvas.style.height = `${height}px`;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Viewport bounds for culling off-screen waveform bars, beat lines, and ruler labels
    const container = timelineScrollRef.current;
    const visLeft = Math.max(0, (container ? container.scrollLeft : 0) - 80);
    const visRight = Math.min(totalWidth, (container ? container.scrollLeft + container.clientWidth : totalWidth) + 80);

    // Paper background (only fill visible band for huge songs)
    ctx.fillStyle = isDeskRef.current ? '#FAF8F2' : '#FFFFFF';
    ctx.fillRect(visLeft, 0, visRight - visLeft, height);

    // Ruler band
    ctx.fillStyle = isDeskRef.current ? '#F3EFE4' : '#FAFAFA';
    ctx.fillRect(visLeft, 0, visRight - visLeft, 28);
    ctx.strokeStyle = isDeskRef.current ? '#DED8C8' : '#E5E5E5';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(visLeft, 28);
    ctx.lineTo(visRight, 28);
    ctx.stroke();

    // Beat grid if BPM valid (viewport-culled)
    if (bpm > 0) {
      const beatSec = 60 / bpm;
      const subStep = snapDivisor > 0 ? beatSec / snapDivisor : beatSec;
      const startIdx = Math.max(0, Math.floor(visLeft / pxPerSec / subStep));
      const endIdx = Math.min(Math.ceil(duration / subStep), Math.ceil(visRight / pxPerSec / subStep));
      ctx.beginPath();
      ctx.strokeStyle = '#F3F3F3';
      for (let i = startIdx; i <= endIdx; i++) {
        if (snapDivisor > 1 && i % snapDivisor !== 0) {
          const x = i * subStep * pxPerSec;
          ctx.moveTo(x, 28);
          ctx.lineTo(x, height);
        }
      }
      ctx.stroke();
      ctx.beginPath();
      ctx.strokeStyle = '#E0E0E0';
      for (let i = startIdx; i <= endIdx; i++) {
        if (snapDivisor <= 1 || i % snapDivisor === 0) {
          const x = i * subStep * pxPerSec;
          ctx.moveTo(x, 28);
          ctx.lineTo(x, height);
        }
      }
      ctx.stroke();
    }

    // Time ruler labels every 1s, 2s, or 5s depending on zoom (viewport-culled)
    const secStep = pxPerSec < 75 ? 5 : pxPerSec < 120 ? 2 : 1;
    const startSec = Math.max(0, Math.floor(visLeft / pxPerSec / secStep) * secStep);
    const endSec = Math.min(Math.ceil(duration), Math.ceil(visRight / pxPerSec));
    ctx.fillStyle = '#525252';
    ctx.font = '500 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    for (let s = startSec; s <= endSec; s += secStep) {
      const x = s * pxPerSec;
      ctx.strokeStyle = '#A3A3A3';
      ctx.beginPath();
      ctx.moveTo(x, 18);
      ctx.lineTo(x, 28);
      ctx.stroke();
      ctx.fillText(formatTime(s, false), x + 4, 15);
    }

    // Waveform in center band (y: 44..136, viewport-culled)
    if (peaks.length > 0 && duration > 0) {
      const waveCenterY = 90;
      const maxAmp = 42;
      ctx.fillStyle = '#D4D4D4';
      const barWidth = Math.max(1.5, (duration * pxPerSec) / peaks.length);
      const startPeak = Math.max(0, Math.floor((visLeft / (duration * pxPerSec)) * peaks.length));
      const endPeak = Math.min(peaks.length - 1, Math.ceil((visRight / (duration * pxPerSec)) * peaks.length));
      for (let i = startPeak; i <= endPeak; i++) {
        const t = (i / peaks.length) * duration;
        const x = t * pxPerSec;
        const h = Math.max(2, peaks[i] * maxAmp);
        ctx.fillRect(x, waveCenterY - h, barWidth, h * 2);
      }
    }

    const isVisualMode = editorModeRef.current === 'visual';
    const selVisualId = selectedVisualIdRef.current;
    const activeDragVisual = dragStateRef.current;

    // Subtle dimming section bands behind waveform (using each zone's tint color)
    for (const z of bgDimZonesRef.current) {
      const start = Math.max(0, Math.min(z.startTime, z.endTime));
      const end = Math.max(start, z.endTime);
      const zx = start * pxPerSec;
      const zw = Math.max(2, (end - start) * pxPerSec);
      if (zx + zw < visLeft - 40 || zx > visRight + 40) continue;
      const isSel = isVisualMode && selVisualId === z.id;
      const alpha = Math.max(0.08, Math.min(0.4, (z.dim / 100) * 0.4));
      const hex = z.color && /^#[0-9a-fA-F]{6}$/.test(z.color) ? z.color : '#171513';
      const r = parseInt(hex.slice(1, 3), 16);
      const g = parseInt(hex.slice(3, 5), 16);
      const b = parseInt(hex.slice(5, 7), 16);
      ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
      ctx.fillRect(zx, 28, zw, 114);
      if (isVisualMode) {
        ctx.strokeStyle = isSel ? '#B91C1C' : 'rgba(23, 21, 19, 0.35)';
        ctx.lineWidth = isSel ? 2 : 1;
        ctx.strokeRect(zx, 29, zw, 112);
        if (isSel) {
          ctx.fillStyle = '#B91C1C';
          ctx.fillRect(zx - 2, 54, 4, 34);
          ctx.fillRect(zx + zw - 2, 54, 4, 34);
        }
      }
      ctx.fillStyle = isSel ? '#B91C1C' : 'rgba(23, 21, 19, 0.78)';
      ctx.font = '600 9px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(`${Math.round(z.dim)}%`, zx + 4, 31);
      if (activeDragVisual?.visualId === z.id) {
        const label = `${formatTime(start)} - ${formatTime(end)}`;
        const tw = ctx.measureText(label).width + 10;
        ctx.fillStyle = '#0A0A0A';
        ctx.fillRect(zx + zw / 2 - tw / 2, 46, tw, 16);
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, zx + zw / 2, 54);
      }
    }

    // Video-only break bands (dashed border across lower waveform strip)
    for (const vz of videoOnlyZonesRef.current) {
      const start = Math.max(0, Math.min(vz.startTime, vz.endTime));
      const end = Math.max(start, vz.endTime);
      const vx = start * pxPerSec;
      const vw = Math.max(2, (end - start) * pxPerSec);
      if (vx + vw < visLeft - 40 || vx > visRight + 40) continue;
      const isSel = isVisualMode && selVisualId === vz.id;
      ctx.save();
      ctx.strokeStyle = isSel ? '#B91C1C' : 'rgba(185, 28, 28, 0.65)';
      ctx.lineWidth = isSel ? 2 : 1.25;
      ctx.setLineDash(isSel ? [] : [4, 3]);
      ctx.strokeRect(vx, 124, vw, 16);
      ctx.setLineDash([]);
      ctx.fillStyle = isSel ? 'rgba(185, 28, 28, 0.22)' : 'rgba(185, 28, 28, 0.1)';
      ctx.fillRect(vx, 124, vw, 16);
      if (isSel) {
        ctx.fillStyle = '#B91C1C';
        ctx.fillRect(vx - 2, 123, 4, 18);
        ctx.fillRect(vx + vw - 2, 123, 4, 18);
      }
      ctx.fillStyle = 'rgba(185, 28, 28, 0.95)';
      ctx.font = '600 8px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('VIDEO', vx + 4, 132);
      if (activeDragVisual?.visualId === vz.id) {
        const label = `${formatTime(start)} - ${formatTime(end)}`;
        const tw = ctx.measureText(label).width + 10;
        ctx.fillStyle = '#0A0A0A';
        ctx.fillRect(vx + vw / 2 - tw / 2, 105, tw, 16);
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'center';
        ctx.fillText(label, vx + vw / 2, 113);
      }
      ctx.restore();
    }

    // Mid-song brush change markers (vertical pin with ink color dot)
    for (const pz of penChangeZonesRef.current) {
      const px = pz.time * pxPerSec;
      if (px < visLeft - 30 || px > visRight + 30) continue;
      const isSel = isVisualMode && selVisualId === pz.id;
      const dotColor = pz.pen.customColor || '#171513';
      ctx.save();
      ctx.strokeStyle = isSel ? '#B91C1C' : dotColor;
      ctx.lineWidth = isSel ? 2.25 : 1.5;
      ctx.setLineDash(isSel ? [] : [2, 2]);
      ctx.beginPath();
      ctx.moveTo(px, 28);
      ctx.lineTo(px, 142);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = dotColor;
      ctx.beginPath();
      ctx.arc(px, 36, isSel || isVisualMode ? 5.5 : 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = isSel ? '#B91C1C' : '#FFFFFF';
      ctx.lineWidth = isSel ? 2 : 1;
      ctx.stroke();
      if (activeDragVisual?.visualId === pz.id) {
        const label = formatTime(pz.time);
        ctx.font = '600 9px "JetBrains Mono", monospace';
        const tw = ctx.measureText(label).width + 10;
        ctx.fillStyle = '#0A0A0A';
        ctx.fillRect(px - tw / 2, 46, tw, 16);
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, px, 54);
      }
      ctx.restore();
    }

    // Lane divider for notes (y: 142..200)
    ctx.strokeStyle = '#EAEAEA';
    ctx.beginPath();
    ctx.moveTo(0, 142);
    ctx.lineTo(totalWidth, 142);
    ctx.stroke();

    // Draw events (stagger overlapping notes vertically so stacked arrows remain visible)
    const flickRows = computeFlickRows(events, pxPerSec);
    const activeDrag = dragStateRef.current;
    for (let idx = 0; idx < events.length; idx++) {
      const ev = events[idx];
      const isSelected = ev.id === selectedId;
      const isDraggingThis = activeDrag?.eventId === ev.id;
      const x = ev.time * pxPerSec;
      const row = flickRows.get(ev.id) ?? 0;
      const y = row === 0 ? 174 : 174 - Math.min(2, row) * 18;
      const dir = DIRECTIONS[ev.direction];
      const noteKind: FlickKind =
        ev.kind === 'catch' || ev.kind === 'stretch' ? ev.kind : 'flick';

      ctx.save();
      if (row > 0) {
        ctx.strokeStyle = '#737373';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(x, 146);
        ctx.lineTo(x, 194);
        ctx.stroke();
      }

      // Stretch ribbon bar & draggable right-edge handle
      if (noteKind === 'stretch') {
        const stretchDur = normalizeStretchDuration(ev.durationSec);
        const endX = x + Math.max(28, stretchDur * pxPerSec);
        const barH = 22;
        ctx.fillStyle = isSelected
          ? 'rgba(185, 28, 28, 0.24)'
          : 'rgba(23, 21, 19, 0.14)';
        ctx.strokeStyle = isSelected ? '#B91C1C' : '#57524C';
        ctx.lineWidth = isSelected ? 2 : 1.5;
        ctx.beginPath();
        ctx.roundRect(x, y - barH / 2, endX - x, barH, 4);
        ctx.fill();
        ctx.stroke();

        // Elastic hatch ticks along ribbon
        ctx.strokeStyle = isSelected
          ? 'rgba(185, 28, 28, 0.4)'
          : 'rgba(23, 21, 19, 0.25)';
        ctx.lineWidth = 1;
        for (let hx = x + 22; hx < endX - 10; hx += 10) {
          ctx.beginPath();
          ctx.moveTo(hx, y - 5);
          ctx.lineTo(hx + 4, y + 5);
          ctx.stroke();
        }

        // Right-edge resize handle bar (larger tactile grip for touch/stylus & mouse)
        ctx.fillStyle = isSelected ? '#B91C1C' : '#171513';
        ctx.beginPath();
        ctx.roundRect(endX - 6, y - 12, 10, 24, 3);
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(endX - 1, y - 6);
        ctx.lineTo(endX - 1, y + 6);
        ctx.stroke();
      }

      if (noteKind === 'catch') {
        // Diamond hollow target marker for 'catch' (hold-in-sector)
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = isSelected ? '#B91C1C' : '#FFFFFF';
        ctx.strokeStyle = '#B91C1C';
        ctx.lineWidth = isSelected ? 2.5 : 2;
        ctx.fillRect(-11, -11, 22, 22);
        ctx.strokeRect(-11, -11, 22, 22);
        ctx.restore();

        ctx.fillStyle = isSelected ? '#FFFFFF' : '#B91C1C';
        ctx.font = '700 13px "DM Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(dir.symbol, x, y + 0.5);
      } else {
        // Circle marker for 'flick' & head of 'stretch'
        ctx.fillStyle = isSelected
          ? noteKind === 'stretch'
            ? '#B91C1C'
            : '#0A0A0A'
          : '#FFFFFF';
        ctx.strokeStyle = noteKind === 'stretch' ? '#B91C1C' : '#0A0A0A';
        ctx.lineWidth = isSelected ? 2.5 : 1.75;
        ctx.beginPath();
        ctx.arc(x, y, 15, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = isSelected
          ? '#FFFFFF'
          : noteKind === 'stretch'
            ? '#B91C1C'
            : '#0A0A0A';
        ctx.font = '700 14px "DM Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(dir.symbol, x, y + 1);
      }

      // Live drag precision tooltip + vertical alignment guide across waveform/grid
      if (isDraggingThis) {
        const guideX =
          activeDrag?.kind === 'resize-stretch'
            ? x + Math.max(28, normalizeStretchDuration(ev.durationSec) * pxPerSec)
            : x;
        ctx.save();
        ctx.strokeStyle = 'rgba(185, 28, 28, 0.72)';
        ctx.lineWidth = 1.25;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(guideX, 28);
        ctx.lineTo(guideX, height);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();

        const tipText =
          activeDrag?.kind === 'resize-stretch'
            ? `${normalizeStretchDuration(ev.durationSec).toFixed(2)}s`
            : formatTime(ev.time);
        ctx.font = '600 10px "JetBrains Mono", monospace';
        const tw = ctx.measureText(tipText).width + 10;
        ctx.fillStyle = '#0A0A0A';
        ctx.beginPath();
        ctx.roundRect(guideX - tw / 2, y - 34, tw, 17, 3);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(tipText, guideX, y - 25.5);
      }
      ctx.restore();
    }

    // Playhead line
    const px = playheadTime * pxPerSec;
    ctx.strokeStyle = '#0A0A0A';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px, 0);
    ctx.lineTo(px, height);
    ctx.stroke();

    ctx.fillStyle = '#0A0A0A';
    ctx.beginPath();
    ctx.moveTo(px - 6, 0);
    ctx.lineTo(px + 6, 0);
    ctx.lineTo(px, 9);
    ctx.closePath();
    ctx.fill();
  };

  const drawOverview = (playheadTime: number) => {
    const canvas = overviewCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    const dpr = window.devicePixelRatio || 1;
    const w = rect.width;
    const h = rect.height;
    if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const safeDur = Math.max(1, duration);

    // Base strip
    ctx.fillStyle = isDeskRef.current ? '#F3EFE4' : '#F5F5F5';
    ctx.fillRect(0, 0, w, h);

    // Mini waveform across full song
    if (peaks.length > 0) {
      const centerY = h * 0.45;
      const maxAmp = h * 0.28;
      ctx.fillStyle = isDeskRef.current ? '#CFC8B8' : '#D4D4D4';
      const barW = Math.max(1, w / peaks.length);
      for (let i = 0; i < peaks.length; i++) {
        const x = (i / peaks.length) * w;
        const amp = Math.max(1, peaks[i] * maxAmp);
        ctx.fillRect(x, centerY - amp, barW, amp * 2);
      }
    }

    // Placed note ticks along bottom edge
    ctx.fillStyle = '#525252';
    for (const ev of eventsRef.current) {
      const nx = (ev.time / safeDur) * w;
      ctx.fillRect(nx - 1, h - 7, 2, 5);
    }

    // Current visible viewport window
    const container = timelineScrollRef.current;
    if (container && duration > 0) {
      const totalPx = Math.max(800, Math.ceil(duration * pxPerSec) + 120);
      const visStartFrac = Math.max(0, Math.min(1, container.scrollLeft / totalPx));
      const visWidthFrac = Math.max(0.03, Math.min(1, container.clientWidth / totalPx));
      const vx = visStartFrac * w;
      const vw = Math.min(w - vx, visWidthFrac * w);

      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.fillRect(vx, 1, vw, h - 2);
      ctx.strokeStyle = '#737373';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(vx + 0.5, 1, Math.max(4, vw - 1), h - 2);
    }

    // Playhead line + tactile grab handle
    const phX = Math.max(4, Math.min(w - 4, (playheadTime / safeDur) * w));
    ctx.strokeStyle = '#0A0A0A';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(phX, 0);
    ctx.lineTo(phX, h);
    ctx.stroke();

    ctx.fillStyle = '#0A0A0A';
    ctx.beginPath();
    ctx.roundRect(phX - 6, h / 2 - 11, 12, 22, 3);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(phX - 1, h / 2 - 5, 2, 10);
  };

  const drawLivePad = () => {
    const canvas = padCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const dpr = window.devicePixelRatio || 1;
    if (
      canvas.width !== Math.floor(rect.width * dpr) ||
      canvas.height !== Math.floor(rect.height * dpr)
    ) {
      canvas.width = Math.floor(rect.width * dpr);
      canvas.height = Math.floor(rect.height * dpr);
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = isDeskRef.current ? '#FAF8F2' : '#FAFAFA';
    ctx.fillRect(0, 0, rect.width, rect.height);

    // Subtle 8-direction crosshair + sector labels
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    const r = Math.min(cx, cy) * 0.72;
    const pad = livePadRef.current;

    ctx.strokeStyle = isDeskRef.current ? '#DFD9C9' : '#E5E5E5';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    for (const d of DIRECTIONS) {
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + d.dx * r, cy + d.dy * r);
      ctx.stroke();

      ctx.fillStyle = isDeskRef.current ? '#8C8479' : '#A3A3A3';
      ctx.font = '600 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(d.short, cx + d.dx * (r + 14), cy + d.dy * (r + 14));
    }

    // Highlight active sector during catch-stream or stretch live recording
    if (pad.isDown && pad.sectorDir !== null && (pad.mode === 'catch-stream' || pad.mode === 'stretch')) {
      const meta = DIRECTIONS[pad.sectorDir];
      ctx.save();
      ctx.fillStyle = 'rgba(185, 28, 28, 0.16)';
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, r, meta.angleRad - Math.PI / 8, meta.angleRad + Math.PI / 8);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = '#B91C1C';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, r, meta.angleRad - Math.PI / 8, meta.angleRad + Math.PI / 8);
      ctx.stroke();

      if (pad.mode === 'stretch') {
        const heldSec = Math.max(0, (performance.now() - pad.downMs) / 1000);
        ctx.fillStyle = '#B91C1C';
        ctx.font = '700 12px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${Math.min(4, heldSec).toFixed(2)}s`, cx, cy);
      }
      ctx.restore();
    }

    inkRef.current.render(ctx, 'fast-fade');
  };

  const syncMetronomeBeatForTime = (t: number) => {
    const beatSec = 60 / Math.max(40, bpmRef.current || 120);
    lastMetronomeBeatRef.current = Math.floor((t - 0.002) / beatSec);
  };

  const handleTogglePlay = () => {
    const engine = audioRef.current;
    if (!engine) return;
    if (engine.isPlaying()) {
      const t = engine.pause();
      currentTimeRef.current = t;
      if (timeLabelRef.current) timeLabelRef.current.textContent = formatTime(t);
      setCurrentTime(t);
      setIsPlaying(false);
    } else {
      const startAt = currentTimeRef.current >= duration - 0.05 ? 0 : currentTimeRef.current;
      currentTimeRef.current = startAt;
      prevPlayTimeRef.current = startAt - 0.001;
      syncMetronomeBeatForTime(startAt);
      engine.play(startAt, playbackRate);
      setIsPlaying(true);
    }
  };

  const handleRateChange = (rate: 0.5 | 0.75 | 1) => {
    setPlaybackRate(rate);
    const engine = audioRef.current;
    if (engine && engine.isPlaying()) {
      engine.play(engine.getCurrentTime(), rate);
    }
  };

  const seekTo = (t: number, centerViewport = false) => {
    const clamped = Math.max(0, Math.min(duration, t));
    syncMetronomeBeatForTime(clamped);
    prevPlayTimeRef.current = clamped;
    currentTimeRef.current = clamped;
    if (timeLabelRef.current) timeLabelRef.current.textContent = formatTime(clamped);
    setCurrentTime(clamped);
    audioRef.current?.seek(clamped);
    if (centerViewport) {
      const container = timelineScrollRef.current;
      if (container) {
        container.scrollLeft = Math.max(0, clamped * pxPerSec - container.clientWidth * 0.45);
      }
    }
  };

  const scrubOverviewAtClientX = (clientX: number) => {
    const canvas = overviewCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    seekTo(pct * duration, true);
  };

  const clearPadHoldTimer = () => {
    const pad = livePadRef.current;
    if (pad.holdTimerId !== null) {
      window.clearTimeout(pad.holdTimerId);
      pad.holdTimerId = null;
    }
  };

  const handleTimelinePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = timelineCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const t = Math.max(0, Math.min(duration, x / pxPerSec));

    if (editorModeRef.current === 'visual' && y >= 28 && y < 142) {
      // 1) Brush change pins
      for (let i = penChangeZonesRef.current.length - 1; i >= 0; i--) {
        const pz = penChangeZonesRef.current[i];
        const px = pz.time * pxPerSec;
        if (Math.abs(x - px) <= 10 && y <= 122) {
          try {
            canvas.setPointerCapture(e.pointerId);
          } catch {}
          setSelectedVisualId(pz.id);
          setTimelineCursor('grabbing');
          dragStateRef.current = {
            kind: 'visual-pen-move',
            visualId: pz.id,
            initialMouseX: x,
            initialTime: pz.time,
          };
          return;
        }
      }

      // 2) Video-only break strip (y: 120..142)
      if (y >= 120) {
        for (let i = videoOnlyZonesRef.current.length - 1; i >= 0; i--) {
          const vz = videoOnlyZonesRef.current[i];
          const start = Math.max(0, Math.min(vz.startTime, vz.endTime));
          const end = Math.max(start, vz.endTime);
          const vx = start * pxPerSec;
          const vxEnd = end * pxPerSec;
          if (Math.abs(x - vx) <= 8) {
            try {
              canvas.setPointerCapture(e.pointerId);
            } catch {}
            setSelectedVisualId(vz.id);
            setTimelineCursor('ew-resize');
            dragStateRef.current = {
              kind: 'visual-video-start',
              visualId: vz.id,
              initialMouseX: x,
              initialTime: start,
              initialEndTime: end,
            };
            return;
          }
          if (Math.abs(x - vx) <= 14) {
            try {
              canvas.setPointerCapture(e.pointerId);
            } catch {}
            setSelectedVisualId(vz.id);
            setTimelineCursor('ew-resize');
            dragStateRef.current = {
              kind: 'visual-video-start',
              visualId: vz.id,
              initialMouseX: x,
              initialTime: start,
              initialEndTime: end,
            };
            return;
          }
          if (Math.abs(x - vxEnd) <= 14) {
            try {
              canvas.setPointerCapture(e.pointerId);
            } catch {}
            setSelectedVisualId(vz.id);
            setTimelineCursor('ew-resize');
            dragStateRef.current = {
              kind: 'visual-video-end',
              visualId: vz.id,
              initialMouseX: x,
              initialTime: start,
              initialEndTime: end,
            };
            return;
          }
          if (x >= vx && x <= vxEnd) {
            try {
              canvas.setPointerCapture(e.pointerId);
            } catch {}
            setSelectedVisualId(vz.id);
            setTimelineCursor('grabbing');
            dragStateRef.current = {
              kind: 'visual-video-move',
              visualId: vz.id,
              initialMouseX: x,
              initialTime: start,
              initialEndTime: end,
            };
            return;
          }
        }
      }

      // 3) Dimming section bands
      for (let i = bgDimZonesRef.current.length - 1; i >= 0; i--) {
        const dz = bgDimZonesRef.current[i];
        const start = Math.max(0, Math.min(dz.startTime, dz.endTime));
        const end = Math.max(start, dz.endTime);
        const zx = start * pxPerSec;
        const zxEnd = end * pxPerSec;
        if (Math.abs(x - zx) <= 14) {
          try {
            canvas.setPointerCapture(e.pointerId);
          } catch {}
          setSelectedVisualId(dz.id);
          setTimelineCursor('ew-resize');
          dragStateRef.current = {
            kind: 'visual-dim-start',
            visualId: dz.id,
            initialMouseX: x,
            initialTime: start,
            initialEndTime: end,
          };
          return;
        }
        if (Math.abs(x - zxEnd) <= 14) {
          try {
            canvas.setPointerCapture(e.pointerId);
          } catch {}
          setSelectedVisualId(dz.id);
          setTimelineCursor('ew-resize');
          dragStateRef.current = {
            kind: 'visual-dim-end',
            visualId: dz.id,
            initialMouseX: x,
            initialTime: start,
            initialEndTime: end,
          };
          return;
        }
        if (x >= zx && x <= zxEnd) {
          try {
            canvas.setPointerCapture(e.pointerId);
          } catch {}
          setSelectedVisualId(dz.id);
          setTimelineCursor('grabbing');
          dragStateRef.current = {
            kind: 'visual-dim-move',
            visualId: dz.id,
            initialMouseX: x,
            initialTime: start,
            initialEndTime: end,
          };
          return;
        }
      }

      setSelectedVisualId(null);
    }

    if (y >= 142) {
      const flickRows = computeFlickRows(events, pxPerSec);
      const isTouchLike = e.pointerType !== 'mouse';
      const edgeHitTol = isTouchLike ? 18 : 13;
      const headHitTol = isTouchLike ? 24 : 20;
      // 1) Check stretch right-edge resize handles first
      for (let i = events.length - 1; i >= 0; i--) {
        const ev = events[i];
        if (ev.kind !== 'stretch') continue;
        const ex = ev.time * pxPerSec;
        const endX = ex + Math.max(28, normalizeStretchDuration(ev.durationSec) * pxPerSec);
        const row = flickRows.get(ev.id) ?? 0;
        const ey = row === 0 ? 174 : 174 - Math.min(2, row) * 18;
        if (Math.abs(x - endX) <= edgeHitTol && Math.abs(y - ey) <= headHitTol) {
          try {
            canvas.setPointerCapture(e.pointerId);
          } catch {}
          setSelectedId(ev.id);
          setTimelineCursor('ew-resize');
          dragStateRef.current = {
            kind: 'resize-stretch',
            eventId: ev.id,
            initialMouseX: x,
            initialTime: ev.time,
            initialDuration: normalizeStretchDuration(ev.durationSec),
            snapshotBeforeDrag: structuredClone(events),
          };
          return;
        }
      }

      // 2) Hit-test note heads
      for (let i = events.length - 1; i >= 0; i--) {
        const ev = events[i];
        const ex = ev.time * pxPerSec;
        const row = flickRows.get(ev.id) ?? 0;
        const ey = row === 0 ? 174 : 174 - Math.min(2, row) * 18;
        if (Math.abs(x - ex) <= headHitTol && Math.abs(y - ey) <= headHitTol) {
          try {
            canvas.setPointerCapture(e.pointerId);
          } catch {}
          setSelectedId(ev.id);
          setTimelineCursor('grabbing');
          dragStateRef.current = {
            kind: 'move-flick',
            eventId: ev.id,
            initialMouseX: x,
            initialTime: ev.time,
            snapshotBeforeDrag: structuredClone(events),
          };
          return;
        }
      }
    }

    if (e.pointerType === 'mouse') {
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {}
    }
    setSelectedId(null);
    dragStateRef.current = {
      kind: 'scrub',
      initialMouseX: x,
      initialTime: t,
    };
    seekTo(t);
  };

  const handleTimelinePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragStateRef.current;
    const canvas = timelineCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    // Hover cursor feedback when not dragging
    if (!drag) {
      if (editorModeRef.current === 'visual' && y >= 28 && y < 142) {
        let nextCursor: 'crosshair' | 'grab' | 'ew-resize' = 'crosshair';
        for (let i = penChangeZonesRef.current.length - 1; i >= 0; i--) {
          const pz = penChangeZonesRef.current[i];
          if (Math.abs(x - pz.time * pxPerSec) <= 10 && y <= 122) {
            nextCursor = 'grab';
            break;
          }
        }
        if (nextCursor === 'crosshair' && y >= 120) {
          for (let i = videoOnlyZonesRef.current.length - 1; i >= 0; i--) {
            const vz = videoOnlyZonesRef.current[i];
            const vx = Math.min(vz.startTime, vz.endTime) * pxPerSec;
            const vxEnd = Math.max(vz.startTime, vz.endTime) * pxPerSec;
            if (Math.abs(x - vx) <= 8 || Math.abs(x - vxEnd) <= 8) {
              nextCursor = 'ew-resize';
              break;
            }
            if (x >= vx && x <= vxEnd) {
              nextCursor = 'grab';
              break;
            }
          }
        }
        if (nextCursor === 'crosshair') {
          for (let i = bgDimZonesRef.current.length - 1; i >= 0; i--) {
            const dz = bgDimZonesRef.current[i];
            const zx = Math.min(dz.startTime, dz.endTime) * pxPerSec;
            const zxEnd = Math.max(dz.startTime, dz.endTime) * pxPerSec;
            if (Math.abs(x - zx) <= 8 || Math.abs(x - zxEnd) <= 8) {
              nextCursor = 'ew-resize';
              break;
            }
            if (x >= zx && x <= zxEnd) {
              nextCursor = 'grab';
              break;
            }
          }
        }
        setTimelineCursor((prev) => (prev === nextCursor ? prev : nextCursor));
      } else if (y >= 142) {
        const flickRows = computeFlickRows(eventsRef.current, pxPerSec);
        let nextCursor: 'crosshair' | 'grab' | 'ew-resize' = 'crosshair';
        for (let i = eventsRef.current.length - 1; i >= 0; i--) {
          const ev = eventsRef.current[i];
          const ex = ev.time * pxPerSec;
          const row = flickRows.get(ev.id) ?? 0;
          const ey = row === 0 ? 174 : 174 - Math.min(2, row) * 18;
          if (
            ev.kind === 'stretch' &&
            Math.abs(x - (ex + Math.max(28, normalizeStretchDuration(ev.durationSec) * pxPerSec))) <= 13 &&
            Math.abs(y - ey) <= 20
          ) {
            nextCursor = 'ew-resize';
            break;
          }
          if (Math.abs(x - ex) <= 20 && Math.abs(y - ey) <= 20) {
            nextCursor = 'grab';
            break;
          }
        }
        setTimelineCursor((prev) => (prev === nextCursor ? prev : nextCursor));
      } else {
        setTimelineCursor((prev) => (prev === 'crosshair' ? prev : 'crosshair'));
      }
      return;
    }

    const deltaT = (x - drag.initialMouseX) / pxPerSec;
    const bypassSnap = e.shiftKey || e.altKey;
    const snapVisual = (val: number) =>
      bypassSnap ? Math.round(val * 100) / 100 : Math.round(snapTime(val) * 100) / 100;

    if (drag.kind === 'scrub') {
      seekTo(Math.max(0, Math.min(duration, x / pxPerSec)));
      return;
    }

    if (drag.kind === 'visual-pen-move' && drag.visualId) {
      const nextTime = Math.max(0, Math.min(duration, snapVisual(drag.initialTime + deltaT)));
      setPenChangeZones((prev) =>
        prev
          .map((pz) => (pz.id === drag.visualId ? { ...pz, time: nextTime } : pz))
          .sort((a, b) => a.time - b.time)
      );
      return;
    }

    if (
      (drag.kind === 'visual-dim-move' ||
        drag.kind === 'visual-dim-start' ||
        drag.kind === 'visual-dim-end') &&
      drag.visualId
    ) {
      const initStart = drag.initialTime;
      const initEnd = drag.initialEndTime ?? initStart + 1;
      const span = Math.max(0.25, initEnd - initStart);
      setBgDimZones((prev) =>
        prev.map((dz) => {
          if (dz.id !== drag.visualId) return dz;
          if (drag.kind === 'visual-dim-move') {
            const nextStart = Math.max(0, Math.min(Math.max(0, duration - span), snapVisual(initStart + deltaT)));
            return {
              ...dz,
              startTime: Math.round(nextStart * 100) / 100,
              endTime: Math.round(Math.min(duration, nextStart + span) * 100) / 100,
            };
          }
          if (drag.kind === 'visual-dim-start') {
            const nextStart = Math.max(0, Math.min(initEnd - 0.25, snapVisual(initStart + deltaT)));
            return { ...dz, startTime: Math.round(nextStart * 100) / 100 };
          }
          const nextEnd = Math.min(duration, Math.max(initStart + 0.25, snapVisual(initEnd + deltaT)));
          return { ...dz, endTime: Math.round(nextEnd * 100) / 100 };
        })
      );
      return;
    }

    if (
      (drag.kind === 'visual-video-move' ||
        drag.kind === 'visual-video-start' ||
        drag.kind === 'visual-video-end') &&
      drag.visualId
    ) {
      const initStart = drag.initialTime;
      const initEnd = drag.initialEndTime ?? initStart + 1;
      const span = Math.max(0.25, initEnd - initStart);
      setVideoOnlyZones((prev) =>
        prev.map((vz) => {
          if (vz.id !== drag.visualId) return vz;
          if (drag.kind === 'visual-video-move') {
            const nextStart = Math.max(0, Math.min(Math.max(0, duration - span), snapVisual(initStart + deltaT)));
            return {
              ...vz,
              startTime: Math.round(nextStart * 100) / 100,
              endTime: Math.round(Math.min(duration, nextStart + span) * 100) / 100,
            };
          }
          if (drag.kind === 'visual-video-start') {
            const nextStart = Math.max(0, Math.min(initEnd - 0.25, snapVisual(initStart + deltaT)));
            return { ...vz, startTime: Math.round(nextStart * 100) / 100 };
          }
          const nextEnd = Math.min(duration, Math.max(initStart + 0.25, snapVisual(initEnd + deltaT)));
          return { ...vz, endTime: Math.round(nextEnd * 100) / 100 };
        })
      );
      return;
    }

    if (drag.kind === 'move-flick' && drag.eventId) {
      const rawNext = Math.max(0, Math.min(duration, drag.initialTime + deltaT));
      const nextTime = bypassSnap
        ? Math.round(rawNext * 1000) / 1000
        : snapTime(rawNext);
      setEvents((prev) =>
        prev
          .map((ev) => (ev.id === drag.eventId ? { ...ev, time: nextTime } : ev))
          .sort((a, b) => a.time - b.time)
      );
      return;
    }

    if (drag.kind === 'resize-stretch' && drag.eventId) {
      const rawDur = (drag.initialDuration ?? 0.9) + deltaT;
      const nextDur = normalizeStretchDuration(
        bypassSnap ? rawDur : Math.round(rawDur * 20) / 20
      );
      setEvents((prev) =>
        prev.map((ev) =>
          ev.id === drag.eventId ? { ...ev, durationSec: nextDur } : ev
        )
      );
    }
  };

  const handleTimelinePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = timelineCanvasRef.current;
    if (canvas && canvas.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }
    const drag = dragStateRef.current;
    if (drag?.eventId && drag.snapshotBeforeDrag) {
      const currentEv = eventsRef.current.find((ev) => ev.id === drag.eventId);
      if (
        (drag.kind === 'move-flick' && currentEv && currentEv.time !== drag.initialTime) ||
        (drag.kind === 'resize-stretch' && currentEv && currentEv.durationSec !== drag.initialDuration)
      ) {
        pushHistorySnapshot(drag.snapshotBeforeDrag);
      }
    }
    dragStateRef.current = null;
    setTimelineCursor('crosshair');
  };

  const insertDirectionFromCompass = (dir: DirectionIndex) => {
    const t = snapTime(audioRef.current ? audioRef.current.getCurrentTime() : currentTime);
    const beatStep = bpm > 0 ? 60 / bpm : 0.5;
    const gridStep = snapDivisor > 0 ? beatStep / snapDivisor : beatStep;

    const note: FlickNote = {
      id: crypto.randomUUID(),
      type: 'flick',
      time: t,
      direction: dir,
      ...(insertKind !== 'flick' ? { kind: insertKind } : {}),
      ...(insertKind === 'stretch'
        ? { durationSec: normalizeStretchDuration(insertStretchSec) }
        : {}),
    };
    pushHistorySnapshot(events);
    setEvents((prev) => [...prev, note].sort((a, b) => a.time - b.time));
    setSelectedId(note.id);
    if (!isPlaying && compassStepMode !== 'stay') {
      const baseAdvance = compassStepMode === 'grid' ? gridStep : beatStep;
      const advance =
        insertKind === 'stretch'
          ? Math.max(baseAdvance, normalizeStretchDuration(insertStretchSec))
          : baseAdvance;
      seekTo(Math.min(duration, t + advance));
    }
  };

  const stampCatchNoteAtCurrentTime = (dir: DirectionIndex) => {
    const t = snapTime(audioRef.current ? audioRef.current.getCurrentTime() : currentTime);
    const note: FlickNote = {
      id: crypto.randomUUID(),
      type: 'flick',
      time: t,
      direction: dir,
      kind: 'catch',
    };
    pushHistorySnapshot(eventsRef.current);
    setEvents((prev) => [...prev, note].sort((a, b) => a.time - b.time));
    setSelectedId(note.id);
  };

  // Live swipe / catch-stream / stretch recording pad handlers
  const handlePadPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = padCanvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    inkRef.current.startStroke(x, y, e.pressure || 0.5);

    const distFromCenter = Math.hypot(x - cx, y - cy);
    const sectorDir = distFromCenter >= 16 ? vectorToDirection(x - cx, y - cy) : null;
    const t = audioRef.current ? audioRef.current.getCurrentTime() : currentTime;
    const nowMs = performance.now();

    clearPadHoldTimer();
    const initialMode =
      liveRecordMode && isPlaying && insertKindRef.current === 'stretch'
        ? 'stretch'
        : 'pending';

    livePadRef.current = {
      isDown: true,
      downX: x,
      downY: y,
      curX: x,
      curY: y,
      downTime: t,
      downMs: nowMs,
      movedPastSwipe: false,
      mode: initialMode,
      sectorDir,
      lastCatchSector: null,
      lastCatchMs: 0,
      holdTimerId: null,
    };

    // If holding still without swiping while recording, automatically enter catch-stream mode
    if (liveRecordMode && isPlaying && initialMode === 'pending' && sectorDir !== null) {
      livePadRef.current.holdTimerId = window.setTimeout(() => {
        const pad = livePadRef.current;
        if (!pad.isDown || pad.movedPastSwipe || pad.mode !== 'pending') return;
        pad.mode = 'catch-stream';
        pad.holdTimerId = null;
        if (pad.sectorDir !== null) {
          pad.lastCatchSector = pad.sectorDir;
          pad.lastCatchMs = performance.now();
          stampCatchNoteAtCurrentTime(pad.sectorDir);
        }
      }, 160);
    }
  };

  const handlePadPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pad = livePadRef.current;
    const canvas = padCanvasRef.current;
    if (!pad.isDown || !canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    pad.curX = x;
    pad.curY = y;
    inkRef.current.addPoint(x, y, e.pressure || 0.5);

    const distFromDown = Math.hypot(x - pad.downX, y - pad.downY);
    const distFromCenter = Math.hypot(x - cx, y - cy);
    const nextSector = distFromCenter >= 16 ? vectorToDirection(x - cx, y - cy) : null;

    if (pad.mode === 'pending' && distFromDown >= 18) {
      pad.movedPastSwipe = true;
      pad.mode = 'flick';
      clearPadHoldTimer();
    } else if (
      pad.mode === 'catch-stream' &&
      liveRecordMode &&
      isPlaying &&
      nextSector !== null
    ) {
      pad.sectorDir = nextSector;
      const nowMs = performance.now();
      if (nextSector !== pad.lastCatchSector && nowMs - pad.lastCatchMs >= 120) {
        pad.lastCatchSector = nextSector;
        pad.lastCatchMs = nowMs;
        stampCatchNoteAtCurrentTime(nextSector);
      }
    } else if (pad.mode === 'stretch' && nextSector !== null) {
      pad.sectorDir = nextSector;
    } else if (pad.mode === 'pending' && nextSector !== null) {
      pad.sectorDir = nextSector;
    }
  };

  const handlePadPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = padCanvasRef.current;
    if (canvas && canvas.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }
    inkRef.current.endStroke();
    clearPadHoldTimer();

    const pad = livePadRef.current;
    if (!pad.isDown) return;
    pad.isDown = false;

    if (!liveRecordMode || !isPlaying) return;
    const rect = canvas?.getBoundingClientRect();
    const x = rect ? e.clientX - rect.left : pad.curX;
    const y = rect ? e.clientY - rect.top : pad.curY;
    const nowT = audioRef.current ? audioRef.current.getCurrentTime() : currentTime;

    if (pad.mode === 'stretch' && pad.sectorDir !== null) {
      const heldSec = Math.max(0.35, Math.min(4.0, nowT - pad.downTime));
      const note: FlickNote = {
        id: crypto.randomUUID(),
        type: 'flick',
        time: snapTime(pad.downTime),
        direction: pad.sectorDir,
        kind: 'stretch',
        durationSec: normalizeStretchDuration(heldSec),
      };
      pushHistorySnapshot(eventsRef.current);
      setEvents((prev) => [...prev, note].sort((a, b) => a.time - b.time));
      setSelectedId(note.id);
      return;
    }

    // Already stamped catch notes while holding/dragging around the circle
    if (pad.mode === 'catch-stream') return;

    const dx = x - pad.downX;
    const dy = y - pad.downY;
    if (Math.hypot(dx, dy) >= 18) {
      const dir = vectorToDirection(dx, dy);
      const note: FlickNote = {
        id: crypto.randomUUID(),
        type: 'flick',
        time: snapTime(pad.downTime),
        direction: dir,
      };
      pushHistorySnapshot(eventsRef.current);
      setEvents((prev) => [...prev, note].sort((a, b) => a.time - b.time));
      setSelectedId(note.id);
    } else if (pad.sectorDir !== null && insertKindRef.current === 'catch') {
      stampCatchNoteAtCurrentTime(pad.sectorDir);
    }
  };

  const selectedEvent = events.find((ev) => ev.id === selectedId) ?? null;

  const buildUpdatedLevel = (patch?: Partial<LevelCustomizationPatch>): LevelRecord => ({
    ...level,
    title: (patch?.title ?? title).trim() || level.title,
    songArtist: patch ? patch.songArtist : songArtist,
    author: patch ? patch.author : author,
    difficulty: patch ? patch.difficulty : difficulty,
    coverImage: patch ? patch.coverImage : coverImage,
    hasBackgroundVideo: patch ? patch.hasBackgroundVideo : hasBackgroundVideo,
    videoFileName: patch ? patch.videoFileName : videoFileName,
    videoOpacity: patch ? patch.videoOpacity : videoOpacity,
    videoMuted: patch ? patch.videoMuted : videoMuted,
    suggestedPen,
    suggestedPenLabel,
    ambientEffect,
    ambientIntensity,
    paperTint,
    subtleVignette,
    subtleBeatPulse,
    leadInSec: patch ? patch.leadInSec : leadInSec,
    showCountdown: false,
    bgDimZones,
    penChangeZones,
    videoOnlyZones,
    minimalPlayUi: patch ? patch.minimalPlayUi : minimalPlayUi,
    bpm: Math.max(40, Math.min(260, Number(bpm) || 120)),
    duration,
    directionEvents: [...events].sort((a, b) => a.time - b.time),
    updatedAt: Date.now(),
  });

  const handleSaveClick = async () => {
    const updated = buildUpdatedLevel();
    await onSave(updated);
    setSaveNotice(tr('Saved locally', 'Guardado localmente'));
    window.setTimeout(() => setSaveNotice(null), 2000);
  };

  const handleTestClick = async () => {
    audioRef.current?.pause();
    setIsPlaying(false);
    const updated = buildUpdatedLevel();
    await onTestPlay(updated);
  };

  const handleDeleteSelected = () => {
    if (!selectedId) return;
    pushHistorySnapshot(events);
    setEvents((prev) => prev.filter((ev) => ev.id !== selectedId));
    setSelectedId(null);
  };

  const handleDeleteAll = () => {
    if (events.length > 0) {
      pushHistorySnapshot(events);
    }
    setEvents([]);
    setSelectedId(null);
    setConfirmClearAll(false);
    setSaveNotice(tr('All gestures cleared', 'Todos los gestos borrados'));
    window.setTimeout(() => setSaveNotice(null), 2000);
  };

  const handleCopyBar = () => {
    const beatSec = 60 / Math.max(40, bpm || 120);
    const anchor = snapTime(audioRef.current ? audioRef.current.getCurrentTime() : currentTime);
    const windowEnd = anchor + beatSec * 4 - 0.005;
    const inBar = events.filter((ev) => ev.time >= anchor - 0.005 && ev.time < windowEnd);

    if (inBar.length > 0) {
      setCopiedPattern(
        inBar.map((ev) => ({
          offset: Math.max(0, Number((ev.time - anchor).toFixed(3))),
          direction: ev.direction,
          ...(ev.kind && ev.kind !== 'flick' ? { kind: ev.kind } : {}),
          ...(ev.kind === 'stretch' ? { durationSec: normalizeStretchDuration(ev.durationSec) } : {}),
        }))
      );
      setSaveNotice(
        lang === 'es'
          ? `Copiados ${inBar.length} gestos (4 pulsos)`
          : `Copied ${inBar.length} gestures (4 beats)`
      );
    } else if (selectedEvent) {
      setCopiedPattern([
        {
          offset: 0,
          direction: selectedEvent.direction,
          ...(selectedEvent.kind && selectedEvent.kind !== 'flick' ? { kind: selectedEvent.kind } : {}),
          ...(selectedEvent.kind === 'stretch'
            ? { durationSec: normalizeStretchDuration(selectedEvent.durationSec) }
            : {}),
        },
      ]);
      setSaveNotice(tr('Copied selected gesture', 'Gesto seleccionado copiado'));
    } else {
      setSaveNotice(tr('No gestures in these 4 beats', 'No hay gestos en estos 4 pulsos'));
    }
    window.setTimeout(() => setSaveNotice(null), 2200);
  };

  const handlePasteAtPlayhead = () => {
    if (copiedPattern.length === 0) return;
    const anchor = snapTime(audioRef.current ? audioRef.current.getCurrentTime() : currentTime);
    const added: FlickNote[] = copiedPattern.map((item) => ({
      id: crypto.randomUUID(),
      type: 'flick',
      time: Math.max(0, Math.min(duration, Number((anchor + item.offset).toFixed(3)))),
      direction: item.direction,
      ...(item.kind && item.kind !== 'flick' ? { kind: item.kind } : {}),
      ...(item.kind === 'stretch' ? { durationSec: normalizeStretchDuration(item.durationSec) } : {}),
    }));
    pushHistorySnapshot(events);
    setEvents((prev) => [...prev, ...added].sort((a, b) => a.time - b.time));
    setSelectedId(added[added.length - 1].id);
    setSaveNotice(
      lang === 'es'
        ? `Pegados ${added.length} ${added.length === 1 ? 'gesto' : 'gestos'}`
        : `Pasted ${added.length} ${added.length === 1 ? 'gesture' : 'gestures'}`
    );
    window.setTimeout(() => setSaveNotice(null), 2200);
  };

  const handleDuplicateSelected = () => {
    if (!selectedEvent) return;
    const beatSec = 60 / Math.max(40, bpm || 120);
    const nextT = snapTime(Math.min(duration, selectedEvent.time + beatSec));
    const dup: FlickNote = {
      id: crypto.randomUUID(),
      type: 'flick',
      time: nextT,
      direction: selectedEvent.direction,
      ...(selectedEvent.kind && selectedEvent.kind !== 'flick' ? { kind: selectedEvent.kind } : {}),
      ...(selectedEvent.kind === 'stretch'
        ? { durationSec: normalizeStretchDuration(selectedEvent.durationSec) }
        : {}),
    };
    pushHistorySnapshot(events);
    setEvents((prev) => [...prev, dup].sort((a, b) => a.time - b.time));
    setSelectedId(dup.id);
    if (!isPlaying) seekTo(nextT);
  };

  const handleQuantizeSelected = () => {
    if (!selectedEvent) return;
    const beatSec = 60 / Math.max(40, bpm || 120);
    const divisor = snapDivisor > 0 ? snapDivisor : 4;
    const step = beatSec / divisor;
    const snapped = Math.max(0, Math.min(duration, Number((Math.round(selectedEvent.time / step) * step).toFixed(3))));
    pushHistorySnapshot(events);
    setEvents((prev) =>
      prev
        .map((ev) => (ev.id === selectedEvent.id ? { ...ev, time: snapped } : ev))
        .sort((a, b) => a.time - b.time)
    );
    if (!isPlaying) seekTo(snapped);
  };

  const handleFlipSelectedDirection = () => {
    if (!selectedEvent) return;
    const flipped = (((selectedEvent.direction + 4) % 8) as DirectionIndex);
    pushHistorySnapshot(events);
    setEvents((prev) =>
      prev.map((ev) => (ev.id === selectedEvent.id ? { ...ev, direction: flipped } : ev))
    );
  };

  keyActionsRef.current = {
    togglePlay: handleTogglePlay,
    save: () => {
      void handleSaveClick();
    },
    deleteSelected: handleDeleteSelected,
    duplicateSelected: handleDuplicateSelected,
    seekBy: (delta: number) => seekTo(currentTimeRef.current + delta, true),
    nudgeSelected: (delta: number) => {
      if (!selectedEvent) return;
      const next = Math.max(
        0,
        Math.min(duration, Math.round((selectedEvent.time + delta) * 1000) / 1000)
      );
      pushHistorySnapshot(eventsRef.current);
      setEvents((prev) =>
        prev
          .map((ev) => (ev.id === selectedEvent.id ? { ...ev, time: next } : ev))
          .sort((a, b) => a.time - b.time)
      );
    },
    setKind: (kind: FlickKind) => setInsertKind(kind),
  };

  return (
    <div
      className={
        isDesk
          ? 'desk-surface desk-mode flex min-h-[100dvh] w-full flex-col overflow-x-clip'
          : 'mx-auto flex min-h-[100dvh] w-full max-w-[840px] flex-col bg-[#FAFAFA] md:border-x md:border-[#E5E5E5]'
      }
    >
      {/* Mobile/Tablet Studio Bar */}
      <header
        className={
          isDesk
            ? 'sticky top-0 z-20 px-3 pt-[calc(0.75rem+env(safe-area-inset-top))] sm:px-6 sm:pt-4'
            : 'sticky top-0 z-20 border-b border-[#E5E5E5] bg-[#FFFFFF]/95 backdrop-blur px-3 py-2.5 pt-[calc(0.625rem+env(safe-area-inset-top))] sm:px-5'
        }
      >
        <div
          className={`flex flex-wrap items-center justify-between gap-2 ${
            isDesk ? 'paper-sheet mx-auto w-full max-w-6xl px-3 py-2.5 sm:px-4' : ''
          }`}
        >
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                audioRef.current?.pause();
                await onSave(buildUpdatedLevel());
                onBack();
              }}
              className={`inline-flex h-10 items-center gap-1 px-2.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                isDesk
                  ? 'ink-btn-outline'
                  : 'rounded-md border border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A] hover:bg-[#F5F5F5]'
              }`}
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>{isDesk ? tr('Menu', 'Menú') : tr('Library', 'Biblioteca')}</span>
            </button>

            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              aria-label={tr('Level title', 'Título del nivel')}
              className="min-w-0 flex-1 border-b border-transparent bg-transparent px-1 py-1 font-display text-sm font-semibold text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none sm:text-base"
            />
          </div>

          <div className="flex w-full flex-wrap items-center justify-between gap-1.5 sm:w-auto sm:justify-end">
            {saveNotice && (
              <span className="text-xs font-medium text-[#525252]">{saveNotice}</span>
            )}
            <div
              className={`inline-flex items-center border ${
                isDesk ? 'border-[#171513]/25 bg-[#FAF8F2]' : 'border-[#D4D4D4] bg-[#FFFFFF]'
              }`}
            >
              <button
                type="button"
                disabled={!historyFlags.canUndo}
                onClick={handleUndo}
                aria-label={tr('Undo', 'Deshacer')}
                className={`inline-flex h-9 items-center gap-1 px-2.5 text-xs font-medium whitespace-nowrap ${
                  historyFlags.canUndo
                    ? isDesk
                      ? 'text-[#171513] cursor-pointer hover:bg-[#F3EFE4]'
                      : 'text-[#0A0A0A] cursor-pointer hover:bg-[#F5F5F5]'
                    : 'text-[#A3A3A3] cursor-not-allowed'
                }`}
              >
                <Undo2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={!historyFlags.canRedo}
                onClick={handleRedo}
                aria-label={tr('Redo', 'Rehacer')}
                className={`inline-flex h-9 items-center gap-1 border-l px-2.5 text-xs font-medium whitespace-nowrap ${
                  isDesk ? 'border-[#171513]/20' : 'border-[#D4D4D4]'
                } ${
                  historyFlags.canRedo
                    ? isDesk
                      ? 'text-[#171513] cursor-pointer hover:bg-[#F3EFE4]'
                      : 'text-[#0A0A0A] cursor-pointer hover:bg-[#F5F5F5]'
                    : 'text-[#A3A3A3] cursor-not-allowed'
                }`}
              >
                <Redo2 className="h-3.5 w-3.5" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => setShowCustomizeModal(true)}
              title={tr('Level settings', 'Configuración del nivel')}
              className={`inline-flex h-9 items-center gap-1 px-2.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                isDesk
                  ? 'ink-btn-outline'
                  : 'rounded-md border border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A] hover:bg-[#F5F5F5]'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{tr('Level settings', 'Config. nivel')}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleSaveClick()}
              className={`inline-flex h-9 items-center gap-1 px-2.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                isDesk
                  ? 'ink-btn-outline'
                  : 'rounded-md border border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A] hover:bg-[#F5F5F5]'
              }`}
            >
              <Save className="h-3.5 w-3.5" />
              <span>{tr('Save', 'Guardar')}</span>
            </button>
            {onExport && (
              <button
                type="button"
                onClick={async () => {
                  const updated = buildUpdatedLevel();
                  await onSave(updated);
                  await onExport(updated);
                  setSaveNotice(tr('Level exported', 'Nivel exportado'));
                  window.setTimeout(() => setSaveNotice(null), 2000);
                }}
                aria-label={tr('Export level', 'Exportar nivel')}
                className={`inline-flex h-9 items-center gap-1 px-2.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                  isDesk
                    ? 'ink-btn-outline'
                    : 'rounded-md border border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A] hover:bg-[#F5F5F5]'
                }`}
              >
                <Download className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              disabled={events.length === 0}
              onClick={() => void handleTestClick()}
              className={`inline-flex h-9 items-center gap-1.5 px-3 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                isDesk ? '' : 'rounded-md'
              } ${
                events.length === 0
                  ? 'bg-[#E5E5E5] text-[#737373] cursor-not-allowed'
                  : isDesk
                    ? 'ink-btn-fill cursor-pointer'
                    : 'bg-[#0A0A0A] text-[#FFFFFF] cursor-pointer hover:bg-[#262626]'
              }`}
            >
              <Play className="h-3.5 w-3.5" />
              <span>{tr('Test', 'Probar')}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Editor Body */}
      <main
        className={
          isDesk
            ? 'mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 px-3 py-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:px-6 sm:py-6'
            : 'flex w-full flex-1 flex-col gap-4 px-3 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:px-5 sm:py-5'
        }
      >
        {/* Timeline Controls */}
        <div
          className={`flex flex-wrap items-center justify-between gap-3 px-3 py-3 sm:gap-4 sm:px-4 ${
            isDesk ? 'paper-sheet' : 'border border-[#E5E5E5] bg-[#FFFFFF]'
          }`}
        >
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => seekTo(0, true)}
              className={`inline-flex h-10 w-10 items-center justify-center border cursor-pointer sm:h-9 sm:w-9 ${
                isDesk
                  ? 'border-[#171513]/25 bg-[#FAF8F2] text-[#171513] hover:bg-[#F3EFE4]'
                  : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A] hover:bg-[#F5F5F5]'
              }`}
              title={tr('Return to start', 'Volver al inicio')}
            >
              <RotateCcw className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleTogglePlay}
              className={`inline-flex h-10 items-center gap-1.5 px-4 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer sm:h-9 ${
                isDesk
                  ? 'ink-btn-fill'
                  : 'bg-[#0A0A0A] text-[#FFFFFF] hover:bg-[#262626]'
              }`}
            >
              {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              <span>{isPlaying ? tr('Pause', 'Pausa') : tr('Play', 'Reproducir')}</span>
            </button>

            <span className="ml-1 font-mono text-xs font-medium tabular-nums text-[#0A0A0A] sm:ml-2 sm:text-sm">
              <span ref={timeLabelRef}>{formatTime(currentTime)}</span>{' '}
              <span className="text-[#737373]">/ {formatTime(duration)}</span>
            </span>

            {/* Level Editor / Visual Editor Mode Toggle */}
            <div
              className={`inline-flex border p-0.5 sm:ml-2 ${
                isDesk ? 'border-[#171513]/25 bg-[#F3EFE4]' : 'border-[#D4D4D4] bg-[#FAFAFA]'
              }`}
              role="tablist"
              aria-label={tr('Editor mode', 'Modo del editor')}
            >
              <button
                type="button"
                role="tab"
                aria-selected={editorMode === 'chart'}
                onClick={() => setEditorMode('chart')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer sm:py-1 ${
                  editorMode === 'chart'
                    ? 'bg-[#0A0A0A] text-[#FFFFFF]'
                    : 'text-[#525252] hover:text-[#0A0A0A]'
                }`}
              >
                <PenTool className="h-3.5 w-3.5" />
                <span>{tr('Level editor', 'Editor de nivel')}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={editorMode === 'visual'}
                onClick={() => setEditorMode('visual')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer sm:py-1 ${
                  editorMode === 'visual'
                    ? 'bg-[#B91C1C] text-[#FFFFFF]'
                    : 'text-[#525252] hover:text-[#0A0A0A]'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>{tr('Visual editor', 'Editor visual')}</span>
              </button>
            </div>

            <div
              className={`inline-flex border p-0.5 sm:ml-2 ${
                isDesk ? 'border-[#171513]/25 bg-[#F3EFE4]' : 'border-[#D4D4D4] bg-[#FAFAFA]'
              }`}
            >
              {([0.5, 0.75, 1] as const).map((rate) => (
                <button
                  key={rate}
                  type="button"
                  onClick={() => handleRateChange(rate)}
                  className={`px-2.5 py-1.5 font-mono text-xs tabular-nums whitespace-nowrap shrink-0 cursor-pointer sm:py-1 ${
                    playbackRate === rate
                      ? 'bg-[#0A0A0A] text-[#FFFFFF]'
                      : 'text-[#525252] hover:text-[#0A0A0A]'
                  }`}
                >
                  {rate}x
                </button>
              ))}
            </div>

            {/* Copy / Paste 4-beat segments */}
            <div className="inline-flex items-center gap-1.5 sm:ml-1">
              <button
                type="button"
                disabled={events.length === 0}
                onClick={handleCopyBar}
                title={tr(
                  'Copy gestures for the next 4 beats from the playhead',
                  'Copiar gestos de los próximos 4 pulsos desde el cursor'
                )}
                className={`inline-flex h-9 items-center gap-1 border px-2.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                  events.length > 0
                    ? isDesk
                      ? 'border-[#171513]/25 bg-[#FAF8F2] text-[#171513] cursor-pointer hover:bg-[#F3EFE4]'
                      : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A] cursor-pointer hover:bg-[#F5F5F5]'
                    : isDesk
                      ? 'border-[#E5E0D4] bg-[#F3EFE4] text-[#A3A3A3] cursor-not-allowed'
                      : 'border-[#E5E5E5] bg-[#FAFAFA] text-[#A3A3A3] cursor-not-allowed'
                }`}
              >
                <ClipboardCopy className="h-3.5 w-3.5" />
                <span>{tr('Copy 4 beats', 'Copiar 4 pulsos')}</span>
              </button>
              <button
                type="button"
                disabled={copiedPattern.length === 0}
                onClick={handlePasteAtPlayhead}
                title={tr(
                  'Paste copied section at playhead position',
                  'Pegar sección copiada en la posición del cursor'
                )}
                className={`inline-flex h-9 items-center gap-1 border px-2.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                  copiedPattern.length > 0
                    ? isDesk
                      ? 'border-[#171513] bg-[#FAF8F2] text-[#171513] cursor-pointer hover:bg-[#171513] hover:text-[#FAF8F2]'
                      : 'border-[#0A0A0A] bg-[#FFFFFF] text-[#0A0A0A] cursor-pointer hover:bg-[#0A0A0A] hover:text-[#FFFFFF]'
                    : isDesk
                      ? 'border-[#E5E0D4] bg-[#F3EFE4] text-[#A3A3A3] cursor-not-allowed'
                      : 'border-[#E5E5E5] bg-[#FAFAFA] text-[#A3A3A3] cursor-not-allowed'
                }`}
              >
                <ClipboardPaste className="h-3.5 w-3.5" />
                <span>
                  {tr('Paste', 'Pegar')}
                  {copiedPattern.length > 0 ? ` (${copiedPattern.length})` : ''}
                </span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 sm:gap-4">
            <label className="flex items-center gap-2 text-xs font-medium text-[#525252]">
              <span>BPM</span>
              <input
                type="number"
                min={40}
                max={260}
                value={bpm}
                onChange={(e) => setBpm(Number(e.target.value))}
                className={`w-16 border px-2 py-1 font-mono text-xs tabular-nums text-[#0A0A0A] ${
                  isDesk ? 'border-[#171513]/25 bg-[#FAF8F2]' : 'border-[#D4D4D4] bg-[#FFFFFF]'
                }`}
              />
            </label>

            <button
              type="button"
              onClick={() => setMetronomeEnabled((v) => !v)}
              className={`inline-flex h-8 items-center gap-1.5 border px-2.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                metronomeEnabled
                  ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                  : isDesk
                    ? 'border-[#171513]/25 bg-[#FAF8F2] text-[#525252] hover:text-[#171513]'
                    : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#525252] hover:text-[#0A0A0A]'
              }`}
              title={tr('Toggle metronome click during playback', 'Activar o desactivar clic de metrónomo al reproducir')}
            >
              <span>
                {metronomeEnabled
                  ? tr('Metronome: On', 'Metrónomo: Sí')
                  : tr('Metronome: Off', 'Metrónomo: No')}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setPreviewNoteClicks((v) => !v)}
              className={`inline-flex h-8 items-center gap-1.5 border px-2.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                previewNoteClicks
                  ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                  : isDesk
                    ? 'border-[#171513]/25 bg-[#FAF8F2] text-[#525252] hover:text-[#171513]'
                    : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#525252] hover:text-[#0A0A0A]'
              }`}
              title={tr(
                'Play a soft tick each time the playhead crosses a placed gesture',
                'Reproducir un clic suave cuando el cursor pasa por encima de un gesto'
              )}
            >
              <Volume2 className="h-3.5 w-3.5" />
              <span>
                {previewNoteClicks
                  ? tr('Note tick: On', 'Clic notas: Sí')
                  : tr('Note tick: Off', 'Clic notas: No')}
              </span>
            </button>

            <div className="flex items-center gap-1.5">
              <span className="text-xs font-medium text-[#525252]">{tr('Grid', 'Rejilla')}</span>
              <div
                className={`inline-flex border p-0.5 ${
                  isDesk ? 'border-[#171513]/25 bg-[#F3EFE4]' : 'border-[#D4D4D4] bg-[#FAFAFA]'
                }`}
              >
                {(
                  [
                    { val: 0, label: tr('Free', 'Libre') },
                    { val: 1, label: '1/1' },
                    { val: 2, label: '1/2' },
                    { val: 4, label: '1/4' },
                  ] as const
                ).map((s) => (
                  <button
                    key={s.val}
                    type="button"
                    onClick={() => setSnapDivisor(s.val)}
                    className={`px-2 py-1 font-mono text-xs whitespace-nowrap shrink-0 cursor-pointer ${
                      snapDivisor === s.val
                        ? 'bg-[#0A0A0A] text-[#FFFFFF]'
                        : 'text-[#525252] hover:text-[#0A0A0A]'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            <div
              className={`inline-flex items-center border ${
                isDesk ? 'border-[#171513]/25 bg-[#FAF8F2]' : 'border-[#D4D4D4] bg-[#FFFFFF]'
              }`}
            >
              <button
                type="button"
                onClick={() => setPxPerSec((p) => Math.max(50, p - 25))}
                className={`p-2 text-[#0A0A0A] cursor-pointer ${isDesk ? 'hover:bg-[#F3EFE4]' : 'hover:bg-[#F5F5F5]'}`}
                title={tr('Zoom out', 'Alejar')}
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <span className="px-2 font-mono text-xs tabular-nums text-[#525252]">
                {pxPerSec}px/s
              </span>
              <button
                type="button"
                onClick={() => setPxPerSec((p) => Math.min(260, p + 25))}
                className={`p-2 text-[#0A0A0A] cursor-pointer ${isDesk ? 'hover:bg-[#F3EFE4]' : 'hover:bg-[#F5F5F5]'}`}
                title={tr('Zoom in', 'Acercar')}
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Scrollable Waveform + Event Timeline + Tactile Full-Song Navigator Bar */}
        <div className={`w-full overflow-hidden ${isDesk ? 'paper-sheet' : 'border border-[#D4D4D4] bg-[#FFFFFF]'}`}>
          <div
            ref={timelineScrollRef}
            className="w-full overflow-x-auto no-scrollbar"
          >
            <canvas
              ref={timelineCanvasRef}
              onPointerDown={handleTimelinePointerDown}
              onPointerMove={handleTimelinePointerMove}
              onPointerUp={handleTimelinePointerUp}
              onPointerCancel={handleTimelinePointerUp}
              style={{ cursor: timelineCursor }}
              className="ink-canvas block"
            />
          </div>

          {/* Dedicated mobile/tablet full-song timeline bar replacing native scrollbar */}
          <div
            className={`flex items-center border-t ${
              isDesk ? 'border-[#E5E0D4] bg-[#F3EFE4]' : 'border-[#D4D4D4] bg-[#FAFAFA]'
            }`}
          >
            <button
              type="button"
              onClick={() => seekTo(currentTime - 5, true)}
              aria-label={tr('Back 5 seconds', 'Retroceder 5 segundos')}
              title={tr('Back 5 seconds', 'Retroceder 5 segundos')}
              className={`flex h-11 w-11 shrink-0 items-center justify-center border-r cursor-pointer ${
                isDesk
                  ? 'border-[#E5E0D4] bg-[#FAF8F2] text-[#171513] active:bg-[#E5E0D4] hover:bg-[#F3EFE4]'
                  : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A] active:bg-[#E5E5E5] hover:bg-[#F5F5F5]'
              }`}
            >
              <ChevronLeft className="h-4 w-4" />
            </button>

            <div className="relative h-11 flex-1 touch-none select-none">
              <canvas
                ref={overviewCanvasRef}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  overviewDraggingRef.current = true;
                  try {
                    e.currentTarget.setPointerCapture(e.pointerId);
                  } catch {}
                  scrubOverviewAtClientX(e.clientX);
                }}
                onPointerMove={(e) => {
                  if (!overviewDraggingRef.current) return;
                  e.stopPropagation();
                  scrubOverviewAtClientX(e.clientX);
                }}
                onPointerUp={(e) => {
                  overviewDraggingRef.current = false;
                  try {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  } catch {}
                }}
                onPointerCancel={() => {
                  overviewDraggingRef.current = false;
                }}
                className="ink-canvas block h-full w-full cursor-pointer"
              />
            </div>

            <button
              type="button"
              onClick={() => seekTo(currentTime + 5, true)}
              aria-label={tr('Forward 5 seconds', 'Avanzar 5 segundos')}
              title={tr('Forward 5 seconds', 'Avanzar 5 segundos')}
              className={`flex h-11 w-11 shrink-0 items-center justify-center border-l cursor-pointer ${
                isDesk
                  ? 'border-[#E5E0D4] bg-[#FAF8F2] text-[#171513] active:bg-[#E5E0D4] hover:bg-[#F3EFE4]'
                  : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A] active:bg-[#E5E5E5] hover:bg-[#F5F5F5]'
              }`}
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        {editorMode === 'visual' && (
          <div
            className={`flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 text-[11px] ${
              isDesk
                ? 'border border-[#B91C1C]/35 bg-[#FAF8F2] text-[#171513]'
                : 'border border-[#B91C1C]/30 bg-[#FEF2F2] text-[#0A0A0A]'
            }`}
          >
            <span>
              {tr(
                'Visual timeline: drag dim/video bands to move, drag edges to resize, or drag brush dots along the waveform (Shift = free timing).',
                'Línea visual: arrastra bandas de oscurecimiento/video para moverlas, sus bordes para redimensionarlas o los puntos de pincel en la onda (Shift = tiempo libre).'
              )}
            </span>
          </div>
        )}

        {editorMode === 'visual' ? (
          <LevelCustomizePanel
            theme={theme}
            duration={duration}
            getCurrentTime={() => audioRef.current?.getCurrentTime() ?? currentTimeRef.current}
            onSeek={(t) => seekTo(t, true)}
            onOpenSettings={() => setShowCustomizeModal(true)}
            activePenConfig={activePenConfig}
            selectedZoneId={selectedVisualId}
            onSelectZone={setSelectedVisualId}
            bgDimZones={bgDimZones}
            onChangeBgDimZones={setBgDimZones}
            penChangeZones={penChangeZones}
            onChangePenChangeZones={setPenChangeZones}
            videoOnlyZones={videoOnlyZones}
            onChangeVideoOnlyZones={setVideoOnlyZones}
            suggestedPen={suggestedPen}
            suggestedPenLabel={suggestedPenLabel}
            onChangeSuggestedPen={(pen, label) => {
              setSuggestedPen(pen);
              setSuggestedPenLabel(label);
            }}
            ambientEffect={ambientEffect}
            onChangeAmbientEffect={setAmbientEffect}
            ambientIntensity={ambientIntensity}
            onChangeAmbientIntensity={setAmbientIntensity}
            paperTint={paperTint}
            onChangePaperTint={setPaperTint}
            subtleVignette={subtleVignette}
            onChangeSubtleVignette={setSubtleVignette}
            subtleBeatPulse={subtleBeatPulse}
            onChangeSubtleBeatPulse={setSubtleBeatPulse}
          />
        ) : (
        /* Bottom Composer Grid: Live Ink Pad (Left) | 8-Direction Compass (Right) | Selected Note Inspector */
        <div className="grid gap-4 md:grid-cols-2">
          {/* Left (always first, expands full-width & taller when live recording): Live Swipe Pad */}
          <section
            className={`flex flex-col p-4 transition-all ${
              isDesk
                ? liveRecordMode
                  ? 'paper-sheet ring-2 ring-[#0A0A0A] md:col-span-2'
                  : 'paper-sheet'
                : liveRecordMode
                  ? 'border border-[#0A0A0A] bg-[#FFFFFF] md:col-span-2'
                  : 'border border-[#E5E5E5] bg-[#FFFFFF]'
            }`}
          >
            <div className={`flex flex-wrap items-center justify-between gap-2 border-b pb-3 ${isDesk ? 'border-[#E5E0D4]' : 'border-[#F0F0F0]'}`}>
              <h2 className="font-display text-sm font-semibold text-[#0A0A0A]">
                {tr('Live recording pad', 'Panel de grabación en vivo')}
              </h2>
              <button
                type="button"
                onClick={() => setLiveRecordMode((v) => !v)}
                className={`inline-flex min-h-[38px] items-center gap-1.5 border px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  liveRecordMode
                    ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                    : isDesk
                      ? 'border-[#171513]/25 bg-[#FAF8F2] text-[#171513] hover:bg-[#F3EFE4]'
                      : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A] hover:bg-[#F5F5F5]'
                }`}
              >
                <Circle className={`h-2.5 w-2.5 ${liveRecordMode ? 'fill-white' : ''}`} />
                <span>
                  {liveRecordMode
                    ? tr('Recording on playback', 'Grabando al reproducir')
                    : tr('Arm live record', 'Armar grabación en vivo')}
                </span>
              </button>
            </div>

            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'flick', en: 'Swipe', es: 'Deslizar' },
                  { id: 'catch', en: 'Catch (hold)', es: 'Mantener' },
                  { id: 'stretch', en: 'Stretch (slow)', es: 'Estirar' },
                ] as Array<{ id: FlickKind; en: string; es: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setInsertKind(opt.id)}
                  className={`border px-2.5 py-1 text-[11px] font-medium cursor-pointer transition-colors ${
                    insertKind === opt.id
                      ? opt.id === 'flick'
                        ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                        : 'border-[#B91C1C] bg-[#B91C1C] text-[#FFFFFF]'
                      : isDesk
                        ? 'border-[#171513]/25 bg-[#FAF8F2] text-[#57524C] hover:text-[#171513]'
                        : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#525252] hover:bg-[#F5F5F5]'
                  }`}
                >
                  {lang === 'es' ? opt.es : opt.en}
                </button>
              ))}
              {insertKind === 'stretch' && (
                <label className="ml-auto inline-flex items-center gap-1 text-[11px] text-[#525252]">
                  <span>{tr('Dur.', 'Dur.')}</span>
                  <input
                    type="number"
                    min={0.35}
                    max={4}
                    step={0.05}
                    value={insertStretchSec}
                    onChange={(e) => setInsertStretchSec(normalizeStretchDuration(Number(e.target.value)))}
                    className={`w-14 border px-1.5 py-0.5 font-mono text-[11px] tabular-nums ${
                      isDesk ? 'border-[#171513]/25 bg-[#FAF8F2] text-[#171513]' : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A]'
                    }`}
                  />
                  <span>s</span>
                </label>
              )}
            </div>

            <div className="mt-3 flex-1">
              <canvas
                ref={padCanvasRef}
                onPointerDown={handlePadPointerDown}
                onPointerMove={handlePadPointerMove}
                onPointerUp={handlePadPointerUp}
                onPointerCancel={handlePadPointerUp}
                className={`ink-canvas w-full border transition-all ${
                  isDesk ? 'border-[#E5E0D4]' : 'border-[#E5E5E5]'
                } ${liveRecordMode ? 'h-80 sm:h-96' : 'h-52'}`}
              />
            </div>
            <p className="mt-2 text-xs text-[#525252]">
              {liveRecordMode
                ? insertKind === 'stretch'
                  ? tr(
                      'Press and hold in a direction while playing to record a slow stretch arrow.',
                      'Mantén pulsado en una dirección al reproducir para grabar una flecha de estiramiento.'
                    )
                  : tr(
                      'Swipe fast = Flick. Hold still = Catch. Keep holding & drag around the circle for consecutive Catch notes.',
                      'Deslizar rápido = Flecha. Mantener quieto = Mantener. Arrastra girando por el círculo para poner seguidos.'
                    )
                : tr(
                    'Arm recording and press Play to capture gestures live.',
                    'Arma la grabación y pulsa Reproducir para capturar gestos en vivo.'
                  )}
            </p>
          </section>

          {/* Right (or below when pad expanded): 8-Direction Builder */}
          <section className={`p-4 ${isDesk ? 'paper-sheet' : 'border border-[#E5E5E5] bg-[#FFFFFF]'}`}>
            <div className={`flex flex-wrap items-center justify-between gap-2 border-b pb-3 ${isDesk ? 'border-[#E5E0D4]' : 'border-[#F0F0F0]'}`}>
              <h2 className="font-display text-sm font-semibold text-[#0A0A0A]">
                {tr(`Insert arrow at ${formatTime(currentTime)}`, `Insertar flecha en ${formatTime(currentTime)}`)}
              </h2>
              <div className="flex items-center gap-2">
                <div
                  className={`inline-flex border p-0.5 ${
                    isDesk ? 'border-[#171513]/25 bg-[#F3EFE4]' : 'border-[#D4D4D4] bg-[#FAFAFA]'
                  }`}
                  title={tr('Auto-advance cursor after inserting from compass', 'Avance automático del cursor tras insertar')}
                >
                  {(
                    [
                      { id: 'grid', en: 'Step: Grid', es: 'Paso: Rejilla' },
                      { id: 'beat', en: '1 beat', es: '1 pulso' },
                      { id: 'stay', en: 'Stay', es: 'Quieto' },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setCompassStepMode(m.id)}
                      className={`px-2 py-0.5 text-[10px] font-medium cursor-pointer ${
                        compassStepMode === m.id
                          ? 'bg-[#0A0A0A] text-[#FFFFFF]'
                          : 'text-[#525252] hover:text-[#0A0A0A]'
                      }`}
                    >
                      {lang === 'es' ? m.es : m.en}
                    </button>
                  ))}
                </div>
                <span className="font-mono text-[11px] font-medium text-[#525252]">
                  {events.length} {tr('gestures', 'gestos')}
                </span>
              </div>
            </div>

            <div className="mt-4 flex flex-col items-center gap-4">
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                {(
                  [
                    { id: 'flick', en: 'Swipe', es: 'Deslizar' },
                    { id: 'catch', en: 'Catch', es: 'Mantener' },
                    { id: 'stretch', en: 'Stretch', es: 'Estirar' },
                  ] as Array<{ id: FlickKind; en: string; es: string }>
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setInsertKind(opt.id)}
                    className={`border px-2.5 py-1 text-[11px] font-medium cursor-pointer transition-colors ${
                      insertKind === opt.id
                        ? opt.id === 'flick'
                          ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                          : 'border-[#B91C1C] bg-[#B91C1C] text-[#FFFFFF]'
                        : isDesk
                          ? 'border-[#171513]/25 bg-[#FAF8F2] text-[#57524C] hover:text-[#171513]'
                          : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#525252] hover:bg-[#F5F5F5]'
                    }`}
                  >
                    {lang === 'es' ? opt.es : opt.en}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-3 gap-2 shrink-0">
                {COMPASS_GRID.map((dirIdx, cellIdx) => {
                  if (dirIdx === null) {
                    return (
                      <div
                        key={`center-${cellIdx}`}
                        className={`flex h-16 w-16 items-center justify-center border text-[10px] font-medium text-[#525252] text-center px-1 ${
                          isDesk ? 'border-[#E5E0D4] bg-[#F3EFE4]' : 'border-[#E5E5E5] bg-[#FAFAFA]'
                        }`}
                      >
                        {insertKind === 'catch'
                          ? tr('Catch', 'Mantener')
                          : insertKind === 'stretch'
                            ? tr('Stretch', 'Estirar')
                            : tr('Swipe', 'Deslizar')}
                      </div>
                    );
                  }
                  const meta = DIRECTIONS[dirIdx];
                  return (
                    <button
                      key={meta.index}
                      type="button"
                      onClick={() => insertDirectionFromCompass(meta.index)}
                      title={`${localizeDirectionName(meta.index, lang)} (${meta.short})`}
                      className={`flex h-16 w-16 flex-col items-center justify-center border cursor-pointer transition-colors ${
                        insertKind === 'flick'
                          ? isDesk
                            ? 'border-[#171513] bg-[#FAF8F2] text-[#171513] hover:bg-[#171513] hover:text-[#FAF8F2]'
                            : 'border-[#0A0A0A] bg-[#FFFFFF] text-[#0A0A0A] hover:bg-[#0A0A0A] hover:text-[#FFFFFF]'
                          : 'border-[#B91C1C] bg-[#FAF8F2] text-[#B91C1C] hover:bg-[#B91C1C] hover:text-[#FFFFFF]'
                      }`}
                    >
                      <span className="text-lg leading-none font-bold">{meta.symbol}</span>
                      <span className="mt-1 text-[10px] font-medium leading-none">{meta.short}</span>
                    </button>
                  );
                })}
              </div>

              <p className="text-center text-xs leading-relaxed text-[#525252]">
                {tr(
                  'Tap a direction to insert at the playhead. Drag markers on the timeline (hold Shift for free timing).',
                  'Toca una dirección para insertar en el cursor. Arrastra los marcadores arriba (mantén Shift para ajuste libre).'
                )}
              </p>
            </div>
          </section>

          {/* Right: Selected Event Inspector */}
          <section className={`p-4 md:col-span-2 ${isDesk ? 'paper-sheet' : 'border border-[#E5E5E5] bg-[#FFFFFF]'}`}>
            <div className={`flex items-center justify-between border-b pb-3 ${isDesk ? 'border-[#E5E0D4]' : 'border-[#F0F0F0]'}`}>
              <h2 className="font-display text-sm font-semibold text-[#0A0A0A]">
                {tr('Selected element', 'Elemento seleccionado')}
              </h2>
              {selectedEvent && (
                <button
                  type="button"
                  onClick={handleDeleteSelected}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#525252] cursor-pointer hover:text-[#0A0A0A]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{tr('Delete', 'Eliminar')}</span>
                </button>
              )}
            </div>

            {!selectedEvent ? (
              <p className="mt-4 text-xs leading-relaxed text-[#525252]">
                {tr(
                  'Select any marker on the timeline above to edit its type, direction, duration, or exact timing.',
                  'Selecciona cualquier marcador en la línea de tiempo de arriba para editar su tipo, dirección, duración o tiempo exacto.'
                )}
              </p>
            ) : (
              <div className="mt-4 space-y-4">
                <div>
                  <span className="block text-xs font-medium text-[#525252]">
                    {tr('Type', 'Tipo')}
                  </span>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {(
                      [
                        { id: 'flick', en: 'Swipe', es: 'Deslizar' },
                        { id: 'catch', en: 'Catch (hold)', es: 'Mantener' },
                        { id: 'stretch', en: 'Stretch (slow)', es: 'Estirar' },
                      ] as Array<{ id: FlickKind; en: string; es: string }>
                    ).map((opt) => {
                      const active = (selectedEvent.kind ?? 'flick') === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            pushHistorySnapshot(events);
                            setEvents((prev) =>
                              prev.map((ev) =>
                                ev.id === selectedEvent.id
                                  ? {
                                      ...ev,
                                      kind: opt.id === 'flick' ? undefined : opt.id,
                                      durationSec:
                                        opt.id === 'stretch'
                                          ? normalizeStretchDuration(ev.durationSec ?? insertStretchSec)
                                          : undefined,
                                    }
                                  : ev
                              )
                            );
                          }}
                          className={`border px-2.5 py-1 text-xs font-medium cursor-pointer ${
                            active
                              ? opt.id === 'flick'
                                ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                                : 'border-[#B91C1C] bg-[#B91C1C] text-[#FFFFFF]'
                              : isDesk
                                ? 'border-[#171513]/25 bg-[#FAF8F2] text-[#171513] hover:bg-[#F3EFE4]'
                                : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A]'
                          }`}
                        >
                          {lang === 'es' ? opt.es : opt.en}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-wrap items-end gap-3">
                  <label className="block flex-1 min-w-[140px] text-xs font-medium text-[#525252]">
                    {tr('Time (seconds)', 'Tiempo (segundos)')}
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      max={duration}
                      value={selectedEvent.time}
                      onChange={(e) => {
                        const val = Math.max(0, Math.min(duration, Number(e.target.value) || 0));
                        pushHistorySnapshot(events);
                        setEvents((prev) =>
                          prev
                            .map((ev) =>
                              ev.id === selectedEvent.id ? { ...ev, time: val } : ev
                            )
                            .sort((a, b) => a.time - b.time)
                        );
                      }}
                      className={`mt-1 w-full border px-2.5 py-1.5 font-mono text-xs tabular-nums text-[#0A0A0A] ${
                        isDesk ? 'border-[#171513]/25 bg-[#FAF8F2]' : 'border-[#D4D4D4]'
                      }`}
                    />
                  </label>
                  <div className="flex flex-wrap items-center gap-1.5 pb-0.5">
                    {(() => {
                      const beatSec = 60 / Math.max(40, bpm || 120);
                      const nudges: Array<{ label: string; delta: number }> = [
                        { label: tr('-1 beat', '-1 pulso'), delta: -beatSec },
                        { label: '-0.05s', delta: -0.05 },
                        { label: '+0.05s', delta: 0.05 },
                        { label: tr('+1 beat', '+1 pulso'), delta: beatSec },
                      ];
                      return nudges.map((n) => (
                        <button
                          key={n.label}
                          type="button"
                          onClick={() => {
                            const next = Math.max(
                              0,
                              Math.min(duration, Math.round((selectedEvent.time + n.delta) * 1000) / 1000)
                            );
                            pushHistorySnapshot(events);
                            setEvents((prev) =>
                              prev
                                .map((ev) => (ev.id === selectedEvent.id ? { ...ev, time: next } : ev))
                                .sort((a, b) => a.time - b.time)
                            );
                          }}
                          className={`min-h-[38px] border px-2.5 py-1.5 font-mono text-xs font-medium cursor-pointer ${
                            isDesk
                              ? 'border-[#171513]/25 bg-[#FAF8F2] text-[#171513] hover:bg-[#F3EFE4]'
                              : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A] hover:bg-[#F5F5F5]'
                          }`}
                        >
                          {n.label}
                        </button>
                      ));
                    })()}
                  </div>
                </div>

                {selectedEvent.kind === 'stretch' && (
                  <label className="block text-xs font-medium text-[#525252]">
                    {tr('Stretch duration (seconds)', 'Duración del estiramiento (segundos)')}
                    <div className="mt-1 flex items-center gap-2">
                      <input
                        type="range"
                        min={0.35}
                        max={4}
                        step={0.05}
                        value={normalizeStretchDuration(selectedEvent.durationSec)}
                        onChange={(e) => {
                          const nextDur = normalizeStretchDuration(Number(e.target.value));
                          setEvents((prev) =>
                            prev.map((ev) =>
                              ev.id === selectedEvent.id ? { ...ev, durationSec: nextDur } : ev
                            )
                          );
                        }}
                        className="flex-1 accent-[#B91C1C] cursor-pointer"
                      />
                      <span className="w-12 text-right font-mono text-xs tabular-nums text-[#0A0A0A]">
                        {normalizeStretchDuration(selectedEvent.durationSec).toFixed(2)}s
                      </span>
                    </div>
                  </label>
                )}

                <div>
                  <span className="block text-xs font-medium text-[#525252]">
                    {tr('Direction', 'Dirección')}
                  </span>
                  <div className="mt-1.5 grid grid-cols-4 gap-1.5">
                    {DIRECTIONS.map((d) => (
                      <button
                        key={d.index}
                        type="button"
                        onClick={() => {
                          pushHistorySnapshot(events);
                          setEvents((prev) =>
                            prev.map((ev) =>
                              ev.id === selectedEvent.id
                                ? { ...ev, direction: d.index }
                                : ev
                            )
                          );
                        }}
                        title={localizeDirectionName(d.index, lang)}
                        className={`min-h-[40px] py-2 text-xs font-bold cursor-pointer border ${
                          selectedEvent.direction === d.index
                            ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                            : isDesk
                              ? 'border-[#171513]/25 bg-[#FAF8F2] text-[#171513] hover:bg-[#F3EFE4]'
                              : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A]'
                        }`}
                      >
                        {d.symbol} {d.short}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <button
                    type="button"
                    onClick={handleDuplicateSelected}
                    className={`flex min-h-[40px] items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium whitespace-nowrap cursor-pointer ${
                      isDesk
                        ? 'ink-btn-outline'
                        : 'rounded-md border border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A] hover:bg-[#F5F5F5]'
                    }`}
                  >
                    <CopyPlus className="h-3.5 w-3.5" />
                    <span>{tr('Duplicate (+1 beat)', 'Duplicar (+1 pulso)')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleQuantizeSelected}
                    className={`flex min-h-[40px] items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium whitespace-nowrap cursor-pointer ${
                      isDesk
                        ? 'ink-btn-outline'
                        : 'rounded-md border border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A] hover:bg-[#F5F5F5]'
                    }`}
                  >
                    <Magnet className="h-3.5 w-3.5" />
                    <span>{tr('Snap to grid', 'Ajustar a rejilla')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleFlipSelectedDirection}
                    className={`flex min-h-[40px] items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium whitespace-nowrap cursor-pointer ${
                      isDesk
                        ? 'ink-btn-outline'
                        : 'rounded-md border border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A] hover:bg-[#F5F5F5]'
                    }`}
                  >
                    <FlipHorizontal2 className="h-3.5 w-3.5" />
                    <span>{tr('Flip 180°', 'Invertir 180°')}</span>
                  </button>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => {
                      const targetT = snapTime(currentTimeRef.current);
                      pushHistorySnapshot(events);
                      setEvents((prev) =>
                        prev
                          .map((ev) =>
                            ev.id === selectedEvent.id ? { ...ev, time: targetT } : ev
                          )
                          .sort((a, b) => a.time - b.time)
                      );
                    }}
                    className={`flex min-h-[40px] items-center justify-center gap-1.5 border px-3 py-2 text-xs font-medium whitespace-nowrap cursor-pointer ${
                      isDesk
                        ? 'border-[#171513]/25 bg-[#FAF8F2] text-[#171513] hover:bg-[#E5E0D4]'
                        : 'rounded-md border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A] hover:bg-[#F5F5F5]'
                    }`}
                  >
                    <Magnet className="h-3.5 w-3.5" />
                    <span>{tr('Move note to playhead', 'Mover nota al cursor')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => seekTo(selectedEvent.time, true)}
                    className={`flex min-h-[40px] items-center justify-center gap-1.5 border px-3 py-2 text-xs font-medium whitespace-nowrap cursor-pointer ${
                      isDesk
                        ? 'border-[#171513]/20 bg-[#F3EFE4] text-[#171513] hover:bg-[#E5E0D4]'
                        : 'rounded-md border-[#E5E5E5] bg-[#FAFAFA] text-[#525252] hover:text-[#0A0A0A]'
                    }`}
                  >
                    <Play className="h-3 w-3" />
                    <span>{tr('Jump playhead to this note', 'Ir al tiempo de esta nota')}</span>
                  </button>
                </div>
              </div>
            )}

            {/* Clear all notes */}
            <div className={`mt-6 border-t pt-4 ${isDesk ? 'border-[#E5E0D4]' : 'border-[#F0F0F0]'}`}>
              {confirmClearAll ? (
                <div
                  className={`flex flex-col gap-2 border border-[#0A0A0A] p-3 text-center ${
                    isDesk ? 'bg-[#F3EFE4]' : 'bg-[#FAFAFA]'
                  }`}
                >
                  <span className="text-xs font-semibold text-[#0A0A0A]">
                    {tr('Delete all gestures in this beatmap?', '¿Eliminar todos los gestos de este mapa?')}
                  </span>
                  <div className="flex items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={handleDeleteAll}
                      className={`px-3 py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer ${
                        isDesk ? 'ink-btn-fill' : 'rounded bg-[#0A0A0A] text-[#FFFFFF] hover:bg-[#262626]'
                      }`}
                    >
                      {tr('Yes, delete all', 'Sí, borrar todo')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClearAll(false)}
                      className={`px-2.5 py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer ${
                        isDesk
                          ? 'ink-btn-outline'
                          : 'rounded border border-[#D4D4D4] bg-[#FFFFFF] text-[#525252] hover:bg-[#F5F5F5]'
                      }`}
                    >
                      {tr('Cancel', 'Cancelar')}
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={events.length === 0}
                  onClick={() => setConfirmClearAll(true)}
                  className={`flex w-full items-center justify-center gap-2 border px-3 py-2 text-xs font-medium whitespace-nowrap transition-colors ${
                    isDesk ? '' : 'rounded-md'
                  } ${
                    events.length > 0
                      ? isDesk
                        ? 'border-[#171513] bg-[#FAF8F2] text-[#171513] cursor-pointer hover:bg-[#171513] hover:text-[#FAF8F2]'
                        : 'border-[#0A0A0A] bg-[#FFFFFF] text-[#0A0A0A] cursor-pointer hover:bg-[#0A0A0A] hover:text-[#FFFFFF]'
                      : isDesk
                        ? 'border-[#E5E0D4] bg-[#F3EFE4] text-[#A3A3A3] cursor-not-allowed'
                        : 'border-[#E5E5E5] bg-[#FAFAFA] text-[#A3A3A3] cursor-not-allowed'
                  }`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{tr('Clear all', 'Limpiar todo')}</span>
                </button>
              )}
            </div>
          </section>
        </div>
        )}
      </main>

      {showCustomizeModal && (
        <LevelCustomizationModal
          theme={theme}
          levelId={level.id}
          initialTitle={title}
          initialSongArtist={songArtist}
          initialAuthor={author}
          initialDifficulty={difficulty}
          initialCoverImage={coverImage}
          initialHasVideo={hasBackgroundVideo}
          initialVideoFileName={videoFileName}
          initialVideoOpacity={videoOpacity}
          initialVideoMuted={videoMuted}
          initialLeadInSec={leadInSec}
          initialMinimalPlayUi={minimalPlayUi}
          onSaveCustomization={async (patch, resolvedVideo) => {
            setTitle(patch.title);
            setSongArtist(patch.songArtist);
            setAuthor(patch.author);
            setDifficulty(patch.difficulty);
            setCoverImage(patch.coverImage);
            setHasBackgroundVideo(patch.hasBackgroundVideo);
            setVideoFileName(patch.videoFileName);
            setVideoOpacity(patch.videoOpacity);
            setVideoMuted(patch.videoMuted);
            setLeadInSec(patch.leadInSec);
            setMinimalPlayUi(patch.minimalPlayUi);
            const updated = buildUpdatedLevel(patch);
            await onSave(updated, resolvedVideo);
            setSaveNotice(tr('Level settings saved', 'Configuración del nivel guardada'));
            window.setTimeout(() => setSaveNotice(null), 2200);
          }}
          onClose={() => setShowCustomizeModal(false)}
        />
      )}
    </div>
  );
}

function computeFlickRows(events: FlickNote[], pxPerSec: number): Map<string, number> {
  const rows = new Map<string, number>();
  const lastXByRow: number[] = [];
  for (const ev of events) {
    const x = ev.time * pxPerSec;
    let assigned = 0;
    while (assigned < lastXByRow.length && x - lastXByRow[assigned] < 28) {
      assigned += 1;
    }
    lastXByRow[assigned] = x;
    rows.set(ev.id, assigned);
  }
  return rows;
}
