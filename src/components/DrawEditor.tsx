import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Circle,
  CopyPlus,
  Download,
  Eraser,
  FlipHorizontal2,
  FlipVertical2,
  Magnet,
  Pause,
  PenTool,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  Save,
  Scissors,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Undo2,
} from 'lucide-react';
import { AudioEngine } from '../lib/audioEngine';
import {
  computePolylineMetrics,
  detectStrokePauses,
  formatTime,
  getStrokeStateAtTime,
} from '../lib/format';
import { useLanguage } from '../lib/i18n';
import type {
  BgDimZone,
  DrawPoint,
  DrawStrokeEvent,
  LevelAmbientEffect,
  LevelDifficulty,
  LevelPaperTint,
  LevelRecord,
  PenChangeZone,
  PenConfig,
  VideoFileRecord,
  VideoOnlyZone,
} from '../types/game';
import {
  LevelCustomizationModal,
  type LevelCustomizationPatch,
} from './LevelCustomizationModal';
import { LevelCustomizePanel } from './LevelCustomizePanel';

interface DrawEditorProps {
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

const WIDTH_PRESETS = [
  { value: 0.04, en: 'Narrow', es: 'Estrecho' },
  { value: 0.058, en: 'Normal', es: 'Normal' },
  { value: 0.082, en: 'Wide', es: 'Ancho' },
] as const;

const STABILIZER_LEVELS = [0, 1, 2, 3, 4, 5] as const;

function processRecordedStrokePoints(rawPoints: DrawPoint[], stabLevel: number): DrawPoint[] {
  if (rawPoints.length < 3) return rawPoints;
  const pts = rawPoints.map((p) => ({ ...p }));
  const n = pts.length;

  // 1. Identify stationary pause spans & stabilize their coordinate to centroid
  const pauseRanges: Array<{ startIdx: number; endIdx: number; cx: number; cy: number }> = [];
  let idx = 0;
  while (idx < n - 1) {
    let minX = pts[idx].x;
    let maxX = pts[idx].x;
    let minY = pts[idx].y;
    let maxY = pts[idx].y;
    let j = idx + 1;
    while (j < n) {
      const nMinX = Math.min(minX, pts[j].x);
      const nMaxX = Math.max(maxX, pts[j].x);
      const nMinY = Math.min(minY, pts[j].y);
      const nMaxY = Math.max(maxY, pts[j].y);
      if (Math.hypot(nMaxX - nMinX, nMaxY - nMinY) > 0.022) break;
      minX = nMinX;
      maxX = nMaxX;
      minY = nMinY;
      maxY = nMaxY;
      j += 1;
    }
    const endIdx = j - 1;
    const dur = pts[endIdx].t - pts[idx].t;
    if (endIdx > idx && dur >= 0.2 && idx > 0 && endIdx < n - 1) {
      let sx = 0;
      let sy = 0;
      for (let k = idx; k <= endIdx; k++) {
        sx += pts[k].x;
        sy += pts[k].y;
      }
      const cnt = endIdx - idx + 1;
      const cx = sx / cnt;
      const cy = sy / cnt;
      for (let k = idx; k <= endIdx; k++) {
        pts[k].x = cx;
        pts[k].y = cy;
      }
      pauseRanges.push({ startIdx: idx, endIdx, cx, cy });
      idx = j;
      continue;
    }
    idx += 1;
  }

  const isPinnedPauseIdx = new Set<number>();
  const anchorSet = new Set<number>([0, n - 1]);
  for (const pr of pauseRanges) {
    anchorSet.add(pr.startIdx);
    anchorSet.add(pr.endIdx);
    for (let k = pr.startIdx; k <= pr.endIdx; k++) {
      isPinnedPauseIdx.add(k);
    }
  }

  // 2. Detect sharp directional corners (e.g., L-turn or Z-bend without long pause)
  const chordMinDist = 0.032;
  const cornerScores = new Array<number>(n).fill(0);
  for (let k = 2; k < n - 2; k++) {
    if (isPinnedPauseIdx.has(k)) continue;
    let b = k - 1;
    while (b > 0 && Math.hypot(pts[k].x - pts[b].x, pts[k].y - pts[b].y) < chordMinDist) {
      b -= 1;
    }
    let f = k + 1;
    while (f < n - 1 && Math.hypot(pts[f].x - pts[k].x, pts[f].y - pts[k].y) < chordMinDist) {
      f += 1;
    }
    const vInX = pts[k].x - pts[b].x;
    const vInY = pts[k].y - pts[b].y;
    const vOutX = pts[f].x - pts[k].x;
    const vOutY = pts[f].y - pts[k].y;
    const lenIn = Math.hypot(vInX, vInY);
    const lenOut = Math.hypot(vOutX, vOutY);
    if (lenIn < 0.02 || lenOut < 0.02) continue;
    const cosAng = Math.max(-1, Math.min(1, (vInX * vOutX + vInY * vOutY) / (lenIn * lenOut)));
    const angleDeg = (Math.acos(cosAng) * 180) / Math.PI;
    if (angleDeg >= 34) {
      cornerScores[k] = angleDeg;
    }
  }

  for (let k = 2; k < n - 2; k++) {
    if (cornerScores[k] <= 0) continue;
    let isLocalMax = true;
    for (let m = Math.max(1, k - 4); m <= Math.min(n - 2, k + 4); m++) {
      if (m !== k && cornerScores[m] > cornerScores[k]) {
        isLocalMax = false;
        break;
      }
    }
    if (isLocalMax) {
      anchorSet.add(k);
    }
  }

  const anchors = Array.from(anchorSet).sort((a, b) => a - b);
  const straightenedIdx = new Set<number>();

  // 3. Auto-straighten each sub-segment that closely approximates a straight line
  for (let s = 0; s < anchors.length - 1; s++) {
    const aIdx = anchors[s];
    const bIdx = anchors[s + 1];
    if (bIdx - aIdx < 2) continue;

    // Skip spans inside a stationary pause cluster
    let allPaused = true;
    for (let k = aIdx; k <= bIdx; k++) {
      if (!isPinnedPauseIdx.has(k)) {
        allPaused = false;
        break;
      }
    }
    if (allPaused) continue;

    const ax = pts[aIdx].x;
    const ay = pts[aIdx].y;
    const bx = pts[bIdx].x;
    const by = pts[bIdx].y;
    const abx = bx - ax;
    const aby = by - ay;
    const segLen = Math.hypot(abx, aby);
    if (segLen < 0.04) continue;

    const abLenSq = segLen * segLen;
    let maxPerp = 0;
    let validMonotonic = true;
    const projTs: number[] = [];

    for (let k = aIdx; k <= bIdx; k++) {
      const px = pts[k].x - ax;
      const py = pts[k].y - ay;
      const rawT = (px * abx + py * aby) / abLenSq;
      if (rawT < -0.09 || rawT > 1.09) {
        validMonotonic = false;
        break;
      }
      const clampedT = Math.max(0, Math.min(1, rawT));
      projTs.push(clampedT);
      const lx = ax + abx * clampedT;
      const ly = ay + aby * clampedT;
      const perp = Math.hypot(pts[k].x - lx, pts[k].y - ly);
      if (perp > maxPerp) maxPerp = perp;
    }

    const tol = Math.max(0.017, Math.min(0.036, segLen * 0.07));
    if (validMonotonic && maxPerp <= tol) {
      let runningT = 0;
      for (let k = aIdx + 1; k < bIdx; k++) {
        const localIdx = k - aIdx;
        runningT = Math.max(runningT, projTs[localIdx]);
        pts[k].x = ax + abx * runningT;
        pts[k].y = ay + aby * runningT;
        straightenedIdx.add(k);
      }
      straightenedIdx.add(aIdx);
      straightenedIdx.add(bIdx);
    }
  }

  // 4. Gentle Laplacian smoothing ONLY on curved segments when stabilizer > 0
  let finalPts = pts;
  if (stabLevel > 0 && n >= 4) {
    const passes = stabLevel >= 4 ? 2 : 1;
    const blend = Math.min(0.5, 0.22 + (stabLevel / 5) * 0.28);
    for (let pass = 0; pass < passes; pass++) {
      const smoothed = finalPts.map((pt) => ({ ...pt }));
      for (let i = 1; i < n - 1; i++) {
        if (anchorSet.has(i) || isPinnedPauseIdx.has(i) || straightenedIdx.has(i)) continue;
        const prev = finalPts[i - 1];
        const curr = finalPts[i];
        const next = finalPts[i + 1];
        const avgX = (prev.x + next.x) * 0.5;
        const avgY = (prev.y + next.y) * 0.5;
        smoothed[i].x = curr.x * (1 - blend) + avgX * blend;
        smoothed[i].y = curr.y * (1 - blend) + avgY * blend;
      }
      finalPts = smoothed;
    }
  }

  return finalPts;
}

function buildTimedPointsFromSketch(
  rawPoints: DrawPoint[],
  startTime: number,
  endTime: number,
  keepSketchPauses: boolean
): DrawPoint[] {
  const safeStart = Math.max(0, Number(startTime.toFixed(3)));
  const safeEnd = Math.max(safeStart + 0.15, Number(endTime.toFixed(3)));
  const span = safeEnd - safeStart;
  if (rawPoints.length < 2) {
    const pt = rawPoints[0] ?? { x: 0.5, y: 0.5, t: 0, pressure: 0.5 };
    return [
      { x: pt.x, y: pt.y, t: safeStart, pressure: pt.pressure },
      { x: pt.x, y: pt.y, t: safeEnd, pressure: pt.pressure },
    ];
  }

  if (keepSketchPauses) {
    const t0 = rawPoints[0].t;
    const t1 = rawPoints[rawPoints.length - 1].t;
    const rawSpan = Math.max(0.05, t1 - t0);
    return rawPoints.map((p, idx) => {
      const ratio = idx === rawPoints.length - 1 ? 1 : Math.max(0, Math.min(1, (p.t - t0) / rawSpan));
      return {
        x: Number(p.x.toFixed(4)),
        y: Number(p.y.toFixed(4)),
        t: Number((safeStart + ratio * span).toFixed(3)),
        pressure: p.pressure,
      };
    });
  }

  // Smooth uniform arc-length distribution across target duration so slow/careful sketching plays smoothly
  const cumDist: number[] = [0];
  let totalLen = 0;
  for (let i = 1; i < rawPoints.length; i++) {
    const seg = Math.hypot(rawPoints[i].x - rawPoints[i - 1].x, rawPoints[i].y - rawPoints[i - 1].y);
    totalLen += seg;
    cumDist.push(totalLen);
  }
  const denom = totalLen > 0.0005 ? totalLen : rawPoints.length - 1;
  return rawPoints.map((p, idx) => {
    const ratio =
      idx === rawPoints.length - 1
        ? 1
        : totalLen > 0.0005
          ? cumDist[idx] / denom
          : idx / (rawPoints.length - 1);
    return {
      x: Number(p.x.toFixed(4)),
      y: Number(p.y.toFixed(4)),
      t: Number((safeStart + ratio * span).toFixed(3)),
      pressure: p.pressure,
    };
  });
}

function rescaleStrokeWindow(
  stroke: DrawStrokeEvent,
  nextStart: number,
  nextEnd: number
): DrawStrokeEvent {
  const safeStart = Math.max(0, Number(nextStart.toFixed(3)));
  const safeEnd = Math.max(safeStart + 0.15, Number(nextEnd.toFixed(3)));
  const oldStart = stroke.startTime;
  const oldSpan = Math.max(0.05, stroke.endTime - oldStart);
  const newSpan = safeEnd - safeStart;
  return {
    ...stroke,
    startTime: safeStart,
    endTime: safeEnd,
    points: stroke.points.map((p, idx) => {
      const ratio =
        idx === stroke.points.length - 1
          ? 1
          : idx === 0
            ? 0
            : Math.max(0, Math.min(1, (p.t - oldStart) / oldSpan));
      return {
        ...p,
        t: Number((safeStart + ratio * newSpan).toFixed(3)),
      };
    }),
  };
}

export function DrawEditor({
  level,
  audioData,
  initialPeaks,
  theme = 'classic',
  activePenConfig,
  onSave,
  onExport,
  onTestPlay,
  onBack,
}: DrawEditorProps) {
  const isDesk = theme === 'desk';
  const { lang, tr } = useLanguage();
  const isDeskRef = useRef(isDesk);
  isDeskRef.current = isDesk;
  const langRef = useRef(lang);
  langRef.current = lang;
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
  const [timelineCursor, setTimelineCursor] = useState<'crosshair' | 'grab' | 'grabbing' | 'ew-resize'>('crosshair');

  const [strokes, setStrokes] = useState<DrawStrokeEvent[]>(() =>
    structuredClone(level.drawStrokes).sort((a, b) => a.startTime - b.startTime)
  );
  const [baseWidth, setBaseWidth] = useState<number>(level.defaultCorridorWidth || 0.058);
  const [bpm, setBpm] = useState<number>(level.bpm || 120);
  const [metronomeEnabled, setMetronomeEnabled] = useState(false);
  const [showGhostStrokes, setShowGhostStrokes] = useState(true);
  const [stabilizer, setStabilizer] = useState<number>(3);
  const [canvasTool, setCanvasTool] = useState<'sketch' | 'live'>('sketch');
  const [draftPoints, setDraftPoints] = useState<DrawPoint[]>([]);
  const [draftDurationSec, setDraftDurationSec] = useState<number>(1.5);
  const [draftKeepPauses, setDraftKeepPauses] = useState<boolean>(false);
  const [selectedStrokeId, setSelectedStrokeId] = useState<string | null>(null);
  const [isRecordingRun, setIsRecordingRun] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<0.5 | 0.75 | 1>(1);
  const [timelineZoom, setTimelineZoom] = useState<1 | 2 | 4 | 6>(1);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(level.duration);
  const [peaks, setPeaks] = useState<number[]>(initialPeaks ?? []);
  const [eraseRange, setEraseRange] = useState<{ start: number; end: number } | null>(null);
  const [timelineSelectMode, setTimelineSelectMode] = useState(false);
  const [historyFlags, setHistoryFlags] = useState({ canUndo: false, canRedo: false });
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const audioRef = useRef<AudioEngine | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const timelineCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const timelineScrollRef = useRef<HTMLDivElement | null>(null);

  const stabilizerRef = useRef(stabilizer);
  stabilizerRef.current = stabilizer;
  const metronomeRef = useRef(metronomeEnabled);
  metronomeRef.current = metronomeEnabled;
  const ghostRef = useRef(showGhostStrokes);
  ghostRef.current = showGhostStrokes;
  const bpmRef = useRef(bpm);
  bpmRef.current = bpm;
  const playbackRateRef = useRef(playbackRate);
  playbackRateRef.current = playbackRate;
  const timelineZoomRef = useRef(timelineZoom);
  timelineZoomRef.current = timelineZoom;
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
  const hoverCursorRef = useRef<{ x: number; y: number; inside: boolean }>({
    x: 0.5,
    y: 0.5,
    inside: false,
  });
  const lastUiSyncMsRef = useRef(0);
  const lastCanvasSigRef = useRef('');
  const lastTimelineSigRef = useRef('');
  const drawFrameRef = useRef<() => void>(() => {});
  const lastMetronomeBeatRef = useRef(-1);
  const keyActionsRef = useRef<{
    togglePlayOrStopRec: () => void;
    toggleRecord: () => void;
    toggleGhost: () => void;
    save: () => void;
    deleteSelected: () => void;
    seekBy: (delta: number) => void;
  }>({
    togglePlayOrStopRec: () => {},
    toggleRecord: () => {},
    toggleGhost: () => {},
    save: () => {},
    deleteSelected: () => {},
    seekBy: () => {},
  });

  useEffect(() => {
    lastCanvasSigRef.current = '';
    lastTimelineSigRef.current = '';
  }, [strokes, bgDimZones, penChangeZones, videoOnlyZones, peaks, editorMode, selectedStrokeId, selectedVisualId, baseWidth, showGhostStrokes, eraseRange, duration, timelineZoom, bpm, draftPoints, draftDurationSec, canvasTool]);

  useEffect(() => {
    const scrollEl = timelineScrollRef.current;
    if (!scrollEl || duration <= 0) return;
    const viewW = scrollEl.clientWidth;
    const totalW = Math.max(viewW, Math.round(viewW * timelineZoom));
    if (timelineZoom <= 1) {
      scrollEl.scrollLeft = 0;
    } else {
      scrollEl.scrollLeft = Math.max(0, (currentTimeRef.current / duration) * totalW - viewW * 0.45);
    }
  }, [timelineZoom, duration]);

  const activeRecRef = useRef<{
    isDown: boolean;
    mode: 'live' | 'sketch';
    startTime: number;
    startMs: number;
    rawTarget: { x: number; y: number; pressure: number };
    points: DrawPoint[];
  } | null>(null);

  const canvasToolRef = useRef(canvasTool);
  canvasToolRef.current = canvasTool;
  const draftPointsRef = useRef(draftPoints);
  draftPointsRef.current = draftPoints;
  const draftDurationRef = useRef(draftDurationSec);
  draftDurationRef.current = draftDurationSec;

  const timelineDragRef = useRef<{
    kind:
      | 'scrub'
      | 'range'
      | 'stroke-move'
      | 'stroke-start'
      | 'stroke-end'
      | 'visual-dim-move'
      | 'visual-dim-start'
      | 'visual-dim-end'
      | 'visual-video-move'
      | 'visual-video-start'
      | 'visual-video-end'
      | 'visual-pen-move';
    startT: number;
    strokeId?: string;
    visualId?: string;
    initialMouseX?: number;
    rectWidth?: number;
    initialStart?: number;
    initialEnd?: number;
    snapshotBeforeDrag?: DrawStrokeEvent[];
  } | null>(null);

  const strokesRef = useRef(strokes);
  strokesRef.current = strokes;

  const historyRef = useRef<{ past: DrawStrokeEvent[][]; future: DrawStrokeEvent[][] }>({
    past: [],
    future: [],
  });

  const syncHistoryFlags = useCallback(() => {
    setHistoryFlags({
      canUndo: historyRef.current.past.length > 0,
      canRedo: historyRef.current.future.length > 0,
    });
  }, []);

  const pushHistorySnapshot = useCallback(
    (snapshot: DrawStrokeEvent[]) => {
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
    historyRef.current.future.push(structuredClone(strokesRef.current));
    setStrokes(prev);
    setSelectedStrokeId(null);
    syncHistoryFlags();
  }, [syncHistoryFlags]);

  const handleRedo = useCallback(() => {
    const next = historyRef.current.future.pop();
    if (!next) return;
    historyRef.current.past.push(structuredClone(strokesRef.current));
    setStrokes(next);
    setSelectedStrokeId(null);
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
        keyActionsRef.current.togglePlayOrStopRec();
      } else if (!mod && key === 'r') {
        e.preventDefault();
        keyActionsRef.current.toggleRecord();
      } else if (!mod && key === 'g') {
        e.preventDefault();
        keyActionsRef.current.toggleGhost();
      } else if (!mod && (e.key === 'Delete' || e.key === 'Backspace')) {
        e.preventDefault();
        keyActionsRef.current.deleteSelected();
      } else if (!mod && e.key === 'ArrowLeft') {
        e.preventDefault();
        keyActionsRef.current.seekBy(e.shiftKey ? -0.05 : -0.5);
      } else if (!mod && e.key === 'ArrowRight') {
        e.preventDefault();
        keyActionsRef.current.seekBy(e.shiftKey ? 0.05 : 0.5);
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
      if (activeRecRef.current?.isDown) {
        finalizeRecordedStroke(engine.getDuration());
      }
      setIsPlaying(false);
      setIsRecordingRun(false);
      setCurrentTime(engine.getDuration());
    });

    return () => {
      cancelled = true;
      engine.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audioData]);

