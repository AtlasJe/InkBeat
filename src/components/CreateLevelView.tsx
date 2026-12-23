import { useRef, useState } from 'react';
import { ArrowLeft, Film, Image as ImageIcon, Music, Trash2, Upload } from 'lucide-react';
import { AudioEngine } from '../lib/audioEngine';
import { formatTime } from '../lib/format';
import { localizeDifficulty, useLanguage } from '../lib/i18n';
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
import {
  InkBrushUnderline,
  InkCheckbox,
  InkChoiceButton,
  InkMetronomeDoodle,
  InkStrokeRule,
} from './InkSketchPrimitives';

interface CreateLevelViewProps {
  theme?: 'desk' | 'classic';
  onCancel: () => void;
  onCreated: (
    level: LevelRecord,
    audio: AudioFileRecord,
    peaks: number[],
    video?: VideoFileRecord
  ) => Promise<void>;
}

export function CreateLevelView({ theme = 'classic', onCancel, onCreated }: CreateLevelViewProps) {
  const isDesk = theme === 'desk';
  const { lang, tr } = useLanguage();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);

  const [title, setTitle] = useState('');
  const [songArtist, setSongArtist] = useState('');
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
      setErrorMsg(
        tr(
          'Please select a valid audio file in MP3, WAV, or OGG format.',
          'Selecciona un archivo de audio válido en formato MP3, WAV u OGG.'
        )
      );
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
      setErrorMsg(
        tr(
          'Could not decode this audio file. Try another MP3, WAV, or OGG.',
          'No se pudo decodificar este audio. Prueba con otro MP3, WAV u OGG.'
        )
      );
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
      setErrorMsg(
        err instanceof Error
          ? err.message
          : tr('Could not process cover image.', 'No se pudo procesar la portada.')
      );
    } finally {
      if (coverInputRef.current) coverInputRef.current.value = '';
    }
  };

  const handleVideoSelected = async (file: File | undefined) => {
    if (!file) return;
    setErrorMsg(null);
    if (!isSupportedVideoFile(file)) {
      setErrorMsg(
        tr(
          'Please select a valid video file (MP4, WebM, MOV, or M4V).',
          'Selecciona un archivo de video válido (MP4, WebM, MOV o M4V).'
        )
      );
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
      setErrorMsg(
        tr('Could not load selected video file.', 'No se pudo cargar el video seleccionado.')
      );
    } finally {
      if (videoInputRef.current) videoInputRef.current.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!audioFile) {
      setErrorMsg(
        tr(
          'You must upload an MP3, WAV, or OGG file to compose your level.',
          'Debes subir un archivo MP3, WAV u OGG para componer tu nivel.'
        )
      );
      return;
    }
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setErrorMsg(tr('Enter a title for the level.', 'Escribe un título para el nivel.'));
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
        songArtist: songArtist.trim() || undefined,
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
      setErrorMsg(
        tr('Could not save level to local storage.', 'No se pudo guardar el nivel localmente.')
      );
      setIsSaving(false);
    }
  };

  if (isDesk) {
    return (
      <main className="w-full">
        <form
          onSubmit={handleSubmit}
          className="grid items-start gap-7 lg:grid-cols-12 lg:gap-8"
        >
          {/* Left Primary Sheet: Audio + Cover + Title & Details */}
          <section className="paper-sheet paper-stack paper-ruled relative p-5 sm:p-7 lg:col-span-7 lg:-rotate-[0.5deg]">
            <div
              aria-hidden="true"
              className="desk-tape pointer-events-none absolute -top-3 left-1/2 h-6 w-20 -translate-x-1/2 -rotate-[1.5deg]"
            />

            <button
              type="button"
              onClick={onCancel}
              className="mb-3 inline-flex items-center gap-1.5 text-[15px] font-semibold text-[#171513] underline decoration-[#171513]/40 underline-offset-4 cursor-pointer hover:decoration-[#171513]"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>{tr('Back to menu', 'Volver al menú')}</span>
            </button>

            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <h1 className="font-display text-4xl leading-none font-bold tracking-tight text-[#171513]">
                  {tr('Compose new level', 'Componer nuevo nivel')}
                </h1>
                <p className="mt-1.5 text-[15px] leading-snug text-[#57524C]">
                  {tr(
                    'Upload an MP3, WAV, or OGG track, set cover & difficulty, then chart in the editor.',
                    'Sube un MP3, WAV u OGG, elige portada y dificultad, y mapea en el editor.'
                  )}
                </p>
              </div>
              <InkMetronomeDoodle className="hidden h-13 w-13 shrink-0 opacity-75 sm:block" />
            </div>

            <InkStrokeRule className="my-4" />

            {/* 1. Audio Track */}
            <div>
              <label className="block font-display text-2xl leading-none font-bold text-[#171513]">
                {tr('1. Audio track (MP3, WAV, or OGG)', '1. Pista de audio (MP3, WAV u OGG)')}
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
                className="mt-3 flex w-full flex-col items-center justify-center border-2 border-dashed border-[#171513]/30 [border-radius:6px_4px_7px_4px] bg-[#F3EFE4]/55 px-4 py-6 text-center cursor-pointer transition-colors hover:border-[#171513]/75 hover:bg-[#EFECE2]/80 sm:px-6 sm:py-7"
              >
                {isDecoding ? (
                  <span className="text-[16px] font-semibold text-[#171513]">
                    {tr('Analyzing audio waveform...', 'Analizando forma de onda...')}
                  </span>
                ) : audioFile ? (
                  <div className="flex flex-col items-center gap-1.5">
                    <Music className="h-5 w-5 text-[#171513]" />
                    <span className="text-[17px] font-bold text-[#171513]">
                      {audioFile.fileName}
                    </span>
                    <span className="font-mono text-xs tabular-nums text-[#57524C]">
                      {tr('Duration', 'Duración')}: {formatTime(audioFile.duration)} ·{' '}
                      {tr('Tap to change file', 'Toca para cambiar archivo')}
                    </span>
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-2">
                    <Upload className="h-5 w-5 text-[#171513]" />
                    <span className="text-[16px] font-semibold text-[#171513]">
                      {tr(
                        'Select MP3, WAV, or OGG file from device',
                        'Selecciona archivo MP3, WAV u OGG del dispositivo'
                      )}
                    </span>
                    <span className="text-[14px] text-[#57524C]">
                      {tr(
                        'Stored locally in this browser via IndexedDB',
                        'Se guarda localmente en este navegador con IndexedDB'
                      )}
                    </span>
                  </div>
                )}
              </button>
            </div>

            <InkStrokeRule className="my-5 opacity-75" />

            {/* 2. Cover + Title + Author + Difficulty */}
            <div className="grid gap-5 sm:grid-cols-[auto_1fr] sm:items-start">
              <div>
                <span className="block font-display text-xl leading-none font-bold text-[#171513]">
                  {tr('Cover art', 'Portada')}
                </span>
                <input
                  ref={coverInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
                  className="hidden"
                  onChange={(e) => void handleCoverSelected(e.target.files?.[0])}
                />
                <div className="mt-2.5 flex items-center gap-3 sm:flex-col sm:items-start sm:gap-2">
                  <button
                    type="button"
                    onClick={() => coverInputRef.current?.click()}
                    className="flex h-24 w-24 items-center justify-center overflow-hidden border-2 border-dashed border-[#171513]/30 [border-radius:5px_3px_6px_4px] bg-[#F3EFE4]/60 cursor-pointer hover:border-[#171513]/75"
                    title={tr('Upload cover image', 'Subir imagen de portada')}
                  >
                    {coverImage ? (
                      <img
                        src={coverImage}
                        alt={tr('Cover', 'Portada')}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex flex-col items-center gap-1 text-[#57524C]">
                        <ImageIcon className="h-5 w-5" />
                        <span className="text-[13px]">{tr('Upload', 'Subir')}</span>
                      </div>
                    )}
                  </button>
                  {coverImage && (
                    <button
                      type="button"
                      onClick={() => setCoverImage(undefined)}
                      className="inline-flex items-center gap-1 text-[14px] text-[#57524C] cursor-pointer hover:text-[#171513]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>{tr('Remove', 'Quitar')}</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="min-w-0 space-y-4">
                <div>
                  <label
                    htmlFor="level-title"
                    className="block font-display text-2xl leading-none font-bold text-[#171513]"
                  >
                    {tr('2. Level title', '2. Título del nivel')}
                  </label>
                  <input
                    id="level-title"
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={tr('e.g. Ink Study #1', 'ej. Estudio de Tinta #1')}
                    maxLength={80}
                    className="mt-1.5 w-full border-b-2 border-[#171513]/35 bg-transparent px-1 py-2 text-[17px] text-[#171513] placeholder:text-[#8C8479] focus:border-[#171513] focus:outline-none"
                  />
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="level-song-artist"
                      className="block font-display text-xl leading-none font-bold text-[#171513]"
                    >
                      {tr('Song artist', 'Creador de la canción')}
                    </label>
                    <input
                      id="level-song-artist"
                      type="text"
                      value={songArtist}
                      onChange={(e) => setSongArtist(e.target.value)}
                      placeholder={tr('Composer or band', 'Compositor o banda')}
                      maxLength={64}
                      className="mt-1.5 w-full border-b-2 border-[#171513]/30 bg-transparent px-1 py-2 text-[16px] text-[#171513] placeholder:text-[#8C8479] focus:border-[#171513] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="level-author"
                      className="block font-display text-xl leading-none font-bold text-[#171513]"
                    >
                      {tr('Level creator', 'Creador del nivel')}
                    </label>
                    <input
                      id="level-author"
                      type="text"
                      value={author}
                      onChange={(e) => setAuthor(e.target.value)}
                      placeholder={tr('Your name or alias', 'Tu nombre o alias')}
                      maxLength={48}
                      className="mt-1.5 w-full border-b-2 border-[#171513]/30 bg-transparent px-1 py-2 text-[16px] text-[#171513] placeholder:text-[#8C8479] focus:border-[#171513] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <span className="block font-display text-xl leading-none font-bold text-[#171513]">
                    {tr('Difficulty', 'Dificultad')}
                  </span>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {LEVEL_DIFFICULTY_OPTIONS.map((opt) => (
                      <InkChoiceButton
                        key={opt.id}
                        active={difficulty === opt.id}
                        onClick={() => setDifficulty(opt.id)}
                        className="text-[15px]"
                      >
                        {localizeDifficulty(opt.id, lang)}
                      </InkChoiceButton>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Right Desk Slips: Mode Choice + Tempo / Background Video / Create CTA */}
          <div className="flex flex-col gap-6 lg:col-span-5 lg:gap-7">
            <section className="paper-sheet relative p-5 sm:p-6 lg:rotate-[0.9deg]">
              <div
                aria-hidden="true"
                className="desk-tape pointer-events-none absolute -top-2.5 right-6 h-5 w-16 rotate-[3deg]"
              />
              <h2 className="font-display text-2xl leading-none font-bold text-[#171513]">
                {tr('3. Gameplay mode', '3. Modo de juego')}
              </h2>
              <InkStrokeRule className="my-3 opacity-70" />

              <div className="divide-y divide-[#171513]/12 border-y border-[#171513]/16">
                <button
                  type="button"
                  onClick={() => setMode('directions')}
                  className={`flex w-full items-start gap-3 px-2 py-3.5 text-left cursor-pointer transition-colors ${
                    mode === 'directions'
                      ? 'bg-[#171513]/[0.045]'
                      : 'hover:bg-[#171513]/[0.025]'
                  }`}
                >
                  <InkCheckbox checked={mode === 'directions'} className="mt-1 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="inline-block">
                      <div className="font-display text-2xl leading-none font-bold text-[#171513]">
                        {tr('8 Directions', '8 Direcciones')}
                      </div>
                      {mode === 'directions' && (
                        <InkBrushUnderline className="mt-1 h-1.5 w-full text-[#171513] opacity-85" />
                      )}
                    </div>
                    <p className="mt-1.5 text-[14px] leading-snug text-[#57524C]">
                      {tr(
                        'Swipe toward any of the 8 directions in rhythm. Includes visual timeline editor.',
                        'Desliza hacia cualquiera de las 8 direcciones al ritmo. Incluye editor visual de línea de tiempo.'
                      )}
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setMode('draw')}
                  className={`flex w-full items-start gap-3 px-2 py-3.5 text-left cursor-pointer transition-colors ${
                    mode === 'draw'
                      ? 'bg-[#171513]/[0.045]'
                      : 'hover:bg-[#171513]/[0.025]'
                  }`}
                >
                  <InkCheckbox checked={mode === 'draw'} className="mt-1 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="inline-block">
                      <div className="font-display text-2xl leading-none font-bold text-[#171513]">
                        {tr('Real-Time Drawing', 'Dibujo en Tiempo Real')}
                      </div>
                      {mode === 'draw' && (
                        <InkBrushUnderline className="mt-1 h-1.5 w-full text-[#171513] opacity-85" />
                      )}
                    </div>
                    <p className="mt-1.5 text-[14px] leading-snug text-[#57524C]">
                      {tr(
                        'Continuous real-time strokes with an adaptive corridor. Editor records live and redraws.',
                        'Trazos continuos en tiempo real con corredor adaptable. El editor graba en vivo y redibuja.'
                      )}
                    </p>
                  </div>
                </button>
              </div>
            </section>

            <section className="paper-sheet paper-notebook relative p-5 sm:p-6 lg:-rotate-[0.65deg]">
              <div
                aria-hidden="true"
                className="desk-tape pointer-events-none absolute -top-2.5 left-8 h-5 w-14 -rotate-[4deg]"
              />

              <div className="space-y-5">
                {mode === 'directions' && (
                  <div>
                    <label
                      htmlFor="level-bpm"
                      className="block font-display text-xl leading-none font-bold text-[#171513]"
                    >
                      {tr('4. Reference tempo (BPM)', '4. Tempo de referencia (BPM)')}
                    </label>
                    <input
                      id="level-bpm"
                      type="number"
                      min={40}
                      max={260}
                      value={bpm}
                      onChange={(e) => setBpm(Number(e.target.value))}
                      className="mt-1.5 w-32 border-b-2 border-[#171513]/35 bg-transparent px-1 py-1.5 font-mono text-[16px] tabular-nums text-[#171513] focus:border-[#171513] focus:outline-none"
                    />
                  </div>
                )}

                <div>
                  <span className="block font-display text-xl leading-none font-bold text-[#171513]">
                    {mode === 'directions' ? '5.' : '4.'}{' '}
                    {tr('Background video (optional)', 'Video de fondo (opcional)')}
                  </span>
                  <input
                    ref={videoInputRef}
                    type="file"
                    accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov,.m4v,.ogv"
                    className="hidden"
                    onChange={(e) => void handleVideoSelected(e.target.files?.[0])}
                  />
                  {videoFile ? (
                    <div className="mt-2.5 space-y-3 ink-sketch-box-light bg-[#F3EFE4]/65 p-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <Film className="h-4 w-4 shrink-0 text-[#171513]" />
                          <span className="truncate text-[15px] font-medium text-[#171513]">
                            {videoFile.fileName}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setVideoFile(null)}
                          className="inline-flex items-center gap-1 text-[14px] text-[#57524C] shrink-0 cursor-pointer hover:text-[#171513]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>{tr('Remove', 'Quitar')}</span>
                        </button>
                      </div>

                      <div>
                        <div className="flex items-center justify-between text-[14px] text-[#57524C]">
                          <span>{tr('Video visibility', 'Visibilidad del video')}</span>
                          <span className="font-mono tabular-nums">{videoOpacity}%</span>
                        </div>
                        <input
                          type="range"
                          min={15}
                          max={85}
                          step={1}
                          value={videoOpacity}
                          onChange={(e) => setVideoOpacity(Number(e.target.value))}
                          className="mt-1 w-full bg-[#E2DDD0] accent-[#171513] cursor-pointer"
                        />
                      </div>

                      <button
                        type="button"
                        onClick={() => setVideoMuted((v) => !v)}
                        className="flex items-center gap-2 text-[15px] text-[#171513] cursor-pointer"
                      >
                        <InkCheckbox checked={videoMuted} />
                        <span>{tr("Mute video's own audio", 'Silenciar audio del video')}</span>
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => videoInputRef.current?.click()}
                      className="mt-2.5 flex w-full items-center justify-center gap-2 border-2 border-dashed border-[#171513]/30 [border-radius:6px_4px_7px_4px] bg-[#F3EFE4]/55 px-4 py-3 text-[15px] font-medium text-[#171513] cursor-pointer transition-colors hover:border-[#171513]/75 hover:bg-[#EFECE2]/80"
                    >
                      <Film className="h-4 w-4" />
                      <span>{tr('Upload MP4, WebM, or MOV', 'Subir MP4, WebM o MOV')}</span>
                    </button>
                  )}
                </div>

                {errorMsg && (
                  <div className="ink-sketch-box bg-[#F3EFE4] px-4 py-3 text-[15px] font-medium text-[#171513]">
                    {errorMsg}
                  </div>
                )}

                <InkStrokeRule />

                <div className="flex flex-wrap items-center justify-end gap-3">
                  <button
                    type="button"
                    onClick={onCancel}
                    className="ink-btn-outline px-4 py-2 text-[15px] font-medium whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {tr('Cancel', 'Cancelar')}
                  </button>
                  <button
                    type="submit"
                    disabled={!audioFile || isDecoding || isSaving}
                    className={`px-5 py-2 whitespace-nowrap shrink-0 transition-colors ${
                      !audioFile || isDecoding || isSaving
                        ? 'border border-[#171513]/15 bg-[#EFECE2] [border-radius:5px_3px_6px_4px] text-[#8C8479] text-[15px] cursor-not-allowed'
                        : 'ink-btn-fill text-[15px] font-semibold cursor-pointer'
                    }`}
                  >
                    {isSaving
                      ? tr('Saving...', 'Guardando...')
                      : tr('Create and open editor', 'Crear y abrir editor')}
                  </button>
                </div>
              </div>
            </section>
          </div>
        </form>
      </main>
    );
  }

  return (
    <main className="w-full px-3.5 py-4 sm:px-5 sm:py-6">
      <div className="mb-5 border-b border-[#E5E5E5] pb-4">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-[#0A0A0A] [text-wrap:balance]">
              {tr('Compose new level from scratch', 'Componer nivel nuevo desde cero')}
            </h1>
            <p className="mt-1.5 text-xs sm:text-sm leading-snug text-[#525252]">
              {tr(
                'Upload your MP3, WAV, or OGG file, customize cover art, difficulty, or background video, and launch the touch editor.',
                'Sube tu archivo MP3, WAV u OGG, personaliza la portada, dificultad o video de fondo, y abre el editor táctil.'
              )}
            </p>
          </div>
        </div>
      </div>

      <form
        onSubmit={handleSubmit}
        className="sumi-sheet space-y-6 border border-[#E5E5E5] bg-[#FFFFFF] p-4 sm:p-6"
      >
        {/* Audio Upload */}
        <div>
          <label className="block text-sm font-semibold text-[#0A0A0A]">
            {tr('1. Audio track (MP3, WAV, or OGG)', '1. Pista de audio (MP3, WAV u OGG)')}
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
                {tr('Analyzing audio waveform...', 'Analizando forma de onda...')}
              </span>
            ) : audioFile ? (
              <div className="flex flex-col items-center gap-1.5">
                <Music className="h-5 w-5 text-[#171513]" />
                <span className="text-sm font-semibold text-[#0A0A0A]">
                  {audioFile.fileName}
                </span>
                <span className="font-mono text-xs tabular-nums text-[#525252]">
                  {tr('Duration', 'Duración')}: {formatTime(audioFile.duration)} ·{' '}
                  {tr('Tap to change file', 'Toca para cambiar archivo')}
                </span>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-2">
                <Upload className="h-5 w-5 text-[#171513]" />
                <span className="text-sm font-medium text-[#0A0A0A]">
                  {tr(
                    'Select MP3, WAV, or OGG file from device',
                    'Selecciona archivo MP3, WAV u OGG del dispositivo'
                  )}
                </span>
                <span className="text-xs text-[#525252]">
                  {tr(
                    'The file is stored locally in this browser via IndexedDB',
                    'El archivo se guarda localmente en este navegador con IndexedDB'
                  )}
                </span>
              </div>
            )}
          </button>
        </div>

        {/* Title, Author & Cover */}
        <div className="grid gap-5 sm:grid-cols-[auto_1fr] sm:items-start">
          <div>
            <span className="block text-sm font-semibold text-[#0A0A0A]">
              {tr('Cover art (optional)', 'Portada (opcional)')}
            </span>
            <input
              ref={coverInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
              className="hidden"
              onChange={(e) => void handleCoverSelected(e.target.files?.[0])}
            />
            <div className="mt-2.5 flex items-center gap-3 sm:flex-col sm:items-start sm:gap-2">
              <button
                type="button"
                onClick={() => coverInputRef.current?.click()}
                className="flex h-24 w-24 items-center justify-center overflow-hidden border border-dashed border-[#A3A3A3] bg-[#FAFAFA] cursor-pointer hover:border-[#0A0A0A]"
                title={tr('Upload cover image', 'Subir imagen de portada')}
              >
                {coverImage ? (
                  <img
                    src={coverImage}
                    alt={tr('Cover', 'Portada')}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex flex-col items-center gap-1 text-[#525252]">
                    <ImageIcon className="h-5 w-5" />
                    <span className="text-[11px]">
                      {tr('Upload', 'Subir')}
                    </span>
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
                  <span>{tr('Remove', 'Quitar')}</span>
                </button>
              )}
            </div>
          </div>

          <div className="space-y-4 min-w-0">
            <div>
              <label
                htmlFor="level-title"
                className="block text-sm font-semibold text-[#0A0A0A]"
              >
                {tr('2. Level title', '2. Título del nivel')}
              </label>
              <input
                id="level-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={tr('e.g. Ink Study #1', 'ej. Estudio de Tinta #1')}
                maxLength={80}
                className="mt-2 w-full border border-[#D4D4D4] bg-[#FFFFFF] px-4 py-2.5 text-sm text-[#0A0A0A] placeholder:text-[#A3A3A3] focus:border-[#0A0A0A] focus:outline-none"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="level-song-artist-classic"
                  className="block text-xs font-semibold text-[#0A0A0A]"
                >
                  {tr('Song artist (optional)', 'Creador de la canción')}
                </label>
                <input
                  id="level-song-artist-classic"
                  type="text"
                  value={songArtist}
                  onChange={(e) => setSongArtist(e.target.value)}
                  placeholder={tr('Composer or band', 'Compositor o banda')}
                  maxLength={64}
                  className="mt-1.5 w-full border border-[#D4D4D4] bg-[#FFFFFF] px-3.5 py-2 text-sm text-[#0A0A0A] placeholder:text-[#A3A3A3] focus:border-[#0A0A0A] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="level-author"
                  className="block text-xs font-semibold text-[#0A0A0A]"
                >
                  {tr('Level creator (optional)', 'Creador del nivel')}
                </label>
                <input
                  id="level-author"
                  type="text"
                  value={author}
                  onChange={(e) => setAuthor(e.target.value)}
                  placeholder={tr('Your name or alias', 'Tu nombre o alias')}
                  maxLength={48}
                  className="mt-1.5 w-full border border-[#D4D4D4] bg-[#FFFFFF] px-3.5 py-2 text-sm text-[#0A0A0A] placeholder:text-[#A3A3A3] focus:border-[#0A0A0A] focus:outline-none"
                />
              </div>

              <div>
                <span className="block text-xs font-semibold text-[#0A0A0A]">
                  {tr('Difficulty', 'Dificultad')}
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
                      {localizeDifficulty(opt.id, lang)}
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
            {tr('3. Gameplay mode and editor', '3. Modo de juego y editor')}
          </span>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setMode('directions')}
              className={`p-5 text-left cursor-pointer transition-colors ${
                mode === 'directions'
                  ? 'border border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                  : 'border border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A] hover:border-[#0A0A0A]'
              }`}
            >
              <div className="font-display text-base font-semibold">
                {tr('8 Directions', '8 Direcciones')}
              </div>
              <p
                className={`mt-2 text-xs leading-relaxed ${
                  mode === 'directions' ? 'text-[#D4D4D4]' : 'text-[#525252]'
                }`}
              >
                {tr(
                  'Swipe toward any of the 8 directions in rhythm. Includes visual timeline editor.',
                  'Desliza hacia cualquiera de las 8 direcciones al ritmo. Incluye editor visual de línea de tiempo.'
                )}
              </p>
            </button>

            <button
              type="button"
              onClick={() => setMode('draw')}
              className={`p-5 text-left cursor-pointer transition-colors ${
                mode === 'draw'
                  ? 'border border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                  : 'border border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A] hover:border-[#0A0A0A]'
              }`}
            >
              <div className="font-display text-base font-semibold">
                {tr('Real-Time Drawing', 'Dibujo en Tiempo Real')}
              </div>
              <p
                className={`mt-2 text-xs leading-relaxed ${
                  mode === 'draw' ? 'text-[#D4D4D4]' : 'text-[#525252]'
                }`}
              >
                {tr(
                  'Continuous real-time strokes with an adaptive corridor. Editor records live, allows erasing segments, and redrawing.',
                  'Trazos continuos en tiempo real con corredor adaptable. El editor graba en vivo, borra tramos y redibuja.'
                )}
              </p>
            </button>
          </div>
        </div>

        {/* Optional BPM & Background Video */}
        <div className="grid gap-5 sm:grid-cols-2 sm:items-start">
          {mode === 'directions' && (
            <div>
              <label
                htmlFor="level-bpm"
                className="block text-sm font-semibold text-[#0A0A0A]"
              >
                {tr('4. Reference tempo (BPM)', '4. Tempo de referencia (BPM)')}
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
              {mode === 'directions' ? '5.' : '4.'}{' '}
              {tr('Background video (optional)', 'Video de fondo (opcional)')}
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
                    <Film className="h-4 w-4 shrink-0 text-[#171513]" />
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
                    <span>{tr('Remove', 'Quitar')}</span>
                  </button>
                </div>

                <div>
                  <div className="flex items-center justify-between text-[11px] text-[#525252]">
                    <span>{tr('Video visibility', 'Visibilidad del video')}</span>
                    <span className="font-mono tabular-nums">{videoOpacity}%</span>
                  </div>
                  <input
                    type="range"
                    min={15}
                    max={85}
                    step={1}
                    value={videoOpacity}
                    onChange={(e) => setVideoOpacity(Number(e.target.value))}
                    className="mt-1 w-full accent-[#171513] cursor-pointer"
                  />
                </div>

                <label className="flex items-center gap-2 text-xs text-[#0A0A0A] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={videoMuted}
                    onChange={(e) => setVideoMuted(e.target.checked)}
                    className="accent-[#0A0A0A]"
                  />
                  <span>{tr("Mute video's own audio", 'Silenciar audio del video')}</span>
                </label>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => videoInputRef.current?.click()}
                className="mt-2 flex w-full items-center justify-center gap-2 border border-dashed border-[#A3A3A3] bg-[#FAFAFA] px-4 py-2.5 text-xs font-medium text-[#0A0A0A] cursor-pointer hover:border-[#0A0A0A] hover:bg-[#F3F3F3]"
              >
                <Film className="h-4 w-4" />
                <span>{tr('Upload MP4, WebM, or MOV', 'Subir MP4, WebM o MOV')}</span>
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
            {tr('Cancel', 'Cancelar')}
          </button>
          <button
            type="submit"
            disabled={!audioFile || isDecoding || isSaving}
            className={`px-5 py-2.5 whitespace-nowrap shrink-0 transition-colors sm:py-2 ${
              !audioFile || isDecoding || isSaving
                ? 'rounded-md bg-[#E5E5E5] text-[#737373] text-sm font-medium cursor-not-allowed'
                : 'rounded-md bg-[#0A0A0A] text-[#FFFFFF] text-sm font-medium cursor-pointer hover:bg-[#262626]'
            }`}
          >
            {isSaving
              ? tr('Saving...', 'Guardando...')
              : tr('Create and open editor', 'Crear y abrir editor')}
          </button>
        </div>
      </form>
    </main>
  );
}
