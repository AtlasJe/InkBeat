import QRCode from 'qrcode';
import jsQR from 'jsqr';
import {
  DEFAULT_PEN_CONFIG,
  normalizePenConfig,
  type CustomPenPreset,
  type PenConfig,
} from '../types/game';
import { getPrimaryColorHex, renderBrushPreviewStrip } from './inkTrail';

const KEY_TO_SHORT: Record<keyof PenConfig, string> = {
  presetId: 'p',
  style: 'st',
  size: 'sz',
  shade: 'sh',
  cursor: 'cu',
  inkPigment: 'pg',
  customColor: 'cc',
  secondaryColor: 'sc',
  colorMode: 'cm',
  capStyle: 'cp',
  thicknessPx: 'th',
  opacity: 'op',
  flow: 'fl',
  spacing: 'sp',
  stabilizer: 'sb',
  inkDarkness: 'dk',
  hueJitter: 'hj',
  pressureCurve: 'pc',
  taperStart: 'ts',
  taperEnd: 'te',
  startDrop: 'sd',
  tailFlick: 'tf2',
  velocityWidth: 'vw',
  velocityOpacity: 'vo',
  pressureSensitivity: 'ps',
  angleMode: 'am',
  nibAngleDeg: 'na',
  angleJitter: 'aj',
  nibRoundness: 'nr',
  tipShape: 'tp',
  paperTexture: 'pt',
  dryMedia: 'dr',
  toothScale: 'ts2',
  textureStrength: 'tx',
  bristleGrain: 'bg',
  scatterPx: 'sx',
  sizeJitter: 'sj',
  opacityJitter: 'oj',
  splatter: 'sl',
  edgeSoftness: 'es',
  dashMode: 'dm',
  parallelLines: 'pl',
  parallelGapPx: 'pg2',
  outlineMode: 'om',
  outlineWidthPx: 'ow',
  shadowOffsetPx: 'so',
  shadowOpacity: 'sa',
  sparkleTrail: 'sk',
  sparkleShape: 'ss',
  paperBleed: 'pb',
  wetEdge: 'we',
  blendMode: 'bm',
  echoTrail: 'et',
  trailGlow: 'tg',
  cursorScale: 'cs',
  cursorColorMode: 'cm2',
  trailFadeMs: 'tf',
  bloomIntensity: 'bl',
  hitBurstStyle: 'hb',
  comboReactive: 'cr',
};

const SHORT_TO_KEY: Record<string, keyof PenConfig> = Object.fromEntries(
  Object.entries(KEY_TO_SHORT).map(([full, short]) => [short, full as keyof PenConfig])
);

function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function base64ToUtf8(b64: string): string {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

/**
 * Encodes only parameters differing from DEFAULT_PEN_CONFIG so QR codes
 * stay compact, low-density, and fast to scan with any camera.
 */
export function encodeBrushCompact(cfg: PenConfig, name?: string): string {
  const diff: Record<string, unknown> = {};
  if (name && name.trim()) {
    diff._n = name.trim().slice(0, 32);
  }
  (Object.keys(KEY_TO_SHORT) as Array<keyof PenConfig>).forEach((key) => {
    if (key === 'presetId') return;
    if (cfg[key] !== DEFAULT_PEN_CONFIG[key]) {
      diff[KEY_TO_SHORT[key]] = cfg[key];
    }
  });
  return `SUMI2:${utf8ToBase64(JSON.stringify(diff))}`;
}

export function decodeBrushAny(raw: string): { name?: string; config: PenConfig } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    if (trimmed.startsWith('SUMI2:')) {
      const jsonStr = base64ToUtf8(trimmed.slice(6));
      const obj = JSON.parse(jsonStr) as Record<string, unknown>;
      if (!obj || typeof obj !== 'object') return null;
      const expanded: Record<string, unknown> = { presetId: 'importado' };
      for (const [k, val] of Object.entries(obj)) {
        const mapped = SHORT_TO_KEY[k];
        if (mapped) expanded[mapped] = val;
      }
      const name = typeof obj._n === 'string' ? obj._n.trim() : undefined;
      return {
        name: name || undefined,
        config: normalizePenConfig(expanded as Partial<PenConfig>),
      };
    }

    let jsonStr = trimmed;
    if (trimmed.startsWith('SUMI1:')) {
      jsonStr = base64ToUtf8(trimmed.slice(6));
    }

    const parsed = JSON.parse(jsonStr) as {
      name?: unknown;
      config?: Partial<PenConfig>;
    } & Partial<PenConfig>;
    if (!parsed || typeof parsed !== 'object') return null;

    if (parsed.config && typeof parsed.config === 'object') {
      const name = typeof parsed.name === 'string' ? parsed.name.trim() : undefined;
      return {
        name: name || undefined,
        config: normalizePenConfig({ ...parsed.config, presetId: 'importado' }),
      };
    }

    return {
      config: normalizePenConfig({ ...parsed, presetId: 'importado' }),
    };
  } catch {
    return null;
  }
}

