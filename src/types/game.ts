export type GameMode = 'directions' | 'draw';

export type DirectionIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;

export interface DirectionMeta {
  index: DirectionIndex;
  name: string;
  short: string;
  symbol: string;
  angleRad: number; // Screen coordinates: 0 = East, -PI/2 = North
  dx: number;
  dy: number;
}

export const DIRECTIONS: DirectionMeta[] = [
  { index: 0, name: 'North', short: 'N', symbol: '↑', angleRad: -Math.PI / 2, dx: 0, dy: -1 },
  { index: 1, name: 'Northeast', short: 'NE', symbol: '↗', angleRad: -Math.PI / 4, dx: Math.SQRT1_2, dy: -Math.SQRT1_2 },
  { index: 2, name: 'East', short: 'E', symbol: '→', angleRad: 0, dx: 1, dy: 0 },
  { index: 3, name: 'Southeast', short: 'SE', symbol: '↘', angleRad: Math.PI / 4, dx: Math.SQRT1_2, dy: Math.SQRT1_2 },
  { index: 4, name: 'South', short: 'S', symbol: '↓', angleRad: Math.PI / 2, dx: 0, dy: 1 },
  { index: 5, name: 'Southwest', short: 'SW', symbol: '↙', angleRad: (3 * Math.PI) / 4, dx: -Math.SQRT1_2, dy: Math.SQRT1_2 },
  { index: 6, name: 'West', short: 'W', symbol: '←', angleRad: Math.PI, dx: -1, dy: 0 },
  { index: 7, name: 'Northwest', short: 'NW', symbol: '↖', angleRad: (-3 * Math.PI) / 4, dx: -Math.SQRT1_2, dy: -Math.SQRT1_2 },
];

export function vectorToDirection(dx: number, dy: number): DirectionIndex {
  const angle = Math.atan2(dy, dx);
  // Normalize angle so North (-PI/2) is 0, clockwise in 8 steps of PI/4
  let shifted = angle + Math.PI / 2;
  if (shifted < 0) shifted += Math.PI * 2;
  const idx = Math.round(shifted / (Math.PI / 4)) % 8;
  return idx as DirectionIndex;
}

export function angularDiffRad(a: number, b: number): number {
  let diff = Math.abs(a - b) % (Math.PI * 2);
  if (diff > Math.PI) diff = Math.PI * 2 - diff;
  return diff;
}

export type FlickKind = 'flick' | 'catch' | 'stretch';

export interface FlickNote {
  id: string;
  type: 'flick';
  time: number;
  direction: DirectionIndex;
  kind?: FlickKind;
  durationSec?: number; // For 'stretch' notes (0.35..4.0s)
}

export interface HoldSegment {
  time: number;
  direction: DirectionIndex;
}

export interface HoldChainNote {
  id: string;
  type: 'hold';
  segments: HoldSegment[];
  endTime: number;
}

export type DirectionEvent = FlickNote | HoldChainNote;

export function normalizeStretchDuration(sec?: number): number {
  if (typeof sec !== 'number' || !Number.isFinite(sec)) return 0.9;
  return Math.max(0.35, Math.min(4.0, Math.round(sec * 100) / 100));
}

export function normalizeFlickEvents(events: DirectionEvent[]): FlickNote[] {
  const out: FlickNote[] = [];
  for (const ev of events) {
    if (ev.type === 'flick') {
      const kind: FlickKind =
        ev.kind === 'catch' || ev.kind === 'stretch' ? ev.kind : 'flick';
      out.push({
        id: ev.id,
        type: 'flick',
        time: ev.time,
        direction: ev.direction,
        ...(kind !== 'flick' ? { kind } : {}),
        ...(kind === 'stretch'
          ? { durationSec: normalizeStretchDuration(ev.durationSec) }
          : {}),
      });
    } else {
      ev.segments.forEach((seg, idx) => {
        out.push({
          id: idx === 0 ? ev.id : `${ev.id}-seg-${idx}`,
          type: 'flick',
          time: seg.time,
          direction: seg.direction,
        });
      });
    }
  }
  return out.sort((a, b) => a.time - b.time);
}

export interface DrawPoint {
  x: number; // Normalized 0..1 inside playfield
  y: number; // Normalized 0..1 inside playfield
  t: number; // Timestamp in song seconds
  pressure?: number;
}

export interface DrawStrokeEvent {
  id: string;
  startTime: number;
  endTime: number;
  baseWidth: number; // Normalized radius relative to canvas min dimension (e.g. 0.055)
  points: DrawPoint[];
}

export type InkTrailMode = 'fast-fade' | 'persistent' | 'off';

export type CorridorWidthScale = 0.55 | 0.75 | 1.0 | 1.35 | 1.75;

export type PlaybackRateOption = 0.75 | 1 | 1.25;

export type SurvivalMode = 'off' | 'life' | 'sudden-death';

export type PenStyle = 'sumi' | 'caligrafia' | 'fineliner' | 'carboncillo';
export type PenSize = 'fino' | 'medio' | 'grueso';
export type PenShade = 'negro' | 'tinta' | 'gris';
export type PenCursor =
  | 'pincel'
  | 'lapiz'
  | 'punto'
  | 'mira'
  | 'cruz'
  | 'pluma'
  | 'anillo'
  | 'ninguno';
export type PenTipShape =
  | 'redondo'
  | 'lapiz'
  | 'cincel'
  | 'cerdas'
  | 'aerosol'
  | 'cuadrado'
  | 'diamante'
  | 'caligrafico'
  | 'hoja'
  | 'flor'
  | 'estrella'
  | 'corazon';
export type PenPigment =
  | 'negro'
  | 'carbon'
  | 'sepia'
  | 'indigo'
  | 'sanguina'
  | 'carmesi'
  | 'bermellon'
  | 'ambar'
  | 'jade'
  | 'ceruleo'
  | 'violeta'
  | 'magenta'
  | 'personalizado';

