import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Clock,
  EyeOff,
  Film,
  Image as ImageIcon,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { localizeDifficulty, useLanguage } from '../lib/i18n';
import {
  inferVideoMimeType,
  isSupportedVideoFile,
  resizeCoverImageToDataUrl,
} from '../lib/mediaUtils';
import { deleteLevelVideo, getLevelVideo, saveLevelVideo } from '../lib/storage';
import {
  LEVEL_DIFFICULTY_OPTIONS,
  type LevelDifficulty,
  type VideoFileRecord,
} from '../types/game';
import { InkCheckbox, InkChoiceButton, InkStrokeRule } from './InkSketchPrimitives';

export interface LevelCustomizationPatch {
  title: string;
  songArtist?: string;
  author?: string;
  difficulty: LevelDifficulty;
  coverImage?: string;
  hasBackgroundVideo: boolean;
  videoFileName?: string;
  videoOpacity: number;
  videoMuted: boolean;
  leadInSec: number;
  minimalPlayUi: boolean;
}

interface LevelCustomizationModalProps {
  theme?: 'desk' | 'classic';
  variant?: 'modal' | 'desk-sheet';
  levelId: string;
  initialTitle: string;
  initialSongArtist?: string;
  initialAuthor?: string;
  initialDifficulty?: LevelDifficulty;
  initialCoverImage?: string;
  initialHasVideo?: boolean;
  initialVideoFileName?: string;
  initialVideoOpacity?: number;
  initialVideoMuted?: boolean;
  initialLeadInSec?: number;
  initialMinimalPlayUi?: boolean;
  onSaveCustomization: (
    patch: LevelCustomizationPatch,
    updatedVideo: VideoFileRecord | null | undefined
  ) => Promise<void>;
  onClose: () => void;
}

