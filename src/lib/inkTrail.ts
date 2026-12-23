import {
  DEFAULT_PEN_CONFIG,
  PEN_COLOR_PALETTE,
  type InkTrailMode,
  type PenColorMode,
  type PenConfig,
  type PenDashMode,
  type PenDryMedia,
  type PenHitBurstStyle,
  type PenPaperTexture,
  type PenPressureCurve,
} from '../types/game';

export interface InkNode {
  x: number;
  y: number;
  timeMs: number;
  speed: number;
  pressure: number;
  cumDist: number;
  seed: number;
  strokeId: number;
}

interface InkDroplet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  createdAtMs: number;
  lifeMs: number;
  rgb?: string;
}

interface InkRipple {
  x: number;
  y: number;
  maxRadius: number;
  lineWidth: number;
  createdAtMs: number;
  lifeMs: number;
  dashed: boolean;
  style: PenHitBurstStyle;
  angleRad: number;
  rgb: string;
}

interface InkBloom {
  x: number;
  y: number;
  maxRadius: number;
  intensity: number;
  createdAtMs: number;
  lifeMs: number;
  rgb: string;
}

function hash01(seedInt: number): number {
  let x = (seedInt | 0) ^ 0x9e3779b9;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967295;
}

function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return [10, 10, 10];
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

export function getPrimaryColorHex(penConfig: PenConfig): string {
  if (penConfig.inkPigment === 'personalizado') {
    return penConfig.customColor || '#0A0A0A';
  }
  const found = PEN_COLOR_PALETTE.find((c) => c.id === penConfig.inkPigment);
  return found ? found.hex : penConfig.customColor || '#0A0A0A';
}

function applyInkDilution(
  rgb: [number, number, number],
  inkDarknessPct: number
): [number, number, number] {
  // 100% -> pure pigment; 20% -> soft watercolor wash toward bright paper (240)
  const t = Math.max(0, Math.min(1, (inkDarknessPct - 20) / 80));
  const wash = (1 - t) * 0.72;
  return [
    Math.round(rgb[0] + (240 - rgb[0]) * wash),
    Math.round(rgb[1] + (240 - rgb[1]) * wash),
    Math.round(rgb[2] + (240 - rgb[2]) * wash),
  ];
}

function getEffectiveShadeTuple(penConfig: PenConfig): [number, number, number] {
  const base = hexToRgbTuple(getPrimaryColorHex(penConfig));
  return applyInkDilution(base, penConfig.inkDarkness);
}

export function getEffectiveShadeRgb(penConfig: PenConfig): string {
  const [r, g, b] = getEffectiveShadeTuple(penConfig);
  return `${r}, ${g}, ${b}`;
}

function hslToRgbTuple(hDeg: number, s: number, l: number): [number, number, number] {
  const h = (((hDeg % 360) + 360) % 360) / 360;
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue2rgb = (t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  return [
    Math.round(hue2rgb(h + 1 / 3) * 255),
    Math.round(hue2rgb(h) * 255),
    Math.round(hue2rgb(h - 1 / 3) * 255),
  ];
}

function rgbTupleToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) * 0.5;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h * 60, s, l];
}

function getDynamicColorRgb(
  colorMode: PenColorMode,
  baseTuple: [number, number, number],
  cumDist: number,
  strokeTotalLen: number,
  penConfig: PenConfig,
  nodeSpeed = 0.6,
  nodePressure = 0.5,
  segAngleRad = 0,
  seed = 0
): string {
  let out: [number, number, number] = baseTuple;

  if (colorMode === 'degradado') {
    const secTuple = applyInkDilution(
      hexToRgbTuple(penConfig.secondaryColor || '#DC2626'),
      penConfig.inkDarkness
    );
    const t = Math.max(0, Math.min(1, cumDist / Math.max(120, strokeTotalLen)));
    out = [
      Math.round(baseTuple[0] + (secTuple[0] - baseTuple[0]) * t),
      Math.round(baseTuple[1] + (secTuple[1] - baseTuple[1]) * t),
      Math.round(baseTuple[2] + (secTuple[2] - baseTuple[2]) * t),
    ];
  } else if (colorMode === 'bicolor') {
    const secTuple = applyInkDilution(
      hexToRgbTuple(penConfig.secondaryColor || '#DC2626'),
      penConfig.inkDarkness
    );
    const mix = 0.5 - 0.5 * Math.cos(cumDist * 0.085);
    out = [
      Math.round(baseTuple[0] + (secTuple[0] - baseTuple[0]) * mix),
      Math.round(baseTuple[1] + (secTuple[1] - baseTuple[1]) * mix),
      Math.round(baseTuple[2] + (secTuple[2] - baseTuple[2]) * mix),
    ];
  } else if (colorMode === 'velocidad') {
    const secTuple = applyInkDilution(
      hexToRgbTuple(penConfig.secondaryColor || '#EA580C'),
      penConfig.inkDarkness
    );
    const t = Math.max(0, Math.min(1, (nodeSpeed - 0.2) / 1.35));
    out = [
      Math.round(baseTuple[0] + (secTuple[0] - baseTuple[0]) * t),
      Math.round(baseTuple[1] + (secTuple[1] - baseTuple[1]) * t),
      Math.round(baseTuple[2] + (secTuple[2] - baseTuple[2]) * t),
    ];
  } else if (colorMode === 'presion') {
    const secTuple = applyInkDilution(
      hexToRgbTuple(penConfig.secondaryColor || '#DC2626'),
      penConfig.inkDarkness
    );
    const t = Math.max(0, Math.min(1, (nodePressure - 0.15) / 0.72));
    out = [
      Math.round(baseTuple[0] + (secTuple[0] - baseTuple[0]) * t),
      Math.round(baseTuple[1] + (secTuple[1] - baseTuple[1]) * t),
      Math.round(baseTuple[2] + (secTuple[2] - baseTuple[2]) * t),
    ];
  } else if (colorMode === 'angulo') {
    const secTuple = applyInkDilution(
      hexToRgbTuple(penConfig.secondaryColor || '#D97706'),
      penConfig.inkDarkness
    );
    const t = 0.5 + 0.5 * Math.sin(segAngleRad * 2);
    out = [
      Math.round(baseTuple[0] + (secTuple[0] - baseTuple[0]) * t),
      Math.round(baseTuple[1] + (secTuple[1] - baseTuple[1]) * t),
      Math.round(baseTuple[2] + (secTuple[2] - baseTuple[2]) * t),
    ];
  } else if (colorMode === 'arcoiris') {
    out = hslToRgbTuple(cumDist * 1.4, 0.82, 0.48);
  }

  if (penConfig.hueJitter > 0 && seed !== 0) {
    const jAmt = (penConfig.hueJitter / 100) * 65;
    const [h, s, l] = rgbTupleToHsl(out[0], out[1], out[2]);
    const shiftedH = h + (hash01(seed + 711) - 0.5) * jAmt;
    const shiftedL = Math.max(0.12, Math.min(0.82, l + (hash01(seed + 733) - 0.5) * (penConfig.hueJitter / 100) * 0.14));
    out = hslToRgbTuple(shiftedH, Math.max(s, s < 0.08 ? 0 : s), shiftedL);
  }

  return `${out[0]}, ${out[1]}, ${out[2]}`;
}

export function resolvePenProgressColor(
  penConfig: PenConfig,
  progressFrac: number
): { rgb: string; alpha: number } {
  const baseTuple = getEffectiveShadeTuple(penConfig);
  const clamped = Math.max(0, Math.min(1, progressFrac));
  const rgb = getDynamicColorRgb(
    penConfig.colorMode,
    baseTuple,
    clamped * 280,
    280,
    penConfig
  );
  const alpha = Math.max(0.45, Math.min(1, penConfig.opacity / 100));
  return { rgb, alpha };
}