export const PEN_COLOR_PALETTE: Array<{
  id: Exclude<PenPigment, 'personalizado'>;
  label: string;
  hex: string;
}> = [
  { id: 'negro', label: 'Sumi', hex: '#0A0A0A' },
  { id: 'carbon', label: 'Charcoal', hex: '#3F3F46' },
  { id: 'sepia', label: 'Sepia', hex: '#5C3D2E' },
  { id: 'indigo', label: 'Indigo', hex: '#1E3A8A' },
  { id: 'ceruleo', label: 'Cerulean', hex: '#0284C7' },
  { id: 'jade', label: 'Jade', hex: '#059669' },
  { id: 'ambar', label: 'Amber', hex: '#D97706' },
  { id: 'bermellon', label: 'Vermilion', hex: '#EA580C' },
  { id: 'sanguina', label: 'Sanguine', hex: '#7F1D1D' },
  { id: 'carmesi', label: 'Crimson', hex: '#DC2626' },
  { id: 'magenta', label: 'Magenta', hex: '#DB2777' },
  { id: 'violeta', label: 'Violet', hex: '#7C3AED' },
];

export type PenPressureCurve = 'lineal' | 'suave' | 'firme' | 'ligera';
export type PenAngleMode = 'fijo' | 'seguir' | 'aleatorio';
export type PenOutlineMode = 'ninguno' | 'hueco' | 'halo';
export type PenPaperTexture = 'ninguna' | 'washi' | 'lino' | 'trama' | 'rayado';
export type PenHitBurstStyle = 'anillos' | 'salpicadura' | 'caligrafico' | 'minimal';
export type PenComboReactive = 'normal' | 'creciente' | 'pulso';
export type PenDashMode = 'solido' | 'guiones' | 'puntos' | 'morse';
export type PenColorMode =
  | 'solido'
  | 'degradado'
  | 'bicolor'
  | 'arcoiris'
  | 'velocidad'
  | 'presion'
  | 'angulo';
export type PenCapStyle = 'redondo' | 'plano';
export type PenSparkleShape = 'cruz' | 'estrella' | 'punto' | 'diamante';
export type PenCursorColorMode = 'tinta' | 'secundario' | 'contraste';
export type PenDryMedia = 'ninguna' | 'grafito' | 'pastel' | 'rayado-cruz';
export type PenBlendMode = 'normal' | 'multiply' | 'lighter';

export interface PenConfig {
  presetId: string;
  style: PenStyle;
  size: PenSize;
  shade: PenShade;
  cursor: PenCursor;
  // Basico
  inkPigment: PenPigment;
  customColor: string; // #RRGGBB
  secondaryColor: string; // #RRGGBB
  colorMode: PenColorMode;
  capStyle: PenCapStyle;
  thicknessPx: number; // 2..36
  opacity: number; // 10..100
  flow: number; // 15..100
  spacing: number; // 4..120 (%)
  stabilizer: number; // 0..5
  inkDarkness: number; // 20..100 (%)
  hueJitter: number; // 0..100 (%)
  // Dinamica
  pressureCurve: PenPressureCurve;
  taperStart: number; // 0..100 (%)
  taperEnd: number; // 0..100 (%)
  startDrop: number; // 0..100 (%)
  tailFlick: number; // 0..100 (%)
  velocityWidth: number; // -100..100 (%)
  velocityOpacity: number; // 0..100 (%)
  pressureSensitivity: number; // 0..100 (%)
  angleMode: PenAngleMode;
  nibAngleDeg: number; // 0..180
  angleJitter: number; // 0..100 (%)
  nibRoundness: number; // 15..100 (%)
  // Textura y dispersion
  tipShape: PenTipShape;
  paperTexture: PenPaperTexture;
  dryMedia: PenDryMedia;
  toothScale: number; // 50..200 (%)
  textureStrength: number; // 0..100 (%)
  bristleGrain: number; // 0..100 (%)
  scatterPx: number; // 0..24 (px)
  sizeJitter: number; // 0..100 (%)
  opacityJitter: number; // 0..100 (%)
  splatter: number; // 0..100 (%)
  edgeSoftness: number; // 0..100 (%)
  // Efectos especiales
  dashMode: PenDashMode;
  parallelLines: 1 | 2 | 3;
  parallelGapPx: number; // 2..18
  outlineMode: PenOutlineMode;
  outlineWidthPx: number; // 1..8
  shadowOffsetPx: number; // 0..12
  shadowOpacity: number; // 0..80 (%)
  sparkleTrail: number; // 0..100 (%)
  sparkleShape: PenSparkleShape;
  paperBleed: number; // 0..100 (%)
  wetEdge: number; // 0..100 (%)
  blendMode: PenBlendMode;
  echoTrail: number; // 0..100 (%)
  trailGlow: number; // 0..100 (%)
  // Juego y puntero
  cursorScale: number; // 50..200 (%)
  cursorColorMode: PenCursorColorMode;
  trailFadeMs: number; // 180..1200 (ms)
  bloomIntensity: number; // 0..150 (%)
  hitBurstStyle: PenHitBurstStyle;
  comboReactive: PenComboReactive;
}

export interface CustomPenPreset {
  id: string;
  name: string;
  description?: string;
  config: PenConfig;
}

export const DEFAULT_PEN_CONFIG: PenConfig = {
  presetId: 'sumi-clasico',
  style: 'sumi',
  size: 'medio',
  shade: 'negro',
  cursor: 'pincel',
  inkPigment: 'negro',
  customColor: '#0A0A0A',
  secondaryColor: '#DC2626',
  colorMode: 'solido',
  capStyle: 'redondo',
  thicknessPx: 11,
  opacity: 96,
  flow: 95,
  spacing: 8,
  stabilizer: 3,
  inkDarkness: 96,
  hueJitter: 0,
  pressureCurve: 'suave',
  taperStart: 28,
  taperEnd: 62,
  startDrop: 0,
  tailFlick: 0,
  velocityWidth: -48,
  velocityOpacity: 28,
  pressureSensitivity: 68,
  angleMode: 'fijo',
  nibAngleDeg: 35,
  angleJitter: 0,
  nibRoundness: 88,
  tipShape: 'redondo',
  paperTexture: 'ninguna',
  dryMedia: 'ninguna',
  toothScale: 100,
  textureStrength: 45,
  bristleGrain: 18,
  scatterPx: 0,
  sizeJitter: 4,
  opacityJitter: 6,
  splatter: 42,
  edgeSoftness: 8,
  dashMode: 'solido',
  parallelLines: 1,
  parallelGapPx: 6,
  outlineMode: 'ninguno',
  outlineWidthPx: 2,
  shadowOffsetPx: 0,
  shadowOpacity: 0,
  sparkleTrail: 0,
  sparkleShape: 'cruz',
  paperBleed: 0,
  wetEdge: 0,
  blendMode: 'normal',
  echoTrail: 0,
  trailGlow: 0,
  cursorScale: 100,
  cursorColorMode: 'tinta',
  trailFadeMs: 420,
  bloomIntensity: 100,
  hitBurstStyle: 'anillos',
  comboReactive: 'normal',
};

