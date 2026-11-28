import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bot,
  Eye,
  EyeOff,
  Move,
  Pause,
  PenTool,
  Play,
  RotateCcw,
  Smartphone,
} from 'lucide-react';
import { AudioEngine } from '../lib/audioEngine';
import {
  computePolylineMetrics,
  formatTime,
  getPointAtProgress,
  getStrokeStateAtTime,
  projectOntoPolyline,
  type PolylineMetrics,
} from '../lib/format';
import { triggerHaptic } from '../lib/haptics';
import {
  InkFXLayer,
  InkTrailEngine,
  getPrimaryColorHex,
  renderPenCursor,
} from '../lib/inkTrail';
import {
  getDifficultyLabel,
  PEN_COLOR_PALETTE,
  PEN_PRESETS,
  type CorridorWidthScale,
  type DrawStrokeEvent,
  type InkTrailMode,
  type LevelRecord,
  type PenSize,
  type PenStyle,
  type PlaybackRateOption,
  type PlayModifiers,
  type PlayResult,
  type SurvivalMode,
  type VideoFileRecord,
} from '../types/game';
import { PenStudio } from './PenStudio';

interface DrawPlayerProps {
  level: LevelRecord;
  audioData: ArrayBuffer;
  videoData?: VideoFileRecord | null;
  modifiers: PlayModifiers;
  onChangeModifiers: (next: PlayModifiers) => void;
  onComplete: (result: PlayResult) => void;
  onExit: () => void;
}

const PRE_GRACE = 0.45;
const POST_GRACE = 0.45;

const WIDTH_MODS: Array<{ value: CorridorWidthScale; label: string }> = [
  { value: 0.55, label: '0.55x' },
  { value: 0.75, label: '0.75x' },
  { value: 1.0, label: '1.0x' },
  { value: 1.35, label: '1.35x' },
  { value: 1.75, label: '1.75x' },
];

const SPEED_MODS: PlaybackRateOption[] = [0.75, 1, 1.25];

const SURVIVAL_OPTS: Array<{ id: SurvivalMode; label: string }> = [
  { id: 'off', label: 'Unlimited' },
  { id: 'life', label: 'Life' },
  { id: 'sudden-death', label: 'Sudden Death' },
];

const PEN_STYLE_OPTS: Array<{ id: PenStyle; label: string }> = [
  { id: 'sumi', label: 'Brush' },
  { id: 'caligrafia', label: 'Quill' },
  { id: 'fineliner', label: 'Fineliner' },
  { id: 'carboncillo', label: 'Charcoal' },
];

const PEN_SIZE_OPTS: Array<{ id: PenSize; label: string }> = [
  { id: 'fino', label: 'Fine' },
  { id: 'medio', label: 'Medium' },
  { id: 'grueso', label: 'Thick' },
];

