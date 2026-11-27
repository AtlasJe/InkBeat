import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bot,
  Eye,
  EyeOff,
  Pause,
  PenTool,
  Play,
  RotateCcw,
  Smartphone,
} from 'lucide-react';
import { AudioEngine } from '../lib/audioEngine';
import { formatTime } from '../lib/format';
import { triggerHaptic } from '../lib/haptics';
import {
  InkFXLayer,
  InkTrailEngine,
  getPrimaryColorHex,
  renderPenCursor,
} from '../lib/inkTrail';
import {
  angularDiffRad,
  DIRECTIONS,
  getDifficultyLabel,
  normalizeFlickEvents,
  PEN_COLOR_PALETTE,
  PEN_PRESETS,
  vectorToDirection,
  type DirectionIndex,
  type FlickNote,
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

interface DirectionsPlayerProps {
  level: LevelRecord;
  audioData: ArrayBuffer;
  videoData?: VideoFileRecord | null;
  modifiers: PlayModifiers;
  onChangeModifiers: (next: PlayModifiers) => void;
  onComplete: (result: PlayResult) => void;
  onExit: () => void;
}

interface FloatingFeedback {
  text: string;
  subtext?: string;
  createdAtMs: number;
}

interface AutoSwipeAnim {
  angleRad: number;
  startedAtMs: number;
  durationMs: number;
  lastStep: number;
}

const APPROACH_WINDOW = 1.35;
const HIT_PERFECT = 0.095;
const HIT_GOOD = 0.22;
const MISS_AFTER = 0.25;

const SPEED_MODS: PlaybackRateOption[] = [0.75, 1, 1.25];

const SURVIVAL_OPTS: Array<{ id: SurvivalMode; label: string }> = [
  { id: 'off', label: 'Sin límite' },
  { id: 'life', label: 'Vida' },
  { id: 'sudden-death', label: 'Muerte súbita' },
];

const PEN_STYLE_OPTS: Array<{ id: PenStyle; label: string }> = [
  { id: 'sumi', label: 'Pincel' },
  { id: 'caligrafia', label: 'Pluma' },
  { id: 'fineliner', label: 'Estilógrafo' },
  { id: 'carboncillo', label: 'Carboncillo' },
];

const PEN_SIZE_OPTS: Array<{ id: PenSize; label: string }> = [
  { id: 'fino', label: 'Fino' },
  { id: 'medio', label: 'Medio' },
  { id: 'grueso', label: 'Grueso' },
];

export function DirectionsPlayer({
  level,
  audioData,
  videoData,
  modifiers,
  onChangeModifiers,
  onComplete,
  onExit,
}: DirectionsPlayerProps) {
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

  const eventsRef = useRef<FlickNote[]>(normalizeFlickEvents(level.directionEvents));

  const arenaGeometryRef = useRef({ cx: 200, cy: 200, compassR: 130 });

  const gameStateRef = useRef({
    resolvedIds: new Set<string>(),
    autoSwipes: [] as AutoSwipeAnim[],
    isPointerDown: false,
    downX: 0,
    downY: 0,
    downTime: 0,
    liveSwipeDir: null as DirectionIndex | null,
    score: 0,
    combo: 0,
    maxCombo: 0,
    perfectCount: 0,
    goodCount: 0,
    missCount: 0,
    earlyCount: 0,
    lateCount: 0,
    health: 100,
    feedback: null as FloatingFeedback | null,
    usedAuto: modifiers.autoPlay,
    lastBeatPulseMs: 0,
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
      mode: 'directions',
      score: st.score,
      accuracy,
      maxCombo: st.maxCombo,
      perfectCount: st.perfectCount,
      goodCount: st.goodCount,
      missCount: st.missCount,
      totalCount: eventsRef.current.length,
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
        for (const ev of eventsRef.current) {
          if (!st.resolvedIds.has(ev.id)) {
            st.resolvedIds.add(ev.id);
            if (modifiersRef.current.autoPlay) {
              st.perfectCount += 1;
              st.combo += 1;
              st.maxCombo = Math.max(st.maxCombo, st.combo);
              st.score += 300 + Math.min(200, st.combo * 8);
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
    noteId: string,
    grade: 'perfect' | 'good' | 'miss',
    label: string,
    subtext?: string,
    fxPos?: { x: number; y: number }
  ) => {
    const st = gameStateRef.current;
    if (st.resolvedIds.has(noteId)) return;
    st.resolvedIds.add(noteId);

    const geom = arenaGeometryRef.current;
    const burstX = fxPos?.x ?? geom.cx;
    const burstY = fxPos?.y ?? geom.cy;
    const nowMs = performance.now();
    fxRef.current.triggerBurst(
      burstX,
      burstY,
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
      st.score += 300 + Math.min(200, st.combo * 8);
      st.lastBeatPulseMs = nowMs;
      if (modifiersRef.current.sfxEnabled) audioRef.current?.playSfx('perfect');
    } else if (grade === 'good') {
      st.goodCount += 1;
      st.combo += 1;
      st.maxCombo = Math.max(st.maxCombo, st.combo);
      st.score += 150 + Math.min(100, st.combo * 4);
      st.lastBeatPulseMs = nowMs;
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
      autoSwipes: [],
      isPointerDown: false,
      downX: 0,
      downY: 0,
      downTime: 0,
      liveSwipeDir: null,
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
      lastBeatPulseMs: 0,
      finished: false,
    };
    setHud((h) => ({ ...h, time: 0, score: 0, combo: 0, accuracy: 100, health: 100 }));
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
    for (const ev of normalizeFlickEvents(level.directionEvents || [])) {
      if (ev.time < clamped) {
        resolved.add(ev.id);
      }
    }
    st.resolvedIds = resolved;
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

  // Main 60-120fps game & render loop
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
          const { cx, cy, compassR } = arenaGeometryRef.current;

          // Auto-perform swipes on exact beat
          for (const ev of eventsRef.current) {
            if (st.resolvedIds.has(ev.id)) continue;
            if (effectiveT >= ev.time) {
              const dir = DIRECTIONS[ev.direction];
              const rimX = cx + dir.dx * compassR * 0.9;
              const rimY = cy + dir.dy * compassR * 0.9;
              st.autoSwipes.push({
                angleRad: dir.angleRad,
                startedAtMs: nowMs,
                durationMs: 130,
                lastStep: -1,
              });
              inkRef.current.startStroke(cx, cy, 0.72, nowMs);
              registerOutcome(ev.id, 'perfect', 'Perfecto', 'Auto', { x: rimX, y: rimY });
            }
          }

          // Advance synthetic auto-flick ink trails
          const remainingSwipes: AutoSwipeAnim[] = [];
          for (const anim of st.autoSwipes) {
            const p = Math.min(1, (nowMs - anim.startedAtMs) / anim.durationMs);
            const dist = compassR * 0.96 * p;
            const px = cx + Math.cos(anim.angleRad) * dist;
            const py = cy + Math.sin(anim.angleRad) * dist;
            inkRef.current.addPoint(
              px,
              py,
              0.78 - p * 0.3,
              nowMs,
              modifiersRef.current.penConfig
            );
            if (p >= 1) {
              inkRef.current.endStroke();
            } else {
              remainingSwipes.push(anim);
            }
          }
          st.autoSwipes = remainingSwipes;
        } else {
          // Manual Mode: Check misses on unresolved flicks whose window expired
          for (const ev of eventsRef.current) {
            if (st.resolvedIds.has(ev.id)) continue;
            if (effectiveT > ev.time + MISS_AFTER) {
              const dir = DIRECTIONS[ev.direction];
              const { cx, cy, compassR } = arenaGeometryRef.current;
              registerOutcome(ev.id, 'miss', 'Fallo', 'Tiempo agotado', {
                x: cx + dir.dx * compassR * 0.7,
                y: cy + dir.dy * compassR * 0.7,
              });
            }
          }
        }
      }

      if (nowMs - lastHudSync > 65) {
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
        });
      }

      renderArena(effectiveT, nowMs);
      raf = requestAnimationFrame(frame);
    };

    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [level.duration]);

  const renderArena = (nowT: number, nowMs: number) => {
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
    const cx = w / 2;
    const cy = h / 2 + 6;
    const compassR = Math.min(w * 0.34, h * 0.28, 170);
    arenaGeometryRef.current = { cx, cy, compassR };

    const st = gameStateRef.current;
    const assistsOn = modifiersRef.current.assistsEnabled;
    const isAuto = modifiersRef.current.autoPlay;

    // Paper canvas (or translucent veil over background video)
    if (hasVideoRef.current) {
      ctx.clearRect(0, 0, w, h);
      const vis = Math.max(15, Math.min(85, level.videoOpacity ?? 42));
      const veilAlpha = Math.max(0.15, Math.min(0.88, 1 - vis / 100));
      ctx.fillStyle = `rgba(255, 255, 255, ${veilAlpha.toFixed(2)})`;
      ctx.fillRect(0, 0, w, h);
    } else {
      ctx.fillStyle = '#F9F9F9';
      ctx.fillRect(0, 0, w, h);
    }

    // Subtle concentric backdrop calibration ring that breathes on hit
    const pulseAge = nowMs - st.lastBeatPulseMs;
    const pulseBoost = pulseAge < 220 ? (1 - pulseAge / 220) * 6 : 0;

    ctx.save();
    const framePad = Math.min(28, Math.min(w, h) * 0.05);
    const bracketLen = 14;
    ctx.strokeStyle = '#D4D4D4';
    ctx.lineWidth = 1.5;
    // 4 subtle ink registration corners
    ctx.beginPath();
    ctx.moveTo(framePad, framePad + bracketLen);
    ctx.lineTo(framePad, framePad);
    ctx.lineTo(framePad + bracketLen, framePad);

    ctx.moveTo(w - framePad - bracketLen, framePad);
    ctx.lineTo(w - framePad, framePad);
    ctx.lineTo(w - framePad, framePad + bracketLen);

    ctx.moveTo(framePad, h - framePad - bracketLen);
    ctx.lineTo(framePad, h - framePad);
    ctx.lineTo(framePad + bracketLen, h - framePad);

    ctx.moveTo(w - framePad - bracketLen, h - framePad);
    ctx.lineTo(w - framePad, h - framePad);
    ctx.lineTo(w - framePad, h - framePad - bracketLen);
    ctx.stroke();

    // Outer ambient ring
    ctx.strokeStyle = 'rgba(10, 10, 10, 0.06)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, compassR * 1.24 + pulseBoost, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Draw upcoming & active events (swipe-only)
    const visibleEvents = eventsRef.current.filter((ev) => {
      if (st.resolvedIds.has(ev.id)) return false;
      return ev.time - nowT <= APPROACH_WINDOW && nowT <= ev.time + MISS_AFTER;
    });

    const primaryEv = visibleEvents[0];
    const nextEv = visibleEvents[1];

    // Assist: Highlight primary target sector wedge on the compass for instant visual lock
    if (assistsOn && primaryEv) {
      const targetMeta = DIRECTIONS[primaryEv.direction];
      const dt = primaryEv.time - nowT;
      const urgency = Math.max(0, Math.min(1, 1 - dt / APPROACH_WINDOW));

      ctx.save();
      ctx.fillStyle = `rgba(10, 10, 10, ${(0.05 + urgency * 0.11).toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(
        cx,
        cy,
        compassR,
        targetMeta.angleRad - Math.PI / 8,
        targetMeta.angleRad + Math.PI / 8
      );
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Assist: Highlight player's live swipe direction sector so reaction feels immediate
    if (assistsOn && !isAuto && st.isPointerDown && st.liveSwipeDir !== null) {
      const liveMeta = DIRECTIONS[st.liveSwipeDir];
      ctx.save();
      ctx.strokeStyle = '#0A0A0A';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.arc(
        cx,
        cy,
        compassR + 7,
        liveMeta.angleRad - Math.PI / 8,
        liveMeta.angleRad + Math.PI / 8
      );
      ctx.stroke();
      ctx.restore();
    }

    // Base 8-direction compass geometry with crisp perimeter calibration ticks
    ctx.save();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(cx, cy, compassR, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#D4D4D4';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, compassR, 0, Math.PI * 2);
    ctx.stroke();

    // Inner hub ring
    ctx.strokeStyle = '#E0E0E0';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.arc(cx, cy, compassR * 0.22, 0, Math.PI * 2);
    ctx.stroke();

    // Fine intermediate calibration ticks (every 22.5 degrees)
    for (let i = 0; i < 16; i++) {
      const ang = (Math.PI * 2 * i) / 16;
      const innerR = i % 2 === 0 ? compassR * 0.94 : compassR * 0.97;
      ctx.strokeStyle = i % 2 === 0 ? '#A3A3A3' : '#DCDCDC';
      ctx.lineWidth = i % 2 === 0 ? 1.5 : 1;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * innerR, cy + Math.sin(ang) * innerR);
      ctx.lineTo(cx + Math.cos(ang) * compassR, cy + Math.sin(ang) * compassR);
      ctx.stroke();
    }

    for (const d of DIRECTIONS) {
      const inner = compassR * 0.24;
      const outer = compassR * 1.02;
      ctx.strokeStyle = '#EBEBEB';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx + d.dx * inner, cy + d.dy * inner);
      ctx.lineTo(cx + d.dx * outer, cy + d.dy * outer);
      ctx.stroke();

      const lx = cx + d.dx * (compassR + 22);
      const ly = cy + d.dy * (compassR + 22);
      const isPlayerDir = assistsOn && !isAuto && st.isPointerDown && st.liveSwipeDir === d.index;
      ctx.fillStyle = isPlayerDir ? '#0A0A0A' : '#8C8C8C';
      ctx.font = `${isPlayerDir ? '700' : '600'} 11px "JetBrains Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(d.short, lx, ly);
    }
    ctx.restore();

    // Assist: Top lookahead strip for next note so fast patterns are easy to read
    if (assistsOn && nextEv) {
      const nextDir = DIRECTIONS[nextEv.direction];
      ctx.save();
      ctx.fillStyle = '#525252';
      ctx.font = '600 12px "DM Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(
        `Después: Desliza ${nextDir.symbol} ${nextDir.short}`,
        cx,
        Math.max(20, cy - compassR - 44)
      );
      ctx.restore();
    }

    // Group visible events by spoke direction so stacked arrows ("flechas en flechas")
    // are separated laterally, outlined, and badged instead of hiding behind each other.
    const dirQueues = new Map<DirectionIndex, string[]>();
    for (const ev of visibleEvents) {
      const list = dirQueues.get(ev.direction) ?? [];
      list.push(ev.id);
      dirQueues.set(ev.direction, list);
    }

    // Sort furthest first so nearest note draws crispest on top
    for (let i = visibleEvents.length - 1; i >= 0; i--) {
      const ev = visibleEvents[i];
      const isPrimary = i === 0;
      const dt = ev.time - nowT;
      const progress = Math.max(0, Math.min(1.2, 1 - dt / APPROACH_WINDOW));
      const dir = DIRECTIONS[ev.direction];
      const queue = dirQueues.get(ev.direction) ?? [ev.id];
      const stackIndex = Math.max(0, queue.indexOf(ev.id));
      const stackTotal = queue.length;

      const alpha = isPrimary
        ? Math.min(1, 0.45 + progress * 0.65)
        : Math.max(0.54, 0.86 - stackIndex * 0.12 - i * 0.06);

      // Approach ring shrinking from 1.65*R down to 1.0*R
      const ringR = compassR * (1 + Math.max(-0.12, dt / APPROACH_WINDOW) * 0.65);

      ctx.save();
      ctx.strokeStyle = `rgba(10, 10, 10, ${alpha.toFixed(2)})`;
      ctx.lineWidth = isPrimary ? (dt <= 0.22 ? 4 : 2.5) : 2;
      if (stackIndex > 0) {
        ctx.setLineDash([7, 5]);
      }
      ctx.beginPath();
      ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Assist: Target rim node that locks in at beat moment
      if (assistsOn && isPrimary) {
        const rimX = cx + dir.dx * compassR;
        const rimY = cy + dir.dy * compassR;
        ctx.fillStyle = dt <= 0.18 ? '#0A0A0A' : '#FFFFFF';
        ctx.strokeStyle = '#0A0A0A';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(rimX, rimY, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = dt <= 0.18 ? '#FFFFFF' : '#0A0A0A';
        ctx.font = '700 13px "DM Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(dir.symbol, rimX, rimY + 0.5);
      }

      // Lateral offset when multiple arrows share the exact same direction
      const perpX = -dir.dy;
      const perpY = dir.dx;
      const lateralMag = stackIndex === 0 ? 0 : Math.ceil(stackIndex / 2) * 16;
      const lateralSign = stackIndex % 2 === 1 ? 1 : -1;
      const offX = perpX * lateralMag * lateralSign;
      const offY = perpY * lateralMag * lateralSign;

      const baseDist = compassR * (stackIndex === 0 ? 0.24 : 0.28);
      const tipDist = compassR * (0.36 + Math.min(1, progress) * 0.54);
      const sx = cx + dir.dx * baseDist + offX;
      const sy = cy + dir.dy * baseDist + offY;
      const tx = cx + dir.dx * tipDist + offX;
      const ty = cy + dir.dy * tipDist + offY;
      const shaftW = isPrimary ? 7 : 5;
      const headSize = isPrimary ? 15 : 12;

      // Crisp white ink halo so overlapping/stacked arrows never merge visually
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = shaftW + 4.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      drawArrowHead(ctx, tx, ty, dir.angleRad, headSize + 3, '#FFFFFF');

      // Bold directional ink arrow
      const arrowColor = `rgba(10, 10, 10, ${alpha.toFixed(2)})`;
      ctx.strokeStyle = arrowColor;
      ctx.lineWidth = shaftW;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      drawArrowHead(ctx, tx, ty, dir.angleRad, headSize, arrowColor);

      // Unmistakable stack counter stamp when there are arrows on top of arrows
      if (stackTotal > 1) {
        if (stackIndex === 0) {
          const badgeX = cx + dir.dx * (compassR * 0.94) + perpX * 22;
          const badgeY = cy + dir.dy * (compassR * 0.94) + perpY * 22;
          ctx.fillStyle = '#0A0A0A';
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 2;
          ctx.fillRect(badgeX - 11, badgeY - 9, 22, 18);
          ctx.strokeRect(badgeX - 11, badgeY - 9, 22, 18);
          ctx.fillStyle = '#FFFFFF';
          ctx.font = '700 10px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(`×${stackTotal}`, badgeX, badgeY + 0.5);
        } else {
          const numX = sx - dir.dx * 4;
          const numY = sy - dir.dy * 4;
          ctx.fillStyle = '#FFFFFF';
          ctx.strokeStyle = '#0A0A0A';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(numX, numY, 8, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#0A0A0A';
          ctx.font = '700 9px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(stackIndex + 1), numX, numY + 0.5);
        }
      }

      if (assistsOn && isPrimary) {
        ctx.fillStyle = '#0A0A0A';
        ctx.font = '700 14px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(
          `Desliza · ${dir.symbol} ${dir.name}${stackTotal > 1 ? ` (×${stackTotal})` : ''}`,
          cx,
          Math.min(h - 18, cy + compassR + 50)
        );
      }
      ctx.restore();
    }

    // Hit bursts, ink trail & custom pen cursor layers
    fxRef.current.render(ctx, nowMs);
    inkRef.current.render(
      ctx,
      modifiersRef.current.inkTrailMode,
      nowMs,
      modifiersRef.current.penConfig,
      st.combo
    );
    if (pointerPosRef.current.visible && !isAuto) {
      renderPenCursor(
        ctx,
        pointerPosRef.current.x,
        pointerPosRef.current.y,
        modifiersRef.current.penConfig,
        st.isPointerDown
      );
    }

    // Floating hit judgment feedback with subtle spring pop
    if (st.feedback) {
      const age = nowMs - st.feedback.createdAtMs;
      if (age < 480) {
        const t = age / 480;
        const alpha = Math.max(0, 1 - t * t);
        const popScale = age < 90 ? 0.88 + (age / 90) * 0.18 : Math.max(1, 1.06 - ((age - 90) / 140) * 0.06);
        const lift = t * 14;
        ctx.save();
        ctx.translate(cx, cy - 8 - lift);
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

  // Pointer input handlers for stylus / touch / mouse (disabled while autoPlay is active)
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (modifiersRef.current.autoPlay) return;
    const canvas = canvasRef.current;
    if (!canvas || !audioRef.current?.isPlaying()) return;
    canvas.setPointerCapture(e.pointerId);

    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    pointerPosRef.current = { x, y, visible: true };
    inkRef.current.startStroke(x, y, e.pressure || 0.5);

    const st = gameStateRef.current;
    st.isPointerDown = true;
    st.downX = x;
    st.downY = y;
    st.downTime = audioRef.current.getCurrentTime();
    st.liveSwipeDir = null;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (modifiersRef.current.autoPlay) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    pointerPosRef.current = { x, y, visible: true };

    const st = gameStateRef.current;
    if (!st.isPointerDown) return;

    inkRef.current.addPoint(
      x,
      y,
      e.pressure || 0.5,
      performance.now(),
      modifiersRef.current.penConfig
    );

    const dx0 = x - st.downX;
    const dy0 = y - st.downY;
    if (Math.hypot(dx0, dy0) >= 12) {
      st.liveSwipeDir = vectorToDirection(dx0, dy0);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (canvas && canvas.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }
    inkRef.current.endStroke();

    const st = gameStateRef.current;
    if (!st.isPointerDown) return;
    st.isPointerDown = false;
    st.liveSwipeDir = null;

    if (modifiersRef.current.autoPlay || !audioRef.current?.isPlaying()) return;
    const rawNowT = audioRef.current.getCurrentTime();
    const effectiveT = rawNowT - (modifiersRef.current.audioOffsetMs || 0) / 1000;
    const rect = canvas?.getBoundingClientRect();
    const x = rect ? e.clientX - rect.left : st.downX;
    const y = rect ? e.clientY - rect.top : st.downY;

    const dx = x - st.downX;
    const dy = y - st.downY;
    if (Math.hypot(dx, dy) < 16) return;

    const swipeAngle = Math.atan2(dy, dx);
    const swipeDir = vectorToDirection(dx, dy);

    const candidate = eventsRef.current.find(
      (ev) => !st.resolvedIds.has(ev.id) && Math.abs(ev.time - effectiveT) <= HIT_GOOD + 0.04
    );

    if (!candidate) return;

    const targetDir = DIRECTIONS[candidate.direction];
    const angleErr = angularDiffRad(swipeAngle, targetDir.angleRad);
    const signedDelta = effectiveT - candidate.time;
    const timeErr = Math.abs(signedDelta);

    if (angleErr <= 0.58 || swipeDir === candidate.direction) {
      const timingBias =
        signedDelta < -0.032 ? 'Temprano' : signedDelta > 0.032 ? 'Tardío' : undefined;
      if (timingBias === 'Temprano') st.earlyCount += 1;
      else if (timingBias === 'Tardío') st.lateCount += 1;

      if (timeErr <= HIT_PERFECT) {
        registerOutcome(candidate.id, 'perfect', 'Perfecto', undefined, { x, y });
      } else {
        registerOutcome(candidate.id, 'good', 'Bien', timingBias, { x, y });
      }
    } else {
      registerOutcome(candidate.id, 'miss', 'Fallo', `Dirección ${targetDir.symbol}`, { x, y });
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
              <span className="hidden sm:inline mr-1.5 text-xs font-sans text-[#525252]">Puntos</span>
              <strong className="text-[#0A0A0A]">{hud.score}</strong>
            </div>
            <div>
              <span className="hidden sm:inline mr-1.5 text-xs font-sans text-[#525252]">Combo</span>
              <strong className="text-[#0A0A0A]">{hud.combo}x</strong>
            </div>
            <div>
              <span className="hidden sm:inline mr-1.5 text-xs font-sans text-[#525252]">Precisión</span>
              <strong className="text-[#0A0A0A]">{hud.accuracy}%</strong>
            </div>
          </div>
        </div>

        {/* Thin monochrome progress bar & optional survival indicator */}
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
            <div
              className="h-full bg-[#0A0A0A] transition-none"
              style={{ width: `${progressPct}%` }}
            />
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
              Muerte súbita
            </span>
          )}
          <span className="font-mono text-[11px] tabular-nums text-[#525252]">
            {modifiers.autoPlay ? 'AUTO · ' : ''}
            {modifiers.playbackRate !== 1 ? `${modifiers.playbackRate}x · ` : ''}
            {formatTime(hud.time, false)} / {formatTime(hud.duration, false)}
          </span>
        </div>
      </header>

      {/* Interactive Ink Arena */}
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
                Reanudando
              </div>
              <div className="mt-2 font-mono text-6xl font-bold tabular-nums text-[#0A0A0A]">
                {resumeCountdown}
              </div>
              <button
                type="button"
                onClick={finishResumeCountdown}
                className="mt-5 rounded-md border border-[#D4D4D4] bg-[#FFFFFF] px-3.5 py-1.5 text-xs font-medium text-[#525252] cursor-pointer hover:text-[#0A0A0A]"
              >
                Saltar
              </button>
            </div>
          </div>
        )}

        {/* Pre-start or Pause overlay */}
        {(!isPlaying || isPaused) && resumeCountdown === null && (
          <div className="absolute inset-0 z-20 flex items-center justify-center overflow-y-auto bg-[#F7F7F7]/92 p-4 sm:p-6">
            <div className="sumi-sheet w-full max-w-md border border-[#E5E5E5] bg-[#FFFFFF] p-5 sm:p-8 text-center">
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
                {isPaused ? 'Pausa' : level.title}
              </h2>
              {!isPaused && (
                <p className="mt-1 text-xs font-medium text-[#525252]">
                  {getDifficultyLabel(level.difficulty)}
                  {level.author ? ` · por ${level.author}` : ''}
                  {videoUrl ? ' · Con video de fondo' : ''}
                </p>
              )}
              <p className="mt-2 text-xs sm:text-sm text-[#525252]">
                {isPaused
                  ? 'Ajusta velocidad, offset, ayudas o rastro antes de continuar.'
                  : 'Modo 8 Direcciones. Desliza hacia cada dirección indicada al ritmo de la música.'}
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
                  <span>{modifiers.assistsEnabled ? 'Ayudas: Sí' : 'Ayudas: No'}</span>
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
                  <span>{modifiers.autoPlay ? 'Modo Auto: Sí' : 'Modo Auto: No'}</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    onChangeModifiers({ ...modifiers, hapticsEnabled: !modifiers.hapticsEnabled })
                  }
                  className="col-span-2 inline-flex items-center justify-center gap-1.5 rounded-md border border-[#D4D4D4] bg-[#FFFFFF] px-3 py-2 text-xs font-medium text-[#0A0A0A] whitespace-nowrap cursor-pointer hover:bg-[#F5F5F5]"
                >
                  <Smartphone className="h-3.5 w-3.5" />
                  <span>{modifiers.hapticsEnabled ? 'Vibración móvil: Sí' : 'Vibración móvil: No'}</span>
                </button>
              </div>

              {/* Speed & Offset Controls */}
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div>
                  <span className="block text-xs font-semibold text-[#0A0A0A]">Velocidad</span>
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
                  <span className="block text-xs font-semibold text-[#0A0A0A]">Offset audio</span>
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

              {/* Optional Survival Mode & Quick Pen Customization */}
              <div className="mt-4 space-y-3 border-t border-[#F0F0F0] pt-4">
                <div>
                  <span className="block text-xs font-semibold text-[#0A0A0A]">
                    Desafío (opcional)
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
                    <span className="text-xs font-semibold text-[#0A0A0A]">Lápiz</span>
                    <button
                      type="button"
                      onClick={() => setShowPenModal(true)}
                      className="inline-flex items-center gap-1 rounded border border-[#0A0A0A] bg-[#FFFFFF] px-2 py-0.5 text-[11px] font-medium text-[#0A0A0A] whitespace-nowrap cursor-pointer hover:bg-[#0A0A0A] hover:text-[#FFFFFF]"
                    >
                      <PenTool className="h-3 w-3" />
                      <span>Estudio avanzado</span>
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
                      title="Color personalizado"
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
                      <span>Otro</span>
                    </label>
                  </div>
                  <div className="mt-3 border-t border-[#F0F0F0] pt-3">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-[11px] font-medium text-[#0A0A0A]">Estabilizador de trazo</span>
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
                  Rastro de tinta
                </span>
                <div className="mt-2 inline-flex flex-wrap justify-center border border-[#D4D4D4] bg-[#FAFAFA] p-0.5">
                  {(
                    [
                      { id: 'fast-fade', label: 'Tinta rápida' },
                      { id: 'persistent', label: 'Tinta fija' },
                      { id: 'off', label: 'Sin tinta' },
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
                  <span>{!isReady ? 'Cargando audio...' : isPaused ? 'Continuar' : 'Comenzar'}</span>
                </button>
                {isPaused && (
                  <button
                    type="button"
                    onClick={restartPlay}
                    className="inline-flex items-center gap-2 rounded-md border border-[#D4D4D4] bg-[#FFFFFF] px-4 py-2.5 text-sm font-medium text-[#0A0A0A] whitespace-nowrap shrink-0 cursor-pointer hover:bg-[#F5F5F5]"
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>Reiniciar</span>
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

function drawArrowHead(
  ctx: CanvasRenderingContext2D,
  tipX: number,
  tipY: number,
  angleRad: number,
  size: number,
  color: string
) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.translate(tipX, tipY);
  ctx.rotate(angleRad);
  ctx.beginPath();
  ctx.moveTo(6, 0);
  ctx.lineTo(-size, -size * 0.58);
  ctx.lineTo(-size * 0.65, 0);
  ctx.lineTo(-size, size * 0.58);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}