export const PEN_PRESETS: CustomPenPreset[] = [
  {
    id: 'sumi-clasico',
    name: 'Sumi Brush',
    description: 'Organic tip with sharp taper and subtle ink splatter',
    config: { ...DEFAULT_PEN_CONFIG },
  },
  {
    id: 'pluma-g',
    name: 'G-Pen (Manga)',
    description: 'Firm pressure contrast and fine hair-thin finish',
    config: {
      ...DEFAULT_PEN_CONFIG,
      presetId: 'pluma-g',
      style: 'caligrafia',
      thicknessPx: 9,
      opacity: 100,
      flow: 100,
      spacing: 6,
      stabilizer: 4,
      inkDarkness: 100,
      pressureCurve: 'firme',
      taperStart: 45,
      taperEnd: 85,
      velocityWidth: -22,
      velocityOpacity: 6,
      pressureSensitivity: 88,
      nibAngleDeg: 38,
      nibRoundness: 64,
      tipShape: 'redondo',
      bristleGrain: 0,
      scatterPx: 0,
      sizeJitter: 0,
      opacityJitter: 0,
      splatter: 12,
      edgeSoftness: 0,
    },
  },
  {
    id: 'caligrafia-bisel',
    name: 'Chisel Nib Calligraphy',
    description: 'Flat angled nib responsive to stroke direction',
    config: {
      ...DEFAULT_PEN_CONFIG,
      presetId: 'caligrafia-bisel',
      style: 'caligrafia',
      thicknessPx: 14,
      opacity: 96,
      flow: 95,
      spacing: 8,
      stabilizer: 4,
      inkDarkness: 98,
      taperStart: 12,
      taperEnd: 24,
      velocityWidth: -12,
      velocityOpacity: 10,
      pressureSensitivity: 35,
      angleMode: 'seguir',
      nibAngleDeg: 36,
      nibRoundness: 24,
      tipShape: 'cincel',
      bristleGrain: 8,
      scatterPx: 0,
      sizeJitter: 0,
      opacityJitter: 2,
      splatter: 0,
      edgeSoftness: 0,
      hitBurstStyle: 'caligrafico',
    },
  },
  {
    id: 'estilografo',
    name: 'Technical Fineliner',
    description: 'Consistent precision stroke with no thickness variation',
    config: {
      ...DEFAULT_PEN_CONFIG,
      presetId: 'estilografo',
      style: 'fineliner',
      cursor: 'mira',
      thicknessPx: 4,
      opacity: 100,
      flow: 100,
      spacing: 5,
      stabilizer: 2,
      inkDarkness: 100,
      pressureCurve: 'lineal',
      taperStart: 0,
      taperEnd: 0,
      velocityWidth: 0,
      velocityOpacity: 0,
      pressureSensitivity: 0,
      nibAngleDeg: 0,
      nibRoundness: 100,
      tipShape: 'redondo',
      bristleGrain: 0,
      scatterPx: 0,
      sizeJitter: 0,
      opacityJitter: 0,
      splatter: 0,
      edgeSoftness: 0,
      hitBurstStyle: 'minimal',
    },
  },
  {
    id: 'kasure-seco',
    name: 'Dry Brush (Kasure)',
    description: 'Split bristles creating dry texture on fast swipes',
    config: {
      ...DEFAULT_PEN_CONFIG,
      presetId: 'kasure-seco',
      style: 'sumi',
      thicknessPx: 18,
      opacity: 92,
      flow: 78,
      spacing: 12,
      stabilizer: 2,
      inkDarkness: 94,
      taperStart: 20,
      taperEnd: 75,
      velocityWidth: -35,
      velocityOpacity: 62,
      pressureSensitivity: 60,
      angleMode: 'seguir',
      nibAngleDeg: 25,
      nibRoundness: 75,
      tipShape: 'cerdas',
      paperTexture: 'washi',
      textureStrength: 42,
      bristleGrain: 86,
      scatterPx: 1.5,
      sizeJitter: 18,
      opacityJitter: 28,
      splatter: 65,
      edgeSoftness: 4,
      hitBurstStyle: 'salpicadura',
    },
  },
  {
    id: 'carboncillo-aspero',
    name: 'Rough Charcoal',
    description: 'Mineral grain on linen paper with soft dispersion',
    config: {
      ...DEFAULT_PEN_CONFIG,
      presetId: 'carboncillo-aspero',
      style: 'carboncillo',
      shade: 'tinta',
      inkPigment: 'carbon',
      thicknessPx: 16,
      opacity: 84,
      flow: 68,
      spacing: 16,
      stabilizer: 2,
      inkDarkness: 84,
      taperStart: 18,
      taperEnd: 38,
      velocityWidth: -20,
      velocityOpacity: 36,
      pressureSensitivity: 72,
      angleMode: 'aleatorio',
      nibAngleDeg: 45,
      angleJitter: 65,
      nibRoundness: 72,
      tipShape: 'cerdas',
      paperTexture: 'lino',
      textureStrength: 58,
      bristleGrain: 92,
      scatterPx: 4,
      sizeJitter: 34,
      opacityJitter: 38,
      splatter: 20,
      edgeSoftness: 28,
    },
  },
  {
    id: 'aerografo-tinta',
    name: 'Ink Wash / Airbrush',
    description: 'Soft diffused ink ideal for broad expressive strokes',
    config: {
      ...DEFAULT_PEN_CONFIG,
      presetId: 'aerografo-tinta',
      style: 'sumi',
      shade: 'tinta',
      thicknessPx: 26,
      opacity: 68,
      flow: 48,
      spacing: 14,
      stabilizer: 4,
      inkDarkness: 78,
      taperStart: 35,
      taperEnd: 45,
      velocityWidth: 16,
      velocityOpacity: 24,
      pressureSensitivity: 55,
      nibAngleDeg: 0,
      nibRoundness: 100,
      tipShape: 'aerosol',
      bristleGrain: 0,
      scatterPx: 2,
      sizeJitter: 12,
      opacityJitter: 12,
      splatter: 0,
      edgeSoftness: 92,
    },
  },
  {
    id: 'punteado-ritmo',
    name: 'Rhythm Stamping',
    description: 'Spaced ink dots with organic size variation',
    config: {
      ...DEFAULT_PEN_CONFIG,
      presetId: 'punteado-ritmo',
      style: 'sumi',
      cursor: 'punto',
      thicknessPx: 12,
      opacity: 94,
      flow: 100,
      spacing: 95,
      stabilizer: 1,
      inkDarkness: 96,
      taperStart: 0,
      taperEnd: 35,
      velocityWidth: 28,
      velocityOpacity: 10,
      pressureSensitivity: 50,
      nibAngleDeg: 0,
      nibRoundness: 100,
      tipShape: 'redondo',
      bristleGrain: 0,
      scatterPx: 5,
      sizeJitter: 45,
      opacityJitter: 22,
      splatter: 40,
      edgeSoftness: 10,
    },
  },
  {
    id: 'pluma-hueca',
    name: 'Hollow Pen (Outline)',
    description: 'Hollow white center with crisp outer outline manga-style',
    config: {
      ...DEFAULT_PEN_CONFIG,
      presetId: 'pluma-hueca',
      style: 'caligrafia',
      thicknessPx: 10,
      opacity: 100,
      flow: 100,
      spacing: 8,
      stabilizer: 5,
      inkDarkness: 100,
      taperStart: 25,
      taperEnd: 45,
      velocityWidth: -20,
      velocityOpacity: 0,
      pressureSensitivity: 60,
      outlineMode: 'hueco',
      outlineWidthPx: 2.5,
      splatter: 0,
      edgeSoftness: 0,
    },
  },
  {
    id: 'doble-pluma',
    name: 'Dual Parallel Pen',
    description: 'Draws two simultaneous parallel lines like musical staves',
    config: {
      ...DEFAULT_PEN_CONFIG,
      presetId: 'doble-pluma',
      style: 'caligrafia',
      thicknessPx: 5,
      opacity: 96,
      flow: 100,
      spacing: 7,
      stabilizer: 4,
      inkDarkness: 98,
      taperStart: 20,
      taperEnd: 55,
      velocityWidth: -24,
      parallelLines: 2,
      parallelGapPx: 7,
      splatter: 10,
      edgeSoftness: 0,
      hitBurstStyle: 'caligrafico',
    },
  },
  {
    id: 'trama-manga',
    name: 'Manga Screentone (Dots)',
    description: 'Halftone dot screentone pattern in Japanese manga style',
    config: {
      ...DEFAULT_PEN_CONFIG,
      presetId: 'trama-manga',
      style: 'carboncillo',
      thicknessPx: 22,
      opacity: 90,
      flow: 88,
      spacing: 12,
      stabilizer: 3,
      inkDarkness: 92,
      taperStart: 15,
      taperEnd: 25,
      velocityWidth: -10,
      velocityOpacity: 10,
      paperTexture: 'trama',
      textureStrength: 88,
      bristleGrain: 0,
      splatter: 0,
      edgeSoftness: 6,
    },
  },
  {
    id: 'indigo-washi',
    name: 'Indigo Washi Ink',
    description: 'Deep indigo blue ink with soft halo on washi paper',
    config: {
      ...DEFAULT_PEN_CONFIG,
      presetId: 'indigo-washi',
      style: 'sumi',
      inkPigment: 'indigo',
      thicknessPx: 14,
      opacity: 90,
      flow: 86,
      spacing: 10,
      stabilizer: 4,
      inkDarkness: 92,
      taperStart: 32,
      taperEnd: 68,
      velocityWidth: -42,
      velocityOpacity: 22,
      paperTexture: 'washi',
      textureStrength: 55,
      outlineMode: 'halo',
      outlineWidthPx: 3,
      comboReactive: 'creciente',
    },
  },
  {
    id: 'linea-discontinua',
    name: 'Dashed Stave',
    description: 'Rhythmic broken stroke like musical notes with flat cap',
    config: {
      ...DEFAULT_PEN_CONFIG,
      presetId: 'linea-discontinua',
      style: 'fineliner',
      capStyle: 'plano',
      thicknessPx: 6,
      opacity: 98,
      flow: 100,
      spacing: 8,
      taperStart: 0,
      taperEnd: 0,
      velocityWidth: 0,
      velocityOpacity: 0,
      dashMode: 'guiones',
      splatter: 0,
      edgeSoftness: 0,
    },
  },
  {
    id: 'pincel-diamante',
    name: 'Diamond Stamping',
    description: 'Rotating diamond stamps with sparkling particle trail',
    config: {
      ...DEFAULT_PEN_CONFIG,
      presetId: 'pincel-diamante',
      style: 'caligrafia',
      tipShape: 'diamante',
      thicknessPx: 14,
      opacity: 92,
      flow: 96,
      spacing: 46,
      angleMode: 'seguir',
      nibAngleDeg: 0,
      angleJitter: 20,
      scatterPx: 4,
      sizeJitter: 28,
      sparkleTrail: 75,
      hitBurstStyle: 'caligrafico',
    },
  },
  {
    id: 'relieve-indigo',
    name: 'Embossed Ink',
    description: 'Warm sepia pigment with offset paper drop shadow',
    config: {
      ...DEFAULT_PEN_CONFIG,
      presetId: 'relieve-indigo',
      style: 'sumi',
      inkPigment: 'sepia',
      thicknessPx: 13,
      opacity: 95,
      flow: 95,
      shadowOffsetPx: 4,
      shadowOpacity: 32,
      taperStart: 24,
      taperEnd: 58,
      splatter: 18,
    },
  },
  {
    id: 'cinta-cromatica',
    name: 'Chromatic Ribbon',
    description: 'Dual stroke with flowing rainbow gradient and sparks',
    config: {
      ...DEFAULT_PEN_CONFIG,
      presetId: 'cinta-cromatica',
      style: 'caligrafia',
      colorMode: 'arcoiris',
      thicknessPx: 6,
      opacity: 92,
      flow: 98,
      spacing: 8,
      parallelLines: 2,
      parallelGapPx: 6,
      sparkleTrail: 55,
      comboReactive: 'pulso',
    },
  },
  {
    id: 'sello-bermellon',
    name: 'Vermilion Seal (Hanko)',
    description: 'Vibrant red ink stamp in traditional Japanese seal style',
    config: {
      ...DEFAULT_PEN_CONFIG,
      presetId: 'sello-bermellon',
      style: 'caligrafia',
      inkPigment: 'bermellon',
      customColor: '#EA580C',
      thicknessPx: 14,
      opacity: 96,
      flow: 96,
      paperTexture: 'washi',
      textureStrength: 35,
      taperStart: 15,
      taperEnd: 45,
      splatter: 28,
    },
  },
  {
    id: 'bambu-jade',
    name: 'Jade Bamboo',
    description: 'Emerald green sumi brush with open bristles on paper',
    config: {
      ...DEFAULT_PEN_CONFIG,
      presetId: 'bambu-jade',
      style: 'sumi',
      inkPigment: 'jade',
      customColor: '#059669',
      tipShape: 'cerdas',
      thicknessPx: 16,
      opacity: 92,
      flow: 84,
      bristleGrain: 72,
      taperStart: 20,
      taperEnd: 82,
      paperTexture: 'washi',
      textureStrength: 40,
    },
  },
  {
    id: 'atardecer-bicolor',
    name: 'Sunset Gradient',
    description: 'Warm gradient from crimson to amber with soft glow',
    config: {
      ...DEFAULT_PEN_CONFIG,
      presetId: 'atardecer-bicolor',
      style: 'sumi',
      inkPigment: 'carmesi',
      customColor: '#DC2626',
      secondaryColor: '#D97706',
      colorMode: 'degradado',
      thicknessPx: 13,
      opacity: 95,
      flow: 96,
      outlineMode: 'halo',
      outlineWidthPx: 3,
      hitBurstStyle: 'salpicadura',
    },
  },
  {
    id: 'resplandor-violeta',
    name: 'Violet Glow',
    description: 'Electric violet stroke with luminous halo and particle flares',
    config: {
      ...DEFAULT_PEN_CONFIG,
      presetId: 'resplandor-violeta',
      style: 'caligrafia',
      inkPigment: 'violeta',
      customColor: '#7C3AED',
      secondaryColor: '#0284C7',
      colorMode: 'bicolor',
      thicknessPx: 10,
      opacity: 96,
      flow: 98,
      outlineMode: 'halo',
      outlineWidthPx: 4,
      sparkleTrail: 60,
      comboReactive: 'pulso',
    },
  },
  {
    id: 'estrella-fuga',
    name: 'Starlight Gel',
    description: 'Indigo gel tip that stamps tiny twinkling stars along your line',
    config: {
      ...DEFAULT_PEN_CONFIG,
      presetId: 'estrella-fuga',
      style: 'fineliner',
      inkPigment: 'indigo',
      customColor: '#1E3A8A',
      secondaryColor: '#D97706',
      colorMode: 'degradado',
      thicknessPx: 12,
      tipShape: 'estrella',
      spacing: 38,
      sizeJitter: 28,
      angleMode: 'seguir',
      sparkleTrail: 75,
      sparkleShape: 'estrella',
      cursor: 'anillo',
    },
  },
  {
    id: 'corazon-sello',
    name: 'Heart Stamp',
    description: 'Playful crimson heart stamps with soft scatter and shimmer',
    config: {
      ...DEFAULT_PEN_CONFIG,
      presetId: 'corazon-sello',
      style: 'sumi',
      inkPigment: 'carmesi',
      customColor: '#DC2626',
      secondaryColor: '#DB2777',
      colorMode: 'bicolor',
      thicknessPx: 14,
      tipShape: 'corazon',
      spacing: 48,
      scatterPx: 4,
      sizeJitter: 22,
      angleMode: 'aleatorio',
      angleJitter: 25,
      sparkleTrail: 45,
      sparkleShape: 'diamante',
      cursor: 'punto',
    },
  },
  {
    id: 'pulso-velocidad',
    name: 'Velocity Ink',
    description: 'Cool slate on slow curves that ignites vermilion on fast swipes',
    config: {
      ...DEFAULT_PEN_CONFIG,
      presetId: 'pulso-velocidad',
      style: 'caligrafia',
      inkPigment: 'indigo',
      customColor: '#1E3A8A',
      secondaryColor: '#EA580C',
      colorMode: 'velocidad',
      thicknessPx: 11,
      velocityWidth: -42,
      taperStart: 35,
      taperEnd: 70,
      wetEdge: 28,
      cursor: 'pluma',
      cursorColorMode: 'secundario',
    },
  },
  {
    id: 'aguada-humeda',
    name: 'Wet Bleed Wash',
    description: 'Soaked cotton-paper ink with soft bleed halo and pooled edges',
    config: {
      ...DEFAULT_PEN_CONFIG,
      presetId: 'aguada-humeda',
      style: 'sumi',
      inkPigment: 'sepia',
      customColor: '#5C3D2E',
      thicknessPx: 15,
      opacity: 84,
      inkDarkness: 76,
      paperTexture: 'washi',
      textureStrength: 38,
      paperBleed: 65,
      wetEdge: 55,
      edgeSoftness: 18,
      cursor: 'pincel',
    },
  },
  {
    id: 'lapiz-2b',
    name: '2B Graphite Pencil',
    description: 'Toothy graphite grain that skips across paper texture like a real sketch pencil',
    config: {
      ...DEFAULT_PEN_CONFIG,
      presetId: 'lapiz-2b',
      style: 'carboncillo',
      inkPigment: 'carbon',
      customColor: '#3F3F46',
      thicknessPx: 6,
      opacity: 86,
      flow: 82,
      spacing: 7,
      inkDarkness: 78,
      tipShape: 'lapiz',
      dryMedia: 'grafito',
      toothScale: 95,
      paperTexture: 'washi',
      textureStrength: 34,
      bristleGrain: 22,
      sizeJitter: 14,
      opacityJitter: 20,
      splatter: 0,
      edgeSoftness: 6,
      taperStart: 16,
      taperEnd: 28,
      pressureSensitivity: 82,
      cursor: 'lapiz',
      hitBurstStyle: 'minimal',
    },
  },
  {
    id: 'pastel-oleo',
    name: 'Oil Pastel Chalk',
    description: 'Thick flaky pastel strokes with warm pigment jitter and dry tooth',
    config: {
      ...DEFAULT_PEN_CONFIG,
      presetId: 'pastel-oleo',
      style: 'carboncillo',
      inkPigment: 'bermellon',
      customColor: '#EA580C',
      secondaryColor: '#D97706',
      colorMode: 'presion',
      hueJitter: 24,
      thicknessPx: 18,
      opacity: 90,
      flow: 76,
      spacing: 11,
      tipShape: 'cuadrado',
      dryMedia: 'pastel',
      toothScale: 135,
      paperTexture: 'lino',
      textureStrength: 45,
      bristleGrain: 42,
      scatterPx: 2.5,
      sizeJitter: 20,
      opacityJitter: 28,
      splatter: 0,
      edgeSoftness: 10,
      nibRoundness: 68,
      cursor: 'lapiz',
    },
  },
  {
    id: 'pluma-tintero',
    name: 'Fountain Ink Pool',
    description: 'Loaded fountain nib with an opening ink drop, wet edges, and flick whiskers',
    config: {
      ...DEFAULT_PEN_CONFIG,
      presetId: 'pluma-tintero',
      style: 'caligrafia',
      inkPigment: 'indigo',
      customColor: '#1E3A8A',
      thicknessPx: 10,
      opacity: 96,
      flow: 98,
      spacing: 6,
      inkDarkness: 98,
      taperStart: 8,
      taperEnd: 78,
      startDrop: 80,
      tailFlick: 65,
      wetEdge: 46,
      paperBleed: 28,
      pressureCurve: 'firme',
      pressureSensitivity: 85,
      nibAngleDeg: 38,
      nibRoundness: 52,
      cursor: 'pluma',
    },
  },
  {
    id: 'bambu-hoja',
    name: 'Bamboo Leaf Brush',
    description: 'Graceful leaf nib shifting from jade to amber with stroke direction',
    config: {
      ...DEFAULT_PEN_CONFIG,
      presetId: 'bambu-hoja',
      style: 'caligrafia',
      inkPigment: 'jade',
      customColor: '#059669',
      secondaryColor: '#D97706',
      colorMode: 'angulo',
      thicknessPx: 14,
      opacity: 92,
      spacing: 24,
      tipShape: 'hoja',
      angleMode: 'seguir',
      nibAngleDeg: 0,
      tailFlick: 45,
      wetEdge: 26,
      cursor: 'pincel',
    },
  },
  {
    id: 'boceto-cruzado',
    name: 'Cross-Hatch Sketcher',
    description: 'Crisp pen-and-ink cross-hatching with layered multiply depth',
    config: {
      ...DEFAULT_PEN_CONFIG,
      presetId: 'boceto-cruzado',
      style: 'fineliner',
      inkPigment: 'sepia',
      customColor: '#5C3D2E',
      thicknessPx: 12,
      opacity: 84,
      inkDarkness: 88,
      dryMedia: 'rayado-cruz',
      toothScale: 110,
      blendMode: 'multiply',
      echoTrail: 36,
      splatter: 0,
      edgeSoftness: 0,
      cursor: 'lapiz',
      hitBurstStyle: 'caligrafico',
    },
  },
  {
    id: 'sakura-sello',
    name: 'Sakura Blossom',
    description: 'Delicate magenta blossom stamps with luminous echo ribbon and shimmer',
    config: {
      ...DEFAULT_PEN_CONFIG,
      presetId: 'sakura-sello',
      style: 'sumi',
      inkPigment: 'magenta',
      customColor: '#DB2777',
      secondaryColor: '#F59E0B',
      colorMode: 'degradado',
      hueJitter: 18,
      thicknessPx: 15,
      opacity: 92,
      tipShape: 'flor',
      spacing: 52,
      scatterPx: 4.5,
      sizeJitter: 26,
      angleMode: 'aleatorio',
      echoTrail: 45,
      trailGlow: 42,
      sparkleTrail: 58,
      sparkleShape: 'punto',
      cursor: 'anillo',
      cursorColorMode: 'secundario',
    },
  },
];

