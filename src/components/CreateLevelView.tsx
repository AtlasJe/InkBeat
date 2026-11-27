import { useRef, useState } from 'react';
import { Film, Image as ImageIcon, Music, Trash2, Upload } from 'lucide-react';
import { AudioEngine } from '../lib/audioEngine';
import { formatTime } from '../lib/format';
import {
  inferVideoMimeType,
  isSupportedVideoFile,
  resizeCoverImageToDataUrl,
} from '../lib/mediaUtils';
import {
  LEVEL_DIFFICULTY_OPTIONS,
  type AudioFileRecord,
  type GameMode,
  type LevelDifficulty,
  type LevelRecord,
  type VideoFileRecord,
} from '../types/game';

interface CreateLevelViewProps {
  onCancel: () => void;
  onCreated: (
    level: LevelRecord,
    audio: AudioFileRecord,
    peaks: number[],
    video?: VideoFileRecord
  ) => Promise<void>;
}

export function CreateLevelView({ onCancel, onCreated }: CreateLevelViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);

  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [difficulty, setDifficulty] = useState<LevelDifficulty>('normal');
  const [coverImage, setCoverImage] = useState<string | undefined>(undefined);
  const [mode, setMode] = useState<GameMode>('directions');
  const [bpm, setBpm] = useState(120);
  const [audioFile, setAudioFile] = useState<{
    fileName: string;
    mimeType: string;
    data: ArrayBuffer;
    duration: number;
    peaks: number[];
  } | null>(null);
  const [videoFile, setVideoFile] = useState<{
    fileName: string;
    mimeType: string;
    data: ArrayBuffer;
  } | null>(null);
  const [videoOpacity, setVideoOpacity] = useState(42);
  const [videoMuted, setVideoMuted] = useState(true);
  const [isDecoding, setIsDecoding] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleFileSelected = async (file: File | undefined) => {
    if (!file) return;
    setErrorMsg(null);

    const lower = file.name.toLowerCase();
    const validExt =
      lower.endsWith('.mp3') || lower.endsWith('.wav') || lower.endsWith('.ogg');
    const validMime =
      file.type === 'audio/mpeg' ||
      file.type === 'audio/mp3' ||
      file.type === 'audio/wav' ||
      file.type === 'audio/wave' ||
      file.type === 'audio/x-wav' ||
      file.type === 'audio/ogg' ||
      file.type === 'application/ogg';

    if (!validExt && !validMime) {
      setErrorMsg('Selecciona un archivo de audio válido en formato MP3, WAV u OGG.');
      return;
    }

    setIsDecoding(true);
    try {
      const arrayBuffer = await file.arrayBuffer();
      const engine = new AudioEngine();
      const decoded = await engine.loadArrayBuffer(arrayBuffer);
      engine.dispose();

      setAudioFile({
        fileName: file.name,
        mimeType:
          file.type ||
          (lower.endsWith('.ogg')
            ? 'audio/ogg'
            : lower.endsWith('.wav')
              ? 'audio/wav'
              : 'audio/mpeg'),
        data: arrayBuffer,
        duration: decoded.duration,
        peaks: decoded.peaks,
      });

      if (!title.trim()) {
        const cleanName = file.name.replace(/\.(mp3|wav|ogg)$/i, '').replace(/[_-]+/g, ' ');
        setTitle(cleanName);
      }
    } catch {
      setErrorMsg('No se pudo decodificar este archivo de audio. Prueba otro MP3, WAV u OGG.');
    } finally {
      setIsDecoding(false);
    }
  };

  const handleCoverSelected = async (file: File | undefined) => {
    if (!file) return;
    setErrorMsg(null);
    try {
      const dataUrl = await resizeCoverImageToDataUrl(file);
      setCoverImage(dataUrl);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo procesar la imagen de portada.');
    } finally {
      if (coverInputRef.current) coverInputRef.current.value = '';
    }
  };

  const handleVideoSelected = async (file: File | undefined) => {
    if (!file) return;
    setErrorMsg(null);
    if (!isSupportedVideoFile(file)) {
      setErrorMsg('Selecciona un video válido (MP4, WebM, MOV o M4V).');
      return;
    }
    try {
      const data = await file.arrayBuffer();
      setVideoFile({
        fileName: file.name,
        mimeType: inferVideoMimeType(file),
        data,
      });
    } catch {
      setErrorMsg('No se pudo cargar el archivo de video seleccionado.');
    } finally {
      if (videoInputRef.current) videoInputRef.current.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!audioFile) {
      setErrorMsg('Debes subir un archivo MP3, WAV u OGG para componer tu nivel.');
      return;
    }
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setErrorMsg('Escribe un título para el nivel.');
      return;
    }

    setIsSaving(true);
    setErrorMsg(null);
    try {
      const id = crypto.randomUUID();
      const now = Date.now();
      const level: LevelRecord = {
        id,
        title: trimmedTitle,
        author: author.trim() || undefined,
        difficulty,
        coverImage,
        hasBackgroundVideo: Boolean(videoFile),
        videoFileName: videoFile?.fileName,
        videoOpacity: Math.max(15, Math.min(85, Math.round(videoOpacity))),
        videoMuted,
        mode,
        duration: audioFile.duration,
        bpm: Math.max(40, Math.min(260, Number(bpm) || 120)),
        audioFileName: audioFile.fileName,
        directionEvents: [],
        drawStrokes: [],
        defaultCorridorWidth: 0.058,
        bestScore: 0,
        bestAccuracy: 0,
        bestCombo: 0,
        playCount: 0,
        createdAt: now,
        updatedAt: now,
      };

      const audioRecord: AudioFileRecord = {
        levelId: id,
        fileName: audioFile.fileName,
        mimeType: audioFile.mimeType,
        data: audioFile.data,
      };

      const videoRecord: VideoFileRecord | undefined = videoFile
        ? {
            levelId: id,
            fileName: videoFile.fileName,
            mimeType: videoFile.mimeType,
            data: videoFile.data,
          }
        : undefined;

      await onCreated(level, audioRecord, audioFile.peaks, videoRecord);
    } catch {
      setErrorMsg('No se pudo guardar el nivel en el almacenamiento local.');
      setIsSaving(false);
    }
  };

  return (
    <main className="w-full px-3.5 py-4 sm:px-5 sm:py-6">
      <div className="mb-5 border-b border-[#E5E5E5] pb-4">
        <h1 className="font-display text-xl font-bold tracking-tight text-[#0A0A0A] [text-wrap:balance] sm:text-2xl">
          Componer nuevo nivel desde cero
        </h1>
        <p className="mt-1.5 text-xs sm:text-sm text-[#525252]">
          Sube tu archivo MP3, WAV u OGG, personaliza su portada, dificultad o video de fondo y abre el editor táctil.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="sumi-sheet space-y-6 border border-[#E5E5E5] bg-[#FFFFFF] p-4 sm:p-6">
        {/* Audio Upload */}
        <div>
          <label className="block text-sm font-semibold text-[#0A0A0A]">
            1. Pista de audio (MP3, WAV u OGG)
          </label>
          <input
            ref={fileInputRef}
            type="file"
            accept=".mp3,.wav,.ogg,audio/mpeg,audio/wav,audio/ogg,application/ogg"
            className="hidden"
            onChange={(e) => void handleFileSelected(e.target.files?.[0])}
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="mt-2.5 flex w-full flex-col items-center justify-center border border-dashed border-[#A3A3A3] bg-[#FAFAFA] px-4 py-6 text-center cursor-pointer transition-colors hover:border-[#0A0A0A] hover:bg-[#F3F3F3] sm:px-6 sm:py-8"
          >
            {isDecoding ? (
              <span className="text-sm font-medium text-[#0A0A0A]">
                Analizando forma de onda del audio...
              </span>
            ) : audioFile ? (
              <div className="flex flex-col items-center gap-1.5">
                <Music className="h-5 w-5 text-[#0A0A0A]" />
                <span className="text-sm font-semibold text-[#0A0A0A]">
                  {audioFile.fileName}
                </span>
                <span className="font-mono text-xs tabular-nums text-[#525252]">
                  Duración: {formatTime(audioFile.duration)} · Toca para cambiar archivo
                </span>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-2">
                <Upload className="h-5 w-5 text-[#0A0A0A]" />
                <span className="text-sm font-medium text-[#0A0A0A]">
                  Seleccionar archivo MP3, WAV u OGG del dispositivo
                </span>
                <span className="text-xs text-[#525252]">
                  El archivo se guarda localmente en este navegador mediante IndexedDB
                </span>
              </div>
            )}
          </button>
        </div>

        {/* Title, Author & Cover */}
        <div className="grid gap-5 sm:grid-cols-[auto_1fr] sm:items-start">
          <div>
            <span className="block text-sm font-semibold text-[#0A0A0A]">
              Portada (opcional)
            </span>
            <input
              ref={coverInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
              className="hidden"
              onChange={(e) => void handleCoverSelected(e.target.files?.[0])}
            />
            <div className="mt-2 flex items-center gap-3 sm:flex-col sm:items-start sm:gap-2">
              <button
                type="button"
                onClick={() => coverInputRef.current?.click()}
                className="flex h-24 w-24 items-center justify-center overflow-hidden border border-dashed border-[#A3A3A3] bg-[#FAFAFA] cursor-pointer hover:border-[#0A0A0A]"
                title="Subir imagen de portada"
              >
                {coverImage ? (
                  <img
                    src={coverImage}
                    alt="Portada"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex flex-col items-center gap-1 text-[#525252]">
                    <ImageIcon className="h-5 w-5" />
                    <span className="text-[11px]">Subir</span>
                  </div>
                )}
              </button>
              {coverImage && (
                <button
                  type="button"
                  onClick={() => setCoverImage(undefined)}
                  className="inline-flex items-center gap-1 text-xs text-[#525252] cursor-pointer hover:text-[#0A0A0A]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Quitar</span>
                </button>
              )}
            </div>
          </div>

          <div className="space-y-4 min-w-0">
            <div>
              <label htmlFor="level-title" className="block text-sm font-semibold text-[#0A0A0A]">
                2. Título del nivel
              </label>
              <input
                id="level-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ej. Estudio en tinta #1"
                maxLength={80}
                className="mt-2 w-full border border-[#D4D4D4] bg-[#FFFFFF] px-4 py-2.5 text-sm text-[#0A0A0A] placeholder:text-[#A3A3A3] focus:border-[#0A0A0A] focus:outline-none"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="level-author" className="block text-xs font-semibold text-[#0A0A0A]">
                  Autor / Creador (opcional)
                </label>
                <input
                  id="level-author"
                  type="text"
                  value={author}
                  onChange={(e) => setAuthor(e.target.value)}
                  placeholder="Tu nombre o alias"
                  maxLength={48}
                  className="mt-1.5 w-full border border-[#D4D4D4] bg-[#FFFFFF] px-3.5 py-2 text-sm text-[#0A0A0A] placeholder:text-[#A3A3A3] focus:border-[#0A0A0A] focus:outline-none"
                />
              </div>

              <div>
                <span className="block text-xs font-semibold text-[#0A0A0A]">
                  Dificultad
                </span>
                <div className="mt-1.5 grid grid-cols-4 border border-[#D4D4D4] bg-[#FAFAFA] p-0.5">
                  {LEVEL_DIFFICULTY_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setDifficulty(opt.id)}
                      className={`py-2 text-xs font-medium cursor-pointer transition-colors ${
                        difficulty === opt.id
                          ? 'bg-[#0A0A0A] text-[#FFFFFF]'
                          : 'text-[#525252] hover:text-[#0A0A0A]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Mode selection */}
        <div>
          <span className="block text-sm font-semibold text-[#0A0A0A]">
            3. Modo de juego y editor
          </span>
          <div className="mt-2.5 grid gap-4 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setMode('directions')}
              className={`border p-5 text-left cursor-pointer transition-colors ${
                mode === 'directions'
                  ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                  : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A] hover:border-[#0A0A0A]'
              }`}
            >
              <div className="font-display text-base font-semibold">8 Direcciones</div>
              <p
                className={`mt-1.5 text-xs leading-relaxed ${
                  mode === 'directions' ? 'text-[#D4D4D4]' : 'text-[#525252]'
                }`}
              >
                Desliza hacia cualquiera de las 8 direcciones al ritmo de la música. Incluye editor visual sobre línea de tiempo.
              </p>
            </button>

            <button
              type="button"
              onClick={() => setMode('draw')}
              className={`border p-5 text-left cursor-pointer transition-colors ${
                mode === 'draw'
                  ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                  : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A] hover:border-[#0A0A0A]'
              }`}
            >
              <div className="font-display text-base font-semibold">
                Dibujar en Tiempo Real
              </div>
              <p
                className={`mt-1.5 text-xs leading-relaxed ${
                  mode === 'draw' ? 'text-[#D4D4D4]' : 'text-[#525252]'
                }`}
              >
                Trazos continuos en tiempo real con corredor adaptable. Editor limitado a grabar en vivo, borrar partes y redibujar.
              </p>
            </button>
          </div>
        </div>

        {/* Optional BPM & Background Video */}
        <div className="grid gap-5 sm:grid-cols-2 sm:items-start">
          {mode === 'directions' && (
            <div>
              <label htmlFor="level-bpm" className="block text-sm font-semibold text-[#0A0A0A]">
                4. Tempo de referencia (BPM)
              </label>
              <input
                id="level-bpm"
                type="number"
                min={40}
                max={260}
                value={bpm}
                onChange={(e) => setBpm(Number(e.target.value))}
                className="mt-2 w-36 border border-[#D4D4D4] bg-[#FFFFFF] px-3.5 py-2 font-mono text-sm tabular-nums text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none"
              />
            </div>
          )}

          <div className={mode === 'draw' ? 'sm:col-span-2' : ''}>
            <span className="block text-sm font-semibold text-[#0A0A0A]">
              {mode === 'directions' ? '5.' : '4.'} Video de fondo (opcional)
            </span>
            <input
              ref={videoInputRef}
              type="file"
              accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov,.m4v,.ogv"
              className="hidden"
              onChange={(e) => void handleVideoSelected(e.target.files?.[0])}
            />
            {videoFile ? (
              <div className="mt-2 space-y-2.5 border border-[#D4D4D4] bg-[#FAFAFA] p-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Film className="h-4 w-4 shrink-0 text-[#0A0A0A]" />
                    <span className="truncate text-xs font-medium text-[#0A0A0A]">
                      {videoFile.fileName}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setVideoFile(null)}
                    className="inline-flex items-center gap-1 text-xs text-[#525252] shrink-0 cursor-pointer hover:text-[#0A0A0A]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Quitar</span>
                  </button>
                </div>

                <div>
                  <div className="flex items-center justify-between text-[11px] text-[#525252]">
                    <span>Visibilidad del video</span>
                    <span className="font-mono tabular-nums">{videoOpacity}%</span>
                  </div>
                  <input
                    type="range"
                    min={15}
                    max={85}
                    step={1}
                    value={videoOpacity}
                    onChange={(e) => setVideoOpacity(Number(e.target.value))}
                    className="mt-1 w-full accent-[#0A0A0A] cursor-pointer"
                  />
                </div>

                <label className="flex items-center gap-2 text-xs text-[#0A0A0A] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={videoMuted}
                    onChange={(e) => setVideoMuted(e.target.checked)}
                    className="accent-[#0A0A0A]"
                  />
                  <span>Silenciar audio propio del video</span>
                </label>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => videoInputRef.current?.click()}
                className="mt-2 flex w-full items-center justify-center gap-2 border border-dashed border-[#A3A3A3] bg-[#FAFAFA] px-4 py-2.5 text-xs font-medium text-[#0A0A0A] cursor-pointer hover:border-[#0A0A0A] hover:bg-[#F3F3F3]"
              >
                <Film className="h-4 w-4" />
                <span>Subir MP4, WebM o MOV</span>
              </button>
            )}
          </div>
        </div>

        {errorMsg && (
          <div className="border border-[#0A0A0A] bg-[#F5F5F5] px-4 py-3 text-sm font-medium text-[#0A0A0A]">
            {errorMsg}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-[#E5E5E5] pt-5 sm:pt-6">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-md border border-[#D4D4D4] bg-[#FFFFFF] px-4 py-2.5 text-sm font-medium text-[#0A0A0A] whitespace-nowrap shrink-0 cursor-pointer hover:bg-[#F5F5F5] sm:py-2"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={!audioFile || isDecoding || isSaving}
            className={`rounded-md px-5 py-2.5 text-sm font-medium whitespace-nowrap shrink-0 transition-colors sm:py-2 ${
              !audioFile || isDecoding || isSaving
                ? 'bg-[#E5E5E5] text-[#737373] cursor-not-allowed'
                : 'bg-[#0A0A0A] text-[#FFFFFF] cursor-pointer hover:bg-[#262626]'
            }`}
          >
            {isSaving ? 'Guardando...' : 'Crear y abrir editor'}
          </button>
        </div>
      </form>
    </main>
  );
}
