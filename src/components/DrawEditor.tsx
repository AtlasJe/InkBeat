import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Circle,
  Download,
  Eraser,
  Pause,
  Play,
  Redo2,
  RotateCcw,
  Save,
  Scissors,
  SlidersHorizontal,
  Trash2,
  Undo2,
} from 'lucide-react';
import { AudioEngine } from '../lib/audioEngine';
import { computePolylineMetrics, formatTime, getStrokeStateAtTime } from '../lib/format';
import type {
  DrawPoint,
  DrawStrokeEvent,
  LevelDifficulty,
  LevelRecord,
  VideoFileRecord,
} from '../types/game';
import {
  LevelCustomizationModal,
  type LevelCustomizationPatch,
} from './LevelCustomizationModal';

interface DrawEditorProps {
  level: LevelRecord;
  audioData: ArrayBuffer;
  initialPeaks?: number[];
  onSave: (updated: LevelRecord, updatedVideo?: VideoFileRecord | null) => Promise<void>;
  onExport?: (updated: LevelRecord) => Promise<void>;
  onTestPlay: (updated: LevelRecord) => Promise<void>;
  onBack: () => void;
}

const WIDTH_PRESETS = [
  { value: 0.04, label: 'Estrecho' },
  { value: 0.058, label: 'Normal' },
  { value: 0.082, label: 'Amplio' },
] as const;

const STABILIZER_PRESETS = [
  { value: 0, label: 'No' },
  { value: 0.55, label: 'Suave' },
  { value: 0.82, label: 'Alto' },
] as const;

