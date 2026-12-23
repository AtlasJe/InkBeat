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
  Route,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import { AudioEngine } from '../lib/audioEngine';
import {
  computePolylineMetrics,
  detectStrokePauses,
  formatTime,
  getPointAtProgress,
  getStrokeStateAtTime,
  projectOntoPolyline,
  type DetectedPause,
  type PolylineMetrics,
} from '../lib/format';
import { triggerHaptic } from '../lib/haptics';
import { localizeDifficulty, useLanguage } from '../lib/i18n';
import {
  InkFXLayer,
  InkTrailEngine,
  getPrimaryColorHex,
  renderPenCursor,
  resolvePenProgressColor,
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
  type PenConfig,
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

interface DrawPlayerProps {
  level: LevelRecord;
  audioData: ArrayBuffer;
  videoData?: VideoFileRecord | null;
  modifiers: PlayModifiers;
  theme?: 'desk' | 'classic';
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

export function DrawPlayer({
  level,
  audioData,
  videoData,
  modifiers,
  theme = 'classic',
  onChangeModifiers,
  onComplete,
  onExit,
}: DrawPlayerProps) {
  const isDesk = theme === 'desk';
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
  const [botLocked, setBotLocked] = useState(false);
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
  const leadInStateRef = useRef<{ active: boolean; startMs: number; durationSec: number } | null>(null);
  const pointerPosRef = useRef({ x: 0, y: 0, visible: false });
  const smoothedGameplayPosRef = useRef({ x: 0, y: 0, active: false });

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

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'n' || e.key === 'N') {
        e.preventDefault();
        onChangeModifiers({
          ...modifiers,
          previewNextStroke: !modifiers.previewNextStroke,
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modifiers, onChangeModifiers]);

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

  const activePenRef = useRef<PenConfig>(effectiveModifiers.penConfig);
  activePenRef.current = effectiveModifiers.penConfig;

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

      const metrics = computePolylineMetrics(stroke.points) as PolylineMetrics;
      const pauses: DetectedPause[] = detectStrokePauses(stroke.points, metrics);

      return {
        stroke,
        metrics,
        pauses,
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
      let mustAccelerate = false;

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
              effectiveT,
              activeAuto.pauses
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
                activePenRef.current
              );
            }

            st.playerProgress = Math.max(st.playerProgress, paceState.progress);

            if (effectiveT >= activeAuto.stroke.endTime || paceState.progress >= 0.992) {
              inkRef.current.endStroke();
              const lastPt =
                activeAuto.stroke.points[activeAuto.stroke.points.length - 1];
              registerOutcome(
                activeAuto.stroke.id,
                'perfect',
                langRef.current === 'es' ? 'Perfecto' : 'Perfect',
                'Auto',
                {
                  x: lastPt.x,
                  y: lastPt.y,
                }
              );
            }
          } else if (st.autoStrokeId) {
            inkRef.current.endStroke();
            st.autoStrokeId = null;
          }
        } else if (!isAuto) {
          // Manual Mode: Resolve expired strokes
          for (const item of strokesWithMetrics) {
            if (st.resolvedIds.has(item.stroke.id)) continue;
            if (effectiveT > item.windowEnd) {
              const lastPt = item.stroke.points[item.stroke.points.length - 1];
              if (st.activeId === item.stroke.id && st.playerProgress >= 0.72) {
                st.lateCount += 1;
                registerOutcome(
                  item.stroke.id,
                  'good',
                  langRef.current === 'es' ? 'Bien' : 'Good',
                  langRef.current === 'es' ? 'Justo a tiempo' : 'Just in time',
                  lastPt
                );
              } else {
                registerOutcome(
                  item.stroke.id,
                  'miss',
                  langRef.current === 'es' ? 'Fallo' : 'Miss',
                  langRef.current === 'es' ? 'Tarde' : 'Late',
                  lastPt
                );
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
              effectiveT,
              currentItem.pauses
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
          time: Math.max(0, nowT),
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

    const onVideo = hasVideoRef.current;
    const st = gameStateRef.current;
    const widthScale = modifiersRef.current.corridorWidthScale;
    const assistsOn = modifiersRef.current.assistsEnabled;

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

    const dimOverlay = resolveBgDimOverlay(
      levelFxEnabledRef.current ? level.bgDimZones : undefined,
      level.videoOpacity ?? 52,
      nowT,
      onVideo
    );

    if (onVideo) {
      // Clear canvas so the uncropped background video shows full-bleed, smoothly darkened/tinted by dim zones
      ctx.clearRect(0, 0, w, h);
      const effectiveDim = dimOverlay.alpha * (1 - videoOnlyFade);
      if (effectiveDim > 0.005) {
        ctx.fillStyle = `rgba(${dimOverlay.rgb}, ${effectiveDim.toFixed(3)})`;
        ctx.fillRect(0, 0, w, h);
      }
    } else {
      // Unified real tactile paper sheet filling the entire canvas playfield
      ctx.fillStyle = resolveLevelPaperHex(
        levelFxEnabledRef.current ? level.paperTint : 'default',
        isDesk
      );
      ctx.fillRect(0, 0, w, h);

      // Subtle cotton-paper dot grid
      ctx.fillStyle = isDesk ? 'rgba(23, 21, 19, 0.045)' : 'rgba(10, 10, 10, 0.035)';
      const dotStep = 24;
      for (let gx = dotStep / 2; gx < w; gx += dotStep) {
        for (let gy = dotStep / 2; gy < h; gy += dotStep) {
          ctx.fillRect(gx, gy, 1.25, 1.25);
        }
      }

      if (dimOverlay.alpha > 0.005) {
        ctx.fillStyle = `rgba(${dimOverlay.rgb}, ${dimOverlay.alpha.toFixed(3)})`;
        ctx.fillRect(0, 0, w, h);
      }

      if (isDesk) {
        // Delicate notebook margin hairline near top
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

    // Subtle ink-paper registration corner brackets & center hairlines
    ctx.save();
    ctx.strokeStyle = onVideo
      ? 'rgba(250, 248, 242, 0.13)'
      : isDesk
        ? 'rgba(23, 21, 19, 0.07)'
        : 'rgba(10, 10, 10, 0.06)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(box.x + box.size * 0.5, box.y);
    ctx.lineTo(box.x + box.size * 0.5, box.y + box.size);
    ctx.moveTo(box.x, box.y + box.size * 0.5);
    ctx.lineTo(box.x + box.size, box.y + box.size * 0.5);
    ctx.stroke();

    const bLen = 13;
    ctx.strokeStyle = onVideo ? 'rgba(250, 248, 242, 0.55)' : isDesk ? '#171513' : '#0A0A0A';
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

    const fgColor = onVideo ? '#FAF8F2' : isDesk ? '#171513' : '#0A0A0A';
    const fgMuted = onVideo ? 'rgba(250, 248, 242, 0.72)' : isDesk ? '#57524C' : '#525252';
    const paperFill = onVideo
      ? '#171513'
      : resolveLevelPaperHex(levelFxEnabledRef.current ? level.paperTint : 'default', isDesk);
    const warnColor = onVideo ? '#F59E0B' : isDesk ? '#9E2A2B' : '#0A0A0A';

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

    // Deliberate "Preview Next Stroke" ghost guide (always rendered behind active/preview stroke)
    const showNextGhost = Boolean(modifiersRef.current.previewNextStroke);
    let deliberateNextItem: (typeof strokesWithMetrics)[number] | undefined;
    let connectFromPt: { x: number; y: number } | null = null;
    let isSecondAhead = false;

    if (showNextGhost) {
      if (activeItem) {
        const idx = strokesWithMetrics.indexOf(activeItem);
        deliberateNextItem = strokesWithMetrics
          .slice(idx + 1)
          .find((item) => !st.resolvedIds.has(item.stroke.id));
        const pts = activeItem.stroke.points;
        connectFromPt = pts.length > 0 ? pts[pts.length - 1] : null;
        isSecondAhead = true;
      } else if (previewItem) {
        const idx = strokesWithMetrics.indexOf(previewItem);
        deliberateNextItem = strokesWithMetrics
          .slice(idx + 1)
          .find((item) => !st.resolvedIds.has(item.stroke.id));
        const pts = previewItem.stroke.points;
        connectFromPt = pts.length > 0 ? pts[pts.length - 1] : null;
        isSecondAhead = true;
      } else {
        deliberateNextItem = strokesWithMetrics.find(
          (item) => !st.resolvedIds.has(item.stroke.id) && item.windowStart > nowT
        );
      }
    }

    // Deliberate "Preview Next Stroke" overlay — unmistakable accent ink distinct from the active stroke
    const nextRgb = onVideo ? '251, 191, 36' : isDesk ? '158, 42, 43' : '185, 28, 28';
    const nextSolid = onVideo ? '#FBBF24' : isDesk ? '#9E2A2B' : '#B91C1C';
    const nextTextOnBadge = onVideo ? '#171513' : '#FAF8F2';
    let nextBadgeData: {
      x: number;
      y: number;
      waitSec: number;
      numLabel: string;
    } | null = null;

    if (deliberateNextItem && deliberateNextItem.stroke.points.length >= 2) {
      const nextPts = deliberateNextItem.stroke.points;
      const startPt = nextPts[0];
      const endPt = nextPts[nextPts.length - 1];
      const nsx = box.x + startPt.x * box.size;
      const nsy = box.y + startPt.y * box.size;
      const nex = box.x + endPt.x * box.size;
      const ney = box.y + endPt.y * box.size;
      const waitSec = Math.max(0, deliberateNextItem.windowStart - nowT);
      const nextCorridorPx = Math.max(
        18,
        deliberateNextItem.stroke.baseWidth * widthScale * 2 * box.size
      );

      nextBadgeData = {
        x: nsx,
        y: nsy,
        waitSec,
        numLabel: isSecondAhead ? '2' : '1',
      };

      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Clear transition arrow bridge from end of current/preview stroke to start of next stroke
      if (connectFromPt) {
        const fx = box.x + connectFromPt.x * box.size;
        const fy = box.y + connectFromPt.y * box.size;
        const jumpDist = Math.hypot(nsx - fx, nsy - fy);
        if (jumpDist > 22) {
          const bridgeAng = Math.atan2(nsy - fy, nsx - fx);
          ctx.strokeStyle = `rgba(${nextRgb}, 0.55)`;
          ctx.lineWidth = 2;
          ctx.setLineDash([6, 6]);
          ctx.beginPath();
          ctx.moveTo(fx, fy);
          ctx.lineTo(nsx, nsy);
          ctx.stroke();
          ctx.setLineDash([]);

          // Midpoint directional arrow so your hand immediately sees where to jump
          const mx = (fx + nsx) * 0.5;
          const my = (fy + nsy) * 0.5;
          drawChevron(ctx, mx, my, bridgeAng, 7, `rgba(${nextRgb}, 0.85)`);
        }
      }

      const traceNextPath = () => {
        ctx.beginPath();
        nextPts.forEach((p, i) => {
          const px = box.x + p.x * box.size;
          const py = box.y + p.y * box.size;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
      };

      // Full-width dashed outer corridor rim so width and shape are instantly obvious
      ctx.strokeStyle = `rgba(${nextRgb}, ${onVideo ? 0.58 : 0.48})`;
      ctx.lineWidth = nextCorridorPx + 2;
      ctx.setLineDash([10, 8]);
      traceNextPath();
      ctx.stroke();
      ctx.setLineDash([]);

      // Clean tinted wash inside the upcoming stroke corridor
      ctx.strokeStyle = `rgba(${nextRgb}, ${onVideo ? 0.16 : 0.11})`;
      ctx.lineWidth = Math.max(12, nextCorridorPx - 2);
      traceNextPath();
      ctx.stroke();

      // Strong dashed centerline in accent ink
      ctx.strokeStyle = `rgba(${nextRgb}, ${onVideo ? 0.92 : 0.82})`;
      ctx.lineWidth = 2.75;
      ctx.setLineDash([10, 6]);
      traceNextPath();
      ctx.stroke();
      ctx.setLineDash([]);

      // Animated direction chevrons along the entire upcoming stroke
      const flowShift = (nowMs * 0.00018) % 0.22;
      for (const baseFrac of [0.18, 0.48, 0.78]) {
        const frac = Math.min(0.94, baseFrac + flowShift);
        const p1 = getPointAtProgress(
          nextPts,
          deliberateNextItem.metrics,
          Math.max(0, frac - 0.025)
        );
        const p2 = getPointAtProgress(
          nextPts,
          deliberateNextItem.metrics,
          Math.min(1, frac + 0.025)
        );
        const dx = p2.x - p1.x;
        const dy = p2.y - p1.y;
        if (Math.hypot(dx, dy) > 0.002) {
          drawChevron(
            ctx,
            box.x + p1.x * box.size,
            box.y + p1.y * box.size,
            Math.atan2(dy, dx),
            6.5,
            `rgba(${nextRgb}, 0.9)`
          );
        }
      }

      // Pause indicators on the upcoming stroke
      for (const pauseNode of deliberateNextItem.pauses) {
        const px = box.x + pauseNode.x * box.size;
        const py = box.y + pauseNode.y * box.size;
        ctx.fillStyle = paperFill;
        ctx.strokeStyle = nextSolid;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(px, py, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Crisp square end marker so the finish point of the next stroke is unmistakable
      ctx.fillStyle = nextSolid;
      ctx.strokeStyle = paperFill;
      ctx.lineWidth = 1.5;
      ctx.fillRect(nex - 4.5, ney - 4.5, 9, 9);
      ctx.strokeRect(nex - 4.5, ney - 4.5, 9, 9);

      ctx.restore();
    }

    if (
      !deliberateNextItem &&
      farAnticipationItem &&
      farAnticipationItem.stroke.points.length >= 2
    ) {
      const pts = farAnticipationItem.stroke.points;
      const startPt = pts[0];
      const sx = box.x + startPt.x * box.size;
      const sy = box.y + startPt.y * box.size;
      const waitSec = Math.max(0, farAnticipationItem.windowStart - nowT);
      const ratio = Math.max(0, Math.min(1, (waitSec - 1.25) / 2.35));

      ctx.save();
      ctx.strokeStyle = onVideo ? 'rgba(250, 248, 242, 0.55)' : 'rgba(10, 10, 10, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(sx, sy, 14 + ratio * 24, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = onVideo ? 'rgba(250, 248, 242, 0.85)' : 'rgba(10, 10, 10, 0.65)';
      ctx.beginPath();
      ctx.arc(sx, sy, 4.5, 0, Math.PI * 2);
      ctx.fill();

      if (assistsOn) {
        const lookPt = pts[Math.min(pts.length - 1, 5)];
        const ldx = lookPt.x - startPt.x;
        const ldy = lookPt.y - startPt.y;
        if (Math.hypot(ldx, ldy) > 0.01) {
          const ang = Math.atan2(ldy, ldx);
          drawChevron(ctx, sx + Math.cos(ang) * 16, sy + Math.sin(ang) * 16, ang, 5.5, fgMuted);
        }
        ctx.fillStyle = fgMuted;
        ctx.font = '600 12px "DM Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(
          langRef.current === 'es'
            ? `Siguiente trazo en ${waitSec.toFixed(1)}s`
            : `Next stroke in ${waitSec.toFixed(1)}s`,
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
      ctx.strokeStyle = onVideo ? 'rgba(250, 248, 242, 0.16)' : 'rgba(218, 218, 218, 0.55)';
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
      ctx.strokeStyle = onVideo ? 'rgba(250, 248, 242, 0.62)' : 'rgba(115, 115, 115, 0.55)';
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

      // Preview pause indicators along upcoming stroke
      for (const pauseNode of previewItem.pauses) {
        const px = box.x + pauseNode.x * box.size;
        const py = box.y + pauseNode.y * box.size;
        ctx.fillStyle = paperFill;
        ctx.strokeStyle = fgColor;
        ctx.lineWidth = 1.75;
        ctx.beginPath();
        ctx.arc(px, py, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Start circle countdown
      const startPt = pts[0];
      const sx = box.x + startPt.x * box.size;
      const sy = box.y + startPt.y * box.size;
      const approachRatio = Math.max(0, Math.min(1, (previewItem.windowStart - nowT) / 1.25));

      ctx.fillStyle = fgColor;
      ctx.beginPath();
      ctx.arc(sx, sy, 6, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = fgColor;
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
          drawChevron(ctx, sx + Math.cos(ang) * 20, sy + Math.sin(ang) * 20, ang, 7, fgColor);
        }

        ctx.fillStyle = fgColor;
        ctx.font = '700 12px "DM Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(
          modifiersRef.current.drawFreePosition
            ? langRef.current === 'es'
              ? 'Dibuja la forma donde quieras'
              : 'Draw shape anywhere'
            : langRef.current === 'es'
              ? 'Prepárate aquí'
              : 'Get ready here',
          sx,
          Math.max(box.y + 18, sy - 24)
        );
      }
      ctx.restore();
    }

    if (activeItem && activeItem.stroke.points.length >= 2) {
      const { stroke, metrics, pauses } = activeItem;
      const pts = stroke.points;
      const corridorRadiusPx = stroke.baseWidth * widthScale * box.size;
      const corridorDiaPx = corridorRadiusPx * 2;
      const paceState = getStrokeStateAtTime(pts, metrics, nowT, pauses);

      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Soft ink-wash outer halo
      ctx.strokeStyle = onVideo
        ? mustAccelerate
          ? 'rgba(250, 248, 242, 0.24)'
          : 'rgba(0, 0, 0, 0.42)'
        : mustAccelerate
          ? 'rgba(10, 10, 10, 0.14)'
          : 'rgba(10, 10, 10, 0.045)';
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
      ctx.strokeStyle = onVideo
        ? mustAccelerate
          ? '#FAF8F2'
          : st.isPointerDown
            ? 'rgba(250, 248, 242, 0.9)'
            : 'rgba(250, 248, 242, 0.62)'
        : mustAccelerate
          ? '#0A0A0A'
          : st.isPointerDown
            ? '#737373'
            : '#A3A3A3';
      ctx.lineWidth = corridorDiaPx + (mustAccelerate ? 5 : 2);
      ctx.beginPath();
      pts.forEach((p, i) => {
        const px = box.x + p.x * box.size;
        const py = box.y + p.y * box.size;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();

      // Inner tolerant corridor fill (translucent frosted over video, warm wash on paper)
      ctx.strokeStyle = onVideo ? 'rgba(250, 248, 242, 0.16)' : isDesk ? '#EFECE2' : '#EFEFEF';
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
      ctx.strokeStyle = onVideo ? 'rgba(250, 248, 242, 0.68)' : '#B8B8B8';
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
              onVideo ? 'rgba(250, 248, 242, 0.78)' : '#666666'
            );
          }
        }
      }

      // Player completed progress along spine — styled to match the player's active brush/pen
      if (st.playerProgress > 0.01) {
        const pen = activePenRef.current;
        const totalLen = Math.max(1e-5, metrics.totalLength);
        const maxLen = st.playerProgress * metrics.totalLength;
        const fillWidth = Math.max(5, Math.min(17, pen.thicknessPx * 0.85));
        const capStyle: CanvasLineCap = pen.capStyle === 'plano' ? 'butt' : 'round';

        const traceSpinePath = () => {
          ctx.beginPath();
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
        };

        ctx.save();
        ctx.lineCap = capStyle;
        ctx.lineJoin = 'round';

        // Contrast rim when playing over darkened video so even black ink pops clearly
        if (onVideo) {
          ctx.strokeStyle = 'rgba(250, 248, 242, 0.58)';
          ctx.lineWidth = fillWidth + 3.5;
          traceSpinePath();
          ctx.stroke();
        }

        if (pen.colorMode === 'solido') {
          const { rgb, alpha } = resolvePenProgressColor(pen, st.playerProgress);
          ctx.strokeStyle = `rgba(${rgb}, ${alpha.toFixed(2)})`;
          ctx.lineWidth = fillWidth;
          traceSpinePath();
          ctx.stroke();
        } else {
          // Sample multi-color gradient / bicolor / rainbow smoothly segment-by-segment
          const samples: Array<{ x: number; y: number; frac: number }> = [
            {
              x: box.x + pts[0].x * box.size,
              y: box.y + pts[0].y * box.size,
              frac: 0,
            },
          ];
          for (let i = 1; i < pts.length; i++) {
            if (metrics.cumLengths[i] <= maxLen) {
              samples.push({
                x: box.x + pts[i].x * box.size,
                y: box.y + pts[i].y * box.size,
                frac: metrics.cumLengths[i] / totalLen,
              });
            } else {
              const pEnd = getPointAtProgress(pts, metrics, st.playerProgress);
              samples.push({
                x: box.x + pEnd.x * box.size,
                y: box.y + pEnd.y * box.size,
                frac: st.playerProgress,
              });
              break;
            }
          }
          ctx.lineWidth = fillWidth;
          for (let sIdx = 1; sIdx < samples.length; sIdx++) {
            const a = samples[sIdx - 1];
            const b = samples[sIdx];
            const { rgb, alpha } = resolvePenProgressColor(pen, (a.frac + b.frac) * 0.5);
            ctx.strokeStyle = `rgba(${rgb}, ${alpha.toFixed(2)})`;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }

        // Hollow / outlined nib aesthetic when selected in Brush Studio
        if (pen.outlineMode === 'hueco') {
          ctx.strokeStyle = paperFill;
          ctx.lineWidth = Math.max(2, fillWidth - Math.max(2, pen.outlineWidthPx * 1.4));
          traceSpinePath();
          ctx.stroke();
        }
        ctx.restore();

        // Player tip marker matched to pen color
        const tipColor = resolvePenProgressColor(pen, st.playerProgress);
        const playerPt = getPointAtProgress(pts, metrics, st.playerProgress);
        const ptx = box.x + playerPt.x * box.size;
        const pty = box.y + playerPt.y * box.size;
        if (onVideo) {
          ctx.fillStyle = '#FAF8F2';
          ctx.beginPath();
          ctx.arc(ptx, pty, 8.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = `rgba(${tipColor.rgb}, ${tipColor.alpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(ptx, pty, 6.5, 0, Math.PI * 2);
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
              fgColor
            );
          }
        }
      }

      // Detected Pause nodes along the stroke (clear ring + label + circular hold-progress arc)
      for (let pIdx = 0; pIdx < pauses.length; pIdx++) {
        const pauseNode = pauses[pIdx];
        const px = box.x + pauseNode.x * box.size;
        const py = box.y + pauseNode.y * box.size;
        const isCurrentPause = paceState.isWaiting && paceState.activePauseIndex === pIdx;
        const isCompletedPause = st.playerProgress > pauseNode.progress + 0.04;

        ctx.save();
        ctx.fillStyle = isCurrentPause ? warnColor : paperFill;
        ctx.strokeStyle = isCompletedPause ? fgMuted : fgColor;
        ctx.lineWidth = isCurrentPause ? 2.5 : 2;
        ctx.beginPath();
        ctx.arc(px, py, isCurrentPause ? 8.5 : 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        if (isCurrentPause) {
          ctx.strokeStyle = warnColor;
          ctx.lineWidth = 3.25;
          ctx.beginPath();
          ctx.arc(
            px,
            py,
            17,
            -Math.PI / 2,
            -Math.PI / 2 + paceState.pauseProgress * Math.PI * 2
          );
          ctx.stroke();
        }

        if (assistsOn) {
          ctx.fillStyle = isCurrentPause ? warnColor : fgMuted;
          ctx.font = isDesk
            ? '700 14px "Patrick Hand", "DM Sans", sans-serif'
            : '700 11px "DM Sans", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(
            langRef.current === 'es' ? 'Pausa' : 'Pause',
            px,
            Math.min(box.y + box.size - 10, py + 25)
          );
        }
        ctx.restore();
      }

      // Start & End anchors
      const startPt = pts[0];
      const endPt = pts[pts.length - 1];
      ctx.fillStyle = st.playerProgress > 0.05 ? fgMuted : fgColor;
      ctx.beginPath();
      ctx.arc(box.x + startPt.x * box.size, box.y + startPt.y * box.size, 8, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = fgColor;
      ctx.lineWidth = 2.5;
      ctx.fillStyle = paperFill;
      ctx.beginPath();
      ctx.arc(box.x + endPt.x * box.size, box.y + endPt.y * box.size, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Time-accurate song pace cursor
      const paceX = box.x + paceState.x * box.size;
      const paceY = box.y + paceState.y * box.size;

      if (paceState.isWaiting) {
        const pulse = 15 + Math.sin(nowMs * 0.014) * 3;
        ctx.strokeStyle = warnColor;
        ctx.lineWidth = 2.25;
        ctx.beginPath();
        ctx.arc(paceX, paceY, pulse, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.fillStyle = paceState.isWaiting ? warnColor : paperFill;
      ctx.strokeStyle = fgColor;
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
        ctx.strokeStyle = onVideo ? 'rgba(250, 248, 242, 0.34)' : 'rgba(10, 10, 10, 0.24)';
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
        ctx.strokeStyle = onVideo ? 'rgba(250, 248, 242, 0.55)' : 'rgba(10, 10, 10, 0.45)';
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
          statusLabel = langRef.current === 'es' ? '¡Acelera!' : 'Speed up!';
        } else if (paceState.isWaiting) {
          statusLabel =
            langRef.current === 'es' ? 'Mantén quieto · Pausa' : 'Hold still · Pause';
        } else if (st.playerProgress < 0.03) {
          statusLabel = modifiersRef.current.drawFreePosition
            ? langRef.current === 'es'
              ? '¡Dibuja la forma donde quieras!'
              : 'Draw shape anywhere!'
            : langRef.current === 'es'
              ? '¡Toca y sigue el trazo!'
              : 'Touch & follow the stroke!';
        }

        if (statusLabel) {
          ctx.fillStyle = paceState.isWaiting ? warnColor : fgColor;
          ctx.font = isDesk
            ? '700 22px "Caveat", "Plus Jakarta Sans", cursive'
            : '800 15px "Plus Jakarta Sans", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(statusLabel, box.x + box.size / 2, box.y + 28);
        }
      }

      ctx.restore();
    }

    // Draw the deliberate next-stroke start badge & label ON TOP so overlapping strokes never hide it
    if (nextBadgeData) {
      const { x: bx, y: by, waitSec, numLabel } = nextBadgeData;
      ctx.save();

      // Gentle approaching ring pulse when within 2.5 seconds
      if (waitSec <= 2.5) {
        const pulse = 0.5 + 0.5 * Math.sin(nowMs * 0.008);
        ctx.strokeStyle = `rgba(${nextRgb}, ${(0.28 + pulse * 0.36).toFixed(2)})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(bx, by, 15 + pulse * 8, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Solid accent start badge with contrasting ring
      ctx.fillStyle = nextSolid;
      ctx.strokeStyle = onVideo ? '#171513' : paperFill;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(bx, by, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = nextTextOnBadge;
      ctx.font = '800 12px "DM Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(numLabel, bx, by + 0.5);

      // High-contrast label with tight backing so it stays readable over any overlapping line
      ctx.textBaseline = 'alphabetic';
      ctx.font = '700 11px "DM Sans", sans-serif';
      const labelText =
        waitSec > 0.1
          ? langRef.current === 'es'
            ? `SIGUIENTE · ${waitSec.toFixed(1)}s`
            : `NEXT · ${waitSec.toFixed(1)}s`
          : langRef.current === 'es'
            ? 'SIGUIENTE'
            : 'NEXT';
      const textW = ctx.measureText(labelText).width;
      const ly = Math.max(box.y + 18, by - 19);
      ctx.fillStyle = onVideo ? 'rgba(23, 21, 19, 0.88)' : 'rgba(250, 248, 242, 0.94)';
      ctx.strokeStyle = `rgba(${nextRgb}, 0.6)`;
      ctx.lineWidth = 1;
      ctx.fillRect(bx - textW / 2 - 5, ly - 10, textW + 10, 14);
      ctx.strokeRect(bx - textW / 2 - 5, ly - 10, textW + 10, 14);

      ctx.fillStyle = nextSolid;
      ctx.fillText(labelText, bx, ly + 1);
      ctx.restore();
    }

    // Hit bursts, ink trail & custom pen cursor overlays
    fxRef.current.render(ctx, nowMs);
    inkRef.current.render(
      ctx,
      modifiersRef.current.inkTrailMode,
      nowMs,
      activePenRef.current,
      st.combo
    );
    if (pointerPosRef.current.visible && !modifiersRef.current.autoPlay) {
      renderPenCursor(
        ctx,
        pointerPosRef.current.x,
        pointerPosRef.current.y,
        activePenRef.current,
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
        ctx.fillStyle = onVideo
          ? `rgba(250, 248, 242, ${alpha.toFixed(2)})`
          : `rgba(10, 10, 10, ${alpha.toFixed(2)})`;
        ctx.font = isDesk
          ? '700 30px "Caveat", "Plus Jakarta Sans", cursive'
          : '800 22px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(st.feedback.text, 0, 0);
        if (st.feedback.subtext) {
          ctx.fillStyle = onVideo
            ? `rgba(220, 216, 206, ${alpha.toFixed(2)})`
            : `rgba(82, 82, 82, ${alpha.toFixed(2)})`;
          ctx.font = '500 12px "DM Sans", sans-serif';
          ctx.fillText(st.feedback.subtext, 0, 20);
        }
        ctx.restore();
      } else {
        st.feedback = null;
      }
    }

    ctx.restore();
  };

  const evaluatePointerAt = (clientX: number, clientY: number) => {
    if (modifiersRef.current.autoPlay) return;
    const canvas = canvasRef.current;
    const rawNowT = getGameplayNowT();
    if (!canvas || rawNowT === null || rawNowT < -0.35) return;

    const st = gameStateRef.current;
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
        registerOutcome(
          stroke.id,
          'perfect',
          langRef.current === 'es' ? 'Perfecto' : 'Perfect',
          undefined,
          fxPt
        );
      } else {
        const biasSubtext =
          signedDelta < -0.09
            ? langRef.current === 'es'
              ? 'Algo temprano'
              : 'Slightly early'
            : signedDelta > 0.09
              ? langRef.current === 'es'
                ? 'Justo a tiempo'
                : 'Just in time'
              : undefined;
        registerOutcome(
          stroke.id,
          'good',
          langRef.current === 'es' ? 'Bien' : 'Good',
          biasSubtext,
          fxPt
        );
      }
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (modifiersRef.current.autoPlay) return;
    const canvas = canvasRef.current;
    const rawNowT = getGameplayNowT();
    if (!canvas || rawNowT === null) return;
    canvas.setPointerCapture(e.pointerId);

    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    smoothedGameplayPosRef.current = { x, y, active: true };
    pointerPosRef.current = { x, y, visible: true };
    inkRef.current.startStroke(x, y, e.pressure || 0.5);

    const st = gameStateRef.current;
    st.isPointerDown = true;

    if (modifiersRef.current.drawFreePosition && rawNowT >= -0.35) {
      const effectiveT = rawNowT - (modifiersRef.current.audioOffsetMs || 0) / 1000;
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
    const rawX = e.clientX - rect.left;
    const rawY = e.clientY - rect.top;

    const stab = Math.max(0, Math.min(5, activePenRef.current.stabilizer));
    let evalX = rawX;
    let evalY = rawY;
    if (gameStateRef.current.isPointerDown && stab > 0 && smoothedGameplayPosRef.current.active) {
      const follow = Math.max(0.2, 1 - (stab / 5) * 0.76);
      evalX = smoothedGameplayPosRef.current.x + (rawX - smoothedGameplayPosRef.current.x) * follow;
      evalY = smoothedGameplayPosRef.current.y + (rawY - smoothedGameplayPosRef.current.y) * follow;
      smoothedGameplayPosRef.current.x = evalX;
      smoothedGameplayPosRef.current.y = evalY;
    } else {
      smoothedGameplayPosRef.current = { x: rawX, y: rawY, active: true };
    }

    pointerPosRef.current = { x: evalX, y: evalY, visible: true };

    if (!gameStateRef.current.isPointerDown) return;
    inkRef.current.addPoint(
      rawX,
      rawY,
      e.pressure || 0.5,
      performance.now(),
      activePenRef.current
    );
    evaluatePointerAt(rect.left + evalX, rect.top + evalY);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (canvas && canvas.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }
    inkRef.current.endStroke();
    smoothedGameplayPosRef.current.active = false;
    gameStateRef.current.isPointerDown = false;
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
    beginSilentLeadIn(engine);
  };

  const seekPlayerTo = (targetT: number) => {
    if (!modifiersRef.current.autoPlay || !botLockedRef.current) return;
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
      {/* Compact Mobile/Tablet HUD (hidden during active play when minimalPlayUi is enabled) */}
      {!(level.minimalPlayUi && (isPlaying || resumeCountdown !== null)) && (
      <header
        className={
          isDesk
            ? 'border-b border-[#0A0A0A]/12 bg-[#FAF9F6] px-3 py-2 pt-[calc(0.5rem+env(safe-area-inset-top))] sm:px-5 sm:py-3 sm:pt-3'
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
              className={`inline-flex h-10 items-center gap-1 border px-2.5 sm:px-3 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                isDesk
                  ? 'border-[#171513]/25 bg-[#FAF8F2] text-[#171513] hover:bg-[#F3EFE4]'
                  : 'rounded-md border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A] hover:bg-[#F5F5F5]'
              }`}
            >
              {isPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">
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
              className={`inline-flex h-10 items-center gap-1 border px-2.5 text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                isDesk ? '' : 'rounded-md'
              } ${
                modifiers.assistsEnabled
                  ? isDesk
                    ? 'border-[#171513] bg-[#FAF8F2] text-[#171513]'
                    : 'border-[#0A0A0A] bg-[#FFFFFF] text-[#0A0A0A]'
                  : isDesk
                    ? 'border-[#E5E0D4] bg-[#F3EFE4] text-[#737373]'
                    : 'border-[#D4D4D4] bg-[#FAFAFA] text-[#737373]'
              }`}
            >
              {modifiers.assistsEnabled ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">
                {modifiers.assistsEnabled ? tr('Assists', 'Ayudas') : tr('No assists', 'Sin ayudas')}
              </span>
            </button>

            <button
              type="button"
              onClick={() =>
                onChangeModifiers({
                  ...modifiers,
                  previewNextStroke: !modifiers.previewNextStroke,
                })
              }
              title={tr(
                'Deliberately show the upcoming stroke (shortcut: N)',
                'Ver deliberadamente el siguiente trazo (atajo: N)'
              )}
              aria-pressed={modifiers.previewNextStroke}
              aria-label={tr('Preview next stroke', 'Ver siguiente trazo')}
              className={`inline-flex h-10 items-center gap-1 border px-2.5 text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                isDesk ? '' : 'rounded-md'
              } ${
                modifiers.previewNextStroke
                  ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                  : isDesk
                    ? 'border-[#171513]/25 bg-[#FAF8F2] text-[#57524C] hover:text-[#171513]'
                    : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#525252] hover:text-[#0A0A0A]'
              }`}
            >
              <Route className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">
                {tr('Next', 'Sig.')}
              </span>
            </button>

            <button
              type="button"
              disabled={botLocked && (isPlaying || isPaused)}
              title={
                botLocked && (isPlaying || isPaused)
                  ? tr('Bot stays active until a new game', 'El bot no se puede desactivar hasta nueva partida')
                  : tr('Toggle auto-play bot', 'Activar/desactivar bot automático')
              }
              onClick={() => {
                if (botLocked && (isPlaying || isPaused)) return;
                onChangeModifiers({ ...modifiers, autoPlay: !modifiers.autoPlay });
              }}
              className={`inline-flex h-10 items-center gap-1 border px-2.5 text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                botLocked && (isPlaying || isPaused) ? 'cursor-not-allowed opacity-80' : 'cursor-pointer'
              } ${
                isDesk ? '' : 'rounded-md'
              } ${
                modifiers.autoPlay
                  ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                  : isDesk
                    ? 'border-[#171513]/25 bg-[#FAF8F2] text-[#57524C] hover:text-[#171513]'
                    : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#525252] hover:text-[#0A0A0A]'
              }`}
            >
              <Bot className="h-3.5 w-3.5" />
              <span>{botLocked && (isPlaying || isPaused) ? tr('Bot (lock)', 'Bot (fijo)') : 'Auto'}</span>
            </button>

            {hasLevelBrushExperience && (
              <button
                type="button"
                onClick={() => setUseSuggestedPen((prev) => !prev)}
                title={
                  level.suggestedPenLabel
                    ? `${tr('Play with level brush & effects', 'Jugar con pincel y efectos del nivel')}: ${level.suggestedPenLabel}`
                    : tr('Play with level brush, mid-song changes & video breaks', 'Jugar con pincel, cambios y tramos de vídeo del nivel')
                }
                aria-pressed={useSuggestedPen}
                className={`inline-flex h-10 items-center gap-1.5 border px-2.5 text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  isDesk ? '' : 'rounded-md'
                } ${
                  useSuggestedPen
                    ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                    : isDesk
                      ? 'border-[#171513]/25 bg-[#FAF8F2] text-[#171513] hover:bg-[#F3EFE4]'
                      : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A] hover:bg-[#F5F5F5]'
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
                <span className="hidden md:inline max-w-[125px] truncate">
                  {useSuggestedPen
                    ? level.suggestedPenLabel || tr('Level brush ON', 'Pincel nivel ON')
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
                className={`inline-flex h-10 items-center gap-1 border px-2.5 text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  isDesk ? '' : 'rounded-md'
                } ${
                  levelFxEnabled
                    ? isDesk
                      ? 'border-[#171513]/35 bg-[#FAF8F2] text-[#171513]'
                      : 'border-[#0A0A0A]/40 bg-[#FFFFFF] text-[#0A0A0A]'
                    : isDesk
                      ? 'border-[#E5E0D4] bg-[#F3EFE4] text-[#737373]'
                      : 'border-[#D4D4D4] bg-[#FAFAFA] text-[#737373]'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span className="hidden lg:inline">FX</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-3 sm:gap-5 font-mono text-xs sm:text-sm tabular-nums">
            <div>
              <span className="hidden sm:inline mr-1.5 text-xs font-sans text-[#525252]">
                {tr('Score', 'Puntos')}
              </span>
              <strong className="text-[#0A0A0A]">{hud.score}</strong>
            </div>
            <div>
              <span className="hidden sm:inline mr-1.5 text-xs font-sans text-[#525252]">
                {tr('Combo', 'Combo')}
              </span>
              <strong className="text-[#0A0A0A]">{hud.combo}x</strong>
            </div>
            <div>
              <span className="hidden sm:inline mr-1.5 text-xs font-sans text-[#525252]">
                {tr('Accuracy', 'Precisión')}
              </span>
              <strong className="text-[#0A0A0A]">{hud.accuracy}%</strong>
            </div>
          </div>
        </div>

        <div
          className={`mt-2 flex items-center gap-2.5 select-none group py-1.5 ${
            modifiers.autoPlay && botLocked ? 'cursor-pointer touch-none' : 'cursor-default'
          }`}
          onPointerDown={(e) => {
            if (!modifiers.autoPlay || !botLocked) return;
            e.stopPropagation();
            const el = e.currentTarget;
            try {
              el.setPointerCapture(e.pointerId);
            } catch {}
            const rect = el.getBoundingClientRect();
            const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
            const pct = x / rect.width;
            seekPlayerTo(pct * (hud.duration || level.duration));
          }}
          onPointerMove={(e) => {
            if (!modifiers.autoPlay || !botLocked || e.buttons === 0) return;
            e.stopPropagation();
            const el = e.currentTarget;
            const rect = el.getBoundingClientRect();
            const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
            const pct = x / rect.width;
            seekPlayerTo(pct * (hud.duration || level.duration));
          }}
          onPointerUp={(e) => {
            if (!modifiers.autoPlay || !botLocked) return;
            e.stopPropagation();
            const el = e.currentTarget;
            try {
              el.releasePointerCapture(e.pointerId);
            } catch {}
          }}
          title={
            modifiers.autoPlay && botLocked
              ? tr('Click or drag to seek (Bot mode)', 'Haz clic o arrastra para adelantar/retroceder (modo Bot)')
              : tr('Progress bar (seeking enabled in Bot mode only)', 'Barra de progreso (adelantar/retroceder solo en modo Bot)')
          }
        >
          {modifiers.autoPlay && botLocked && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                seekPlayerTo(hud.time - 5);
              }}
              className={`border px-1.5 py-0.5 font-mono text-[10px] shrink-0 cursor-pointer ${
                isDesk
                  ? 'border-[#171513]/25 bg-[#FAF8F2] text-[#171513] hover:bg-[#F3EFE4]'
                  : 'rounded border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A] hover:bg-[#F5F5F5]'
              }`}
              title={tr('Back 5 seconds', 'Retroceder 5 segundos')}
            >
              -5s
            </button>
          )}
          <div className={`h-2 flex-1 bg-[#E5E5E5] relative rounded-sm overflow-hidden ${modifiers.autoPlay && botLocked ? 'group-hover:bg-[#D4D4D4] transition-colors' : ''}`}>
            <div className="h-full bg-[#0A0A0A]" style={{ width: `${progressPct}%` }} />
          </div>
          {modifiers.autoPlay && botLocked && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                seekPlayerTo(hud.time + 5);
              }}
              className={`border px-1.5 py-0.5 font-mono text-[10px] shrink-0 cursor-pointer ${
                isDesk
                  ? 'border-[#171513]/25 bg-[#FAF8F2] text-[#171513] hover:bg-[#F3EFE4]'
                  : 'rounded border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A] hover:bg-[#F5F5F5]'
              }`}
              title={tr('Forward 5 seconds', 'Avanzar 5 segundos')}
            >
              +5s
            </button>
          )}
          {modifiers.survivalMode === 'life' && !modifiers.autoPlay && (
            <div className="flex items-center gap-1.5">
              <div
                className={`h-1.5 w-16 sm:w-24 border ${
                  isDesk ? 'border-[#171513]/25 bg-[#FAF8F2]' : 'border-[#D4D4D4] bg-[#FFFFFF]'
                }`}
              >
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
              {tr('Sudden Death', 'Muerte súbita')}
            </span>
          )}
          <span className="font-mono text-[11px] tabular-nums text-[#525252]">
            {modifiers.autoPlay ? 'AUTO · ' : ''}
            {modifiers.playbackRate !== 1 ? `${modifiers.playbackRate}x · ` : ''}
            {formatTime(hud.time, false)} / {formatTime(hud.duration, false)}
          </span>
        </div>
      </header>
      )}

      {/* Play Arena */}
      <div className={`relative flex-1 overflow-hidden ${videoUrl ? 'bg-[#0E0D0C]' : ''}`}>
        {level.minimalPlayUi && (isPlaying || resumeCountdown !== null) && (
          <div className="absolute left-3 top-[calc(0.75rem+env(safe-area-inset-top))] z-30 flex items-center gap-1.5">
            <button
              type="button"
              onClick={togglePause}
              aria-label={tr('Pause', 'Pausa')}
              className={`inline-flex h-10 items-center gap-1.5 border px-3 text-xs font-medium cursor-pointer shadow-sm ${
                videoUrl
                  ? 'border-[#FAF8F2]/35 bg-[#171513]/75 text-[#FAF8F2] hover:bg-[#171513]/90'
                  : isDesk
                    ? 'border-[#171513]/30 bg-[#FAF8F2]/90 text-[#171513] hover:bg-[#F3EFE4]'
                    : 'rounded-md border-[#D4D4D4] bg-[#FFFFFF]/90 text-[#0A0A0A] hover:bg-[#F5F5F5]'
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
                className={`inline-flex h-10 items-center gap-1.5 border px-2.5 text-[11px] font-medium cursor-pointer shadow-sm ${
                  useSuggestedPen
                    ? 'border-[#0A0A0A] bg-[#0A0A0A]/90 text-[#FFFFFF]'
                    : videoUrl
                      ? 'border-[#FAF8F2]/30 bg-[#171513]/65 text-[#FAF8F2]'
                      : isDesk
                        ? 'border-[#171513]/25 bg-[#FAF8F2]/90 text-[#171513]'
                        : 'rounded-md border-[#D4D4D4] bg-[#FFFFFF]/90 text-[#0A0A0A]'
                }`}
              >
                <PenTool className="h-3 w-3" />
                <span className="hidden sm:inline">{tr('Level brush', 'Pincel del nivel')}</span>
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
                  ? 'w-full max-w-lg py-2 text-left'
                  : 'sumi-sheet w-full max-w-lg border border-[#E5E5E5] bg-[#FFFFFF] p-5 sm:p-8 text-center'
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
                          'Adjust modifiers, speed, offset, or assists before continuing.',
                          'Ajusta modificadores, velocidad, desfase o ayudas antes de continuar.'
                        )
                      : tr(
                          'Follow the stroke and real rhythm inside the corridor. Respect pauses and accelerate if behind.',
                          'Sigue el trazo y el ritmo real dentro del pasillo. Respeta las pausas y acelera si te atrasas.'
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
                        onToggle: () =>
                          onChangeModifiers({
                            ...modifiers,
                            assistsEnabled: !modifiers.assistsEnabled,
                          }),
                      },
                      {
                        label: botLocked && (isPlaying || isPaused)
                          ? tr('Auto mode (locked this run)', 'Modo automático (fijo en esta partida)')
                          : tr('Auto mode', 'Modo automático'),
                        active: modifiers.autoPlay,
                        onToggle: () => {
                          if (botLocked && (isPlaying || isPaused)) return;
                          onChangeModifiers({ ...modifiers, autoPlay: !modifiers.autoPlay });
                        },
                      },
                      ...(hasLevelBrushExperience
                        ? [
                            {
                              label: tr('Level brush & effects', 'Pincel y efectos del nivel'),
                              active: useSuggestedPen,
                              onToggle: () => setUseSuggestedPen((prev) => !prev),
                            },
                          ]
                        : []),
                      {
                        label: tr('Touch haptics', 'Vibración táctil'),
                        active: modifiers.hapticsEnabled,
                        onToggle: () =>
                          onChangeModifiers({
                            ...modifiers,
                            hapticsEnabled: !modifiers.hapticsEnabled,
                          }),
                      },
                      {
                        label: tr('Draw anywhere (Match shape)', 'Dibujar donde sea (Igualar forma)'),
                        active: modifiers.drawFreePosition,
                        onToggle: () =>
                          onChangeModifiers({
                            ...modifiers,
                            drawFreePosition: !modifiers.drawFreePosition,
                          }),
                      },
                      {
                        label: tr('Preview next stroke (N)', 'Ver siguiente trazo (N)'),
                        active: modifiers.previewNextStroke,
                        onToggle: () =>
                          onChangeModifiers({
                            ...modifiers,
                            previewNextStroke: !modifiers.previewNextStroke,
                          }),
                      },
                    ].map(({ label, active, onToggle }) => (
                      <button
                        key={label}
                        type="button"
                        onClick={onToggle}
                        className="flex w-full items-center justify-between gap-3 py-2 text-left cursor-pointer hover:bg-[#171513]/[0.03]"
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
                        {tr('Draw corridor', 'Pasillo de trazo')}
                      </span>
                      <div className="flex flex-wrap items-center gap-1">
                        {WIDTH_MODS.map((m) => (
                          <InkChoiceButton
                            key={m.value}
                            active={modifiers.corridorWidthScale === m.value}
                            onClick={() =>
                              onChangeModifiers({ ...modifiers, corridorWidthScale: m.value })
                            }
                            className="font-mono text-xs"
                          >
                            {m.label}
                          </InkChoiceButton>
                        ))}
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
                      disabled={botLocked && (isPlaying || isPaused)}
                      onClick={() => {
                        if (botLocked && (isPlaying || isPaused)) return;
                        onChangeModifiers({ ...modifiers, autoPlay: !modifiers.autoPlay });
                      }}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-md border px-3 py-2 text-xs font-medium whitespace-nowrap transition-colors ${
                        botLocked && (isPlaying || isPaused) ? 'cursor-not-allowed opacity-75' : 'cursor-pointer'
                      } ${
                        modifiers.autoPlay
                          ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                          : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#525252]'
                      }`}
                    >
                      <Bot className="h-3.5 w-3.5" />
                      <span>
                        {botLocked && (isPlaying || isPaused)
                          ? tr('Auto (locked)', 'Auto (fijo)')
                          : modifiers.autoPlay
                            ? tr('Auto Mode: Yes', 'Modo automático: Sí')
                            : tr('Auto Mode: No', 'Modo automático: No')}
                      </span>
                    </button>

                    {hasLevelBrushExperience && (
                      <button
                        type="button"
                        onClick={() => setUseSuggestedPen((prev) => !prev)}
                        aria-pressed={useSuggestedPen}
                        className={`inline-flex items-center justify-center gap-1.5 rounded-md border px-3 py-2 text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                          useSuggestedPen
                            ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                            : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#525252]'
                        }`}
                      >
                        <PenTool className="h-3.5 w-3.5" />
                        <span>
                          {useSuggestedPen
                            ? tr('Level brush: On', 'Pincel nivel: Sí')
                            : tr('Level brush: Off', 'Pincel nivel: No')}
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        onChangeModifiers({ ...modifiers, hapticsEnabled: !modifiers.hapticsEnabled })
                      }
                      className="inline-flex items-center justify-center gap-1.5 rounded-md border border-[#D4D4D4] bg-[#FFFFFF] px-3 py-2 text-xs font-medium text-[#0A0A0A] whitespace-nowrap cursor-pointer hover:bg-[#F5F5F5]"
                    >
                      <Smartphone className="h-3.5 w-3.5" />
                      <span>
                        {modifiers.hapticsEnabled
                          ? tr('Haptics: Yes', 'Vibración: Sí')
                          : tr('Haptics: No', 'Vibración: No')}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        onChangeModifiers({
                          ...modifiers,
                          drawFreePosition: !modifiers.drawFreePosition,
                        })
                      }
                      title={tr(
                        'Draw the shown shape from anywhere on the canvas',
                        'Dibuja la forma mostrada desde cualquier punto del lienzo'
                      )}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-md border px-3 py-2 text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                        modifiers.drawFreePosition
                          ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                          : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#525252]'
                      }`}
                    >
                      <Move className="h-3.5 w-3.5" />
                      <span>
                        {modifiers.drawFreePosition
                          ? tr('Draw Anywhere: Yes', 'Dibujar donde sea: Sí')
                          : tr('Draw Anywhere: No', 'Dibujar donde sea: No')}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        onChangeModifiers({
                          ...modifiers,
                          previewNextStroke: !modifiers.previewNextStroke,
                        })
                      }
                      title={tr(
                        'Show a subtle guide of the next stroke (shortcut: N)',
                        'Muestra una guía suave del siguiente trazo (atajo: N)'
                      )}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-md border px-3 py-2 text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                        modifiers.previewNextStroke
                          ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                          : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#525252]'
                      }`}
                    >
                      <Route className="h-3.5 w-3.5" />
                      <span>
                        {modifiers.previewNextStroke
                          ? tr('Next Stroke: Yes', 'Siguiente trazo: Sí')
                          : tr('Next Stroke: No', 'Siguiente trazo: No')}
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

                  {/* Corridor Width Modifier Selector */}
                  <div className="mt-4">
                    <span className="block text-xs font-semibold text-[#0A0A0A]">
                      {tr('Corridor Width', 'Ancho del pasillo')}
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
                    videoRef.current?.pause();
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
            theme={theme}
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
