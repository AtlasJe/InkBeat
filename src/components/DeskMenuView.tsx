import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Copy,
  Download,
  Edit3,
  PenTool,
  Play,
  Plus,
  SlidersHorizontal,
  Trash2,
  Upload,
} from 'lucide-react';
import jamBannerImg from '../assets/images/jam_banner_inkbeat_1797952264661.jpg';
import { CURRENT_VERSION } from '../data/changelog';
import { formatTime } from '../lib/format';
import {
  localizeDifficulty,
  localizePresetName,
  useLanguage,
} from '../lib/i18n';
import { getPrimaryColorHex, renderBrushPreviewStrip } from '../lib/inkTrail';
import {
  PEN_PRESETS,
  type CorridorWidthScale,
  type GameMode,
  type InkTrailMode,
  type LevelRecord,
  type PlaybackRateOption,
  type PlayModifiers,
  type SurvivalMode,
} from '../types/game';
import { ChangelogModal } from './ChangelogModal';
import { DeskHeader } from './DeskHeader';
import {
  InkBrushNibDoodle,
  InkBrushUnderline,
  InkCheckbox,
  InkChoiceButton,
  InkCompassDoodle,
  InkMetronomeDoodle,
  InkSealStamp,
  InkStrokeRule,
} from './InkSketchPrimitives';
import { localizeAmbientEffect } from './LevelAmbientOverlay';

interface DeskMenuViewProps {
  levels: LevelRecord[];
  isLoading: boolean;
  loadError?: string | null;
  modifiers: PlayModifiers;
  onChangeModifiers: (next: PlayModifiers) => void;
  onSwitchToClassic: () => void;
  onCreateNew: () => void;
  onOpenGuide: () => void;
  onOpenPenStudio: () => void;
  onPlayLevel: (level: LevelRecord) => void;
  onEditLevel: (level: LevelRecord) => void;
  onUpdateLevel: (updated: LevelRecord) => Promise<void>;
  onDuplicateLevel: (levelId: string) => void;
  onExportLevel: (levelId: string) => void;
  onExportAllLevels: () => Promise<number>;
  onImportFile: (file: File) => Promise<number>;
  onDeleteLevel: (levelId: string) => void;
  onClearAllLevels?: () => void;
}

const WIDTH_OPTIONS: Array<{ value: CorridorWidthScale; label: string }> = [
  { value: 0.55, label: '0.55x' },
  { value: 0.75, label: '0.75x' },
  { value: 1.0, label: '1.0x' },
  { value: 1.35, label: '1.35x' },
  { value: 1.75, label: '1.75x' },
];

const INK_OPTIONS: Array<{ value: InkTrailMode; en: string; es: string }> = [
  { value: 'fast-fade', en: 'Fast Fade', es: 'Rápida' },
  { value: 'persistent', en: 'Persistent', es: 'Persistente' },
  { value: 'off', en: 'Off', es: 'Apagada' },
];

const SPEED_OPTIONS: Array<{ value: PlaybackRateOption; label: string }> = [
  { value: 0.75, label: '0.75x' },
  { value: 1, label: '1x' },
  { value: 1.25, label: '1.25x' },
];

const SURVIVAL_OPTIONS: Array<{ value: SurvivalMode; en: string; es: string }> = [
  { value: 'off', en: 'No Limit', es: 'Sin límite' },
  { value: 'life', en: 'Life', es: 'Vida' },
  { value: 'sudden-death', en: 'Sudden Death', es: 'Muerte súbita' },
];