export function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  if (typeof v !== 'number' || Number.isNaN(v)) return fallback;
  return Math.max(min, Math.min(max, v));
}

function isValidHex(v: unknown): v is string {
  return typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v.trim());
}

export function normalizePenConfig(partial?: Partial<PenConfig> | null): PenConfig {
  const p = partial ?? {};
  const fallbackThickness =
    p.size === 'fino' ? 6 : p.size === 'grueso' ? 17 : DEFAULT_PEN_CONFIG.thicknessPx;
  const fallbackDarkness =
    p.shade === 'gris' ? 62 : p.shade === 'tinta' ? 82 : DEFAULT_PEN_CONFIG.inkDarkness;

  const style: PenStyle =
    p.style === 'caligrafia' || p.style === 'fineliner' || p.style === 'carboncillo'
      ? p.style
      : 'sumi';
  const size: PenSize = p.size === 'fino' || p.size === 'grueso' ? p.size : 'medio';
  const shade: PenShade = p.shade === 'tinta' || p.shade === 'gris' ? p.shade : 'negro';
  const cursor: PenCursor =
    p.cursor === 'lapiz' ||
    p.cursor === 'punto' ||
    p.cursor === 'mira' ||
    p.cursor === 'cruz' ||
    p.cursor === 'pluma' ||
    p.cursor === 'anillo' ||
    p.cursor === 'ninguno'
      ? p.cursor
      : 'pincel';
  const tipShape: PenTipShape =
    p.tipShape === 'lapiz' ||
    p.tipShape === 'cincel' ||
    p.tipShape === 'cerdas' ||
    p.tipShape === 'aerosol' ||
    p.tipShape === 'cuadrado' ||
    p.tipShape === 'diamante' ||
    p.tipShape === 'caligrafico' ||
    p.tipShape === 'hoja' ||
    p.tipShape === 'flor' ||
    p.tipShape === 'estrella' ||
    p.tipShape === 'corazon'
      ? p.tipShape
      : 'redondo';
  const validNamedPigment = PEN_COLOR_PALETTE.find((item) => item.id === p.inkPigment);
  const inkPigment: PenPigment =
    p.inkPigment === 'personalizado'
      ? 'personalizado'
      : validNamedPigment
      ? validNamedPigment.id
      : 'negro';
  const customColor = isValidHex(p.customColor)
    ? p.customColor.toUpperCase()
    : validNamedPigment
    ? validNamedPigment.hex
    : DEFAULT_PEN_CONFIG.customColor;
  const secondaryColor = isValidHex(p.secondaryColor)
    ? p.secondaryColor.toUpperCase()
    : DEFAULT_PEN_CONFIG.secondaryColor;
  const colorMode: PenColorMode =
    p.colorMode === 'degradado' ||
    p.colorMode === 'bicolor' ||
    p.colorMode === 'arcoiris' ||
    p.colorMode === 'velocidad' ||
    p.colorMode === 'presion' ||
    p.colorMode === 'angulo'
      ? p.colorMode
      : 'solido';
  const sparkleShape: PenSparkleShape =
    p.sparkleShape === 'estrella' ||
    p.sparkleShape === 'punto' ||
    p.sparkleShape === 'diamante'
      ? p.sparkleShape
      : 'cruz';
  const cursorColorMode: PenCursorColorMode =
    p.cursorColorMode === 'secundario' || p.cursorColorMode === 'contraste'
      ? p.cursorColorMode
      : 'tinta';
  const dryMedia: PenDryMedia =
    p.dryMedia === 'grafito' || p.dryMedia === 'pastel' || p.dryMedia === 'rayado-cruz'
      ? p.dryMedia
      : 'ninguna';
  const blendMode: PenBlendMode =
    p.blendMode === 'multiply' || p.blendMode === 'lighter' ? p.blendMode : 'normal';
  const capStyle: PenCapStyle = p.capStyle === 'plano' ? 'plano' : 'redondo';
  const pressureCurve: PenPressureCurve =
    p.pressureCurve === 'lineal' || p.pressureCurve === 'firme' || p.pressureCurve === 'ligera'
      ? p.pressureCurve
      : 'suave';
  const angleMode: PenAngleMode =
    p.angleMode === 'seguir' || p.angleMode === 'aleatorio' ? p.angleMode : 'fijo';
  const outlineMode: PenOutlineMode =
    p.outlineMode === 'hueco' || p.outlineMode === 'halo' ? p.outlineMode : 'ninguno';
  const paperTexture: PenPaperTexture =
    p.paperTexture === 'washi' ||
    p.paperTexture === 'lino' ||
    p.paperTexture === 'trama' ||
    p.paperTexture === 'rayado'
      ? p.paperTexture
      : 'ninguna';
  const hitBurstStyle: PenHitBurstStyle =
    p.hitBurstStyle === 'salpicadura' ||
    p.hitBurstStyle === 'caligrafico' ||
    p.hitBurstStyle === 'minimal'
      ? p.hitBurstStyle
      : 'anillos';
  const comboReactive: PenComboReactive =
    p.comboReactive === 'creciente' || p.comboReactive === 'pulso' ? p.comboReactive : 'normal';
  const dashMode: PenDashMode =
    p.dashMode === 'guiones' || p.dashMode === 'puntos' || p.dashMode === 'morse'
      ? p.dashMode
      : 'solido';
  const parallelLines: 1 | 2 | 3 =
    p.parallelLines === 2 ? 2 : p.parallelLines === 3 ? 3 : 1;

  return {
    presetId: typeof p.presetId === 'string' ? p.presetId : DEFAULT_PEN_CONFIG.presetId,
    style,
    size,
    shade,
    cursor,
    inkPigment,
    customColor,
    secondaryColor,
    colorMode,
    capStyle,
    thicknessPx: clampNum(p.thicknessPx, 2, 36, fallbackThickness),
    opacity: clampNum(p.opacity, 10, 100, DEFAULT_PEN_CONFIG.opacity),
    flow: clampNum(p.flow, 15, 100, DEFAULT_PEN_CONFIG.flow),
    spacing: clampNum(p.spacing, 4, 120, DEFAULT_PEN_CONFIG.spacing),
    stabilizer: clampNum(
      typeof p.stabilizer === 'number' && Number.isFinite(p.stabilizer) && p.stabilizer > 5
        ? Math.round(p.stabilizer / 2)
        : p.stabilizer,
      0,
      5,
      DEFAULT_PEN_CONFIG.stabilizer
    ),
    inkDarkness: clampNum(p.inkDarkness, 20, 100, fallbackDarkness),
    hueJitter: clampNum(p.hueJitter, 0, 100, DEFAULT_PEN_CONFIG.hueJitter),
    pressureCurve,
    taperStart: clampNum(p.taperStart, 0, 100, DEFAULT_PEN_CONFIG.taperStart),
    taperEnd: clampNum(p.taperEnd, 0, 100, DEFAULT_PEN_CONFIG.taperEnd),
    startDrop: clampNum(p.startDrop, 0, 100, DEFAULT_PEN_CONFIG.startDrop),
    tailFlick: clampNum(p.tailFlick, 0, 100, DEFAULT_PEN_CONFIG.tailFlick),
    velocityWidth: clampNum(p.velocityWidth, -100, 100, DEFAULT_PEN_CONFIG.velocityWidth),
    velocityOpacity: clampNum(p.velocityOpacity, 0, 100, DEFAULT_PEN_CONFIG.velocityOpacity),
    pressureSensitivity: clampNum(
      p.pressureSensitivity,
      0,
      100,
      DEFAULT_PEN_CONFIG.pressureSensitivity
    ),
    angleMode,
    nibAngleDeg: clampNum(p.nibAngleDeg, 0, 180, DEFAULT_PEN_CONFIG.nibAngleDeg),
    angleJitter: clampNum(p.angleJitter, 0, 100, DEFAULT_PEN_CONFIG.angleJitter),
    nibRoundness: clampNum(p.nibRoundness, 15, 100, DEFAULT_PEN_CONFIG.nibRoundness),
    tipShape,
    paperTexture,
    dryMedia,
    toothScale: clampNum(p.toothScale, 50, 200, DEFAULT_PEN_CONFIG.toothScale),
    textureStrength: clampNum(p.textureStrength, 0, 100, DEFAULT_PEN_CONFIG.textureStrength),
    bristleGrain: clampNum(p.bristleGrain, 0, 100, DEFAULT_PEN_CONFIG.bristleGrain),
    scatterPx: clampNum(p.scatterPx, 0, 24, DEFAULT_PEN_CONFIG.scatterPx),
    sizeJitter: clampNum(p.sizeJitter, 0, 100, DEFAULT_PEN_CONFIG.sizeJitter),
    opacityJitter: clampNum(p.opacityJitter, 0, 100, DEFAULT_PEN_CONFIG.opacityJitter),
    splatter: clampNum(p.splatter, 0, 100, DEFAULT_PEN_CONFIG.splatter),
    edgeSoftness: clampNum(p.edgeSoftness, 0, 100, DEFAULT_PEN_CONFIG.edgeSoftness),
    dashMode,
    parallelLines,
    parallelGapPx: clampNum(p.parallelGapPx, 2, 18, DEFAULT_PEN_CONFIG.parallelGapPx),
    outlineMode,
    outlineWidthPx: clampNum(p.outlineWidthPx, 1, 8, DEFAULT_PEN_CONFIG.outlineWidthPx),
    shadowOffsetPx: clampNum(p.shadowOffsetPx, 0, 12, DEFAULT_PEN_CONFIG.shadowOffsetPx),
    shadowOpacity: clampNum(p.shadowOpacity, 0, 80, DEFAULT_PEN_CONFIG.shadowOpacity),
    sparkleTrail: clampNum(p.sparkleTrail, 0, 100, DEFAULT_PEN_CONFIG.sparkleTrail),
    sparkleShape,
    paperBleed: clampNum(p.paperBleed, 0, 100, DEFAULT_PEN_CONFIG.paperBleed),
    wetEdge: clampNum(p.wetEdge, 0, 100, DEFAULT_PEN_CONFIG.wetEdge),
    blendMode,
    echoTrail: clampNum(p.echoTrail, 0, 100, DEFAULT_PEN_CONFIG.echoTrail),
    trailGlow: clampNum(p.trailGlow, 0, 100, DEFAULT_PEN_CONFIG.trailGlow),
    cursorScale: clampNum(p.cursorScale, 50, 200, DEFAULT_PEN_CONFIG.cursorScale),
    cursorColorMode,
    trailFadeMs: clampNum(p.trailFadeMs, 180, 1200, DEFAULT_PEN_CONFIG.trailFadeMs),
    bloomIntensity: clampNum(p.bloomIntensity, 0, 150, DEFAULT_PEN_CONFIG.bloomIntensity),
    hitBurstStyle,
    comboReactive,
  };
}

