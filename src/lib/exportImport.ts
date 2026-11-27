import { getLevelVideo, getLevelWithAudio, listLevels, saveLevel } from './storage';
import type { AudioFileRecord, LevelRecord, VideoFileRecord } from '../types/game';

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
      .slice(0, 48) || 'nivel-inkbeat'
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

  triggerJsonDownload(payload, `inkbeat-biblioteca-${dateTag}.sumibeat.json`);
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
    throw new Error('El archivo no tiene formato JSON válido de InkBeat.');
  }

  let entries: ExportedLevelEntry[] = [];
  if (parsed.format === 'sumibeat-level' && isValidEntry(parsed.entry)) {
    entries = [parsed.entry];
  } else if (parsed.format === 'sumibeat-bundle' && Array.isArray(parsed.entries)) {
    entries = parsed.entries.filter(isValidEntry);
  } else {
    throw new Error('El archivo seleccionado no corresponde a un nivel exportado de InkBeat.');
  }

  if (entries.length === 0) {
    throw new Error('No se encontraron niveles válidos dentro del archivo.');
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

    const levelRecord: LevelRecord = {
      ...item.level,
      id: newId,
      hasBackgroundVideo: Boolean(videoRecord),
      videoFileName: videoRecord ? videoRecord.fileName : undefined,
      directionEvents: Array.isArray(item.level.directionEvents) ? item.level.directionEvents : [],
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
