import { useEffect, useRef } from 'react';
import type {
  BgDimZone,
  LevelAmbientEffect,
  LevelPaperTint,
  PenChangeZone,
  PenConfig,
  VideoOnlyZone,
} from '../types/game';

export const PAPER_TINT_OPTIONS: Array<{
  id: LevelPaperTint;
  en: string;
  es: string;
  deskHex: string;
  classicHex: string;
}> = [
  { id: 'default', en: 'Default', es: 'Base', deskHex: '#FAF8F2', classicHex: '#FFFFFF' },
  { id: 'warm', en: 'Warm Cream', es: 'Crema', deskHex: '#F6EEDC', classicHex: '#FAF5E8' },
  { id: 'washi', en: 'Washi Stone', es: 'Washi', deskHex: '#EFECE4', classicHex: '#F3F1EC' },
  { id: 'aged', en: 'Parchment', es: 'Pergamino', deskHex: '#EBE1CA', classicHex: '#F2E9D6' },
  { id: 'slate', en: 'Cool Paper', es: 'Papel frío', deskHex: '#EDF0F4', classicHex: '#F2F4F7' },
];

export const AMBIENT_EFFECT_OPTIONS: Array<{
  id: LevelAmbientEffect;
  en: string;
  es: string;
}> = [
  { id: 'none', en: 'None', es: 'Ninguno' },
  { id: 'ink-dust', en: 'Ink Dust', es: 'Polvo de tinta' },
  { id: 'petals', en: 'Petals', es: 'Pétalos' },
  { id: 'rain', en: 'Fine Rain', es: 'Lluvia suave' },
  { id: 'embers', en: 'Warm Embers', es: 'Chispas ámbar' },
];

export function resolveLevelPaperHex(
  tint: LevelPaperTint | undefined,
  isDesk: boolean
): string {
  const found = PAPER_TINT_OPTIONS.find((opt) => opt.id === tint);
  if (!found) return isDesk ? '#FAF8F2' : '#FFFFFF';
  return isDesk ? found.deskHex : found.classicHex;
}

export function localizeAmbientEffect(
  effect: LevelAmbientEffect | undefined,
  lang: 'en' | 'es'
): string {
  const found = AMBIENT_EFFECT_OPTIONS.find((opt) => opt.id === effect);
  if (!found || found.id === 'none') return '';
  return lang === 'es' ? found.es : found.en;
}

export const DIM_COLOR_PRESETS: Array<{ hex: string; en: string; es: string }> = [
  { hex: '#0A0908', en: 'Ink Black', es: 'Negro tinta' },
  { hex: '#2A1F1A', en: 'Dark Sepia', es: 'Sepia oscuro' },
  { hex: '#1B263B', en: 'Indigo', es: 'Índigo' },
  { hex: '#4A1215', en: 'Deep Vermilion', es: 'Bermellón' },
  { hex: '#1E2E26', en: 'Pine Green', es: 'Verde pino' },
  { hex: '#FAF8F2', en: 'Warm Light', es: 'Papel claro' },
];

function hexToRgbTuple(hex?: string): [number, number, number] {
  const clean = typeof hex === 'string' && /^#[0-9a-fA-F]{6}$/.test(hex) ? hex : '#0A0908';
  const r = parseInt(clean.slice(1, 3), 16);
  const g = parseInt(clean.slice(3, 5), 16);
  const b = parseInt(clean.slice(5, 7), 16);
  return [r, g, b];
}

export function resolveBgDimOverlay(
  zones: BgDimZone[] | undefined,
  baseVideoOpacity: number,
  timeSec: number,
  onVideo: boolean
): { alpha: number; rgb: string } {
  const vis = Math.max(15, Math.min(85, baseVideoOpacity || 52));
  const baseAlpha = onVideo
    ? Math.max(0.14, Math.min(0.72, 0.78 - (vis / 100) * 0.68))
    : 0;
  const baseRgb: [number, number, number] = [10, 9, 8];

  if (!zones || zones.length === 0) {
    return { alpha: baseAlpha, rgb: `${baseRgb[0]}, ${baseRgb[1]}, ${baseRgb[2]}` };
  }

  const FADE_SEC = 0.25;
  let maxBlend = 0;
  let targetDimAlpha = baseAlpha;
  let targetRgb: [number, number, number] = baseRgb;

  for (const z of zones) {
    const start = Math.min(z.startTime, z.endTime);
    const end = Math.max(z.startTime, z.endTime);
    if (end <= start) continue;
    const clampedDim = Math.max(0, Math.min(90, z.dim)) / 100;
    const zoneAlpha = onVideo ? clampedDim : clampedDim * 0.55;

    let blend = 0;
    if (timeSec >= start && timeSec <= end) {
      blend = 1;
    } else if (timeSec >= start - FADE_SEC && timeSec < start) {
      blend = (timeSec - (start - FADE_SEC)) / FADE_SEC;
    } else if (timeSec > end && timeSec <= end + FADE_SEC) {
      blend = (end + FADE_SEC - timeSec) / FADE_SEC;
    }

    if (blend > 0) {
      const smooth = blend * blend * (3 - 2 * blend);
      if (smooth > maxBlend) {
        maxBlend = smooth;
        targetDimAlpha = zoneAlpha;
        targetRgb = hexToRgbTuple(z.color);
      }
    }
  }

  if (maxBlend <= 0) {
    return { alpha: baseAlpha, rgb: `${baseRgb[0]}, ${baseRgb[1]}, ${baseRgb[2]}` };
  }

  const alpha = baseAlpha + (targetDimAlpha - baseAlpha) * maxBlend;
  const r = Math.round(baseRgb[0] + (targetRgb[0] - baseRgb[0]) * maxBlend);
  const g = Math.round(baseRgb[1] + (targetRgb[1] - baseRgb[1]) * maxBlend);
  const b = Math.round(baseRgb[2] + (targetRgb[2] - baseRgb[2]) * maxBlend);
  return { alpha, rgb: `${r}, ${g}, ${b}` };
}