export interface PlayModifiers {
  inkTrailMode: InkTrailMode;
  corridorWidthScale: CorridorWidthScale;
  drawFreePosition: boolean;
  previewNextStroke: boolean;
  sfxEnabled: boolean;
  assistsEnabled: boolean;
  autoPlay: boolean;
  audioOffsetMs: number;
  playbackRate: PlaybackRateOption;
  hapticsEnabled: boolean;
  survivalMode: SurvivalMode;
  penConfig: PenConfig;
}

export type LevelDifficulty = 'suave' | 'normal' | 'intenso' | 'maestro';

export const LEVEL_DIFFICULTY_OPTIONS: Array<{ id: LevelDifficulty; label: string }> = [
  { id: 'suave', label: 'Easy' },
  { id: 'normal', label: 'Normal' },
  { id: 'intenso', label: 'Hard' },
  { id: 'maestro', label: 'Master' },
];

export function getDifficultyLabel(difficulty?: LevelDifficulty): string {
  const found = LEVEL_DIFFICULTY_OPTIONS.find((opt) => opt.id === difficulty);
  return found ? found.label : 'Normal';
}

export type LevelAmbientEffect = 'none' | 'ink-dust' | 'petals' | 'rain' | 'embers';
export type LevelPaperTint = 'default' | 'warm' | 'washi' | 'aged' | 'slate';