export function DrawPlayer({
  level,
  audioData,
  videoData,
  modifiers,
  onChangeModifiers,
  onComplete,
  onExit,
}: DrawPlayerProps) {
  const [isReady, setIsReady] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [showPenModal, setShowPenModal] = useState(false);
  const [resumeCountdown, setResumeCountdown] = useState<number | null>(null);
  const [hud, setHud] = useState({
    time: 0,
    duration: level.duration,
    score: 0,
    combo: 0,
    accuracy: 100,
    health: 100,
    mustAccelerate: false,
  });

  const audioRef = useRef<AudioEngine | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const inkRef = useRef(new InkTrailEngine());
  const fxRef = useRef(new InkFXLayer());
  const countdownTimerRef = useRef<number | null>(null);
  const pointerPosRef = useRef({ x: 0, y: 0, visible: false });

  const videoUrl = useMemo(() => {
    if (!videoData) return null;
    const blob = new Blob([videoData.data], { type: videoData.mimeType || 'video/mp4' });
    return URL.createObjectURL(blob);
  }, [videoData]);

  useEffect(() => {
    return () => {
      if (videoUrl) URL.revokeObjectURL(videoUrl);
    };
  }, [videoUrl]);

  const hasVideoRef = useRef(Boolean(videoUrl));
  hasVideoRef.current = Boolean(videoUrl);

  const modifiersRef = useRef(modifiers);
  modifiersRef.current = modifiers;

  const boxGeometryRef = useRef({ x: 0, y: 0, size: 300 });

  const strokesWithMetrics = useMemo(() => {
    const sorted: DrawStrokeEvent[] = structuredClone(level.drawStrokes).sort(
      (a, b) => a.startTime - b.startTime
    );
    return sorted.map((stroke, idx) => {
      const prevEnd = idx > 0 ? sorted[idx - 1].endTime : -10;
      const nextStart = idx + 1 < sorted.length ? sorted[idx + 1].startTime : 999999;

      // Clamp grace windows so strictly ONE stroke is active at a time
      const windowStart = Math.max(
        (prevEnd + stroke.startTime) * 0.5,
        stroke.startTime - PRE_GRACE
      );
      const windowEnd = Math.min(
        (stroke.endTime + nextStart) * 0.5,
        stroke.endTime + POST_GRACE
      );

      return {
        stroke,
        metrics: computePolylineMetrics(stroke.points) as PolylineMetrics,
        windowStart,
        windowEnd,
      };
    });
  }, [level.drawStrokes]);

  const gameStateRef = useRef({
    resolvedIds: new Set<string>(),
    activeId: null as string | null,
    autoStrokeId: null as string | null,
    playerProgress: 0,
    inCorridorSamples: 0,
    totalSamples: 0,
    freeAnchorOffset: null as { strokeId: string; dx: number; dy: number } | null,
    isPointerDown: false,
    score: 0,
    combo: 0,
    maxCombo: 0,
    perfectCount: 0,
    goodCount: 0,
    missCount: 0,
    earlyCount: 0,
    lateCount: 0,
    health: 100,
    feedback: null as { text: string; subtext?: string; createdAtMs: number } | null,
    usedAuto: modifiers.autoPlay,
    finished: false,
  });

  const clearCountdown = () => {
    if (countdownTimerRef.current !== null) {
      window.clearTimeout(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    setResumeCountdown(null);
  };

  const finishGame = (failed = false) => {
    const st = gameStateRef.current;
    if (st.finished) return;
    st.finished = true;
    clearCountdown();
    audioRef.current?.stop();
    videoRef.current?.pause();
    setIsPlaying(false);

    const total = st.perfectCount + st.goodCount + st.missCount;
    const accuracy =
      total > 0
        ? Math.round(((st.perfectCount + st.goodCount * 0.65) / total) * 100)
        : 100;

    onComplete({
      levelId: level.id,
      levelTitle: level.title,
      author: level.author,
      difficulty: level.difficulty,
      coverImage: level.coverImage,
      mode: 'draw',
      score: st.score,
      accuracy,
      maxCombo: st.maxCombo,
      perfectCount: st.perfectCount,
      goodCount: st.goodCount,
      missCount: st.missCount,
      totalCount: strokesWithMetrics.length,
      earlyCount: st.earlyCount,
      lateCount: st.lateCount,
      playbackRate: modifiersRef.current.playbackRate,
      survivalMode: modifiersRef.current.survivalMode,
      failed,
      wasAuto: st.usedAuto || modifiersRef.current.autoPlay,
    });
  };

  useEffect(() => {
    const engine = new AudioEngine();
    audioRef.current = engine;
    let cancelled = false;

    void engine.loadArrayBuffer(audioData).then((res) => {
      if (cancelled) return;
      setHud((h) => ({ ...h, duration: res.duration }));
      setIsReady(true);
    });

    engine.setOnEnded(() => {
      if (!cancelled) {
        const st = gameStateRef.current;
        for (const item of strokesWithMetrics) {
          if (!st.resolvedIds.has(item.stroke.id)) {
            st.resolvedIds.add(item.stroke.id);
            if (modifiersRef.current.autoPlay) {
              st.perfectCount += 1;
              st.combo += 1;
              st.maxCombo = Math.max(st.maxCombo, st.combo);
              st.score += 400 + Math.min(250, st.combo * 10);
            } else {
              st.missCount += 1;
              st.combo = 0;
            }
          }
        }
        finishGame();
      }
    });

    return () => {
      cancelled = true;
      clearCountdown();
      engine.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audioData]);

  const registerOutcome = (
    strokeId: string,
    grade: 'perfect' | 'good' | 'miss',
    label: string,
    subtext?: string,
    fxNorm?: { x: number; y: number }
  ) => {
    const st = gameStateRef.current;
    if (st.resolvedIds.has(strokeId)) return;
    st.resolvedIds.add(strokeId);
    st.activeId = null;
    st.autoStrokeId = null;
    st.freeAnchorOffset = null;
    st.playerProgress = 0;
    st.inCorridorSamples = 0;
    st.totalSamples = 0;

    const nowMs = performance.now();
    const box = boxGeometryRef.current;
    const bx = fxNorm ? box.x + fxNorm.x * box.size : box.x + box.size * 0.5;
    const by = fxNorm ? box.y + fxNorm.y * box.size : box.y + box.size * 0.5;
    fxRef.current.triggerBurst(
      bx,
      by,
      grade,
      nowMs,
      modifiersRef.current.penConfig.bloomIntensity,
      modifiersRef.current.penConfig.hitBurstStyle,
      modifiersRef.current.penConfig
    );

    if (grade === 'perfect') {
      st.perfectCount += 1;
      st.combo += 1;
      st.maxCombo = Math.max(st.maxCombo, st.combo);
      st.score += 400 + Math.min(250, st.combo * 10);
      if (modifiersRef.current.sfxEnabled) audioRef.current?.playSfx('perfect');
    } else if (grade === 'good') {
      st.goodCount += 1;
      st.combo += 1;
      st.maxCombo = Math.max(st.maxCombo, st.combo);
      st.score += 220 + Math.min(120, st.combo * 5);
      if (modifiersRef.current.sfxEnabled) audioRef.current?.playSfx('good');
    } else {
      st.missCount += 1;
      st.combo = 0;
      if (modifiersRef.current.sfxEnabled) audioRef.current?.playSfx('miss');
    }

    if (!modifiersRef.current.autoPlay) {
      triggerHaptic(grade, modifiersRef.current.hapticsEnabled);
      const survival = modifiersRef.current.survivalMode;
      if (survival === 'sudden-death' && grade === 'miss') {
        st.health = 0;
        st.feedback = { text: label, subtext, createdAtMs: nowMs };
        finishGame(true);
        return;
      }
      if (survival === 'life') {
        if (grade === 'miss') st.health = Math.max(0, st.health - 22);
        else if (grade === 'good') st.health = Math.min(100, st.health + 3);
        else st.health = Math.min(100, st.health + 7);
        if (st.health <= 0) {
          st.feedback = { text: label, subtext, createdAtMs: nowMs };
          finishGame(true);
          return;
        }
      }
    }

    st.feedback = {
      text: label,
      subtext,
      createdAtMs: nowMs,
    };
  };

  // Game loop
  useEffect(() => {
    let raf = 0;
    let lastHudSync = 0;

    const frame = () => {
      const engine = audioRef.current;
      const nowT = engine ? engine.getCurrentTime() : 0;
      const effectiveT = nowT - (modifiersRef.current.audioOffsetMs || 0) / 1000;
      const nowMs = performance.now();
      const st = gameStateRef.current;
      const isAuto = modifiersRef.current.autoPlay;
      let mustAccelerate = false;

      if (engine && engine.isPlaying()) {
        const vid = videoRef.current;
        if (vid && vid.readyState >= 1) {
          if (vid.playbackRate !== modifiersRef.current.playbackRate) {
            vid.playbackRate = modifiersRef.current.playbackRate;
          }
          if (vid.paused) {
            void vid.play().catch(() => {});
          }
          if (Number.isFinite(vid.duration) && vid.duration > 0) {
            const targetVidT = nowT % vid.duration;
            if (Math.abs(vid.currentTime - targetVidT) > 0.28) {
              vid.currentTime = targetVidT;
            }
          }
        }
        if (isAuto) {
          st.usedAuto = true;
          const activeAuto = strokesWithMetrics.find(
            (item) =>
              !st.resolvedIds.has(item.stroke.id) &&
              effectiveT >= item.stroke.startTime &&
              effectiveT <= item.windowEnd
          );

          if (activeAuto) {
            if (st.activeId !== activeAuto.stroke.id) {
              st.activeId = activeAuto.stroke.id;
              st.playerProgress = 0;
            }
            const paceState = getStrokeStateAtTime(
              activeAuto.stroke.points,
              activeAuto.metrics,
              effectiveT
            );
            const box = boxGeometryRef.current;
            const px = box.x + paceState.x * box.size;
            const py = box.y + paceState.y * box.size;

            if (st.autoStrokeId !== activeAuto.stroke.id) {
              st.autoStrokeId = activeAuto.stroke.id;
              inkRef.current.startStroke(px, py, 0.72, nowMs);
            } else {
              inkRef.current.addPoint(
                px,
                py,
                paceState.isWaiting ? 0.55 : 0.78,
                nowMs,
                modifiersRef.current.penConfig
              );
            }

            st.playerProgress = Math.max(st.playerProgress, paceState.progress);

            if (effectiveT >= activeAuto.stroke.endTime || paceState.progress >= 0.992) {
              inkRef.current.endStroke();
              const lastPt =
                activeAuto.stroke.points[activeAuto.stroke.points.length - 1];
              registerOutcome(activeAuto.stroke.id, 'perfect', 'Perfect', 'Auto', {
                x: lastPt.x,
                y: lastPt.y,
              });
            }
          } else if (st.autoStrokeId) {
            inkRef.current.endStroke();
            st.autoStrokeId = null;
          }
        } else {
          // Manual Mode: Resolve expired strokes
          for (const item of strokesWithMetrics) {
            if (st.resolvedIds.has(item.stroke.id)) continue;
            if (effectiveT > item.windowEnd) {
              const lastPt = item.stroke.points[item.stroke.points.length - 1];
              if (st.activeId === item.stroke.id && st.playerProgress >= 0.72) {
                st.lateCount += 1;
                registerOutcome(item.stroke.id, 'good', 'Good', 'Just in time', lastPt);
              } else {
                registerOutcome(item.stroke.id, 'miss', 'Miss', 'Late', lastPt);
              }
            }
          }

          // Find single currently active stroke
          const currentItem = strokesWithMetrics.find(
            (item) =>
              !st.resolvedIds.has(item.stroke.id) &&
              effectiveT >= item.windowStart &&
              effectiveT <= item.windowEnd
          );

          if (currentItem) {
            if (st.activeId !== currentItem.stroke.id) {
              st.activeId = currentItem.stroke.id;
              st.freeAnchorOffset = null;
              st.playerProgress = 0;
              st.inCorridorSamples = 0;
              st.totalSamples = 0;
            }

            const paceState = getStrokeStateAtTime(
              currentItem.stroke.points,
              currentItem.metrics,
              effectiveT
            );

            if (
              !paceState.isWaiting &&
              paceState.progress - st.playerProgress > 0.14 &&
              st.playerProgress < 0.92
            ) {
              mustAccelerate = true;
            }
          }
        }
      }

      if (nowMs - lastHudSync > 60) {
        lastHudSync = nowMs;
        const total = st.perfectCount + st.goodCount + st.missCount;
        const acc =
          total > 0
            ? Math.round(((st.perfectCount + st.goodCount * 0.65) / total) * 100)
            : 100;
        setHud({
          time: nowT,
          duration: engine?.getDuration() || level.duration,
          score: st.score,
          combo: st.combo,
          accuracy: acc,
          health: st.health,
          mustAccelerate,
        });
      }

      renderDrawArena(effectiveT, nowMs, mustAccelerate);
      raf = requestAnimationFrame(frame);
    };

    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [level.duration, strokesWithMetrics]);

  const getPlayfieldBox = (w: number, h: number) => {
    const size = Math.min(w - 12, h - 12) * 0.94;
    return {
      size,
      x: (w - size) / 2,
      y: (h - size) / 2,
    };
  };

  const renderDrawArena = (nowT: number, nowMs: number, mustAccelerate: boolean) => {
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
    const box = getPlayfieldBox(w, h);
    boxGeometryRef.current = box;

    if (hasVideoRef.current) {
      ctx.clearRect(0, 0, w, h);
      const vis = Math.max(15, Math.min(85, level.videoOpacity ?? 42));
      const outerVeil = Math.max(0.18, Math.min(0.88, 1 - vis / 100));
      const sheetVeil = Math.max(0.22, Math.min(0.86, outerVeil * 0.92));
      ctx.fillStyle = `rgba(247, 247, 247, ${outerVeil.toFixed(2)})`;
      ctx.fillRect(0, 0, w, h);

      // Translucent sumi calligraphy sheet over background video
      ctx.fillStyle = `rgba(255, 255, 255, ${sheetVeil.toFixed(2)})`;
      ctx.fillRect(box.x, box.y, box.size, box.size);
    } else {
      ctx.fillStyle = '#F7F7F7';
      ctx.fillRect(0, 0, w, h);

      // Tactile sumi calligraphy sheet
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(box.x, box.y, box.size, box.size);
    }
    ctx.strokeStyle = '#E0E0E0';
    ctx.lineWidth = 1;
    ctx.strokeRect(box.x, box.y, box.size, box.size);

    // Subtle ink-paper registration corner brackets & center hairlines
    ctx.save();
    ctx.strokeStyle = '#F2F2F2';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(box.x + box.size * 0.5, box.y);
    ctx.lineTo(box.x + box.size * 0.5, box.y + box.size);
    ctx.moveTo(box.x, box.y + box.size * 0.5);
    ctx.lineTo(box.x + box.size, box.y + box.size * 0.5);
    ctx.stroke();

    const bLen = 12;
    ctx.strokeStyle = '#0A0A0A';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(box.x, box.y + bLen);
    ctx.lineTo(box.x, box.y);
    ctx.lineTo(box.x + bLen, box.y);

    ctx.moveTo(box.x + box.size - bLen, box.y);
    ctx.lineTo(box.x + box.size, box.y);
    ctx.lineTo(box.x + box.size, box.y + bLen);

    ctx.moveTo(box.x, box.y + box.size - bLen);
    ctx.lineTo(box.x, box.y + box.size);
    ctx.lineTo(box.x + bLen, box.y + box.size);

    ctx.moveTo(box.x + box.size - bLen, box.y + box.size);
    ctx.lineTo(box.x + box.size, box.y + box.size);
    ctx.lineTo(box.x + box.size, box.y + box.size - bLen);
    ctx.stroke();
    ctx.restore();

    const st = gameStateRef.current;
    const widthScale = modifiersRef.current.corridorWidthScale;
    const assistsOn = modifiersRef.current.assistsEnabled;

    // 1. Find either the ONE active stroke, or an upcoming preview right before windowStart
    const activeItem = strokesWithMetrics.find(
      (item) =>
        !st.resolvedIds.has(item.stroke.id) &&
        nowT >= item.windowStart &&
        nowT <= item.windowEnd
    );

    const previewItem = !activeItem
      ? strokesWithMetrics.find(
          (item) =>
            !st.resolvedIds.has(item.stroke.id) &&
            item.windowStart - nowT > 0 &&
            item.windowStart - nowT <= 1.25
        )
      : undefined;

    const farAnticipationItem =
      !activeItem && !previewItem
        ? strokesWithMetrics.find(
            (item) =>
              !st.resolvedIds.has(item.stroke.id) &&
              item.windowStart - nowT > 1.25 &&
              item.windowStart - nowT <= 3.6
          )
        : undefined;

    if (farAnticipationItem && farAnticipationItem.stroke.points.length >= 2) {
      const pts = farAnticipationItem.stroke.points;
      const startPt = pts[0];
      const sx = box.x + startPt.x * box.size;
      const sy = box.y + startPt.y * box.size;
      const waitSec = Math.max(0, farAnticipationItem.windowStart - nowT);
      const ratio = Math.max(0, Math.min(1, (waitSec - 1.25) / 2.35));

      ctx.save();
      ctx.strokeStyle = 'rgba(10, 10, 10, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(sx, sy, 14 + ratio * 24, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = 'rgba(10, 10, 10, 0.65)';
      ctx.beginPath();
      ctx.arc(sx, sy, 4.5, 0, Math.PI * 2);
      ctx.fill();

      if (assistsOn) {
        const lookPt = pts[Math.min(pts.length - 1, 5)];
        const ldx = lookPt.x - startPt.x;
        const ldy = lookPt.y - startPt.y;
        if (Math.hypot(ldx, ldy) > 0.01) {
          const ang = Math.atan2(ldy, ldx);
          drawChevron(ctx, sx + Math.cos(ang) * 16, sy + Math.sin(ang) * 16, ang, 5.5, 'rgba(10, 10, 10, 0.55)');
        }
        ctx.fillStyle = '#525252';
        ctx.font = '600 12px "DM Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(
          `Next stroke in ${waitSec.toFixed(1)}s`,
          sx,
          Math.max(box.y + 18, sy - 22)
        );
      }
      ctx.restore();
    }

    if (previewItem && previewItem.stroke.points.length >= 2) {
      const pts = previewItem.stroke.points;
      const corridorPx = previewItem.stroke.baseWidth * widthScale * 2 * box.size;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(218, 218, 218, 0.55)';
      ctx.lineWidth = corridorPx;
      ctx.beginPath();
      pts.forEach((p, i) => {
        const px = box.x + p.x * box.size;
        const py = box.y + p.y * box.size;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();

      // Dashed preview centerline
      ctx.strokeStyle = 'rgba(115, 115, 115, 0.55)';
      ctx.setLineDash([5, 5]);
      ctx.lineWidth = 2;
      ctx.beginPath();
      pts.forEach((p, i) => {
        const px = box.x + p.x * box.size;
        const py = box.y + p.y * box.size;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
      ctx.setLineDash([]);

      // Start circle countdown
      const startPt = pts[0];
      const sx = box.x + startPt.x * box.size;
      const sy = box.y + startPt.y * box.size;
      const approachRatio = Math.max(0, Math.min(1, (previewItem.windowStart - nowT) / 1.25));

      ctx.fillStyle = '#0A0A0A';
      ctx.beginPath();
      ctx.arc(sx, sy, 6, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#0A0A0A';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(sx, sy, 10 + approachRatio * 34, 0, Math.PI * 2);
      ctx.stroke();

      if (assistsOn) {
        const lookPt = pts[Math.min(pts.length - 1, 5)];
        const ldx = lookPt.x - startPt.x;
        const ldy = lookPt.y - startPt.y;
        if (Math.hypot(ldx, ldy) > 0.01) {
          const ang = Math.atan2(ldy, ldx);
          drawChevron(ctx, sx + Math.cos(ang) * 20, sy + Math.sin(ang) * 20, ang, 7, '#0A0A0A');
        }

        ctx.fillStyle = '#0A0A0A';
        ctx.font = '700 12px "DM Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(
          modifiersRef.current.drawFreePosition ? 'Draw shape anywhere' : 'Get ready here',
          sx,
          Math.max(box.y + 18, sy - 24)
        );
      }
      ctx.restore();
    }

    if (activeItem && activeItem.stroke.points.length >= 2) {
      const { stroke, metrics } = activeItem;
      const pts = stroke.points;
      const corridorRadiusPx = stroke.baseWidth * widthScale * box.size;
      const corridorDiaPx = corridorRadiusPx * 2;
      const paceState = getStrokeStateAtTime(pts, metrics, nowT);

      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Soft ink-wash outer halo
      ctx.strokeStyle = mustAccelerate ? 'rgba(10, 10, 10, 0.14)' : 'rgba(10, 10, 10, 0.045)';
      ctx.lineWidth = corridorDiaPx + (mustAccelerate ? 14 : 8);
      ctx.beginPath();
      pts.forEach((p, i) => {
        const px = box.x + p.x * box.size;
        const py = box.y + p.y * box.size;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();

      // Outer corridor border
      ctx.strokeStyle = mustAccelerate ? '#0A0A0A' : st.isPointerDown ? '#737373' : '#A3A3A3';
      ctx.lineWidth = corridorDiaPx + (mustAccelerate ? 5 : 2);
      ctx.beginPath();
      pts.forEach((p, i) => {
        const px = box.x + p.x * box.size;
        const py = box.y + p.y * box.size;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();

      // Inner tolerant corridor fill
      ctx.strokeStyle = '#EFEFEF';
      ctx.lineWidth = corridorDiaPx - 2;
      ctx.beginPath();
      pts.forEach((p, i) => {
        const px = box.x + p.x * box.size;
        const py = box.y + p.y * box.size;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();

      // Guide centerline
      ctx.strokeStyle = '#B8B8B8';
      ctx.setLineDash([6, 6]);
      ctx.lineWidth = 2;
      ctx.beginPath();
      pts.forEach((p, i) => {
        const px = box.x + p.x * box.size;
        const py = box.y + p.y * box.size;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
      ctx.setLineDash([]);

      // Assist: Animated gliding flow direction chevrons along stroke
      if (assistsOn) {
        const phaseShift = ((nowMs * 0.00022) % 0.28);
        for (const baseFrac of [0.16, 0.44, 0.72]) {
          const frac = Math.min(0.95, baseFrac + phaseShift);
          const p1 = getPointAtProgress(pts, metrics, Math.max(0, frac - 0.02));
          const p2 = getPointAtProgress(pts, metrics, Math.min(1, frac + 0.02));
          const dx = p2.x - p1.x;
          const dy = p2.y - p1.y;
          if (Math.hypot(dx, dy) > 0.002) {
            drawChevron(
              ctx,
              box.x + p1.x * box.size,
              box.y + p1.y * box.size,
              Math.atan2(dy, dx),
              6,
              '#666666'
            );
          }
        }
      }

      // Player completed progress along spine
      if (st.playerProgress > 0.01) {
        ctx.strokeStyle = '#0A0A0A';
        ctx.lineWidth = 8.5;
        ctx.beginPath();
        const maxLen = st.playerProgress * metrics.totalLength;
        ctx.moveTo(box.x + pts[0].x * box.size, box.y + pts[0].y * box.size);
        for (let i = 1; i < pts.length; i++) {
          if (metrics.cumLengths[i] <= maxLen) {
            ctx.lineTo(box.x + pts[i].x * box.size, box.y + pts[i].y * box.size);
          } else {
            const pEnd = getPointAtProgress(pts, metrics, st.playerProgress);
            ctx.lineTo(box.x + pEnd.x * box.size, box.y + pEnd.y * box.size);
            break;
          }
        }
        ctx.stroke();

        // Player tip marker
        const playerPt = getPointAtProgress(pts, metrics, st.playerProgress);
        const ptx = box.x + playerPt.x * box.size;
        const pty = box.y + playerPt.y * box.size;
        ctx.fillStyle = '#0A0A0A';
        ctx.beginPath();
        ctx.arc(ptx, pty, 7, 0, Math.PI * 2);
        ctx.fill();

        // Assist: Vector cue pointing toward pace cursor when behind
        if (assistsOn && mustAccelerate) {
          const paceX = box.x + paceState.x * box.size;
          const paceY = box.y + paceState.y * box.size;
          const dist = Math.hypot(paceX - ptx, paceY - pty);
          if (dist > 18) {
            const ang = Math.atan2(paceY - pty, paceX - ptx);
            drawChevron(
              ctx,
              ptx + Math.cos(ang) * 18,
              pty + Math.sin(ang) * 18,
              ang,
              7,
              '#0A0A0A'
            );
          }
        }
      }

      // Start & End anchors
      const startPt = pts[0];
      const endPt = pts[pts.length - 1];
      ctx.fillStyle = st.playerProgress > 0.05 ? '#525252' : '#0A0A0A';
      ctx.beginPath();
      ctx.arc(box.x + startPt.x * box.size, box.y + startPt.y * box.size, 8, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#0A0A0A';
      ctx.lineWidth = 2.5;
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(box.x + endPt.x * box.size, box.y + endPt.y * box.size, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Time-accurate song pace cursor
      const paceX = box.x + paceState.x * box.size;
      const paceY = box.y + paceState.y * box.size;

      if (paceState.isWaiting) {
        const pulse = 14 + Math.sin(nowMs * 0.014) * 3;
        ctx.strokeStyle = '#0A0A0A';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(paceX, paceY, pulse, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#0A0A0A';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(paceX, paceY, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Draw Anywhere mode: faint shifted ghost guide anchored under player's stroke start
      if (
        modifiersRef.current.drawFreePosition &&
        st.isPointerDown &&
        st.freeAnchorOffset?.strokeId === stroke.id &&
        Math.hypot(st.freeAnchorOffset.dx, st.freeAnchorOffset.dy) > 0.015
      ) {
        const { dx: offDx, dy: offDy } = st.freeAnchorOffset;
        ctx.save();
        ctx.strokeStyle = 'rgba(10, 10, 10, 0.24)';
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        pts.forEach((p, i) => {
          const px = box.x + (p.x + offDx) * box.size;
          const py = box.y + (p.y + offDy) * box.size;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.stroke();
        ctx.setLineDash([]);

        const ghostPaceX = box.x + (paceState.x + offDx) * box.size;
        const ghostPaceY = box.y + (paceState.y + offDy) * box.size;
        ctx.strokeStyle = 'rgba(10, 10, 10, 0.45)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(ghostPaceX, ghostPaceY, 8, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Assist: Clear top status cue
      if (assistsOn && !modifiersRef.current.autoPlay) {
        let statusLabel = '';
        if (mustAccelerate) {
          statusLabel = 'Speed up!';
        } else if (paceState.isWaiting) {
          statusLabel = 'Hold & wait...';
        } else if (st.playerProgress < 0.03) {
          statusLabel = modifiersRef.current.drawFreePosition
            ? 'Draw shape anywhere!'
            : 'Touch & follow the stroke!';
        }

        if (statusLabel) {
          ctx.fillStyle = '#0A0A0A';
          ctx.font = '800 15px "Plus Jakarta Sans", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(statusLabel, box.x + box.size / 2, box.y + 26);
        }
      }

      ctx.restore();
    }

    // Hit bursts, ink trail & custom pen cursor overlays
    fxRef.current.render(ctx, nowMs);
    inkRef.current.render(
      ctx,
      modifiersRef.current.inkTrailMode,
      nowMs,
      modifiersRef.current.penConfig,
      st.combo
    );
    if (pointerPosRef.current.visible && !modifiersRef.current.autoPlay) {
      renderPenCursor(
        ctx,
        pointerPosRef.current.x,
        pointerPosRef.current.y,
        modifiersRef.current.penConfig,
        st.isPointerDown
      );
    }

    // Floating judgment feedback
    if (st.feedback) {
      const age = nowMs - st.feedback.createdAtMs;
      if (age < 500) {
        const t = age / 500;
        const alpha = Math.max(0, 1 - t * t);
        const popScale = age < 90 ? 0.88 + (age / 90) * 0.18 : Math.max(1, 1.06 - ((age - 90) / 140) * 0.06);
        const lift = t * 14;
        ctx.save();
        ctx.translate(w / 2, box.y + box.size - 34 - lift);
        ctx.scale(popScale, popScale);
        ctx.fillStyle = `rgba(10, 10, 10, ${alpha.toFixed(2)})`;
        ctx.font = '800 22px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(st.feedback.text, 0, 0);
        if (st.feedback.subtext) {
          ctx.fillStyle = `rgba(82, 82, 82, ${alpha.toFixed(2)})`;
          ctx.font = '500 12px "DM Sans", sans-serif';
          ctx.fillText(st.feedback.subtext, 0, 20);
        }
        ctx.restore();
      } else {
        st.feedback = null;
      }
    }
  };

  const evaluatePointerAt = (clientX: number, clientY: number) => {
    if (modifiersRef.current.autoPlay) return;
    const canvas = canvasRef.current;
    const engine = audioRef.current;
    if (!canvas || !engine || !engine.isPlaying()) return;

    const st = gameStateRef.current;
    const rawNowT = engine.getCurrentTime();
    const effectiveT = rawNowT - (modifiersRef.current.audioOffsetMs || 0) / 1000;
    const activeItem = strokesWithMetrics.find(
      (item) =>
        !st.resolvedIds.has(item.stroke.id) &&
        effectiveT >= item.windowStart &&
        effectiveT <= item.windowEnd
    );
    if (!activeItem) return;

    const rect = canvas.getBoundingClientRect();
    const box = getPlayfieldBox(rect.width, rect.height);
    const nx = (clientX - rect.left - box.x) / box.size;
    const ny = (clientY - rect.top - box.y) / box.size;

    const { stroke, metrics } = activeItem;
    let anchorDx = 0;
    let anchorDy = 0;
    if (modifiersRef.current.drawFreePosition) {
      if (!st.freeAnchorOffset || st.freeAnchorOffset.strokeId !== stroke.id) {
        const refPt =
          st.playerProgress <= 0.06
            ? stroke.points[0]
            : getPointAtProgress(stroke.points, metrics, st.playerProgress);
        st.freeAnchorOffset = {
          strokeId: stroke.id,
          dx: nx - refPt.x,
          dy: ny - refPt.y,
        };
      }
      anchorDx = st.freeAnchorOffset.dx;
      anchorDy = st.freeAnchorOffset.dy;
    }

    const proj = projectOntoPolyline(
      nx - anchorDx,
      ny - anchorDy,
      stroke.points,
      metrics,
      st.playerProgress
    );
    const corridorLimit = stroke.baseWidth * modifiersRef.current.corridorWidthScale * 1.18;

    st.totalSamples += 1;
    if (proj.distance <= corridorLimit) {
      st.inCorridorSamples += 1;
      if (proj.progress > st.playerProgress) {
        st.playerProgress = proj.progress;
      }
    }

    if (st.playerProgress >= 0.92) {
      const coverage = st.totalSamples > 0 ? st.inCorridorSamples / st.totalSamples : 1;
      const signedDelta = effectiveT - stroke.endTime;
      if (signedDelta < -0.06) st.earlyCount += 1;
      else if (signedDelta > 0.06) st.lateCount += 1;

      const onTime = effectiveT <= stroke.endTime + 0.22;
      const endPt = stroke.points[stroke.points.length - 1];
      const fxPt = { x: endPt.x + anchorDx, y: endPt.y + anchorDy };
      if (onTime && coverage >= 0.7) {
        registerOutcome(stroke.id, 'perfect', 'Perfect', undefined, fxPt);
      } else {
        const biasSubtext =
          signedDelta < -0.09 ? 'Slightly early' : signedDelta > 0.09 ? 'Just in time' : undefined;
        registerOutcome(stroke.id, 'good', 'Good', biasSubtext, fxPt);
      }
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (modifiersRef.current.autoPlay) return;
    const canvas = canvasRef.current;
    const engine = audioRef.current;
    if (!canvas || !engine?.isPlaying()) return;
    canvas.setPointerCapture(e.pointerId);

    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    pointerPosRef.current = { x, y, visible: true };
    inkRef.current.startStroke(x, y, e.pressure || 0.5);

    const st = gameStateRef.current;
    st.isPointerDown = true;

    if (modifiersRef.current.drawFreePosition) {
      const effectiveT = engine.getCurrentTime() - (modifiersRef.current.audioOffsetMs || 0) / 1000;
      const activeItem = strokesWithMetrics.find(
        (item) =>
          !st.resolvedIds.has(item.stroke.id) &&
          effectiveT >= item.windowStart &&
          effectiveT <= item.windowEnd
      );
      if (activeItem) {
        const box = getPlayfieldBox(rect.width, rect.height);
        const nx = (x - box.x) / box.size;
        const ny = (y - box.y) / box.size;
        const refPt =
          st.playerProgress <= 0.06
            ? activeItem.stroke.points[0]
            : getPointAtProgress(activeItem.stroke.points, activeItem.metrics, st.playerProgress);
        st.freeAnchorOffset = {
          strokeId: activeItem.stroke.id,
          dx: nx - refPt.x,
          dy: ny - refPt.y,
        };
      }
    }

    evaluatePointerAt(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (modifiersRef.current.autoPlay) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    pointerPosRef.current = { x, y, visible: true };

    if (!gameStateRef.current.isPointerDown) return;
    inkRef.current.addPoint(
      x,
      y,
      e.pressure || 0.5,
      performance.now(),
      modifiersRef.current.penConfig
    );
    evaluatePointerAt(e.clientX, e.clientY);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (canvas && canvas.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }
    inkRef.current.endStroke();
    gameStateRef.current.isPointerDown = false;
  };

  const finishResumeCountdown = () => {
    clearCountdown();
    const engine = audioRef.current;
    if (!engine) return;
    if (modifiersRef.current.autoPlay) {
      gameStateRef.current.usedAuto = true;
    }
    engine.play(undefined, modifiersRef.current.playbackRate);
    const vid = videoRef.current;
    if (vid) {
      vid.playbackRate = modifiersRef.current.playbackRate;
      void vid.play().catch(() => {});
    }
    setIsPaused(false);
    setIsPlaying(true);
  };

  const beginResumeCountdown = () => {
    clearCountdown();
    setIsPaused(false);
    setResumeCountdown(3);
    if (modifiersRef.current.sfxEnabled) audioRef.current?.playSfx('tick');
    triggerHaptic('tick', modifiersRef.current.hapticsEnabled);

    const step = (remaining: number) => {
      countdownTimerRef.current = window.setTimeout(() => {
        const next = remaining - 1;
        if (next <= 0) {
          finishResumeCountdown();
        } else {
          setResumeCountdown(next);
          if (modifiersRef.current.sfxEnabled) audioRef.current?.playSfx('tick');
          triggerHaptic('tick', modifiersRef.current.hapticsEnabled);
          step(next);
        }
      }, 520);
    };
    step(3);
  };

  const startPlayback = () => {
    const engine = audioRef.current;
    if (!engine || !isReady) return;
    clearCountdown();
    if (modifiersRef.current.autoPlay) {
      gameStateRef.current.usedAuto = true;
    }
    engine.play(0, modifiersRef.current.playbackRate);
    const vid = videoRef.current;
    if (vid) {
      vid.currentTime = 0;
      vid.playbackRate = modifiersRef.current.playbackRate;
      void vid.play().catch(() => {});
    }
    setIsPlaying(true);
    setIsPaused(false);
  };

  const togglePause = () => {
    const engine = audioRef.current;
    if (!engine || !isReady) return;
    if (resumeCountdown !== null) {
      clearCountdown();
      videoRef.current?.pause();
      setIsPaused(true);
      setIsPlaying(false);
      return;
    }
    if (isPaused) {
      beginResumeCountdown();
    } else {
      engine.pause();
      videoRef.current?.pause();
      setIsPaused(true);
      setIsPlaying(false);
    }
  };

  const restartPlay = () => {
    const engine = audioRef.current;
    if (!engine) return;
    clearCountdown();
    engine.stop();
    inkRef.current.clear();
    fxRef.current.clear();
    gameStateRef.current = {
      resolvedIds: new Set(),
      activeId: null,
      autoStrokeId: null,
      playerProgress: 0,
      inCorridorSamples: 0,
      totalSamples: 0,
      freeAnchorOffset: null,
      isPointerDown: false,
      score: 0,
      combo: 0,
      maxCombo: 0,
      perfectCount: 0,
      goodCount: 0,
      missCount: 0,
      earlyCount: 0,
      lateCount: 0,
      health: 100,
      feedback: null,
      usedAuto: modifiersRef.current.autoPlay,
      finished: false,
    };
    setHud((h) => ({
      ...h,
      time: 0,
      score: 0,
      combo: 0,
      accuracy: 100,
      health: 100,
      mustAccelerate: false,
    }));
    engine.play(0, modifiersRef.current.playbackRate);
    const vid = videoRef.current;
    if (vid) {
      vid.currentTime = 0;
      vid.playbackRate = modifiersRef.current.playbackRate;
      void vid.play().catch(() => {});
    }
    setIsPlaying(true);
    setIsPaused(false);
  };

  const seekPlayerTo = (targetT: number) => {
    const engine = audioRef.current;
    if (!engine) return;
    const dur = engine.getDuration() || level.duration;
    const clamped = Math.max(0, Math.min(dur, targetT));

    engine.seek(clamped);
    const vid = videoRef.current;
    if (vid) {
      vid.currentTime = clamped % (vid.duration || dur);
    }

    const st = gameStateRef.current;
    const resolved = new Set<string>();
    for (const item of strokesWithMetrics) {
      if (item.stroke.endTime < clamped) {
        resolved.add(item.stroke.id);
      }
    }
    st.resolvedIds = resolved;
    st.activeId = null;
    st.autoStrokeId = null;
    st.freeAnchorOffset = null;
    st.playerProgress = 0;
    st.finished = false;

    setHud((h) => ({
      ...h,
      time: clamped,
    }));

    if (isPaused) {
      setIsPlaying(false);
    } else {
      setIsPlaying(true);
      setIsPaused(false);
      if (!engine.isPlaying()) {
        engine.play(clamped, modifiersRef.current.playbackRate);
      }
    }
  };

  const progressPct = hud.duration > 0 ? Math.min(100, (hud.time / hud.duration) * 100) : 0;

  return (
    <div className="mx-auto flex h-[100dvh] w-full max-w-[840px] flex-col overflow-hidden bg-[#F7F7F7] pb-[env(safe-area-inset-bottom)] md:border-x md:border-[#E5E5E5]">
      {/* Compact Mobile/Tablet HUD */}
      <header className="border-b border-[#E5E5E5] bg-[#FFFFFF] px-3 py-2 pt-[calc(0.5rem+env(safe-area-inset-top))] sm:px-5 sm:py-3">
        <div className="flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => {
                clearCountdown();
                audioRef.current?.stop();
                onExit();
              }}
              aria-label="Exit"
              className="inline-flex h-10 items-center gap-1 rounded-md border border-[#D4D4D4] bg-[#FFFFFF] px-2.5 sm:px-3 text-xs font-medium text-[#0A0A0A] whitespace-nowrap shrink-0 cursor-pointer hover:bg-[#F5F5F5]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Exit</span>
            </button>

            <button
              type="button"
              onClick={togglePause}
              disabled={!isReady}
              aria-label={isPaused ? 'Resume' : 'Pause'}
              className="inline-flex h-10 items-center gap-1 rounded-md border border-[#D4D4D4] bg-[#FFFFFF] px-2.5 sm:px-3 text-xs font-medium text-[#0A0A0A] whitespace-nowrap shrink-0 cursor-pointer hover:bg-[#F5F5F5]"
            >
              {isPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">
                {resumeCountdown !== null ? 'Pause' : isPaused ? 'Resume' : 'Pause'}
              </span>
            </button>

            <button
              type="button"
              onClick={() =>
                onChangeModifiers({ ...modifiers, assistsEnabled: !modifiers.assistsEnabled })
              }
              aria-label={modifiers.assistsEnabled ? 'Disable visual assists' : 'Enable visual assists'}
              className={`inline-flex h-10 items-center gap-1 rounded-md border px-2.5 text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                modifiers.assistsEnabled
                  ? 'border-[#0A0A0A] bg-[#FFFFFF] text-[#0A0A0A]'
                  : 'border-[#D4D4D4] bg-[#FAFAFA] text-[#737373]'
              }`}
            >
              {modifiers.assistsEnabled ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{modifiers.assistsEnabled ? 'Assists' : 'No assists'}</span>
            </button>

            <button
              type="button"
              onClick={() =>
                onChangeModifiers({ ...modifiers, autoPlay: !modifiers.autoPlay })
              }
              className={`inline-flex h-10 items-center gap-1 rounded-md border px-2.5 text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                modifiers.autoPlay
                  ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                  : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#525252] hover:text-[#0A0A0A]'
              }`}
            >
              <Bot className="h-3.5 w-3.5" />
              <span>Auto</span>
            </button>
          </div>

          <div className="flex items-center gap-3 sm:gap-5 font-mono text-xs sm:text-sm tabular-nums">
            <div>
              <span className="hidden sm:inline mr-1.5 text-xs font-sans text-[#525252]">Score</span>
              <strong className="text-[#0A0A0A]">{hud.score}</strong>
            </div>
            <div>
              <span className="hidden sm:inline mr-1.5 text-xs font-sans text-[#525252]">Combo</span>
              <strong className="text-[#0A0A0A]">{hud.combo}x</strong>
            </div>
            <div>
              <span className="hidden sm:inline mr-1.5 text-xs font-sans text-[#525252]">Accuracy</span>
              <strong className="text-[#0A0A0A]">{hud.accuracy}%</strong>
            </div>
          </div>
        </div>

        <div
          className="mt-2 flex items-center gap-2.5 cursor-pointer select-none group py-1.5 touch-none"
          onPointerDown={(e) => {
            e.stopPropagation();
            const el = e.currentTarget;
            try {
              el.setPointerCapture(e.pointerId);
            } catch {}
            const rect = el.getBoundingClientRect();
            const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
            const pct = x / rect.width;
            const targetT = pct * (hud.duration || level.duration);
            seekPlayerTo(targetT);
          }}
          onPointerMove={(e) => {
            e.stopPropagation();
            const el = e.currentTarget;
            const rect = el.getBoundingClientRect();
            const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
            const pct = x / rect.width;
            const targetT = pct * (hud.duration || level.duration);
            seekPlayerTo(targetT);
          }}
          onPointerUp={(e) => {
            e.stopPropagation();
            const el = e.currentTarget;
            try {
              el.releasePointerCapture(e.pointerId);
            } catch {}
          }}
          title="Click or drag to seek timeline"
        >
          <div className="h-2 flex-1 bg-[#E5E5E5] relative group-hover:bg-[#D4D4D4] transition-colors rounded-sm overflow-hidden">
            <div className="h-full bg-[#0A0A0A]" style={{ width: `${progressPct}%` }} />
          </div>
          {modifiers.survivalMode === 'life' && !modifiers.autoPlay && (
            <div className="flex items-center gap-1.5">
              <div className="h-1.5 w-16 sm:w-24 border border-[#D4D4D4] bg-[#FFFFFF]">
                <div
                  className="h-full bg-[#0A0A0A] transition-[width] duration-150"
                  style={{ width: `${Math.max(0, Math.min(100, hud.health))}%` }}
                />
              </div>
              <span className="font-mono text-[10px] tabular-nums text-[#0A0A0A]">
                {Math.round(hud.health)}%
              </span>
            </div>
          )}
          {modifiers.survivalMode === 'sudden-death' && !modifiers.autoPlay && (
            <span className="border border-[#0A0A0A] px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#0A0A0A]">
              Sudden Death
            </span>
          )}
          <span className="font-mono text-[11px] tabular-nums text-[#525252]">
            {modifiers.autoPlay ? 'AUTO · ' : ''}
            {modifiers.playbackRate !== 1 ? `${modifiers.playbackRate}x · ` : ''}
            {formatTime(hud.time, false)} / {formatTime(hud.duration, false)}
          </span>
        </div>
      </header>

      {/* Play Arena */}
      <div className="relative flex-1 overflow-hidden">
        {videoUrl && (
          <video
            ref={videoRef}
            src={videoUrl}
            muted={level.videoMuted ?? true}
            loop
            playsInline
            preload="auto"
            className="pointer-events-none absolute inset-0 z-0 h-full w-full object-cover"
          />
        )}

        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onPointerLeave={() => {
            pointerPosRef.current.visible = false;
          }}
          className="ink-canvas relative z-10 block h-full w-full"
        />

        {/* Resume 3·2·1 Countdown Overlay */}
        {resumeCountdown !== null && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#F7F7F7]/85 p-4">
            <div className="sumi-sheet border border-[#0A0A0A] bg-[#FFFFFF] px-10 py-8 text-center">
              <div className="text-xs font-medium uppercase tracking-wider text-[#525252]">
                Resuming
              </div>
              <div className="mt-2 font-mono text-6xl font-bold tabular-nums text-[#0A0A0A]">
                {resumeCountdown}
              </div>
              <button
                type="button"
                onClick={finishResumeCountdown}
                className="mt-5 rounded-md border border-[#D4D4D4] bg-[#FFFFFF] px-3.5 py-1.5 text-xs font-medium text-[#525252] cursor-pointer hover:text-[#0A0A0A]"
              >
                Skip
              </button>
            </div>
          </div>
        )}

        {(!isPlaying || isPaused) && resumeCountdown === null && (
          <div className="absolute inset-0 z-20 flex items-center justify-center overflow-y-auto bg-[#F7F7F7]/92 p-4 sm:p-6">
            <div className="sumi-sheet w-full max-w-lg border border-[#E5E5E5] bg-[#FFFFFF] p-5 sm:p-8 text-center">
              {!isPaused && level.coverImage && (
                <div className="mx-auto mb-3 h-20 w-20 overflow-hidden border border-[#E5E5E5]">
                  <img
                    src={level.coverImage}
                    alt=""
                    className="h-full w-full object-cover"
                  />
                </div>
              )}
              <h2 className="font-display text-xl sm:text-2xl font-bold text-[#0A0A0A]">
                {isPaused ? 'Pause' : level.title}
              </h2>
              {!isPaused && (
                <p className="mt-1 text-xs font-medium text-[#525252]">
                  {getDifficultyLabel(level.difficulty)}
                  {level.author ? ` · by ${level.author}` : ''}
                  {videoUrl ? ' · With background video' : ''}
                </p>
              )}
              <p className="mt-2 text-xs sm:text-sm text-[#525252]">
                {isPaused
                  ? 'Adjust modifiers, speed, offset, or assists before continuing.'
                  : 'Follow the stroke and real rhythm inside the corridor. Respect pauses and accelerate if behind.'}
              </p>

              {/* Assists, Auto & Haptics Controls */}
              <div className="mt-5 grid grid-cols-2 gap-2 border-t border-[#F0F0F0] pt-4">
                <button
                  type="button"
                  onClick={() =>
                    onChangeModifiers({ ...modifiers, assistsEnabled: !modifiers.assistsEnabled })
                  }
                  className={`inline-flex items-center justify-center gap-1.5 rounded-md border px-3 py-2 text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                    modifiers.assistsEnabled
                      ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                      : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#525252]'
                  }`}
                >
                  {modifiers.assistsEnabled ? (
                    <Eye className="h-3.5 w-3.5" />
                  ) : (
                    <EyeOff className="h-3.5 w-3.5" />
                  )}
                  <span>{modifiers.assistsEnabled ? 'Assists: Yes' : 'Assists: No'}</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    onChangeModifiers({ ...modifiers, autoPlay: !modifiers.autoPlay })
                  }
                  className={`inline-flex items-center justify-center gap-1.5 rounded-md border px-3 py-2 text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                    modifiers.autoPlay
                      ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                      : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#525252]'
                  }`}
                >
                  <Bot className="h-3.5 w-3.5" />
                  <span>{modifiers.autoPlay ? 'Auto Mode: Yes' : 'Auto Mode: No'}</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    onChangeModifiers({ ...modifiers, hapticsEnabled: !modifiers.hapticsEnabled })
                  }
                  className="inline-flex items-center justify-center gap-1.5 rounded-md border border-[#D4D4D4] bg-[#FFFFFF] px-3 py-2 text-xs font-medium text-[#0A0A0A] whitespace-nowrap cursor-pointer hover:bg-[#F5F5F5]"
                >
                  <Smartphone className="h-3.5 w-3.5" />
                  <span>{modifiers.hapticsEnabled ? 'Haptics: Yes' : 'Haptics: No'}</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    onChangeModifiers({
                      ...modifiers,
                      drawFreePosition: !modifiers.drawFreePosition,
                    })
                  }
                  title="Draw the shown shape from anywhere on the canvas"
                  className={`inline-flex items-center justify-center gap-1.5 rounded-md border px-3 py-2 text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                    modifiers.drawFreePosition
                      ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                      : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#525252]'
                  }`}
                >
                  <Move className="h-3.5 w-3.5" />
                  <span>{modifiers.drawFreePosition ? 'Draw Anywhere: Yes' : 'Draw Anywhere: No'}</span>
                </button>
              </div>

              {/* Speed & Offset Controls */}
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div>
                  <span className="block text-xs font-semibold text-[#0A0A0A]">Speed</span>
                  <div className="mt-1.5 inline-flex border border-[#D4D4D4] bg-[#FAFAFA] p-0.5">
                    {SPEED_MODS.map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => onChangeModifiers({ ...modifiers, playbackRate: r })}
                        className={`px-2.5 py-1.5 font-mono text-xs whitespace-nowrap shrink-0 cursor-pointer ${
                          modifiers.playbackRate === r
                            ? 'bg-[#0A0A0A] text-[#FFFFFF]'
                            : 'text-[#525252] hover:text-[#0A0A0A]'
                        }`}
                      >
                        {r}x
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="block text-xs font-semibold text-[#0A0A0A]">Audio Offset</span>
                  <div className="mt-1.5 inline-flex items-center border border-[#D4D4D4] bg-[#FAFAFA] p-0.5">
                    <button
                      type="button"
                      onClick={() =>
                        onChangeModifiers({
                          ...modifiers,
                          audioOffsetMs: Math.max(-200, modifiers.audioOffsetMs - 10),
                        })
                      }
                      className="px-2 py-1.5 font-mono text-xs text-[#0A0A0A] cursor-pointer hover:bg-[#FFFFFF]"
                    >
                      -10
                    </button>
                    <span className="min-w-[60px] px-1.5 font-mono text-xs font-semibold tabular-nums text-[#0A0A0A]">
                      {modifiers.audioOffsetMs > 0
                        ? `+${modifiers.audioOffsetMs}ms`
                        : `${modifiers.audioOffsetMs}ms`}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onChangeModifiers({
                          ...modifiers,
                          audioOffsetMs: Math.min(200, modifiers.audioOffsetMs + 10),
                        })
                      }
                      className="px-2 py-1.5 font-mono text-xs text-[#0A0A0A] cursor-pointer hover:bg-[#FFFFFF]"
                    >
                      +10
                    </button>
                  </div>
                </div>
              </div>

              {/* Corridor Width Modifier Selector */}
              <div className="mt-4">
                <span className="block text-xs font-semibold text-[#0A0A0A]">
                  Corridor Width
                </span>
                <div className="mt-2 inline-flex flex-wrap justify-center border border-[#D4D4D4] bg-[#FAFAFA] p-0.5">
                  {WIDTH_MODS.map((m) => (
                    <button
                      key={m.value}
                      type="button"
                      onClick={() =>
                        onChangeModifiers({ ...modifiers, corridorWidthScale: m.value })
                      }
                      className={`px-2.5 py-1.5 font-mono text-xs whitespace-nowrap shrink-0 cursor-pointer ${
                        modifiers.corridorWidthScale === m.value
                          ? 'bg-[#0A0A0A] text-[#FFFFFF]'
                          : 'text-[#525252] hover:text-[#0A0A0A]'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Optional Survival Mode & Quick Pen Customization */}
              <div className="mt-4 space-y-3 border-t border-[#F0F0F0] pt-4">
                <div>
                  <span className="block text-xs font-semibold text-[#0A0A0A]">
                    Challenge (optional)
                  </span>
                  <div className="mt-1.5 inline-flex flex-wrap justify-center border border-[#D4D4D4] bg-[#FAFAFA] p-0.5">
                    {SURVIVAL_OPTS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onChangeModifiers({ ...modifiers, survivalMode: opt.id })}
                        className={`px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                          modifiers.survivalMode === opt.id
                            ? 'bg-[#0A0A0A] text-[#FFFFFF]'
                            : 'text-[#525252] hover:text-[#0A0A0A]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-center gap-2">
                    <span className="text-xs font-semibold text-[#0A0A0A]">Pen</span>
                    <button
                      type="button"
                      onClick={() => setShowPenModal(true)}
                      className="inline-flex items-center gap-1 rounded border border-[#0A0A0A] bg-[#FFFFFF] px-2 py-0.5 text-[11px] font-medium text-[#0A0A0A] whitespace-nowrap cursor-pointer hover:bg-[#0A0A0A] hover:text-[#FFFFFF]"
                    >
                      <PenTool className="h-3 w-3" />
                      <span>Advanced Studio</span>
                    </button>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center justify-center gap-1.5">
                    <div className="inline-flex flex-wrap justify-center border border-[#D4D4D4] bg-[#FAFAFA] p-0.5">
                      {PEN_STYLE_OPTS.map((opt) => {
                        const mappedPresetId =
                          opt.id === 'sumi'
                            ? 'sumi-clasico'
                            : opt.id === 'caligrafia'
                              ? 'caligrafia-bisel'
                              : opt.id === 'fineliner'
                                ? 'estilografo'
                                : 'carboncillo-aspero';
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              const preset = PEN_PRESETS.find((p) => p.id === mappedPresetId);
                              onChangeModifiers({
                                ...modifiers,
                                penConfig: preset
                                  ? { ...preset.config }
                                  : { ...modifiers.penConfig, style: opt.id },
                              });
                            }}
                            className={`px-2 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                              modifiers.penConfig.style === opt.id
                                ? 'bg-[#0A0A0A] text-[#FFFFFF]'
                                : 'text-[#525252] hover:text-[#0A0A0A]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                    <div className="inline-flex border border-[#D4D4D4] bg-[#FAFAFA] p-0.5">
                      {PEN_SIZE_OPTS.map((opt) => {
                        const px = opt.id === 'fino' ? 6 : opt.id === 'grueso' ? 18 : 11;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              onChangeModifiers({
                                ...modifiers,
                                penConfig: {
                                  ...modifiers.penConfig,
                                  size: opt.id,
                                  thicknessPx: px,
                                },
                              })
                            }
                            className={`px-2 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                              modifiers.penConfig.size === opt.id
                                ? 'bg-[#0A0A0A] text-[#FFFFFF]'
                                : 'text-[#525252] hover:text-[#0A0A0A]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5">
                    {PEN_COLOR_PALETTE.slice(0, 9).map((pig) => {
                      const active =
                        modifiers.penConfig.inkPigment === pig.id ||
                        (modifiers.penConfig.inkPigment === 'personalizado' &&
                          modifiers.penConfig.customColor.toUpperCase() === pig.hex.toUpperCase());
                      return (
                        <button
                          key={pig.id}
                          type="button"
                          title={pig.label}
                          aria-label={pig.label}
                          onClick={() =>
                            onChangeModifiers({
                              ...modifiers,
                              penConfig: {
                                ...modifiers.penConfig,
                                inkPigment: pig.id,
                                customColor: pig.hex,
                              },
                            })
                          }
                          className={`h-5 w-5 rounded-full border cursor-pointer transition-transform ${
                            active
                              ? 'scale-110 border-[#0A0A0A] ring-2 ring-[#0A0A0A] ring-offset-1'
                              : 'border-[#D4D4D4] hover:scale-105'
                          }`}
                          style={{ backgroundColor: pig.hex }}
                        />
                      );
                    })}
                    <label
                      title="Custom color"
                      className="inline-flex h-5 cursor-pointer items-center gap-1 rounded-full border border-[#D4D4D4] bg-[#FFFFFF] px-1.5 text-[10px] font-medium text-[#0A0A0A]"
                    >
                      <input
                        type="color"
                        value={getPrimaryColorHex(modifiers.penConfig)}
                        onChange={(e) =>
                          onChangeModifiers({
                            ...modifiers,
                            penConfig: {
                              ...modifiers.penConfig,
                              inkPigment: 'personalizado',
                              customColor: e.target.value.toUpperCase(),
                            },
                          })
                        }
                        className="h-3.5 w-3.5 cursor-pointer border-0 bg-transparent p-0"
                      />
                      <span>Other</span>
                    </label>
                  </div>
                  <div className="mt-3 border-t border-[#F0F0F0] pt-3">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-[11px] font-medium text-[#0A0A0A]">Stroke Stabilizer</span>
                      <span className="font-mono text-[11px] text-[#525252]">{modifiers.penConfig.stabilizer} / 10</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={10}
                      step={1}
                      value={modifiers.penConfig.stabilizer}
                      onChange={(e) =>
                        onChangeModifiers({
                          ...modifiers,
                          penConfig: {
                            ...modifiers.penConfig,
                            stabilizer: Number(e.target.value),
                          },
                        })
                      }
                      className="w-full accent-[#0A0A0A] cursor-pointer"
                    />
                  </div>
                </div>
              </div>

              {/* Ink Trail Selector */}
              <div className="mt-4">
                <span className="block text-xs font-semibold text-[#0A0A0A]">
                  Ink Trail
                </span>
                <div className="mt-2 inline-flex flex-wrap justify-center border border-[#D4D4D4] bg-[#FAFAFA] p-0.5">
                  {(
                    [
                      { id: 'fast-fade', label: 'Fast Ink' },
                      { id: 'persistent', label: 'Persistent Ink' },
                      { id: 'off', label: 'No Ink' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        onChangeModifiers({ ...modifiers, inkTrailMode: opt.id as InkTrailMode })
                      }
                      className={`px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                        modifiers.inkTrailMode === opt.id
                          ? 'bg-[#0A0A0A] text-[#FFFFFF]'
                          : 'text-[#525252] hover:text-[#0A0A0A]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  disabled={!isReady}
                  onClick={isPaused ? togglePause : startPlayback}
                  className="inline-flex items-center gap-2 rounded-md bg-[#0A0A0A] px-5 py-2.5 text-sm font-medium text-[#FFFFFF] whitespace-nowrap shrink-0 cursor-pointer hover:bg-[#262626]"
                >
                  <Play className="h-4 w-4" />
                  <span>{!isReady ? 'Loading audio...' : isPaused ? 'Continue' : 'Start'}</span>
                </button>
                {isPaused && (
                  <button
                    type="button"
                    onClick={restartPlay}
                    className="inline-flex items-center gap-2 rounded-md border border-[#D4D4D4] bg-[#FFFFFF] px-4 py-2.5 text-sm font-medium text-[#0A0A0A] whitespace-nowrap shrink-0 cursor-pointer hover:bg-[#F5F5F5]"
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>Restart</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {showPenModal && (
          <PenStudio
            variant="modal"
            penConfig={modifiers.penConfig}
            inkTrailMode={modifiers.inkTrailMode}
            onChangePenConfig={(penConfig) => onChangeModifiers({ ...modifiers, penConfig })}
            onChangeInkTrailMode={(inkTrailMode) =>
              onChangeModifiers({ ...modifiers, inkTrailMode })
            }
            onClose={() => setShowPenModal(false)}
          />
        )}
      </div>
    </div>
  );
}

function drawChevron(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angleRad: number,
  size: number,
  color: string
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angleRad);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-size, -size);
  ctx.lineTo(size * 0.4, 0);
  ctx.lineTo(-size, size);
  ctx.stroke();
  ctx.restore();
}
