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

export interface DetectedPause {
  x: number;
  y: number;
  progress: number;
  startTime: number;
  endTime: number;
  duration: number;
}

export function detectStrokePauses(
  points: DrawPoint[],
  metrics: PolylineMetrics
): DetectedPause[] {
  if (points.length < 3 || metrics.totalLength <= 0.02) return [];
  const pauses: DetectedPause[] = [];
  const totalLen = Math.max(1e-5, metrics.totalLength);

  let i = 0;
  while (i < points.length - 1) {
    let minX = points[i].x;
    let maxX = points[i].x;
    let minY = points[i].y;
    let maxY = points[i].y;
    let j = i + 1;

    while (j < points.length) {
      const nMinX = Math.min(minX, points[j].x);
      const nMaxX = Math.max(maxX, points[j].x);
      const nMinY = Math.min(minY, points[j].y);
      const nMaxY = Math.max(maxY, points[j].y);
      if (Math.hypot(nMaxX - nMinX, nMaxY - nMinY) > 0.024) {
        break;
      }
      minX = nMinX;
      maxX = nMaxX;
      minY = nMinY;
      maxY = nMaxY;
      j += 1;
    }

    const endIdx = j - 1;
    const dur = points[endIdx].t - points[i].t;
    if (endIdx > i && dur >= 0.2) {
      let pathLen = 0;
      let sumX = 0;
      let sumY = 0;
      for (let k = i; k <= endIdx; k++) {
        sumX += points[k].x;
        sumY += points[k].y;
        if (k > i) {
          pathLen += Math.hypot(points[k].x - points[k - 1].x, points[k].y - points[k - 1].y);
        }
      }
      const count = endIdx - i + 1;
      const avgSpeed = pathLen / Math.max(0.01, dur);
      const midLen = (metrics.cumLengths[i] + metrics.cumLengths[endIdx]) * 0.5;
      const progress = Math.max(0, Math.min(1, midLen / totalLen));

      if (avgSpeed <= 0.06 && progress >= 0.035 && progress <= 0.965) {
        pauses.push({
          x: sumX / count,
          y: sumY / count,
          progress,
          startTime: points[i].t,
          endTime: points[endIdx].t,
          duration: dur,
        });
        i = j;
        continue;
      }
    }
    i += 1;
  }

  return pauses;
}

export interface StrokeTimeState {
  x: number;
  y: number;
  progress: number;
  isWaiting: boolean;
  pauseProgress: number;
  activePauseIndex: number;
}

export function getStrokeStateAtTime(
  points: DrawPoint[],
  metrics: PolylineMetrics,
  timeSec: number,
  precomputedPauses?: DetectedPause[]
): StrokeTimeState {
  if (points.length === 0) {
    return { x: 0.5, y: 0.5, progress: 0, isWaiting: false, pauseProgress: 0, activePauseIndex: -1 };
  }
  const first = points[0];
  const last = points[points.length - 1];
  if (points.length === 1 || timeSec <= first.t) {
    return { x: first.x, y: first.y, progress: 0, isWaiting: false, pauseProgress: 0, activePauseIndex: -1 };
  }
  if (timeSec >= last.t) {
    return { x: last.x, y: last.y, progress: 1, isWaiting: false, pauseProgress: 0, activePauseIndex: -1 };
  }

  const pauses = precomputedPauses ?? detectStrokePauses(points, metrics);
  let activePauseIndex = -1;
  let pauseProgress = 0;
  for (let pIdx = 0; pIdx < pauses.length; pIdx++) {
    const p = pauses[pIdx];
    if (timeSec >= p.startTime && timeSec <= p.endTime) {
      activePauseIndex = pIdx;
      pauseProgress = Math.max(0, Math.min(1, (timeSec - p.startTime) / Math.max(0.01, p.duration)));
      break;
    }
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
        isWaiting: activePauseIndex >= 0 || (dt > 0.1 && speed < 0.055),
        pauseProgress,
        activePauseIndex,
      };
    }
  }

  return { x: last.x, y: last.y, progress: 1, isWaiting: false, pauseProgress: 0, activePauseIndex: -1 };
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