export interface BgDimZone {
  id: string;
  startTime: number;
  endTime: number;
  dim: number; // 0..90 (%)
  color?: string; // Hex tint color (default '#0A0908')
}

export interface PenChangeZone {
  id: string;
  time: number; // Song second when brush switches
  pen: PenConfig;
  label?: string;
}

export interface VideoOnlyZone {
  id: string;
  startTime: number;
  endTime: number;
}

export interface LevelRecord {
  id: string;
  title: string;
  songArtist?: string;
  author?: string;
  difficulty?: LevelDifficulty;
  coverImage?: string;
  hasBackgroundVideo?: boolean;
  videoFileName?: string;
  videoOpacity?: number; // 15..85 (%)
  videoMuted?: boolean;
  suggestedPen?: PenConfig;
  suggestedPenLabel?: string;
  ambientEffect?: LevelAmbientEffect;
  ambientIntensity?: number; // 10..80 (%)
  paperTint?: LevelPaperTint;
  subtleVignette?: boolean;
  subtleBeatPulse?: boolean;
  leadInSec?: number; // 0..5 seconds before song starts
  showCountdown?: boolean; // Whether to display pre-song countdown numbers (default true)
  bgDimZones?: BgDimZone[];
  penChangeZones?: PenChangeZone[];
  videoOnlyZones?: VideoOnlyZone[];
  minimalPlayUi?: boolean;
  mode: GameMode;
  duration: number;
  bpm: number;
  audioFileName: string;
  directionEvents: DirectionEvent[];
  drawStrokes: DrawStrokeEvent[];
  defaultCorridorWidth: number;
  bestScore: number;
  bestAccuracy: number;
  bestCombo: number;
  playCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface AudioFileRecord {
  levelId: string;
  fileName: string;
  mimeType: string;
  data: ArrayBuffer;
}

export interface VideoFileRecord {
  levelId: string;
  fileName: string;
  mimeType: string;
  data: ArrayBuffer;
}

export interface PlayResult {
  levelId: string;
  levelTitle: string;
  songArtist?: string;
  author?: string;
  difficulty?: LevelDifficulty;
  coverImage?: string;
  mode: GameMode;
  score: number;
  accuracy: number;
  maxCombo: number;
  perfectCount: number;
  goodCount: number;
  missCount: number;
  totalCount: number;
  earlyCount?: number;
  lateCount?: number;
  playbackRate?: PlaybackRateOption;
  survivalMode?: SurvivalMode;
  failed?: boolean;
  wasAuto?: boolean;
}

export type AppView =
  | 'LIBRARY'
  | 'CREATE'
  | 'GUIDE'
  | 'PEN_STUDIO'
  | 'EDITOR_DIRECTIONS'
  | 'EDITOR_DRAW'
  | 'PLAYING'
  | 'RESULTS';