  // Continuous render loop for real-time canvas & timeline (mounted once to eliminate rAF teardown jitter)
  drawFrameRef.current = () => {
    const engine = audioRef.current;
    const playing = Boolean(engine && engine.isPlaying());
    const nowT = engine && playing ? engine.getCurrentTime() : currentTimeRef.current;
    if (playing) {
      currentTimeRef.current = nowT;

      if (timeLabelRef.current) {
        timeLabelRef.current.textContent = formatTime(nowT);
      }

      const nowMs = performance.now();
      if (nowMs - lastUiSyncMsRef.current > 125) {
        lastUiSyncMsRef.current = nowMs;
        setCurrentTime(nowT);
      }

      if (metronomeRef.current && bpmRef.current > 0) {
        const beatSec = 60 / Math.max(40, bpmRef.current);
        const beatIdx = Math.floor((nowT + 0.006) / beatSec);
        if (beatIdx > lastMetronomeBeatRef.current) {
          lastMetronomeBeatRef.current = beatIdx;
          engine!.playMetronomeClick(beatIdx % 4 === 0);
        }
      }

      // Pull stabilized brush smoothly toward rawTarget and preserve stationary waits
      const rec = activeRecRef.current;
      if (rec && rec.isDown && rec.mode === 'live' && rec.points.length > 0) {
        const last = rec.points[rec.points.length - 1];
        const stab = stabilizerRef.current;
        const dx = rec.rawTarget.x - last.x;
        const dy = rec.rawTarget.y - last.y;
        const gap = Math.hypot(dx, dy);

        if (stab > 0 && gap > 0.0025) {
          const follow = Math.max(0.14, 1 - (stab / 5) * 0.82);
          const nextX = last.x + dx * follow;
          const nextY = last.y + dy * follow;
          if (Math.hypot(nextX - last.x, nextY - last.y) >= 0.002 || nowT - last.t >= 0.04) {
            rec.points.push({
              x: nextX,
              y: nextY,
              t: nowT,
              pressure: rec.rawTarget.pressure,
            });
          }
        } else if (nowT - last.t >= 0.075) {
          rec.points.push({
            x: last.x,
            y: last.y,
            t: nowT,
            pressure: last.pressure,
          });
        }
      }
      // Auto-scroll timeline when zoomed in
      const scrollEl = timelineScrollRef.current;
      if (scrollEl && timelineZoomRef.current > 1 && duration > 0) {
        const totalW = scrollEl.clientWidth * timelineZoomRef.current;
        const px = (nowT / duration) * totalW;
        const viewL = scrollEl.scrollLeft;
        const viewR = viewL + scrollEl.clientWidth;
        if (px > viewR - 80 || px < viewL) {
          scrollEl.scrollLeft = Math.max(0, px - scrollEl.clientWidth * 0.25);
        }
      }
    }

    if (editorMode === 'chart') {
      const rec = activeRecRef.current;
      const hover = hoverCursorRef.current;
      const cSig = `${nowT.toFixed(3)}|${strokes.length}|${selectedStrokeId ?? ''}|${baseWidth}|${showGhostStrokes ? 1 : 0}|${draftPointsRef.current.length}|${draftDurationRef.current.toFixed(2)}|${rec ? `${rec.mode}:${rec.points.length}:${rec.rawTarget.x.toFixed(3)}:${rec.rawTarget.y.toFixed(3)}` : ''}|${hover.inside ? `${hover.x.toFixed(3)}:${hover.y.toFixed(3)}` : ''}|${isDeskRef.current ? 1 : 0}`;
      if (cSig !== lastCanvasSigRef.current) {
        lastCanvasSigRef.current = cSig;
        renderDrawCanvas(nowT);
      }
    }

    const scrollEl = timelineScrollRef.current;
    const scrollL = scrollEl ? Math.round(scrollEl.scrollLeft) : 0;
    const viewW = scrollEl ? scrollEl.clientWidth : 800;
    const activeTDrag = timelineDragRef.current;
    const dragKey = activeTDrag ? `${activeTDrag.kind}:${activeTDrag.strokeId ?? activeTDrag.visualId ?? ''}` : '';
    const strokeSpanSig = activeTDrag?.strokeId
      ? (() => {
          const ds = strokesRef.current.find((s) => s.id === activeTDrag.strokeId);
          return ds ? `${ds.startTime.toFixed(2)}-${ds.endTime.toFixed(2)}` : '';
        })()
      : '';
    const tSig = `${nowT.toFixed(2)}|${scrollL}|${viewW}|${timelineZoomRef.current}|${bpm}|${duration}|${strokes.length}|${selectedStrokeId ?? ''}|${selectedVisualIdRef.current ?? ''}|${editorModeRef.current}|${peaks.length}|${eraseRange ? `${eraseRange.start.toFixed(2)}-${eraseRange.end.toFixed(2)}` : ''}|${bgDimZones.length}|${penChangeZones.length}|${videoOnlyZones.length}|${dragKey}|${strokeSpanSig}|${draftDurationRef.current.toFixed(2)}|${draftPointsRef.current.length}|${isDeskRef.current ? 1 : 0}`;
    if (tSig !== lastTimelineSigRef.current) {
      lastTimelineSigRef.current = tSig;
      renderTimeline(nowT);
    }
  };