export function resolveBgDimAlpha(
  zones: BgDimZone[] | undefined,
  baseVideoOpacity: number,
  timeSec: number,
  onVideo: boolean
): number {
  return resolveBgDimOverlay(zones, baseVideoOpacity, timeSec, onVideo).alpha;
}

export function resolveActiveLevelPen(
  baseSuggestedPen: PenConfig | undefined,
  penChangeZones: PenChangeZone[] | undefined,
  timeSec: number,
  fallbackPen: PenConfig
): { pen: PenConfig; label?: string } {
  let chosen: PenConfig = baseSuggestedPen ?? fallbackPen;
  let label: string | undefined;

  if (penChangeZones && penChangeZones.length > 0) {
    let bestTime = -Infinity;
    for (const z of penChangeZones) {
      if (z.time <= timeSec && z.time >= bestTime) {
        bestTime = z.time;
        chosen = z.pen;
        label = z.label;
      }
    }
  }

  return { pen: chosen, label };
}

export function resolveVideoOnlyFade(
  zones: VideoOnlyZone[] | undefined,
  timeSec: number
): number {
  if (!zones || zones.length === 0) return 0;
  const FADE_SEC = 0.3;
  let maxFade = 0;
  for (const z of zones) {
    const start = Math.min(z.startTime, z.endTime);
    const end = Math.max(z.startTime, z.endTime);
    if (end <= start) continue;
    let blend = 0;
    if (timeSec >= start && timeSec <= end) {
      blend = 1;
    } else if (timeSec >= start - FADE_SEC && timeSec < start) {
      blend = (timeSec - (start - FADE_SEC)) / FADE_SEC;
    } else if (timeSec > end && timeSec <= end + FADE_SEC) {
      blend = (end + FADE_SEC - timeSec) / FADE_SEC;
    }
    if (blend > 0) {
      const smooth = blend * blend * (3 - 2 * blend);
      if (smooth > maxFade) maxFade = smooth;
    }
  }
  return maxFade;
}

interface AmbientParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  phase: number;
  alpha: number;
  rot: number;
  vrot: number;
}

interface LevelAmbientOverlayProps {
  effect?: LevelAmbientEffect;
  intensity?: number; // 10..80
  vignette?: boolean;
  beatPulse?: boolean;
  bpm?: number;
  onVideo?: boolean;
  isPlaying?: boolean;
  enabled?: boolean;
}