export function DeskMenuView({
  levels,
  isLoading,
  loadError,
  modifiers,
  onChangeModifiers,
  onSwitchToClassic,
  onCreateNew,
  onOpenGuide,
  onOpenPenStudio,
  onPlayLevel,
  onEditLevel,
  onDuplicateLevel,
  onExportLevel,
  onExportAllLevels,
  onImportFile,
  onDeleteLevel,
  onClearAllLevels,
}: DeskMenuViewProps) {
  const { lang, setLang, tr } = useLanguage();
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const brushPreviewRef = useRef<HTMLCanvasElement | null>(null);

  const [filterMode, setFilterMode] = useState<'all' | GameMode>('all');
  const [activeSheet, setActiveSheet] = useState<'desk' | 'settings' | 'changelog'>('desk');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [notice, setNotice] = useState<{ text: string; isError?: boolean } | null>(null);

  const rawPreset = PEN_PRESETS.find((p) => p.id === modifiers.penConfig.presetId);
  const activePresetName = rawPreset
    ? localizePresetName(rawPreset.id, rawPreset.name, lang)
    : tr('Custom', 'Personalizado');
  const activeHex = getPrimaryColorHex(modifiers.penConfig);

  const filteredLevels =
    filterMode === 'all' ? levels : levels.filter((lvl) => lvl.mode === filterMode);

  useEffect(() => {
    if (activeSheet !== 'desk') return;
    const canvas = brushPreviewRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const cssW = 320;
    const cssH = 72;
    canvas.width = Math.floor(cssW * dpr);
    canvas.height = Math.floor(cssH * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    renderBrushPreviewStrip(ctx, cssW, cssH, modifiers.penConfig, 0, '#FAF8F2', '#E7E2D6');
  }, [modifiers.penConfig, activeSheet]);

  const showNotice = (text: string, isError = false) => {
    setNotice({ text, isError });
    window.setTimeout(() => setNotice(null), 3200);
  };

  const handleImportChange = async (file: File | undefined) => {
    if (!file) return;
    try {
      const count = await onImportFile(file);
      showNotice(
        lang === 'es'
          ? count === 1
            ? 'Se importó 1 nivel a tu escritorio.'
            : `Se importaron ${count} niveles a tu escritorio.`
          : count === 1
            ? 'Imported 1 level onto your desk.'
            : `Imported ${count} levels onto your desk.`
      );
    } catch (err) {
      showNotice(
        err instanceof Error
          ? err.message
          : tr('Could not import the selected file.', 'No se pudo importar el archivo seleccionado.'),
        true
      );
    } finally {
      if (importInputRef.current) {
        importInputRef.current.value = '';
      }
    }
  };

  const handleExportAllClick = async () => {
    const count = await onExportAllLevels();
    if (count > 0) {
      showNotice(
        lang === 'es'
          ? `Se ${count === 1 ? 'exportó' : 'exportaron'} ${count} ${count === 1 ? 'nivel' : 'niveles'} a .sumibeat.json.`
          : `Exported ${count} ${count === 1 ? 'level' : 'levels'} to .sumibeat.json.`
      );
    }
  };

  return (
    <div className="desk-surface min-h-[100dvh] w-full overflow-x-clip px-4 py-5 pb-[calc(2.5rem+env(safe-area-inset-bottom))] pt-[calc(1.25rem+env(safe-area-inset-top))] sm:px-7 sm:py-7 lg:px-10 lg:py-8">
      <input
        ref={importInputRef}
        type="file"
        accept=".sumibeat.json,.json,application/json"
        className="hidden"
        onChange={(e) => void handleImportChange(e.target.files?.[0])}
      />

      <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
        <DeskHeader
          onBackToMenu={() => {
            setActiveSheet('desk');
          }}
          extraAction={
            activeSheet === 'desk' ? (
              <button
                type="button"
                onClick={() => importInputRef.current?.click()}
                className="inline-flex min-h-[38px] items-center gap-1.5 border border-[#171513]/20 bg-[#E6DFCE]/90 px-3 text-[14px] font-medium text-[#171513] whitespace-nowrap shrink-0 cursor-pointer shadow-sm transition-colors [border-radius:3px_5px_4px_3px] hover:bg-[#FAF8F2] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FAF8F2]"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>{tr('Import', 'Importar')}</span>
              </button>
            ) : undefined
          }
        />

        {(notice || loadError) && (
          <div
            role="status"
            className={`paper-sheet max-w-md px-4 py-2.5 text-[15px] font-medium text-[#171513] ${
              notice?.isError || loadError ? 'ink-sketch-box' : ''
            }`}
          >
            {notice?.text ?? loadError}
          </div>
        )}

        {/* Active On-Desk Sheet Views — laid flat on the table, never floating blurred modals */}
        {activeSheet === 'changelog' ? (
          <div className="py-2">
            <ChangelogModal
              theme="desk"
              variant="desk-sheet"
              onClose={() => setActiveSheet('desk')}
            />
          </div>
        ) : activeSheet === 'settings' ? (
          /* Settings Paper Sheet resting directly on the wooden desk */
          <section
            aria-label={tr('Settings sheet', 'Hoja de ajustes')}
            className="paper-sheet paper-stack paper-notebook relative mx-auto w-full max-w-2xl p-6 sm:p-9 lg:rotate-[0.45deg]"
          >
            <div
              aria-hidden="true"
              className="desk-tape pointer-events-none absolute -top-3 left-1/2 h-6 w-20 -translate-x-1/2 -rotate-[1.5deg]"
            />

            <div className="mb-3 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setActiveSheet('desk')}
                className="inline-flex items-center gap-1.5 text-[15px] font-semibold text-[#171513] underline decoration-[#171513]/40 underline-offset-4 cursor-pointer hover:decoration-[#171513]"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>{tr('Back to menu', 'Volver al menú')}</span>
              </button>
              <InkMetronomeDoodle className="h-11 w-11 opacity-75" />
            </div>

            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <h1 className="font-display text-3xl leading-none font-bold text-[#171513] sm:text-4xl">
                  {tr('Settings & Calibration', 'Ajustes y Calibración')}
                </h1>
                <p className="mt-1 text-[15px] text-[#57524C]">
                  {tr(
                    'Pen assists, rhythm timing, language, and studio notes',
                    'Asistencias de trazo, sincronización, idioma y notas del estudio'
                  )}
                </p>
              </div>
            </div>

            <InkStrokeRule className="mt-3 mb-5" />

            <div className="space-y-7">
              {/* Hand-drawn Ink Checklist */}
              <div>
                <h2 className="font-display text-2xl font-bold text-[#171513]">
                  {tr('Assists & Modes', 'Asistencias y Modos')}
                </h2>
                <div className="mt-2 divide-y divide-[#171513]/12 border-y border-[#171513]/18">
                  {[
                    {
                      label: tr('Visual assists', 'Asistencias visuales'),
                      hint: tr(
                        'Guide cues & compass highlights on the sheet',
                        'Guías visuales y resaltado del compás en la hoja'
                      ),
                      active: modifiers.assistsEnabled,
                      onToggle: () =>
                        onChangeModifiers({
                          ...modifiers,
                          assistsEnabled: !modifiers.assistsEnabled,
                        }),
                    },
                    {
                      label: tr('Auto mode', 'Modo automático'),
                      hint: tr(
                        'Watch the brush perform automatically',
                        'Observa el pincel trazar el nivel automáticamente'
                      ),
                      active: modifiers.autoPlay,
                      onToggle: () =>
                        onChangeModifiers({ ...modifiers, autoPlay: !modifiers.autoPlay }),
                    },
                    {
                      label: tr('Sound effects', 'Efectos de sonido'),
                      hint: tr(
                        'Ink hit accents and rhythm ticks',
                        'Acentos de tinta al acertar y pulsos de ritmo'
                      ),
                      active: modifiers.sfxEnabled,
                      onToggle: () =>
                        onChangeModifiers({ ...modifiers, sfxEnabled: !modifiers.sfxEnabled }),
                    },
                    {
                      label: tr('Touch haptics', 'Vibración táctil'),
                      hint: tr(
                        'Subtle vibration on supported devices',
                        'Vibración sutil en dispositivos compatibles'
                      ),
                      active: modifiers.hapticsEnabled,
                      onToggle: () =>
                        onChangeModifiers({
                          ...modifiers,
                          hapticsEnabled: !modifiers.hapticsEnabled,
                        }),
                    },
                    {
                      label: tr('Draw anywhere', 'Dibujar donde sea'),
                      hint: tr(
                        'Match the shape starting from any spot on the page',
                        'Empareja la forma empezando desde cualquier punto de la hoja'
                      ),
                      active: modifiers.drawFreePosition,
                      onToggle: () =>
                        onChangeModifiers({
                          ...modifiers,
                          drawFreePosition: !modifiers.drawFreePosition,
                        }),
                    },
                    {
                      label: tr('Preview next stroke', 'Ver siguiente trazo'),
                      hint: tr(
                        'Show a faint guide of the upcoming stroke in Draw mode (shortcut: N)',
                        'Muestra una guía suave del próximo trazo en modo Dibujo (atajo: N)'
                      ),
                      active: modifiers.previewNextStroke,
                      onToggle: () =>
                        onChangeModifiers({
                          ...modifiers,
                          previewNextStroke: !modifiers.previewNextStroke,
                        }),
                    },
                  ].map(({ label, hint, active, onToggle }) => (
                    <button
                      key={label}
                      type="button"
                      onClick={onToggle}
                      className="flex w-full items-center justify-between gap-4 py-2.5 text-left cursor-pointer transition-colors hover:bg-[#171513]/[0.03]"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <InkCheckbox checked={active} />
                        <div className="min-w-0">
                          <div className="text-[16px] leading-snug font-semibold text-[#171513]">
                            {label}
                          </div>
                          <div className="text-[13px] text-[#57524C]">{hint}</div>
                        </div>
                      </div>
                      <span
                        className={`shrink-0 text-[14px] ${
                          active ? 'font-bold text-[#171513]' : 'text-[#8C8479]'
                        }`}
                      >
                        {active ? tr('Yes', 'Sí') : 'No'}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Hand-circled Ink Specs */}
              <div>
                <h2 className="font-display text-2xl font-bold text-[#171513]">
                  {tr('Brush, Language & Timing Specs', 'Idioma, Pincel y Sincronización')}
                </h2>
                <div className="mt-2 divide-y divide-[#171513]/12 border-y border-[#171513]/18">
                  <div className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <span className="text-[16px] font-semibold text-[#171513]">
                      {tr('Language', 'Idioma')}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <InkChoiceButton
                        active={lang === 'en'}
                        onClick={() => setLang('en')}
                      >
                        English (Default)
                      </InkChoiceButton>
                      <InkChoiceButton
                        active={lang === 'es'}
                        onClick={() => setLang('es')}
                      >
                        Español
                      </InkChoiceButton>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <span className="text-[16px] font-semibold text-[#171513]">
                      {tr('Ink trail', 'Estela de tinta')}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {INK_OPTIONS.map((opt) => (
                        <InkChoiceButton
                          key={opt.value}
                          active={modifiers.inkTrailMode === opt.value}
                          onClick={() =>
                            onChangeModifiers({ ...modifiers, inkTrailMode: opt.value })
                          }
                        >
                          {lang === 'es' ? opt.es : opt.en}
                        </InkChoiceButton>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <span className="text-[16px] font-semibold text-[#171513]">
                      {tr('Game speed', 'Velocidad del juego')}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {SPEED_OPTIONS.map((opt) => (
                        <InkChoiceButton
                          key={opt.value}
                          active={modifiers.playbackRate === opt.value}
                          onClick={() =>
                            onChangeModifiers({ ...modifiers, playbackRate: opt.value })
                          }
                          className="font-mono text-xs"
                        >
                          {opt.label}
                        </InkChoiceButton>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <span className="text-[16px] font-semibold text-[#171513]">
                      {tr('Draw corridor', 'Ancho de carril')}
                    </span>
                    <div className="flex flex-wrap items-center gap-1">
                      {WIDTH_OPTIONS.map((opt) => (
                        <InkChoiceButton
                          key={opt.value}
                          active={modifiers.corridorWidthScale === opt.value}
                          onClick={() =>
                            onChangeModifiers({ ...modifiers, corridorWidthScale: opt.value })
                          }
                          className="font-mono text-xs"
                        >
                          {opt.label}
                        </InkChoiceButton>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <span className="text-[16px] font-semibold text-[#171513]">
                      {tr('Challenge', 'Desafío')}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {SURVIVAL_OPTIONS.map((opt) => (
                        <InkChoiceButton
                          key={opt.value}
                          active={modifiers.survivalMode === opt.value}
                          onClick={() =>
                            onChangeModifiers({ ...modifiers, survivalMode: opt.value })
                          }
                        >
                          {lang === 'es' ? opt.es : opt.en}
                        </InkChoiceButton>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <span className="text-[16px] font-semibold text-[#171513]">
                      {tr('Audio offset', 'Compensación audio')}
                    </span>
                    <div className="flex items-center gap-2 font-mono text-xs">
                      <button
                        type="button"
                        onClick={() =>
                          onChangeModifiers({
                            ...modifiers,
                            audioOffsetMs: Math.max(-200, modifiers.audioOffsetMs - 10),
                          })
                        }
                        className="ink-btn-outline px-2.5 py-1 text-xs font-medium cursor-pointer"
                      >
                        -10
                      </button>
                      <span className="min-w-[58px] text-center text-sm font-semibold tabular-nums text-[#171513]">
                        {modifiers.audioOffsetMs > 0
                          ? `+${modifiers.audioOffsetMs}ms`
                          : `${modifiers.audioOffsetMs}ms`}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onChangeModifiers({
                            ...modifiers,
                            audioOffsetMs: Math.min(200, modifiers.audioOffsetMs + 10),
                          })
                        }
                        className="ink-btn-outline px-2.5 py-1 text-xs font-medium cursor-pointer"
                      >
                        +10
                      </button>
                      {modifiers.audioOffsetMs !== 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            onChangeModifiers({ ...modifiers, audioOffsetMs: 0 })
                          }
                          className="ml-1 font-sans text-sm text-[#57524C] underline underline-offset-2 cursor-pointer hover:text-[#171513]"
                        >
                          {tr('Reset', 'Cero')}
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <div>
                      <span className="text-[15px] font-medium text-[#57524C]">
                        {tr('Classic menu layout', 'Menú clásico')}
                      </span>
                      <span className="block text-[12px] text-[#8C8479]">
                        {tr('Minimal monochrome list interface', 'Interfaz clásica en lista monocroma')}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={onSwitchToClassic}
                      className="text-[14px] font-medium text-[#57524C] underline decoration-[#171513]/25 underline-offset-4 cursor-pointer hover:text-[#171513]"
                    >
                      {tr('Switch to classic', 'Cambiar a clásico')}
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  onClick={onOpenPenStudio}
                  className="inline-flex flex-col items-start text-[16px] font-semibold text-[#171513] cursor-pointer hover:opacity-75"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <PenTool className="h-4 w-4" />
                    <span>{tr('Open Brush Studio', 'Abrir Estudio de Pinceles')}</span>
                  </span>
                  <InkBrushUnderline className="mt-0.5 h-2 w-full" />
                </button>
                <button
                  type="button"
                  onClick={() => setActiveSheet('desk')}
                  className="ink-btn-fill min-h-[42px] px-6 text-[16px] font-semibold cursor-pointer"
                >
                  {tr('Done', 'Listo')}
                </button>
              </div>
            </div>
          </section>
        ) : (
          /* Main Desk Spread: Jam Banner + Sheets on Left + Tool Slips on Right */
          <main className="space-y-6 lg:space-y-7">
            <section className="paper-sheet paper-stack relative overflow-hidden lg:rotate-[0.25deg]">
              <div
                aria-hidden="true"
                className="desk-tape pointer-events-none absolute -top-2.5 left-10 z-20 h-5 w-16 -rotate-[3deg]"
              />
              <div
                aria-hidden="true"
                className="desk-tape pointer-events-none absolute -top-2.5 right-12 z-20 h-5 w-16 rotate-[2.5deg]"
              />
              <div className="relative h-[136px] w-full sm:h-[168px]">
                <img
                  src={jamBannerImg}
                  alt={tr('InkBeat Game Jam Edition banner', 'Banner de InkBeat Edición Game Jam')}
                  className="h-full w-full object-cover object-center"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-r from-[#FAF8F2]/94 via-[#FAF8F2]/76 to-transparent"
                />
                <div className="absolute inset-0 flex items-center justify-between gap-4 px-5 sm:px-8">
                  <div className="max-w-lg">
                    <span className="inline-block border border-[#B91C1C]/45 bg-[#FAF8F2]/85 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#B91C1C]">
                      {tr('Game Jam Edition · v1.0', 'Edición Game Jam · v1.0')}
                    </span>
                    <h1 className="font-display mt-1.5 text-4xl leading-none font-bold tracking-tight text-[#171513] sm:text-5xl">
                      InkBeat
                    </h1>
                    <p className="mt-1 text-[14px] font-medium text-[#44403C] sm:text-[16px]">
                      {tr(
                        'Draw to the rhythm. Craft custom brushes & play your own music.',
                        'Dibuja al ritmo. Crea tus propios pinceles y juega con tu música.'
                      )}
                    </p>
                  </div>
                  <div className="hidden shrink-0 items-center sm:flex">
                    <InkSealStamp
                      text="JAM"
                      subtext={`v${CURRENT_VERSION}`}
                      className="h-14 w-14 -rotate-[7deg] bg-[#FAF8F2]/82 text-[#B91C1C]"
                    />
                  </div>
                </div>
              </div>
            </section>

            <div className="grid items-start gap-7 lg:grid-cols-12 lg:gap-8">
            {/* Primary Sheet: Song Sheets */}
            <section className="paper-sheet paper-stack paper-sheet-lift paper-ruled relative lg:col-span-7 lg:-rotate-[0.75deg] lg:hover:rotate-0 lg:focus-within:rotate-0">
              <div
                aria-hidden="true"
                className="desk-tape pointer-events-none absolute -top-3 left-1/2 h-6 w-20 -translate-x-1/2 -rotate-[2deg]"
              />

              <div className="p-5 sm:p-7">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h1 className="font-display text-4xl leading-none font-bold tracking-tight text-[#171513] sm:text-[42px]">
                      {tr('Levels', 'Niveles')}
                    </h1>
                    <p className="mt-1.5 text-[15px] text-[#57524C]">
                      {levels.length === 0
                        ? tr(
                            'Empty desk · Upload audio or import a saved chart',
                            'Escritorio vacío · Sube un audio o importa una partitura'
                          )
                        : lang === 'es'
                          ? `${filteredLevels.length} de ${levels.length} guardados aquí`
                          : `${filteredLevels.length} of ${levels.length} saved locally`}
                    </p>
                  </div>

                  {levels.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => void handleExportAllClick()}
                        className="ink-btn-outline inline-flex h-9 items-center gap-1.5 px-3 text-[14px] font-medium whitespace-nowrap cursor-pointer"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>{tr('Export all', 'Exportar todo')}</span>
                      </button>

                      {confirmClearAll ? (
                        <div className="ink-sketch-box inline-flex items-center gap-1.5 bg-[#FAF8F2] px-2.5 py-1">
                          <span className="text-[13px] font-semibold text-[#171513]">
                            {tr('Clear?', '¿Vaciar?')}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmClearAll(false);
                              onClearAllLevels?.();
                            }}
                            className="ink-btn-fill px-2 py-0.5 text-[12px] font-medium cursor-pointer"
                          >
                            {tr('Yes', 'Sí')}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmClearAll(false)}
                            className="px-1.5 py-0.5 text-[13px] font-medium text-[#57524C] cursor-pointer hover:text-[#171513]"
                          >
                            No
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmClearAll(true)}
                          className="inline-flex h-9 items-center gap-1 px-2 text-[14px] font-medium text-[#57524C] whitespace-nowrap cursor-pointer hover:text-[#171513]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>{tr('Clear', 'Vaciar')}</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <InkStrokeRule className="mt-3" />

                {isLoading ? (
                  <div className="py-12 text-center text-base text-[#57524C]">
                    {tr('Loading levels...', 'Cargando niveles...')}
                  </div>
                ) : levels.length === 0 ? (
                  <div className="mt-5 px-2 py-6 sm:px-4 sm:py-8">
                    <h2 className="font-display text-2xl font-bold text-[#171513] sm:text-3xl">
                      {tr('No levels yet', 'Aún no hay niveles')}
                    </h2>
                    <p className="mt-2 max-w-md text-[16px] leading-relaxed text-[#57524C]">
                      {tr(
                        'Upload an MP3, WAV, or OGG track to compose a new level, or drop in a saved .sumibeat.json file.',
                        'Sube un archivo MP3, WAV u OGG para componer un nuevo nivel, o importa un archivo .sumibeat.json guardado.'
                      )}
                    </p>
                    <div className="mt-6 flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={onCreateNew}
                        className="ink-btn-fill inline-flex min-h-[44px] items-center gap-2 px-5 py-2 text-[16px] font-semibold whitespace-nowrap cursor-pointer"
                      >
                        <Plus className="h-4 w-4" />
                        <span>{tr('New level', 'Nuevo nivel')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => importInputRef.current?.click()}
                        className="ink-btn-outline inline-flex min-h-[44px] items-center gap-2 px-4 py-2 text-[16px] font-medium whitespace-nowrap cursor-pointer"
                      >
                        <Upload className="h-4 w-4" />
                        <span>{tr('Import file', 'Importar archivo')}</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    {/* Hand-circled mode filter */}
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-1">
                        {(
                          [
                            { id: 'all', en: 'All', es: 'Todo' },
                            { id: 'directions', en: '8 Dir.', es: '8 Dir.' },
                            { id: 'draw', en: 'Draw', es: 'Dibujo' },
                          ] as const
                        ).map((tab) => (
                          <InkChoiceButton
                            key={tab.id}
                            active={filterMode === tab.id}
                            onClick={() => setFilterMode(tab.id)}
                            className="text-[15px]"
                          >
                            {lang === 'es' ? tab.es : tab.en}
                          </InkChoiceButton>
                        ))}
                      </div>

                      <button
                        type="button"
                        onClick={onCreateNew}
                        className="ink-btn-fill inline-flex min-h-[38px] items-center gap-1.5 px-3.5 text-[15px] font-semibold whitespace-nowrap cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>{tr('New level', 'Nuevo nivel')}</span>
                      </button>
                    </div>

                    {filteredLevels.length === 0 ? (
                      <div className="mt-6 border-t border-[#171513]/12 py-10 text-center text-base text-[#57524C]">
                        {tr('No levels in this mode yet.', 'Aún no hay niveles en este modo.')}
                      </div>
                    ) : (
                      <div className="mt-4 max-h-[58dvh] divide-y divide-[#171513]/12 overflow-y-auto pr-1">
                        {filteredLevels.map((level) => {
                          const itemCount =
                            level.mode === 'directions'
                              ? level.directionEvents.length
                              : level.drawStrokes.length;
                          const itemLabel =
                            level.mode === 'directions'
                              ? `${itemCount} ${
                                  itemCount === 1 ? tr('arrow', 'flecha') : tr('arrows', 'flechas')
                                }`
                              : `${itemCount} ${
                                  itemCount === 1 ? tr('stroke', 'trazo') : tr('strokes', 'trazos')
                                }`;
                          const modeLabel =
                            level.mode === 'directions'
                              ? tr('8 Directions', '8 Direcciones')
                              : tr('Draw', 'Dibujo');
                          const canPlay = itemCount > 0;

                          return (
                            <article key={level.id} className="py-4 first:pt-2 last:pb-1">
                              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                                <div className="flex min-w-0 items-center gap-3.5">
                                  <div className="ink-sketch-box-light flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden bg-[#FDFCF8]">
                                    {level.coverImage ? (
                                      <img
                                        src={level.coverImage}
                                        alt={level.title}
                                        referrerPolicy="no-referrer"
                                        className="h-full w-full object-cover"
                                      />
                                    ) : (
                                      <span className="font-display text-2xl font-bold text-[#78716C]">
                                        {level.title.trim().charAt(0).toUpperCase() || 'I'}
                                      </span>
                                    )}
                                  </div>

                                  <div className="min-w-0 flex-1">
                                    <h3 className="truncate font-display text-[23px] leading-tight font-bold text-[#171513]">
                                      {level.title}
                                    </h3>
                                    {(level.songArtist || level.author) && (
                                      <p className="truncate text-[13px] text-[#57524C]">
                                        {level.songArtist ? `♪ ${level.songArtist}` : ''}
                                        {level.songArtist && level.author ? ' · ' : ''}
                                        {level.author
                                          ? `${tr('Chart by', 'Nivel por')} ${level.author}`
                                          : ''}
                                      </p>
                                    )}
                                    <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[14px] text-[#57524C]">
                                      <span className="font-semibold text-[#171513]">{modeLabel}</span>
                                      <span aria-hidden="true">·</span>
                                      <span>{localizeDifficulty(level.difficulty, lang)}</span>
                                      <span aria-hidden="true">·</span>
                                      <span className="font-mono text-xs tabular-nums">
                                        {formatTime(level.duration, false)}
                                      </span>
                                      <span aria-hidden="true">·</span>
                                      <span className="font-mono text-xs tabular-nums">{itemLabel}</span>
                                      {level.playCount > 0 && (
                                        <>
                                          <span aria-hidden="true">·</span>
                                          <span className="font-mono text-xs font-semibold tabular-nums text-[#171513]">
                                            {level.bestAccuracy.toFixed(0)}%
                                          </span>
                                        </>
                                      )}
                                      {level.suggestedPen && (
                                        <>
                                          <span aria-hidden="true">·</span>
                                          <span className="inline-flex items-center gap-1 text-[12px] text-[#57524C]">
                                            <span
                                              aria-hidden="true"
                                              className="inline-block h-2 w-2 rounded-full border border-[#171513]/25"
                                              style={{
                                                backgroundColor: getPrimaryColorHex(
                                                  level.suggestedPen
                                                ),
                                              }}
                                            />
                                            <span className="truncate max-w-[110px]">
                                              {level.suggestedPenLabel ||
                                                tr('Brush', 'Pincel')}
                                            </span>
                                          </span>
                                        </>
                                      )}
                                      {level.ambientEffect &&
                                        level.ambientEffect !== 'none' && (
                                          <>
                                            <span aria-hidden="true">·</span>
                                            <span className="text-[12px] text-[#57524C]">
                                              {localizeAmbientEffect(
                                                level.ambientEffect,
                                                lang
                                              )}
                                            </span>
                                          </>
                                        )}
                                    </div>
                                  </div>
                                </div>

                                <button
                                  type="button"
                                  disabled={!canPlay}
                                  onClick={() => onPlayLevel(level)}
                                  className={`inline-flex min-h-[40px] shrink-0 items-center justify-center gap-2 px-4 text-[15px] font-semibold whitespace-nowrap ${
                                    canPlay
                                      ? 'ink-btn-fill cursor-pointer'
                                      : 'border border-[#171513]/15 bg-[#EFECE2] text-[#8C8479] cursor-not-allowed'
                                  }`}
                                >
                                  <Play className="h-3.5 w-3.5" />
                                  <span>
                                    {canPlay
                                      ? modifiers.autoPlay
                                        ? tr('Auto Play', 'Modo Auto')
                                        : tr('Play', 'Jugar')
                                      : tr('Empty', 'Vacío')}
                                  </span>
                                </button>
                              </div>

                              <div className="mt-2 flex flex-wrap items-center gap-x-3.5 gap-y-1 pl-0 sm:pl-[62px]">
                                <button
                                  type="button"
                                  onClick={() => onEditLevel(level)}
                                  className="inline-flex min-h-[30px] items-center gap-1 text-[14px] font-medium text-[#57524C] cursor-pointer hover:text-[#171513] hover:underline underline-offset-4"
                                >
                                  <Edit3 className="h-3 w-3" />
                                  <span>{tr('Edit', 'Editar')}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onExportLevel(level.id)}
                                  className="inline-flex min-h-[30px] items-center gap-1 text-[14px] font-medium text-[#57524C] cursor-pointer hover:text-[#171513] hover:underline underline-offset-4"
                                >
                                  <Download className="h-3 w-3" />
                                  <span>{tr('Export', 'Exportar')}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onDuplicateLevel(level.id)}
                                  className="inline-flex min-h-[30px] items-center gap-1 text-[14px] font-medium text-[#57524C] cursor-pointer hover:text-[#171513] hover:underline underline-offset-4"
                                >
                                  <Copy className="h-3 w-3" />
                                  <span>{tr('Copy', 'Duplicar')}</span>
                                </button>

                                {confirmDeleteId === level.id ? (
                                  <span className="inline-flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setConfirmDeleteId(null);
                                        onDeleteLevel(level.id);
                                      }}
                                      className="ink-btn-fill px-2.5 py-0.5 text-[13px] font-semibold cursor-pointer"
                                    >
                                      {tr('Confirm delete', 'Confirmar')}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteId(null)}
                                      className="text-[13px] font-medium text-[#57524C] cursor-pointer hover:text-[#171513]"
                                    >
                                      {tr('Cancel', 'Cancelar')}
                                    </button>
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(level.id)}
                                    className="inline-flex min-h-[30px] items-center gap-1 text-[14px] font-medium text-[#78716C] cursor-pointer hover:text-[#171513] hover:underline underline-offset-4"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                    <span>{tr('Delete', 'Eliminar')}</span>
                                  </button>
                                )}
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}
              </div>
            </section>

            {/* Right side: Scattered handwritten tool & guide slips */}
            <div className="flex flex-col gap-6 lg:col-span-5 lg:gap-7">
              {/* Sheet 2: Compose new track */}
              <button
                type="button"
                onClick={onCreateNew}
                className="paper-sheet paper-sheet-lift relative block w-full p-5 text-left cursor-pointer sm:p-6 lg:rotate-[1.35deg] lg:hover:rotate-0 lg:focus-visible:rotate-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#FAF8F2]"
              >
                <div
                  aria-hidden="true"
                  className="desk-tape pointer-events-none absolute -top-2.5 right-6 h-5 w-14 rotate-[4deg]"
                />
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <h2 className="font-display text-3xl leading-none font-bold text-[#171513]">
                      {tr('Compose', 'Componer')}
                    </h2>
                    <p className="mt-1.5 text-[15px] leading-snug text-[#57524C]">
                      {tr(
                        'Upload audio and chart 8-direction swipes or real-time ink strokes.',
                        'Sube un audio y mapea gestos en 8 direcciones o trazos de tinta en vivo.'
                      )}
                    </p>
                    <div className="mt-3.5 inline-flex flex-col items-start text-[15px] font-semibold text-[#171513]">
                      <span className="inline-flex items-center gap-1">
                        <Plus className="h-3.5 w-3.5" />
                        <span>{tr('New level', 'Nuevo nivel')}</span>
                      </span>
                      <InkBrushUnderline className="mt-0.5 h-1.5 w-full" />
                    </div>
                  </div>

                  <InkCompassDoodle className="h-16 w-16 shrink-0 opacity-85" />
                </div>
              </button>

              {/* Sheet 3: Brush Studio with live rendered ink stroke preview */}
              <button
                type="button"
                onClick={onOpenPenStudio}
                className="paper-sheet paper-sheet-lift relative block w-full p-5 text-left cursor-pointer sm:p-6 lg:-rotate-[1.15deg] lg:hover:rotate-0 lg:focus-visible:rotate-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#FAF8F2]"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <h2 className="font-display text-3xl leading-none font-bold text-[#171513]">
                      {tr('Brush Studio', 'Estudio de Pinceles')}
                    </h2>
                    <InkBrushNibDoodle className="h-7 w-8 opacity-75" />
                  </div>
                  <span
                    aria-hidden="true"
                    className="h-4 w-4 rounded-full border border-[#171513]/35"
                    style={{ backgroundColor: activeHex }}
                  />
                </div>
                <p className="mt-1 text-[14px] text-[#57524C]">
                  {activePresetName} · {modifiers.penConfig.thicknessPx}px ·{' '}
                  {tr('Stabilizer', 'Estabilizador')} {modifiers.penConfig.stabilizer}/5
                </p>

                <div className="ink-canvas-frame mt-2.5 overflow-hidden">
                  <canvas
                    ref={brushPreviewRef}
                    className="block h-[72px] w-full"
                    aria-hidden="true"
                  />
                </div>

                <div className="mt-3 inline-flex flex-col items-start text-[15px] font-semibold text-[#171513]">
                  <span className="inline-flex items-center gap-1.5">
                    <PenTool className="h-3.5 w-3.5" />
                    <span>{tr('Customize brush', 'Personalizar pincel')}</span>
                  </span>
                  <InkBrushUnderline className="mt-0.5 h-1.5 w-full" />
                </div>
              </button>

              {/* Two compact memo slips side by side */}
              <div className="grid grid-cols-2 gap-4 sm:gap-5">
                {/* Sheet 4: Settings Memo Slip */}
                <button
                  type="button"
                  onClick={() => setActiveSheet('settings')}
                  className="paper-sheet paper-sheet-lift relative flex min-h-[138px] flex-col justify-between p-4 text-left cursor-pointer sm:p-5 lg:rotate-[1.75deg] lg:hover:rotate-0 lg:focus-visible:rotate-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#FAF8F2]"
                >
                  <div
                    aria-hidden="true"
                    className="desk-tape pointer-events-none absolute -top-2 left-4 h-4 w-10 -rotate-[6deg]"
                  />
                  <div>
                    <div className="flex items-center justify-between gap-1">
                      <h2 className="font-display text-2xl leading-none font-bold text-[#171513]">
                        {tr('Settings', 'Ajustes')}
                      </h2>
                      <InkMetronomeDoodle className="h-6 w-6 opacity-70" />
                    </div>
                    <p className="mt-1.5 text-[14px] leading-snug text-[#57524C]">
                      {modifiers.playbackRate}x ·{' '}
                      {modifiers.assistsEnabled
                        ? tr('Assists on', 'Con guías')
                        : tr('No assists', 'Sin guías')}
                      {modifiers.drawFreePosition ? ` · ${tr('Draw anywhere', 'Trazar libre')}` : ''}
                      {modifiers.autoPlay ? ' · Auto' : ''}
                    </p>
                  </div>
                  <div className="mt-3 inline-flex items-center gap-1 text-[14px] font-semibold text-[#171513]">
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    <span>{tr('Open sheet', 'Abrir hoja')}</span>
                  </div>
                </button>

                {/* Sheet 5: Tutorial Card */}
                <button
                  type="button"
                  onClick={onOpenGuide}
                  className="paper-sheet paper-sheet-lift relative flex min-h-[138px] flex-col justify-between p-4 text-left cursor-pointer sm:p-5 lg:-rotate-[1.55deg] lg:hover:rotate-0 lg:focus-visible:rotate-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#FAF8F2]"
                >
                  <div>
                    <h2 className="font-display text-2xl leading-none font-bold text-[#171513]">
                      Tutorial
                    </h2>
                    <p className="mt-1.5 text-[14px] leading-snug text-[#57524C]">
                      {tr(
                        'Controls, timing, and stylus tips for both modes.',
                        'Controles, ritmo y consejos de lápiz para ambos modos.'
                      )}
                    </p>
                  </div>
                  <div className="mt-3 inline-flex items-center gap-1 text-[14px] font-semibold text-[#171513]">
                    <BookOpen className="h-3.5 w-3.5" />
                    <span>{tr('Open guide', 'Abrir guía')}</span>
                  </div>
                </button>
              </div>

              {/* Compact v1.0 Changelog slip */}
              <button
                type="button"
                onClick={() => setActiveSheet('changelog')}
                className="paper-sheet paper-sheet-lift relative flex w-full items-center justify-between gap-3 px-5 py-3 text-left cursor-pointer lg:rotate-[0.65deg] lg:hover:rotate-0 lg:focus-visible:rotate-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#FAF8F2]"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <InkSealStamp text="v1.0" className="h-10 w-10 shrink-0 -rotate-[4deg] text-[#B91C1C]" />
                  <div className="min-w-0">
                    <span className="font-display text-2xl leading-none font-bold text-[#171513]">
                      {tr('Changelog', 'Cambios')}
                    </span>
                    <span className="ml-2 text-[14px] text-[#57524C]">
                      {tr('Beta to Final notes', 'Notas de Beta a Final')}
                    </span>
                  </div>
                </div>
                <span className="shrink-0 text-[15px] font-semibold text-[#171513] underline decoration-[#171513]/35 underline-offset-4">
                  {tr('Read', 'Leer')} v{CURRENT_VERSION}
                </span>
              </button>
            </div>
            </div>
          </main>
        )}
      </div>
    </div>
  );
}