  useEffect(() => {
    let raf = 0;
    const loop = () => {
      drawFrameRef.current();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  const getPlayfieldBox = (w: number, h: number) => {
    const size = Math.min(w, h) * 0.9;
    return {
      size,
      x: (w - size) / 2,
      y: (h - size) / 2,
    };
  };

  const renderDrawCanvas = (nowT: number) => {
    const canvas = canvasRef.current;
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

    const w = rect.width;
    const h = rect.height;
    ctx.fillStyle = isDeskRef.current ? '#F3EFE4' : '#FAFAFA';
    ctx.fillRect(0, 0, w, h);

    const box = getPlayfieldBox(w, h);

    // Crisp square drawing frame
    ctx.fillStyle = isDeskRef.current ? '#FAF8F2' : '#FFFFFF';
    ctx.fillRect(box.x, box.y, box.size, box.size);
    ctx.strokeStyle = isDeskRef.current ? '#CEC8B8' : '#D4D4D4';
    ctx.lineWidth = 1;
    ctx.strokeRect(box.x, box.y, box.size, box.size);

    // Subtle paper registration cross
    ctx.strokeStyle = isDeskRef.current ? '#EDE8DA' : '#F2F2F2';
    ctx.beginPath();
    ctx.moveTo(box.x + box.size / 2, box.y);
    ctx.lineTo(box.x + box.size / 2, box.y + box.size);
    ctx.moveTo(box.x, box.y + box.size / 2);
    ctx.lineTo(box.x + box.size, box.y + box.size / 2);
    ctx.stroke();

    // Determine stroke active at playhead (or selected stroke when paused)
    const activeAtTime = strokesRef.current.find(
      (s) => nowT >= s.startTime - 0.15 && nowT <= s.endTime + 0.15
    );
    const previewStroke =
      activeAtTime ??
      (!isPlaying && selectedStrokeId
        ? strokesRef.current.find((s) => s.id === selectedStrokeId)
        : undefined);

    // Ghost overlays for adjacent strokes (previous end & next start) so transitions flow cleanly
    if (ghostRef.current && strokesRef.current.length > 0) {
      const rec = activeRecRef.current;
      const refStartTime = rec?.isDown
        ? rec.startTime
        : previewStroke
          ? previewStroke.startTime
          : nowT;
      const refEndTime = rec?.isDown
        ? nowT
        : previewStroke
          ? previewStroke.endTime
          : nowT;
      const excludeId = previewStroke?.id;

      let prevGhost: DrawStrokeEvent | undefined;
      for (let i = strokesRef.current.length - 1; i >= 0; i--) {
        const s = strokesRef.current[i];
        if (s.id === excludeId) continue;
        if (s.endTime <= refStartTime + 0.02) {
          prevGhost = s;
          break;
        }
      }

      const nextGhost = strokesRef.current.find(
        (s) => s.id !== excludeId && s.startTime >= refEndTime - 0.02
      );

      if (prevGhost && prevGhost.points.length >= 2) {
        const pts = prevGhost.points;
        const endPt = pts[pts.length - 1];
        const ex = box.x + endPt.x * box.size;
        const ey = box.y + endPt.y * box.size;

        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(10, 10, 10, 0.14)';
        ctx.lineWidth = 3.5;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        pts.forEach((p, i) => {
          const px = box.x + p.x * box.size;
          const py = box.y + p.y * box.size;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.stroke();

        // Transition tether to current/recording stroke start
        const targetStartPt =
          rec?.isDown && rec.points.length > 0
            ? rec.points[0]
            : previewStroke?.points[0];
        if (targetStartPt) {
          const tx = box.x + targetStartPt.x * box.size;
          const ty = box.y + targetStartPt.y * box.size;
          if (Math.hypot(tx - ex, ty - ey) > 16) {
            ctx.strokeStyle = 'rgba(10, 10, 10, 0.22)';
            ctx.lineWidth = 1.25;
            ctx.setLineDash([2, 4]);
            ctx.beginPath();
            ctx.moveTo(ex, ey);
            ctx.lineTo(tx, ty);
            ctx.stroke();
          }
        }
        ctx.setLineDash([]);

        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = 'rgba(10, 10, 10, 0.42)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(ex, ey, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = 'rgba(82, 82, 82, 0.85)';
        ctx.font = '600 10px "DM Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(
          langRef.current === 'es' ? 'Fin anterior' : 'Prev end',
          ex,
          Math.max(box.y + 14, ey - 12)
        );
        ctx.restore();
      }

      if (nextGhost && nextGhost.points.length >= 2) {
        const pts = nextGhost.points;
        const startPt = pts[0];
        const sx = box.x + startPt.x * box.size;
        const sy = box.y + startPt.y * box.size;

        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(10, 10, 10, 0.12)';
        ctx.lineWidth = 3;
        ctx.setLineDash([2, 5]);
        ctx.beginPath();
        pts.forEach((p, i) => {
          const px = box.x + p.x * box.size;
          const py = box.y + p.y * box.size;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = 'rgba(10, 10, 10, 0.42)';
        ctx.beginPath();
        ctx.arc(sx, sy, 5, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = 'rgba(10, 10, 10, 0.28)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(sx, sy, 9.5, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = 'rgba(82, 82, 82, 0.85)';
        ctx.font = '600 10px "DM Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(
          langRef.current === 'es' ? 'Inicio siguiente' : 'Next start',
          sx,
          Math.min(box.y + box.size - 8, sy + 20)
        );
        ctx.restore();
      }
    }

    if (previewStroke && previewStroke.points.length >= 2) {
      const corridorPx = previewStroke.baseWidth * 2 * box.size;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Widened corridor tolerance band
      ctx.strokeStyle = '#EBEBEB';
      ctx.lineWidth = corridorPx;
      ctx.beginPath();
      previewStroke.points.forEach((p, i) => {
        const px = box.x + p.x * box.size;
        const py = box.y + p.y * box.size;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();

      // Recorded ink path
      ctx.strokeStyle =
        previewStroke.id === selectedStrokeId ? '#0A0A0A' : 'rgba(10, 10, 10, 0.72)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      previewStroke.points.forEach((p, i) => {
        const px = box.x + p.x * box.size;
        const py = box.y + p.y * box.size;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();

      // Start marker
      const first = previewStroke.points[0];
      ctx.fillStyle = '#0A0A0A';
      ctx.beginPath();
      ctx.arc(box.x + first.x * box.size, box.y + first.y * box.size, 6, 0, Math.PI * 2);
      ctx.fill();

      const metrics = computePolylineMetrics(previewStroke.points);
      const pauses = detectStrokePauses(previewStroke.points, metrics);
      const activeState =
        activeAtTime && isPlaying
          ? getStrokeStateAtTime(previewStroke.points, metrics, nowT, pauses)
          : null;

      // Detected pause nodes along preview stroke
      for (let pIdx = 0; pIdx < pauses.length; pIdx++) {
        const pauseNode = pauses[pIdx];
        const px = box.x + pauseNode.x * box.size;
        const py = box.y + pauseNode.y * box.size;

        ctx.fillStyle = isDeskRef.current ? '#FAF8F2' : '#FFFFFF';
        ctx.strokeStyle = isDeskRef.current ? '#171513' : '#0A0A0A';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(px, py, 6.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        if (activeState?.isWaiting && activeState.activePauseIndex === pIdx) {
          ctx.strokeStyle = isDeskRef.current ? '#9E2A2B' : '#0A0A0A';
          ctx.lineWidth = 2.75;
          ctx.beginPath();
          ctx.arc(
            px,
            py,
            14,
            -Math.PI / 2,
            -Math.PI / 2 + activeState.pauseProgress * Math.PI * 2
          );
          ctx.stroke();
        }

        ctx.fillStyle = isDeskRef.current ? '#57524C' : '#525252';
        ctx.font = '600 10px "DM Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(
          langRef.current === 'es' ? 'Pausa' : 'Pause',
          px,
          Math.min(box.y + box.size - 8, py + 19)
        );
      }

      // Timing cursor preview when playing over an existing stroke
      if (activeState) {
        const cx = box.x + activeState.x * box.size;
        const cy = box.y + activeState.y * box.size;
        ctx.fillStyle = activeState.isWaiting ? '#0A0A0A' : '#FFFFFF';
        ctx.strokeStyle = '#0A0A0A';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(cx, cy, activeState.isWaiting ? 10 : 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    // Ready Free-Sketch draft stroke preview (crimson ink, calm editing before inserting)
    const draftPts = activeRecRef.current?.mode === 'sketch' ? null : draftPointsRef.current;
    if (draftPts && draftPts.length >= 2) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      ctx.strokeStyle = 'rgba(158, 42, 43, 0.16)';
      ctx.lineWidth = baseWidth * 2 * box.size;
      ctx.beginPath();
      draftPts.forEach((p, i) => {
        const px = box.x + p.x * box.size;
        const py = box.y + p.y * box.size;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();

      ctx.strokeStyle = '#9E2A2B';
      ctx.lineWidth = 5;
      ctx.setLineDash([8, 4]);
      ctx.beginPath();
      draftPts.forEach((p, i) => {
        const px = box.x + p.x * box.size;
        const py = box.y + p.y * box.size;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
      ctx.setLineDash([]);

      const dStart = draftPts[0];
      const dEnd = draftPts[draftPts.length - 1];
      ctx.fillStyle = '#9E2A2B';
      ctx.beginPath();
      ctx.arc(box.x + dStart.x * box.size, box.y + dStart.y * box.size, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#9E2A2B';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(box.x + dEnd.x * box.size, box.y + dEnd.y * box.size, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      const badge = `${langRef.current === 'es' ? 'Boceto' : 'Draft'} · ${draftDurationRef.current.toFixed(2)}s`;
      ctx.font = '600 11px "JetBrains Mono", monospace';
      const bw = ctx.measureText(badge).width + 14;
      ctx.fillStyle = '#9E2A2B';
      ctx.beginPath();
      ctx.roundRect(box.x + 10, box.y + 10, bw, 22, 4);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(badge, box.x + 17, box.y + 21);
      ctx.restore();
    }

    // Active live recording or free-sketch stroke
    const rec = activeRecRef.current;
    if (rec && rec.points.length >= 1) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const strokeHue = rec.mode === 'sketch' ? '#9E2A2B' : '#0A0A0A';
      const corrHue = rec.mode === 'sketch' ? 'rgba(158, 42, 43, 0.16)' : 'rgba(10, 10, 10, 0.15)';

      if (rec.points.length >= 2) {
        ctx.strokeStyle = corrHue;
        ctx.lineWidth = baseWidth * 2 * box.size;
        ctx.beginPath();
        rec.points.forEach((p, i) => {
          const px = box.x + p.x * box.size;
          const py = box.y + p.y * box.size;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.stroke();

        ctx.strokeStyle = strokeHue;
        ctx.lineWidth = 5.5;
        ctx.beginPath();
        rec.points.forEach((p, i) => {
          const px = box.x + p.x * box.size;
          const py = box.y + p.y * box.size;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.stroke();
      }

      // Stabilizer tether line & raw target marker while drawing
      if (rec.isDown && stabilizerRef.current > 0) {
        const last = rec.points[rec.points.length - 1];
        const lx = box.x + last.x * box.size;
        const ly = box.y + last.y * box.size;
        const rx = box.x + rec.rawTarget.x * box.size;
        const ry = box.y + rec.rawTarget.y * box.size;

        if (Math.hypot(rx - lx, ry - ly) > 4) {
          ctx.strokeStyle = 'rgba(10, 10, 10, 0.35)';
          ctx.lineWidth = 1.5;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(lx, ly);
          ctx.lineTo(rx, ry);
          ctx.stroke();
          ctx.setLineDash([]);

          ctx.strokeStyle = strokeHue;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(rx, ry, 4.5, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // Subtle corridor width cursor preview when hovering canvas idle
    const hover = hoverCursorRef.current;
    if (hover.inside && !(rec && rec.isDown)) {
      const hx = box.x + hover.x * box.size;
      const hy = box.y + hover.y * box.size;
      const radiusPx = Math.max(8, baseWidth * box.size);
      ctx.save();
      ctx.strokeStyle = isRecordingRun ? 'rgba(185, 28, 28, 0.48)' : 'rgba(10, 10, 10, 0.28)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(hx, hy, radiusPx, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = isRecordingRun ? '#B91C1C' : '#0A0A0A';
      ctx.beginPath();
      ctx.arc(hx, hy, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  };

  const renderTimeline = (nowT: number) => {
    const canvas = timelineCanvasRef.current;
    const scrollEl = timelineScrollRef.current;
    if (!canvas) return;
    const viewWidth = scrollEl ? scrollEl.clientWidth : canvas.parentElement?.clientWidth || 800;
    if (viewWidth <= 0) return;

    const zoom = timelineZoomRef.current;
    const w = Math.max(viewWidth, Math.round(viewWidth * zoom));
    const h = 136;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    if (
      canvas.width !== Math.floor(w * dpr) ||
      canvas.height !== Math.floor(h * dpr)
    ) {
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const safeDur = Math.max(1, duration);
    const visLeft = Math.max(0, (scrollEl ? scrollEl.scrollLeft : 0) - 60);
    const visRight = Math.min(w, (scrollEl ? scrollEl.scrollLeft + viewWidth : w) + 60);

    ctx.fillStyle = isDeskRef.current ? '#FAF8F2' : '#FFFFFF';
    ctx.fillRect(visLeft, 0, visRight - visLeft, h);

    // Beat grid lines when BPM valid (subtle background guide)
    if (bpmRef.current > 0) {
      const beatSec = 60 / Math.max(40, bpmRef.current);
      const pxPerSec = w / safeDur;
      if (beatSec * pxPerSec >= 10) {
        const startBeat = Math.max(0, Math.floor((visLeft / w) * safeDur / beatSec));
        const endBeat = Math.min(Math.ceil(safeDur / beatSec), Math.ceil((visRight / w) * safeDur / beatSec));
        ctx.beginPath();
        ctx.strokeStyle = isDeskRef.current ? 'rgba(222, 216, 200, 0.55)' : '#F1F1F1';
        ctx.lineWidth = 1;
        for (let b = startBeat; b <= endBeat; b++) {
          const bx = ((b * beatSec) / safeDur) * w;
          ctx.moveTo(bx, 18);
          ctx.lineTo(bx, h);
        }
        ctx.stroke();
      }
    }

    // Time ruler along top 18px
    ctx.fillStyle = isDeskRef.current ? '#F3EFE4' : '#FAFAFA';
    ctx.fillRect(visLeft, 0, visRight - visLeft, 18);
    ctx.strokeStyle = isDeskRef.current ? '#DED8C8' : '#E5E5E5';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(visLeft, 18);
    ctx.lineTo(visRight, 18);
    ctx.stroke();

    const pxPerSec = w / safeDur;
    const secStep = pxPerSec < 8 ? 30 : pxPerSec < 18 ? 15 : pxPerSec < 45 ? 5 : 2;
    const startSec = Math.max(0, Math.floor(((visLeft / w) * safeDur) / secStep) * secStep);
    const endSec = Math.min(Math.ceil(safeDur), Math.ceil((visRight / w) * safeDur));
    ctx.fillStyle = '#525252';
    ctx.font = '500 9px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    for (let s = startSec; s <= endSec; s += secStep) {
      const tx = (s / safeDur) * w;
      ctx.fillText(formatTime(s, false), tx + 3, 9);
    }

    // Waveform band (viewport-culled)
    if (peaks.length > 0) {
      const center = 54;
      const amp = 26;
      ctx.fillStyle = '#D8D8D8';
      const barW = Math.max(1, w / peaks.length);
      const startP = Math.max(0, Math.floor((visLeft / w) * peaks.length));
      const endP = Math.min(peaks.length - 1, Math.ceil((visRight / w) * peaks.length));
      for (let i = startP; i <= endP; i++) {
        const x = (i / peaks.length) * w;
        const bh = Math.max(1.5, peaks[i] * amp);
        ctx.fillRect(x, center - bh, barW, bh * 2);
      }
    }

    const isVisualMode = editorModeRef.current === 'visual';
    const selVisualId = selectedVisualIdRef.current;
    const activeDragVisual = timelineDragRef.current;

    // Dimming section bands behind waveform
    for (const z of bgDimZonesRef.current) {
      const start = Math.max(0, Math.min(z.startTime, z.endTime));
      const end = Math.max(start, z.endTime);
      const zx = (start / safeDur) * w;
      const zw = Math.max(2, ((end - start) / safeDur) * w);
      if (zx + zw < visLeft - 40 || zx > visRight + 40) continue;
      const isSel = isVisualMode && selVisualId === z.id;
      const alpha = Math.max(0.09, Math.min(0.4, (z.dim / 100) * 0.4));
      const hex = z.color && /^#[0-9a-fA-F]{6}$/.test(z.color) ? z.color : '#171513';
      const r = parseInt(hex.slice(1, 3), 16);
      const g = parseInt(hex.slice(3, 5), 16);
      const b = parseInt(hex.slice(5, 7), 16);
      ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
      ctx.fillRect(zx, 18, zw, 72);
      if (isVisualMode) {
        ctx.strokeStyle = isSel ? '#B91C1C' : 'rgba(23, 21, 19, 0.35)';
        ctx.lineWidth = isSel ? 2 : 1;
        ctx.strokeRect(zx, 19, zw, 70);
        if (isSel) {
          ctx.fillStyle = '#B91C1C';
          ctx.fillRect(zx - 2, 34, 4, 26);
          ctx.fillRect(zx + zw - 2, 34, 4, 26);
        }
      }
      ctx.fillStyle = isSel ? '#B91C1C' : 'rgba(23, 21, 19, 0.78)';
      ctx.font = '600 8.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(`${Math.round(z.dim)}%`, zx + 3, 20);
      if (activeDragVisual?.visualId === z.id) {
        const label = `${formatTime(start)} - ${formatTime(end)}`;
        const tw = ctx.measureText(label).width + 10;
        ctx.fillStyle = '#0A0A0A';
        ctx.fillRect(zx + zw / 2 - tw / 2, 32, tw, 15);
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, zx + zw / 2, 39.5);
      }
    }

    // Video-only break bands
    for (const vz of videoOnlyZonesRef.current) {
      const start = Math.max(0, Math.min(vz.startTime, vz.endTime));
      const end = Math.max(start, vz.endTime);
      const vx = (start / safeDur) * w;
      const vw = Math.max(2, ((end - start) / safeDur) * w);
      if (vx + vw < visLeft - 40 || vx > visRight + 40) continue;
      const isSel = isVisualMode && selVisualId === vz.id;
      ctx.save();
      ctx.strokeStyle = isSel ? '#B91C1C' : 'rgba(185, 28, 28, 0.7)';
      ctx.lineWidth = isSel ? 2 : 1.25;
      ctx.setLineDash(isSel ? [] : [4, 3]);
      ctx.strokeRect(vx, 74, vw, 14);
      ctx.setLineDash([]);
      ctx.fillStyle = isSel ? 'rgba(185, 28, 28, 0.22)' : 'rgba(185, 28, 28, 0.1)';
      ctx.fillRect(vx, 74, vw, 14);
      if (isSel) {
        ctx.fillStyle = '#B91C1C';
        ctx.fillRect(vx - 2, 73, 4, 16);
        ctx.fillRect(vx + vw - 2, 73, 4, 16);
      }
      if (activeDragVisual?.visualId === vz.id) {
        const label = `${formatTime(start)} - ${formatTime(end)}`;
        ctx.font = '600 8.5px "JetBrains Mono", monospace';
        const tw = ctx.measureText(label).width + 10;
        ctx.fillStyle = '#0A0A0A';
        ctx.fillRect(vx + vw / 2 - tw / 2, 55, tw, 15);
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, vx + vw / 2, 62.5);
      }
      ctx.restore();
    }

    // Mid-song brush change markers
    for (const pz of penChangeZonesRef.current) {
      const px = (pz.time / safeDur) * w;
      if (px < visLeft - 30 || px > visRight + 30) continue;
      const isSel = isVisualMode && selVisualId === pz.id;
      const dotColor = pz.pen.customColor || '#171513';
      ctx.save();
      ctx.strokeStyle = isSel ? '#B91C1C' : dotColor;
      ctx.lineWidth = isSel ? 2.25 : 1.5;
      ctx.setLineDash(isSel ? [] : [2, 2]);
      ctx.beginPath();
      ctx.moveTo(px, 18);
      ctx.lineTo(px, 90);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = dotColor;
      ctx.beginPath();
      ctx.arc(px, 25, isSel || isVisualMode ? 5 : 3.5, 0, Math.PI * 2);
      ctx.fill();
      if (isSel) {
        ctx.strokeStyle = '#B91C1C';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      if (activeDragVisual?.visualId === pz.id) {
        const label = formatTime(pz.time);
        ctx.font = '600 8.5px "JetBrains Mono", monospace';
        const tw = ctx.measureText(label).width + 10;
        ctx.fillStyle = '#0A0A0A';
        ctx.fillRect(px - tw / 2, 34, tw, 15);
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, px, 41.5);
      }
      ctx.restore();
    }

    // Stroke blocks band (y: 92..136)
    ctx.strokeStyle = '#EAEAEA';
    ctx.beginPath();
    ctx.moveTo(visLeft, 90);
    ctx.lineTo(visRight, 90);
    ctx.stroke();

    const activeDrag = timelineDragRef.current;

    // Draft placement window ghost on timeline so author sees exact target window before inserting
    if (draftPointsRef.current.length >= 2 && editorModeRef.current === 'chart') {
      const dx1 = (nowT / safeDur) * w;
      const dx2 = (Math.min(safeDur, nowT + draftDurationRef.current) / safeDur) * w;
      ctx.save();
      ctx.fillStyle = 'rgba(158, 42, 43, 0.14)';
      ctx.fillRect(dx1, 92, Math.max(4, dx2 - dx1), 40);
      ctx.strokeStyle = '#9E2A2B';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 3]);
      ctx.strokeRect(dx1, 92, Math.max(4, dx2 - dx1), 40);
      ctx.setLineDash([]);
      ctx.restore();
    }

    for (const s of strokesRef.current) {
      const x1 = (s.startTime / safeDur) * w;
      const x2 = Math.max(x1 + 8, (s.endTime / safeDur) * w);
      if (x2 < visLeft - 20 || x1 > visRight + 20) continue;
      const isSelected = s.id === selectedStrokeId;
      const isDraggingThis = activeDrag?.strokeId === s.id;

      ctx.save();
      ctx.fillStyle = isSelected ? '#B91C1C' : '#404040';
      ctx.beginPath();
      ctx.roundRect(x1, 96, x2 - x1, 30, 3);
      ctx.fill();

      // Tactile left & right edge resize handles on stroke blocks
      const handleW = Math.min(6, Math.max(3, (x2 - x1) * 0.22));
      ctx.fillStyle = isSelected ? '#FFFFFF' : 'rgba(255,255,255,0.68)';
      ctx.fillRect(x1 + 1.5, 102, handleW * 0.5, 18);
      ctx.fillRect(x2 - handleW * 0.5 - 1.5, 102, handleW * 0.5, 18);

      if (x2 - x1 >= 44) {
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '600 9.5px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${(s.endTime - s.startTime).toFixed(2)}s`, (x1 + x2) / 2, 111);
      }

      if (isSelected) {
        ctx.strokeStyle = '#0A0A0A';
        ctx.lineWidth = 2;
        ctx.strokeRect(x1 - 1, 95, x2 - x1 + 2, 32);
      }

      if (isDraggingThis) {
        const label = `${formatTime(s.startTime)} → ${formatTime(s.endTime)} (${(s.endTime - s.startTime).toFixed(2)}s)`;
        ctx.font = '600 9.5px "JetBrains Mono", monospace';
        const tw = ctx.measureText(label).width + 12;
        const cx = Math.max(tw / 2 + 4, Math.min(w - tw / 2 - 4, (x1 + x2) / 2));
        ctx.fillStyle = '#0A0A0A';
        ctx.beginPath();
        ctx.roundRect(cx - tw / 2, 73, tw, 17, 3);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, cx, 81.5);
      }
      ctx.restore();
    }

    // Selected erase time range
    if (eraseRange) {
      const rStart = Math.min(eraseRange.start, eraseRange.end);
      const rEnd = Math.max(eraseRange.start, eraseRange.end);
      const rx1 = (rStart / safeDur) * w;
      const rx2 = (rEnd / safeDur) * w;
      ctx.fillStyle = 'rgba(10, 10, 10, 0.14)';
      ctx.fillRect(rx1, 0, rx2 - rx1, h);
      ctx.strokeStyle = '#0A0A0A';
      ctx.setLineDash([4, 3]);
      ctx.strokeRect(rx1, 1, Math.max(1, rx2 - rx1), h - 2);
      ctx.setLineDash([]);
    }

    // Playhead
    const px = (nowT / safeDur) * w;
    ctx.strokeStyle = '#0A0A0A';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px, 0);
    ctx.lineTo(px, h);
    ctx.stroke();
    ctx.fillStyle = '#0A0A0A';
    ctx.beginPath();
    ctx.moveTo(px - 5, 0);
    ctx.lineTo(px + 5, 0);
    ctx.lineTo(px, 7);
    ctx.closePath();
    ctx.fill();
  };

  const finalizeRecordedStroke = (endTime: number) => {
    const rec = activeRecRef.current;
    activeRecRef.current = null;
    if (!rec) return;

    if (rec.points.length < 2 || endTime - rec.startTime < 0.1) {
      return;
    }

    const lastPt = rec.points[rec.points.length - 1];
    if (endTime - lastPt.t > 0.03) {
      rec.points.push({
        x: lastPt.x,
        y: lastPt.y,
        t: endTime,
        pressure: lastPt.pressure,
      });
    }

    // Auto-straighten straight lines / straight corners & polish curved segments while preserving pauses
    const finalPoints = processRecordedStrokePoints(rec.points, stabilizerRef.current);

    const newStroke: DrawStrokeEvent = {
      id: crypto.randomUUID(),
      startTime: Number(rec.startTime.toFixed(3)),
      endTime: Number(endTime.toFixed(3)),
      baseWidth,
      points: finalPoints,
    };

    // Enforce strictly ONE stroke at a time: remove or trim any stroke overlapping [startTime, endTime]
    pushHistorySnapshot(strokesRef.current);
    setStrokes((prev) => {
      const kept: DrawStrokeEvent[] = [];
      for (const s of prev) {
        const overlaps = s.endTime > newStroke.startTime && s.startTime < newStroke.endTime;
        if (!overlaps) {
          kept.push(s);
        }
      }
      kept.push(newStroke);
      kept.sort((a, b) => a.startTime - b.startTime);
      return kept;
    });
    setSelectedStrokeId(newStroke.id);
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const engine = audioRef.current;
    const livePlayingRec = Boolean(engine && engine.isPlaying() && isRecordingRun);
    const sketchAllowed = !livePlayingRec && canvasToolRef.current === 'sketch' && !(engine && engine.isPlaying());

    if (!livePlayingRec && !sketchAllowed) {
      setStatusNotice(
        engine && engine.isPlaying()
          ? tr(
              'Pause playback to free-sketch, or press "Live Record" to draw in sync.',
              'Pausa el audio para bocetar libremente o pulsa "Grabar en vivo".'
            )
          : tr(
              'Switch to "Free Sketch" or press "Live Record" to draw.',
              'Cambia a "Boceto libre" o pulsa "Grabar en vivo" para dibujar.'
            )
      );
      window.setTimeout(() => setStatusNotice(null), 2600);
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);

    const rect = canvas.getBoundingClientRect();
    const box = getPlayfieldBox(rect.width, rect.height);
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left - box.x) / box.size));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top - box.y) / box.size));
    const pressure = e.pressure || 0.5;

    if (livePlayingRec && engine) {
      const t = engine.getCurrentTime();
      activeRecRef.current = {
        isDown: true,
        mode: 'live',
        startTime: t,
        startMs: performance.now(),
        rawTarget: { x: nx, y: ny, pressure },
        points: [{ x: nx, y: ny, t, pressure }],
      };
    } else {
      const nowMs = performance.now();
      activeRecRef.current = {
        isDown: true,
        mode: 'sketch',
        startTime: currentTimeRef.current,
        startMs: nowMs,
        rawTarget: { x: nx, y: ny, pressure },
        points: [{ x: nx, y: ny, t: 0, pressure }],
      };
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const box = getPlayfieldBox(rect.width, rect.height);
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left - box.x) / box.size));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top - box.y) / box.size));
    hoverCursorRef.current = { x: nx, y: ny, inside: true };

    const rec = activeRecRef.current;
    if (!rec || !rec.isDown) return;

    const pressure = e.pressure || 0.5;
    rec.rawTarget = { x: nx, y: ny, pressure };
    const last = rec.points[rec.points.length - 1];
    const stab = stabilizerRef.current;

    if (rec.mode === 'sketch') {
      const relT = (performance.now() - rec.startMs) / 1000;
      const follow = stab > 0 ? Math.max(0.18, 1 - (stab / 5) * 0.78) : 1;
      const sx = last.x + (nx - last.x) * follow;
      const sy = last.y + (ny - last.y) * follow;
      if (Math.hypot(sx - last.x, sy - last.y) < 0.0025 && relT - last.t < 0.06) return;
      rec.points.push({ x: sx, y: sy, t: relT, pressure });
      return;
    }

    const engine = audioRef.current;
    if (!engine || !engine.isPlaying()) return;
    const nowT = engine.getCurrentTime();

    if (stab > 0) {
      const follow = Math.max(0.14, 1 - (stab / 5) * 0.82);
      const sx = last.x + (nx - last.x) * follow;
      const sy = last.y + (ny - last.y) * follow;
      if (Math.hypot(sx - last.x, sy - last.y) < 0.0025 && nowT - last.t < 0.05) return;
      rec.points.push({ x: sx, y: sy, t: nowT, pressure });
    } else {
      if (Math.hypot(nx - last.x, ny - last.y) < 0.006 && nowT - last.t < 0.075) return;
      rec.points.push({ x: nx, y: ny, t: nowT, pressure });
    }
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (canvas && canvas.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }
    const rec = activeRecRef.current;
    if (!rec?.isDown) return;

    if (rec.mode === 'sketch') {
      activeRecRef.current = null;
      if (rec.points.length >= 2) {
        const endRel = (performance.now() - rec.startMs) / 1000;
        const lastPt = rec.points[rec.points.length - 1];
        if (endRel - lastPt.t > 0.03) {
          rec.points.push({ ...lastPt, t: endRel });
        }
        const cleaned = processRecordedStrokePoints(rec.points, stabilizerRef.current);
        setDraftPoints(cleaned);
      }
      return;
    }

    const t = audioRef.current ? audioRef.current.getCurrentTime() : currentTime;
    finalizeRecordedStroke(t);
  };

  const handleTimelinePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = timelineCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    const y = e.clientY - rect.top;
    const safeDur = Math.max(1, duration);
    const w = Math.max(1, rect.width);
    const t = (x / w) * safeDur;
    const isTouchLike = e.pointerType !== 'mouse';
    const edgeTol = isTouchLike ? 16 : 11;

    if (editorModeRef.current === 'visual' && y >= 18 && y < 90) {
      // 1) Brush change pins
      for (let i = penChangeZonesRef.current.length - 1; i >= 0; i--) {
        const pz = penChangeZonesRef.current[i];
        const px = (pz.time / safeDur) * w;
        if (Math.abs(x - px) <= 13 && y < 74) {
          try {
            canvas.setPointerCapture(e.pointerId);
          } catch {}
          setSelectedVisualId(pz.id);
          setTimelineCursor('grabbing');
          timelineDragRef.current = {
            kind: 'visual-pen-move',
            startT: pz.time,
            visualId: pz.id,
            initialMouseX: x,
            rectWidth: w,
            initialStart: pz.time,
          };
          return;
        }
      }

      // 2) Video-only breaks (y: 72..90)
      if (y >= 72) {
        for (let i = videoOnlyZonesRef.current.length - 1; i >= 0; i--) {
          const vz = videoOnlyZonesRef.current[i];
          const start = Math.max(0, Math.min(vz.startTime, vz.endTime));
          const end = Math.max(start, vz.endTime);
          const vx = (start / safeDur) * w;
          const vxEnd = (end / safeDur) * w;
          if (Math.abs(x - vx) <= edgeTol) {
            try {
              canvas.setPointerCapture(e.pointerId);
            } catch {}
            setSelectedVisualId(vz.id);
            setTimelineCursor('ew-resize');
            timelineDragRef.current = {
              kind: 'visual-video-start',
              startT: start,
              visualId: vz.id,
              initialMouseX: x,
              rectWidth: w,
              initialStart: start,
              initialEnd: end,
            };
            return;
          }
          if (Math.abs(x - vxEnd) <= edgeTol) {
            try {
              canvas.setPointerCapture(e.pointerId);
            } catch {}
            setSelectedVisualId(vz.id);
            setTimelineCursor('ew-resize');
            timelineDragRef.current = {
              kind: 'visual-video-end',
              startT: end,
              visualId: vz.id,
              initialMouseX: x,
              rectWidth: w,
              initialStart: start,
              initialEnd: end,
            };
            return;
          }
          if (x >= vx && x <= vxEnd) {
            try {
              canvas.setPointerCapture(e.pointerId);
            } catch {}
            setSelectedVisualId(vz.id);
            setTimelineCursor('grabbing');
            timelineDragRef.current = {
              kind: 'visual-video-move',
              startT: start,
              visualId: vz.id,
              initialMouseX: x,
              rectWidth: w,
              initialStart: start,
              initialEnd: end,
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
        const zx = (start / safeDur) * w;
        const zxEnd = (end / safeDur) * w;
        if (Math.abs(x - zx) <= edgeTol) {
          try {
            canvas.setPointerCapture(e.pointerId);
          } catch {}
          setSelectedVisualId(dz.id);
          setTimelineCursor('ew-resize');
          timelineDragRef.current = {
            kind: 'visual-dim-start',
            startT: start,
            visualId: dz.id,
            initialMouseX: x,
            rectWidth: w,
            initialStart: start,
            initialEnd: end,
          };
          return;
        }
        if (Math.abs(x - zxEnd) <= edgeTol) {
          try {
            canvas.setPointerCapture(e.pointerId);
          } catch {}
          setSelectedVisualId(dz.id);
          setTimelineCursor('ew-resize');
          timelineDragRef.current = {
            kind: 'visual-dim-end',
            startT: end,
            visualId: dz.id,
            initialMouseX: x,
            rectWidth: w,
            initialStart: start,
            initialEnd: end,
          };
          return;
        }
        if (x >= zx && x <= zxEnd) {
          try {
            canvas.setPointerCapture(e.pointerId);
          } catch {}
          setSelectedVisualId(dz.id);
          setTimelineCursor('grabbing');
          timelineDragRef.current = {
            kind: 'visual-dim-move',
            startT: start,
            visualId: dz.id,
            initialMouseX: x,
            rectWidth: w,
            initialStart: start,
            initialEnd: end,
          };
          return;
        }
      }

      setSelectedVisualId(null);
    }

    // Stroke block lane (y >= 90): drag left/right edges to resize duration or body to move stroke cleanly
    if (y >= 90 && !(editorModeRef.current === 'chart' && (timelineSelectMode || e.shiftKey))) {
      for (let i = strokesRef.current.length - 1; i >= 0; i--) {
        const s = strokesRef.current[i];
        const x1 = (s.startTime / safeDur) * w;
        const x2 = Math.max(x1 + 8, (s.endTime / safeDur) * w);
        const canSplitEdges = x2 - x1 >= edgeTol * 1.4;

        if (canSplitEdges && Math.abs(x - x1) <= edgeTol) {
          try {
            canvas.setPointerCapture(e.pointerId);
          } catch {}
          setSelectedStrokeId(s.id);
          setEraseRange(null);
          setTimelineCursor('ew-resize');
          timelineDragRef.current = {
            kind: 'stroke-start',
            startT: s.startTime,
            strokeId: s.id,
            initialMouseX: x,
            rectWidth: w,
            initialStart: s.startTime,
            initialEnd: s.endTime,
            snapshotBeforeDrag: structuredClone(strokesRef.current),
          };
          return;
        }
        if (canSplitEdges && Math.abs(x - x2) <= edgeTol) {
          try {
            canvas.setPointerCapture(e.pointerId);
          } catch {}
          setSelectedStrokeId(s.id);
          setEraseRange(null);
          setTimelineCursor('ew-resize');
          timelineDragRef.current = {
            kind: 'stroke-end',
            startT: s.endTime,
            strokeId: s.id,
            initialMouseX: x,
            rectWidth: w,
            initialStart: s.startTime,
            initialEnd: s.endTime,
            snapshotBeforeDrag: structuredClone(strokesRef.current),
          };
          return;
        }
        if (x >= x1 - 6 && x <= x2 + 6) {
          try {
            canvas.setPointerCapture(e.pointerId);
          } catch {}
          setSelectedStrokeId(s.id);
          setEraseRange(null);
          setTimelineCursor('grabbing');
          timelineDragRef.current = {
            kind: 'stroke-move',
            startT: s.startTime,
            strokeId: s.id,
            initialMouseX: x,
            rectWidth: w,
            initialStart: s.startTime,
            initialEnd: s.endTime,
            snapshotBeforeDrag: structuredClone(strokesRef.current),
          };
          return;
        }
      }
    }

    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {}

    // Touch "Select range" mode (or Shift key) drags an erase window in Level editor mode; otherwise scrub playhead
    if (editorModeRef.current === 'chart' && (timelineSelectMode || e.shiftKey)) {
      timelineDragRef.current = { kind: 'range', startT: t };
      setEraseRange({ start: t, end: t });
    } else {
      setEraseRange(null);
      timelineDragRef.current = { kind: 'scrub', startT: t };
      seekTo(t);
    }
  };

  const handleTimelinePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = timelineDragRef.current;
    const canvas = timelineCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    const y = e.clientY - rect.top;
    const safeDur = Math.max(1, duration);
    const w = Math.max(1, rect.width);

    if (!drag) {
      if (editorModeRef.current === 'visual' && y >= 18 && y < 90) {
        let nextCursor: 'crosshair' | 'grab' | 'ew-resize' = 'crosshair';
        for (let i = penChangeZonesRef.current.length - 1; i >= 0; i--) {
          const pz = penChangeZonesRef.current[i];
          if (Math.abs(x - (pz.time / safeDur) * w) <= 13 && y < 74) {
            nextCursor = 'grab';
            break;
          }
        }
        if (nextCursor === 'crosshair' && y >= 72) {
          for (let i = videoOnlyZonesRef.current.length - 1; i >= 0; i--) {
            const vz = videoOnlyZonesRef.current[i];
            const vx = (Math.min(vz.startTime, vz.endTime) / safeDur) * w;
            const vxEnd = (Math.max(vz.startTime, vz.endTime) / safeDur) * w;
            if (Math.abs(x - vx) <= 11 || Math.abs(x - vxEnd) <= 11) {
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
            const zx = (Math.min(dz.startTime, dz.endTime) / safeDur) * w;
            const zxEnd = (Math.max(dz.startTime, dz.endTime) / safeDur) * w;
            if (Math.abs(x - zx) <= 11 || Math.abs(x - zxEnd) <= 11) {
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
      } else if (y >= 90 && !(editorModeRef.current === 'chart' && (timelineSelectMode || e.shiftKey))) {
        let nextCursor: 'crosshair' | 'grab' | 'ew-resize' = 'crosshair';
        for (let i = strokesRef.current.length - 1; i >= 0; i--) {
          const s = strokesRef.current[i];
          const x1 = (s.startTime / safeDur) * w;
          const x2 = Math.max(x1 + 8, (s.endTime / safeDur) * w);
          const canSplit = x2 - x1 >= 15;
          if (canSplit && (Math.abs(x - x1) <= 10 || Math.abs(x - x2) <= 10)) {
            nextCursor = 'ew-resize';
            break;
          }
          if (x >= x1 - 4 && x <= x2 + 4) {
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

    const t = (x / w) * safeDur;
    const bypassSnap = e.shiftKey || e.altKey;
    const quantizeVisual = (val: number) =>
      bypassSnap ? Math.round(val * 100) / 100 : Math.round(val * 20) / 20;

    if (drag.kind === 'scrub') {
      seekTo(t);
      return;
    }
    if (drag.kind === 'range') {
      setEraseRange({ start: drag.startT, end: t });
      return;
    }

    const deltaT = ((x - (drag.initialMouseX ?? x)) / Math.max(1, drag.rectWidth ?? rect.width)) * safeDur;

    if (
      (drag.kind === 'stroke-move' || drag.kind === 'stroke-start' || drag.kind === 'stroke-end') &&
      drag.strokeId
    ) {
      const initStart = drag.initialStart ?? drag.startT;
      const initEnd = drag.initialEnd ?? initStart + 1;
      const span = Math.max(0.2, initEnd - initStart);
      setStrokes((prev) =>
        prev
          .map((s) => {
            if (s.id !== drag.strokeId) return s;
            if (drag.kind === 'stroke-move') {
              const nextStart = Math.max(
                0,
                Math.min(Math.max(0, safeDur - span), quantizeVisual(initStart + deltaT))
              );
              return rescaleStrokeWindow(s, nextStart, nextStart + span);
            }
            if (drag.kind === 'stroke-start') {
              const nextStart = Math.max(
                0,
                Math.min(initEnd - 0.2, quantizeVisual(initStart + deltaT))
              );
              return rescaleStrokeWindow(s, nextStart, initEnd);
            }
            const nextEnd = Math.min(
              safeDur,
              Math.max(initStart + 0.2, quantizeVisual(initEnd + deltaT))
            );
            return rescaleStrokeWindow(s, initStart, nextEnd);
          })
          .sort((a, b) => a.startTime - b.startTime)
      );
      return;
    }

    if (drag.kind === 'visual-pen-move' && drag.visualId) {
      const nextTime = Math.max(0, Math.min(duration, quantizeVisual((drag.initialStart ?? drag.startT) + deltaT)));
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
      const initStart = drag.initialStart ?? drag.startT;
      const initEnd = drag.initialEnd ?? initStart + 1;
      const span = Math.max(0.25, initEnd - initStart);
      setBgDimZones((prev) =>
        prev.map((dz) => {
          if (dz.id !== drag.visualId) return dz;
          if (drag.kind === 'visual-dim-move') {
            const nextStart = Math.max(0, Math.min(Math.max(0, duration - span), quantizeVisual(initStart + deltaT)));
            return {
              ...dz,
              startTime: Math.round(nextStart * 100) / 100,
              endTime: Math.round(Math.min(duration, nextStart + span) * 100) / 100,
            };
          }
          if (drag.kind === 'visual-dim-start') {
            const nextStart = Math.max(0, Math.min(initEnd - 0.25, quantizeVisual(initStart + deltaT)));
            return { ...dz, startTime: Math.round(nextStart * 100) / 100 };
          }
          const nextEnd = Math.min(duration, Math.max(initStart + 0.25, quantizeVisual(initEnd + deltaT)));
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
      const initStart = drag.initialStart ?? drag.startT;
      const initEnd = drag.initialEnd ?? initStart + 1;
      const span = Math.max(0.25, initEnd - initStart);
      setVideoOnlyZones((prev) =>
        prev.map((vz) => {
          if (vz.id !== drag.visualId) return vz;
          if (drag.kind === 'visual-video-move') {
            const nextStart = Math.max(0, Math.min(Math.max(0, duration - span), quantizeVisual(initStart + deltaT)));
            return {
              ...vz,
              startTime: Math.round(nextStart * 100) / 100,
              endTime: Math.round(Math.min(duration, nextStart + span) * 100) / 100,
            };
          }
          if (drag.kind === 'visual-video-start') {
            const nextStart = Math.max(0, Math.min(initEnd - 0.25, quantizeVisual(initStart + deltaT)));
            return { ...vz, startTime: Math.round(nextStart * 100) / 100 };
          }
          const nextEnd = Math.min(duration, Math.max(initStart + 0.25, quantizeVisual(initEnd + deltaT)));
          return { ...vz, endTime: Math.round(nextEnd * 100) / 100 };
        })
      );
    }
  };

  const handleTimelinePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = timelineCanvasRef.current;
    if (canvas && canvas.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }
    const drag = timelineDragRef.current;
    if (
      drag &&
      (drag.kind === 'stroke-move' || drag.kind === 'stroke-start' || drag.kind === 'stroke-end') &&
      drag.strokeId &&
      drag.snapshotBeforeDrag
    ) {
      const movedStroke = strokesRef.current.find((s) => s.id === drag.strokeId);
      if (movedStroke) {
        const changed =
          Math.abs(movedStroke.startTime - (drag.initialStart ?? movedStroke.startTime)) > 0.004 ||
          Math.abs(movedStroke.endTime - (drag.initialEnd ?? movedStroke.endTime)) > 0.004;
        if (changed) {
          pushHistorySnapshot(drag.snapshotBeforeDrag);
          // Enforce strictly 1 stroke at a time on drop
          setStrokes((prev) =>
            prev
              .filter(
                (s) =>
                  s.id === movedStroke.id ||
                  !(s.endTime > movedStroke.startTime && s.startTime < movedStroke.endTime)
              )
              .sort((a, b) => a.startTime - b.startTime)
          );
        } else {
          seekTo(movedStroke.startTime);
        }
      }
    }
    timelineDragRef.current = null;
    setTimelineCursor('crosshair');
  };

  const syncMetronomeBeatForTime = (t: number) => {
    const beatSec = 60 / Math.max(40, bpmRef.current || 120);
    lastMetronomeBeatRef.current = Math.floor((t - 0.002) / beatSec);
  };

  const seekTo = (t: number, centerViewport = false) => {
    const clamped = Math.max(0, Math.min(duration, t));
    syncMetronomeBeatForTime(clamped);
    currentTimeRef.current = clamped;
    if (timeLabelRef.current) timeLabelRef.current.textContent = formatTime(clamped);
    setCurrentTime(clamped);
    audioRef.current?.seek(clamped);
    if (centerViewport) {
      const scrollEl = timelineScrollRef.current;
      if (scrollEl && timelineZoomRef.current > 1 && duration > 0) {
        const totalW = scrollEl.clientWidth * timelineZoomRef.current;
        scrollEl.scrollLeft = Math.max(0, (clamped / duration) * totalW - scrollEl.clientWidth * 0.45);
      }
    }
  };

  const handleRateChange = (rate: 0.5 | 0.75 | 1) => {
    setPlaybackRate(rate);
    const engine = audioRef.current;
    if (engine && engine.isPlaying()) {
      engine.play(engine.getCurrentTime(), rate);
    }
  };

  const startLiveRecording = () => {
    const engine = audioRef.current;
    if (!engine) return;
    setEraseRange(null);
    if (engine.isPlaying()) {
      if (activeRecRef.current?.isDown) {
        finalizeRecordedStroke(engine.getCurrentTime());
      }
      const t = engine.pause();
      currentTimeRef.current = t;
      if (timeLabelRef.current) timeLabelRef.current.textContent = formatTime(t);
      setCurrentTime(t);
      setIsPlaying(false);
      setIsRecordingRun(false);
    } else {
    const startAt = currentTimeRef.current >= duration - 0.1 ? 0 : currentTimeRef.current;
    currentTimeRef.current = startAt;
    syncMetronomeBeatForTime(startAt);
    setCanvasTool('live');
    setIsRecordingRun(true);
    setIsPlaying(true);
    engine.play(startAt, playbackRateRef.current);
  }
  };

  const togglePreviewPlayback = () => {
    const engine = audioRef.current;
    if (!engine) return;
    if (engine.isPlaying()) {
      if (activeRecRef.current?.isDown) {
        finalizeRecordedStroke(engine.getCurrentTime());
      }
      const t = engine.pause();
      currentTimeRef.current = t;
      if (timeLabelRef.current) timeLabelRef.current.textContent = formatTime(t);
      setCurrentTime(t);
      setIsPlaying(false);
      setIsRecordingRun(false);
    } else {
      const startAt = currentTimeRef.current >= duration - 0.1 ? 0 : currentTimeRef.current;
      syncMetronomeBeatForTime(startAt);
      setIsRecordingRun(false);
      setIsPlaying(true);
      engine.play(startAt, playbackRateRef.current);
    }
  };

  const selectedStroke = strokes.find((s) => s.id === selectedStrokeId) ?? null;

  const insertDraftAtPlayhead = () => {
    if (draftPoints.length < 2) return;
    const rawStart = currentTimeRef.current >= duration - 0.25 ? 0 : currentTimeRef.current;
    const startT = Math.max(0, Math.round(rawStart * 1000) / 1000);
    const targetDur = Math.max(0.2, Math.min(12, draftDurationSec));
    const endT = Math.min(duration, Number((startT + targetDur).toFixed(3)));
    if (endT - startT < 0.15) return;

    const timedPts = buildTimedPointsFromSketch(draftPoints, startT, endT, draftKeepPauses);
    const newStroke: DrawStrokeEvent = {
      id: crypto.randomUUID(),
      startTime: startT,
      endTime: endT,
      baseWidth,
      points: timedPts,
    };

    pushHistorySnapshot(strokes);
    setStrokes((prev) =>
      prev
        .filter((s) => !(s.endTime > newStroke.startTime && s.startTime < newStroke.endTime))
        .concat(newStroke)
        .sort((a, b) => a.startTime - b.startTime)
    );
    setSelectedStrokeId(newStroke.id);
    setDraftPoints([]);
    seekTo(Math.min(duration, endT), true);
    setStatusNotice(
      lang === 'es'
        ? `Trazo insertado (${(endT - startT).toFixed(2)}s)`
        : `Stroke inserted (${(endT - startT).toFixed(2)}s)`
    );
    window.setTimeout(() => setStatusNotice(null), 2200);
  };

  const mirrorDraft = (axis: 'x' | 'y') => {
    setDraftPoints((prev) =>
      prev.map((p) => ({
        ...p,
        x: axis === 'x' ? Number((1 - p.x).toFixed(4)) : p.x,
        y: axis === 'y' ? Number((1 - p.y).toFixed(4)) : p.y,
      }))
    );
  };

  const shiftSelectedStrokeTiming = (deltaSec: number) => {
    if (!selectedStroke) return;
    const strokeDur = selectedStroke.endTime - selectedStroke.startTime;
    const nextStart = Math.max(0, Math.min(Math.max(0, duration - strokeDur), selectedStroke.startTime + deltaSec));
    const appliedDelta = nextStart - selectedStroke.startTime;
    if (Math.abs(appliedDelta) < 0.0005) return;
    const updated = rescaleStrokeWindow(selectedStroke, nextStart, nextStart + strokeDur);
    pushHistorySnapshot(strokes);
    setStrokes((prev) =>
      prev
        .filter((s) => {
          if (s.id === updated.id) return false;
          return !(s.endTime > updated.startTime && s.startTime < updated.endTime);
        })
        .concat(updated)
        .sort((a, b) => a.startTime - b.startTime)
    );
    if (!isPlaying) seekTo(updated.startTime);
  };

  const moveSelectedStrokeToPlayhead = () => {
    if (!selectedStroke) return;
    const strokeDur = selectedStroke.endTime - selectedStroke.startTime;
    const nextStart = Math.max(0, Math.min(Math.max(0, duration - strokeDur), currentTimeRef.current));
    const updated = rescaleStrokeWindow(selectedStroke, nextStart, nextStart + strokeDur);
    pushHistorySnapshot(strokes);
    setStrokes((prev) =>
      prev
        .filter((s) => s.id !== updated.id && !(s.endTime > updated.startTime && s.startTime < updated.endTime))
        .concat(updated)
        .sort((a, b) => a.startTime - b.startTime)
    );
    setStatusNotice(tr('Moved stroke to playhead', 'Trazo movido al cursor'));
    window.setTimeout(() => setStatusNotice(null), 1800);
  };

  const resizeSelectedStrokeDuration = (nextDurationSec: number) => {
    if (!selectedStroke) return;
    const clampedDur = Math.max(0.2, Math.min(12, nextDurationSec));
    const nextEnd = Math.min(duration, selectedStroke.startTime + clampedDur);
    if (nextEnd - selectedStroke.startTime < 0.2) return;
    const updated = rescaleStrokeWindow(selectedStroke, selectedStroke.startTime, nextEnd);
    pushHistorySnapshot(strokes);
    setStrokes((prev) =>
      prev
        .filter((s) => s.id === updated.id || !(s.endTime > updated.startTime && s.startTime < updated.endTime))
        .concat(updated)
        .sort((a, b) => a.startTime - b.startTime)
    );
  };

  const mirrorSelectedStroke = (axis: 'x' | 'y') => {
    if (!selectedStroke) return;
    pushHistorySnapshot(strokes);
    setStrokes((prev) =>
      prev.map((s) =>
        s.id === selectedStroke.id
          ? {
              ...s,
              points: s.points.map((p) => ({
                ...p,
                x: axis === 'x' ? Number((1 - p.x).toFixed(4)) : p.x,
                y: axis === 'y' ? Number((1 - p.y).toFixed(4)) : p.y,
              })),
            }
          : s
      )
    );
  };

  const updateSelectedStrokeWidth = (width: number) => {
    if (!selectedStroke) return;
    pushHistorySnapshot(strokes);
    setStrokes((prev) =>
      prev.map((s) => (s.id === selectedStroke.id ? { ...s, baseWidth: width } : s))
    );
  };

  const duplicateSelectedAtPlayhead = () => {
    if (!selectedStroke) return;
    const strokeDur = Math.max(0.2, selectedStroke.endTime - selectedStroke.startTime);
    const targetStart = Math.max(0, Math.min(Math.max(0, duration - strokeDur), currentTimeRef.current));
    const cloned = {
      ...rescaleStrokeWindow(selectedStroke, targetStart, targetStart + strokeDur),
      id: crypto.randomUUID(),
    };
    pushHistorySnapshot(strokes);
    setStrokes((prev) =>
      prev
        .filter((s) => !(s.endTime > cloned.startTime && s.startTime < cloned.endTime))
        .concat(cloned)
        .sort((a, b) => a.startTime - b.startTime)
    );
    setSelectedStrokeId(cloned.id);
    setStatusNotice(tr('Stroke duplicated at playhead', 'Trazo duplicado en el cursor'));
    window.setTimeout(() => setStatusNotice(null), 2000);
  };

  const deleteSelectedStroke = () => {
    if (!selectedStrokeId) return;
    pushHistorySnapshot(strokes);
    setStrokes((prev) => prev.filter((s) => s.id !== selectedStrokeId));
    setSelectedStrokeId(null);
  };

  const deleteAllStrokes = () => {
    if (strokes.length > 0) {
      pushHistorySnapshot(strokes);
    }
    setStrokes([]);
    setSelectedStrokeId(null);
    setEraseRange(null);
    setConfirmClearAll(false);
    setStatusNotice(tr('All strokes cleared.', 'Se han borrado todos los trazos.'));
    window.setTimeout(() => setStatusNotice(null), 2500);
  };

  const deleteStrokesInTimeWindow = (fromT: number, toT: number) => {
    const start = Math.min(fromT, toT);
    const end = Math.max(fromT, toT);
    pushHistorySnapshot(strokes);
    setStrokes((prev) => {
      const result: DrawStrokeEvent[] = [];
      for (const s of prev) {
        if (s.endTime <= start || s.startTime >= end) {
          result.push(s);
          continue;
        }
        // Trim left part if stroke began before erase window
        if (s.startTime < start - 0.12) {
          const leftPoints = s.points.filter((p) => p.t <= start);
          if (leftPoints.length >= 3) {
            result.push({
              ...s,
              id: crypto.randomUUID(),
              endTime: Number(start.toFixed(3)),
              points: leftPoints,
            });
          }
        }
        // Trim right part if stroke continues after erase window
        if (s.endTime > end + 0.12) {
          const rightPoints = s.points.filter((p) => p.t >= end);
          if (rightPoints.length >= 3) {
            result.push({
              ...s,
              id: crypto.randomUUID(),
              startTime: Number(end.toFixed(3)),
              points: rightPoints,
            });
          }
        }
      }
      return result.sort((a, b) => a.startTime - b.startTime);
    });
    setSelectedStrokeId(null);
    setEraseRange(null);
    seekTo(Math.max(0, start - 0.5));
  };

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
    defaultCorridorWidth: baseWidth,
    drawStrokes: [...strokes].sort((a, b) => a.startTime - b.startTime),
    updatedAt: Date.now(),
  });

  keyActionsRef.current = {
    togglePlayOrStopRec: togglePreviewPlayback,
    toggleRecord: startLiveRecording,
    toggleGhost: () => setShowGhostStrokes((v) => !v),
    save: () => {
      void (async () => {
        await onSave(buildUpdatedLevel());
        setStatusNotice(tr('Saved locally', 'Guardado en el dispositivo'));
        window.setTimeout(() => setStatusNotice(null), 2000);
      })();
    },
    deleteSelected: deleteSelectedStroke,
    seekBy: (delta: number) => seekTo(currentTimeRef.current + delta, true),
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
            {statusNotice && (
              <span className="text-xs font-medium text-[#0A0A0A]">{statusNotice}</span>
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
              onClick={async () => {
                await onSave(buildUpdatedLevel());
                setStatusNotice(tr('Saved locally', 'Guardado en el dispositivo'));
                window.setTimeout(() => setStatusNotice(null), 2000);
              }}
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
                  setStatusNotice(tr('Level exported', 'Nivel exportado'));
                  window.setTimeout(() => setStatusNotice(null), 2000);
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
              disabled={strokes.length === 0}
              onClick={async () => {
                audioRef.current?.pause();
                setIsPlaying(false);
                setIsRecordingRun(false);
                await onTestPlay(buildUpdatedLevel());
              }}
              className={`inline-flex h-9 items-center gap-1.5 px-3 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                isDesk ? '' : 'rounded-md'
              } ${
                strokes.length === 0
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

      <main
        className={
          isDesk
            ? 'mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 px-3 py-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:px-6 sm:py-6'
            : 'flex w-full flex-1 flex-col gap-4 px-3 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:px-5 sm:py-5'
        }
      >
        {/* Controls strip */}
        <div
          className={`flex flex-wrap items-center justify-between gap-3 p-3 sm:px-4 sm:py-3 ${
            isDesk ? 'paper-sheet' : 'border border-[#E5E5E5] bg-[#FFFFFF]'
          }`}
        >
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => seekTo(0)}
              className={`inline-flex h-10 w-10 items-center justify-center border cursor-pointer ${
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
              onClick={startLiveRecording}
              className={`inline-flex h-10 items-center gap-2 px-3.5 sm:px-4 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                isRecordingRun && isPlaying
                  ? 'bg-[#0A0A0A] text-[#FFFFFF]'
                  : isDesk
                    ? 'border border-[#171513] bg-[#FAF8F2] text-[#171513] hover:bg-[#171513] hover:text-[#FAF8F2]'
                    : 'border border-[#0A0A0A] bg-[#FFFFFF] text-[#0A0A0A] hover:bg-[#0A0A0A] hover:text-[#FFFFFF]'
              }`}
            >
              <Circle
                className={`h-3 w-3 ${isRecordingRun && isPlaying ? 'fill-white' : 'fill-current'}`}
              />
              <span>
                {isRecordingRun && isPlaying
                  ? tr('Stop', 'Parar')
                  : tr('Live Record', 'Grabar en vivo')}
              </span>
            </button>

            <button
              type="button"
              onClick={togglePreviewPlayback}
              className={`inline-flex h-10 items-center gap-1.5 border px-3 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                isDesk
                  ? 'border-[#171513]/25 bg-[#FAF8F2] text-[#171513] hover:bg-[#F3EFE4]'
                  : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A] hover:bg-[#F5F5F5]'
              }`}
            >
              {isPlaying && !isRecordingRun ? (
                <Pause className="h-3.5 w-3.5" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
              <span>
                {isPlaying && !isRecordingRun ? tr('Pause', 'Pausa') : tr('Listen', 'Escuchar')}
              </span>
            </button>

            <span className="ml-1 font-mono text-xs sm:text-sm font-medium tabular-nums text-[#0A0A0A]">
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
              className={`inline-flex border p-0.5 sm:ml-1 ${
                isDesk ? 'border-[#171513]/25 bg-[#F3EFE4]' : 'border-[#D4D4D4] bg-[#FAFAFA]'
              }`}
              title={tr('Playback and recording speed', 'Velocidad de reproducción y grabación')}
            >
              {([0.5, 0.75, 1] as const).map((rate) => (
                <button
                  key={rate}
                  type="button"
                  onClick={() => handleRateChange(rate)}
                  className={`px-2 py-1.5 font-mono text-xs tabular-nums whitespace-nowrap shrink-0 cursor-pointer sm:py-1 ${
                    playbackRate === rate
                      ? 'bg-[#0A0A0A] text-[#FFFFFF]'
                      : 'text-[#525252] hover:text-[#0A0A0A]'
                  }`}
                >
                  {rate}x
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-1.5 text-xs font-medium text-[#525252]">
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
              title={tr(
                'Enable or disable metronome click during recording or listening',
                'Activar o desactivar clic de metrónomo al grabar o escuchar'
              )}
            >
              <span>
                {metronomeEnabled
                  ? tr('Metronome: Yes', 'Metrónomo: Sí')
                  : tr('Metronome: No', 'Metrónomo: No')}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setShowGhostStrokes((v) => !v)}
              className={`inline-flex h-8 items-center gap-1.5 border px-2.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                showGhostStrokes
                  ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                  : isDesk
                    ? 'border-[#171513]/25 bg-[#FAF8F2] text-[#525252] hover:text-[#171513]'
                    : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#525252] hover:text-[#0A0A0A]'
              }`}
              title={tr(
                'Show or hide previous and next stroke ghosts',
                'Mostrar u ocultar trazos fantasma anterior y siguiente'
              )}
            >
              <span>
                {showGhostStrokes
                  ? tr('Ghost: Yes', 'Fantasma: Sí')
                  : tr('Ghost: No', 'Fantasma: No')}
              </span>
            </button>

            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-[#525252]">
                {tr('Stabilizer', 'Estabilizador')} ({stabilizer}/5)
              </span>
              <div
                className={`inline-flex border p-0.5 ${
                  isDesk ? 'border-[#171513]/25 bg-[#F3EFE4]' : 'border-[#D4D4D4] bg-[#FAFAFA]'
                }`}
              >
                {STABILIZER_LEVELS.map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setStabilizer(lvl)}
                    className={`px-2 py-1.5 font-mono text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                      stabilizer === lvl
                        ? 'bg-[#0A0A0A] text-[#FFFFFF]'
                        : 'text-[#525252] hover:text-[#0A0A0A]'
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-[#525252]">{tr('Width', 'Ancho')}</span>
              <div
                className={`inline-flex border p-0.5 ${
                  isDesk ? 'border-[#171513]/25 bg-[#F3EFE4]' : 'border-[#D4D4D4] bg-[#FAFAFA]'
                }`}
              >
                {WIDTH_PRESETS.map((preset) => (
                  <button
                    key={preset.value}
                    type="button"
                    onClick={() => setBaseWidth(preset.value)}
                    className={`px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                      baseWidth === preset.value
                        ? 'bg-[#0A0A0A] text-[#FFFFFF]'
                        : 'text-[#525252] hover:text-[#0A0A0A]'
                    }`}
                  >
                    {lang === 'es' ? preset.es : preset.en}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Timeline right under Controls Strip for direct tablet/PC workflow */}
        <section className={`p-3 ${isDesk ? 'paper-sheet' : 'border border-[#D4D4D4] bg-[#FFFFFF]'}`}>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#525252]">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => seekTo(currentTime - 5, true)}
                  title={tr('Back 5 seconds', 'Retroceder 5 segundos')}
                  className={`inline-flex h-8 items-center gap-0.5 border px-2.5 font-mono text-xs cursor-pointer ${
                    isDesk
                      ? 'border-[#171513]/25 bg-[#FAF8F2] text-[#171513] hover:bg-[#F3EFE4]'
                      : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A] hover:bg-[#F5F5F5]'
                  }`}
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  <span>5s</span>
                </button>
                <button
                  type="button"
                  onClick={() => seekTo(currentTime + 5, true)}
                  title={tr('Forward 5 seconds', 'Avanzar 5 segundos')}
                  className={`inline-flex h-8 items-center gap-0.5 border px-2.5 font-mono text-xs cursor-pointer ${
                    isDesk
                      ? 'border-[#171513]/25 bg-[#FAF8F2] text-[#171513] hover:bg-[#F3EFE4]'
                      : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A] hover:bg-[#F5F5F5]'
                  }`}
                >
                  <span>5s</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
              <span className="hidden md:inline">
                {tr(
                  'Drag stroke blocks to move or pull their edges to resize duration (Shift = 0.01s)',
                  'Arrastra los bloques para moverlos o tira de sus bordes para cambiar duración (Shift = 0.01s)'
                )}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div
                className={`inline-flex border p-0.5 ${
                  isDesk ? 'border-[#171513]/25 bg-[#F3EFE4]' : 'border-[#D4D4D4] bg-[#FAFAFA]'
                }`}
                title={tr('Timeline zoom', 'Zoom de la línea de tiempo')}
              >
                {([1, 2, 4, 6] as const).map((z) => (
                  <button
                    key={z}
                    type="button"
                    onClick={() => setTimelineZoom(z)}
                    className={`px-2.5 py-1 font-mono text-xs cursor-pointer ${
                      timelineZoom === z
                        ? 'bg-[#0A0A0A] text-[#FFFFFF]'
                        : 'text-[#525252] hover:text-[#0A0A0A]'
                    }`}
                  >
                    {z}x
                  </button>
                ))}
              </div>
              {editorMode === 'chart' && (
                <div
                  className={`inline-flex border p-0.5 ${
                    isDesk ? 'border-[#171513]/25 bg-[#F3EFE4]' : 'border-[#D4D4D4] bg-[#FAFAFA]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setTimelineSelectMode(false)}
                    className={`px-2.5 py-1 text-xs font-medium cursor-pointer ${
                      !timelineSelectMode
                        ? 'bg-[#0A0A0A] text-[#FFFFFF]'
                        : 'text-[#525252]'
                    }`}
                  >
                    {tr('Move / Edit', 'Mover / Editar')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setTimelineSelectMode(true)}
                    className={`px-2.5 py-1 text-xs font-medium cursor-pointer ${
                      timelineSelectMode
                        ? 'bg-[#0A0A0A] text-[#FFFFFF]'
                        : 'text-[#525252]'
                    }`}
                  >
                    {tr('Select range', 'Seleccionar rango')}
                  </button>
                </div>
              )}
              <span className="font-mono tabular-nums">{formatTime(duration)}</span>
            </div>
          </div>
          {editorMode === 'visual' && (
            <p className="mb-2 text-[11px] text-[#B91C1C]">
              {tr(
                'Visual timeline active: drag dim/video bands to move, drag their edges to resize, or drag brush dots along the waveform (Shift = 0.01s).',
                'Línea visual activa: arrastra bandas de oscurecimiento/video para moverlas, sus bordes para redimensionarlas o los puntos de pincel en la onda (Shift = 0.01s).'
              )}
            </p>
          )}
          <div
            ref={timelineScrollRef}
            className={`w-full overflow-x-auto border ${isDesk ? 'border-[#E5E0D4]' : 'border-[#E5E5E5]'}`}
          >
            <canvas
              ref={timelineCanvasRef}
              onPointerDown={handleTimelinePointerDown}
              onPointerMove={handleTimelinePointerMove}
              onPointerUp={handleTimelinePointerUp}
              onPointerCancel={handleTimelinePointerUp}
              style={{ cursor: timelineCursor }}
              className="ink-canvas block h-[136px]"
            />
          </div>
        </section>

        {/* Visual Editor Panel OR Real-Time + Calm Free-Sketch Canvas + Inspector */}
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
        <div className={`grid gap-4 ${isDesk ? 'lg:grid-cols-[1fr_340px] lg:items-start' : 'flex flex-col'}`}>
          <div className={`flex flex-col gap-3 p-3 sm:p-4 ${isDesk ? 'paper-sheet' : 'border border-[#E5E5E5] bg-[#FFFFFF]'}`}>
            {/* Free Sketch vs Live Record Mode Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div
                className={`inline-flex border p-0.5 ${
                  isDesk ? 'border-[#171513]/25 bg-[#F3EFE4]' : 'border-[#D4D4D4] bg-[#FAFAFA]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setCanvasTool('sketch')}
                  className={`inline-flex min-h-[36px] items-center gap-1.5 px-3 py-1 text-xs font-medium cursor-pointer ${
                    canvasTool === 'sketch'
                      ? 'bg-[#9E2A2B] text-[#FFFFFF]'
                      : 'text-[#525252] hover:text-[#0A0A0A]'
                  }`}
                >
                  <PenTool className="h-3.5 w-3.5" />
                  <span>{tr('Free Sketch (paused)', 'Boceto libre (pausado)')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCanvasTool('live')}
                  className={`inline-flex min-h-[36px] items-center gap-1.5 px-3 py-1 text-xs font-medium cursor-pointer ${
                    canvasTool === 'live'
                      ? 'bg-[#0A0A0A] text-[#FFFFFF]'
                      : 'text-[#525252] hover:text-[#0A0A0A]'
                  }`}
                >
                  <Circle className="h-3 w-3 fill-current" />
                  <span>{tr('Live Sync', 'En vivo')}</span>
                </button>
              </div>
              <span className="font-mono text-xs tabular-nums text-[#525252]">
                {tr('Cursor:', 'Cursor:')} {formatTime(currentTime)}
              </span>
            </div>

            <div className="aspect-square max-h-[54dvh] w-full">
              <canvas
                ref={canvasRef}
                onPointerDown={handleCanvasPointerDown}
                onPointerMove={handleCanvasPointerMove}
                onPointerUp={handleCanvasPointerUp}
                onPointerCancel={handleCanvasPointerUp}
                onPointerLeave={() => {
                  hoverCursorRef.current.inside = false;
                }}
                className={`ink-canvas h-full w-full border ${
                  isDesk ? 'border-[#E5E0D4]' : 'border-[#E5E5E5]'
                }`}
              />
            </div>

            {/* Calm Free-Sketch Duration & Insert Controls */}
            {canvasTool === 'sketch' && (
              <div
                className={`space-y-2.5 border p-3 ${
                  isDesk ? 'border-[#9E2A2B]/30 bg-[#FAF8F2]' : 'border-[#D4D4D4] bg-[#FAFAFA]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#0A0A0A]">
                    {draftPoints.length >= 2
                      ? tr('Draft ready — choose duration & insert', 'Boceto listo — elige duración e inserta')
                      : tr('Draw calmly on the canvas while paused', 'Dibuja con calma en el lienzo mientras está en pausa')}
                  </span>
                  <span className="font-mono text-xs font-semibold tabular-nums text-[#9E2A2B]">
                    {draftDurationSec.toFixed(2)}s → {formatTime(Math.min(duration, currentTime + draftDurationSec))}
                  </span>
                </div>

                {/* Duration Slider + Fine +/- Buttons + Beat Presets */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setDraftDurationSec((d) => Math.max(0.25, Math.round((d - 0.1) * 100) / 100))}
                    className={`min-h-[36px] border px-2.5 font-mono text-xs cursor-pointer ${
                      isDesk ? 'border-[#171513]/25 bg-[#F3EFE4] text-[#171513]' : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A]'
                    }`}
                  >
                    -0.1s
                  </button>
                  <input
                    type="range"
                    min={0.25}
                    max={8}
                    step={0.05}
                    value={Math.min(8, draftDurationSec)}
                    onChange={(e) => setDraftDurationSec(Number(e.target.value))}
                    className="min-w-[120px] flex-1 accent-[#9E2A2B] cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={() => setDraftDurationSec((d) => Math.min(12, Math.round((d + 0.1) * 100) / 100))}
                    className={`min-h-[36px] border px-2.5 font-mono text-xs cursor-pointer ${
                      isDesk ? 'border-[#171513]/25 bg-[#F3EFE4] text-[#171513]' : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A]'
                    }`}
                  >
                    +0.1s
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {(() => {
                    const beatSec = 60 / Math.max(40, bpm || 120);
                    const presets: Array<{ label: string; sec: number }> = [
                      { label: tr('1 beat', '1 pulso'), sec: beatSec },
                      { label: tr('2 beats', '2 pulsos'), sec: beatSec * 2 },
                      { label: tr('4 beats', '4 pulsos'), sec: beatSec * 4 },
                      { label: '1.0s', sec: 1.0 },
                      { label: '1.5s', sec: 1.5 },
                      { label: '2.5s', sec: 2.5 },
                    ];
                    return presets.map((p) => {
                      const clamped = Math.max(0.25, Math.min(12, Math.round(p.sec * 100) / 100));
                      const active = Math.abs(draftDurationSec - clamped) < 0.03;
                      return (
                        <button
                          key={p.label}
                          type="button"
                          onClick={() => setDraftDurationSec(clamped)}
                          className={`min-h-[34px] border px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                            active
                              ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                              : isDesk
                                ? 'border-[#171513]/25 bg-[#FAF8F2] text-[#171513] hover:bg-[#F3EFE4]'
                                : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A]'
                          }`}
                        >
                          {p.label}
                        </button>
                      );
                    });
                  })()}
                  <button
                    type="button"
                    onClick={() => setDraftKeepPauses((v) => !v)}
                    className={`ml-auto min-h-[34px] border px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                      draftKeepPauses
                        ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                        : isDesk
                          ? 'border-[#171513]/25 bg-[#FAF8F2] text-[#57524C]'
                          : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#525252]'
                    }`}
                  >
                    {draftKeepPauses
                      ? tr('Timing: Keep pauses', 'Ritmo: Con pausas')
                      : tr('Timing: Smooth speed', 'Ritmo: Parejo')}
                  </button>
                </div>

                {draftPoints.length >= 2 && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => mirrorDraft('x')}
                      className={`inline-flex min-h-[38px] items-center gap-1 border px-2.5 text-xs font-medium cursor-pointer ${
                        isDesk ? 'border-[#171513]/25 bg-[#FAF8F2] text-[#171513]' : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A]'
                      }`}
                    >
                      <FlipHorizontal2 className="h-3.5 w-3.5" />
                      <span>{tr('Flip H', 'Voltear H')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => mirrorDraft('y')}
                      className={`inline-flex min-h-[38px] items-center gap-1 border px-2.5 text-xs font-medium cursor-pointer ${
                        isDesk ? 'border-[#171513]/25 bg-[#FAF8F2] text-[#171513]' : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A]'
                      }`}
                    >
                      <FlipVertical2 className="h-3.5 w-3.5" />
                      <span>{tr('Flip V', 'Voltear V')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDraftPoints([])}
                      className={`inline-flex min-h-[38px] items-center gap-1 border px-2.5 text-xs font-medium cursor-pointer ${
                        isDesk ? 'border-[#171513]/25 bg-[#FAF8F2] text-[#57524C]' : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#525252]'
                      }`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>{tr('Discard', 'Descartar')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={insertDraftAtPlayhead}
                      className="ml-auto inline-flex min-h-[40px] items-center gap-1.5 bg-[#9E2A2B] px-4 py-2 text-xs font-semibold text-[#FFFFFF] cursor-pointer hover:bg-[#7F1D1D]"
                    >
                      <Plus className="h-4 w-4" />
                      <span>
                        {tr(`Insert at ${formatTime(currentTime)}`, `Insertar en ${formatTime(currentTime)}`)}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Stroke Inspector, Delete Parts & Recorded Strokes List */}
          <aside className={`flex flex-col justify-between p-4 ${isDesk ? 'paper-sheet' : 'border border-[#E5E5E5] bg-[#FFFFFF]'}`}>
            <div>
              {selectedStroke ? (
                <div
                  className={`mb-4 border p-3 ${
                    isDesk ? 'border-[#171513]/25 bg-[#F3EFE4]' : 'border-[#D4D4D4] bg-[#FAFAFA]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-xs font-semibold text-[#0A0A0A]">
                      {tr('Selected stroke', 'Trazo seleccionado')}
                    </span>
                    <span className="font-mono text-xs font-semibold tabular-nums text-[#9E2A2B]">
                      {(selectedStroke.endTime - selectedStroke.startTime).toFixed(2)}s
                    </span>
                  </div>
                  <div className="mt-1 font-mono text-[11px] tabular-nums text-[#525252]">
                    {formatTime(selectedStroke.startTime)} → {formatTime(selectedStroke.endTime)}
                  </div>

                  {/* Start Timing Nudge (-1 beat / ±0.05s / +1 beat) */}
                  <div className="mt-3">
                    <span className="block text-[11px] font-medium text-[#525252]">
                      {tr('Move position', 'Mover tiempo')}
                    </span>
                    <div className="mt-1 grid grid-cols-4 gap-1">
                      {(() => {
                        const beatSec = 60 / Math.max(40, bpm || 120);
                        return [
                          { label: tr('-1b', '-1p'), delta: -beatSec },
                          { label: '-0.05', delta: -0.05 },
                          { label: '+0.05', delta: 0.05 },
                          { label: tr('+1b', '+1p'), delta: beatSec },
                        ].map((n) => (
                          <button
                            key={n.label}
                            type="button"
                            onClick={() => shiftSelectedStrokeTiming(n.delta)}
                            className={`min-h-[36px] border px-1.5 font-mono text-[11px] font-medium cursor-pointer ${
                              isDesk
                                ? 'border-[#171513]/25 bg-[#FAF8F2] text-[#171513] hover:bg-[#E5E0D4]'
                                : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A] hover:bg-[#F5F5F5]'
                            }`}
                          >
                            {n.label}
                          </button>
                        ));
                      })()}
                    </div>
                  </div>

                  {/* Duration Resize Controls */}
                  <div className="mt-2.5">
                    <span className="block text-[11px] font-medium text-[#525252]">
                      {tr('Stretch / compress duration', 'Estirar o acortar duración')}
                    </span>
                    <div className="mt-1 grid grid-cols-4 gap-1">
                      {[-0.2, -0.05, 0.05, 0.2].map((delta) => (
                        <button
                          key={delta}
                          type="button"
                          onClick={() =>
                            resizeSelectedStrokeDuration(
                              selectedStroke.endTime - selectedStroke.startTime + delta
                            )
                          }
                          className={`min-h-[36px] border px-1.5 font-mono text-[11px] font-medium cursor-pointer ${
                            isDesk
                              ? 'border-[#171513]/25 bg-[#FAF8F2] text-[#171513] hover:bg-[#E5E0D4]'
                              : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A] hover:bg-[#F5F5F5]'
                          }`}
                        >
                          {delta > 0 ? `+${delta}` : delta}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Individual stroke width */}
                  <div className="mt-2.5 flex items-center gap-1.5">
                    <span className="text-[11px] text-[#525252]">{tr('Width', 'Ancho')}</span>
                    <div className="ml-auto inline-flex gap-1">
                      {WIDTH_PRESETS.map((preset) => (
                        <button
                          key={preset.value}
                          type="button"
                          onClick={() => updateSelectedStrokeWidth(preset.value)}
                          className={`min-h-[32px] border px-2 py-0.5 text-[11px] font-medium cursor-pointer ${
                            Math.abs(selectedStroke.baseWidth - preset.value) < 0.004
                              ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                              : isDesk
                                ? 'border-[#171513]/25 bg-[#FAF8F2] text-[#57524C]'
                                : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#525252]'
                          }`}
                        >
                          {lang === 'es' ? preset.es : preset.en}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Mirror H / V & Move / Duplicate at playhead */}
                  <div className="mt-2.5 grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => mirrorSelectedStroke('x')}
                      className={`inline-flex min-h-[38px] items-center justify-center gap-1 border px-2 py-1.5 text-xs font-medium cursor-pointer ${
                        isDesk
                          ? 'border-[#171513]/25 bg-[#FAF8F2] text-[#171513] hover:bg-[#E5E0D4]'
                          : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A] hover:bg-[#F5F5F5]'
                      }`}
                    >
                      <FlipHorizontal2 className="h-3.5 w-3.5" />
                      <span>{tr('Flip H', 'Voltear H')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => mirrorSelectedStroke('y')}
                      className={`inline-flex min-h-[38px] items-center justify-center gap-1 border px-2 py-1.5 text-xs font-medium cursor-pointer ${
                        isDesk
                          ? 'border-[#171513]/25 bg-[#FAF8F2] text-[#171513] hover:bg-[#E5E0D4]'
                          : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A] hover:bg-[#F5F5F5]'
                      }`}
                    >
                      <FlipVertical2 className="h-3.5 w-3.5" />
                      <span>{tr('Flip V', 'Voltear V')}</span>
                    </button>
                  </div>
                  <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={moveSelectedStrokeToPlayhead}
                      className={`inline-flex min-h-[38px] items-center justify-center gap-1 border px-2 py-1.5 text-[11px] font-medium cursor-pointer ${
                        isDesk
                          ? 'border-[#171513]/25 bg-[#FAF8F2] text-[#171513] hover:bg-[#E5E0D4]'
                          : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A] hover:bg-[#F5F5F5]'
                      }`}
                    >
                      <Magnet className="h-3.5 w-3.5" />
                      <span>{tr('Move to cursor', 'Mover al cursor')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={duplicateSelectedAtPlayhead}
                      className={`inline-flex min-h-[38px] items-center justify-center gap-1 border px-2 py-1.5 text-[11px] font-medium cursor-pointer ${
                        isDesk
                          ? 'border-[#171513]/25 bg-[#FAF8F2] text-[#171513] hover:bg-[#E5E0D4]'
                          : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A] hover:bg-[#F5F5F5]'
                      }`}
                    >
                      <CopyPlus className="h-3.5 w-3.5" />
                      <span>{tr('Duplicate here', 'Duplicar aquí')}</span>
                    </button>
                  </div>
                </div>
              ) : null}

              <h2 className="font-display text-sm font-semibold text-[#0A0A0A]">
                {tr('Erase parts & redraw', 'Borrar partes y redibujar')}
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-[#525252]">
                {tr(
                  'Use Free Sketch to draw calmly while paused and choose exact duration, or use Live Record to draw in real time. Drag stroke edges on the timeline to stretch/compress.',
                  'Usa Boceto libre para dibujar con calma en pausa y elegir la duración, o Grabar en vivo al ritmo. Arrastra los bordes en la línea para estirar o acortar.'
                )}
              </p>

              {/* Delete actions */}
              <div className={`mt-4 space-y-2 border-t pt-4 ${isDesk ? 'border-[#E5E0D4]' : 'border-[#F0F0F0]'}`}>
                <button
                  type="button"
                  disabled={!selectedStrokeId}
                  onClick={deleteSelectedStroke}
                  className={`flex min-h-[40px] w-full items-center justify-center gap-2 border px-4 py-2 text-xs font-medium whitespace-nowrap transition-colors ${
                    isDesk ? '' : 'rounded-md'
                  } ${
                    selectedStrokeId
                      ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF] cursor-pointer hover:bg-[#262626]'
                      : isDesk
                        ? 'border-[#E5E0D4] bg-[#F3EFE4] text-[#A3A3A3] cursor-not-allowed'
                        : 'border-[#E5E5E5] bg-[#FAFAFA] text-[#A3A3A3] cursor-not-allowed'
                  }`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{tr('Delete selected stroke', 'Eliminar trazo seleccionado')}</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    deleteStrokesInTimeWindow(
                      Math.max(0, currentTime - 1.5),
                      Math.min(duration, currentTime + 1.5)
                    )
                  }
                  disabled={strokes.length === 0}
                  className={`flex min-h-[40px] w-full items-center justify-center gap-2 border px-4 py-2 text-xs font-medium whitespace-nowrap transition-colors ${
                    isDesk ? '' : 'rounded-md'
                  } ${
                    strokes.length > 0
                      ? isDesk
                        ? 'border-[#171513]/25 bg-[#FAF8F2] text-[#171513] cursor-pointer hover:bg-[#F3EFE4]'
                        : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A] cursor-pointer hover:bg-[#F5F5F5]'
                      : isDesk
                        ? 'border-[#E5E0D4] bg-[#F3EFE4] text-[#A3A3A3] cursor-not-allowed'
                        : 'border-[#E5E5E5] bg-[#FAFAFA] text-[#A3A3A3] cursor-not-allowed'
                  }`}
                >
                  <Scissors className="h-3.5 w-3.5" />
                  <span>{tr('Erase around playhead (±1.5s)', 'Borrar junto al cursor (±1.5s)')}</span>
                </button>

                {eraseRange && (
                  <button
                    type="button"
                    onClick={() => deleteStrokesInTimeWindow(eraseRange.start, eraseRange.end)}
                    className={`flex min-h-[40px] w-full items-center justify-center gap-2 px-4 py-2 text-xs font-medium whitespace-nowrap cursor-pointer ${
                      isDesk ? 'ink-btn-fill' : 'rounded-md bg-[#0A0A0A] text-[#FFFFFF] hover:bg-[#262626]'
                    }`}
                  >
                    <Eraser className="h-3.5 w-3.5" />
                    <span>
                      {tr('Erase selection', 'Borrar selección')} ({formatTime(Math.min(eraseRange.start, eraseRange.end))} –{' '}
                      {formatTime(Math.max(eraseRange.start, eraseRange.end))})
                    </span>
                  </button>
                )}

                {confirmClearAll ? (
                  <div
                    className={`flex flex-col gap-2 border border-[#0A0A0A] p-3 text-center ${
                      isDesk ? 'bg-[#F3EFE4]' : 'bg-[#FAFAFA]'
                    }`}
                  >
                    <span className="text-xs font-semibold text-[#0A0A0A]">
                      {tr('Delete all recorded strokes?', '¿Eliminar todos los trazos grabados?')}
                    </span>
                    <div className="flex items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={deleteAllStrokes}
                        className={`px-3 py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer ${
                          isDesk ? 'ink-btn-fill' : 'rounded bg-[#0A0A0A] text-[#FFFFFF] hover:bg-[#262626]'
                        }`}
                      >
                        {tr('Yes, clear all', 'Sí, borrar todo')}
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
                    disabled={strokes.length === 0}
                    onClick={() => setConfirmClearAll(true)}
                    className={`flex min-h-[40px] w-full items-center justify-center gap-2 border px-4 py-2 text-xs font-medium whitespace-nowrap transition-colors ${
                      isDesk ? '' : 'rounded-md'
                    } ${
                      strokes.length > 0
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

              {/* Recorded strokes list */}
              <div className={`mt-5 border-t pt-4 ${isDesk ? 'border-[#E5E0D4]' : 'border-[#F0F0F0]'}`}>
                <div className="mb-2 flex items-center justify-between text-xs font-medium text-[#525252]">
                  <span>{tr('Recorded strokes', 'Trazos grabados')}</span>
                  <span className="font-mono tabular-nums">{strokes.length}</span>
                </div>
                {strokes.length === 0 ? (
                  <p className="text-xs text-[#737373]">
                    {tr(
                      'No strokes yet. Sketch above or press "Live Record" and draw on the canvas.',
                      'Aún no hay trazos. Boceta arriba o pulsa "Grabar en vivo" para dibujar.'
                    )}
                  </p>
                ) : (
                  <div
                    className={`max-h-56 divide-y overflow-y-auto border ${
                      isDesk ? 'divide-[#E5E0D4] border-[#E5E0D4]' : 'divide-[#F0F0F0] border-[#E5E5E5]'
                    }`}
                  >
                    {strokes.map((s, idx) => (
                      <div
                        key={s.id}
                        className={`flex items-center justify-between px-3 py-2 text-xs ${
                          s.id === selectedStrokeId
                            ? 'bg-[#0A0A0A] text-[#FFFFFF]'
                            : isDesk
                              ? 'bg-[#FAF8F2] text-[#171513] hover:bg-[#F3EFE4]'
                              : 'bg-[#FFFFFF] text-[#0A0A0A] hover:bg-[#FAFAFA]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedStrokeId(s.id);
                            seekTo(s.startTime);
                          }}
                          className="flex-1 text-left font-mono tabular-nums cursor-pointer"
                        >
                          #{idx + 1} · {formatTime(s.startTime)} → {formatTime(s.endTime)}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            pushHistorySnapshot(strokes);
                            setStrokes((prev) => prev.filter((item) => item.id !== s.id));
                          }}
                          className={`ml-2 px-1.5 py-0.5 text-xs cursor-pointer ${
                            s.id === selectedStrokeId
                              ? 'text-[#FFFFFF] hover:underline'
                              : 'text-[#525252] hover:text-[#0A0A0A]'
                          }`}
                          title={tr('Delete this stroke', 'Eliminar este trazo')}
                        >
                          {tr('Delete', 'Eliminar')}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <p className={`mt-4 border-t pt-3 text-[11px] leading-relaxed text-[#737373] ${isDesk ? 'border-[#E5E0D4]' : 'border-[#F0F0F0]'}`}>
              {tr(
                'Tip: tap any stroke block on the timeline to move it or pull its left/right edges to adjust duration.',
                'Consejo: toca cualquier bloque en la línea para moverlo o tira de sus bordes para ajustar su duración.'
              )}
            </p>
          </aside>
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
            setStatusNotice(tr('Level settings saved', 'Configuración del nivel guardada'));
            window.setTimeout(() => setStatusNotice(null), 2200);
          }}
          onClose={() => setShowCustomizeModal(false)}
        />
      )}
    </div>
  );
}
