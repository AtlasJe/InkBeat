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
  Pause,
  Play,
  Redo2,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Trash2,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { AudioEngine } from '../lib/audioEngine';
import { formatTime } from '../lib/format';
import { InkTrailEngine } from '../lib/inkTrail';
import {
  DIRECTIONS,
  normalizeFlickEvents,
  vectorToDirection,
  type DirectionIndex,
  type FlickNote,
  type LevelDifficulty,
  type LevelRecord,
  type VideoFileRecord,
} from '../types/game';
import {
  LevelCustomizationModal,
  type LevelCustomizationPatch,
} from './LevelCustomizationModal';

interface DirectionsEditorProps {
  level: LevelRecord;
  audioData: ArrayBuffer;
  initialPeaks?: number[];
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
  onSave,
  onExport,
  onTestPlay,
  onBack,
}: DirectionsEditorProps) {
  const [title, setTitle] = useState(level.title);
  const [author, setAuthor] = useState<string | undefined>(level.author);
  const [difficulty, setDifficulty] = useState<LevelDifficulty>(level.difficulty ?? 'normal');
  const [coverImage, setCoverImage] = useState<string | undefined>(level.coverImage);
  const [hasBackgroundVideo, setHasBackgroundVideo] = useState(Boolean(level.hasBackgroundVideo));
  const [videoFileName, setVideoFileName] = useState<string | undefined>(level.videoFileName);
  const [videoOpacity, setVideoOpacity] = useState<number>(level.videoOpacity ?? 42);
  const [videoMuted, setVideoMuted] = useState<boolean>(level.videoMuted ?? true);
  const [showCustomizeModal, setShowCustomizeModal] = useState(false);

  const [bpm, setBpm] = useState(level.bpm || 120);
  const [snapDivisor, setSnapDivisor] = useState<0 | 1 | 2 | 4>(2);
  const [events, setEvents] = useState<FlickNote[]>(() =>
    normalizeFlickEvents(level.directionEvents)
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [playbackRate, setPlaybackRate] = useState<0.5 | 0.75 | 1>(1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(level.duration);
  const [peaks, setPeaks] = useState<number[]>(initialPeaks ?? []);
  const [pxPerSec, setPxPerSec] = useState(110);
  const [liveRecordMode, setLiveRecordMode] = useState(false);
  const [metronomeEnabled, setMetronomeEnabled] = useState(false);
  const [copiedPattern, setCopiedPattern] = useState<
    Array<{ offset: number; direction: DirectionIndex }>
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
  const bpmRef = useRef(bpm);
  bpmRef.current = bpm;
  const lastMetronomeBeatRef = useRef(-1);

  const historyRef = useRef<{ past: FlickNote[][]; future: FlickNote[][] }>({
    past: [],
    future: [],
  });

  // Drag state on timeline
  const dragStateRef = useRef<{
    kind: 'scrub' | 'move-flick';
    eventId?: string;
    initialMouseX: number;
    initialTime: number;
    snapshotBeforeDrag?: FlickNote[];
  } | null>(null);

  // Live pad gesture tracking
  const livePadRef = useRef<{
    isDown: boolean;
    downX: number;
    downY: number;
    downTime: number;
  }>({
    isDown: false,
    downX: 0,
    downY: 0,
    downTime: 0,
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
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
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

  // Animation loop for playhead + timeline + live ink pad
  useEffect(() => {
    let raf = 0;
    const renderLoop = () => {
      const engine = audioRef.current;
      const nowTime = engine ? engine.getCurrentTime() : currentTime;
      if (engine && engine.isPlaying()) {
        setCurrentTime(nowTime);

        if (metronomeRef.current && bpmRef.current > 0) {
          const beatSec = 60 / Math.max(40, bpmRef.current);
          const beatIdx = Math.floor((nowTime + 0.006) / beatSec);
          if (beatIdx > lastMetronomeBeatRef.current) {
            lastMetronomeBeatRef.current = beatIdx;
            engine.playMetronomeClick(beatIdx % 4 === 0);
          }
        }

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

      drawTimeline(nowTime);
      drawOverview(nowTime);
      drawLivePad();
      raf = requestAnimationFrame(renderLoop);
    };
    raf = requestAnimationFrame(renderLoop);
    return () => cancelAnimationFrame(raf);
  });

  const drawTimeline = (playheadTime: number) => {
    const canvas = timelineCanvasRef.current;
    if (!canvas) return;
    const totalWidth = Math.max(800, Math.ceil(duration * pxPerSec) + 120);
    const height = 210;
    const dpr = window.devicePixelRatio || 1;

    if (canvas.width !== Math.floor(totalWidth * dpr) || canvas.height !== Math.floor(height * dpr)) {
      canvas.width = Math.floor(totalWidth * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${totalWidth}px`;
      canvas.style.height = `${height}px`;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Paper background
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, totalWidth, height);

    // Ruler band
    ctx.fillStyle = '#FAFAFA';
    ctx.fillRect(0, 0, totalWidth, 28);
    ctx.strokeStyle = '#E5E5E5';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, 28);
    ctx.lineTo(totalWidth, 28);
    ctx.stroke();

    // Beat grid if BPM valid
    if (bpm > 0) {
      const beatSec = 60 / bpm;
      const subStep = snapDivisor > 0 ? beatSec / snapDivisor : beatSec;
      const totalSteps = Math.ceil(duration / subStep);
      for (let i = 0; i <= totalSteps; i++) {
        const t = i * subStep;
        const x = t * pxPerSec;
        const isMainBeat = snapDivisor <= 1 || i % snapDivisor === 0;
        ctx.strokeStyle = isMainBeat ? '#E0E0E0' : '#F3F3F3';
        ctx.beginPath();
        ctx.moveTo(x, 28);
        ctx.lineTo(x, height);
        ctx.stroke();
      }
    }

    // Time ruler labels every 1s or 2s depending on zoom
    const secStep = pxPerSec < 75 ? 5 : pxPerSec < 120 ? 2 : 1;
    ctx.fillStyle = '#525252';
    ctx.font = '500 10px "JetBrains Mono", monospace';
    for (let s = 0; s <= Math.ceil(duration); s += secStep) {
      const x = s * pxPerSec;
      ctx.strokeStyle = '#A3A3A3';
      ctx.beginPath();
      ctx.moveTo(x, 18);
      ctx.lineTo(x, 28);
      ctx.stroke();
      ctx.fillText(formatTime(s, false), x + 4, 15);
    }

    // Waveform in center band (y: 44..136)
    if (peaks.length > 0 && duration > 0) {
      const waveCenterY = 90;
      const maxAmp = 42;
      ctx.fillStyle = '#D4D4D4';
      const barWidth = Math.max(1.5, (duration * pxPerSec) / peaks.length);
      for (let i = 0; i < peaks.length; i++) {
        const t = (i / peaks.length) * duration;
        const x = t * pxPerSec;
        const h = Math.max(2, peaks[i] * maxAmp);
        ctx.fillRect(x, waveCenterY - h, barWidth, h * 2);
      }
    }

    // Lane divider for notes (y: 142..200)
    ctx.strokeStyle = '#EAEAEA';
    ctx.beginPath();
    ctx.moveTo(0, 142);
    ctx.lineTo(totalWidth, 142);
    ctx.stroke();

    // Draw events (stagger overlapping flicks vertically so stacked arrows remain visible)
    const flickRows = computeFlickRows(events, pxPerSec);
    for (let idx = 0; idx < events.length; idx++) {
      const ev = events[idx];
      const isSelected = ev.id === selectedId;
      const x = ev.time * pxPerSec;
      const row = flickRows.get(ev.id) ?? 0;
      const y = row === 0 ? 174 : 174 - Math.min(2, row) * 18;
      const dir = DIRECTIONS[ev.direction];

      ctx.save();
      if (row > 0) {
        ctx.strokeStyle = '#737373';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(x, 146);
        ctx.lineTo(x, 194);
        ctx.stroke();
      }
      ctx.fillStyle = isSelected ? '#0A0A0A' : '#FFFFFF';
      ctx.strokeStyle = '#0A0A0A';
      ctx.lineWidth = isSelected ? 2.5 : 1.75;
      ctx.beginPath();
      ctx.arc(x, y, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = isSelected ? '#FFFFFF' : '#0A0A0A';
      ctx.font = '700 14px "DM Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(dir.symbol, x, y + 1);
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
    ctx.fillStyle = '#F5F5F5';
    ctx.fillRect(0, 0, w, h);

    // Mini waveform across full song
    if (peaks.length > 0) {
      const centerY = h * 0.45;
      const maxAmp = h * 0.28;
      ctx.fillStyle = '#D4D4D4';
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

    ctx.fillStyle = '#FAFAFA';
    ctx.fillRect(0, 0, rect.width, rect.height);

    // Subtle 8-direction crosshair
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    const r = Math.min(cx, cy) * 0.72;
    ctx.strokeStyle = '#E5E5E5';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    for (const d of DIRECTIONS) {
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + d.dx * r, cy + d.dy * r);
      ctx.stroke();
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
      setCurrentTime(t);
      setIsPlaying(false);
    } else {
      const startAt = currentTime >= duration - 0.05 ? 0 : currentTime;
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

  const handleTimelinePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = timelineCanvasRef.current;
    if (!canvas) return;
    if (e.pointerType === 'mouse') {
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {}
    }
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const t = Math.max(0, Math.min(duration, x / pxPerSec));

    if (y >= 142) {
      // Hit-test existing events in reverse draw order
      const flickRows = computeFlickRows(events, pxPerSec);
      for (let i = events.length - 1; i >= 0; i--) {
        const ev = events[i];
        const ex = ev.time * pxPerSec;
        const row = flickRows.get(ev.id) ?? 0;
        const ey = row === 0 ? 174 : 174 - Math.min(2, row) * 18;
        if (Math.abs(x - ex) <= 18 && Math.abs(y - ey) <= 18) {
          setSelectedId(ev.id);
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
    if (!drag || !canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const deltaT = (x - drag.initialMouseX) / pxPerSec;

    if (drag.kind === 'scrub') {
      seekTo(Math.max(0, Math.min(duration, x / pxPerSec)));
      return;
    }

    if (drag.kind === 'move-flick' && drag.eventId) {
      const nextTime = snapTime(drag.initialTime + deltaT);
      setEvents((prev) =>
        prev
          .map((ev) => (ev.id === drag.eventId ? { ...ev, time: nextTime } : ev))
          .sort((a, b) => a.time - b.time)
      );
    }
  };

  const handleTimelinePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = timelineCanvasRef.current;
    if (canvas && canvas.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }
    const drag = dragStateRef.current;
    if (drag?.kind === 'move-flick' && drag.eventId && drag.snapshotBeforeDrag) {
      const currentEv = eventsRef.current.find((ev) => ev.id === drag.eventId);
      if (currentEv && currentEv.time !== drag.initialTime) {
        pushHistorySnapshot(drag.snapshotBeforeDrag);
      }
    }
    dragStateRef.current = null;
  };

  const insertDirectionFromCompass = (dir: DirectionIndex) => {
    const t = snapTime(audioRef.current ? audioRef.current.getCurrentTime() : currentTime);
    const beatStep = bpm > 0 ? 60 / bpm : 0.5;

    const note: FlickNote = {
      id: crypto.randomUUID(),
      type: 'flick',
      time: t,
      direction: dir,
    };
    pushHistorySnapshot(events);
    setEvents((prev) => [...prev, note].sort((a, b) => a.time - b.time));
    setSelectedId(note.id);
    if (!isPlaying) {
      seekTo(Math.min(duration, t + beatStep));
    }
  };

  // Live swipe recording pad handlers
  const handlePadPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = padCanvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    inkRef.current.startStroke(x, y, e.pressure || 0.5);

    const t = audioRef.current ? audioRef.current.getCurrentTime() : currentTime;
    livePadRef.current = {
      isDown: true,
      downX: x,
      downY: y,
      downTime: t,
    };
  };

  const handlePadPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pad = livePadRef.current;
    const canvas = padCanvasRef.current;
    if (!pad.isDown || !canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    inkRef.current.addPoint(x, y, e.pressure || 0.5);
  };

  const handlePadPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = padCanvasRef.current;
    if (canvas && canvas.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }
    inkRef.current.endStroke();

    const pad = livePadRef.current;
    if (!pad.isDown) return;
    pad.isDown = false;

    if (!liveRecordMode || !isPlaying) return;
    const rect = canvas?.getBoundingClientRect();
    const x = rect ? e.clientX - rect.left : pad.downX;
    const y = rect ? e.clientY - rect.top : pad.downY;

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
    }
  };

  const selectedEvent = events.find((ev) => ev.id === selectedId) ?? null;

  const buildUpdatedLevel = (patch?: Partial<LevelCustomizationPatch>): LevelRecord => ({
    ...level,
    title: (patch?.title ?? title).trim() || level.title,
    author: patch ? patch.author : author,
    difficulty: patch ? patch.difficulty : difficulty,
    coverImage: patch ? patch.coverImage : coverImage,
    hasBackgroundVideo: patch ? patch.hasBackgroundVideo : hasBackgroundVideo,
    videoFileName: patch ? patch.videoFileName : videoFileName,
    videoOpacity: patch ? patch.videoOpacity : videoOpacity,
    videoMuted: patch ? patch.videoMuted : videoMuted,
    bpm: Math.max(40, Math.min(260, Number(bpm) || 120)),
    duration,
    directionEvents: [...events].sort((a, b) => a.time - b.time),
    updatedAt: Date.now(),
  });

  const handleSaveClick = async () => {
    const updated = buildUpdatedLevel();
    await onSave(updated);
    setSaveNotice('Saved locally');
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
    setSaveNotice('All gestures cleared');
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
        }))
      );
      setSaveNotice(`Copied ${inBar.length} gestures (4 beats)`);
    } else if (selectedEvent) {
      setCopiedPattern([{ offset: 0, direction: selectedEvent.direction }]);
      setSaveNotice('Copied selected gesture');
    } else {
      setSaveNotice('No gestures in these 4 beats');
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
    }));
    pushHistorySnapshot(events);
    setEvents((prev) => [...prev, ...added].sort((a, b) => a.time - b.time));
    setSelectedId(added[added.length - 1].id);
    setSaveNotice(`Pasted ${added.length} ${added.length === 1 ? 'gesture' : 'gestures'}`);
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
    };
    pushHistorySnapshot(events);
    setEvents((prev) => [...prev, dup].sort((a, b) => a.time - b.time));
    setSelectedId(dup.id);
    if (!isPlaying) seekTo(nextT);
  };

  return (
    <div className="mx-auto flex min-h-[100dvh] w-full max-w-[840px] flex-col bg-[#FAFAFA] md:border-x md:border-[#E5E5E5]">
      {/* Mobile/Tablet Studio Bar */}
      <header className="sticky top-0 z-20 border-b border-[#E5E5E5] bg-[#FFFFFF]/95 backdrop-blur px-3 py-2.5 pt-[calc(0.625rem+env(safe-area-inset-top))] sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                audioRef.current?.pause();
                await onSave(buildUpdatedLevel());
                onBack();
              }}
              className="inline-flex h-10 items-center gap-1 rounded-md border border-[#D4D4D4] bg-[#FFFFFF] px-2.5 text-xs font-medium text-[#0A0A0A] whitespace-nowrap shrink-0 cursor-pointer hover:bg-[#F5F5F5]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Library</span>
            </button>

            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              aria-label="Level title"
              className="min-w-0 flex-1 border-b border-transparent bg-transparent px-1 py-1 font-display text-sm font-semibold text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none sm:text-base"
            />
          </div>

          <div className="flex w-full flex-wrap items-center justify-between gap-1.5 sm:w-auto sm:justify-end">
            {saveNotice && (
              <span className="text-xs font-medium text-[#525252]">{saveNotice}</span>
            )}
            <div className="inline-flex items-center border border-[#D4D4D4] bg-[#FFFFFF]">
              <button
                type="button"
                disabled={!historyFlags.canUndo}
                onClick={handleUndo}
                aria-label="Undo"
                className={`inline-flex h-9 items-center gap-1 px-2.5 text-xs font-medium whitespace-nowrap ${
                  historyFlags.canUndo
                    ? 'text-[#0A0A0A] cursor-pointer hover:bg-[#F5F5F5]'
                    : 'text-[#A3A3A3] cursor-not-allowed'
                }`}
              >
                <Undo2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={!historyFlags.canRedo}
                onClick={handleRedo}
                aria-label="Redo"
                className={`inline-flex h-9 items-center gap-1 border-l border-[#D4D4D4] px-2.5 text-xs font-medium whitespace-nowrap ${
                  historyFlags.canRedo
                    ? 'text-[#0A0A0A] cursor-pointer hover:bg-[#F5F5F5]'
                    : 'text-[#A3A3A3] cursor-not-allowed'
                }`}
              >
                <Redo2 className="h-3.5 w-3.5" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => setShowCustomizeModal(true)}
              className="inline-flex h-9 items-center gap-1 rounded-md border border-[#D4D4D4] bg-[#FFFFFF] px-2.5 text-xs font-medium text-[#0A0A0A] whitespace-nowrap shrink-0 cursor-pointer hover:bg-[#F5F5F5]"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Customize</span>
            </button>
            <button
              type="button"
              onClick={() => void handleSaveClick()}
              className="inline-flex h-9 items-center gap-1 rounded-md border border-[#D4D4D4] bg-[#FFFFFF] px-2.5 text-xs font-medium text-[#0A0A0A] whitespace-nowrap shrink-0 cursor-pointer hover:bg-[#F5F5F5]"
            >
              <Save className="h-3.5 w-3.5" />
              <span>Save</span>
            </button>
            {onExport && (
              <button
                type="button"
                onClick={async () => {
                  const updated = buildUpdatedLevel();
                  await onSave(updated);
                  await onExport(updated);
                  setSaveNotice('Level exported');
                  window.setTimeout(() => setSaveNotice(null), 2000);
                }}
                aria-label="Export level"
                className="inline-flex h-9 items-center gap-1 rounded-md border border-[#D4D4D4] bg-[#FFFFFF] px-2.5 text-xs font-medium text-[#0A0A0A] whitespace-nowrap shrink-0 cursor-pointer hover:bg-[#F5F5F5]"
              >
                <Download className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              disabled={events.length === 0}
              onClick={() => void handleTestClick()}
              className={`inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                events.length === 0
                  ? 'bg-[#E5E5E5] text-[#737373] cursor-not-allowed'
                  : 'bg-[#0A0A0A] text-[#FFFFFF] cursor-pointer hover:bg-[#262626]'
              }`}
            >
              <Play className="h-3.5 w-3.5" />
              <span>Test</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Editor Body */}
      <main className="flex w-full flex-1 flex-col gap-4 px-3 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:px-5 sm:py-5">
        {/* Timeline Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 border border-[#E5E5E5] bg-[#FFFFFF] px-3 py-3 sm:gap-4 sm:px-4">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => seekTo(0, true)}
              className="inline-flex h-10 w-10 items-center justify-center border border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A] cursor-pointer hover:bg-[#F5F5F5] sm:h-9 sm:w-9"
              title="Return to start"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleTogglePlay}
              className="inline-flex h-10 items-center gap-1.5 bg-[#0A0A0A] px-4 text-xs font-medium text-[#FFFFFF] whitespace-nowrap shrink-0 cursor-pointer hover:bg-[#262626] sm:h-9"
            >
              {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              <span>{isPlaying ? 'Pause' : 'Play'}</span>
            </button>

            <span className="ml-1 font-mono text-xs font-medium tabular-nums text-[#0A0A0A] sm:ml-2 sm:text-sm">
              {formatTime(currentTime)} <span className="text-[#737373]">/ {formatTime(duration)}</span>
            </span>

            <div className="inline-flex border border-[#D4D4D4] bg-[#FAFAFA] p-0.5 sm:ml-2">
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
                title="Copy gestures for the next 4 beats from the playhead"
                className={`inline-flex h-9 items-center gap-1 border px-2.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                  events.length > 0
                    ? 'border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A] cursor-pointer hover:bg-[#F5F5F5]'
                    : 'border-[#E5E5E5] bg-[#FAFAFA] text-[#A3A3A3] cursor-not-allowed'
                }`}
              >
                <ClipboardCopy className="h-3.5 w-3.5" />
                <span>Copy 4 beats</span>
              </button>
              <button
                type="button"
                disabled={copiedPattern.length === 0}
                onClick={handlePasteAtPlayhead}
                title="Paste copied section at playhead position"
                className={`inline-flex h-9 items-center gap-1 border px-2.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                  copiedPattern.length > 0
                    ? 'border-[#0A0A0A] bg-[#FFFFFF] text-[#0A0A0A] cursor-pointer hover:bg-[#0A0A0A] hover:text-[#FFFFFF]'
                    : 'border-[#E5E5E5] bg-[#FAFAFA] text-[#A3A3A3] cursor-not-allowed'
                }`}
              >
                <ClipboardPaste className="h-3.5 w-3.5" />
                <span>Paste{copiedPattern.length > 0 ? ` (${copiedPattern.length})` : ''}</span>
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
                className="w-16 border border-[#D4D4D4] bg-[#FFFFFF] px-2 py-1 font-mono text-xs tabular-nums text-[#0A0A0A]"
              />
            </label>

            <button
              type="button"
              onClick={() => setMetronomeEnabled((v) => !v)}
              className={`inline-flex h-8 items-center gap-1.5 border px-2.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                metronomeEnabled
                  ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                  : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#525252] hover:text-[#0A0A0A]'
              }`}
              title="Toggle metronome click during playback"
            >
              <span>{metronomeEnabled ? 'Metronome: On' : 'Metronome: Off'}</span>
            </button>

            <div className="flex items-center gap-1.5">
              <span className="text-xs font-medium text-[#525252]">Grid</span>
              <div className="inline-flex border border-[#D4D4D4] bg-[#FAFAFA] p-0.5">
                {(
                  [
                    { val: 0, label: 'Free' },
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

            <div className="inline-flex items-center border border-[#D4D4D4] bg-[#FFFFFF]">
              <button
                type="button"
                onClick={() => setPxPerSec((p) => Math.max(50, p - 25))}
                className="p-2 text-[#0A0A0A] cursor-pointer hover:bg-[#F5F5F5]"
                title="Zoom out"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <span className="px-2 font-mono text-xs tabular-nums text-[#525252]">
                {pxPerSec}px/s
              </span>
              <button
                type="button"
                onClick={() => setPxPerSec((p) => Math.min(260, p + 25))}
                className="p-2 text-[#0A0A0A] cursor-pointer hover:bg-[#F5F5F5]"
                title="Zoom in"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Scrollable Waveform + Event Timeline + Tactile Full-Song Navigator Bar */}
        <div className="w-full border border-[#D4D4D4] bg-[#FFFFFF]">
          <div
            ref={timelineScrollRef}
            className="w-full overflow-x-auto no-scrollbar"
          >
            <canvas
              ref={timelineCanvasRef}
              onPointerDown={handleTimelinePointerDown}
              onPointerMove={handleTimelinePointerMove}
              onPointerUp={handleTimelinePointerUp}
              className="ink-canvas block cursor-crosshair"
            />
          </div>

          {/* Dedicated mobile/tablet full-song timeline bar replacing native scrollbar */}
          <div className="flex items-center border-t border-[#D4D4D4] bg-[#FAFAFA]">
            <button
              type="button"
              onClick={() => seekTo(currentTime - 5, true)}
              aria-label="Back 5 seconds"
              title="Back 5 seconds"
              className="flex h-11 w-11 shrink-0 items-center justify-center border-r border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A] cursor-pointer active:bg-[#E5E5E5] hover:bg-[#F5F5F5]"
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
              aria-label="Forward 5 seconds"
              title="Forward 5 seconds"
              className="flex h-11 w-11 shrink-0 items-center justify-center border-l border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A] cursor-pointer active:bg-[#E5E5E5] hover:bg-[#F5F5F5]"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Bottom Composer Grid: Live Ink Pad (Left) | 8-Direction Compass (Right) | Selected Note Inspector */}
        <div className="grid gap-4 md:grid-cols-2">
          {/* Left (always first, expands full-width & taller when live recording): Live Swipe Pad */}
          <section
            className={`flex flex-col border bg-[#FFFFFF] p-4 transition-all ${
              liveRecordMode
                ? 'border-[#0A0A0A] md:col-span-2'
                : 'border-[#E5E5E5]'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F0F0F0] pb-3">
              <h2 className="font-display text-sm font-semibold text-[#0A0A0A]">
                Live recording pad
              </h2>
              <button
                type="button"
                onClick={() => setLiveRecordMode((v) => !v)}
                className={`inline-flex min-h-[38px] items-center gap-1.5 border px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  liveRecordMode
                    ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                    : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A] hover:bg-[#F5F5F5]'
                }`}
              >
                <Circle className={`h-2.5 w-2.5 ${liveRecordMode ? 'fill-white' : ''}`} />
                <span>{liveRecordMode ? 'Recording on playback' : 'Arm live record'}</span>
              </button>
            </div>

            <div className="mt-3 flex-1">
              <canvas
                ref={padCanvasRef}
                onPointerDown={handlePadPointerDown}
                onPointerMove={handlePadPointerMove}
                onPointerUp={handlePadPointerUp}
                onPointerCancel={handlePadPointerUp}
                className={`ink-canvas w-full border border-[#E5E5E5] transition-all ${
                  liveRecordMode ? 'h-80 sm:h-96' : 'h-52'
                }`}
              />
            </div>
            <p className="mt-2 text-xs text-[#525252]">
              {liveRecordMode
                ? 'Play audio and swipe inside the pad with touch or stylus to record gestures in time.'
                : 'Arm recording and press Play to capture gestures live.'}
            </p>
          </section>

          {/* Right (or below when pad expanded): 8-Direction Builder */}
          <section className="border border-[#E5E5E5] bg-[#FFFFFF] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F0F0F0] pb-3">
              <h2 className="font-display text-sm font-semibold text-[#0A0A0A]">
                Insert arrow at {formatTime(currentTime)}
              </h2>
              <span className="font-mono text-[11px] font-medium text-[#525252]">
                {events.length} gestures
              </span>
            </div>

            <div className="mt-4 flex flex-col items-center gap-4">
              <div className="grid grid-cols-3 gap-2 shrink-0">
                {COMPASS_GRID.map((dirIdx, cellIdx) => {
                  if (dirIdx === null) {
                    return (
                      <div
                        key={`center-${cellIdx}`}
                        className="flex h-16 w-16 items-center justify-center border border-[#E5E5E5] bg-[#FAFAFA] text-[11px] font-medium text-[#525252]"
                      >
                        Swipe
                      </div>
                    );
                  }
                  const meta = DIRECTIONS[dirIdx];
                  return (
                    <button
                      key={meta.index}
                      type="button"
                      onClick={() => insertDirectionFromCompass(meta.index)}
                      title={`${meta.name} (${meta.short})`}
                      className="flex h-16 w-16 flex-col items-center justify-center border border-[#0A0A0A] bg-[#FFFFFF] text-[#0A0A0A] cursor-pointer transition-colors hover:bg-[#0A0A0A] hover:text-[#FFFFFF]"
                    >
                      <span className="text-lg leading-none font-bold">{meta.symbol}</span>
                      <span className="mt-1 text-[10px] font-medium leading-none">{meta.short}</span>
                    </button>
                  );
                })}
              </div>

              <p className="text-center text-xs leading-relaxed text-[#525252]">
                Tap a direction to add an arrow at the playhead or drag timeline markers with touch.
              </p>
            </div>
          </section>

          {/* Right: Selected Event Inspector */}
          <section className="border border-[#E5E5E5] bg-[#FFFFFF] p-4 md:col-span-2">
            <div className="flex items-center justify-between border-b border-[#F0F0F0] pb-3">
              <h2 className="font-display text-sm font-semibold text-[#0A0A0A]">
                Selected element
              </h2>
              {selectedEvent && (
                <button
                  type="button"
                  onClick={handleDeleteSelected}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#525252] cursor-pointer hover:text-[#0A0A0A]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Delete</span>
                </button>
              )}
            </div>

            {!selectedEvent ? (
              <p className="mt-4 text-xs leading-relaxed text-[#525252]">
                Select any marker on the timeline below to edit its direction or precise timing.
              </p>
            ) : (
              <div className="mt-4 space-y-4">
                <div className="text-xs text-[#525252]">
                  Type: <strong className="text-[#0A0A0A]">Swipe</strong>
                </div>
                <label className="block text-xs font-medium text-[#525252]">
                  Time (seconds)
                  <input
                    type="number"
                    step="0.02"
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
                    className="mt-1 w-full border border-[#D4D4D4] px-2.5 py-1.5 font-mono text-xs tabular-nums text-[#0A0A0A]"
                  />
                </label>
                <div>
                  <span className="block text-xs font-medium text-[#525252]">Direction</span>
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
                        className={`py-1.5 text-xs font-bold cursor-pointer border ${
                          selectedEvent.direction === d.index
                            ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                            : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A]'
                        }`}
                      >
                        {d.symbol} {d.short}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleDuplicateSelected}
                  className="flex w-full items-center justify-center gap-1.5 rounded-md border border-[#D4D4D4] bg-[#FFFFFF] px-3 py-2 text-xs font-medium text-[#0A0A0A] whitespace-nowrap cursor-pointer hover:bg-[#F5F5F5]"
                >
                  <CopyPlus className="h-3.5 w-3.5" />
                  <span>Duplicate (+1 beat)</span>
                </button>
              </div>
            )}

            {/* Clear all notes */}
            <div className="mt-6 border-t border-[#F0F0F0] pt-4">
              {confirmClearAll ? (
                <div className="flex flex-col gap-2 border border-[#0A0A0A] bg-[#FAFAFA] p-3 text-center">
                  <span className="text-xs font-semibold text-[#0A0A0A]">
                    Delete all gestures in this beatmap?
                  </span>
                  <div className="flex items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={handleDeleteAll}
                      className="rounded bg-[#0A0A0A] px-3 py-1.5 text-xs font-medium text-[#FFFFFF] whitespace-nowrap cursor-pointer hover:bg-[#262626]"
                    >
                      Yes, delete all
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClearAll(false)}
                      className="rounded border border-[#D4D4D4] bg-[#FFFFFF] px-2.5 py-1.5 text-xs font-medium text-[#525252] whitespace-nowrap cursor-pointer hover:bg-[#F5F5F5]"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={events.length === 0}
                  onClick={() => setConfirmClearAll(true)}
                  className={`flex w-full items-center justify-center gap-2 rounded-md border px-3 py-2 text-xs font-medium whitespace-nowrap transition-colors ${
                    events.length > 0
                      ? 'border-[#0A0A0A] bg-[#FFFFFF] text-[#0A0A0A] cursor-pointer hover:bg-[#0A0A0A] hover:text-[#FFFFFF]'
                      : 'border-[#E5E5E5] bg-[#FAFAFA] text-[#A3A3A3] cursor-not-allowed'
                  }`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Clear all</span>
                </button>
              )}
            </div>
          </section>
        </div>
      </main>

      {showCustomizeModal && (
        <LevelCustomizationModal
          levelId={level.id}
          initialTitle={title}
          initialAuthor={author}
          initialDifficulty={difficulty}
          initialCoverImage={coverImage}
          initialHasVideo={hasBackgroundVideo}
          initialVideoFileName={videoFileName}
          initialVideoOpacity={videoOpacity}
          initialVideoMuted={videoMuted}
          onSaveCustomization={async (patch, resolvedVideo) => {
            setTitle(patch.title);
            setAuthor(patch.author);
            setDifficulty(patch.difficulty);
            setCoverImage(patch.coverImage);
            setHasBackgroundVideo(patch.hasBackgroundVideo);
            setVideoFileName(patch.videoFileName);
            setVideoOpacity(patch.videoOpacity);
            setVideoMuted(patch.videoMuted);
            const updated = buildUpdatedLevel(patch);
            await onSave(updated, resolvedVideo);
            setSaveNotice('Customization saved');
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