function isDashVisible(cumDist: number, dashMode: PenDashMode, dia: number): boolean {
  if (dashMode === 'solido') return true;
  const unit = Math.max(8, dia * 1.25);
  if (dashMode === 'guiones') {
    const cycle = unit * 2.1;
    return (cumDist % cycle) <= unit * 1.25;
  }
  if (dashMode === 'puntos') {
    const cycle = unit * 1.5;
    return (cumDist % cycle) <= unit * 0.48;
  }
  // morse: long dash + gap + short dot + gap
  const cycle = unit * 3.4;
  const pos = cumDist % cycle;
  return pos <= unit * 1.45 || (pos >= unit * 2.05 && pos <= unit * 2.55);
}

function applyResponseCurve(t: number, curve: PenPressureCurve): number {
  const clamped = Math.max(0, Math.min(1, t));
  if (curve === 'suave') {
    return clamped * clamped * (3 - 2 * clamped);
  }
  if (curve === 'firme') {
    return Math.pow(clamped, 1.65);
  }
  if (curve === 'ligera') {
    return Math.pow(clamped, 0.58);
  }
  return clamped;
}

function getTextureAlpha(
  x: number,
  y: number,
  texture: PenPaperTexture,
  strengthPct: number
): number {
  if (texture === 'ninguna' || strengthPct <= 0) return 1;
  const s = Math.max(0, Math.min(1, strengthPct / 100));

  let grain = 1;
  if (texture === 'trama') {
    const period = 9;
    const gx = (((x % period) + period) % period) - period * 0.5;
    const gy = (((y % period) + period) % period) - period * 0.5;
    const d = Math.hypot(gx, gy);
    grain = d <= 2.35 ? 1 : 0.14;
  } else if (texture === 'rayado') {
    const wave = Math.sin((x + y) * 0.72);
    grain = wave > 0.1 ? 1 : 0.24;
  } else if (texture === 'lino') {
    const weave = (Math.sin(x * 1.1) * Math.sin(y * 1.1) + 1) * 0.5;
    grain = 0.25 + weave * 0.75;
  } else if (texture === 'washi') {
    const f1 = Math.sin(x * 0.45 + Math.cos(y * 0.3) * 2.0);
    const f2 = Math.cos(y * 0.52 - Math.sin(x * 0.28) * 1.7);
    const fiber = (f1 + f2) * 0.25 + 0.5;
    grain = 0.22 + fiber * 0.78;
  }

  return 1 - s * (1 - grain);
}

function getDryMediaAlpha(
  x: number,
  y: number,
  dryMedia: PenDryMedia,
  toothScalePct: number,
  seed: number
): number {
  if (dryMedia === 'ninguna') return 1;
  const sc = Math.max(0.5, Math.min(2, (toothScalePct || 100) / 100));
  const sx = x / sc;
  const sy = y / sc;

  if (dryMedia === 'grafito') {
    // Directional pencil tooth that skips subtle valleys of cotton paper
    const ridges = Math.sin(sx * 0.95 + sy * 0.42) * 0.5 + 0.5;
    const micro = hash01(Math.floor(sx * 0.9) * 374761393 + Math.floor(sy * 0.9) * 668265263 + (seed & 7));
    return ridges * 0.45 + micro * 0.55 > 0.28 ? 0.52 + micro * 0.48 : 0.08;
  }

  if (dryMedia === 'pastel') {
    // Flaky wax/chalk oil pastel skips broad chunks of paper tooth
    const tooth = Math.sin(sx * 0.55) * Math.cos(sy * 0.6) * 0.5 + 0.5;
    const flake = hash01(Math.floor(sx * 0.5) * 19349663 ^ Math.floor(sy * 0.5) * 83492791);
    return tooth * 0.55 + flake * 0.45 > 0.36 ? 0.68 + flake * 0.32 : 0.14;
  }

  // rayado-cruz (cross-hatch architectural sketch lines)
  const period = 5.5;
  const a1 = (((sx + sy) % period) + period) % period;
  const a2 = (((sx - sy) % period) + period) % period;
  const onLine1 = a1 < 1.35;
  const onLine2 = a2 < 1.25;
  if (onLine1 && onLine2) return 1;
  if (onLine1 || onLine2) return 0.72;
  return 0.12;
}

export class InkTrailEngine {
  private nodes: InkNode[] = [];
  private droplets: InkDroplet[] = [];
  private activeStrokeId = 0;
  private strokeCumDist = 0;
  private lastX = 0;
  private lastY = 0;
  private lastTimeMs = 0;
  private isDown = false;

  startStroke(x: number, y: number, pressure = 0.5, nowMs = performance.now()): void {
    this.activeStrokeId += 1;
    this.strokeCumDist = 0;
    this.isDown = true;
    this.lastX = x;
    this.lastY = y;
    this.lastTimeMs = nowMs;
    const p = pressure > 0 ? pressure : 0.5;
    this.nodes.push({
      x,
      y,
      timeMs: nowMs,
      speed: 0,
      pressure: p,
      cumDist: 0,
      seed: Math.floor(Math.random() * 1000000),
      strokeId: this.activeStrokeId,
    });
  }

  addPoint(
    rawX: number,
    rawY: number,
    pressure = 0.5,
    nowMs = performance.now(),
    penConfig: PenConfig = DEFAULT_PEN_CONFIG
  ): void {
    if (!this.isDown) return;

    const stab = Math.max(0, Math.min(5, penConfig.stabilizer));
    const follow = stab > 0 ? Math.max(0.18, 1 - (stab / 5) * 0.78) : 1;
    const x = this.lastX + (rawX - this.lastX) * follow;
    const y = this.lastY + (rawY - this.lastY) * follow;

    const dx = x - this.lastX;
    const dy = y - this.lastY;
    const dist = Math.hypot(dx, dy);
    if (dist < 1.6) return;

    const dt = Math.max(1, nowMs - this.lastTimeMs);
    const speed = dist / dt;
    const p = pressure > 0 ? pressure : 0.5;
    this.strokeCumDist += dist;

    this.nodes.push({
      x,
      y,
      timeMs: nowMs,
      speed,
      pressure: p,
      cumDist: this.strokeCumDist,
      seed: Math.floor(Math.random() * 1000000),
      strokeId: this.activeStrokeId,
    });

    const splatterRatio = penConfig.splatter / 100;
    if (splatterRatio > 0.04 && speed > 0.85 && this.droplets.length < 72) {
      const chance = Math.min(0.95, splatterRatio * (speed - 0.6) * 0.75);
      if (Math.random() < chance) {
        const perpX = -dy / dist;
        const perpY = dx / dist;
        const spread = (Math.random() - 0.5) * (8 + penConfig.thicknessPx * 1.15);
        this.droplets.push({
          x: x + perpX * spread,
          y: y + perpY * spread,
          vx: (dx / dt) * 0.08 + perpX * (Math.random() - 0.5) * 0.055,
          vy: (dy / dt) * 0.08 + perpY * (Math.random() - 0.5) * 0.055,
          radius: 0.9 + Math.random() * (1.2 + penConfig.thicknessPx * 0.1),
          createdAtMs: nowMs,
          lifeMs: 260 + splatterRatio * 140,
        });
      }
    }

    this.lastX = x;
    this.lastY = y;
    this.lastTimeMs = nowMs;

    if (this.nodes.length > 2600) {
      this.nodes.splice(0, this.nodes.length - 2600);
    }
  }

  endStroke(): void {
    this.isDown = false;
  }

  clear(): void {
    this.nodes = [];
    this.droplets = [];
    this.isDown = false;
    this.strokeCumDist = 0;
  }

  getNodes(): InkNode[] {
    return this.nodes;
  }

  setSyntheticNodes(nodes: InkNode[]): void {
    this.nodes = nodes;
    this.droplets = [];
    this.isDown = false;
  }

