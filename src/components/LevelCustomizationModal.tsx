import { useEffect, useMemo, useRef, useState } from 'react';
import { Film, Image as ImageIcon, Trash2, Upload, Volume2, VolumeX, X } from 'lucide-react';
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

export interface LevelCustomizationPatch {
  title: string;
  author?: string;
  difficulty: LevelDifficulty;
  coverImage?: string;
  hasBackgroundVideo: boolean;
  videoFileName?: string;
  videoOpacity: number;
  videoMuted: boolean;
}

interface LevelCustomizationModalProps {
  levelId: string;
  initialTitle: string;
  initialAuthor?: string;
  initialDifficulty?: LevelDifficulty;
  initialCoverImage?: string;
  initialHasVideo?: boolean;
  initialVideoFileName?: string;
  initialVideoOpacity?: number;
  initialVideoMuted?: boolean;
  onSaveCustomization: (
    patch: LevelCustomizationPatch,
    updatedVideo: VideoFileRecord | null | undefined
  ) => Promise<void>;
  onClose: () => void;
}

export function LevelCustomizationModal({
  levelId,
  initialTitle,
  initialAuthor,
  initialDifficulty,
  initialCoverImage,
  initialHasVideo,
  initialVideoFileName,
  initialVideoOpacity,
  initialVideoMuted,
  onSaveCustomization,
  onClose,
}: LevelCustomizationModalProps) {
  const coverInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);

  const [title, setTitle] = useState(initialTitle);
  const [author, setAuthor] = useState(initialAuthor ?? '');
  const [difficulty, setDifficulty] = useState<LevelDifficulty>(initialDifficulty ?? 'normal');
  const [coverImage, setCoverImage] = useState<string | undefined>(initialCoverImage);

  const [hasVideo, setHasVideo] = useState(Boolean(initialHasVideo));
  const [videoFileName, setVideoFileName] = useState<string | undefined>(initialVideoFileName);
  const [videoOpacity, setVideoOpacity] = useState<number>(initialVideoOpacity ?? 42);
  const [videoMuted, setVideoMuted] = useState<boolean>(initialVideoMuted ?? true);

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
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo cargar la portada.');
    } finally {
      if (coverInputRef.current) coverInputRef.current.value = '';
    }
  };

  const handleVideoSelected = async (file: File | undefined) => {
    if (!file) return;
    setErrorMsg(null);
    if (!isSupportedVideoFile(file)) {
      setErrorMsg('Selecciona un archivo de video válido (MP4, WebM, MOV o M4V).');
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
      setErrorMsg('No se pudo leer el archivo de video seleccionado.');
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
      setErrorMsg('El título del nivel no puede estar vacío.');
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
          author: author.trim() || undefined,
          difficulty,
          coverImage,
          hasBackgroundVideo: hasVideo,
          videoFileName: hasVideo ? videoFileName : undefined,
          videoOpacity: Math.max(15, Math.min(85, Math.round(videoOpacity))),
          videoMuted,
        },
        resolvedVideo
      );
      onClose();
    } catch {
      setErrorMsg('No se pudieron guardar los cambios de personalización.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A0A0A]/50 p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Personalizar nivel"
    >
      <div className="sumi-sheet max-h-[90vh] w-full max-w-xl overflow-y-auto border border-[#0A0A0A] bg-[#FFFFFF]">
        <div className="flex items-center justify-between border-b border-[#E5E5E5] px-5 py-4">
          <div>
            <h2 className="font-display text-lg font-bold text-[#0A0A0A]">
              Personalizar nivel
            </h2>
            <p className="text-xs text-[#525252]">
              Portada, autor, dificultad y video de fondo durante la partida.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded border border-[#E5E5E5] text-[#525252] cursor-pointer hover:border-[#0A0A0A] hover:text-[#0A0A0A]"
            aria-label="Cerrar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleApply(e)} className="space-y-5 p-5">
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
              <div className="relative h-24 w-24 overflow-hidden border border-[#D4D4D4] bg-[#FAFAFA] flex items-center justify-center">
                {coverImage ? (
                  <img
                    src={coverImage}
                    alt="Portada del nivel"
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
                  className="rounded border border-[#D4D4D4] bg-[#FFFFFF] px-2 py-1 text-[11px] font-medium text-[#0A0A0A] cursor-pointer hover:bg-[#F5F5F5]"
                >
                  {coverImage ? 'Cambiar' : 'Portada'}
                </button>
                {coverImage && (
                  <button
                    type="button"
                    onClick={() => setCoverImage(undefined)}
                    className="rounded border border-[#E5E5E5] bg-[#FFFFFF] p-1 text-[#525252] cursor-pointer hover:border-[#0A0A0A] hover:text-[#0A0A0A]"
                    title="Quitar portada"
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
                  className="block text-xs font-semibold text-[#0A0A0A]"
                >
                  Título
                </label>
                <input
                  id="custom-level-title"
                  type="text"
                  maxLength={80}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="mt-1 w-full border border-[#D4D4D4] bg-[#FFFFFF] px-3 py-2 text-sm text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="custom-level-author"
                  className="block text-xs font-semibold text-[#0A0A0A]"
                >
                  Autor / Creador (opcional)
                </label>
                <input
                  id="custom-level-author"
                  type="text"
                  maxLength={48}
                  value={author}
                  onChange={(e) => setAuthor(e.target.value)}
                  placeholder="Tu nombre o alias"
                  className="mt-1 w-full border border-[#D4D4D4] bg-[#FFFFFF] px-3 py-2 text-sm text-[#0A0A0A] placeholder:text-[#A3A3A3] focus:border-[#0A0A0A] focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Difficulty */}
          <div>
            <span className="block text-xs font-semibold text-[#0A0A0A]">Dificultad</span>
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

          {/* Background Video Section */}
          <div className="border-t border-[#F0F0F0] pt-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <span className="block text-xs font-semibold text-[#0A0A0A]">
                  Video de fondo (opcional)
                </span>
                <span className="block text-[11px] text-[#525252]">
                  Se reproduce detrás del lienzo sincronizado con la música (MP4, WebM, MOV).
                </span>
              </div>
              {hasVideo && (
                <button
                  type="button"
                  onClick={handleRemoveVideo}
                  className="inline-flex items-center gap-1 rounded border border-[#E5E5E5] bg-[#FFFFFF] px-2.5 py-1 text-[11px] font-medium text-[#525252] shrink-0 cursor-pointer hover:border-[#0A0A0A] hover:text-[#0A0A0A]"
                >
                  <Trash2 className="h-3 w-3" />
                  <span>Quitar video</span>
                </button>
              )}
            </div>

            {hasVideo ? (
              <div className="mt-3 space-y-3 border border-[#E5E5E5] bg-[#FAFAFA] p-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <Film className="h-4 w-4 shrink-0 text-[#0A0A0A]" />
                    <span className="truncate text-xs font-medium text-[#0A0A0A]">
                      {videoFileName || 'video-fondo.mp4'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => videoInputRef.current?.click()}
                    className="rounded border border-[#D4D4D4] bg-[#FFFFFF] px-2.5 py-1 text-[11px] font-medium text-[#0A0A0A] shrink-0 cursor-pointer hover:bg-[#F5F5F5]"
                  >
                    Cambiar video
                  </button>
                </div>

                {isLoadingVideo ? (
                  <div className="flex h-28 items-center justify-center border border-[#E5E5E5] bg-[#FFFFFF] text-xs text-[#525252]">
                    Cargando vista previa...
                  </div>
                ) : previewVideoUrl ? (
                  <div className="relative h-32 w-full overflow-hidden border border-[#E5E5E5] bg-[#FFFFFF]">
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
                        backgroundColor: `rgba(255, 255, 255, ${Math.max(
                          0.15,
                          Math.min(0.88, 1 - videoOpacity / 100)
                        ).toFixed(2)})`,
                      }}
                    />
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                      <span className="border border-[#0A0A0A]/30 bg-[#FFFFFF]/80 px-2.5 py-1 text-[11px] font-medium text-[#0A0A0A]">
                        Vista previa con contraste del lienzo
                      </span>
                    </div>
                  </div>
                ) : null}

                <div className="grid gap-3 sm:grid-cols-2 sm:items-center">
                  <div>
                    <div className="flex items-center justify-between text-[11px] text-[#525252]">
                      <span className="font-medium text-[#0A0A0A]">Visibilidad del video</span>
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

                  <button
                    type="button"
                    onClick={() => setVideoMuted(!videoMuted)}
                    className="inline-flex items-center justify-center gap-1.5 rounded border border-[#D4D4D4] bg-[#FFFFFF] px-3 py-2 text-xs font-medium text-[#0A0A0A] cursor-pointer hover:bg-[#F5F5F5]"
                  >
                    {videoMuted ? (
                      <>
                        <VolumeX className="h-3.5 w-3.5" />
                        <span>Audio del video: Silenciado</span>
                      </>
                    ) : (
                      <>
                        <Volume2 className="h-3.5 w-3.5" />
                        <span>Audio del video: Activo</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => videoInputRef.current?.click()}
                className="mt-2.5 flex w-full items-center justify-center gap-2 border border-dashed border-[#A3A3A3] bg-[#FAFAFA] px-4 py-4 text-xs font-medium text-[#0A0A0A] cursor-pointer transition-colors hover:border-[#0A0A0A] hover:bg-[#F3F3F3]"
              >
                <Upload className="h-4 w-4" />
                <span>Subir video de fondo (MP4, WebM, MOV)</span>
              </button>
            )}
          </div>

          {errorMsg && (
            <div className="border border-[#0A0A0A] bg-[#F5F5F5] px-3.5 py-2.5 text-xs font-medium text-[#0A0A0A]">
              {errorMsg}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 border-t border-[#E5E5E5] pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-[#D4D4D4] bg-[#FFFFFF] px-4 py-2 text-xs font-medium text-[#0A0A0A] cursor-pointer hover:bg-[#F5F5F5]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="rounded-md bg-[#0A0A0A] px-5 py-2 text-xs font-medium text-[#FFFFFF] cursor-pointer hover:bg-[#262626] disabled:bg-[#A3A3A3]"
            >
              {isSaving ? 'Guardando...' : 'Aplicar cambios'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
