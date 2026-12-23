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
  Sparkles,
} from 'lucide-react';
import { AudioEngine } from '../lib/audioEngine';
import { formatTime } from '../lib/format';
import { triggerHaptic } from '../lib/haptics';
import {
  localizeDifficulty,
  localizeDirectionName,
  useLanguage,
} from '../lib/i18n';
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
  normalizeStretchDuration,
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
import {
  LevelAmbientOverlay,
  resolveActiveLevelPen,
  resolveBgDimOverlay,
  resolveLevelPaperHex,
  resolveVideoOnlyFade,
} from './LevelAmbientOverlay';
import { PenStudio } from './PenStudio';
import {
  InkBrushUnderline,
  InkCheckbox,
  InkChoiceButton,
  InkStrokeRule,
} from './InkSketchPrimitives';

interface DirectionsPlayerProps {
  level: LevelRecord;
  audioData: ArrayBuffer;
  videoData?: VideoFileRecord | null;
  modifiers: PlayModifiers;
  theme?: 'desk' | 'classic';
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
  startNorm?: number;
  endNorm?: number;
}

const APPROACH_WINDOW = 1.35;
const HIT_PERFECT = 0.095;
const HIT_GOOD = 0.22;
const MISS_AFTER = 0.25;

const SPEED_MODS: PlaybackRateOption[] = [0.75, 1, 1.25];

const SURVIVAL_OPTS: Array<{ id: SurvivalMode; en: string; es: string }> = [
  { id: 'off', en: 'Unlimited', es: 'Sin límite' },
  { id: 'life', en: 'Life', es: 'Vida' },
  { id: 'sudden-death', en: 'Sudden Death', es: 'Muerte súbita' },
];

const PEN_STYLE_OPTS: Array<{ id: PenStyle; en: string; es: string }> = [
  { id: 'sumi', en: 'Brush', es: 'Pincel' },
  { id: 'caligrafia', en: 'Quill', es: 'Pluma' },
  { id: 'fineliner', en: 'Fineliner', es: 'Estilógrafo' },
  { id: 'carboncillo', en: 'Charcoal', es: 'Carboncillo' },
];

const PEN_SIZE_OPTS: Array<{ id: PenSize; en: string; es: string }> = [
  { id: 'fino', en: 'Fine', es: 'Fino' },
  { id: 'medio', en: 'Medium', es: 'Medio' },
  { id: 'grueso', en: 'Thick', es: 'Grueso' },
];