  render(
    ctx: CanvasRenderingContext2D,
    mode: InkTrailMode,
    nowMs = performance.now(),
    penConfig: PenConfig = DEFAULT_PEN_CONFIG,
    comboCount = 0
  ): void {
    if (mode === 'off') {
      this.nodes = [];
      this.droplets = [];
      return;
    }

    const fadeDurationMs = Math.max(180, Math.min(1200, penConfig.trailFadeMs || 420));
    if (mode === 'fast-fade') {
      const cutoff = nowMs - fadeDurationMs;
      while (this.nodes.length > 0 && this.nodes[0].timeMs < cutoff) {
        this.nodes.shift();
      }
    }

    this.droplets = this.droplets.filter((d) => nowMs - d.createdAtMs < d.lifeMs);
    if (this.nodes.length === 0 && this.droplets.length === 0) return;

    const strokeTotals = new Map<number, number>();
    for (const n of this.nodes) {
      const prev = strokeTotals.get(n.strokeId) ?? 0;
      if (n.cumDist > prev) strokeTotals.set(n.strokeId, n.cumDist);
    }

    let comboScale = 1;
    if (penConfig.comboReactive === 'creciente' && comboCount > 0) {
      comboScale = 1 + Math.min(0.28, comboCount * 0.008);
    } else if (penConfig.comboReactive === 'pulso' && comboCount > 0) {
      const pulse = 0.5 + 0.5 * Math.sin(nowMs * 0.012);
      comboScale = 1 + pulse * Math.min(0.24, 0.08 + comboCount * 0.004);
    }

    const baseTuple = getEffectiveShadeTuple(penConfig);
    const rgb = `${baseTuple[0]}, ${baseTuple[1]}, ${baseTuple[2]}`;
    const baseThick = penConfig.thicknessPx * comboScale;
    const baseOpacity = penConfig.opacity / 100;
    const flowScale = 0.25 + (penConfig.flow / 100) * 0.75;
    const nibAngleRad = (penConfig.nibAngleDeg * Math.PI) / 180;
    const roundness = penConfig.nibRoundness / 100;
    const angleJitterRad = (penConfig.angleJitter / 100) * Math.PI;
    const parallelCount = penConfig.parallelLines || 1;
    const parallelGap = penConfig.parallelGapPx || 6;

    const isSoftOrTextured =
      penConfig.tipShape !== 'redondo' ||
      penConfig.spacing > 18 ||
      penConfig.edgeSoftness > 15 ||
      penConfig.bristleGrain > 12 ||
      penConfig.scatterPx > 0.5 ||
      penConfig.sizeJitter > 5 ||
      penConfig.opacityJitter > 5 ||
      penConfig.nibRoundness < 92 ||
      penConfig.flow < 90 ||
      penConfig.paperTexture !== 'ninguna' ||
      penConfig.dryMedia !== 'ninguna' ||
      penConfig.angleMode !== 'fijo' ||
      penConfig.angleJitter > 0 ||
      penConfig.dashMode !== 'solido' ||
      penConfig.colorMode !== 'solido' ||
      penConfig.hueJitter > 0;

    ctx.save();
    ctx.lineCap = penConfig.capStyle === 'plano' ? 'butt' : 'round';
    ctx.lineJoin = penConfig.capStyle === 'plano' ? 'miter' : 'round';
    if (penConfig.blendMode === 'multiply') {
      ctx.globalCompositeOperation = 'multiply';
    } else if (penConfig.blendMode === 'lighter') {
      ctx.globalCompositeOperation = 'lighter';
    }
    const glowActive = penConfig.trailGlow > 0;
    const glowBlur = glowActive ? 3 + (penConfig.trailGlow / 100) * 16 : 0;
    const glowColor = `rgba(${rgb}, ${(0.22 + (penConfig.trailGlow / 100) * 0.52).toFixed(3)})`;

    const computeNodeDiameter = (
      node: InkNode,
      strokeTotalLen: number,
      fadeScale: number
    ): { dia: number; alphaScale: number } => {
      const rawSpeedNorm = Math.min(1, node.speed / 1.8);
      const curvedSpeed = applyResponseCurve(rawSpeedNorm, penConfig.pressureCurve) * 1.4;
      const velWidthMult = Math.max(
        0.22,
        Math.min(1.85, 1 + (penConfig.velocityWidth / 100) * curvedSpeed * 0.72)
      );

      const pressSens = penConfig.pressureSensitivity / 100;
      const curvedPress = applyResponseCurve(node.pressure, penConfig.pressureCurve);
      const pDelta = (curvedPress - 0.5) * 1.45;
      const pressMult =
        node.pressure !== 0.5 ? Math.max(0.28, 1 + pDelta * pressSens) : 1;

      let taperMult = 1;
      if (penConfig.taperStart > 0) {
        const startLen = Math.max(12, (penConfig.taperStart / 100) * 78);
        if (node.cumDist < startLen) {
          const t = Math.max(0, node.cumDist / startLen);
          taperMult *= 0.16 + 0.84 * Math.sin((t * Math.PI) / 2);
        }
      }
      if (penConfig.taperEnd > 0 && strokeTotalLen > 6) {
        const isFinishedStroke = !this.isDown || node.strokeId !== this.activeStrokeId;
        const endLen = Math.max(14, (penConfig.taperEnd / 100) * 86);
        const rem = strokeTotalLen - node.cumDist;
        if (isFinishedStroke && rem < endLen) {
          const t = Math.max(0, rem / endLen);
          taperMult *= 0.1 + 0.9 * Math.sin((t * Math.PI) / 2);
        }
      }

      const velAlphaLoss =
        (penConfig.velocityOpacity / 100) * Math.max(0, curvedSpeed - 0.35) * 0.58;
      const alphaScale = Math.max(0.18, 1 - velAlphaLoss);

      return {
        dia: Math.max(1.1, baseThick * velWidthMult * pressMult * taperMult * fadeScale),
        alphaScale,
      };
    };

    type RenderPass = {
      forcedRgb: string | null;
      diaDelta: number;
      alphaMult: number;
      shiftX: number;
      shiftY: number;
      isWhiteCore: boolean;
    };
    const passes: RenderPass[] = [];

    if (penConfig.shadowOffsetPx > 0 && penConfig.shadowOpacity > 0) {
      passes.push({
        forcedRgb: '20, 20, 20',
        diaDelta: 0,
        alphaMult: penConfig.shadowOpacity / 100,
        shiftX: penConfig.shadowOffsetPx,
        shiftY: penConfig.shadowOffsetPx,
        isWhiteCore: false,
      });
    }

    if (penConfig.echoTrail > 0) {
      const echoRatio = penConfig.echoTrail / 100;
      const echoShift = 3 + echoRatio * 7;
      const secTuple = applyInkDilution(
        hexToRgbTuple(penConfig.secondaryColor || '#DC2626'),
        penConfig.inkDarkness
      );
      passes.push({
        forcedRgb: `${secTuple[0]}, ${secTuple[1]}, ${secTuple[2]}`,
        diaDelta: -Math.min(3, baseThick * 0.22),
        alphaMult: 0.16 + echoRatio * 0.28,
        shiftX: echoShift,
        shiftY: echoShift * 0.65,
        isWhiteCore: false,
      });
    }

    if (penConfig.paperBleed > 0) {
      const bleedRatio = penConfig.paperBleed / 100;
      passes.push({
        forcedRgb: null,
        diaDelta: 3 + bleedRatio * Math.max(6, baseThick * 0.9),
        alphaMult: 0.07 + bleedRatio * 0.14,
        shiftX: 0,
        shiftY: 0,
        isWhiteCore: false,
      });
    }

    if (penConfig.wetEdge > 0 && penConfig.outlineMode !== 'hueco') {
      const wetRatio = penConfig.wetEdge / 100;
      const darken = (v: number) => Math.max(0, Math.round(v * (1 - wetRatio * 0.48)));
      passes.push({
        forcedRgb: `${darken(baseTuple[0])}, ${darken(baseTuple[1])}, ${darken(baseTuple[2])}`,
        diaDelta: 1.5 + wetRatio * 3.2,
        alphaMult: 0.18 + wetRatio * 0.28,
        shiftX: 0,
        shiftY: 0,
        isWhiteCore: false,
      });
    }

    if (penConfig.outlineMode === 'halo') {
      passes.push({
        forcedRgb: null,
        diaDelta: penConfig.outlineWidthPx * 2.2,
        alphaMult: 0.24,
        shiftX: 0,
        shiftY: 0,
        isWhiteCore: false,
      });
      passes.push({
        forcedRgb: null,
        diaDelta: 0,
        alphaMult: 1,
        shiftX: 0,
        shiftY: 0,
        isWhiteCore: false,
      });
    } else if (penConfig.outlineMode === 'hueco') {
      passes.push({
        forcedRgb: null,
        diaDelta: penConfig.outlineWidthPx * 2,
        alphaMult: 1,
        shiftX: 0,
        shiftY: 0,
        isWhiteCore: false,
      });
      passes.push({
        forcedRgb: '255, 255, 255',
        diaDelta: -1,
        alphaMult: 1,
        shiftX: 0,
        shiftY: 0,
        isWhiteCore: true,
      });
    } else {
      passes.push({
        forcedRgb: null,
        diaDelta: 0,
        alphaMult: 1,
        shiftX: 0,
        shiftY: 0,
        isWhiteCore: false,
      });
    }

    const renderContinuousPass = (pass: RenderPass, lineOffset: number) => {
      for (let i = 1; i < this.nodes.length; i++) {
        const prev = this.nodes[i - 1];
        const curr = this.nodes[i];
        if (prev.strokeId !== curr.strokeId) continue;

        let fadeAlpha = 1;
        let fadeScale = 1;
        if (mode === 'fast-fade') {
          const age = nowMs - curr.timeMs;
          const life = Math.max(0, 1 - age / fadeDurationMs);
          fadeAlpha = life * life;
          fadeScale = 0.35 + 0.65 * life;
        }
        if (fadeAlpha <= 0.02) continue;

        const totalLen = strokeTotals.get(curr.strokeId) ?? curr.cumDist;
        const mPrev = computeNodeDiameter(prev, totalLen, fadeScale);
        const mCurr = computeNodeDiameter(curr, totalLen, fadeScale);
        const segAlpha = Math.min(
          1,
          baseOpacity * flowScale * fadeAlpha * mCurr.alphaScale * pass.alphaMult
        );

        let nx = 0;
        let ny = 0;
        if (lineOffset !== 0) {
          const dx = curr.x - prev.x;
          const dy = curr.y - prev.y;
          const len = Math.hypot(dx, dy) || 1;
          nx = (-dy / len) * lineOffset;
          ny = (dx / len) * lineOffset;
        }

        const next =
          i + 1 < this.nodes.length && this.nodes[i + 1].strokeId === curr.strokeId
            ? this.nodes[i + 1]
            : null;

        ctx.strokeStyle = `rgba(${pass.forcedRgb ?? rgb}, ${segAlpha.toFixed(3)})`;
        ctx.lineWidth = Math.max(1.1, (mPrev.dia + mCurr.dia) * 0.5 + pass.diaDelta);
        ctx.beginPath();
        if (
          i >= 2 &&
          this.nodes[i - 2].strokeId === prev.strokeId &&
          next &&
          lineOffset === 0
        ) {
          ctx.moveTo((prev.x + curr.x) * 0.5 + pass.shiftX, (prev.y + curr.y) * 0.5 + pass.shiftY);
          ctx.quadraticCurveTo(
            curr.x + pass.shiftX,
            curr.y + pass.shiftY,
            (curr.x + next.x) * 0.5 + pass.shiftX,
            (curr.y + next.y) * 0.5 + pass.shiftY
          );
        } else {
          ctx.moveTo(prev.x + nx + pass.shiftX, prev.y + ny + pass.shiftY);
          ctx.lineTo(curr.x + nx + pass.shiftX, curr.y + ny + pass.shiftY);
        }
        ctx.stroke();
      }
    };

    const renderDabPass = (pass: RenderPass, lineOffset: number) => {
      const spacingFrac = Math.max(0.06, penConfig.spacing / 100);
      const grainPct = penConfig.bristleGrain / 100;
      const softnessPct = penConfig.edgeSoftness / 100;
      const scatterMax = penConfig.scatterPx;
      const sizeJitterPct = penConfig.sizeJitter / 100;
      const opJitterPct = penConfig.opacityJitter / 100;

      let dabDistLeft = 0;
      let dabCounter = 0;

      for (let i = 0; i < this.nodes.length; i++) {
        const curr = this.nodes[i];
        const prev = i > 0 && this.nodes[i - 1].strokeId === curr.strokeId ? this.nodes[i - 1] : null;
        if (!prev) dabDistLeft = 0;

        let fadeAlpha = 1;
        let fadeScale = 1;
        if (mode === 'fast-fade') {
          const age = nowMs - curr.timeMs;
          const life = Math.max(0, 1 - age / fadeDurationMs);
          fadeAlpha = life * life;
          fadeScale = 0.35 + 0.65 * life;
        }
        if (fadeAlpha <= 0.02) continue;

        const totalLen = strokeTotals.get(curr.strokeId) ?? curr.cumDist;
        const mCurr = computeNodeDiameter(curr, totalLen, fadeScale);

        if (!prev) {
          if (lineOffset === 0 && isDashVisible(curr.cumDist, penConfig.dashMode, mCurr.dia)) {
            const texA = pass.isWhiteCore
              ? 1
              : getTextureAlpha(curr.x, curr.y, penConfig.paperTexture, penConfig.textureStrength) *
                getDryMediaAlpha(curr.x, curr.y, penConfig.dryMedia, penConfig.toothScale, curr.seed);
            const dabAlpha = Math.min(
              1,
              baseOpacity * flowScale * fadeAlpha * mCurr.alphaScale * texA * pass.alphaMult
            );
            const effAngle =
              penConfig.angleMode === 'aleatorio'
                ? hash01(curr.seed + 55) * Math.PI * 2
                : nibAngleRad + (hash01(curr.seed + 56) - 0.5) * angleJitterRad;
            const dabRgb =
              pass.forcedRgb ??
              getDynamicColorRgb(
                penConfig.colorMode,
                baseTuple,
                curr.cumDist,
                totalLen,
                penConfig,
                curr.speed,
                curr.pressure,
                effAngle,
                curr.seed
              );

            this.drawDab(
              ctx,
              curr.x + pass.shiftX,
              curr.y + pass.shiftY,
              Math.max(1.1, mCurr.dia + pass.diaDelta),
              dabAlpha,
              dabRgb,
              penConfig,
              effAngle,
              roundness,
              grainPct,
              softnessPct,
              curr.seed,
              pass.isWhiteCore
            );
          }
          continue;
        }

        const segDx = curr.x - prev.x;
        const segDy = curr.y - prev.y;
        const segLen = Math.hypot(segDx, segDy);
        if (segLen < 0.2) continue;

        const segAngle = Math.atan2(segDy, segDx);
        const normX = (-segDy / segLen) * lineOffset;
        const normY = (segDx / segLen) * lineOffset;

        const mPrev = computeNodeDiameter(prev, totalLen, fadeScale);
        const avgDia = Math.max(2, (mPrev.dia + mCurr.dia) * 0.5);
        const stepPx = Math.max(1.8, avgDia * spacingFrac);

        let posAlong = dabDistLeft;
        while (posAlong <= segLen) {
          const t = posAlong / segLen;
          dabCounter += 1;
          const dabSeed = curr.seed + dabCounter * 7919;
          const cumD = prev.cumDist + (curr.cumDist - prev.cumDist) * t;
          const diaBase = mPrev.dia + (mCurr.dia - mPrev.dia) * t;

          if (!isDashVisible(cumD, penConfig.dashMode, diaBase)) {
            posAlong += stepPx;
            continue;
          }

          const jitterSize =
            sizeJitterPct > 0 ? 1 + (hash01(dabSeed + 1) - 0.5) * 1.15 * sizeJitterPct : 1;
          const dia = Math.max(1.1, diaBase * jitterSize + pass.diaDelta);

          const jitterOp =
            opJitterPct > 0 ? Math.max(0.15, 1 - hash01(dabSeed + 2) * opJitterPct * 0.85) : 1;
          const alphaBase = mPrev.alphaScale + (mCurr.alphaScale - mPrev.alphaScale) * t;

          let dxOff = 0;
          let dyOff = 0;
          if (scatterMax > 0) {
            const ang = hash01(dabSeed + 3) * Math.PI * 2;
            const rad = hash01(dabSeed + 4) * scatterMax;
            dxOff = Math.cos(ang) * rad;
            dyOff = Math.sin(ang) * rad;
          }

          const px = prev.x + segDx * t + normX + dxOff + pass.shiftX;
          const py = prev.y + segDy * t + normY + dyOff + pass.shiftY;
          const texA = pass.isWhiteCore
            ? 1
            : getTextureAlpha(px, py, penConfig.paperTexture, penConfig.textureStrength) *
              getDryMediaAlpha(px, py, penConfig.dryMedia, penConfig.toothScale, dabSeed);
          const dabAlpha = Math.min(
            1,
            baseOpacity * flowScale * fadeAlpha * alphaBase * jitterOp * texA * pass.alphaMult
          );

          let effAngle = nibAngleRad;
          if (penConfig.angleMode === 'seguir') {
            effAngle = segAngle + nibAngleRad;
          } else if (penConfig.angleMode === 'aleatorio') {
            effAngle = hash01(dabSeed + 5) * Math.PI * 2;
          }
          if (angleJitterRad > 0) {
            effAngle += (hash01(dabSeed + 6) - 0.5) * angleJitterRad;
          }

          const dabRgb =
            pass.forcedRgb ??
            getDynamicColorRgb(
              penConfig.colorMode,
              baseTuple,
              cumD,
              totalLen,
              penConfig,
              prev.speed + (curr.speed - prev.speed) * t,
              prev.pressure + (curr.pressure - prev.pressure) * t,
              segAngle,
              dabSeed
            );

          this.drawDab(
            ctx,
            px,
            py,
            dia,
            dabAlpha,
            dabRgb,
            penConfig,
            effAngle,
            roundness,
            grainPct,
            softnessPct,
            dabSeed,
            pass.isWhiteCore
          );

          posAlong += stepPx;
        }
        dabDistLeft = posAlong - segLen;
      }
    };

    for (let lineIdx = 0; lineIdx < parallelCount; lineIdx++) {
      const lineOffset = (lineIdx - (parallelCount - 1) / 2) * parallelGap;
      if (!isSoftOrTextured && this.nodes.length >= 2) {
        for (const pass of passes) {
          ctx.shadowBlur = glowActive && !pass.isWhiteCore && pass.shiftX === 0 ? glowBlur : 0;
          ctx.shadowColor = glowActive ? glowColor : 'transparent';
          if (pass.isWhiteCore && penConfig.blendMode !== 'normal') {
            ctx.globalCompositeOperation = 'source-over';
          }
          renderContinuousPass(pass, lineOffset);
        }
      } else if (this.nodes.length >= 1) {
        for (const pass of passes) {
          ctx.shadowBlur = glowActive && !pass.isWhiteCore && pass.shiftX === 0 ? glowBlur : 0;
          ctx.shadowColor = glowActive ? glowColor : 'transparent';
          if (pass.isWhiteCore && penConfig.blendMode !== 'normal') {
            ctx.globalCompositeOperation = 'source-over';
          }
          renderDabPass(pass, lineOffset);
        }
      }
    }
    ctx.shadowBlur = 0;
    ctx.shadowColor = 'transparent';

    // Start Ink Pool (calligraphic loaded blot where stroke begins)
    if (penConfig.startDrop > 0 && this.nodes.length >= 1) {
      const dropRatio = penConfig.startDrop / 100;
      for (let i = 0; i < this.nodes.length; i++) {
        const n = this.nodes[i];
        if (i > 0 && this.nodes[i - 1].strokeId === n.strokeId) continue;
        let fadeAlpha = 1;
        if (mode === 'fast-fade') {
          const life = Math.max(0, 1 - (nowMs - n.timeMs) / fadeDurationMs);
          fadeAlpha = life * life;
        }
        if (fadeAlpha <= 0.05) continue;
        const poolR = Math.max(2.5, baseThick * (0.48 + dropRatio * 0.44));
        const poolAlpha = fadeAlpha * baseOpacity * (0.48 + dropRatio * 0.42);
        const poolRgb = getDynamicColorRgb(
          penConfig.colorMode,
          baseTuple,
          0,
          strokeTotals.get(n.strokeId) ?? 120,
          penConfig,
          n.speed,
          n.pressure,
          nibAngleRad,
          n.seed
        );
        ctx.fillStyle = `rgba(${poolRgb}, ${poolAlpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(n.x, n.y, poolR, 0, Math.PI * 2);
        ctx.fill();
        if (dropRatio > 0.35) {
          ctx.fillStyle = `rgba(${poolRgb}, ${(poolAlpha * 0.28).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(n.x, n.y, poolR * 1.28, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Tail Flick Whiskers (dry-brush hair streaks fanning off finished stroke ends)
    if (penConfig.tailFlick > 0 && this.nodes.length >= 2) {
      const flickRatio = penConfig.tailFlick / 100;
      for (let i = 0; i < this.nodes.length; i++) {
        const curr = this.nodes[i];
        const isEnd =
          i === this.nodes.length - 1 || this.nodes[i + 1].strokeId !== curr.strokeId;
        if (!isEnd) continue;
        if (this.isDown && curr.strokeId === this.activeStrokeId) continue;
        if (i === 0 || this.nodes[i - 1].strokeId !== curr.strokeId) continue;
        let fadeAlpha = 1;
        if (mode === 'fast-fade') {
          const life = Math.max(0, 1 - (nowMs - curr.timeMs) / fadeDurationMs);
          fadeAlpha = life * life;
        }
        if (fadeAlpha <= 0.05) continue;
        const prev = this.nodes[i - 1];
        const ang = Math.atan2(curr.y - prev.y, curr.x - prev.x);
        const totalLen = strokeTotals.get(curr.strokeId) ?? 120;
        const endRgb = getDynamicColorRgb(
          penConfig.colorMode,
          baseTuple,
          curr.cumDist,
          totalLen,
          penConfig,
          curr.speed,
          curr.pressure,
          ang,
          curr.seed
        );
        const whiskers = 3 + Math.round(flickRatio * 3);
        for (let w = 0; w < whiskers; w++) {
          const spread = (w - (whiskers - 1) / 2) * (baseThick * 0.24);
          const wx = curr.x + Math.cos(ang + Math.PI / 2) * spread;
          const wy = curr.y + Math.sin(ang + Math.PI / 2) * spread;
          const len = (10 + hash01(curr.seed + w * 29) * 18) * (0.45 + flickRatio * 0.9);
          const wAng = ang + (hash01(curr.seed + w * 43) - 0.5) * 0.22;
          ctx.strokeStyle = `rgba(${endRgb}, ${(fadeAlpha * baseOpacity * (0.35 + hash01(curr.seed + w * 17) * 0.45)).toFixed(3)})`;
          ctx.lineWidth = Math.max(0.7, baseThick * 0.09);
          ctx.beginPath();
          ctx.moveTo(wx, wy);
          ctx.lineTo(wx + Math.cos(wAng) * len, wy + Math.sin(wAng) * len);
          ctx.stroke();
        }
      }
    }

    // Deterministic decorative sparkle trail along the stroke
    if (penConfig.sparkleTrail > 0 && this.nodes.length >= 2) {
      const chance = penConfig.sparkleTrail / 100;
      for (let i = 0; i < this.nodes.length; i += 2) {
        const n = this.nodes[i];
        const rVal = hash01(n.seed + 313);
        if (rVal > chance) continue;

        let fadeAlpha = 1;
        if (mode === 'fast-fade') {
          const age = nowMs - n.timeMs;
          const life = Math.max(0, 1 - age / fadeDurationMs);
          fadeAlpha = life * life;
        }
        if (fadeAlpha <= 0.04) continue;

        const ang = hash01(n.seed + 317) * Math.PI * 2;
        const dist = 6 + hash01(n.seed + 331) * (10 + baseThick * 0.9);
        const sx = n.x + Math.cos(ang) * dist;
        const sy = n.y + Math.sin(ang) * dist;
        const starR = 1.6 + hash01(n.seed + 347) * 2.6;
        const totalLen = strokeTotals.get(n.strokeId) ?? n.cumDist;
        const starRgb = getDynamicColorRgb(
          penConfig.colorMode,
          baseTuple,
          n.cumDist,
          totalLen,
          penConfig,
          n.speed,
          n.pressure
        );

        const sAlpha = fadeAlpha * baseOpacity * 0.82;
        if (penConfig.sparkleShape === 'punto') {
          ctx.fillStyle = `rgba(${starRgb}, ${sAlpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(sx, sy, starR * 0.58, 0, Math.PI * 2);
          ctx.fill();
        } else if (penConfig.sparkleShape === 'diamante') {
          ctx.fillStyle = `rgba(${starRgb}, ${sAlpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.moveTo(sx, sy - starR);
          ctx.lineTo(sx + starR * 0.68, sy);
          ctx.lineTo(sx, sy + starR);
          ctx.lineTo(sx - starR * 0.68, sy);
          ctx.closePath();
          ctx.fill();
        } else if (penConfig.sparkleShape === 'estrella') {
          ctx.fillStyle = `rgba(${starRgb}, ${sAlpha.toFixed(3)})`;
          ctx.beginPath();
          for (let sp = 0; sp < 10; sp++) {
            const rad = sp % 2 === 0 ? starR * 1.15 : starR * 0.45;
            const a = (sp * Math.PI) / 5 - Math.PI / 2;
            const vx = sx + Math.cos(a) * rad;
            const vy = sy + Math.sin(a) * rad;
            if (sp === 0) ctx.moveTo(vx, vy);
            else ctx.lineTo(vx, vy);
          }
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.strokeStyle = `rgba(${starRgb}, ${sAlpha.toFixed(3)})`;
          ctx.lineWidth = 1.15;
          ctx.beginPath();
          ctx.moveTo(sx - starR, sy);
          ctx.lineTo(sx + starR, sy);
          ctx.moveTo(sx, sy - starR);
          ctx.lineTo(sx, sy + starR);
          ctx.stroke();
        }
      }
    }

    // Ink splatter droplets
    if (penConfig.splatter > 0) {
      for (const d of this.droplets) {
        const age = nowMs - d.createdAtMs;
        const life = Math.max(0, 1 - age / d.lifeMs);
        ctx.fillStyle = `rgba(${rgb}, ${(life * 0.72 * baseOpacity).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(
          d.x + d.vx * age,
          d.y + d.vy * age,
          d.radius * (0.5 + life * 0.5),
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
    }

    ctx.restore();
  }

  private drawDab(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    dia: number,
    alpha: number,
    rgb: string,
    penConfig: PenConfig,
    nibAngleRad: number,
    roundness: number,
    grainPct: number,
    softnessPct: number,
    seed: number,
    isWhiteCore = false
  ): void {
    const r = dia * 0.5;
    const shape = penConfig.tipShape;

    if (!isWhiteCore && (shape === 'aerosol' || softnessPct > 0.35)) {
      const innerR = Math.max(0.2, r * (1 - softnessPct * 0.88));
      const grad = ctx.createRadialGradient(x, y, innerR * 0.2, x, y, r * 1.15);
      const a0 = alpha * (shape === 'aerosol' ? 0.52 : 0.82);
      grad.addColorStop(0, `rgba(${rgb}, ${a0.toFixed(3)})`);
      grad.addColorStop(0.55, `rgba(${rgb}, ${(a0 * 0.45).toFixed(3)})`);
      grad.addColorStop(1, `rgba(${rgb}, 0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, r * 1.15, 0, Math.PI * 2);
      ctx.fill();
      return;
    }

    if (!isWhiteCore && (shape === 'cerdas' || grainPct > 0.25)) {
      const strands = shape === 'cerdas' ? 5 : 3;
      const spreadR = r * (0.45 + grainPct * 0.55);
      for (let k = 0; k < strands; k++) {
        const s = seed + k * 131;
        const ang = nibAngleRad + (hash01(s) - 0.5) * 1.6;
        const dist = (hash01(s + 7) - 0.5) * spreadR * 1.6;
        const sx = x + Math.cos(ang + Math.PI / 2) * dist;
        const sy = y + Math.sin(ang + Math.PI / 2) * dist;
        const sr = Math.max(0.75, r * (0.28 + hash01(s + 13) * (0.55 - grainPct * 0.25)));
        const sa = alpha * (0.48 + hash01(s + 19) * 0.52);
        ctx.fillStyle = `rgba(${rgb}, ${sa.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(sx, sy, sr, 0, Math.PI * 2);
        ctx.fill();
      }
      return;
    }

    if (shape === 'diamante') {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(nibAngleRad);
      ctx.fillStyle = `rgba(${rgb}, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.lineTo(r * Math.max(0.45, roundness), 0);
      ctx.lineTo(0, r);
      ctx.lineTo(-r * Math.max(0.45, roundness), 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return;
    }

    if (shape === 'caligrafico') {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(nibAngleRad);
      ctx.fillStyle = `rgba(${rgb}, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.15, Math.max(0.8, r * 0.34), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(0, 0, Math.max(0.8, r * 0.34), r * 1.15, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    if (shape === 'estrella') {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(nibAngleRad);
      ctx.fillStyle = `rgba(${rgb}, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      for (let sp = 0; sp < 10; sp++) {
        const rad = sp % 2 === 0 ? r * 1.15 : r * 0.46;
        const a = (sp * Math.PI) / 5 - Math.PI / 2;
        const vx = Math.cos(a) * rad;
        const vy = Math.sin(a) * rad;
        if (sp === 0) ctx.moveTo(vx, vy);
        else ctx.lineTo(vx, vy);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return;
    }

    if (shape === 'corazon') {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(nibAngleRad);
      ctx.scale(r / 10, r / 10);
      ctx.fillStyle = `rgba(${rgb}, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(0, 9);
      ctx.bezierCurveTo(-12, 1, -11, -10, -4, -10);
      ctx.bezierCurveTo(-1, -10, 0, -7, 0, -5);
      ctx.bezierCurveTo(0, -7, 1, -10, 4, -10);
      ctx.bezierCurveTo(11, -10, 12, 1, 0, 9);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return;
    }

    if (shape === 'lapiz') {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(nibAngleRad);
      ctx.fillStyle = `rgba(${rgb}, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(r * 1.15, 0);
      ctx.lineTo(0, r * Math.max(0.35, roundness * 0.55));
      ctx.lineTo(-r * 1.0, r * Math.max(0.28, roundness * 0.45));
      ctx.lineTo(-r * 1.0, -r * Math.max(0.28, roundness * 0.45));
      ctx.lineTo(0, -r * Math.max(0.35, roundness * 0.55));
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return;
    }

    if (shape === 'hoja') {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(nibAngleRad);
      ctx.fillStyle = `rgba(${rgb}, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(-r * 1.35, 0);
      ctx.quadraticCurveTo(0, -r * Math.max(0.45, roundness * 0.85), r * 1.35, 0);
      ctx.quadraticCurveTo(0, r * Math.max(0.45, roundness * 0.85), -r * 1.35, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return;
    }

    if (shape === 'flor') {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(nibAngleRad);
      ctx.fillStyle = `rgba(${rgb}, ${alpha.toFixed(3)})`;
      for (let p = 0; p < 5; p++) {
        const a = (p * Math.PI * 2) / 5 - Math.PI / 2;
        ctx.beginPath();
        ctx.ellipse(
          Math.cos(a) * r * 0.56,
          Math.sin(a) * r * 0.56,
          r * 0.46,
          r * 0.34,
          a,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
      ctx.restore();
      return;
    }

    if (shape === 'cuadrado') {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(nibAngleRad);
      ctx.fillStyle = `rgba(${rgb}, ${alpha.toFixed(3)})`;
      ctx.fillRect(-r, -r * roundness, dia, dia * roundness);
      ctx.restore();
      return;
    }

    if (shape === 'cincel' || roundness < 0.94) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(nibAngleRad);
      ctx.fillStyle = `rgba(${rgb}, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(0, 0, r, Math.max(0.8, r * roundness), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    ctx.fillStyle = `rgba(${rgb}, ${alpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function renderBrushPreviewStrip(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  penConfig: PenConfig,
  comboCount = 0,
  paperBg = '#FFFFFF',
  guideColor = '#F0F0F0'
): void {
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = paperBg;
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = guideColor;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(12, height * 0.5);
  ctx.lineTo(width - 12, height * 0.5);
  ctx.stroke();

  const padX = 24;
  const usableW = Math.max(40, width - padX * 2);
  const cy = height * 0.5;
  const amp = Math.min(height * 0.28, 20);

  const steps = 64;
  const nodes: InkNode[] = [];
  let cumDist = 0;
  let prevX = padX;
  let prevY = cy;

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = padX + usableW * t;
    const y = cy - Math.sin(t * Math.PI * 2) * amp;
    const dist = i === 0 ? 0 : Math.hypot(x - prevX, y - prevY);
    cumDist += dist;

    const pressure = 0.2 + Math.sin(t * Math.PI) * 0.75;
    const speed = 0.45 + Math.abs(Math.cos(t * Math.PI * 2)) * 1.15;

    nodes.push({
      x,
      y,
      timeMs: 1000 + i * 12,
      speed,
      pressure,
      cumDist,
      seed: 4201 + i * 97,
      strokeId: 1,
    });
    prevX = x;
    prevY = y;
  }

  const previewEngine = new InkTrailEngine();
  previewEngine.setSyntheticNodes(nodes);
  previewEngine.render(ctx, 'persistent', 2000, penConfig, comboCount);
}

export function renderPenCursor(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  penConfig: PenConfig = DEFAULT_PEN_CONFIG,
  isDown = false
): void {
  if (penConfig.cursor === 'ninguno') return;
  const scale = (penConfig.cursorScale || 100) / 100;
  const sizeMult = Math.max(0.55, Math.min(2.2, (penConfig.thicknessPx / 11) * scale));
  const rgb =
    penConfig.cursorColorMode === 'secundario'
      ? hexToRgbTuple(penConfig.secondaryColor || '#DC2626').join(', ')
      : penConfig.cursorColorMode === 'contraste'
        ? '250, 248, 242'
        : getEffectiveShadeRgb(penConfig);
  const strokeContrast = penConfig.cursorColorMode === 'contraste';

  ctx.save();
  if (penConfig.cursor === 'punto') {
    const r = Math.max(2.5, (isDown ? 4.8 : 3.8) * sizeMult);
    ctx.fillStyle = `rgba(${rgb}, 0.92)`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    if (strokeContrast) {
      ctx.strokeStyle = '#171513';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  } else if (penConfig.cursor === 'mira') {
    const arm = 8 * sizeMult;
    ctx.strokeStyle = `rgba(${rgb}, 0.9)`;
    ctx.lineWidth = strokeContrast ? 2.2 : 1.5;
    ctx.beginPath();
    ctx.moveTo(x - arm, y);
    ctx.lineTo(x + arm, y);
    ctx.moveTo(x, y - arm);
    ctx.lineTo(x, y + arm);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, 3.2 * sizeMult, 0, Math.PI * 2);
    ctx.stroke();
  } else if (penConfig.cursor === 'cruz') {
    const arm = 10 * sizeMult;
    ctx.strokeStyle = `rgba(${rgb}, 0.9)`;
    ctx.lineWidth = strokeContrast ? 2 : 1.25;
    ctx.beginPath();
    ctx.moveTo(x - arm, y);
    ctx.lineTo(x - 2.5, y);
    ctx.moveTo(x + 2.5, y);
    ctx.lineTo(x + arm, y);
    ctx.moveTo(x, y - arm);
    ctx.lineTo(x, y - 2.5);
    ctx.moveTo(x, y + 2.5);
    ctx.lineTo(x, y + arm);
    ctx.stroke();
  } else if (penConfig.cursor === 'pluma') {
    const s = 12 * Math.max(0.75, Math.min(1.6, scale));
    ctx.translate(x, y);
    ctx.rotate(-0.65);
    ctx.fillStyle = `rgba(${rgb}, ${isDown ? '0.96' : '0.84'})`;
    ctx.strokeStyle = strokeContrast ? '#171513' : 'rgba(250, 248, 242, 0.85)';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-s * 0.48, -s * 0.92);
    ctx.lineTo(0, -s * 1.48);
    ctx.lineTo(s * 0.48, -s * 0.92);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = strokeContrast ? '#171513' : '#FAF8F2';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -s * 0.72);
    ctx.stroke();
  } else if (penConfig.cursor === 'lapiz') {
    const s = 12 * Math.max(0.75, Math.min(1.6, scale));
    ctx.translate(x, y);
    ctx.rotate(-0.78);
    // Sharpened wood tip
    ctx.fillStyle = '#EFE6D2';
    ctx.strokeStyle = strokeContrast ? '#171513' : `rgba(${rgb}, 0.9)`;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-s * 0.28, -s * 0.62);
    ctx.lineTo(s * 0.28, -s * 0.62);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Graphite lead point
    ctx.fillStyle = `rgba(${rgb}, 0.98)`;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-s * 0.11, -s * 0.26);
    ctx.lineTo(s * 0.11, -s * 0.26);
    ctx.closePath();
    ctx.fill();
    // Painted barrel
    ctx.fillStyle = `rgba(${rgb}, ${isDown ? '0.96' : '0.86'})`;
    ctx.fillRect(-s * 0.28, -s * 1.95, s * 0.56, s * 1.33);
    ctx.strokeRect(-s * 0.28, -s * 1.95, s * 0.56, s * 1.33);
    // Ferrule band
    ctx.fillStyle = '#D6D3D1';
    ctx.fillRect(-s * 0.28, -s * 2.18, s * 0.56, s * 0.23);
  } else if (penConfig.cursor === 'anillo') {
    const r = Math.max(4, penConfig.thicknessPx * 0.55 * scale);
    const angle = (penConfig.nibAngleDeg * Math.PI) / 180;
    const roundness = Math.max(0.25, penConfig.nibRoundness / 100);
    ctx.translate(x, y);
    ctx.rotate(angle);
    if (strokeContrast) {
      ctx.strokeStyle = 'rgba(23, 21, 19, 0.75)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(0, 0, r, r * roundness, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.strokeStyle = `rgba(${rgb}, ${isDown ? '0.98' : '0.8'})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(0, 0, r, r * roundness, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = `rgba(${rgb}, 0.85)`;
    ctx.beginPath();
    ctx.arc(0, 0, 1.5, 0, Math.PI * 2);
    ctx.fill();
  } else {
    const r = Math.max(3, (isDown ? 7 : 5.5) * sizeMult);
    const angle = (penConfig.nibAngleDeg * Math.PI) / 180;
    const roundness = Math.max(0.25, penConfig.nibRoundness / 100);
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.fillStyle = `rgba(${rgb}, ${isDown ? '0.92' : '0.22'})`;
    ctx.strokeStyle = strokeContrast ? '#171513' : `rgba(${rgb}, 0.88)`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(0, 0, r, r * roundness, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

export class InkFXLayer {
  private ripples: InkRipple[] = [];
  private droplets: InkDroplet[] = [];
  private blooms: InkBloom[] = [];

  triggerBurst(
    x: number,
    y: number,
    grade: 'perfect' | 'good' | 'miss',
    nowMs = performance.now(),
    bloomIntensityPct = 100,
    style: PenHitBurstStyle = 'anillos',
    penConfig: PenConfig = DEFAULT_PEN_CONFIG
  ): void {
    const rgb = getEffectiveShadeRgb(penConfig);

    if (grade === 'miss') {
      this.ripples.push({
        x,
        y,
        maxRadius: 34,
        lineWidth: 2,
        createdAtMs: nowMs,
        lifeMs: 280,
        dashed: true,
        style: 'anillos',
        angleRad: 0,
        rgb,
      });
      return;
    }

    const isPerfect = grade === 'perfect';
    if (isPerfect && bloomIntensityPct > 0 && style !== 'minimal') {
      this.blooms.push({
        x,
        y,
        maxRadius: 56 * (0.5 + (bloomIntensityPct / 100) * 0.5),
        intensity: bloomIntensityPct / 100,
        createdAtMs: nowMs,
        lifeMs: 480,
        rgb,
      });
    }

    if (style === 'minimal') {
      this.ripples.push({
        x,
        y,
        maxRadius: isPerfect ? 38 : 26,
        lineWidth: isPerfect ? 2 : 1.4,
        createdAtMs: nowMs,
        lifeMs: 260,
        dashed: false,
        style,
        angleRad: 0,
        rgb,
      });
      return;
    }

    if (style === 'caligrafico') {
      this.ripples.push({
        x,
        y,
        maxRadius: isPerfect ? 58 : 38,
        lineWidth: isPerfect ? 3.2 : 2,
        createdAtMs: nowMs,
        lifeMs: isPerfect ? 380 : 280,
        dashed: false,
        style,
        angleRad: (Math.random() - 0.5) * 0.8,
        rgb,
      });
      const slashDrops = isPerfect ? 6 : 3;
      for (let i = 0; i < slashDrops; i++) {
        const angle = (i % 2 === 0 ? 0.65 : -2.49) + (Math.random() - 0.5) * 0.35;
        const speed = 0.13 + Math.random() * 0.08;
        this.droplets.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          radius: 1.8 + Math.random() * 1.4,
          createdAtMs: nowMs,
          lifeMs: 320,
          rgb,
        });
      }
      return;
    }

    if (style === 'salpicadura') {
      const count = isPerfect ? 18 : 9;
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
        const speed = (isPerfect ? 0.17 : 0.11) + Math.random() * 0.12;
        this.droplets.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          radius: isPerfect ? 2.4 + Math.random() * 2.4 : 1.6 + Math.random() * 1.3,
          createdAtMs: nowMs,
          lifeMs: isPerfect ? 440 : 310,
          rgb,
        });
      }
      this.ripples.push({
        x,
        y,
        maxRadius: isPerfect ? 46 : 30,
        lineWidth: 1.6,
        createdAtMs: nowMs,
        lifeMs: 260,
        dashed: true,
        style,
        angleRad: 0,
        rgb,
      });
      return;
    }

    this.ripples.push({
      x,
      y,
      maxRadius: isPerfect ? 64 : 44,
      lineWidth: isPerfect ? 3.5 : 2.2,
      createdAtMs: nowMs,
      lifeMs: isPerfect ? 420 : 320,
      dashed: false,
      style,
      angleRad: 0,
      rgb,
    });

    if (isPerfect) {
      this.ripples.push({
        x,
        y,
        maxRadius: 40,
        lineWidth: 1.5,
        createdAtMs: nowMs + 35,
        lifeMs: 320,
        dashed: false,
        style,
        angleRad: 0,
        rgb,
      });
    }

    const count = isPerfect ? 10 : 5;
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
      const speed = (isPerfect ? 0.14 : 0.09) + Math.random() * 0.08;
      this.droplets.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        radius: isPerfect ? 2.2 + Math.random() * 1.8 : 1.6 + Math.random(),
        createdAtMs: nowMs,
        lifeMs: isPerfect ? 380 : 280,
        rgb,
      });
    }
  }

  clear(): void {
    this.ripples = [];
    this.droplets = [];
    this.blooms = [];
  }

  render(ctx: CanvasRenderingContext2D, nowMs = performance.now()): void {
    this.ripples = this.ripples.filter((r) => nowMs - r.createdAtMs < r.lifeMs);
    this.droplets = this.droplets.filter((d) => nowMs - d.createdAtMs < d.lifeMs);
    this.blooms = this.blooms.filter((b) => nowMs - b.createdAtMs < b.lifeMs);

    if (this.ripples.length === 0 && this.droplets.length === 0 && this.blooms.length === 0) {
      return;
    }

    ctx.save();

    for (const b of this.blooms) {
      const age = nowMs - b.createdAtMs;
      if (age < 0) continue;
      const t = Math.min(1, age / b.lifeMs);
      const eased = 1 - (1 - t) * (1 - t);
      const radius = 14 + eased * b.maxRadius;
      const alpha = (1 - t) * 0.18 * b.intensity;
      const grad = ctx.createRadialGradient(b.x, b.y, 2, b.x, b.y, radius);
      grad.addColorStop(0, `rgba(${b.rgb}, ${alpha.toFixed(3)})`);
      grad.addColorStop(0.65, `rgba(${b.rgb}, ${(alpha * 0.4).toFixed(3)})`);
      grad.addColorStop(1, `rgba(${b.rgb}, 0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(b.x, b.y, radius, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const r of this.ripples) {
      const age = nowMs - r.createdAtMs;
      if (age < 0) continue;
      const t = Math.min(1, age / r.lifeMs);
      const eased = 1 - (1 - t) * (1 - t);
      const alpha = (1 - t) * (r.dashed ? 0.45 : 0.72);
      const radius = 8 + eased * r.maxRadius;

      ctx.strokeStyle = `rgba(${r.rgb}, ${alpha.toFixed(3)})`;
      ctx.lineWidth = r.lineWidth * (1 - t * 0.65);

      if (r.style === 'caligrafico') {
        ctx.save();
        ctx.translate(r.x, r.y);
        ctx.rotate(r.angleRad);
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(-radius, 0);
        ctx.lineTo(0, -radius * 0.48);
        ctx.lineTo(radius, 0);
        ctx.lineTo(0, radius * 0.48);
        ctx.closePath();
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(-radius * 1.15, -radius * 0.2);
        ctx.lineTo(radius * 1.15, radius * 0.2);
        ctx.stroke();
        ctx.restore();
      } else {
        ctx.setLineDash(r.dashed ? [5, 5] : []);
        ctx.beginPath();
        ctx.arc(r.x, r.y, radius, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.setLineDash([]);

    for (const d of this.droplets) {
      const age = nowMs - d.createdAtMs;
      const t = Math.min(1, age / d.lifeMs);
      const alpha = (1 - t) * 0.8;
      const drag = 1 - t * 0.35;
      ctx.fillStyle = `rgba(${d.rgb ?? '10, 10, 10'}, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(
        d.x + d.vx * age * drag,
        d.y + d.vy * age * drag,
        d.radius * (1 - t * 0.5),
        0,
        Math.PI * 2
      );
      ctx.fill();
    }
    ctx.restore();
  }
}