export function LevelAmbientOverlay({
  effect = 'none',
  intensity = 35,
  vignette = false,
  beatPulse = false,
  bpm = 120,
  onVideo = false,
  isPlaying = false,
  enabled = true,
}: LevelAmbientOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;

  const hasAny =
    enabled && (effect !== 'none' || Boolean(vignette) || Boolean(beatPulse));

  useEffect(() => {
    if (!hasAny) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const clampedInt = Math.max(10, Math.min(80, intensity || 35)) / 100;
    const count =
      effect === 'none'
        ? 0
        : effect === 'rain'
          ? Math.round(16 + clampedInt * 26)
          : Math.round(10 + clampedInt * 18);

    const particles: AmbientParticle[] = Array.from({ length: count }, (_, i) => {
      const seed = (i * 9301 + 49297) % 233280;
      const r1 = seed / 233280;
      const r2 = ((seed * 7 + 12345) % 233280) / 233280;
      const r3 = ((seed * 13 + 7717) % 233280) / 233280;
      return {
        x: r1,
        y: r2,
        vx:
          effect === 'rain'
            ? -0.06
            : effect === 'petals'
              ? 0.015 + r3 * 0.02
              : (r3 - 0.5) * 0.014,
        vy:
          effect === 'embers'
            ? -(0.025 + r3 * 0.03)
            : effect === 'rain'
              ? 0.34 + r3 * 0.16
              : effect === 'petals'
                ? 0.035 + r3 * 0.03
                : 0.01 + r3 * 0.015,
        size:
          effect === 'rain'
            ? 12 + r3 * 12
            : effect === 'petals'
              ? 3.2 + r3 * 3.5
              : 1.4 + r3 * 2.2,
        phase: r1 * Math.PI * 2,
        alpha: 0.25 + r2 * 0.55,
        rot: r2 * Math.PI * 2,
        vrot: (r3 - 0.5) * 1.4,
      };
    });

    let rafId = 0;
    let lastMs = performance.now();
    let elapsedSec = 0;
    const safeBpm = Math.max(40, Math.min(240, bpm || 120));

    const draw = (nowMs: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastMs) / 1000));
      lastMs = nowMs;
      if (!prefersReduced) {
        elapsedSec += dt;
      }

      const rect = canvas.getBoundingClientRect();
      const w = Math.max(1, Math.floor(rect.width));
      const h = Math.max(1, Math.floor(rect.height));
      const dpr = Math.min(1.5, window.devicePixelRatio || 1);
      if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      // Soft edge vignette for gentle depth without darkening the play center
      if (vignette) {
        const outerR = Math.hypot(w, h) * 0.56;
        const innerR = Math.min(w, h) * 0.28;
        const grad = ctx.createRadialGradient(w * 0.5, h * 0.5, innerR, w * 0.5, h * 0.5, outerR);
        grad.addColorStop(0, 'rgba(0, 0, 0, 0)');
        grad.addColorStop(
          1,
          onVideo
            ? `rgba(10, 9, 8, ${(0.22 + clampedInt * 0.24).toFixed(3)})`
            : `rgba(23, 21, 19, ${(0.06 + clampedInt * 0.14).toFixed(3)})`
        );
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
      }

      // Ultra-subtle BPM breathing border tint
      if (beatPulse && isPlayingRef.current && !prefersReduced) {
        const beatPhase = (elapsedSec * safeBpm) / 60;
        const frac = beatPhase - Math.floor(beatPhase);
        const pulse = Math.pow(1 - frac, 3.2);
        const pulseAlpha = pulse * (0.03 + clampedInt * 0.065);
        ctx.strokeStyle = onVideo
          ? `rgba(250, 248, 242, ${(pulseAlpha * 1.6).toFixed(3)})`
          : `rgba(185, 28, 28, ${(pulseAlpha * 1.35).toFixed(3)})`;
        ctx.lineWidth = 4 + pulse * 6;
        ctx.strokeRect(2, 2, w - 4, h - 4);
      }

      // Subtle atmospheric particles capped so gameplay stays crisp
      if (effect !== 'none' && particles.length > 0) {
        const maxAlphaScale = onVideo ? 0.34 * (0.5 + clampedInt) : 0.28 * (0.45 + clampedInt);
        for (const p of particles) {
          if (!prefersReduced) {
            p.x += p.vx * dt + (effect === 'petals' ? Math.sin(elapsedSec * 1.1 + p.phase) * 0.012 * dt : 0);
            p.y += p.vy * dt;
            p.rot += p.vrot * dt;
            if (p.y > 1.06) {
              p.y = -0.06;
              p.x = (p.x + 0.37) % 1;
            } else if (p.y < -0.08) {
              p.y = 1.05;
              p.x = (p.x + 0.61) % 1;
            }
            if (p.x > 1.05) p.x = -0.04;
            if (p.x < -0.05) p.x = 1.04;
          }

          const px = p.x * w;
          const py = p.y * h;
          const a = Math.min(0.42, p.alpha * maxAlphaScale);

          if (effect === 'ink-dust') {
            ctx.fillStyle = onVideo
              ? `rgba(250, 248, 242, ${a.toFixed(3)})`
              : `rgba(23, 21, 19, ${a.toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(px, py, p.size, 0, Math.PI * 2);
            ctx.fill();
          } else if (effect === 'petals') {
            ctx.save();
            ctx.translate(px, py);
            ctx.rotate(p.rot);
            ctx.fillStyle = onVideo
              ? `rgba(244, 196, 206, ${(a * 1.15).toFixed(3)})`
              : `rgba(185, 65, 86, ${(a * 0.92).toFixed(3)})`;
            ctx.beginPath();
            ctx.ellipse(0, 0, p.size * 1.35, p.size * 0.72, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          } else if (effect === 'rain') {
            ctx.strokeStyle = onVideo
              ? `rgba(235, 232, 224, ${(a * 0.9).toFixed(3)})`
              : `rgba(63, 63, 70, ${(a * 0.72).toFixed(3)})`;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(px, py);
            ctx.lineTo(px - p.size * 0.18, py + p.size);
            ctx.stroke();
          } else if (effect === 'embers') {
            ctx.fillStyle = onVideo
              ? `rgba(245, 158, 11, ${(a * 1.2).toFixed(3)})`
              : `rgba(217, 119, 6, ${(a * 0.92).toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(px, py, p.size * 0.9, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      if (!prefersReduced) {
        rafId = window.requestAnimationFrame(draw);
      }
    };

    rafId = window.requestAnimationFrame(draw);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [hasAny, effect, intensity, vignette, beatPulse, bpm, onVideo]);

  if (!hasAny) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-[12] block h-full w-full"
    />
  );
}
