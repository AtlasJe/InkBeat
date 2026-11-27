import type { AudioFileRecord, LevelRecord, VideoFileRecord } from '../types/game';

const DB_NAME = 'sumibeat-local-db';
const DB_VERSION = 2;
const LEVELS_STORE = 'levels';
const AUDIO_STORE = 'audioFiles';
const VIDEO_STORE = 'videoFiles';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(LEVELS_STORE)) {
        const store = db.createObjectStore(LEVELS_STORE, { keyPath: 'id' });
        store.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(AUDIO_STORE)) {
        db.createObjectStore(AUDIO_STORE, { keyPath: 'levelId' });
      }
      if (!db.objectStoreNames.contains(VIDEO_STORE)) {
        db.createObjectStore(VIDEO_STORE, { keyPath: 'levelId' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('No se pudo abrir IndexedDB'));
  });
}

export async function listLevels(): Promise<LevelRecord[]> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(LEVELS_STORE, 'readonly');
    const store = tx.objectStore(LEVELS_STORE);
    const req = store.getAll();
    req.onsuccess = () => {
      const records = (req.result as LevelRecord[]) ?? [];
      records.sort((a, b) => b.updatedAt - a.updatedAt);
      resolve(records);
    };
    req.onerror = () => reject(req.error ?? new Error('Error al leer niveles'));
  });
}

export async function getLevelWithAudio(
  levelId: string
): Promise<{ level: LevelRecord; audio: AudioFileRecord } | null> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([LEVELS_STORE, AUDIO_STORE], 'readonly');
    const levelReq = tx.objectStore(LEVELS_STORE).get(levelId);
    const audioReq = tx.objectStore(AUDIO_STORE).get(levelId);

    let level: LevelRecord | undefined;
    let audio: AudioFileRecord | undefined;

    levelReq.onsuccess = () => {
      level = levelReq.result as LevelRecord | undefined;
    };
    audioReq.onsuccess = () => {
      audio = audioReq.result as AudioFileRecord | undefined;
    };

    tx.oncomplete = () => {
      if (!level || !audio) {
        resolve(null);
      } else {
        resolve({ level, audio });
      }
    };
    tx.onerror = () => reject(tx.error ?? new Error('Error al cargar el nivel'));
  });
}

export async function getLevelVideo(levelId: string): Promise<VideoFileRecord | null> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(VIDEO_STORE, 'readonly');
    const req = tx.objectStore(VIDEO_STORE).get(levelId);
    req.onsuccess = () => {
      resolve((req.result as VideoFileRecord | undefined) ?? null);
    };
    req.onerror = () => reject(req.error ?? new Error('Error al cargar el video de fondo'));
  });
}

export async function saveLevelVideo(video: VideoFileRecord): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(VIDEO_STORE, 'readwrite');
    tx.objectStore(VIDEO_STORE).put(video);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Error al guardar el video de fondo'));
  });
}

export async function deleteLevelVideo(levelId: string): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(VIDEO_STORE, 'readwrite');
    tx.objectStore(VIDEO_STORE).delete(levelId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Error al eliminar el video de fondo'));
  });
}

export async function saveLevel(
  level: LevelRecord,
  audio?: AudioFileRecord,
  video?: VideoFileRecord
): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const stores = [LEVELS_STORE];
    if (audio) stores.push(AUDIO_STORE);
    if (video) stores.push(VIDEO_STORE);
    const tx = db.transaction(stores, 'readwrite');
    tx.objectStore(LEVELS_STORE).put({ ...level, updatedAt: Date.now() });
    if (audio) {
      tx.objectStore(AUDIO_STORE).put(audio);
    }
    if (video) {
      tx.objectStore(VIDEO_STORE).put(video);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Error al guardar el nivel'));
  });
}

export async function updateLevelScore(
  levelId: string,
  score: number,
  accuracy: number,
  combo: number
): Promise<LevelRecord | null> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(LEVELS_STORE, 'readwrite');
    const store = tx.objectStore(LEVELS_STORE);
    const req = store.get(levelId);

    let updated: LevelRecord | null = null;
    req.onsuccess = () => {
      const existing = req.result as LevelRecord | undefined;
      if (!existing) return;
      updated = {
        ...existing,
        bestScore: Math.max(existing.bestScore, score),
        bestAccuracy: Math.max(existing.bestAccuracy, accuracy),
        bestCombo: Math.max(existing.bestCombo, combo),
        playCount: (existing.playCount || 0) + 1,
        updatedAt: Date.now(),
      };
      store.put(updated);
    };

    tx.oncomplete = () => resolve(updated);
    tx.onerror = () => reject(tx.error ?? new Error('Error al actualizar puntuación'));
  });
}

export async function duplicateLevel(levelId: string): Promise<LevelRecord | null> {
  const existing = await getLevelWithAudio(levelId);
  if (!existing) return null;
  const existingVideo = await getLevelVideo(levelId);

  const newId = crypto.randomUUID();
  const now = Date.now();
  const clonedLevel: LevelRecord = {
    ...structuredClone(existing.level),
    id: newId,
    title: `${existing.level.title} (Copia)`,
    bestScore: 0,
    bestAccuracy: 0,
    bestCombo: 0,
    playCount: 0,
    createdAt: now,
    updatedAt: now,
  };

  const clonedAudio: AudioFileRecord = {
    levelId: newId,
    fileName: existing.audio.fileName,
    mimeType: existing.audio.mimeType,
    data: existing.audio.data.slice(0),
  };

  const clonedVideo: VideoFileRecord | undefined = existingVideo
    ? {
        levelId: newId,
        fileName: existingVideo.fileName,
        mimeType: existingVideo.mimeType,
        data: existingVideo.data.slice(0),
      }
    : undefined;

  await saveLevel(clonedLevel, clonedAudio, clonedVideo);
  return clonedLevel;
}

export async function deleteLevel(levelId: string): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([LEVELS_STORE, AUDIO_STORE, VIDEO_STORE], 'readwrite');
    tx.objectStore(LEVELS_STORE).delete(levelId);
    tx.objectStore(AUDIO_STORE).delete(levelId);
    tx.objectStore(VIDEO_STORE).delete(levelId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Error al eliminar nivel'));
  });
}

export async function clearAllLevels(): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([LEVELS_STORE, AUDIO_STORE, VIDEO_STORE], 'readwrite');
    tx.objectStore(LEVELS_STORE).clear();
    tx.objectStore(AUDIO_STORE).clear();
    tx.objectStore(VIDEO_STORE).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Error al borrar todos los niveles'));
  });
}