export function LevelCustomizationModal({
  theme = 'classic',
  variant = 'modal',
  levelId,
  initialTitle,
  initialSongArtist,
  initialAuthor,
  initialDifficulty,
  initialCoverImage,
  initialHasVideo,
  initialVideoFileName,
  initialVideoOpacity,
  initialVideoMuted,
  initialLeadInSec,
  initialMinimalPlayUi,
  onSaveCustomization,
  onClose,
}: LevelCustomizationModalProps) {
  const { lang, tr } = useLanguage();
  const isDesk = theme === 'desk';
  const coverInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);

  const [title, setTitle] = useState(initialTitle);
  const [songArtist, setSongArtist] = useState(initialSongArtist ?? '');
  const [author, setAuthor] = useState(initialAuthor ?? '');
  const [difficulty, setDifficulty] = useState<LevelDifficulty>(initialDifficulty ?? 'normal');
  const [coverImage, setCoverImage] = useState<string | undefined>(initialCoverImage);

  const [hasVideo, setHasVideo] = useState(Boolean(initialHasVideo));
  const [videoFileName, setVideoFileName] = useState<string | undefined>(initialVideoFileName);
  const [videoOpacity, setVideoOpacity] = useState<number>(initialVideoOpacity ?? 42);
  const [videoMuted, setVideoMuted] = useState<boolean>(initialVideoMuted ?? true);

  const [leadInSec, setLeadInSec] = useState<number>(
    typeof initialLeadInSec === 'number' && initialLeadInSec >= 1
      ? Math.min(5, Math.round(initialLeadInSec))
      : 2
  );
  const [minimalPlayUi, setMinimalPlayUi] = useState<boolean>(Boolean(initialMinimalPlayUi));

  // undefined = untouched existing video in DB; null = removed; VideoFileRecord = newly uploaded
  const [videoDraft, setVideoDraft] = useState<VideoFileRecord | null | undefined>(undefined);
  const [existingVideo, setExistingVideo] = useState<VideoFileRecord | null>(null);
  const [isLoadingVideo, setIsLoadingVideo] = useState(Boolean(initialHasVideo));
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!initialHasVideo) {
      setIsLoadingVideo(false);
      return;
    }
    void getLevelVideo(levelId)
      .then((rec) => {
        if (!cancelled) {
          setExistingVideo(rec);
          if (!rec) {
            setHasVideo(false);
            setVideoFileName(undefined);
          }
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoadingVideo(false);
      });
    return () => {
      cancelled = true;
    };
  }, [levelId, initialHasVideo]);

  const previewSource = videoDraft === undefined ? existingVideo : videoDraft;

  const previewVideoUrl = useMemo(() => {
    if (!previewSource) return null;
    const blob = new Blob([previewSource.data], { type: previewSource.mimeType || 'video/mp4' });
    return URL.createObjectURL(blob);
  }, [previewSource]);

  useEffect(() => {
    return () => {
      if (previewVideoUrl) {
        URL.revokeObjectURL(previewVideoUrl);
      }
    };
  }, [previewVideoUrl]);

  const handleCoverSelected = async (file: File | undefined) => {
    if (!file) return;
    setErrorMsg(null);
    try {
      const dataUrl = await resizeCoverImageToDataUrl(file);
      setCoverImage(dataUrl);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : tr('Could not load cover.', 'No se pudo cargar la portada.')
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
          'Selecciona un archivo de vídeo válido (MP4, WebM, MOV o M4V).'
        )
      );
      return;
    }

    try {
      const data = await file.arrayBuffer();
      const record: VideoFileRecord = {
        levelId,
        fileName: file.name,
        mimeType: inferVideoMimeType(file),
        data,
      };
      setVideoDraft(record);
      setHasVideo(true);
      setVideoFileName(file.name);
    } catch {
      setErrorMsg(
        tr('Could not read the selected video file.', 'No se pudo leer el archivo de vídeo seleccionado.')
      );
    } finally {
      if (videoInputRef.current) videoInputRef.current.value = '';
    }
  };

  const handleRemoveVideo = () => {
    setVideoDraft(null);
    setHasVideo(false);
    setVideoFileName(undefined);
  };

  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setErrorMsg(tr('Level title cannot be empty.', 'El título del nivel no puede estar vacío.'));
      return;
    }

    setIsSaving(true);
    setErrorMsg(null);
    try {
      let resolvedVideo: VideoFileRecord | null | undefined = existingVideo;
      if (videoDraft === null) {
        await deleteLevelVideo(levelId);
        resolvedVideo = null;
      } else if (videoDraft !== undefined) {
        await saveLevelVideo(videoDraft);
        resolvedVideo = videoDraft;
      }

      await onSaveCustomization(
        {
          title: cleanTitle,
          songArtist: songArtist.trim() || undefined,
          author: author.trim() || undefined,
          difficulty,
          coverImage,
          hasBackgroundVideo: hasVideo,
          videoFileName: hasVideo ? videoFileName : undefined,
          videoOpacity: Math.max(15, Math.min(85, Math.round(videoOpacity))),
          videoMuted,
          leadInSec: Math.max(1, Math.min(5, Math.round(leadInSec))),
          minimalPlayUi,
        },
        resolvedVideo
      );
      onClose();
    } catch {
      setErrorMsg(tr('Could not save customization changes.', 'No se pudieron guardar los cambios.'));
    } finally {
      setIsSaving(false);
    }
  };

  const sheetBody = (
    <div
      className={
        variant === 'desk-sheet'
          ? 'paper-sheet paper-stack paper-notebook relative mx-auto w-full max-w-2xl p-6 sm:p-8 lg:rotate-[0.4deg]'
          : isDesk
            ? 'paper-sheet paper-stack relative max-h-[90vh] w-full max-w-xl overflow-y-auto'
            : 'sumi-sheet max-h-[90vh] w-full max-w-xl overflow-y-auto border border-[#0A0A0A] bg-[#FFFFFF]'
      }
    >
      {isDesk && (
        <div
          aria-hidden="true"
          className="desk-tape pointer-events-none absolute -top-3 left-1/2 h-6 w-20 -translate-x-1/2 -rotate-[1.5deg]"
        />
      )}

      {variant === 'desk-sheet' && (
        <div className="mb-3">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 text-[15px] font-semibold text-[#171513] underline decoration-[#171513]/40 underline-offset-4 cursor-pointer hover:decoration-[#171513]"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>{tr('Back to menu', 'Volver al menú')}</span>
          </button>
        </div>
      )}

      <div
        className={`flex items-center justify-between ${
          variant === 'desk-sheet'
            ? 'pb-2'
            : isDesk
              ? 'px-5 pt-5 pb-2'
              : 'border-b border-[#E5E5E5] px-5 py-4'
        }`}
      >
        <div>
          <h2
            className={`font-display font-bold text-[#171513] ${
              isDesk ? 'text-3xl leading-none' : 'text-lg text-[#0A0A0A]'
            }`}
          >
            {tr('Level settings', 'Configuración del nivel')}
          </h2>
          <p className={isDesk ? 'mt-1 text-[15px] text-[#57524C]' : 'text-xs text-[#525252]'}>
            {tr(
              'Details, start countdown, background video, and play UI. Visual effects are edited in the Visual editor.',
              'Datos, cuenta atrás inicial, vídeo de fondo e interfaz. Los efectos visuales están en el Editor visual.'
            )}
          </p>
        </div>
        {variant === 'modal' && (
          <button
            type="button"
            onClick={onClose}
            className={`inline-flex h-8 w-8 items-center justify-center border text-[#525252] cursor-pointer hover:text-[#0A0A0A] ${
              isDesk ? 'ink-sketch-box-light hover:border-[#171513]' : 'rounded border-[#E5E5E5] hover:border-[#0A0A0A]'
            }`}
            aria-label={tr('Close', 'Cerrar')}
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {isDesk && <InkStrokeRule className={variant === 'desk-sheet' ? 'my-3' : 'mx-5 my-2'} />}

      <form
        onSubmit={(e) => void handleApply(e)}
        className={variant === 'desk-sheet' ? 'mt-4 space-y-5' : 'space-y-5 p-5'}
      >
        <input
          ref={coverInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
          className="hidden"
          onChange={(e) => void handleCoverSelected(e.target.files?.[0])}
        />
        <input
          ref={videoInputRef}
          type="file"
          accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov,.m4v,.ogv"
          className="hidden"
          onChange={(e) => void handleVideoSelected(e.target.files?.[0])}
        />

        {/* Cover + Title + Author */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
          <div className="flex flex-col items-center gap-2 shrink-0">
            <div
              className={`relative flex h-24 w-24 items-center justify-center overflow-hidden ${
                isDesk ? 'ink-sketch-box-light bg-[#F3EFE4]' : 'border border-[#D4D4D4] bg-[#FAFAFA]'
              }`}
            >
              {coverImage ? (
                <img
                  src={coverImage}
                  alt={tr('Level cover', 'Portada del nivel')}
                  className="h-full w-full object-cover"
                />
              ) : (
                <ImageIcon className="h-6 w-6 text-[#A3A3A3]" />
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => coverInputRef.current?.click()}
                className={
                  isDesk
                    ? 'ink-btn-outline px-2.5 py-1 text-[13px] font-medium cursor-pointer'
                    : 'rounded border border-[#D4D4D4] bg-[#FFFFFF] px-2 py-1 text-[11px] font-medium text-[#0A0A0A] cursor-pointer hover:bg-[#F5F5F5]'
                }
              >
                {coverImage ? tr('Change', 'Cambiar') : tr('Cover', 'Portada')}
              </button>
              {coverImage && (
                <button
                  type="button"
                  onClick={() => setCoverImage(undefined)}
                  className={
                    isDesk
                      ? 'ink-sketch-box-light p-1.5 text-[#57524C] cursor-pointer hover:text-[#171513]'
                      : 'rounded border border-[#E5E5E5] bg-[#FFFFFF] p-1 text-[#525252] cursor-pointer hover:border-[#0A0A0A] hover:text-[#0A0A0A]'
                  }
                  title={tr('Remove cover', 'Quitar portada')}
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>

          <div className="flex-1 space-y-3 min-w-0">
            <div>
              <label
                htmlFor="custom-level-title"
                className={`block font-semibold text-[#171513] ${isDesk ? 'text-[15px]' : 'text-xs text-[#0A0A0A]'}`}
              >
                {tr('Title', 'Título')}
              </label>
              <input
                id="custom-level-title"
                type="text"
                maxLength={80}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className={
                  isDesk
                    ? 'mt-1 w-full border-b-2 border-[#171513]/35 bg-transparent px-1 py-1.5 text-base text-[#171513] focus:border-[#171513] focus:outline-none'
                    : 'mt-1 w-full border border-[#D4D4D4] bg-[#FFFFFF] px-3 py-2 text-sm text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none'
                }
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="custom-song-artist"
                  className={`block font-semibold text-[#171513] ${isDesk ? 'text-[14px]' : 'text-xs text-[#0A0A0A]'}`}
                >
                  {tr('Song artist (optional)', 'Creador de la canción')}
                </label>
                <input
                  id="custom-song-artist"
                  type="text"
                  maxLength={64}
                  value={songArtist}
                  onChange={(e) => setSongArtist(e.target.value)}
                  placeholder={tr('Composer or band', 'Compositor o banda')}
                  className={
                    isDesk
                      ? 'mt-1 w-full border-b-2 border-[#171513]/30 bg-transparent px-1 py-1.5 text-[15px] text-[#171513] placeholder:text-[#8C8479] focus:border-[#171513] focus:outline-none'
                      : 'mt-1 w-full border border-[#D4D4D4] bg-[#FFFFFF] px-3 py-2 text-sm text-[#0A0A0A] placeholder:text-[#A3A3A3] focus:border-[#0A0A0A] focus:outline-none'
                  }
                />
              </div>

              <div>
                <label
                  htmlFor="custom-level-author"
                  className={`block font-semibold text-[#171513] ${isDesk ? 'text-[14px]' : 'text-xs text-[#0A0A0A]'}`}
                >
                  {tr('Level creator (optional)', 'Creador del nivel')}
                </label>
                <input
                  id="custom-level-author"
                  type="text"
                  maxLength={48}
                  value={author}
                  onChange={(e) => setAuthor(e.target.value)}
                  placeholder={tr('Your name or alias', 'Tu nombre o apodo')}
                  className={
                    isDesk
                      ? 'mt-1 w-full border-b-2 border-[#171513]/30 bg-transparent px-1 py-1.5 text-[15px] text-[#171513] placeholder:text-[#8C8479] focus:border-[#171513] focus:outline-none'
                      : 'mt-1 w-full border border-[#D4D4D4] bg-[#FFFFFF] px-3 py-2 text-sm text-[#0A0A0A] placeholder:text-[#A3A3A3] focus:border-[#0A0A0A] focus:outline-none'
                  }
                />
              </div>
            </div>
          </div>
        </div>

        {/* Difficulty */}
        <div>
          <span className={`block font-semibold text-[#171513] ${isDesk ? 'text-[15px]' : 'text-xs text-[#0A0A0A]'}`}>
            {tr('Difficulty', 'Dificultad')}
          </span>
          {isDesk ? (
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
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
          ) : (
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
          )}
        </div>

        {/* Background Video Section */}
        <div className={isDesk ? 'pt-2' : 'border-t border-[#F0F0F0] pt-4'}>
          {isDesk && <InkStrokeRule className="mb-3" />}
          <div className="flex items-center justify-between gap-2">
            <div>
              <span className={`block font-semibold text-[#171513] ${isDesk ? 'text-[15px]' : 'text-xs text-[#0A0A0A]'}`}>
                {tr('Background video (optional)', 'Vídeo de fondo (opcional)')}
              </span>
              <span className={isDesk ? 'block text-[13px] text-[#57524C]' : 'block text-[11px] text-[#525252]'}>
                {tr(
                  'Plays behind the canvas synced with the music (MP4, WebM, MOV).',
                  'Se reproduce detrás del lienzo sincronizado con la música (MP4, WebM, MOV).'
                )}
              </span>
            </div>
            {hasVideo && (
              <button
                type="button"
                onClick={handleRemoveVideo}
                className={
                  isDesk
                    ? 'ink-btn-outline inline-flex items-center gap-1 px-2.5 py-1 text-[13px] shrink-0 cursor-pointer'
                    : 'inline-flex items-center gap-1 rounded border border-[#E5E5E5] bg-[#FFFFFF] px-2.5 py-1 text-[11px] font-medium text-[#525252] shrink-0 cursor-pointer hover:border-[#0A0A0A] hover:text-[#0A0A0A]'
                }
              >
                <Trash2 className="h-3 w-3" />
                <span>{tr('Remove video', 'Quitar vídeo')}</span>
              </button>
            )}
          </div>

          {hasVideo ? (
            <div
              className={`mt-3 space-y-3 p-3 ${
                isDesk
                  ? 'ink-sketch-box-light bg-[#F3EFE4]/70'
                  : 'border border-[#E5E5E5] bg-[#FAFAFA]'
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <Film className={`h-4 w-4 shrink-0 ${isDesk ? 'text-[#171513]' : 'text-[#0A0A0A]'}`} />
                  <span className={`truncate text-sm font-medium ${isDesk ? 'text-[#171513]' : 'text-[#0A0A0A]'}`}>
                    {videoFileName || 'background-video.mp4'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => videoInputRef.current?.click()}
                  className={
                    isDesk
                      ? 'ink-btn-outline px-2.5 py-1 text-[13px] shrink-0 cursor-pointer'
                      : 'rounded border border-[#D4D4D4] bg-[#FFFFFF] px-2.5 py-1 text-[11px] font-medium text-[#0A0A0A] shrink-0 cursor-pointer hover:bg-[#F5F5F5]'
                  }
                >
                  {tr('Change video', 'Cambiar vídeo')}
                </button>
              </div>

              {isLoadingVideo ? (
                <div
                  className={`flex h-28 items-center justify-center text-xs ${
                    isDesk
                      ? 'ink-canvas-frame text-[#57524C]'
                      : 'border border-[#E5E5E5] bg-[#FFFFFF] text-[#525252]'
                  }`}
                >
                  {tr('Loading preview...', 'Cargando vista previa...')}
                </div>
              ) : previewVideoUrl ? (
                <div
                  className={`relative h-32 w-full overflow-hidden ${
                    isDesk ? 'ink-canvas-frame' : 'border border-[#E5E5E5] bg-[#FFFFFF]'
                  }`}
                >
                  <video
                    src={previewVideoUrl}
                    muted
                    loop
                    autoPlay
                    playsInline
                    className="h-full w-full object-cover"
                  />
                  <div
                    className="pointer-events-none absolute inset-0"
                    style={{
                      backgroundColor: `rgba(250, 248, 242, ${Math.max(
                        0.15,
                        Math.min(0.88, 1 - videoOpacity / 100)
                      ).toFixed(2)})`,
                    }}
                  />
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <span
                      className={`px-2.5 py-1 text-[11px] font-medium ${
                        isDesk
                          ? 'ink-sketch-box-light bg-[#FAF8F2]/85 text-[#171513]'
                          : 'border border-[#0A0A0A]/30 bg-[#FFFFFF]/80 text-[#0A0A0A]'
                      }`}
                    >
                      {tr('Canvas contrast preview', 'Vista de contraste del lienzo')}
                    </span>
                  </div>
                </div>
              ) : null}

              <div className="grid gap-3 sm:grid-cols-2 sm:items-center">
                <div>
                  <div
                    className={`flex items-center justify-between text-xs ${
                      isDesk ? 'text-[#57524C]' : 'text-[#525252]'
                    }`}
                  >
                    <span className={`font-medium ${isDesk ? 'text-[#171513]' : 'text-[#0A0A0A]'}`}>
                      {tr('Video visibility', 'Visibilidad del vídeo')}
                    </span>
                    <span className="font-mono tabular-nums">{videoOpacity}%</span>
                  </div>
                  <input
                    type="range"
                    min={15}
                    max={85}
                    step={1}
                    value={videoOpacity}
                    onChange={(e) => setVideoOpacity(Number(e.target.value))}
                    className={`mt-1 w-full cursor-pointer ${isDesk ? 'accent-[#171513]' : 'accent-[#0A0A0A]'}`}
                  />
                </div>

                <button
                  type="button"
                  onClick={() => setVideoMuted(!videoMuted)}
                  className={
                    isDesk
                      ? 'ink-btn-outline inline-flex items-center justify-center gap-1.5 px-3 py-2 text-[14px] cursor-pointer'
                      : 'inline-flex items-center justify-center gap-1.5 rounded border border-[#D4D4D4] bg-[#FFFFFF] px-3 py-2 text-xs font-medium text-[#0A0A0A] cursor-pointer hover:bg-[#F5F5F5]'
                  }
                >
                  {videoMuted ? (
                    <>
                      <VolumeX className="h-3.5 w-3.5" />
                      <span>{tr('Video audio: Muted', 'Audio del vídeo: Silenciado')}</span>
                    </>
                  ) : (
                    <>
                      <Volume2 className="h-3.5 w-3.5" />
                      <span>{tr('Video audio: Active', 'Audio del vídeo: Activo')}</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => videoInputRef.current?.click()}
              className={
                isDesk
                  ? 'ink-sketch-box-light mt-2.5 flex w-full items-center justify-center gap-2 bg-[#F3EFE4]/60 px-4 py-4 text-[15px] font-medium text-[#171513] cursor-pointer transition-colors hover:bg-[#EFE9DA]'
                  : 'mt-2.5 flex w-full items-center justify-center gap-2 border border-dashed border-[#A3A3A3] bg-[#FAFAFA] px-4 py-4 text-xs font-medium text-[#0A0A0A] cursor-pointer transition-colors hover:border-[#0A0A0A] hover:bg-[#F3F3F3]'
              }
            >
              <Upload className="h-4 w-4" />
              <span>{tr('Upload background video (MP4, WebM, MOV)', 'Subir vídeo de fondo (MP4, WebM, MOV)')}</span>
            </button>
          )}
        </div>

        {/* Mandatory silent pre-song reaction lead-in (no numbers) */}
        <div
          className={`space-y-2.5 ${
            isDesk ? 'pt-3' : 'border-t border-[#E5E5E5] pt-4'
          }`}
        >
          {isDesk && <InkStrokeRule className="opacity-65" />}
          <div>
            <h3
              className={`inline-flex items-center gap-1.5 font-semibold ${
                isDesk ? 'font-display text-2xl leading-none text-[#171513]' : 'text-sm text-[#0A0A0A]'
              }`}
            >
              <Clock className="h-3.5 w-3.5" />
              <span>{tr('Silent reaction lead-in', 'Espera silenciosa inicial')}</span>
            </h3>
            <p className={isDesk ? 'mt-0.5 text-[13px] text-[#57524C]' : 'mt-0.5 text-[11px] text-[#525252]'}>
              {tr(
                'Always active before the song plays, with no numbers. Players see the opening notes or strokes arrive silently so they can react in time.',
                'Siempre activa antes de que suene la canción, sin números. Los jugadores ven llegar las primeras notas o trazos en silencio para reaccionar a tiempo.'
              )}
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {[1, 2, 3, 4, 5].map((sec) => {
              const active = leadInSec === sec;
              const label = `${sec}s`;
              return isDesk ? (
                <InkChoiceButton
                  key={sec}
                  active={active}
                  onClick={() => setLeadInSec(sec)}
                  className="min-h-[40px] px-4 py-1.5 text-[14px]"
                >
                  {label}
                </InkChoiceButton>
              ) : (
                <button
                  key={sec}
                  type="button"
                  onClick={() => setLeadInSec(sec)}
                  className={`min-h-[40px] rounded-md border px-4 py-1.5 font-mono text-xs font-medium cursor-pointer transition-colors ${
                    active
                      ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                      : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#525252] hover:border-[#0A0A0A] hover:text-[#0A0A0A]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Minimal play UI toggle */}
        <div
          className={`space-y-2 ${
            isDesk ? 'pt-3' : 'border-t border-[#E5E5E5] pt-4'
          }`}
        >
          {isDesk && <InkStrokeRule className="opacity-65" />}
          <button
            type="button"
            onClick={() => setMinimalPlayUi((v) => !v)}
            className="flex w-full items-start justify-between gap-3 text-left cursor-pointer"
          >
            <div>
              <h3
                className={`inline-flex items-center gap-1.5 font-semibold ${
                  isDesk ? 'font-display text-2xl leading-none text-[#171513]' : 'text-sm text-[#0A0A0A]'
                }`}
              >
                <EyeOff className="h-3.5 w-3.5" />
                <span>{tr('Minimal play UI (no HUD)', 'Ocultar interfaz al jugar')}</span>
              </h3>
              <p className={isDesk ? 'mt-0.5 text-[13px] text-[#57524C]' : 'mt-0.5 text-[11px] text-[#525252]'}>
                {tr(
                  'Hide score, combo, and progress bar while playing — keep only the pause button and playfield.',
                  'Oculta puntos, combo y barra de progreso durante la partida: deja solo pausa y la zona de juego.'
                )}
              </p>
            </div>
            {isDesk ? (
              <InkCheckbox checked={minimalPlayUi} className="mt-1 shrink-0" />
            ) : (
              <span
                className={`mt-1 inline-flex h-4 w-4 shrink-0 items-center justify-center border text-[10px] ${
                  minimalPlayUi
                    ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                    : 'border-[#A3A3A3] bg-[#FFFFFF]'
                }`}
              >
                {minimalPlayUi ? '✓' : ''}
              </span>
            )}
          </button>
        </div>

        {errorMsg && (
          <div
            className={
              isDesk
                ? 'ink-sketch-box bg-[#F3EFE4] px-3.5 py-2.5 text-[15px] font-medium text-[#171513]'
                : 'border border-[#0A0A0A] bg-[#F5F5F5] px-3.5 py-2.5 text-sm font-medium text-[#0A0A0A]'
            }
          >
            {errorMsg}
          </div>
        )}

        <div className={`flex items-center justify-end gap-2.5 pt-4 ${isDesk ? '' : 'border-t border-[#E5E5E5]'}`}>
          <button
            type="button"
            onClick={onClose}
            className={
              isDesk
                ? 'ink-btn-outline px-4 py-2 text-[15px] font-medium cursor-pointer'
                : 'rounded-md border border-[#D4D4D4] bg-[#FFFFFF] px-4 py-2 text-xs font-medium text-[#0A0A0A] cursor-pointer hover:bg-[#F5F5F5]'
            }
          >
            {tr('Cancel', 'Cancelar')}
          </button>
          <button
            type="submit"
            disabled={isSaving}
            className={
              isDesk
                ? 'ink-btn-fill px-5 py-2 text-[15px] font-semibold cursor-pointer disabled:opacity-50'
                : 'rounded-md bg-[#0A0A0A] px-5 py-2 text-xs font-medium text-[#FFFFFF] cursor-pointer hover:bg-[#262626] disabled:bg-[#A3A3A3]'
            }
          >
            {isSaving ? tr('Saving...', 'Guardando...') : tr('Apply changes', 'Aplicar cambios')}
          </button>
        </div>
      </form>
    </div>
  );

  if (variant === 'desk-sheet') {
    return sheetBody;
  }

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 ${
        isDesk ? 'bg-[#2A2622]/75' : 'bg-[#0A0A0A]/50'
      }`}
      role="dialog"
      aria-modal="true"
      aria-label={tr('Customize level', 'Personalizar nivel')}
    >
      {sheetBody}
    </div>
  );
}
