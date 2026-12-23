import { useEffect, useRef } from 'react';
import {
  Film,
  Moon,
  PenTool,
  Plus,
  Settings,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { formatTime } from '../lib/format';
import { localizePresetName, useLanguage } from '../lib/i18n';
import { renderBrushPreviewStrip } from '../lib/inkTrail';
import {
  PEN_PRESETS,
  type BgDimZone,
  type LevelAmbientEffect,
  type LevelPaperTint,
  type PenChangeZone,
  type PenConfig,
  type VideoOnlyZone,
} from '../types/game';
import { InkCheckbox, InkStrokeRule } from './InkSketchPrimitives';
import {
  AMBIENT_EFFECT_OPTIONS,
  DIM_COLOR_PRESETS,
  PAPER_TINT_OPTIONS,
} from './LevelAmbientOverlay';

interface LevelCustomizePanelProps {
  theme: 'desk' | 'classic';
  duration: number;
  getCurrentTime: () => number;
  onSeek: (time: number) => void;
  onOpenSettings: () => void;
  activePenConfig?: PenConfig;
  selectedZoneId?: string | null;
  onSelectZone?: (id: string | null) => void;
  bgDimZones: BgDimZone[];
  onChangeBgDimZones: (zones: BgDimZone[]) => void;
  penChangeZones: PenChangeZone[];
  onChangePenChangeZones: (zones: PenChangeZone[]) => void;
  videoOnlyZones: VideoOnlyZone[];
  onChangeVideoOnlyZones: (zones: VideoOnlyZone[]) => void;
  suggestedPen?: PenConfig;
  suggestedPenLabel?: string;
  onChangeSuggestedPen: (pen?: PenConfig, label?: string) => void;
  ambientEffect: LevelAmbientEffect;
  onChangeAmbientEffect: (fx: LevelAmbientEffect) => void;
  ambientIntensity: number;
  onChangeAmbientIntensity: (val: number) => void;
  paperTint: LevelPaperTint;
  onChangePaperTint: (tint: LevelPaperTint) => void;
  subtleVignette: boolean;
  onChangeSubtleVignette: (val: boolean) => void;
  subtleBeatPulse: boolean;
  onChangeSubtleBeatPulse: (val: boolean) => void;
}

function roundTime(t: number, max: number): number {
  return Math.max(0, Math.min(max, Math.round(t * 100) / 100));
}

export function LevelCustomizePanel({
  theme,
  duration,
  getCurrentTime,
  onSeek,
  onOpenSettings,
  activePenConfig,
  selectedZoneId,
  onSelectZone,
  bgDimZones,
  onChangeBgDimZones,
  penChangeZones,
  onChangePenChangeZones,
  videoOnlyZones,
  onChangeVideoOnlyZones,
  suggestedPen,
  suggestedPenLabel,
  onChangeSuggestedPen,
  ambientEffect,
  onChangeAmbientEffect,
  ambientIntensity,
  onChangeAmbientIntensity,
  paperTint,
  onChangePaperTint,
  subtleVignette,
  onChangeSubtleVignette,
  subtleBeatPulse,
  onChangeSubtleBeatPulse,
}: LevelCustomizePanelProps) {
  const { lang, tr } = useLanguage();
  const isDesk = theme === 'desk';
  const maxDuration = Math.max(1, Math.round((duration || 300) * 100) / 100);
  const penPreviewRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = penPreviewRef.current;
    if (!canvas || !suggestedPen) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = 260;
    const h = 44;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    renderBrushPreviewStrip(
      ctx,
      w,
      h,
      { ...suggestedPen, thicknessPx: Math.min(14, suggestedPen.thicknessPx) },
      0,
      isDesk ? '#FAF8F2' : '#FFFFFF',
      isDesk ? '#E7E2D6' : '#EFEFEF'
    );
  }, [suggestedPen, isDesk]);

  const cardClass = isDesk
    ? 'ink-sketch-box-light bg-[#F3EFE4]/70 p-3'
    : 'border border-[#E5E5E5] bg-[#FAFAFA] p-3';

  const inputClass = `w-16 border px-1.5 py-1 font-mono text-[11px] tabular-nums ${
    isDesk
      ? 'border-[#171513]/25 bg-[#FAF8F2] text-[#171513]'
      : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A]'
  }`;

  const smallBtnClass = isDesk
    ? 'ink-btn-outline inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer'
    : 'inline-flex items-center gap-1 rounded border border-[#D4D4D4] bg-[#FFFFFF] px-2 py-1 text-[11px] font-medium text-[#0A0A0A] whitespace-nowrap shrink-0 cursor-pointer hover:bg-[#F5F5F5]';

  const sectionHeading = `inline-flex items-center gap-1.5 font-semibold ${
    isDesk ? 'font-display text-xl leading-none text-[#171513]' : 'text-sm text-[#0A0A0A]'
  }`;

  const nowSec = () => roundTime(getCurrentTime(), maxDuration);

  const addDimZoneAtPlayhead = () => {
    const start = nowSec();
    const end = roundTime(Math.min(maxDuration, start + 6), maxDuration);
    const id = crypto.randomUUID();
    onChangeBgDimZones(
      [
        ...bgDimZones,
        {
          id,
          startTime: start,
          endTime: Math.max(start + 0.5, end),
          dim: 55,
          color: '#0A0908',
        },
      ].sort((a, b) => a.startTime - b.startTime)
    );
    onSelectZone?.(id);
  };

  const addPenChangeAtPlayhead = () => {
    const fallback = PEN_PRESETS[0];
    const nextPen = activePenConfig ? { ...activePenConfig } : { ...fallback.config };
    const id = crypto.randomUUID();
    onChangePenChangeZones(
      [
        ...penChangeZones,
        {
          id,
          time: nowSec(),
          pen: nextPen,
          label: activePenConfig
            ? localizePresetName(activePenConfig.presetId, 'Brush', lang)
            : localizePresetName(fallback.id, fallback.name, lang),
        },
      ].sort((a, b) => a.time - b.time)
    );
    onSelectZone?.(id);
  };

  const addVideoOnlyAtPlayhead = () => {
    const start = nowSec();
    const end = roundTime(Math.min(maxDuration, start + 4), maxDuration);
    const id = crypto.randomUUID();
    onChangeVideoOnlyZones(
      [
        ...videoOnlyZones,
        {
          id,
          startTime: start,
          endTime: Math.max(start + 0.5, end),
        },
      ].sort((a, b) => a.startTime - b.startTime)
    );
    onSelectZone?.(id);
  };

  return (
    <section
      className={
        isDesk
          ? 'paper-sheet space-y-5 p-4 sm:p-5'
          : 'border border-[#E5E5E5] bg-[#FFFFFF] space-y-5 p-4 sm:p-5'
      }
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2
            className={`font-display font-bold ${
              isDesk ? 'text-2xl leading-none text-[#171513]' : 'text-base text-[#0A0A0A]'
            }`}
          >
            {tr('Visual editor', 'Editor visual')}
          </h2>
          <p className={isDesk ? 'mt-0.5 text-[13px] text-[#57524C]' : 'mt-0.5 text-xs text-[#525252]'}>
            {tr(
              'Drag zones, edges, or brush pins directly on the timeline above, or drop a new effect at the playhead below.',
              'Arrastra tramos, bordes o pines directamente en la línea de tiempo de arriba, o añade uno nuevo en el cursor aquí abajo.'
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" onClick={addDimZoneAtPlayhead} className={smallBtnClass}>
            <Plus className="h-3 w-3" />
            <span>{tr('Dim', 'Oscuro')}</span>
          </button>
          <button type="button" onClick={addPenChangeAtPlayhead} className={smallBtnClass}>
            <Plus className="h-3 w-3" />
            <span>{tr('Brush', 'Pincel')}</span>
          </button>
          <button type="button" onClick={addVideoOnlyAtPlayhead} className={smallBtnClass}>
            <Plus className="h-3 w-3" />
            <span>{tr('Video break', 'Solo vídeo')}</span>
          </button>
          <button type="button" onClick={onOpenSettings} className={smallBtnClass}>
            <Settings className="h-3 w-3" />
            <span>{tr('Level settings', 'Config. nivel')}</span>
          </button>
        </div>
      </div>

      {isDesk && <InkStrokeRule className="opacity-60" />}

      {/* Timed background dimming sections */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className={sectionHeading}>
              <Moon className="h-3.5 w-3.5" />
              <span>{tr('Background dimming sections', 'Oscurecimiento por tramos')}</span>
            </h3>
            <p className={isDesk ? 'mt-0.5 text-[12px] text-[#57524C]' : 'mt-0.5 text-[11px] text-[#525252]'}>
              {tr(
                'Change background darkness and tint color during chosen parts of the song.',
                'Cambia cuánto se oscurece el fondo y el color del tinte en partes elegidas de la canción.'
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={addDimZoneAtPlayhead}
            className={smallBtnClass}
          >
            <Plus className="h-3 w-3" />
            <span>{tr('Add at playhead', 'Añadir aquí')}</span>
          </button>
        </div>

        {bgDimZones.length === 0 ? (
          <p className={isDesk ? 'text-[13px] italic text-[#8C8479]' : 'text-[11px] text-[#737373]'}>
            {tr('No custom dimming sections yet.', 'Sin tramos de oscurecimiento aún.')}
          </p>
        ) : (
          <div className="space-y-2">
            {bgDimZones.map((zone) => {
              const activeHex = zone.color || '#0A0908';
              const isSelected = zone.id === selectedZoneId;
              return (
                <div
                  key={zone.id}
                  onClick={() => onSelectZone?.(zone.id)}
                  className={`${cardClass} space-y-2 transition-shadow ${
                    isSelected ? 'ring-2 ring-[#B91C1C]' : ''
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <label className={`flex items-center gap-1 text-[11px] ${isDesk ? 'text-[#57524C]' : 'text-[#525252]'}`}>
                      <span>{tr('Start', 'Inicio')}</span>
                      <input
                        type="number"
                        min={0}
                        max={maxDuration}
                        step={0.1}
                        value={zone.startTime}
                        onChange={(e) => {
                          const val = roundTime(Number(e.target.value) || 0, maxDuration);
                          onChangeBgDimZones(
                            bgDimZones.map((z) => (z.id === zone.id ? { ...z, startTime: val } : z))
                          );
                        }}
                        className={inputClass}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        const val = nowSec();
                        onChangeBgDimZones(
                          bgDimZones.map((z) =>
                            z.id === zone.id
                              ? { ...z, startTime: val, endTime: Math.max(val + 0.2, z.endTime) }
                              : z
                          )
                        );
                      }}
                      className={smallBtnClass}
                      title={tr('Set start to current playhead', 'Usar tiempo actual como inicio')}
                    >
                      {tr('Now', 'Ahora')}
                    </button>

                    <label className={`flex items-center gap-1 text-[11px] ${isDesk ? 'text-[#57524C]' : 'text-[#525252]'}`}>
                      <span>{tr('End', 'Fin')}</span>
                      <input
                        type="number"
                        min={0}
                        max={maxDuration + 1}
                        step={0.1}
                        value={zone.endTime}
                        onChange={(e) => {
                          const val = Math.max(0, Math.round((Number(e.target.value) || 0) * 100) / 100);
                          onChangeBgDimZones(
                            bgDimZones.map((z) => (z.id === zone.id ? { ...z, endTime: val } : z))
                          );
                        }}
                        className={inputClass}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        const val = nowSec();
                        onChangeBgDimZones(
                          bgDimZones.map((z) =>
                            z.id === zone.id
                              ? { ...z, endTime: Math.max(z.startTime + 0.2, val) }
                              : z
                          )
                        );
                      }}
                      className={smallBtnClass}
                      title={tr('Set end to current playhead', 'Usar tiempo actual como fin')}
                    >
                      {tr('Now', 'Ahora')}
                    </button>

                    <button
                      type="button"
                      onClick={() => onSeek(zone.startTime)}
                      className={`px-1.5 py-0.5 font-mono text-[10px] underline underline-offset-2 cursor-pointer ${
                        isDesk ? 'text-[#57524C] hover:text-[#171513]' : 'text-[#525252] hover:text-[#0A0A0A]'
                      }`}
                    >
                      {formatTime(zone.startTime, true)}
                    </button>

                    <div className="flex flex-1 items-center gap-2 min-w-[130px]">
                      <input
                        type="range"
                        min={0}
                        max={90}
                        step={5}
                        value={zone.dim}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          onChangeBgDimZones(
                            bgDimZones.map((z) => (z.id === zone.id ? { ...z, dim: val } : z))
                          );
                        }}
                        className={`flex-1 cursor-pointer ${isDesk ? 'accent-[#171513]' : 'accent-[#0A0A0A]'}`}
                      />
                      <span className="w-8 text-right font-mono text-[11px] tabular-nums">
                        {zone.dim}%
                      </span>
                      <button
                        type="button"
                        onClick={() => onChangeBgDimZones(bgDimZones.filter((z) => z.id !== zone.id))}
                        aria-label={tr('Remove section', 'Quitar tramo')}
                        className="p-1 text-[#57524C] cursor-pointer hover:text-[#171513]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className={`text-[11px] mr-0.5 ${isDesk ? 'text-[#57524C]' : 'text-[#525252]'}`}>
                      {tr('Color:', 'Color:')}
                    </span>
                    {DIM_COLOR_PRESETS.map((preset) => {
                      const picked = activeHex.toUpperCase() === preset.hex.toUpperCase();
                      return (
                        <button
                          key={preset.hex}
                          type="button"
                          title={lang === 'es' ? preset.es : preset.en}
                          onClick={() =>
                            onChangeBgDimZones(
                              bgDimZones.map((z) =>
                                z.id === zone.id ? { ...z, color: preset.hex } : z
                              )
                            )
                          }
                          className={`h-5 w-5 rounded-full border cursor-pointer ${
                            picked
                              ? 'scale-110 border-[#B91C1C] ring-2 ring-[#B91C1C]/40'
                              : 'border-[#171513]/30 hover:scale-105'
                          }`}
                          style={{ backgroundColor: preset.hex }}
                        />
                      );
                    })}
                    <label
                      className={`ml-1 inline-flex items-center gap-1 border px-1.5 py-0.5 text-[10px] cursor-pointer ${
                        isDesk
                          ? 'border-[#171513]/25 bg-[#FAF8F2] text-[#171513]'
                          : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A]'
                      }`}
                    >
                      <input
                        type="color"
                        value={activeHex}
                        onChange={(e) =>
                          onChangeBgDimZones(
                            bgDimZones.map((z) =>
                              z.id === zone.id
                                ? { ...z, color: e.target.value.toUpperCase() }
                                : z
                            )
                          )
                        }
                        className="h-3.5 w-3.5 cursor-pointer border-0 bg-transparent p-0"
                      />
                      <span className="font-mono">{activeHex.toUpperCase()}</span>
                    </label>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {isDesk && <InkStrokeRule className="opacity-60" />}

      {/* Mid-song brush changes */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className={sectionHeading}>
              <PenTool className="h-3.5 w-3.5" />
              <span>{tr('Mid-song brush changes', 'Cambios de pincel en la canción')}</span>
            </h3>
            <p className={isDesk ? 'mt-0.5 text-[12px] text-[#57524C]' : 'mt-0.5 text-[11px] text-[#525252]'}>
              {tr(
                'Active when the player toggles “Level brush” during play.',
                'Se activan cuando el jugador enciende «Pincel del nivel» al jugar.'
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={addPenChangeAtPlayhead}
            className={smallBtnClass}
          >
            <Plus className="h-3 w-3" />
            <span>{tr('Add at playhead', 'Añadir aquí')}</span>
          </button>
        </div>

        {penChangeZones.length === 0 ? (
          <p className={isDesk ? 'text-[13px] italic text-[#8C8479]' : 'text-[11px] text-[#737373]'}>
            {tr('No mid-song brush switches yet.', 'Sin cambios de pincel aún.')}
          </p>
        ) : (
          <div className="space-y-2">
            {penChangeZones.map((zone) => (
              <div
                key={zone.id}
                onClick={() => onSelectZone?.(zone.id)}
                className={`${cardClass} flex flex-wrap items-center gap-2 transition-shadow ${
                  zone.id === selectedZoneId ? 'ring-2 ring-[#B91C1C]' : ''
                }`}
              >
                <label className={`flex items-center gap-1 text-[11px] shrink-0 ${isDesk ? 'text-[#57524C]' : 'text-[#525252]'}`}>
                  <span>{tr('At', 'En')}</span>
                  <input
                    type="number"
                    min={0}
                    max={maxDuration}
                    step={0.1}
                    value={zone.time}
                    onChange={(e) => {
                      const val = roundTime(Number(e.target.value) || 0, maxDuration);
                      onChangePenChangeZones(
                        penChangeZones
                          .map((z) => (z.id === zone.id ? { ...z, time: val } : z))
                          .sort((a, b) => a.time - b.time)
                      );
                    }}
                    className={inputClass}
                  />
                </label>
                <button
                  type="button"
                  onClick={() => {
                    const val = nowSec();
                    onChangePenChangeZones(
                      penChangeZones
                        .map((z) => (z.id === zone.id ? { ...z, time: val } : z))
                        .sort((a, b) => a.time - b.time)
                    );
                  }}
                  className={smallBtnClass}
                >
                  {tr('Now', 'Ahora')}
                </button>
                <button
                  type="button"
                  onClick={() => onSeek(zone.time)}
                  className={`px-1 py-0.5 font-mono text-[10px] underline underline-offset-2 cursor-pointer ${
                    isDesk ? 'text-[#57524C] hover:text-[#171513]' : 'text-[#525252] hover:text-[#0A0A0A]'
                  }`}
                >
                  {formatTime(zone.time, true)}
                </button>

                <select
                  value={zone.pen.presetId}
                  onChange={(e) => {
                    const found = PEN_PRESETS.find((p) => p.id === e.target.value);
                    if (!found) return;
                    onChangePenChangeZones(
                      penChangeZones.map((z) =>
                        z.id === zone.id
                          ? {
                              ...z,
                              pen: { ...found.config },
                              label: localizePresetName(found.id, found.name, lang),
                            }
                          : z
                      )
                    );
                  }}
                  className={`flex-1 min-w-[130px] border px-2 py-1 text-[12px] ${
                    isDesk
                      ? 'border-[#171513]/25 bg-[#FAF8F2] text-[#171513]'
                      : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A]'
                  }`}
                >
                  {PEN_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {localizePresetName(p.id, p.name, lang)}
                    </option>
                  ))}
                </select>

                <input
                  type="color"
                  title={tr('Ink color', 'Color de tinta')}
                  value={zone.pen.customColor || '#171513'}
                  onChange={(e) => {
                    const hex = e.target.value.toUpperCase();
                    onChangePenChangeZones(
                      penChangeZones.map((z) =>
                        z.id === zone.id
                          ? {
                              ...z,
                              pen: { ...z.pen, inkPigment: 'personalizado', customColor: hex },
                            }
                          : z
                      )
                    );
                  }}
                  className="h-6 w-6 cursor-pointer border border-[#171513]/25 bg-transparent p-0"
                />

                {activePenConfig && (
                  <button
                    type="button"
                    onClick={() =>
                      onChangePenChangeZones(
                        penChangeZones.map((z) =>
                          z.id === zone.id
                            ? {
                                ...z,
                                pen: { ...activePenConfig },
                                label: localizePresetName(activePenConfig.presetId, 'Brush', lang),
                              }
                            : z
                        )
                      )
                    }
                    className={smallBtnClass}
                  >
                    {tr('My brush', 'Mi pincel')}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onChangePenChangeZones(penChangeZones.filter((z) => z.id !== zone.id))}
                  aria-label={tr('Remove switch', 'Quitar cambio')}
                  className="p-1 text-[#57524C] cursor-pointer hover:text-[#171513]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {isDesk && <InkStrokeRule className="opacity-60" />}

      {/* Video-only breaks */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className={sectionHeading}>
              <Film className="h-3.5 w-3.5" />
              <span>{tr('Video-only breaks', 'Solo vídeo (ocultar zona de juego)')}</span>
            </h3>
            <p className={isDesk ? 'mt-0.5 text-[12px] text-[#57524C]' : 'mt-0.5 text-[11px] text-[#525252]'}>
              {tr(
                'Fade out the playfield so only the background video shows (active with “Level brush”).',
                'Desvanece la zona de juego para dejar solo el vídeo de fondo (activo con «Pincel del nivel»).'
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={addVideoOnlyAtPlayhead}
            className={smallBtnClass}
          >
            <Plus className="h-3 w-3" />
            <span>{tr('Add at playhead', 'Añadir aquí')}</span>
          </button>
        </div>

        {videoOnlyZones.length === 0 ? (
          <p className={isDesk ? 'text-[13px] italic text-[#8C8479]' : 'text-[11px] text-[#737373]'}>
            {tr('No video-only breaks yet.', 'Sin tramos de solo vídeo aún.')}
          </p>
        ) : (
          <div className="space-y-2">
            {videoOnlyZones.map((zone) => (
              <div
                key={zone.id}
                onClick={() => onSelectZone?.(zone.id)}
                className={`${cardClass} flex flex-wrap items-center gap-2 transition-shadow ${
                  zone.id === selectedZoneId ? 'ring-2 ring-[#B91C1C]' : ''
                }`}
              >
                <label className={`flex items-center gap-1 text-[11px] ${isDesk ? 'text-[#57524C]' : 'text-[#525252]'}`}>
                  <span>{tr('Start', 'Inicio')}</span>
                  <input
                    type="number"
                    min={0}
                    max={maxDuration}
                    step={0.1}
                    value={zone.startTime}
                    onChange={(e) => {
                      const val = roundTime(Number(e.target.value) || 0, maxDuration);
                      onChangeVideoOnlyZones(
                        videoOnlyZones.map((z) => (z.id === zone.id ? { ...z, startTime: val } : z))
                      );
                    }}
                    className={inputClass}
                  />
                </label>
                <button
                  type="button"
                  onClick={() => {
                    const val = nowSec();
                    onChangeVideoOnlyZones(
                      videoOnlyZones.map((z) =>
                        z.id === zone.id
                          ? { ...z, startTime: val, endTime: Math.max(val + 0.2, z.endTime) }
                          : z
                      )
                    );
                  }}
                  className={smallBtnClass}
                >
                  {tr('Now', 'Ahora')}
                </button>

                <label className={`flex items-center gap-1 text-[11px] ${isDesk ? 'text-[#57524C]' : 'text-[#525252]'}`}>
                  <span>{tr('End', 'Fin')}</span>
                  <input
                    type="number"
                    min={0}
                    max={maxDuration + 1}
                    step={0.1}
                    value={zone.endTime}
                    onChange={(e) => {
                      const val = Math.max(0, Math.round((Number(e.target.value) || 0) * 100) / 100);
                      onChangeVideoOnlyZones(
                        videoOnlyZones.map((z) => (z.id === zone.id ? { ...z, endTime: val } : z))
                      );
                    }}
                    className={inputClass}
                  />
                </label>
                <button
                  type="button"
                  onClick={() => {
                    const val = nowSec();
                    onChangeVideoOnlyZones(
                      videoOnlyZones.map((z) =>
                        z.id === zone.id
                          ? { ...z, endTime: Math.max(z.startTime + 0.2, val) }
                          : z
                      )
                    );
                  }}
                  className={smallBtnClass}
                >
                  {tr('Now', 'Ahora')}
                </button>

                <button
                  type="button"
                  onClick={() => onSeek(zone.startTime)}
                  className={`px-1.5 py-0.5 font-mono text-[10px] underline underline-offset-2 cursor-pointer ${
                    isDesk ? 'text-[#57524C] hover:text-[#171513]' : 'text-[#525252] hover:text-[#0A0A0A]'
                  }`}
                >
                  {formatTime(zone.startTime, true)}
                </button>

                <button
                  type="button"
                  onClick={() => onChangeVideoOnlyZones(videoOnlyZones.filter((z) => z.id !== zone.id))}
                  aria-label={tr('Remove break', 'Quitar tramo')}
                  className="ml-auto p-1 text-[#57524C] cursor-pointer hover:text-[#171513]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {isDesk && <InkStrokeRule className="opacity-60" />}

      {/* Suggested brush & subtle atmosphere */}
      <div className="space-y-3">
        <h3 className={sectionHeading}>
          <Sparkles className="h-3.5 w-3.5" />
          <span>{tr('Suggested brush & atmosphere', 'Pincel sugerido y atmósfera')}</span>
        </h3>

        <div className={`${cardClass} space-y-2`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className={isDesk ? 'text-[13px] font-medium text-[#171513]' : 'text-xs font-medium text-[#0A0A0A]'}>
              {tr('Suggested brush', 'Pincel sugerido')}
            </span>
            <div className="flex items-center gap-1.5">
              {activePenConfig && (
                <button
                  type="button"
                  onClick={() => {
                    const matched = PEN_PRESETS.find((p) => p.id === activePenConfig.presetId);
                    onChangeSuggestedPen(
                      { ...activePenConfig },
                      matched
                        ? localizePresetName(matched.id, matched.name, lang)
                        : tr('Custom brush', 'Pincel personalizado')
                    );
                  }}
                  className={smallBtnClass}
                >
                  {tr('Use my brush', 'Usar mi pincel')}
                </button>
              )}
              {suggestedPen && (
                <button
                  type="button"
                  onClick={() => onChangeSuggestedPen(undefined, undefined)}
                  className={`px-1.5 text-[11px] underline underline-offset-2 cursor-pointer ${
                    isDesk ? 'text-[#57524C] hover:text-[#171513]' : 'text-[#525252] hover:text-[#0A0A0A]'
                  }`}
                >
                  {tr('Clear', 'Quitar')}
                </button>
              )}
            </div>
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            <select
              value={suggestedPen?.presetId ?? ''}
              onChange={(e) => {
                const id = e.target.value;
                if (!id) {
                  onChangeSuggestedPen(undefined, undefined);
                  return;
                }
                const found = PEN_PRESETS.find((p) => p.id === id);
                if (found) {
                  onChangeSuggestedPen(
                    { ...found.config },
                    localizePresetName(found.id, found.name, lang)
                  );
                }
              }}
              className={`border px-2 py-1.5 text-[12px] ${
                isDesk
                  ? 'border-[#171513]/25 bg-[#FAF8F2] text-[#171513]'
                  : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A]'
              }`}
            >
              <option value="">{tr('None (player brush)', 'Ninguno (pincel del jugador)')}</option>
              {PEN_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {localizePresetName(p.id, p.name, lang)}
                </option>
              ))}
            </select>

            {suggestedPen && (
              <input
                type="text"
                maxLength={40}
                value={suggestedPenLabel ?? ''}
                onChange={(e) => onChangeSuggestedPen(suggestedPen, e.target.value)}
                placeholder={tr('Brush note / label', 'Nombre o nota del pincel')}
                className={`border px-2 py-1.5 text-[12px] ${
                  isDesk
                    ? 'border-[#171513]/25 bg-[#FAF8F2] text-[#171513]'
                    : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A]'
                }`}
              />
            )}
          </div>

          {suggestedPen && (
            <canvas
              ref={penPreviewRef}
              className={`block h-11 w-full ${
                isDesk ? 'ink-canvas-frame' : 'border border-[#E5E5E5] bg-[#FFFFFF]'
              }`}
            />
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <span className={isDesk ? 'block text-[12px] font-medium text-[#171513]' : 'block text-xs font-medium text-[#0A0A0A]'}>
              {tr('Paper tone (no video)', 'Tono de papel (sin vídeo)')}
            </span>
            <div className="flex flex-wrap gap-1.5">
              {PAPER_TINT_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangePaperTint(opt.id)}
                  className={`inline-flex items-center gap-1 border px-2 py-1 text-[11px] font-medium cursor-pointer ${
                    paperTint === opt.id
                      ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                      : isDesk
                        ? 'border-[#171513]/20 bg-[#FAF8F2] text-[#57524C] hover:text-[#171513]'
                        : 'rounded border-[#D4D4D4] bg-[#FFFFFF] text-[#525252]'
                  }`}
                >
                  <span
                    className="h-3 w-3 rounded-full border border-[#171513]/30"
                    style={{ backgroundColor: isDesk ? opt.deskHex : opt.classicHex }}
                  />
                  <span>{lang === 'es' ? opt.es : opt.en}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <span className={isDesk ? 'block text-[12px] font-medium text-[#171513]' : 'block text-xs font-medium text-[#0A0A0A]'}>
              {tr('Ambient effect', 'Efecto ambiental')}
            </span>
            <div className="flex flex-wrap gap-1.5">
              {AMBIENT_EFFECT_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeAmbientEffect(opt.id)}
                  className={`border px-2 py-1 text-[11px] font-medium cursor-pointer ${
                    ambientEffect === opt.id
                      ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                      : isDesk
                        ? 'border-[#171513]/20 bg-[#FAF8F2] text-[#57524C] hover:text-[#171513]'
                        : 'rounded border-[#D4D4D4] bg-[#FFFFFF] text-[#525252]'
                  }`}
                >
                  {lang === 'es' ? opt.es : opt.en}
                </button>
              ))}
            </div>
          </div>
        </div>

        {(ambientEffect !== 'none' || subtleVignette || subtleBeatPulse) && (
          <div className="flex items-center gap-2">
            <span className={isDesk ? 'text-[12px] text-[#57524C] shrink-0' : 'text-[11px] text-[#525252] shrink-0'}>
              {tr('Intensity', 'Intensidad')}
            </span>
            <input
              type="range"
              min={10}
              max={80}
              step={5}
              value={ambientIntensity}
              onChange={(e) => onChangeAmbientIntensity(Number(e.target.value))}
              className={`flex-1 max-w-[200px] cursor-pointer ${isDesk ? 'accent-[#171513]' : 'accent-[#0A0A0A]'}`}
            />
            <span className="font-mono text-[11px] tabular-nums">{ambientIntensity}%</span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-4 pt-0.5">
          <button
            type="button"
            onClick={() => onChangeSubtleVignette(!subtleVignette)}
            className="inline-flex items-center gap-1.5 cursor-pointer"
          >
            {isDesk ? (
              <InkCheckbox checked={subtleVignette} />
            ) : (
              <span
                className={`inline-flex h-4 w-4 items-center justify-center border text-[10px] ${
                  subtleVignette
                    ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                    : 'border-[#A3A3A3] bg-[#FFFFFF]'
                }`}
              >
                {subtleVignette ? '✓' : ''}
              </span>
            )}
            <span className={isDesk ? 'text-[13px] text-[#171513]' : 'text-xs text-[#0A0A0A]'}>
              {tr('Soft edge vignette', 'Viñeta suave en bordes')}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onChangeSubtleBeatPulse(!subtleBeatPulse)}
            className="inline-flex items-center gap-1.5 cursor-pointer"
          >
            {isDesk ? (
              <InkCheckbox checked={subtleBeatPulse} />
            ) : (
              <span
                className={`inline-flex h-4 w-4 items-center justify-center border text-[10px] ${
                  subtleBeatPulse
                    ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                    : 'border-[#A3A3A3] bg-[#FFFFFF]'
                }`}
              >
                {subtleBeatPulse ? '✓' : ''}
              </span>
            )}
            <span className={isDesk ? 'text-[13px] text-[#171513]' : 'text-xs text-[#0A0A0A]'}>
              {tr('Subtle BPM pulse', 'Pulso sutil al ritmo (BPM)')}
            </span>
          </button>
        </div>
      </div>
    </section>
  );
}