export function DirectionsPlayer({
  level,
  audioData,
  videoData,
  modifiers,
  theme = 'classic',
  onChangeModifiers,
  onComplete,
  onExit,
}: DirectionsPlayerProps) {
  const isDesk = theme === 'desk';
  const isDeskRef = useRef(isDesk);
  isDeskRef.current = isDesk;
  const { lang, tr } = useLanguage();
  const langRef = useRef(lang);
  langRef.current = lang;
  const [isReady, setIsReady] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [showPenModal, setShowPenModal] = useState(false);
  const [resumeCountdown, setResumeCountdown] = useState<number | null>(null);
  const [countdownReason, setCountdownReason] = useState<'resume' | 'lead-in'>('resume');
  const countdownReasonRef = useRef<'resume' | 'lead-in'>('resume');
  const [useSuggestedPen, setUseSuggestedPen] = useState(false);
  const [levelFxEnabled, setLevelFxEnabled] = useState(true);
  const [botLocked, setBotLocked] = useState<boolean>(Boolean(modifiers.autoPlay));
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
  const leadInStateRef = useRef<{ active: boolean; startMs: number; durationSec: number } | null>(null);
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

  const hasLevelFx =
    (level.ambientEffect && level.ambientEffect !== 'none') ||
    Boolean(level.subtleVignette) ||
    Boolean(level.subtleBeatPulse) ||
    Boolean(level.paperTint && level.paperTint !== 'default') ||
    Boolean(level.bgDimZones && level.bgDimZones.length > 0);

  const hasLevelBrushExperience =
    Boolean(level.suggestedPen) ||
    Boolean(level.penChangeZones && level.penChangeZones.length > 0) ||
    Boolean(level.videoOnlyZones && level.videoOnlyZones.length > 0);

  const levelFxEnabledRef = useRef(levelFxEnabled);
  levelFxEnabledRef.current = levelFxEnabled;
  const useSuggestedPenRef = useRef(useSuggestedPen);
  useSuggestedPenRef.current = useSuggestedPen;
  const botLockedRef = useRef(botLocked);
  botLockedRef.current = botLocked;

  const effectiveModifiers = useMemo<PlayModifiers>(() => {
    if (useSuggestedPen && level.suggestedPen) {
      return { ...modifiers, penConfig: level.suggestedPen };
    }
    return modifiers;
  }, [modifiers, useSuggestedPen, level.suggestedPen]);

  const modifiersRef = useRef(effectiveModifiers);
  modifiersRef.current = effectiveModifiers;
  const activePenRef = useRef(effectiveModifiers.penConfig);
  activePenRef.current = effectiveModifiers.penConfig;

  const eventsRef = useRef<FlickNote[]>(normalizeFlickEvents(level.directionEvents));

  const arenaGeometryRef = useRef({ cx: 200, cy: 200, compassR: 130 });

  const gameStateRef = useRef({
    resolvedIds: new Set<string>(),
    autoSwipes: [] as AutoSwipeAnim[],
    isPointerDown: false,
    downX: 0,
    downY: 0,
    curX: 0,
    curY: 0,
    downTime: 0,
    liveSwipeDir: null as DirectionIndex | null,
    stretchActive: new Map<
      string,
      {
        trackedMs: number;
        minProj: number;
        maxProj: number;
        lastMs: number;
        trackingNow: boolean;
      }
    >(),
    autoStartedStretchIds: new Set<string>(),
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
    lastHitFlash: null as { dir: DirectionIndex; grade: 'perfect' | 'good' | 'miss'; atMs: number } | null,
    finished: false,
  });

  const clearCountdown = () => {
    if (countdownTimerRef.current !== null) {
      window.clearTimeout(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    leadInStateRef.current = null;
    setResumeCountdown(null);
  };

  const getMandatoryLeadInSec = () =>
    typeof level.leadInSec === 'number' && level.leadInSec >= 1
      ? Math.min(5, Math.round(level.leadInSec))
      : 2;

  const beginSilentLeadIn = (engine: AudioEngine) => {
    clearCountdown();
    const leadSec = getMandatoryLeadInSec();
    engine.stop();
    const vid = videoRef.current;
    if (vid) {
      vid.pause();
      vid.currentTime = 0;
    }
    leadInStateRef.current = {
      active: true,
      startMs: performance.now(),
      durationSec: leadSec,
    };
    setIsPaused(false);
    setIsPlaying(true);
  };

  const getGameplayNowT = (): number | null => {
    const lead = leadInStateRef.current;
    if (lead && lead.active) {
      return (performance.now() - lead.startMs) / 1000 - lead.durationSec;
    }
    const engine = audioRef.current;
    if (engine && engine.isPlaying()) {
      return engine.getCurrentTime();
    }
    return null;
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
      songArtist: level.songArtist,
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
    fxPos?: { x: number; y: number },
    dirIndex?: DirectionIndex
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

    if (dirIndex !== undefined) {
      st.lastHitFlash = { dir: dirIndex, grade, atMs: nowMs };
    }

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
    const wasLeadIn = countdownReasonRef.current === 'lead-in';
    clearCountdown();
    const engine = audioRef.current;
    if (!engine) return;
    if (modifiersRef.current.autoPlay) {
      gameStateRef.current.usedAuto = true;
    }
    engine.play(wasLeadIn ? 0 : undefined, modifiersRef.current.playbackRate);
    const vid = videoRef.current;
    if (vid) {
      if (wasLeadIn) vid.currentTime = 0;
      vid.playbackRate = modifiersRef.current.playbackRate;
      void vid.play().catch(() => {});
    }
    setIsPaused(false);
    setIsPlaying(true);
  };

  const beginCountdown = (seconds: number, reason: 'resume' | 'lead-in', stepMs: number) => {
    clearCountdown();
    countdownReasonRef.current = reason;
    setCountdownReason(reason);
    setIsPaused(false);
    setIsPlaying(false);
    setResumeCountdown(seconds);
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
      }, stepMs);
    };
    step(seconds);
  };

  const beginResumeCountdown = () => {
    beginCountdown(3, 'resume', 520);
  };

  const startPlayback = () => {
    const engine = audioRef.current;
    if (!engine || !isReady) return;
    setBotLocked(Boolean(modifiersRef.current.autoPlay));
    if (modifiersRef.current.autoPlay) {
      gameStateRef.current.usedAuto = true;
    }
    beginSilentLeadIn(engine);
  };

  const togglePause = () => {
    const engine = audioRef.current;
    if (!engine || !isReady) return;
    if (leadInStateRef.current?.active) {
      clearCountdown();
      videoRef.current?.pause();
      setIsPaused(true);
      setIsPlaying(false);
      return;
    }
    if (resumeCountdown !== null) {
      clearCountdown();
      videoRef.current?.pause();
      setIsPaused(true);
      setIsPlaying(false);
      return;
    }
    if (isPaused) {
      if (engine.getCurrentTime() <= 0.01) {
        beginSilentLeadIn(engine);
      } else {
        beginResumeCountdown();
      }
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
      curX: 0,
      curY: 0,
      downTime: 0,
      liveSwipeDir: null,
      stretchActive: new Map(),
      autoStartedStretchIds: new Set(),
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
      lastHitFlash: null,
      finished: false,
    };
    setHud((h) => ({ ...h, time: 0, score: 0, combo: 0, accuracy: 100, health: 100 }));
    beginSilentLeadIn(engine);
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
    st.stretchActive.clear();
    st.autoStartedStretchIds.clear();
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
      const nowMs = performance.now();
      let nowT = engine ? engine.getCurrentTime() : 0;
      const lead = leadInStateRef.current;
      if (lead && lead.active) {
        const elapsedSec = (nowMs - lead.startMs) / 1000;
        if (elapsedSec < lead.durationSec) {
          nowT = elapsedSec - lead.durationSec;
        } else {
          leadInStateRef.current = null;
          if (modifiersRef.current.autoPlay) {
            gameStateRef.current.usedAuto = true;
          }
          engine?.play(0, modifiersRef.current.playbackRate);
          const vid = videoRef.current;
          if (vid) {
            vid.currentTime = 0;
            vid.playbackRate = modifiersRef.current.playbackRate;
            void vid.play().catch(() => {});
          }
          nowT = engine ? engine.getCurrentTime() : 0;
        }
      }
      const effectiveT = nowT - (modifiersRef.current.audioOffsetMs || 0) / 1000;
      const st = gameStateRef.current;
      const isAuto = modifiersRef.current.autoPlay;

      const inEarlyInputWindow = Boolean(
        leadInStateRef.current?.active && effectiveT >= -0.35
      );
      if ((engine && engine.isPlaying() && !leadInStateRef.current?.active) || inEarlyInputWindow) {
        const vid = videoRef.current;
        if (engine && engine.isPlaying() && !leadInStateRef.current?.active && vid && vid.readyState >= 1) {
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
        if (isAuto && engine && engine.isPlaying() && !leadInStateRef.current?.active) {
          st.usedAuto = true;
          const { cx, cy, compassR } = arenaGeometryRef.current;

          // Auto-perform gestures on exact beat
          for (const ev of eventsRef.current) {
            if (st.resolvedIds.has(ev.id)) continue;
            const evKind = ev.kind ?? 'flick';
            const dir = DIRECTIONS[ev.direction];
            const rimX = cx + dir.dx * compassR * 0.9;
            const rimY = cy + dir.dy * compassR * 0.9;

            if (evKind === 'stretch') {
              const stretchDur = normalizeStretchDuration(ev.durationSec);
              const endTime = ev.time + stretchDur;
              if (effectiveT >= ev.time && !st.autoStartedStretchIds.has(ev.id)) {
                st.autoStartedStretchIds.add(ev.id);
                st.autoSwipes.push({
                  angleRad: dir.angleRad,
                  startedAtMs: nowMs,
                  durationMs: stretchDur * 1000,
                  lastStep: -1,
                  startNorm: 0.348,
                  endNorm: 0.94,
                });
                inkRef.current.startStroke(
                  cx + dir.dx * compassR * 0.348,
                  cy + dir.dy * compassR * 0.348,
                  0.72,
                  nowMs
                );
              }
              if (effectiveT >= ev.time && effectiveT < endTime) {
                const p = Math.max(0, Math.min(1, (effectiveT - ev.time) / stretchDur));
                const tipNorm = 0.348 + 0.592 * p;
                st.stretchActive.set(ev.id, {
                  trackedMs: p * stretchDur * 1000,
                  minProj: 0.348,
                  maxProj: tipNorm,
                  lastMs: nowMs,
                  trackingNow: true,
                });
              } else if (effectiveT >= endTime) {
                st.stretchActive.delete(ev.id);
                registerOutcome(
                  ev.id,
                  'perfect',
                  langRef.current === 'es' ? 'Perfecto' : 'Perfect',
                  'Auto',
                  { x: cx + dir.dx * compassR * 0.94, y: cy + dir.dy * compassR * 0.94 },
                  ev.direction
                );
              }
              continue;
            }

            if (effectiveT >= ev.time) {
              if (evKind === 'catch') {
                inkRef.current.startStroke(rimX, rimY, 0.85, nowMs);
                inkRef.current.addPoint(rimX + 1, rimY + 1, 0.75, nowMs, activePenRef.current);
                inkRef.current.endStroke();
              } else {
                st.autoSwipes.push({
                  angleRad: dir.angleRad,
                  startedAtMs: nowMs,
                  durationMs: 130,
                  lastStep: -1,
                });
                inkRef.current.startStroke(cx, cy, 0.72, nowMs);
              }
              registerOutcome(
                ev.id,
                'perfect',
                langRef.current === 'es' ? 'Perfecto' : 'Perfect',
                'Auto',
                { x: rimX, y: rimY },
                ev.direction
              );
            }
          }

          // Advance synthetic auto-flick / auto-stretch ink trails
          const remainingSwipes: AutoSwipeAnim[] = [];
          for (const anim of st.autoSwipes) {
            const p = Math.min(1, (nowMs - anim.startedAtMs) / anim.durationMs);
            const startN = anim.startNorm ?? 0;
            const endN = anim.endNorm ?? 0.96;
            const dist = compassR * (startN + (endN - startN) * p);
            const px = cx + Math.cos(anim.angleRad) * dist;
            const py = cy + Math.sin(anim.angleRad) * dist;
            inkRef.current.addPoint(
              px,
              py,
              0.78 - p * 0.3,
              nowMs,
              activePenRef.current
            );
            if (p >= 1) {
              inkRef.current.endStroke();
            } else {
              remainingSwipes.push(anim);
            }
          }
          st.autoSwipes = remainingSwipes;
        } else if (!isAuto) {
          // Manual Mode: evaluate active 'catch' and 'stretch' notes, and check misses
          const { cx, cy, compassR } = arenaGeometryRef.current;
          const distFromCenter = Math.hypot(st.curX - cx, st.curY - cy);
          const pointerAngle = Math.atan2(st.curY - cy, st.curX - cx);
          const pointerSector =
            distFromCenter >= compassR * 0.2 ? vectorToDirection(st.curX - cx, st.curY - cy) : null;

          for (const ev of eventsRef.current) {
            if (st.resolvedIds.has(ev.id)) continue;
            const dir = DIRECTIONS[ev.direction];
            const evKind = ev.kind ?? 'flick';

            if (evKind === 'catch') {
              // Player just keeps finger/stylus resting in that sector as it arrives
              const inSector =
                st.isPointerDown &&
                distFromCenter >= compassR * 0.2 &&
                (pointerSector === ev.direction || angularDiffRad(pointerAngle, dir.angleRad) <= 0.62);
              if (inSector && effectiveT >= ev.time - 0.05 && effectiveT <= ev.time + HIT_GOOD) {
                const isPerfect = Math.abs(effectiveT - ev.time) <= HIT_PERFECT + 0.03;
                registerOutcome(
                  ev.id,
                  isPerfect ? 'perfect' : 'good',
                  isPerfect
                    ? langRef.current === 'es'
                      ? 'Perfecto'
                      : 'Perfect'
                    : langRef.current === 'es'
                      ? 'Bien'
                      : 'Good',
                  undefined,
                  { x: cx + dir.dx * compassR * 0.85, y: cy + dir.dy * compassR * 0.85 },
                  ev.direction
                );
                continue;
              }
              if (effectiveT > ev.time + MISS_AFTER) {
                registerOutcome(
                  ev.id,
                  'miss',
                  langRef.current === 'es' ? 'Fallo' : 'Miss',
                  langRef.current === 'es' ? 'Sin mantener' : 'Not held',
                  { x: cx + dir.dx * compassR * 0.78, y: cy + dir.dy * compassR * 0.78 },
                  ev.direction
                );
              }
            } else if (evKind === 'stretch') {
              const stretchDur = normalizeStretchDuration(ev.durationSec);
              const endTime = ev.time + stretchDur;
              if (effectiveT >= ev.time - HIT_GOOD && effectiveT <= endTime + MISS_AFTER) {
                const rec = st.stretchActive.get(ev.id) ?? {
                  trackedMs: 0,
                  minProj: Infinity,
                  maxProj: -Infinity,
                  lastMs: nowMs,
                  trackingNow: false,
                };
                const dtMs = Math.min(50, Math.max(0, nowMs - rec.lastMs));
                rec.lastMs = nowMs;

                const stretchP =
                  effectiveT <= ev.time
                    ? 0
                    : Math.max(0, Math.min(1, (effectiveT - ev.time) / stretchDur));
                const expectedTipNorm = 0.348 + 0.592 * stretchP;
                let isTrackingTip = false;

                if (st.isPointerDown) {
                  const radius = Math.max(40, compassR);
                  const relX = st.curX - cx;
                  const relY = st.curY - cy;
                  const alongNorm = (relX * dir.dx + relY * dir.dy) / radius;
                  const perpNorm = Math.abs(-relX * dir.dy + relY * dir.dx) / radius;

                  if (perpNorm <= 0.34 && Math.abs(alongNorm - expectedTipNorm) <= 0.22) {
                    isTrackingTip = true;
                    if (effectiveT >= ev.time) {
                      rec.trackedMs += dtMs;
                      rec.minProj = Math.min(rec.minProj, alongNorm);
                      rec.maxProj = Math.max(rec.maxProj, alongNorm);
                    }
                  }
                }
                rec.trackingNow = isTrackingTip;
                st.stretchActive.set(ev.id, rec);

                if (effectiveT >= endTime) {
                  const ratio = rec.trackedMs / Math.max(200, stretchDur * 1000);
                  const startedAtTip = rec.minProj <= 0.58;
                  const reachedEnd = rec.maxProj >= 0.72;
                  st.stretchActive.delete(ev.id);

                  if (ratio >= 0.50 && startedAtTip && reachedEnd) {
                    const isPerfect =
                      ratio >= 0.76 && rec.minProj <= 0.50 && rec.maxProj >= 0.80;
                    registerOutcome(
                      ev.id,
                      isPerfect ? 'perfect' : 'good',
                      isPerfect
                        ? langRef.current === 'es'
                          ? 'Perfecto'
                          : 'Perfect'
                        : langRef.current === 'es'
                          ? 'Bien'
                          : 'Good',
                      undefined,
                      { x: cx + dir.dx * compassR * 0.94, y: cy + dir.dy * compassR * 0.94 },
                      ev.direction
                    );
                  } else {
                    const failReason = !startedAtTip
                      ? langRef.current === 'es'
                        ? 'Empieza en la punta'
                        : 'Start at tip'
                      : !reachedEnd
                        ? langRef.current === 'es'
                          ? 'Sigue hasta el final'
                          : 'Follow to end'
                        : langRef.current === 'es'
                          ? 'Sigue la punta'
                          : 'Follow the tip';
                    registerOutcome(
                      ev.id,
                      'miss',
                      langRef.current === 'es' ? 'Fallo' : 'Miss',
                      failReason,
                      { x: cx + dir.dx * compassR * expectedTipNorm, y: cy + dir.dy * compassR * expectedTipNorm },
                      ev.direction
                    );
                  }
                }
              } else if (effectiveT > endTime + MISS_AFTER) {
                st.stretchActive.delete(ev.id);
                registerOutcome(
                  ev.id,
                  'miss',
                  langRef.current === 'es' ? 'Fallo' : 'Miss',
                  langRef.current === 'es' ? 'Muy tarde' : 'Too late',
                  { x: cx + dir.dx * compassR * 0.7, y: cy + dir.dy * compassR * 0.7 },
                  ev.direction
                );
              }
            } else if (effectiveT > ev.time + MISS_AFTER) {
              registerOutcome(
                ev.id,
                'miss',
                langRef.current === 'es' ? 'Fallo' : 'Miss',
                langRef.current === 'es' ? 'Muy tarde' : 'Too late',
                {
                  x: cx + dir.dx * compassR * 0.7,
                  y: cy + dir.dy * compassR * 0.7,
                },
                ev.direction
              );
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
          time: Math.max(0, nowT),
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
    const desk = isDeskRef.current;
    const onVideo = hasVideoRef.current;
    const inkColor = onVideo ? '#FAF8F2' : desk ? '#171513' : '#0A0A0A';
    const paperColor = onVideo
      ? '#171513'
      : resolveLevelPaperHex(levelFxEnabledRef.current ? level.paperTint : 'default', desk);
    const inkRgb = onVideo ? '250, 248, 242' : desk ? '23, 21, 19' : '10, 10, 10';
    const stampAccent = onVideo ? '#E05A50' : desk ? '#9E2A2B' : '#0A0A0A';

    // Resolve mid-song level brush changes & video-only fades when "Level brush" is enabled
    const levelBrushActive = useSuggestedPenRef.current;
    activePenRef.current = levelBrushActive
      ? resolveActiveLevelPen(
          level.suggestedPen,
          level.penChangeZones,
          nowT,
          modifiersRef.current.penConfig
        ).pen
      : modifiersRef.current.penConfig;

    const videoOnlyFade =
      onVideo && levelBrushActive
        ? resolveVideoOnlyFade(level.videoOnlyZones, nowT)
        : 0;

    // Paper sheet (or full-bleed softly tinted/darkened video without paper sheet)
    const dimOverlay = resolveBgDimOverlay(
      levelFxEnabledRef.current ? level.bgDimZones : undefined,
      level.videoOpacity ?? 52,
      nowT,
      onVideo
    );
    if (onVideo) {
      ctx.clearRect(0, 0, w, h);
      const effectiveDim = dimOverlay.alpha * (1 - videoOnlyFade);
      if (effectiveDim > 0.005) {
        ctx.fillStyle = `rgba(${dimOverlay.rgb}, ${effectiveDim.toFixed(3)})`;
        ctx.fillRect(0, 0, w, h);
      }
    } else {
      ctx.fillStyle = paperColor;
      ctx.fillRect(0, 0, w, h);

      // Subtle cotton-paper dot texture
      ctx.fillStyle = desk ? 'rgba(23, 21, 19, 0.045)' : 'rgba(10, 10, 10, 0.032)';
      const step = 24;
      for (let gx = step / 2; gx < w; gx += step) {
        for (let gy = step / 2; gy < h; gy += step) {
          ctx.fillRect(gx, gy, 1.25, 1.25);
        }
      }

      if (dimOverlay.alpha > 0.005) {
        ctx.fillStyle = `rgba(${dimOverlay.rgb}, ${dimOverlay.alpha.toFixed(3)})`;
        ctx.fillRect(0, 0, w, h);
      }

      if (desk) {
        ctx.strokeStyle = 'rgba(158, 42, 43, 0.14)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, 26);
        ctx.lineTo(w, 26);
        ctx.stroke();
      }
    }

    // Fade out entire playfield during video-only breaks (when "Level brush" is enabled)
    if (videoOnlyFade >= 0.998) return;
    ctx.save();
    if (videoOnlyFade > 0.001) {
      ctx.globalAlpha = Math.max(0, 1 - videoOnlyFade);
    }

    // Subtle concentric backdrop calibration ring that breathes on hit
    const pulseAge = nowMs - st.lastBeatPulseMs;
    const pulseBoost = pulseAge < 240 ? (1 - pulseAge / 240) * 8 : 0;

    ctx.save();
    const framePad = Math.min(28, Math.min(w, h) * 0.05);
    const bracketLen = 15;
    ctx.strokeStyle = onVideo
      ? 'rgba(250, 248, 242, 0.48)'
      : desk
        ? 'rgba(23, 21, 19, 0.24)'
        : '#D4D4D4';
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
    ctx.strokeStyle = `rgba(${inkRgb}, ${pulseBoost > 0 ? 0.14 : 0.07})`;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(cx, cy, compassR * 1.24 + pulseBoost, 0, Math.PI * 2);
    ctx.stroke();

    // Directional shockwave flash right along struck sector
    if (st.lastHitFlash) {
      const fAge = nowMs - st.lastHitFlash.atMs;
      if (fAge < 280) {
        const ft = fAge / 280;
        const fMeta = DIRECTIONS[st.lastHitFlash.dir];
        const fAlpha = (1 - ft) * (st.lastHitFlash.grade === 'perfect' ? 0.45 : 0.3);
        ctx.strokeStyle =
          st.lastHitFlash.grade === 'miss'
            ? `rgba(158, 42, 43, ${fAlpha.toFixed(2)})`
            : `rgba(${inkRgb}, ${fAlpha.toFixed(2)})`;
        ctx.lineWidth = 5 * (1 - ft * 0.5);
        ctx.beginPath();
        ctx.arc(
          cx,
          cy,
          compassR + 5 + ft * 18,
          fMeta.angleRad - Math.PI / 8,
          fMeta.angleRad + Math.PI / 8
        );
        ctx.stroke();
      } else {
        st.lastHitFlash = null;
      }
    }
    ctx.restore();

    // Draw upcoming & active events (flick, catch, stretch)
    const visibleEvents = eventsRef.current.filter((ev) => {
      if (st.resolvedIds.has(ev.id)) return false;
      const tailEnd =
        ev.kind === 'stretch'
          ? ev.time + normalizeStretchDuration(ev.durationSec) + MISS_AFTER
          : ev.time + MISS_AFTER;
      return ev.time - nowT <= APPROACH_WINDOW && nowT <= tailEnd;
    });

    const primaryEv = visibleEvents[0];
    const nextEv = visibleEvents[1];

    // Base 8-direction compass geometry with sumi double-ring & calibration ticks
    ctx.save();
    ctx.shadowColor = onVideo
      ? 'rgba(0, 0, 0, 0.45)'
      : desk
        ? 'rgba(23, 21, 19, 0.08)'
        : 'rgba(0, 0, 0, 0.05)';
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 3;
    ctx.fillStyle = onVideo ? 'rgba(14, 13, 12, 0.34)' : desk ? '#FDFCF8' : '#FFFFFF';
    ctx.beginPath();
    ctx.arc(cx, cy, compassR, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    // Outer main compass ring
    ctx.strokeStyle = onVideo
      ? 'rgba(250, 248, 242, 0.48)'
      : desk
        ? 'rgba(23, 21, 19, 0.28)'
        : '#D4D4D4';
    ctx.lineWidth = 1.75;
    ctx.beginPath();
    ctx.arc(cx, cy, compassR, 0, Math.PI * 2);
    ctx.stroke();

    // Subtle secondary inner drafting rim
    ctx.strokeStyle = onVideo
      ? 'rgba(250, 248, 242, 0.16)'
      : desk
        ? 'rgba(23, 21, 19, 0.1)'
        : '#EAEAEA';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, compassR * 0.94, 0, Math.PI * 2);
    ctx.stroke();

    // Dotted calligrapher guide spokes
    for (const d of DIRECTIONS) {
      const isCardinal = d.index % 2 === 0;
      const inner = compassR * 0.22;
      const outer = compassR * 0.99;
      ctx.strokeStyle = onVideo
        ? isCardinal
          ? 'rgba(250, 248, 242, 0.24)'
          : 'rgba(250, 248, 242, 0.12)'
        : desk
          ? isCardinal
            ? 'rgba(23, 21, 19, 0.16)'
            : 'rgba(23, 21, 19, 0.09)'
          : '#EBEBEB';
      ctx.lineWidth = isCardinal ? 1.2 : 1;
      ctx.setLineDash(isCardinal ? [4, 4] : [2, 5]);
      ctx.beginPath();
      ctx.moveTo(cx + d.dx * inner, cy + d.dy * inner);
      ctx.lineTo(cx + d.dx * outer, cy + d.dy * outer);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // Calibration ticks around compass edge (every 22.5 degrees)
    for (let i = 0; i < 16; i++) {
      const ang = (Math.PI * 2 * i) / 16;
      const isCardinal = i % 4 === 0;
      const isDir = i % 2 === 0;
      const innerR = isCardinal ? compassR * 0.91 : isDir ? compassR * 0.94 : compassR * 0.965;
      ctx.strokeStyle = onVideo
        ? isCardinal
          ? 'rgba(250, 248, 242, 0.65)'
          : isDir
            ? 'rgba(250, 248, 242, 0.36)'
            : 'rgba(250, 248, 242, 0.18)'
        : desk
          ? isCardinal
            ? 'rgba(23, 21, 19, 0.45)'
            : isDir
              ? 'rgba(23, 21, 19, 0.25)'
              : 'rgba(23, 21, 19, 0.12)'
          : isDir
            ? '#A3A3A3'
            : '#DCDCDC';
      ctx.lineWidth = isCardinal ? 1.75 : isDir ? 1.35 : 1;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * innerR, cy + Math.sin(ang) * innerR);
      ctx.lineTo(cx + Math.cos(ang) * compassR, cy + Math.sin(ang) * compassR);
      ctx.stroke();
    }

    // Center sumi hub ring & brush pivot dot
    ctx.strokeStyle = onVideo
      ? 'rgba(250, 248, 242, 0.35)'
      : desk
        ? 'rgba(23, 21, 19, 0.24)'
        : '#DCDCDC';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(cx, cy, compassR * 0.21, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = desk ? 'rgba(23, 21, 19, 0.18)' : 'rgba(10, 10, 10, 0.12)';
    ctx.beginPath();
    ctx.arc(cx, cy, 3.5, 0, Math.PI * 2);
    ctx.fill();

    // Assist: Radial ink-wash wedge + glowing outer rim arc on primary target
    if (assistsOn && primaryEv) {
      const targetMeta = DIRECTIONS[primaryEv.direction];
      const dt = primaryEv.time - nowT;
      const urgency = Math.max(0, Math.min(1, 1 - dt / APPROACH_WINDOW));

      const grad = ctx.createRadialGradient(cx, cy, compassR * 0.16, cx, cy, compassR);
      grad.addColorStop(0, `rgba(${inkRgb}, 0.02)`);
      grad.addColorStop(1, `rgba(${inkRgb}, ${(0.08 + urgency * 0.12).toFixed(3)})`);
      ctx.fillStyle = grad;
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

      ctx.strokeStyle = `rgba(${inkRgb}, ${(0.35 + urgency * 0.55).toFixed(2)})`;
      ctx.lineWidth = dt <= 0.18 ? 4.5 : 3;
      ctx.beginPath();
      ctx.arc(
        cx,
        cy,
        compassR,
        targetMeta.angleRad - Math.PI / 8,
        targetMeta.angleRad + Math.PI / 8
      );
      ctx.stroke();
    }

    // Assist: Player's live swipe direction arc
    if (assistsOn && !isAuto && st.isPointerDown && st.liveSwipeDir !== null) {
      const liveMeta = DIRECTIONS[st.liveSwipeDir];
      ctx.strokeStyle = inkColor;
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(
        cx,
        cy,
        compassR + 7,
        liveMeta.angleRad - Math.PI / 8,
        liveMeta.angleRad + Math.PI / 8
      );
      ctx.stroke();
      ctx.lineCap = 'butt';
    }

    // Compass direction labels around the perimeter
    for (const d of DIRECTIONS) {
      const isCardinal = d.index % 2 === 0;
      const lx = cx + d.dx * (compassR + 23);
      const ly = cy + d.dy * (compassR + 23);
      const isPlayerDir = assistsOn && !isAuto && st.isPointerDown && st.liveSwipeDir === d.index;
      const isTargetDir = assistsOn && primaryEv?.direction === d.index;

      if (isPlayerDir || isTargetDir) {
        ctx.fillStyle = isPlayerDir
          ? `rgba(${inkRgb}, 0.12)`
          : `rgba(${inkRgb}, 0.06)`;
        ctx.beginPath();
        ctx.arc(lx, ly, 13, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.fillStyle =
        isPlayerDir || isTargetDir
          ? inkColor
          : onVideo
            ? isCardinal
              ? 'rgba(250, 248, 242, 0.85)'
              : 'rgba(250, 248, 242, 0.6)'
            : desk
              ? isCardinal
                ? '#44403C'
                : '#8C8479'
              : isCardinal
                ? '#525252'
                : '#949494';
      const sizePx = isCardinal ? 13 : 11;
      ctx.font = desk
        ? `${isPlayerDir || isTargetDir || isCardinal ? '700' : '500'} ${sizePx + 1}px "Patrick Hand", "DM Sans", sans-serif`
        : `${isPlayerDir || isTargetDir || isCardinal ? '700' : '600'} ${sizePx}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(d.short, lx, ly);
    }
    ctx.restore();

    // Assist: Top lookahead strip for next note so fast patterns & special notes are clear
    if (assistsOn && (nextEv || (primaryEv && (primaryEv.kind === 'catch' || primaryEv.kind === 'stretch')))) {
      const cueEv =
        primaryEv && (primaryEv.kind === 'catch' || primaryEv.kind === 'stretch')
          ? primaryEv
          : nextEv!;
      const cueDir = DIRECTIONS[cueEv.direction];
      const cueKind = cueEv.kind ?? 'flick';
      const cueText =
        cueKind === 'catch'
          ? langRef.current === 'es'
            ? `Mantén en ${cueDir.symbol} ${cueDir.short}`
            : `Hold at ${cueDir.symbol} ${cueDir.short}`
          : cueKind === 'stretch'
            ? langRef.current === 'es'
              ? `Sigue la punta ${cueDir.symbol} ${cueDir.short}`
              : `Follow the tip ${cueDir.symbol} ${cueDir.short}`
            : langRef.current === 'es'
              ? `Siguiente: Desliza ${cueDir.symbol} ${cueDir.short}`
              : `Next: Swipe ${cueDir.symbol} ${cueDir.short}`;
      ctx.save();
      ctx.fillStyle =
        cueKind !== 'flick'
          ? stampAccent
          : onVideo
            ? 'rgba(250, 248, 242, 0.82)'
            : desk
              ? '#57524C'
              : '#525252';
      ctx.font = desk
        ? '600 15px "Patrick Hand", "DM Sans", sans-serif'
        : '600 12px "DM Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(cueText, cx, Math.max(20, cy - compassR - 46));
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
      if (isPrimary && dt <= 0.18) {
        ctx.strokeStyle = `rgba(${inkRgb}, 0.2)`;
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.strokeStyle = `rgba(${inkRgb}, ${alpha.toFixed(2)})`;
      ctx.lineWidth = isPrimary ? (dt <= 0.2 ? 3.75 : 2.5) : 1.85;
      if (stackIndex > 0) {
        ctx.setLineDash([7, 5]);
      }
      ctx.beginPath();
      ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Assist: Target rim seal node that locks in at beat moment
      if (assistsOn && isPrimary) {
        const rimX = cx + dir.dx * compassR;
        const rimY = cy + dir.dy * compassR;
        const inBeatWindow = dt <= 0.18;

        if (inBeatWindow) {
          ctx.strokeStyle = `rgba(${inkRgb}, 0.25)`;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(rimX, rimY, 17, 0, Math.PI * 2);
          ctx.stroke();
        }

        ctx.fillStyle = inBeatWindow ? inkColor : paperColor;
        ctx.strokeStyle = inkColor;
        ctx.lineWidth = 2.25;
        ctx.beginPath();
        ctx.arc(rimX, rimY, 13.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = inBeatWindow ? paperColor : inkColor;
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

      const baseDist = compassR * (stackIndex === 0 ? 0.22 : 0.26);
      const tipDist = compassR * (0.36 + Math.min(1, progress) * 0.54);
      const sx = cx + dir.dx * baseDist + offX;
      const sy = cy + dir.dy * baseDist + offY;
      const tx = cx + dir.dx * tipDist + offX;
      const ty = cy + dir.dy * tipDist + offY;
      const shaftW = isPrimary ? 7.5 : 5.5;
      const headSize = isPrimary ? 16 : 12.5;

      // Subtle motion ink streaks near the beat
      if (isPrimary && progress > 0.65) {
        const tailAlpha = (progress - 0.65) * 0.45;
        ctx.strokeStyle = `rgba(${inkRgb}, ${tailAlpha.toFixed(2)})`;
        ctx.lineWidth = 1.5;
        for (const sOffset of [-6, 6]) {
          ctx.beginPath();
          ctx.moveTo(sx + perpX * sOffset - dir.dx * 10, sy + perpY * sOffset - dir.dy * 10);
          ctx.lineTo(sx + perpX * sOffset + dir.dx * 8, sy + perpY * sOffset + dir.dy * 8);
          ctx.stroke();
        }
      }

      const evKind = ev.kind ?? 'flick';

      if (evKind === 'catch') {
        // Distinct diamond/ring rim target node — just rest finger/stylus here
        const targetDist = compassR * 0.88;
        const tx = cx + dir.dx * targetDist + offX;
        const ty = cy + dir.dy * targetDist + offY;
        const approachScale = 1 + Math.max(0, dt / APPROACH_WINDOW) * 1.15;
        const inBeat = dt <= 0.14;

        // Soft approaching diamond outline shrinking onto target
        ctx.save();
        ctx.translate(tx, ty);
        ctx.rotate(Math.PI / 4);
        ctx.strokeStyle = `rgba(${onVideo ? '224, 90, 80' : '185, 28, 28'}, ${(alpha * 0.55).toFixed(2)})`;
        ctx.lineWidth = 2;
        ctx.strokeRect(-14 * approachScale, -14 * approachScale, 28 * approachScale, 28 * approachScale);

        // Core target diamond node
        ctx.fillStyle = inBeat ? stampAccent : paperColor;
        ctx.strokeStyle = stampAccent;
        ctx.lineWidth = isPrimary ? 3 : 2.25;
        ctx.fillRect(-13, -13, 26, 26);
        ctx.strokeRect(-13, -13, 26, 26);
        ctx.restore();

        // Subtle inner ring & arrow glyph
        ctx.fillStyle = inBeat ? paperColor : stampAccent;
        ctx.font = '700 13px "DM Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(dir.symbol, tx, ty + 0.5);
      } else if (evKind === 'stretch') {
        // Slow elastic stretch arrow: grows gradually from hub to rim over durationSec
        const stretchDur = normalizeStretchDuration(ev.durationSec);
        const stretchP =
          nowT < ev.time
            ? 0
            : Math.max(0, Math.min(1, (nowT - ev.time) / stretchDur));
        const baseDist = compassR * 0.2;
        const fullDist = compassR * 0.94;
        const activeTipDist = baseDist + (fullDist - baseDist) * (0.2 + stretchP * 0.8);

        const sx = cx + dir.dx * baseDist + offX;
        const sy = cy + dir.dy * baseDist + offY;
        const fullX = cx + dir.dx * fullDist + offX;
        const fullY = cy + dir.dy * fullDist + offY;
        const tipX = cx + dir.dx * activeTipDist + offX;
        const tipY = cy + dir.dy * activeTipDist + offY;

        // Dashed outer guide rail showing full stretch distance
        ctx.save();
        ctx.strokeStyle = `rgba(${onVideo ? '224, 90, 80' : '185, 28, 28'}, ${(alpha * 0.36).toFixed(2)})`;
        ctx.lineWidth = 14;
        ctx.lineCap = 'round';
        ctx.setLineDash([4, 6]);
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(fullX, fullY);
        ctx.stroke();
        ctx.setLineDash([]);

        // Filled elastic stretched ribbon body
        ctx.strokeStyle = stampAccent;
        ctx.globalAlpha = Math.min(1, alpha * 0.85);
        ctx.lineWidth = isPrimary ? 10 : 7;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(tipX, tipY);
        ctx.stroke();
        ctx.globalAlpha = 1;

        // Rim finish target ring
        ctx.fillStyle = paperColor;
        ctx.strokeStyle = stampAccent;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(fullX, fullY, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Moving arrowhead riding slowly toward rim
        drawCalligraphicArrow(
          ctx,
          sx,
          sy,
          tipX,
          tipY,
          dir.angleRad,
          isPrimary ? 7.5 : 5.5,
          isPrimary ? 17 : 13,
          stampAccent,
          paperColor
        );

        // Moving tip follower halo so the player clearly sees where to ride the tip
        const stretchState = st.stretchActive.get(ev.id);
        const isTrackingTip = Boolean(stretchState?.trackingNow);
        if (nowT >= ev.time - 0.25) {
          ctx.beginPath();
          ctx.arc(tipX, tipY, isTrackingTip ? 20 : 17, 0, Math.PI * 2);
          if (isTrackingTip) {
            ctx.fillStyle = onVideo ? 'rgba(224, 90, 80, 0.28)' : 'rgba(185, 28, 28, 0.18)';
            ctx.fill();
            ctx.strokeStyle = stampAccent;
            ctx.lineWidth = 3;
          } else {
            ctx.setLineDash([4, 4]);
            ctx.strokeStyle = stampAccent;
            ctx.lineWidth = 2;
          }
          ctx.stroke();
          ctx.setLineDash([]);
        }
        ctx.restore();
      } else {
        // Warm paper halo + tapered brush shaft + expressive arrowhead
        drawCalligraphicArrow(
          ctx,
          sx,
          sy,
          tx,
          ty,
          dir.angleRad,
          shaftW,
          headSize,
          `rgba(${inkRgb}, ${alpha.toFixed(2)})`,
          paperColor
        );
      }

      // Unmistakable rounded ink seal stamp when there are stacked arrows
      if (stackTotal > 1) {
        if (stackIndex === 0) {
          const badgeX = cx + dir.dx * (compassR * 0.94) + perpX * 22;
          const badgeY = cy + dir.dy * (compassR * 0.94) + perpY * 22;
          ctx.fillStyle = stampAccent;
          ctx.strokeStyle = paperColor;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.roundRect(badgeX - 12, badgeY - 9.5, 24, 19, 5);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = paperColor;
          ctx.font = '700 10px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(`×${stackTotal}`, badgeX, badgeY + 0.5);
        } else {
          const numX = sx - dir.dx * 4;
          const numY = sy - dir.dy * 4;
          ctx.fillStyle = paperColor;
          ctx.strokeStyle = inkColor;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(numX, numY, 8.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = inkColor;
          ctx.font = '700 9px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(stackIndex + 1), numX, numY + 0.5);
        }
      }

      if (assistsOn && isPrimary) {
        const dirName = localizeDirectionName(dir.index, langRef.current);
        ctx.fillStyle = inkColor;
        ctx.font = desk
          ? '700 20px "Caveat", "Plus Jakarta Sans", cursive'
          : '700 14px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(
          `${langRef.current === 'es' ? 'Desliza' : 'Swipe'} · ${dir.symbol} ${dirName}${
            stackTotal > 1 ? ` (×${stackTotal})` : ''
          }`,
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
      activePenRef.current,
      st.combo
    );
    if (pointerPosRef.current.visible && !isAuto) {
      renderPenCursor(
        ctx,
        pointerPosRef.current.x,
        pointerPosRef.current.y,
        activePenRef.current,
        st.isPointerDown
      );
    }

    // Floating hit judgment feedback with subtle spring pop + ink flourish
    if (st.feedback) {
      const age = nowMs - st.feedback.createdAtMs;
      if (age < 500) {
        const t = age / 500;
        const alpha = Math.max(0, 1 - t * t);
        const popScale = age < 90 ? 0.88 + (age / 90) * 0.18 : Math.max(1, 1.06 - ((age - 90) / 140) * 0.06);
        const lift = t * 14;
        const isMiss = st.feedback.text === 'Miss' || st.feedback.text === 'Fallo';
        const isPerfect = st.feedback.text === 'Perfect' || st.feedback.text === 'Perfecto';
        ctx.save();
        ctx.translate(cx, cy - 8 - lift);
        ctx.scale(popScale, popScale);
        ctx.fillStyle = isMiss && desk
          ? `rgba(158, 42, 43, ${alpha.toFixed(2)})`
          : `rgba(${inkRgb}, ${alpha.toFixed(2)})`;
        ctx.font = desk
          ? '700 32px "Caveat", "Plus Jakarta Sans", cursive'
          : '800 22px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(st.feedback.text, 0, 0);

        if (isPerfect && desk) {
          ctx.strokeStyle = `rgba(${inkRgb}, ${(alpha * 0.7).toFixed(2)})`;
          ctx.lineWidth = 2;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(-26, 7);
          ctx.quadraticCurveTo(0, 4, 26, 7);
          ctx.stroke();
        }

        if (st.feedback.subtext) {
          ctx.fillStyle = desk
            ? `rgba(87, 82, 76, ${alpha.toFixed(2)})`
            : `rgba(82, 82, 82, ${alpha.toFixed(2)})`;
          ctx.font = desk
            ? '600 15px "Patrick Hand", "DM Sans", sans-serif'
            : '500 12px "DM Sans", sans-serif';
          ctx.fillText(st.feedback.subtext, 0, 22);
        }
        ctx.restore();
      } else {
        st.feedback = null;
      }
    }

    ctx.restore();
  };

  // Pointer input handlers for stylus / touch / mouse (disabled while autoPlay is active)
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (modifiersRef.current.autoPlay) return;
    const canvas = canvasRef.current;
    const nowT = getGameplayNowT();
    if (!canvas || nowT === null) return;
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
    st.curX = x;
    st.curY = y;
    st.downTime = nowT;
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
    st.curX = x;
    st.curY = y;

    inkRef.current.addPoint(
      x,
      y,
      e.pressure || 0.5,
      performance.now(),
      activePenRef.current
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

    const rawNowT = getGameplayNowT();
    if (modifiersRef.current.autoPlay || rawNowT === null || rawNowT < -0.35) return;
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
      (ev) =>
        !st.resolvedIds.has(ev.id) &&
        (ev.kind ?? 'flick') === 'flick' &&
        Math.abs(ev.time - effectiveT) <= HIT_GOOD + 0.04
    );

    if (!candidate) return;

    const targetDir = DIRECTIONS[candidate.direction];
    const angleErr = angularDiffRad(swipeAngle, targetDir.angleRad);
    const signedDelta = effectiveT - candidate.time;
    const timeErr = Math.abs(signedDelta);

    if (angleErr <= 0.58 || swipeDir === candidate.direction) {
      const isEarly = signedDelta < -0.032;
      const isLate = signedDelta > 0.032;
      if (isEarly) st.earlyCount += 1;
      else if (isLate) st.lateCount += 1;

      const timingBias = isEarly
        ? langRef.current === 'es'
          ? 'Temprano'
          : 'Early'
        : isLate
          ? langRef.current === 'es'
            ? 'Tarde'
            : 'Late'
          : undefined;

      if (timeErr <= HIT_PERFECT) {
        registerOutcome(
          candidate.id,
          'perfect',
          langRef.current === 'es' ? 'Perfecto' : 'Perfect',
          undefined,
          { x, y },
          candidate.direction
        );
      } else {
        registerOutcome(
          candidate.id,
          'good',
          langRef.current === 'es' ? 'Bien' : 'Good',
          timingBias,
          { x, y },
          candidate.direction
        );
      }
    } else {
      registerOutcome(
        candidate.id,
        'miss',
        langRef.current === 'es' ? 'Fallo' : 'Miss',
        `${langRef.current === 'es' ? 'Dirección' : 'Direction'} ${targetDir.symbol}`,
        { x, y },
        candidate.direction
      );
    }
  };

  const progressPct = hud.duration > 0 ? Math.min(100, (hud.time / hud.duration) * 100) : 0;

  return (
    <div
      className={
        isDesk
          ? 'desk-surface desk-mode flex h-[100dvh] w-full flex-col overflow-hidden pb-[env(safe-area-inset-bottom)] sm:px-5 sm:py-4'
          : 'mx-auto flex h-[100dvh] w-full max-w-[840px] flex-col overflow-hidden bg-[#F7F7F7] pb-[env(safe-area-inset-bottom)] md:border-x md:border-[#E5E5E5]'
      }
    >
      <div
        className={
          isDesk
            ? videoUrl
              ? 'relative mx-auto flex min-h-0 w-full max-w-[1040px] flex-1 flex-col overflow-hidden bg-[#0E0D0C] shadow-2xl'
              : 'desk-canvas-frame paper-sheet relative mx-auto flex min-h-0 w-full max-w-[960px] flex-1 flex-col overflow-hidden'
            : 'flex min-h-0 w-full flex-1 flex-col overflow-hidden'
        }
      >
      {/* Compact Mobile/Tablet HUD (hidden when level enables minimalPlayUi during active play) */}
      {!level.minimalPlayUi && (
      <header
        className={
          isDesk
            ? 'border-b border-[#171513]/14 bg-[#FAF8F2] px-3 py-2 pt-[calc(0.5rem+env(safe-area-inset-top))] sm:px-5 sm:py-3 sm:pt-3'
            : 'border-b border-[#E5E5E5] bg-[#FFFFFF] px-3 py-2 pt-[calc(0.5rem+env(safe-area-inset-top))] sm:px-5 sm:py-3'
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-4">
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={togglePause}
              disabled={!isReady}
              aria-label={isPaused ? tr('Resume', 'Reanudar') : tr('Pause', 'Pausa')}
              className={`inline-flex h-10 items-center gap-1.5 px-3 font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                isDesk
                  ? 'ink-btn-outline text-[14px]'
                  : 'rounded-md border border-[#D4D4D4] bg-[#FFFFFF] text-xs text-[#0A0A0A] hover:bg-[#F5F5F5]'
              }`}
            >
              {isPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
              <span>
                {resumeCountdown !== null
                  ? tr('Pause', 'Pausa')
                  : isPaused
                    ? tr('Resume', 'Reanudar')
                    : tr('Pause', 'Pausa')}
              </span>
            </button>

            <button
              type="button"
              onClick={() =>
                onChangeModifiers({ ...modifiers, assistsEnabled: !modifiers.assistsEnabled })
              }
              aria-label={
                modifiers.assistsEnabled
                  ? tr('Disable visual assists', 'Desactivar ayudas visuales')
                  : tr('Enable visual assists', 'Activar ayudas visuales')
              }
              className={`inline-flex h-10 items-center gap-1 px-2.5 font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                isDesk
                  ? `${modifiers.assistsEnabled ? 'ink-btn-outline border-[#171513]' : 'ink-btn-outline opacity-60'} text-[14px]`
                  : `rounded-md border text-[11px] ${
                      modifiers.assistsEnabled
                        ? 'border-[#0A0A0A] bg-[#FFFFFF] text-[#0A0A0A]'
                        : 'border-[#D4D4D4] bg-[#FAFAFA] text-[#737373]'
                    }`
              }`}
            >
              {modifiers.assistsEnabled ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">
                {modifiers.assistsEnabled ? tr('Assists', 'Ayudas') : tr('No assists', 'Sin ayudas')}
              </span>
            </button>

            <button
              type="button"
              disabled={botLocked && isPlaying}
              title={
                botLocked && isPlaying
                  ? tr('Bot is locked until a new run', 'Bot bloqueado hasta nueva partida')
                  : tr('Toggle auto bot', 'Activar/desactivar bot automático')
              }
              onClick={() => {
                if (botLocked && isPlaying) return;
                onChangeModifiers({ ...modifiers, autoPlay: !modifiers.autoPlay });
              }}
              className={`inline-flex h-10 items-center gap-1 px-2.5 font-medium whitespace-nowrap shrink-0 transition-colors ${
                botLocked && isPlaying ? 'cursor-not-allowed opacity-70' : 'cursor-pointer'
              } ${
                isDesk
                  ? `${modifiers.autoPlay ? 'ink-btn-fill' : 'ink-btn-outline'} text-[14px]`
                  : `rounded-md border text-[11px] ${
                      modifiers.autoPlay
                        ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                        : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#525252] hover:text-[#0A0A0A]'
                    }`
              }`}
            >
              <Bot className="h-3.5 w-3.5" />
              <span>{botLocked && isPlaying ? tr('Auto (locked)', 'Auto (fijo)') : 'Auto'}</span>
            </button>

            {hasLevelBrushExperience && (
              <button
                type="button"
                onClick={() => setUseSuggestedPen((prev) => !prev)}
                title={
                  level.suggestedPenLabel
                    ? `${tr('Level brush & effects', 'Pincel y efectos del nivel')}: ${level.suggestedPenLabel}`
                    : tr(
                        'Play with the level’s brush, mid-song switches, and video-only breaks',
                        'Jugar con el pincel, cambios de plumón y tramos de vídeo del nivel'
                      )
                }
                aria-pressed={useSuggestedPen}
                className={`inline-flex h-10 items-center gap-1.5 px-2.5 font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  isDesk
                    ? `${useSuggestedPen ? 'ink-btn-fill' : 'ink-btn-outline'} text-[13px]`
                    : `rounded-md border text-[11px] ${
                        useSuggestedPen
                          ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                          : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A] hover:bg-[#F5F5F5]'
                      }`
                }`}
              >
                {level.suggestedPen && (
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 rounded-full border border-current/30"
                    style={{ backgroundColor: getPrimaryColorHex(level.suggestedPen) }}
                  />
                )}
                <PenTool className="h-3 w-3" />
                <span className="hidden md:inline max-w-[130px] truncate">
                  {useSuggestedPen
                    ? level.suggestedPenLabel || tr('Level brush: ON', 'Pincel nivel: Sí')
                    : tr('Level brush', 'Pincel del nivel')}
                </span>
              </button>
            )}

            {hasLevelFx && (
              <button
                type="button"
                onClick={() => setLevelFxEnabled((prev) => !prev)}
                title={tr('Toggle subtle level effects', 'Activar/desactivar efectos sutiles del nivel')}
                aria-pressed={levelFxEnabled}
                aria-label={tr('Toggle level effects', 'Alternar efectos del nivel')}
                className={`inline-flex h-10 items-center gap-1 px-2.5 font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  isDesk
                    ? `${levelFxEnabled ? 'ink-btn-outline border-[#171513]' : 'ink-btn-outline opacity-60'} text-[13px]`
                    : `rounded-md border text-[11px] ${
                        levelFxEnabled
                          ? 'border-[#0A0A0A]/40 bg-[#FFFFFF] text-[#0A0A0A]'
                          : 'border-[#D4D4D4] bg-[#FAFAFA] text-[#737373]'
                      }`
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span className="hidden lg:inline">FX</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-3 sm:gap-5 font-mono text-xs sm:text-sm tabular-nums">
            <div>
              <span className={`hidden sm:inline mr-1.5 font-sans ${isDesk ? 'text-[14px] text-[#57524C]' : 'text-xs text-[#525252]'}`}>
                {tr('Score', 'Puntos')}
              </span>
              <strong className={isDesk ? 'font-display text-xl text-[#171513]' : 'text-[#0A0A0A]'}>
                {hud.score}
              </strong>
            </div>
            <div>
              <span className={`hidden sm:inline mr-1.5 font-sans ${isDesk ? 'text-[14px] text-[#57524C]' : 'text-xs text-[#525252]'}`}>
                {tr('Combo', 'Combo')}
              </span>
              <strong className={isDesk ? 'font-display text-xl text-[#171513]' : 'text-[#0A0A0A]'}>
                {hud.combo}x
              </strong>
            </div>
            <div>
              <span className={`hidden sm:inline mr-1.5 font-sans ${isDesk ? 'text-[14px] text-[#57524C]' : 'text-xs text-[#525252]'}`}>
                {tr('Accuracy', 'Precisión')}
              </span>
              <strong className={isDesk ? 'font-display text-xl text-[#171513]' : 'text-[#0A0A0A]'}>
                {hud.accuracy}%
              </strong>
            </div>
          </div>
        </div>

        {/* Thin monochrome progress bar (seekable ONLY in Bot/Auto mode) */}
        <div
          className={`mt-2 flex items-center gap-2.5 select-none group py-1.5 ${
            modifiers.autoPlay && botLocked ? 'cursor-pointer touch-none' : 'cursor-default'
          }`}
          onPointerDown={(e) => {
            if (!(modifiers.autoPlay && botLocked)) return;
            e.stopPropagation();
            const el = e.currentTarget;
            try {
              el.setPointerCapture(e.pointerId);
            } catch {}
            const rect = el.getBoundingClientRect();
            const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
            seekPlayerTo((x / rect.width) * (hud.duration || level.duration));
          }}
          onPointerMove={(e) => {
            if (!(modifiers.autoPlay && botLocked) || e.buttons === 0) return;
            e.stopPropagation();
            const el = e.currentTarget;
            const rect = el.getBoundingClientRect();
            const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
            seekPlayerTo((x / rect.width) * (hud.duration || level.duration));
          }}
          onPointerUp={(e) => {
            if (!(modifiers.autoPlay && botLocked)) return;
            e.stopPropagation();
            try {
              e.currentTarget.releasePointerCapture(e.pointerId);
            } catch {}
          }}
          title={
            modifiers.autoPlay && botLocked
              ? tr('Bot mode: click or drag to seek', 'Modo Bot: clic o arrastra para avanzar/retroceder')
              : tr('Progress', 'Progreso')
          }
        >
          <div
            className={`h-2 flex-1 relative transition-colors rounded-sm overflow-hidden ${
              isDesk ? 'bg-[#E5DFD0]' : 'bg-[#E5E5E5]'
            } ${modifiers.autoPlay && botLocked ? 'group-hover:bg-[#D4D4D4]' : ''}`}
          >
            <div
              className={`h-full transition-none ${isDesk ? 'bg-[#171513]' : 'bg-[#0A0A0A]'}`}
              style={{ width: `${progressPct}%` }}
            />
          </div>
          {modifiers.autoPlay && botLocked && (
            <div className="flex items-center gap-1 shrink-0" onPointerDown={(e) => e.stopPropagation()}>
              <button
                type="button"
                onClick={() => seekPlayerTo(hud.time - 5)}
                className="border border-[#D4D4D4] bg-[#FFFFFF] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#0A0A0A] cursor-pointer hover:bg-[#F5F5F5]"
              >
                -5s
              </button>
              <button
                type="button"
                onClick={() => seekPlayerTo(hud.time + 5)}
                className="border border-[#D4D4D4] bg-[#FFFFFF] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#0A0A0A] cursor-pointer hover:bg-[#F5F5F5]"
              >
                +5s
              </button>
            </div>
          )}
          {modifiers.survivalMode === 'life' && !modifiers.autoPlay && (
            <div className="flex items-center gap-1.5">
              <div
                className={`h-1.5 w-16 sm:w-24 border ${
                  isDesk ? 'border-[#171513]/25 bg-[#FAF8F2]' : 'border-[#D4D4D4] bg-[#FFFFFF]'
                }`}
              >
                <div
                  className={`h-full transition-[width] duration-150 ${isDesk ? 'bg-[#171513]' : 'bg-[#0A0A0A]'}`}
                  style={{ width: `${Math.max(0, Math.min(100, hud.health))}%` }}
                />
              </div>
              <span className={`font-mono text-[10px] tabular-nums ${isDesk ? 'text-[#171513]' : 'text-[#0A0A0A]'}`}>
                {Math.round(hud.health)}%
              </span>
            </div>
          )}
          {modifiers.survivalMode === 'sudden-death' && !modifiers.autoPlay && (
            <span
              className={`border px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider ${
                isDesk ? 'border-[#9E2A2B] text-[#9E2A2B]' : 'border-[#0A0A0A] text-[#0A0A0A]'
              }`}
            >
              {tr('Sudden Death', 'Muerte súbita')}
            </span>
          )}
          <span className={`font-mono text-[11px] tabular-nums ${isDesk ? 'text-[#57524C]' : 'text-[#525252]'}`}>
            {modifiers.autoPlay ? 'AUTO · ' : ''}
            {modifiers.playbackRate !== 1 ? `${modifiers.playbackRate}x · ` : ''}
            {formatTime(hud.time, false)} / {formatTime(hud.duration, false)}
          </span>
        </div>
      </header>
      )}

      {/* Interactive Ink Arena */}
      <div className={`relative flex-1 overflow-hidden ${videoUrl ? 'bg-[#0E0D0C]' : ''}`}>
        {level.minimalPlayUi && isPlaying && !isPaused && (
          <div className="pointer-events-auto absolute top-3 left-3 z-20 flex items-center gap-2 pt-[env(safe-area-inset-top)]">
            <button
              type="button"
              onClick={togglePause}
              aria-label={tr('Pause', 'Pausa')}
              className={`inline-flex h-9 items-center gap-1.5 px-3 text-xs font-medium cursor-pointer shadow-sm ${
                videoUrl
                  ? 'border border-[#FAF8F2]/40 bg-[#0E0D0C]/70 text-[#FAF8F2] hover:bg-[#0E0D0C]/90'
                  : isDesk
                    ? 'ink-btn-outline bg-[#FAF8F2]/90 text-[#171513]'
                    : 'rounded-md border border-[#D4D4D4] bg-[#FFFFFF]/90 text-[#0A0A0A]'
              }`}
            >
              <Pause className="h-3.5 w-3.5" />
              <span>{tr('Pause', 'Pausa')}</span>
            </button>
            {hasLevelBrushExperience && (
              <button
                type="button"
                onClick={() => setUseSuggestedPen((prev) => !prev)}
                aria-pressed={useSuggestedPen}
                className={`inline-flex h-9 items-center gap-1.5 px-2.5 text-xs font-medium cursor-pointer shadow-sm ${
                  useSuggestedPen
                    ? 'border border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                    : videoUrl
                      ? 'border border-[#FAF8F2]/35 bg-[#0E0D0C]/65 text-[#FAF8F2]'
                      : isDesk
                        ? 'ink-btn-outline bg-[#FAF8F2]/90 text-[#171513]'
                        : 'rounded-md border border-[#D4D4D4] bg-[#FFFFFF]/90 text-[#0A0A0A]'
                }`}
              >
                <PenTool className="h-3 w-3" />
                <span>{tr('Level brush', 'Pincel nivel')}</span>
              </button>
            )}
          </div>
        )}
        {videoUrl && (
          <video
            ref={videoRef}
            src={videoUrl}
            muted={level.videoMuted ?? true}
            loop
            playsInline
            preload="auto"
            className="pointer-events-none absolute inset-0 z-0 h-full w-full object-contain"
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

        <LevelAmbientOverlay
          effect={level.ambientEffect}
          intensity={level.ambientIntensity}
          vignette={level.subtleVignette}
          beatPulse={level.subtleBeatPulse}
          bpm={level.bpm}
          onVideo={Boolean(videoUrl)}
          isPlaying={isPlaying && !isPaused && resumeCountdown === null}
          enabled={levelFxEnabled}
        />

        {/* Resume 3·2·1 Countdown Overlay (mid-song unpause only — start lead-in is always silent with no numbers) */}
        {resumeCountdown !== null && countdownReason !== 'lead-in' && (
          <div
            className={`absolute inset-0 z-20 flex items-center justify-center p-4 ${
              isDesk ? 'bg-[#FAF8F2]/86' : 'bg-[#F7F7F7]/85'
            }`}
          >
            <div
              className={
                isDesk
                  ? 'px-8 py-6 text-center'
                  : 'sumi-sheet border border-[#0A0A0A] bg-[#FFFFFF] px-10 py-8 text-center'
              }
            >
              <div className={isDesk ? 'font-display text-2xl font-bold text-[#57524C]' : 'text-xs font-medium uppercase tracking-wider text-[#525252]'}>
                {tr('Resuming', 'Reanudando')}
              </div>
              <div
                className={`mt-1 font-bold tabular-nums text-[#171513] ${
                  isDesk ? 'font-display text-7xl leading-none' : 'mt-2 font-mono text-6xl text-[#0A0A0A]'
                }`}
              >
                {resumeCountdown}
              </div>
              <button
                type="button"
                onClick={finishResumeCountdown}
                className={
                  isDesk
                    ? 'ink-btn-outline mt-5 px-4 py-1.5 text-[15px] font-medium cursor-pointer'
                    : 'mt-5 rounded-md border border-[#D4D4D4] bg-[#FFFFFF] px-3.5 py-1.5 text-xs font-medium text-[#525252] cursor-pointer hover:text-[#0A0A0A]'
                }
              >
                {tr('Skip', 'Saltar')}
              </button>
            </div>
          </div>
        )}

        {/* Pre-start or Pause overlay — tracing sheet laid flat over the paper playfield in Desk Mode */}
        {(!isPlaying || isPaused) && resumeCountdown === null && (
          <div
            className={`absolute inset-0 z-20 flex justify-center overflow-y-auto p-4 sm:p-6 ${
              isDesk
                ? 'items-start bg-[#FAF8F2]/94 sm:items-center'
                : 'items-center bg-[#F7F7F7]/92'
            }`}
          >
            <div
              className={
                isDesk
                  ? 'w-full max-w-md py-2 text-left'
                  : 'sumi-sheet w-full max-w-md border border-[#E5E5E5] bg-[#FFFFFF] p-5 sm:p-8 text-center'
              }
            >
              <div className={isDesk ? 'flex items-center gap-3.5 pb-2' : ''}>
                {!isPaused && level.coverImage && (
                  <div
                    className={
                      isDesk
                        ? 'ink-sketch-box-light h-14 w-14 shrink-0 overflow-hidden bg-[#FDFCF8]'
                        : 'mx-auto mb-3 h-20 w-20 overflow-hidden border border-[#E5E5E5]'
                    }
                  >
                    <img
                      src={level.coverImage}
                      alt=""
                      className="h-full w-full object-cover"
                    />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <h2
                    className={`font-display font-bold text-[#171513] ${
                      isDesk ? 'text-3xl leading-none sm:text-4xl' : 'text-xl sm:text-2xl text-[#0A0A0A]'
                    }`}
                  >
                    {isPaused ? tr('Pause', 'Pausa') : level.title}
                  </h2>
                  {!isPaused && (
                    <p className={isDesk ? 'mt-1 text-[14px] font-medium text-[#57524C]' : 'mt-0.5 text-xs font-medium text-[#525252]'}>
                      {localizeDifficulty(level.difficulty ?? 'normal', lang) || getDifficultyLabel(level.difficulty)}
                      {level.songArtist ? ` · ♪ ${level.songArtist}` : ''}
                      {level.author ? ` · ${tr('chart by', 'nivel por')} ${level.author}` : ''}
                      {videoUrl ? ` · ${tr('With background video', 'Con video de fondo')}` : ''}
                    </p>
                  )}
                  <p className={isDesk ? 'mt-1 text-[15px] text-[#57524C]' : 'mt-1 text-xs text-[#525252]'}>
                    {isPaused
                      ? tr(
                          'Adjust speed, offset, assists, or ink trail before continuing.',
                          'Ajusta velocidad, desfase, ayudas o estela de tinta antes de continuar.'
                        )
                      : tr(
                          '8-Directions Mode. Swipe toward each indicated direction to the beat.',
                          'Modo 8 Direcciones. Desliza hacia cada dirección indicada al ritmo.'
                        )}
                  </p>
                </div>
              </div>

              {isDesk && <InkStrokeRule className="my-2.5" />}

              {isDesk ? (
                <div className="mt-2 space-y-4">
                  <div className="divide-y divide-[#171513]/12 border-y border-[#171513]/16">
                    {[
                      {
                        label: tr('Visual assists', 'Ayudas visuales'),
                        active: modifiers.assistsEnabled,
                        disabled: false,
                        onToggle: () =>
                          onChangeModifiers({
                            ...modifiers,
                            assistsEnabled: !modifiers.assistsEnabled,
                          }),
                      },
                      ...(hasLevelBrushExperience
                        ? [
                            {
                              label: tr('Level brush & effects', 'Pincel y efectos del nivel'),
                              active: useSuggestedPen,
                              disabled: false,
                              onToggle: () => setUseSuggestedPen((v) => !v),
                            },
                          ]
                        : []),
                      {
                        label:
                          botLocked && isPaused
                            ? tr('Auto mode (locked until new run)', 'Modo Bot (fijo hasta nueva partida)')
                            : tr('Auto mode', 'Modo automático'),
                        active: modifiers.autoPlay,
                        disabled: botLocked && isPaused,
                        onToggle: () => {
                          if (botLocked && isPaused) return;
                          onChangeModifiers({ ...modifiers, autoPlay: !modifiers.autoPlay });
                        },
                      },
                      {
                        label: tr('Touch haptics', 'Vibración táctil'),
                        active: modifiers.hapticsEnabled,
                        disabled: false,
                        onToggle: () =>
                          onChangeModifiers({
                            ...modifiers,
                            hapticsEnabled: !modifiers.hapticsEnabled,
                          }),
                      },
                    ].map(({ label, active, disabled, onToggle }) => (
                      <button
                        key={label}
                        type="button"
                        disabled={disabled}
                        onClick={onToggle}
                        className={`flex w-full items-center justify-between gap-3 py-2 text-left ${
                          disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer hover:bg-[#171513]/[0.03]'
                        }`}
                      >
                        <span className="inline-flex items-center gap-2.5 text-[16px] font-semibold text-[#171513]">
                          <InkCheckbox checked={active} />
                          <span>{label}</span>
                        </span>
                        <span className={`text-[14px] ${active ? 'font-bold text-[#171513]' : 'text-[#8C8479]'}`}>
                          {active ? tr('Yes', 'Sí') : tr('No', 'No')}
                        </span>
                      </button>
                    ))}

                    <div className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <span className="text-[16px] font-semibold text-[#171513]">
                        {tr('Speed', 'Velocidad')}
                      </span>
                      <div className="flex items-center gap-1">
                        {SPEED_MODS.map((r) => (
                          <InkChoiceButton
                            key={r}
                            active={modifiers.playbackRate === r}
                            onClick={() => onChangeModifiers({ ...modifiers, playbackRate: r })}
                            className="font-mono text-xs"
                          >
                            {r}x
                          </InkChoiceButton>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <span className="text-[16px] font-semibold text-[#171513]">
                        {tr('Audio offset', 'Desfase de audio')}
                      </span>
                      <div className="flex items-center gap-1.5 font-mono text-xs">
                        <button
                          type="button"
                          onClick={() =>
                            onChangeModifiers({
                              ...modifiers,
                              audioOffsetMs: Math.max(-200, modifiers.audioOffsetMs - 10),
                            })
                          }
                          className="ink-btn-outline px-2 py-0.5 text-[11px] cursor-pointer"
                        >
                          -10
                        </button>
                        <span className="min-w-[52px] text-center font-semibold tabular-nums text-[#171513]">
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
                          className="ink-btn-outline px-2 py-0.5 text-[11px] cursor-pointer"
                        >
                          +10
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <span className="text-[16px] font-semibold text-[#171513]">
                        {tr('Challenge', 'Desafío')}
                      </span>
                      <div className="flex flex-wrap items-center gap-1">
                        {SURVIVAL_OPTS.map((opt) => (
                          <InkChoiceButton
                            key={opt.id}
                            active={modifiers.survivalMode === opt.id}
                            onClick={() =>
                              onChangeModifiers({ ...modifiers, survivalMode: opt.id })
                            }
                          >
                            {lang === 'es' ? opt.es : opt.en}
                          </InkChoiceButton>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <span className="text-[16px] font-semibold text-[#171513]">
                        {tr('Ink trail', 'Estela de tinta')}
                      </span>
                      <div className="flex items-center gap-1">
                        {(
                          [
                            { id: 'fast-fade', label: tr('Fast', 'Rápida') },
                            { id: 'persistent', label: tr('Persistent', 'Persistente') },
                            { id: 'off', label: tr('Off', 'No') },
                          ] as const
                        ).map((opt) => (
                          <InkChoiceButton
                            key={opt.id}
                            active={modifiers.inkTrailMode === opt.id}
                            onClick={() =>
                              onChangeModifiers({
                                ...modifiers,
                                inkTrailMode: opt.id as InkTrailMode,
                              })
                            }
                          >
                            {opt.label}
                          </InkChoiceButton>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Compact Brush Row */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[16px] font-semibold text-[#171513]">
                        {tr('Brush', 'Pincel')}
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowPenModal(true)}
                        className="inline-flex flex-col items-start text-[14px] font-semibold text-[#171513] cursor-pointer hover:opacity-75"
                      >
                        <span className="inline-flex items-center gap-1">
                          <PenTool className="h-3.5 w-3.5" />
                          <span>{tr('Open Brush Studio', 'Abrir estudio de pincel')}</span>
                        </span>
                        <InkBrushUnderline className="mt-0.5 h-1.5 w-full" />
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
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
                          <InkChoiceButton
                            key={opt.id}
                            active={modifiers.penConfig.style === opt.id}
                            onClick={() => {
                              const preset = PEN_PRESETS.find((p) => p.id === mappedPresetId);
                              onChangeModifiers({
                                ...modifiers,
                                penConfig: preset
                                  ? { ...preset.config }
                                  : { ...modifiers.penConfig, style: opt.id },
                              });
                            }}
                          >
                            {lang === 'es' ? opt.es : opt.en}
                          </InkChoiceButton>
                        );
                      })}
                      <span className="mx-1 text-[#171513]/25">/</span>
                      {PEN_SIZE_OPTS.map((opt) => {
                        const px = opt.id === 'fino' ? 6 : opt.id === 'grueso' ? 18 : 11;
                        return (
                          <InkChoiceButton
                            key={opt.id}
                            active={modifiers.penConfig.size === opt.id}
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
                          >
                            {lang === 'es' ? opt.es : opt.en}
                          </InkChoiceButton>
                        );
                      })}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <span className="text-[14px] font-semibold text-[#171513]">
                        {tr('Stabilizer', 'Estabilizador')} ({modifiers.penConfig.stabilizer}/5)
                      </span>
                      <div className="flex items-center gap-1">
                        {[0, 1, 2, 3, 4, 5].map((lvl) => (
                          <InkChoiceButton
                            key={lvl}
                            active={modifiers.penConfig.stabilizer === lvl}
                            onClick={() =>
                              onChangeModifiers({
                                ...modifiers,
                                penConfig: {
                                  ...modifiers.penConfig,
                                  stabilizer: lvl,
                                },
                              })
                            }
                            className="font-mono text-xs"
                          >
                            {lvl}
                          </InkChoiceButton>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <>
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
                      <span>
                        {modifiers.assistsEnabled
                          ? tr('Assists: Yes', 'Ayudas: Sí')
                          : tr('Assists: No', 'Ayudas: No')}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={botLocked && isPaused}
                      onClick={() => {
                        if (botLocked && isPaused) return;
                        onChangeModifiers({ ...modifiers, autoPlay: !modifiers.autoPlay });
                      }}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-md border px-3 py-2 text-xs font-medium whitespace-nowrap transition-colors ${
                        botLocked && isPaused ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'
                      } ${
                        modifiers.autoPlay
                          ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                          : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#525252]'
                      }`}
                    >
                      <Bot className="h-3.5 w-3.5" />
                      <span>
                        {botLocked && isPaused
                          ? tr('Auto (locked)', 'Bot (fijo)')
                          : modifiers.autoPlay
                            ? tr('Auto Mode: Yes', 'Modo automático: Sí')
                            : tr('Auto Mode: No', 'Modo automático: No')}
                      </span>
                    </button>

                    {hasLevelBrushExperience && (
                      <button
                        type="button"
                        onClick={() => setUseSuggestedPen((v) => !v)}
                        className={`col-span-2 inline-flex items-center justify-center gap-1.5 rounded-md border px-3 py-2 text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                          useSuggestedPen
                            ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                            : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A] hover:bg-[#F5F5F5]'
                        }`}
                      >
                        <PenTool className="h-3.5 w-3.5" />
                        <span>
                          {useSuggestedPen
                            ? tr('Level brush & effects: ON', 'Pincel y efectos del nivel: Sí')
                            : tr('Play with level brush & effects', 'Jugar con pincel del nivel')}
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        onChangeModifiers({ ...modifiers, hapticsEnabled: !modifiers.hapticsEnabled })
                      }
                      className="col-span-2 inline-flex items-center justify-center gap-1.5 rounded-md border border-[#D4D4D4] bg-[#FFFFFF] px-3 py-2 text-xs font-medium text-[#0A0A0A] whitespace-nowrap cursor-pointer hover:bg-[#F5F5F5]"
                    >
                      <Smartphone className="h-3.5 w-3.5" />
                      <span>
                        {modifiers.hapticsEnabled
                          ? tr('Haptics: Yes', 'Vibración: Sí')
                          : tr('Haptics: No', 'Vibración: No')}
                      </span>
                    </button>
                  </div>

                  {/* Speed & Offset Controls */}
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <div>
                      <span className="block text-xs font-semibold text-[#0A0A0A]">
                        {tr('Speed', 'Velocidad')}
                      </span>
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
                      <span className="block text-xs font-semibold text-[#0A0A0A]">
                        {tr('Audio Offset', 'Desfase de audio')}
                      </span>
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
                        {tr('Challenge (optional)', 'Desafío (opcional)')}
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
                            {lang === 'es' ? opt.es : opt.en}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-center gap-2">
                        <span className="text-xs font-semibold text-[#0A0A0A]">
                          {tr('Pen', 'Pluma')}
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowPenModal(true)}
                          className="inline-flex items-center gap-1 rounded border border-[#0A0A0A] bg-[#FFFFFF] px-2 py-0.5 text-[11px] font-medium text-[#0A0A0A] whitespace-nowrap cursor-pointer hover:bg-[#0A0A0A] hover:text-[#FFFFFF]"
                        >
                          <PenTool className="h-3 w-3" />
                          <span>{tr('Advanced Studio', 'Estudio avanzado')}</span>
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
                                {lang === 'es' ? opt.es : opt.en}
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
                                {lang === 'es' ? opt.es : opt.en}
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
                          title={tr('Custom color', 'Color personalizado')}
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
                          <span>{tr('Other', 'Otro')}</span>
                        </label>
                      </div>
                      <div className="mt-3 border-t border-[#F0F0F0] pt-3">
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-[11px] font-medium text-[#0A0A0A]">
                            {tr('Stroke Stabilizer', 'Estabilizador de trazo')}
                          </span>
                          <span className="font-mono text-[11px] text-[#525252]">{modifiers.penConfig.stabilizer} / 5</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={5}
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
                      {tr('Ink Trail', 'Estela de tinta')}
                    </span>
                    <div className="mt-2 inline-flex flex-wrap justify-center border border-[#D4D4D4] bg-[#FAFAFA] p-0.5">
                      {(
                        [
                          { id: 'fast-fade', label: tr('Fast Ink', 'Tinta rápida') },
                          { id: 'persistent', label: tr('Persistent Ink', 'Tinta persistente') },
                          { id: 'off', label: tr('No Ink', 'Sin tinta') },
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
                </>
              )}

              <div className={`mt-6 flex flex-wrap items-center gap-3 ${isDesk ? 'justify-end' : 'justify-center'}`}>
                <button
                  type="button"
                  onClick={() => {
                    clearCountdown();
                    audioRef.current?.stop();
                    onExit();
                  }}
                  className={
                    isDesk
                      ? 'ink-btn-outline inline-flex items-center gap-2 px-4 py-2 text-[15px] font-medium whitespace-nowrap shrink-0 cursor-pointer'
                      : 'inline-flex items-center gap-2 rounded-md border border-[#D4D4D4] bg-[#FFFFFF] px-4 py-2.5 text-sm font-medium text-[#0A0A0A] whitespace-nowrap shrink-0 cursor-pointer hover:bg-[#F5F5F5]'
                  }
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span>{tr('Exit', 'Salir')}</span>
                </button>
                {isPaused && (
                  <button
                    type="button"
                    onClick={restartPlay}
                    className={
                      isDesk
                        ? 'ink-btn-outline inline-flex items-center gap-2 px-4 py-2 text-[15px] font-medium whitespace-nowrap shrink-0 cursor-pointer'
                        : 'inline-flex items-center gap-2 rounded-md border border-[#D4D4D4] bg-[#FFFFFF] px-4 py-2.5 text-sm font-medium text-[#0A0A0A] whitespace-nowrap shrink-0 cursor-pointer hover:bg-[#F5F5F5]'
                    }
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>{tr('Restart', 'Reiniciar')}</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={!isReady}
                  onClick={isPaused ? togglePause : startPlayback}
                  className={
                    isDesk
                      ? 'ink-btn-fill inline-flex items-center gap-2 px-6 py-2 text-[16px] font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50'
                      : 'inline-flex items-center gap-2 rounded-md bg-[#0A0A0A] px-5 py-2.5 text-sm font-medium text-[#FFFFFF] whitespace-nowrap shrink-0 cursor-pointer hover:bg-[#262626]'
                  }
                >
                  <Play className="h-4 w-4" />
                  <span>
                    {!isReady
                      ? tr('Loading audio...', 'Cargando audio...')
                      : isPaused
                        ? tr('Continue', 'Continuar')
                        : tr('Start', 'Empezar')}
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}

        {showPenModal && (
          <PenStudio
            variant="modal"
            penConfig={modifiers.penConfig}
            inkTrailMode={modifiers.inkTrailMode}
            theme={theme}
            onChangePenConfig={(penConfig) => onChangeModifiers({ ...modifiers, penConfig })}
            onChangeInkTrailMode={(inkTrailMode) =>
              onChangeModifiers({ ...modifiers, inkTrailMode })
            }
            onClose={() => setShowPenModal(false)}
          />
        )}
      </div>
      </div>
    </div>
  );
}

function drawCalligraphicArrow(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  tx: number,
  ty: number,
  angleRad: number,
  shaftW: number,
  headSize: number,
  color: string,
  haloColor: string
) {
  const dx = tx - sx;
  const dy = ty - sy;
  const len = Math.hypot(dx, dy);
  if (len < 2) return;
  const ux = dx / len;
  const uy = dy / len;
  const px = -uy;
  const py = ux;

  const tailHalf = shaftW * 0.36;
  const shoulderHalf = shaftW * 0.56;

  // Paper-colored halo so stacked arrows remain cleanly separated
  ctx.save();
  ctx.strokeStyle = haloColor;
  ctx.lineWidth = shaftW + 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(tx, ty);
  ctx.stroke();

  ctx.fillStyle = haloColor;
  ctx.save();
  ctx.translate(tx, ty);
  ctx.rotate(angleRad);
  ctx.beginPath();
  ctx.moveTo(8.5, 0);
  ctx.lineTo(-(headSize + 3.5), -(headSize + 3.5) * 0.58);
  ctx.lineTo(-(headSize + 3.5) * 0.65, 0);
  ctx.lineTo(-(headSize + 3.5), (headSize + 3.5) * 0.58);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Tapered ink brush shaft
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(sx + px * tailHalf, sy + py * tailHalf);
  ctx.lineTo(tx + px * shoulderHalf, ty + py * shoulderHalf);
  ctx.lineTo(tx - px * shoulderHalf, ty - py * shoulderHalf);
  ctx.lineTo(sx - px * tailHalf, sy - py * tailHalf);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.arc(sx, sy, tailHalf, 0, Math.PI * 2);
  ctx.fill();

  // Crisp calligraphic arrowhead
  ctx.translate(tx, ty);
  ctx.rotate(angleRad);
  ctx.beginPath();
  ctx.moveTo(6, 0);
  ctx.lineTo(-headSize, -headSize * 0.58);
  ctx.lineTo(-headSize * 0.62, 0);
  ctx.lineTo(-headSize, headSize * 0.58);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}