export function DrawEditor({
  level,
  audioData,
  initialPeaks,
  onSave,
  onExport,
  onTestPlay,
  onBack,
}: DrawEditorProps) {
  const [title, setTitle] = useState(level.title);
  const [author, setAuthor] = useState<string | undefined>(level.author);
  const [difficulty, setDifficulty] = useState<LevelDifficulty>(level.difficulty ?? 'normal');
  const [coverImage, setCoverImage] = useState<string | undefined>(level.coverImage);
  const [hasBackgroundVideo, setHasBackgroundVideo] = useState(Boolean(level.hasBackgroundVideo));
  const [videoFileName, setVideoFileName] = useState<string | undefined>(level.videoFileName);
  const [videoOpacity, setVideoOpacity] = useState<number>(level.videoOpacity ?? 42);
  const [videoMuted, setVideoMuted] = useState<boolean>(level.videoMuted ?? true);
  const [showCustomizeModal, setShowCustomizeModal] = useState(false);

  const [strokes, setStrokes] = useState<DrawStrokeEvent[]>(() =>
    structuredClone(level.drawStrokes).sort((a, b) => a.startTime - b.startTime)
  );
  const [baseWidth, setBaseWidth] = useState<number>(level.defaultCorridorWidth || 0.058);
  const [bpm, setBpm] = useState<number>(level.bpm || 120);
  const [metronomeEnabled, setMetronomeEnabled] = useState(false);
  const [showGhostStrokes, setShowGhostStrokes] = useState(true);
  const [stabilizer, setStabilizer] = useState<number>(0.55);
  const [selectedStrokeId, setSelectedStrokeId] = useState<string | null>(null);
  const [isRecordingRun, setIsRecordingRun] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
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

  const stabilizerRef = useRef(stabilizer);
  stabilizerRef.current = stabilizer;
  const metronomeRef = useRef(metronomeEnabled);
  metronomeRef.current = metronomeEnabled;
  const ghostRef = useRef(showGhostStrokes);
  ghostRef.current = showGhostStrokes;
  const bpmRef = useRef(bpm);
  bpmRef.current = bpm;
  const lastMetronomeBeatRef = useRef(-1);

  const activeRecRef = useRef<{
    isDown: boolean;
    startTime: number;
    rawTarget: { x: number; y: number; pressure: number };
    points: DrawPoint[];
  } | null>(null);

  const timelineDragRef = useRef<{
    kind: 'scrub' | 'range';
    startT: number;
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

  // Continuous render loop for real-time canvas & timeline
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      const engine = audioRef.current;
      const nowT = engine ? engine.getCurrentTime() : currentTime;
      if (engine && engine.isPlaying()) {
        setCurrentTime(nowT);

        if (metronomeRef.current && bpmRef.current > 0) {
          const beatSec = 60 / Math.max(40, bpmRef.current);
          const beatIdx = Math.floor((nowT + 0.006) / beatSec);
          if (beatIdx > lastMetronomeBeatRef.current) {
            lastMetronomeBeatRef.current = beatIdx;
            engine.playMetronomeClick(beatIdx % 4 === 0);
          }
        }

        // Pull stabilized brush smoothly toward rawTarget and preserve stationary waits
        const rec = activeRecRef.current;
        if (rec && rec.isDown && rec.points.length > 0) {
          const last = rec.points[rec.points.length - 1];
          const stab = stabilizerRef.current;
          const dx = rec.rawTarget.x - last.x;
          const dy = rec.rawTarget.y - last.y;
          const gap = Math.hypot(dx, dy);

          if (stab > 0 && gap > 0.0025) {
            const follow = Math.max(0.12, 1 - stab);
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
      }
      renderDrawCanvas(nowT);
      renderTimeline(nowT);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  });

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
    ctx.fillStyle = '#FAFAFA';
    ctx.fillRect(0, 0, w, h);

    const box = getPlayfieldBox(w, h);

    // Crisp square drawing frame
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(box.x, box.y, box.size, box.size);
    ctx.strokeStyle = '#D4D4D4';
    ctx.lineWidth = 1;
    ctx.strokeRect(box.x, box.y, box.size, box.size);

    // Subtle paper registration cross
    ctx.strokeStyle = '#F2F2F2';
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
        ctx.fillText('Fin anterior', ex, Math.max(box.y + 14, ey - 12));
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
        ctx.fillText('Inicio siguiente', sx, Math.min(box.y + box.size - 8, sy + 20));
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

      // Timing cursor preview when playing over an existing stroke
      if (activeAtTime && isPlaying) {
        const metrics = computePolylineMetrics(previewStroke.points);
        const state = getStrokeStateAtTime(previewStroke.points, metrics, nowT);
        const cx = box.x + state.x * box.size;
        const cy = box.y + state.y * box.size;
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = '#0A0A0A';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(cx, cy, state.isWaiting ? 11 : 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    // Active live recording stroke
    const rec = activeRecRef.current;
    if (rec && rec.points.length >= 1) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (rec.points.length >= 2) {
        ctx.strokeStyle = 'rgba(10, 10, 10, 0.15)';
        ctx.lineWidth = baseWidth * 2 * box.size;
        ctx.beginPath();
        rec.points.forEach((p, i) => {
          const px = box.x + p.x * box.size;
          const py = box.y + p.y * box.size;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.stroke();

        ctx.strokeStyle = '#0A0A0A';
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

          ctx.strokeStyle = '#0A0A0A';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(rx, ry, 4.5, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
  };

  const renderTimeline = (nowT: number) => {
    const canvas = timelineCanvasRef.current;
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
    const safeDur = Math.max(1, duration);

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);

    // Waveform band
    if (peaks.length > 0) {
      const center = 48;
      const amp = 28;
      ctx.fillStyle = '#E0E0E0';
      const barW = Math.max(1, w / peaks.length);
      for (let i = 0; i < peaks.length; i++) {
        const x = (i / peaks.length) * w;
        const bh = Math.max(1.5, peaks[i] * amp);
        ctx.fillRect(x, center - bh, barW, bh * 2);
      }
    }

    // Stroke blocks band (y: 86..126)
    ctx.strokeStyle = '#EAEAEA';
    ctx.beginPath();
    ctx.moveTo(0, 84);
    ctx.lineTo(w, 84);
    ctx.stroke();

    for (const s of strokesRef.current) {
      const x1 = (s.startTime / safeDur) * w;
      const x2 = Math.max(x1 + 5, (s.endTime / safeDur) * w);
      const isSelected = s.id === selectedStrokeId;

      ctx.fillStyle = isSelected ? '#0A0A0A' : '#404040';
      ctx.fillRect(x1, 92, x2 - x1, 26);
      if (isSelected) {
        ctx.strokeStyle = '#0A0A0A';
        ctx.lineWidth = 2;
        ctx.strokeRect(x1 - 1, 90, x2 - x1 + 2, 30);
      }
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

    // Optional post-pass coordinate smoothing when stabilizer is enabled (preserves timestamps/waits & endpoints)
    let finalPoints = rec.points;
    const stab = stabilizerRef.current;
    if (stab > 0 && finalPoints.length >= 4) {
      const passes = stab >= 0.75 ? 2 : 1;
      for (let pass = 0; pass < passes; pass++) {
        const smoothed = finalPoints.map((pt) => ({ ...pt }));
        for (let i = 1; i < finalPoints.length - 1; i++) {
          const prev = finalPoints[i - 1];
          const curr = finalPoints[i];
          const next = finalPoints[i + 1];
          smoothed[i].x = prev.x * 0.25 + curr.x * 0.5 + next.x * 0.25;
          smoothed[i].y = prev.y * 0.25 + curr.y * 0.5 + next.y * 0.25;
        }
        finalPoints = smoothed;
      }
    }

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
    if (!engine || !engine.isPlaying() || !isRecordingRun) {
      setStatusNotice('Pulsa "Grabar en tiempo real" para dibujar sincronizado con el audio.');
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
    const t = engine.getCurrentTime();
    const pressure = e.pressure || 0.5;

    activeRecRef.current = {
      isDown: true,
      startTime: t,
      rawTarget: { x: nx, y: ny, pressure },
      points: [{ x: nx, y: ny, t, pressure }],
    };
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rec = activeRecRef.current;
    const canvas = canvasRef.current;
    const engine = audioRef.current;
    if (!rec || !rec.isDown || !canvas || !engine || !engine.isPlaying()) return;

    const rect = canvas.getBoundingClientRect();
    const box = getPlayfieldBox(rect.width, rect.height);
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left - box.x) / box.size));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top - box.y) / box.size));
    const pressure = e.pressure || 0.5;
    rec.rawTarget = { x: nx, y: ny, pressure };

    const last = rec.points[rec.points.length - 1];
    const nowT = engine.getCurrentTime();
    const stab = stabilizerRef.current;

    if (stab > 0) {
      const follow = Math.max(0.14, 1 - stab * 0.92);
      const sx = last.x + (nx - last.x) * follow;
      const sy = last.y + (ny - last.y) * follow;
      if (Math.hypot(sx - last.x, sy - last.y) < 0.0025 && nowT - last.t < 0.05) return;
      rec.points.push({
        x: sx,
        y: sy,
        t: nowT,
        pressure,
      });
    } else {
      if (Math.hypot(nx - last.x, ny - last.y) < 0.006 && nowT - last.t < 0.075) return;
      rec.points.push({
        x: nx,
        y: ny,
        t: nowT,
        pressure,
      });
    }
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (canvas && canvas.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }
    if (!activeRecRef.current?.isDown) return;
    const t = audioRef.current ? audioRef.current.getCurrentTime() : currentTime;
    finalizeRecordedStroke(t);
  };

  const handleTimelinePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = timelineCanvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    const rect = canvas.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    const y = e.clientY - rect.top;
    const safeDur = Math.max(1, duration);
    const t = (x / rect.width) * safeDur;

    // If clicking in stroke block lane (y >= 84), select stroke if hit
    if (y >= 84) {
      const hit = strokes.find((s) => t >= s.startTime - 0.15 && t <= s.endTime + 0.15);
      if (hit) {
        setSelectedStrokeId(hit.id);
        setEraseRange(null);
        seekTo(hit.startTime);
        return;
      }
    }

    // Touch "Seleccionar tramo" mode (or Shift key) drags an erase window; otherwise scrub playhead
    if (timelineSelectMode || e.shiftKey) {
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
    if (!drag || !canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    const t = (x / rect.width) * Math.max(1, duration);

    if (drag.kind === 'scrub') {
      seekTo(t);
    } else {
      setEraseRange({ start: drag.startT, end: t });
    }
  };

  const handleTimelinePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = timelineCanvasRef.current;
    if (canvas && canvas.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }
    timelineDragRef.current = null;
  };

  const syncMetronomeBeatForTime = (t: number) => {
    const beatSec = 60 / Math.max(40, bpmRef.current || 120);
    lastMetronomeBeatRef.current = Math.floor((t - 0.002) / beatSec);
  };

  const seekTo = (t: number) => {
    const clamped = Math.max(0, Math.min(duration, t));
    syncMetronomeBeatForTime(clamped);
    setCurrentTime(clamped);
    audioRef.current?.seek(clamped);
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
      setCurrentTime(t);
      setIsPlaying(false);
      setIsRecordingRun(false);
    } else {
      const startAt = currentTime >= duration - 0.1 ? 0 : currentTime;
      syncMetronomeBeatForTime(startAt);
      setIsRecordingRun(true);
      setIsPlaying(true);
      engine.play(startAt, 1);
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
      setCurrentTime(t);
      setIsPlaying(false);
      setIsRecordingRun(false);
    } else {
      const startAt = currentTime >= duration - 0.1 ? 0 : currentTime;
      syncMetronomeBeatForTime(startAt);
      setIsRecordingRun(false);
      setIsPlaying(true);
      engine.play(startAt, 1);
    }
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
    setStatusNotice('Se han borrado todos los trazos.');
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
    author: patch ? patch.author : author,
    difficulty: patch ? patch.difficulty : difficulty,
    coverImage: patch ? patch.coverImage : coverImage,
    hasBackgroundVideo: patch ? patch.hasBackgroundVideo : hasBackgroundVideo,
    videoFileName: patch ? patch.videoFileName : videoFileName,
    videoOpacity: patch ? patch.videoOpacity : videoOpacity,
    videoMuted: patch ? patch.videoMuted : videoMuted,
    bpm: Math.max(40, Math.min(260, Number(bpm) || 120)),
    duration,
    defaultCorridorWidth: baseWidth,
    drawStrokes: [...strokes].sort((a, b) => a.startTime - b.startTime),
    updatedAt: Date.now(),
  });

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
              <span>Biblioteca</span>
            </button>

            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              aria-label="Título del nivel"
              className="min-w-0 flex-1 border-b border-transparent bg-transparent px-1 py-1 font-display text-sm font-semibold text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none sm:text-base"
            />
          </div>

          <div className="flex w-full flex-wrap items-center justify-between gap-1.5 sm:w-auto sm:justify-end">
            {statusNotice && (
              <span className="text-xs font-medium text-[#0A0A0A]">{statusNotice}</span>
            )}
            <div className="inline-flex items-center border border-[#D4D4D4] bg-[#FFFFFF]">
              <button
                type="button"
                disabled={!historyFlags.canUndo}
                onClick={handleUndo}
                aria-label="Deshacer"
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
                aria-label="Rehacer"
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
              <span className="hidden sm:inline">Personalizar</span>
            </button>
            <button
              type="button"
              onClick={async () => {
                await onSave(buildUpdatedLevel());
                setStatusNotice('Guardado localmente');
                window.setTimeout(() => setStatusNotice(null), 2000);
              }}
              className="inline-flex h-9 items-center gap-1 rounded-md border border-[#D4D4D4] bg-[#FFFFFF] px-2.5 text-xs font-medium text-[#0A0A0A] whitespace-nowrap shrink-0 cursor-pointer hover:bg-[#F5F5F5]"
            >
              <Save className="h-3.5 w-3.5" />
              <span>Guardar</span>
            </button>
            {onExport && (
              <button
                type="button"
                onClick={async () => {
                  const updated = buildUpdatedLevel();
                  await onSave(updated);
                  await onExport(updated);
                  setStatusNotice('Nivel exportado');
                  window.setTimeout(() => setStatusNotice(null), 2000);
                }}
                aria-label="Exportar nivel"
                className="inline-flex h-9 items-center gap-1 rounded-md border border-[#D4D4D4] bg-[#FFFFFF] px-2.5 text-xs font-medium text-[#0A0A0A] whitespace-nowrap shrink-0 cursor-pointer hover:bg-[#F5F5F5]"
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
              className={`inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                strokes.length === 0
                  ? 'bg-[#E5E5E5] text-[#737373] cursor-not-allowed'
                  : 'bg-[#0A0A0A] text-[#FFFFFF] cursor-pointer hover:bg-[#262626]'
              }`}
            >
              <Play className="h-3.5 w-3.5" />
              <span>Probar</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex w-full flex-1 flex-col gap-4 px-3 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:px-5 sm:py-5">
        {/* Controls strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 border border-[#E5E5E5] bg-[#FFFFFF] p-3 sm:px-4 sm:py-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => seekTo(0)}
              className="inline-flex h-10 w-10 items-center justify-center border border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A] cursor-pointer hover:bg-[#F5F5F5]"
              title="Ir al principio"
            >
              <RotateCcw className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={startLiveRecording}
              className={`inline-flex h-10 items-center gap-2 px-3.5 sm:px-4 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                isRecordingRun && isPlaying
                  ? 'bg-[#0A0A0A] text-[#FFFFFF]'
                  : 'border border-[#0A0A0A] bg-[#FFFFFF] text-[#0A0A0A] hover:bg-[#0A0A0A] hover:text-[#FFFFFF]'
              }`}
            >
              <Circle
                className={`h-3 w-3 ${isRecordingRun && isPlaying ? 'fill-white' : 'fill-current'}`}
              />
              <span>
                {isRecordingRun && isPlaying ? 'Detener' : 'Grabar en vivo'}
              </span>
            </button>

            <button
              type="button"
              onClick={togglePreviewPlayback}
              className="inline-flex h-10 items-center gap-1.5 border border-[#D4D4D4] bg-[#FFFFFF] px-3 text-xs font-medium text-[#0A0A0A] whitespace-nowrap shrink-0 cursor-pointer hover:bg-[#F5F5F5]"
            >
              {isPlaying && !isRecordingRun ? (
                <Pause className="h-3.5 w-3.5" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
              <span>{isPlaying && !isRecordingRun ? 'Pausar' : 'Escuchar'}</span>
            </button>

            <span className="ml-1 font-mono text-xs sm:text-sm font-medium tabular-nums text-[#0A0A0A]">
              {formatTime(currentTime)}{' '}
              <span className="text-[#737373]">/ {formatTime(duration)}</span>
            </span>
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
              title="Activar o desactivar clic de metrónomo al grabar o escuchar"
            >
              <span>{metronomeEnabled ? 'Metrónomo: Sí' : 'Metrónomo: No'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowGhostStrokes((v) => !v)}
              className={`inline-flex h-8 items-center gap-1.5 border px-2.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                showGhostStrokes
                  ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                  : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#525252] hover:text-[#0A0A0A]'
              }`}
              title="Mostrar u ocultar fantasma del trazo anterior y siguiente"
            >
              <span>{showGhostStrokes ? 'Fantasma: Sí' : 'Fantasma: No'}</span>
            </button>

            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-[#525252]">Estabilizador</span>
              <div className="inline-flex border border-[#D4D4D4] bg-[#FAFAFA] p-0.5">
                {STABILIZER_PRESETS.map((preset) => (
                  <button
                    key={preset.value}
                    type="button"
                    onClick={() => setStabilizer(preset.value)}
                    className={`px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                      stabilizer === preset.value
                        ? 'bg-[#0A0A0A] text-[#FFFFFF]'
                        : 'text-[#525252] hover:text-[#0A0A0A]'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-[#525252]">Ancho</span>
              <div className="inline-flex border border-[#D4D4D4] bg-[#FAFAFA] p-0.5">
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
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Real-Time Canvas + Touch Erase/Redraw Panel */}
        <div className="flex flex-col gap-4">
          <div className="flex flex-col border border-[#E5E5E5] bg-[#FFFFFF] p-3 sm:p-4">
            <div className="mb-2 flex items-center justify-between gap-2 text-xs text-[#525252]">
              <span className="truncate">
                {isRecordingRun && isPlaying
                  ? 'Grabando: mantén presionado, pausa o varía la velocidad al ritmo.'
                  : 'Vista previa. Pulsa "Grabar en vivo" para dibujar en tiempo real.'}
              </span>
              <span className="font-mono tabular-nums shrink-0">1 trazo a la vez</span>
            </div>

            <div className="aspect-square max-h-[56dvh] w-full">
              <canvas
                ref={canvasRef}
                onPointerDown={handleCanvasPointerDown}
                onPointerMove={handleCanvasPointerMove}
                onPointerUp={handleCanvasPointerUp}
                onPointerCancel={handleCanvasPointerUp}
                className="ink-canvas h-full w-full border border-[#E5E5E5]"
              />
            </div>
          </div>

          {/* Limited Editor Tools: Delete parts & Redraw */}
          <aside className="flex flex-col justify-between border border-[#E5E5E5] bg-[#FFFFFF] p-4">
            <div>
              <h2 className="font-display text-sm font-semibold text-[#0A0A0A]">
                Borrar partes y redibujar
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-[#525252]">
                Este modo es estrictamente en tiempo real. Para corregir un tramo, borra el trazo o un rango de tiempo, ubica el cabezal antes del hueco y vuelve a grabarlo encima.
              </p>

              {/* Delete actions */}
              <div className="mt-5 space-y-2.5 border-t border-[#F0F0F0] pt-4">
                <button
                  type="button"
                  disabled={!selectedStrokeId}
                  onClick={deleteSelectedStroke}
                  className={`flex w-full items-center justify-center gap-2 rounded-md border px-4 py-2 text-xs font-medium whitespace-nowrap transition-colors ${
                    selectedStrokeId
                      ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF] cursor-pointer hover:bg-[#262626]'
                      : 'border-[#E5E5E5] bg-[#FAFAFA] text-[#A3A3A3] cursor-not-allowed'
                  }`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Borrar trazo seleccionado</span>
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
                  className={`flex w-full items-center justify-center gap-2 rounded-md border px-4 py-2 text-xs font-medium whitespace-nowrap transition-colors ${
                    strokes.length > 0
                      ? 'border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A] cursor-pointer hover:bg-[#F5F5F5]'
                      : 'border-[#E5E5E5] bg-[#FAFAFA] text-[#A3A3A3] cursor-not-allowed'
                  }`}
                >
                  <Scissors className="h-3.5 w-3.5" />
                  <span>Borrar parte alrededor del cabezal (±1.5s)</span>
                </button>

                {eraseRange && (
                  <button
                    type="button"
                    onClick={() => deleteStrokesInTimeWindow(eraseRange.start, eraseRange.end)}
                    className="flex w-full items-center justify-center gap-2 rounded-md bg-[#0A0A0A] px-4 py-2 text-xs font-medium text-[#FFFFFF] whitespace-nowrap cursor-pointer hover:bg-[#262626]"
                  >
                    <Eraser className="h-3.5 w-3.5" />
                    <span>
                      Borrar selección ({formatTime(Math.min(eraseRange.start, eraseRange.end))} –{' '}
                      {formatTime(Math.max(eraseRange.start, eraseRange.end))})
                    </span>
                  </button>
                )}

                {confirmClearAll ? (
                  <div className="flex flex-col gap-2 border border-[#0A0A0A] bg-[#FAFAFA] p-3 text-center">
                    <span className="text-xs font-semibold text-[#0A0A0A]">
                      ¿Seguro que quieres borrar todos los trazos?
                    </span>
                    <div className="flex items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={deleteAllStrokes}
                        className="rounded bg-[#0A0A0A] px-3 py-1.5 text-xs font-medium text-[#FFFFFF] whitespace-nowrap cursor-pointer hover:bg-[#262626]"
                      >
                        Sí, borrar todo
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClearAll(false)}
                        className="rounded border border-[#D4D4D4] bg-[#FFFFFF] px-2.5 py-1.5 text-xs font-medium text-[#525252] whitespace-nowrap cursor-pointer hover:bg-[#F5F5F5]"
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={strokes.length === 0}
                    onClick={() => setConfirmClearAll(true)}
                    className={`flex w-full items-center justify-center gap-2 rounded-md border px-4 py-2 text-xs font-medium whitespace-nowrap transition-colors ${
                      strokes.length > 0
                        ? 'border-[#0A0A0A] bg-[#FFFFFF] text-[#0A0A0A] cursor-pointer hover:bg-[#0A0A0A] hover:text-[#FFFFFF]'
                        : 'border-[#E5E5E5] bg-[#FAFAFA] text-[#A3A3A3] cursor-not-allowed'
                    }`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Borrar todo</span>
                  </button>
                )}
              </div>

              {/* Recorded strokes list */}
              <div className="mt-5 border-t border-[#F0F0F0] pt-4">
                <div className="mb-2 flex items-center justify-between text-xs font-medium text-[#525252]">
                  <span>Trazos grabados</span>
                  <span className="font-mono tabular-nums">{strokes.length}</span>
                </div>
                {strokes.length === 0 ? (
                  <p className="text-xs text-[#737373]">
                    Aún no has grabado ningún trazo. Pulsa "Grabar en tiempo real" y dibuja sobre el lienzo.
                  </p>
                ) : (
                  <div className="max-h-56 divide-y divide-[#F0F0F0] overflow-y-auto border border-[#E5E5E5]">
                    {strokes.map((s, idx) => (
                      <div
                        key={s.id}
                        className={`flex items-center justify-between px-3 py-2 text-xs ${
                          s.id === selectedStrokeId
                            ? 'bg-[#0A0A0A] text-[#FFFFFF]'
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
                          title="Borrar este trazo"
                        >
                          Borrar
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <p className="mt-4 border-t border-[#F0F0F0] pt-3 text-[11px] leading-relaxed text-[#737373]">
              Consejo: activa «Seleccionar tramo» debajo y desliza el dedo sobre la línea de tiempo para marcar y borrar un rango exacto antes de regrabarlo.
            </p>
          </aside>
        </div>

        {/* Waveform + Stroke Blocks Timeline */}
        <section className="border border-[#D4D4D4] bg-[#FFFFFF] p-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#525252]">
            <span>Toca la línea de tiempo para mover el cabezal o seleccionar un trazo</span>
            <div className="flex items-center gap-2">
              <div className="inline-flex border border-[#D4D4D4] bg-[#FAFAFA] p-0.5">
                <button
                  type="button"
                  onClick={() => setTimelineSelectMode(false)}
                  className={`px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                    !timelineSelectMode
                      ? 'bg-[#0A0A0A] text-[#FFFFFF]'
                      : 'text-[#525252]'
                  }`}
                >
                  Mover cabezal
                </button>
                <button
                  type="button"
                  onClick={() => setTimelineSelectMode(true)}
                  className={`px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                    timelineSelectMode
                      ? 'bg-[#0A0A0A] text-[#FFFFFF]'
                      : 'text-[#525252]'
                  }`}
                >
                  Seleccionar tramo
                </button>
              </div>
              <span className="font-mono tabular-nums">{formatTime(duration)}</span>
            </div>
          </div>
          <canvas
            ref={timelineCanvasRef}
            onPointerDown={handleTimelinePointerDown}
            onPointerMove={handleTimelinePointerMove}
            onPointerUp={handleTimelinePointerUp}
            className="ink-canvas h-32 w-full border border-[#E5E5E5]"
          />
        </section>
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
            setStatusNotice('Personalización guardada');
            window.setTimeout(() => setStatusNotice(null), 2200);
          }}
          onClose={() => setShowCustomizeModal(false)}
        />
      )}
    </div>
  );
}