export function downloadProprietaryBrushFile(cfg: PenConfig, name: string): void {
  const cleanName = name.trim() || 'InkBeat Brush';
  const slug = cleanName
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-|-$/g, '') || 'brush';

  // JSON hidden inside custom SumiBeat proprietary file extension (.sumibrush)
  const payload = {
    magic: 'SUMIBEAT_BRUSH_V1',
    name: cleanName,
    exportedAt: new Date().toISOString(),
    config: cfg,
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/octet-stream',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${slug}.sumibrush`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export type SumiPackEmblem = 'nota-pincel' | 'gota' | 'pluma' | 'onda' | 'compas';

export interface SumiPackMetadata {
  name: string;
  author?: string;
  description?: string;
  accentColor: string;
  emblem: SumiPackEmblem;
}

export function downloadProprietaryBrushPackFile(
  meta: SumiPackMetadata,
  brushes: CustomPenPreset[],
  active?: { name: string; config: PenConfig }
): void {
  const cleanName = meta.name.trim() || 'My Sumi Collection';
  const slug =
    cleanName
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, '-')
      .replace(/^-|-$/g, '') || 'my-brushes';

  const payload = {
    magic: 'SUMIBEAT_BRUSH_PACK_V1',
    format: 'sumibeat-brush-pack-v1',
    name: cleanName,
    author: meta.author?.trim() || undefined,
    description: meta.description?.trim() || undefined,
    accentColor: meta.accentColor || '#0A0A0A',
    emblem: meta.emblem || 'nota-pincel',
    exportedAt: new Date().toISOString(),
    ...(active ? { active } : {}),
    brushes,
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/octet-stream',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${slug}.sumipack`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function renderQRToCanvas(
  canvas: HTMLCanvasElement,
  payload: string,
  sizePx = 220
): Promise<void> {
  await QRCode.toCanvas(canvas, payload, {
    width: sizePx,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#0A0A0A',
      light: '#FFFFFF',
    },
  });
}

