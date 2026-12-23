import { translateText } from './i18n';
import { getLevelVideo, getLevelWithAudio, listLevels, saveLevel } from './storage';
import {
  normalizeFlickEvents,
  normalizePenConfig,
  type AudioFileRecord,
  type BgDimZone,
  type LevelAmbientEffect,
  type LevelPaperTint,
  type LevelRecord,
  type PenChangeZone,
  type VideoFileRecord,
  type VideoOnlyZone,
} from '../types/game';

interface ExportedLevelEntry {
  level: LevelRecord;
  audio: {
    fileName: string;
    mimeType: string;
    base64Data: string;
  };
  video?: {
    fileName: string;
    mimeType: string;
    base64Data: string;
  };
}

interface SingleLevelExportFile {
  format: 'sumibeat-level';
  version: 1;
  exportedAt: string;
  entry: ExportedLevelEntry;
}

interface BundleExportFile {
  format: 'sumibeat-bundle';
  version: 1;
  exportedAt: string;
  entries: ExportedLevelEntry[];
}

type AnyExportFile = SingleLevelExportFile | BundleExportFile;

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function sanitizeFileSlug(name: string): string {
  return (
    name
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'inkbeat-level'
  );
}

function triggerJsonDownload(payload: unknown, fileName: string): void {
  const json = JSON.stringify(payload);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function exportSingleLevel(
  levelId: string,
  overrideLevel?: LevelRecord
): Promise<boolean> {
  const full = await getLevelWithAudio(levelId);
  if (!full) return false;
  const video = await getLevelVideo(levelId);

  const levelData = overrideLevel ?? full.level;
  const payload: SingleLevelExportFile = {
    format: 'sumibeat-level',
    version: 1,
    exportedAt: new Date().toISOString(),
    entry: {
      level: levelData,
      audio: {
        fileName: full.audio.fileName,
        mimeType: full.audio.mimeType,
        base64Data: arrayBufferToBase64(full.audio.data),
      },
      ...(video
        ? {
            video: {
              fileName: video.fileName,
              mimeType: video.mimeType,
              base64Data: arrayBufferToBase64(video.data),
            },
          }
        : {}),
    },
  };

  triggerJsonDownload(payload, `${sanitizeFileSlug(levelData.title)}.sumibeat.json`);
  return true;
}

export async function exportAllLevels(): Promise<number> {
  const all = await listLevels();
  const entries: ExportedLevelEntry[] = [];

  for (const lvl of all) {
    const full = await getLevelWithAudio(lvl.id);
    if (!full) continue;
    const video = await getLevelVideo(lvl.id);
    entries.push({
      level: full.level,
      audio: {
        fileName: full.audio.fileName,
        mimeType: full.audio.mimeType,
        base64Data: arrayBufferToBase64(full.audio.data),
      },
      ...(video
        ? {
            video: {
              fileName: video.fileName,
              mimeType: video.mimeType,
              base64Data: arrayBufferToBase64(video.data),
            },
          }
        : {}),
    });
  }

  if (entries.length === 0) return 0;

  const dateTag = new Date().toISOString().slice(0, 10);
  const payload: BundleExportFile = {
    format: 'sumibeat-bundle',
    version: 1,
    exportedAt: new Date().toISOString(),
    entries,
  };

  triggerJsonDownload(payload, `inkbeat-library-${dateTag}.sumibeat.json`);
  return entries.length;
}

function isValidEntry(raw: unknown): raw is ExportedLevelEntry {
  if (!raw || typeof raw !== 'object') return false;
  const candidate = raw as Partial<ExportedLevelEntry>;
  if (!candidate.level || !candidate.audio) return false;
  if (typeof candidate.level.title !== 'string') return false;
  if (candidate.level.mode !== 'directions' && candidate.level.mode !== 'draw') return false;
  if (typeof candidate.audio.base64Data !== 'string' || !candidate.audio.base64Data) return false;
  return true;
}

export async function importSumiBeatFile(file: File): Promise<LevelRecord[]> {
  const text = await file.text();
  let parsed: AnyExportFile;
  try {
    parsed = JSON.parse(text) as AnyExportFile;
  } catch {
    throw new Error(
      translateText(
        'File does not have a valid InkBeat JSON format.',
        'El archivo no tiene un formato JSON válido de InkBeat.'
      )
    );
  }

  let entries: ExportedLevelEntry[] = [];
  if (parsed.format === 'sumibeat-level' && isValidEntry(parsed.entry)) {
    entries = [parsed.entry];
  } else if (parsed.format === 'sumibeat-bundle' && Array.isArray(parsed.entries)) {
    entries = parsed.entries.filter(isValidEntry);
  } else {
    throw new Error(
      translateText(
        'The selected file is not an exported InkBeat level or bundle.',
        'El archivo seleccionado no es un nivel o paquete exportado de InkBeat.'
      )
    );
  }

  if (entries.length === 0) {
    throw new Error(
      translateText(
        'No valid levels found inside the file.',
        'No se encontraron niveles válidos dentro del archivo.'
      )
    );
  }

  const imported: LevelRecord[] = [];
  for (const item of entries) {
    const newId = crypto.randomUUID();
    const now = Date.now();
    const audioBuffer = base64ToArrayBuffer(item.audio.base64Data);

    let videoRecord: VideoFileRecord | undefined;
    if (item.video && typeof item.video.base64Data === 'string' && item.video.base64Data) {
      videoRecord = {
        levelId: newId,
        fileName: item.video.fileName || 'fondo.mp4',
        mimeType: item.video.mimeType || 'video/mp4',
        data: base64ToArrayBuffer(item.video.base64Data),
      };
    }

    const rawAmbient = item.level.ambientEffect;
    const ambientEffect: LevelAmbientEffect =
      rawAmbient === 'ink-dust' ||
      rawAmbient === 'petals' ||
      rawAmbient === 'rain' ||
      rawAmbient === 'embers'
        ? rawAmbient
        : 'none';
    const rawTint = item.level.paperTint;
    const paperTint: LevelPaperTint =
      rawTint === 'warm' ||
      rawTint === 'washi' ||
      rawTint === 'aged' ||
      rawTint === 'slate'
        ? rawTint
        : 'default';

    const levelRecord: LevelRecord = {
      ...item.level,
      id: newId,
      songArtist:
        typeof item.level.songArtist === 'string'
          ? item.level.songArtist.trim().slice(0, 64) || undefined
          : undefined,
      hasBackgroundVideo: Boolean(videoRecord),
      videoFileName: videoRecord ? videoRecord.fileName : undefined,
      suggestedPen: item.level.suggestedPen
        ? normalizePenConfig(item.level.suggestedPen)
        : undefined,
      suggestedPenLabel:
        typeof item.level.suggestedPenLabel === 'string'
          ? item.level.suggestedPenLabel.trim().slice(0, 48) || undefined
          : undefined,
      ambientEffect,
      ambientIntensity:
        typeof item.level.ambientIntensity === 'number'
          ? Math.max(10, Math.min(80, Math.round(item.level.ambientIntensity)))
          : 35,
      paperTint,
      subtleVignette: Boolean(item.level.subtleVignette),
      subtleBeatPulse: Boolean(item.level.subtleBeatPulse),
      leadInSec:
        typeof item.level.leadInSec === 'number' && item.level.leadInSec >= 1
          ? Math.min(5, Math.round(item.level.leadInSec))
          : 2,
      showCountdown: false,
      bgDimZones: Array.isArray(item.level.bgDimZones)
        ? item.level.bgDimZones
            .filter(
              (z): z is BgDimZone =>
                Boolean(z) &&
                typeof z.startTime === 'number' &&
                typeof z.endTime === 'number' &&
                typeof z.dim === 'number'
            )
            .map((z) => {
              const startTime = Math.max(0, Math.round(z.startTime * 100) / 100);
              const endTime = Math.max(startTime + 0.2, Math.round(z.endTime * 100) / 100);
              return {
                id: typeof z.id === 'string' && z.id ? z.id : crypto.randomUUID(),
                startTime,
                endTime,
                dim: Math.max(0, Math.min(90, Math.round(z.dim))),
                ...(typeof z.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(z.color)
                  ? { color: z.color.toUpperCase() }
                  : {}),
              };
            })
            .sort((a, b) => a.startTime - b.startTime)
        : undefined,
      penChangeZones: Array.isArray(item.level.penChangeZones)
        ? item.level.penChangeZones
            .filter(
              (z): z is PenChangeZone =>
                Boolean(z) && typeof z.time === 'number' && Boolean(z.pen)
            )
            .map((z) => ({
              id: typeof z.id === 'string' && z.id ? z.id : crypto.randomUUID(),
              time: Math.max(0, Math.round(z.time * 100) / 100),
              pen: normalizePenConfig(z.pen),
              ...(typeof z.label === 'string' && z.label.trim()
                ? { label: z.label.trim().slice(0, 48) }
                : {}),
            }))
            .sort((a, b) => a.time - b.time)
        : undefined,
      videoOnlyZones: Array.isArray(item.level.videoOnlyZones)
        ? item.level.videoOnlyZones
            .filter(
              (z): z is VideoOnlyZone =>
                Boolean(z) &&
                typeof z.startTime === 'number' &&
                typeof z.endTime === 'number'
            )
            .map((z) => {
              const startTime = Math.max(0, Math.round(z.startTime * 100) / 100);
              const endTime = Math.max(startTime + 0.2, Math.round(z.endTime * 100) / 100);
              return {
                id: typeof z.id === 'string' && z.id ? z.id : crypto.randomUUID(),
                startTime,
                endTime,
              };
            })
            .sort((a, b) => a.startTime - b.startTime)
        : undefined,
      minimalPlayUi: Boolean(item.level.minimalPlayUi),
      directionEvents: Array.isArray(item.level.directionEvents)
        ? normalizeFlickEvents(item.level.directionEvents)
        : [],
      drawStrokes: Array.isArray(item.level.drawStrokes) ? item.level.drawStrokes : [],
      bestScore: Number(item.level.bestScore) || 0,
      bestAccuracy: Number(item.level.bestAccuracy) || 0,
      bestCombo: Number(item.level.bestCombo) || 0,
      playCount: Number(item.level.playCount) || 0,
      createdAt: item.level.createdAt || now,
      updatedAt: now,
    };

    const audioRecord: AudioFileRecord = {
      levelId: newId,
      fileName: item.audio.fileName || 'audio.mp3',
      mimeType: item.audio.mimeType || 'audio/mpeg',
      data: audioBuffer,
    };

    await saveLevel(levelRecord, audioRecord, videoRecord);
    imported.push(levelRecord);
  }

  return imported;
}
