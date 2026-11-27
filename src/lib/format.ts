import type { DrawPoint } from '../types/game';

export function formatTime(seconds: number, showTenths = true): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe % 1) * 10);
  const base = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  return showTenths ? `${base}.${tenths}` : base;
}

export interface PolylineMetrics {
  cumLengths: number[];
  totalLength: number;
}

export function computePolylineMetrics(points: DrawPoint[]): PolylineMetrics {
  if (points.length === 0) {
    return { cumLengths: [], totalLength: 0 };
  }
  const cumLengths: number[] = [0];
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const dx = points[i].x - points[i - 1].x;
    const dy = points[i].y - points[i - 1].y;
    total += Math.hypot(dx, dy);
    cumLengths.push(total);
  }
  return { cumLengths, totalLength: total };
}

export function getPointAtProgress(
  points: DrawPoint[],
  metrics: PolylineMetrics,
  progress: number
): { x: number; y: number } {
  if (points.length === 0) return { x: 0.5, y: 0.5 };
  if (points.length === 1 || metrics.totalLength <= 0.0001) {
    return { x: points[0].x, y: points[0].y };
  }
  const clamped = Math.max(0, Math.min(1, progress));
  const targetLen = clamped * metrics.totalLength;
  for (let i = 1; i < points.length; i++) {
    const segEnd = metrics.cumLengths[i];
    if (segEnd >= targetLen) {
      const segStart = metrics.cumLengths[i - 1];
      const segLen = Math.max(1e-6, segEnd - segStart);
      const t = (targetLen - segStart) / segLen;
      return {
        x: points[i - 1].x + (points[i].x - points[i - 1].x) * t,
        y: points[i - 1].y + (points[i].y - points[i - 1].y) * t,
      };
    }
  }
  const last = points[points.length - 1];
  return { x: last.x, y: last.y };
}

export interface StrokeTimeState {
  x: number;
  y: number;
  progress: number;
  isWaiting: boolean;
}

export function getStrokeStateAtTime(
  points: DrawPoint[],
  metrics: PolylineMetrics,
  timeSec: number
): StrokeTimeState {
  if (points.length === 0) {
    return { x: 0.5, y: 0.5, progress: 0, isWaiting: false };
  }
  const first = points[0];
  const last = points[points.length - 1];
  if (points.length === 1 || timeSec <= first.t) {
    return { x: first.x, y: first.y, progress: 0, isWaiting: false };
  }
  if (timeSec >= last.t) {
    return { x: last.x, y: last.y, progress: 1, isWaiting: false };
  }

  const totalLen = Math.max(1e-5, metrics.totalLength);
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (timeSec <= b.t || i === points.length - 1) {
      const dt = Math.max(1e-4, b.t - a.t);
      const frac = Math.max(0, Math.min(1, (timeSec - a.t) / dt));
      const x = a.x + (b.x - a.x) * frac;
      const y = a.y + (b.y - a.y) * frac;
      const segLen = metrics.cumLengths[i] - metrics.cumLengths[i - 1];
      const progress = Math.max(
        0,
        Math.min(1, (metrics.cumLengths[i - 1] + segLen * frac) / totalLen)
      );
      const speed = segLen / dt;
      return {
        x,
        y,
        progress,
        isWaiting: dt > 0.14 && speed < 0.04,
      };
    }
  }

  return { x: last.x, y: last.y, progress: 1, isWaiting: false };
}

export function projectOntoPolyline(
  nx: number,
  ny: number,
  points: DrawPoint[],
  metrics: PolylineMetrics,
  currentProgress: number
): { distance: number; progress: number } {
  if (points.length === 0) return { distance: 1, progress: 0 };
  if (points.length === 1 || metrics.totalLength <= 0.0001) {
    return {
      distance: Math.hypot(nx - points[0].x, ny - points[0].y),
      progress: 1,
    };
  }

  // Search within a forward window around currentProgress so closed loops don't skip to the end
  const minAllowed = Math.max(0, currentProgress - 0.15);
  const maxAllowed = Math.min(1, currentProgress + 0.35);

  let bestDist = Infinity;
  let bestProg = currentProgress;

  for (let i = 1; i < points.length; i++) {
    const segStartProg = metrics.cumLengths[i - 1] / metrics.totalLength;
    const segEndProg = metrics.cumLengths[i] / metrics.totalLength;
    if (segEndProg < minAllowed || segStartProg > maxAllowed) continue;

    const ax = points[i - 1].x;
    const ay = points[i - 1].y;
    const bx = points[i].x;
    const by = points[i].y;
    const abx = bx - ax;
    const aby = by - ay;
    const abLenSq = abx * abx + aby * aby;

    let t = 0;
    if (abLenSq > 1e-9) {
      t = ((nx - ax) * abx + (ny - ay) * aby) / abLenSq;
      t = Math.max(0, Math.min(1, t));
    }

    const px = ax + abx * t;
    const py = ay + aby * t;
    const dist = Math.hypot(nx - px, ny - py);

    if (dist < bestDist) {
      bestDist = dist;
      const lenAtProj = metrics.cumLengths[i - 1] + Math.sqrt(abLenSq) * t;
      bestProg = lenAtProj / metrics.totalLength;
    }
  }

  // Fallback global search if pointer started far ahead
  if (bestDist === Infinity) {
    for (let i = 1; i < points.length; i++) {
      const ax = points[i - 1].x;
      const ay = points[i - 1].y;
      const bx = points[i].x;
      const by = points[i].y;
      const abx = bx - ax;
      const aby = by - ay;
      const abLenSq = abx * abx + aby * aby;
      let t = 0;
      if (abLenSq > 1e-9) {
        t = Math.max(0, Math.min(1, ((nx - ax) * abx + (ny - ay) * aby) / abLenSq));
      }
      const dist = Math.hypot(nx - (ax + abx * t), ny - (ay + aby * t));
      if (dist < bestDist) {
        bestDist = dist;
        const lenAtProj = metrics.cumLengths[i - 1] + Math.sqrt(abLenSq) * t;
        bestProg = lenAtProj / metrics.totalLength;
      }
    }
  }

  return { distance: bestDist, progress: bestProg };
}