export async function downloadBrushQRCardPng(
  cfg: PenConfig,
  name: string
): Promise<void> {
  const cleanName = name.trim() || 'InkBeat Brush';
  const payload = encodeBrushCompact(cfg, cleanName);

  const cardW = 620;
  const cardH = 340;
  const card = document.createElement('canvas');
  card.width = cardW;
  card.height = cardH;
  const ctx = card.getContext('2d');
  if (!ctx) return;

  // Background & crisp outer frame
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, cardW, cardH);
  ctx.strokeStyle = '#0A0A0A';
  ctx.lineWidth = 4;
  ctx.strokeRect(10, 10, cardW - 20, cardH - 20);

  // Inner registration hairline
  ctx.strokeStyle = '#E5E5E5';
  ctx.lineWidth = 1;
  ctx.strokeRect(20, 20, cardW - 40, cardH - 40);

  // Left column: Mini Brush-Note emblem + Title + Color Swatch + Stroke Preview + Specs
  const leftX = 38;
  const leftW = 310;

  ctx.save();
  ctx.translate(leftX, 34);
  ctx.scale(0.62, 0.62);
  ctx.fillStyle = '#0A0A0A';
  ctx.fill(
    new Path2D(
      'M15.1 4.2C15.9 4.2 16.4 4.8 16.7 5.6C18 8.2 23.8 10.2 23.8 15.9C23.8 18.4 22.4 20.6 20.6 21.6C21.6 19.5 21.8 17.2 20.7 15.1C19.8 13.4 18.1 12.2 16.5 11.4V17.5H13.9L14.5 5.3C14.6 4.6 14.8 4.2 15.1 4.2Z'
    )
  );
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = '#0A0A0A';
  ctx.lineWidth = 1.2;
  const ferrule = new Path2D('M13.6 17.8H16.8L17.2 21.1H13.2L13.6 17.8Z');
  ctx.fill(ferrule);
  ctx.stroke(ferrule);
  ctx.fillStyle = '#0A0A0A';
  ctx.fill(
    new Path2D(
      'M13.3 21C10.4 21.1 8.7 23.4 7 25.9C9.8 27.2 13.8 26.9 15.8 24.7C16.9 23.5 17.2 22 16.9 21H13.3Z'
    )
  );
  ctx.restore();

  ctx.fillStyle = '#525252';
  ctx.font = '700 11px "JetBrains Mono", monospace';
  ctx.fillText('INKBEAT · BRUSH CARD', leftX + 24, 48);

  // Color dot + Brush Title
  const colorHex = getPrimaryColorHex(cfg);
  ctx.fillStyle = colorHex;
  ctx.beginPath();
  ctx.arc(leftX + 8, 76, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#0A0A0A';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = '#0A0A0A';
  ctx.font = '800 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(cleanName.slice(0, 22), leftX + 24, 84);

  // Live S-curve preview box
  const prevCanvas = document.createElement('canvas');
  prevCanvas.width = leftW;
  prevCanvas.height = 112;
  const pCtx = prevCanvas.getContext('2d');
  if (pCtx) {
    renderBrushPreviewStrip(pCtx, leftW, 112, cfg);
    ctx.drawImage(prevCanvas, leftX, 108);
  }
  ctx.strokeStyle = '#D4D4D4';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(leftX, 108, leftW, 112);

  // Brush metadata
  ctx.fillStyle = '#0A0A0A';
  ctx.font = '600 12px "JetBrains Mono", monospace';
  ctx.fillText(
    `${cfg.thicknessPx}px · ${cfg.tipShape.toUpperCase()} · ${cfg.opacity}% OP`,
    leftX,
    248
  );
  ctx.fillStyle = '#525252';
  ctx.font = '500 11px "DM Sans", sans-serif';
  ctx.fillText(
    `Color ${colorHex} · Stabilizer ${cfg.stabilizer}`,
    leftX,
    270
  );
  ctx.fillText('Import this QR card directly into InkBeat.', leftX, 298);

  // Right column: Crisp scannable QR code
  const qrCanvas = document.createElement('canvas');
  await renderQRToCanvas(qrCanvas, payload, 224);
  const qrX = cardW - 38 - 224;
  const qrY = 58;
  ctx.drawImage(qrCanvas, qrX, qrY);
  ctx.strokeStyle = '#E5E5E5';
  ctx.lineWidth = 1;
  ctx.strokeRect(qrX, qrY, 224, 224);

  ctx.fillStyle = '#525252';
  ctx.font = '600 10px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('SCAN OR IMPORT PNG', qrX + 112, 300);

  const slug =
    cleanName
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, '-')
      .replace(/^-|-$/g, '') || 'brush';

  const url = card.toDataURL('image/png');
  const a = document.createElement('a');
  a.href = url;
  a.download = `${slug}-qr.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export async function decodeBrushFromQRImage(
  file: File
): Promise<{ name?: string; config: PenConfig } | null> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not load image'));
      el.src = url;
    });

    const attempts = [1, 0.65, 1.5];
    for (const scale of attempts) {
      const w = Math.max(64, Math.min(1400, Math.round(img.width * scale)));
      const h = Math.max(64, Math.min(1400, Math.round(img.height * scale)));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      const imageData = ctx.getImageData(0, 0, w, h);
      const qr = jsQR(imageData.data, imageData.width, imageData.height, {
        inversionAttempts: 'attemptBoth',
      });
      if (qr?.data) {
        const parsed = decodeBrushAny(qr.data);
        if (parsed) return parsed;
      }
    }
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}
