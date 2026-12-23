import { useRef, useState } from 'react';
import {
  Bot,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileText,
  Move,
  PenTool,
  Play,
  Plus,
  Route,
  Smartphone,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import jamBannerImg from '../assets/images/jam_banner_inkbeat_1797952264661.jpg';
import { CURRENT_VERSION } from '../data/changelog';
import { ChangelogModal } from './ChangelogModal';
import { localizeAmbientEffect } from './LevelAmbientOverlay';
import { PWAInstallButton } from './PWAInstallButton';
import { formatTime } from '../lib/format';
import {
  localizeDifficulty,
  localizePresetName,
  useLanguage,
} from '../lib/i18n';
import { getPrimaryColorHex } from '../lib/inkTrail';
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

interface LibraryViewProps {
  levels: LevelRecord[];
  isLoading: boolean;
  modifiers: PlayModifiers;
  onChangeModifiers: (next: PlayModifiers) => void;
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
  onSwitchToDesk?: () => void;
}

const WIDTH_OPTIONS: Array<{ value: CorridorWidthScale; en: string; es: string }> = [
  { value: 0.55, en: 'Very Narrow', es: 'Muy estrecho' },
  { value: 0.75, en: 'Narrow', es: 'Estrecho' },
  { value: 1.0, en: 'Normal', es: 'Normal' },
  { value: 1.35, en: 'Wide', es: 'Ancho' },
  { value: 1.75, en: 'Very Wide', es: 'Muy ancho' },
];

const INK_OPTIONS: Array<{ value: InkTrailMode; en: string; es: string }> = [
  { value: 'fast-fade', en: 'Fast Fade', es: 'Desvanecer' },
  { value: 'persistent', en: 'Persistent Ink', es: 'Persistente' },
  { value: 'off', en: 'No Trail', es: 'Sin estela' },
];

const SPEED_OPTIONS: Array<{ value: PlaybackRateOption; en: string; es: string }> = [
  { value: 0.75, en: '0.75x Practice', es: '0.75x Práctica' },
  { value: 1, en: '1x Normal', es: '1x Normal' },
  { value: 1.25, en: '1.25x Fast', es: '1.25x Rápido' },
];

const SURVIVAL_OPTIONS: Array<{ value: SurvivalMode; en: string; es: string }> = [
  { value: 'off', en: 'No Limit', es: 'Sin límite' },
  { value: 'life', en: 'Life Gauge', es: 'Barra vida' },
  { value: 'sudden-death', en: 'Sudden Death', es: 'Muerte súbita' },
];

export function LibraryView({
  levels,
  isLoading,
  modifiers,
  onChangeModifiers,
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
  onSwitchToDesk,
}: LibraryViewProps) {
  const { lang, setLang, tr } = useLanguage();
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const [filterMode, setFilterMode] = useState<'all' | GameMode>('all');
  const [showModifiers, setShowModifiers] = useState(false);
  const [showChangelog, setShowChangelog] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmClearAllLevels, setConfirmClearAllLevels] = useState(false);
  const [notice, setNotice] = useState<{ text: string; isError?: boolean } | null>(null);

  const rawPreset = PEN_PRESETS.find((p) => p.id === modifiers.penConfig.presetId);
  const activePresetName = rawPreset
    ? localizePresetName(rawPreset.id, rawPreset.name, lang)
    : tr('Custom', 'Personalizado');

  const filteredLevels =
    filterMode === 'all' ? levels : levels.filter((lvl) => lvl.mode === filterMode);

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
            ? '1 nivel importado correctamente.'
            : `${count} niveles importados correctamente.`
          : count === 1
            ? 'Successfully imported 1 level.'
            : `Successfully imported ${count} levels.`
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

  if (isLoading) {
    return (
      <main className="w-full px-3.5 py-8 sm:px-5">
        <div className="sumi-sheet border border-[#E5E5E5] bg-[#FFFFFF] p-8 text-center">
          <p className="text-sm text-[#525252]">
            {tr('Loading local library...', 'Cargando biblioteca local...')}
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="w-full px-3.5 py-4 sm:px-5 sm:py-6">
      <input
        ref={importInputRef}
        type="file"
        accept=".sumibeat.json,.json,application/json"
        className="hidden"
        onChange={(e) => void handleImportChange(e.target.files?.[0])}
      />

      <section className="sumi-sheet relative mb-4 overflow-hidden border border-[#0A0A0A] bg-[#FAF8F2]">
        <div className="relative h-[112px] w-full sm:h-[132px]">
          <img
            src={jamBannerImg}
            alt={tr('InkBeat Game Jam Edition banner', 'Banner de InkBeat Edición Game Jam')}
            className="h-full w-full object-cover object-center"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-r from-[#FAF8F2]/94 via-[#FAF8F2]/75 to-transparent"
          />
          <div className="absolute inset-0 flex items-center justify-between gap-3 px-4 sm:px-6">
            <div>
              <span className="inline-block border border-[#B91C1C]/45 bg-[#FAF8F2]/90 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#B91C1C]">
                {tr('Game Jam Edition', 'Edición Game Jam')}
              </span>
              <h1 className="font-display mt-1 text-2xl font-bold tracking-tight text-[#171513] sm:text-3xl">
                InkBeat
              </h1>
              <p className="text-xs text-[#44403C]">
                {tr('Rhythm drawing · Custom brushes · Local charts', 'Dibujo rítmico · Pinceles · Niveles locales')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowChangelog(true)}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 border border-[#171513]/30 bg-[#FAF8F2]/92 px-3 text-xs font-medium text-[#171513] whitespace-nowrap cursor-pointer transition-colors hover:bg-[#FFFFFF]"
            >
              <FileText className="h-3.5 w-3.5" />
              <span>v{CURRENT_VERSION} {tr('Changelog', 'Cambios')}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Collapsible Touch Settings & Modifiers Accordion */}
      <section className="sumi-sheet mb-5 border border-[#E5E5E5] bg-[#FFFFFF]">
        <div className="flex items-center justify-between gap-2 p-3.5 sm:p-4">
          <button
            type="button"
            onClick={() => setShowModifiers((v) => !v)}
            className="flex min-w-0 flex-1 items-center justify-between gap-2 text-left cursor-pointer"
          >
            <div className="min-w-0">
              <h2 className="font-display text-sm font-semibold text-[#0A0A0A]">
                {tr('Ink & gameplay settings', 'Ajustes de tinta y juego')}
              </h2>
              <p className="mt-0.5 truncate text-[11px] text-[#525252]">
                {activePresetName} · {modifiers.playbackRate}x ·{' '}
                {modifiers.assistsEnabled
                  ? tr('Assists on', 'Con guías')
                  : tr('No assists', 'Sin guías')}
                {modifiers.autoPlay ? ` · ${tr('Auto Mode', 'Modo Auto')}` : ''}
              </p>
            </div>
            <span className="inline-flex h-9 shrink-0 items-center gap-1 rounded-md border border-[#D4D4D4] bg-[#FAFAFA] px-2.5 text-xs font-medium text-[#0A0A0A]">
              <span>{showModifiers ? tr('Hide', 'Ocultar') : tr('Adjust', 'Ajustar')}</span>
              {showModifiers ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </span>
          </button>
        </div>

        {showModifiers && (
          <div className="space-y-4 border-t border-[#F0F0F0] p-3.5 sm:p-4">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() =>
                  onChangeModifiers({ ...modifiers, assistsEnabled: !modifiers.assistsEnabled })
                }
                className={`inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-md border px-2.5 py-2 text-xs font-medium cursor-pointer transition-colors ${
                  modifiers.assistsEnabled
                    ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                    : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#525252]'
                }`}
              >
                {modifiers.assistsEnabled ? (
                  <Eye className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <EyeOff className="h-3.5 w-3.5 shrink-0" />
                )}
                <span>
                  {modifiers.assistsEnabled
                    ? tr('Assists: On', 'Guías: Sí')
                    : tr('Assists: Off', 'Guías: No')}
                </span>
              </button>

              <button
                type="button"
                onClick={() =>
                  onChangeModifiers({ ...modifiers, autoPlay: !modifiers.autoPlay })
                }
                className={`inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-md border px-2.5 py-2 text-xs font-medium cursor-pointer transition-colors ${
                  modifiers.autoPlay
                    ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                    : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#525252]'
                }`}
              >
                <Bot className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {modifiers.autoPlay
                    ? tr('Auto: Active', 'Auto: Activo')
                    : tr('Auto Mode: Off', 'Modo Auto: No')}
                </span>
              </button>

              <button
                type="button"
                onClick={() =>
                  onChangeModifiers({ ...modifiers, sfxEnabled: !modifiers.sfxEnabled })
                }
                className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-md border border-[#D4D4D4] bg-[#FFFFFF] px-2.5 py-2 text-xs font-medium text-[#0A0A0A] cursor-pointer hover:bg-[#F5F5F5]"
              >
                {modifiers.sfxEnabled ? (
                  <>
                    <Volume2 className="h-3.5 w-3.5 shrink-0" />
                    <span>{tr('Sound: On', 'Sonido: Sí')}</span>
                  </>
                ) : (
                  <>
                    <VolumeX className="h-3.5 w-3.5 shrink-0 text-[#525252]" />
                    <span className="text-[#525252]">{tr('Sound: Off', 'Sonido: No')}</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() =>
                  onChangeModifiers({ ...modifiers, hapticsEnabled: !modifiers.hapticsEnabled })
                }
                className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-md border border-[#D4D4D4] bg-[#FFFFFF] px-2.5 py-2 text-xs font-medium text-[#0A0A0A] cursor-pointer hover:bg-[#F5F5F5]"
              >
                <Smartphone
                  className={`h-3.5 w-3.5 shrink-0 ${
                    modifiers.hapticsEnabled ? 'text-[#0A0A0A]' : 'text-[#737373]'
                  }`}
                />
                <span className={modifiers.hapticsEnabled ? 'text-[#0A0A0A]' : 'text-[#525252]'}>
                  {modifiers.hapticsEnabled
                    ? tr('Haptics: On', 'Háptica: Sí')
                    : tr('Haptics: Off', 'Háptica: No')}
                </span>
              </button>

              <button
                type="button"
                onClick={() =>
                  onChangeModifiers({
                    ...modifiers,
                    drawFreePosition: !modifiers.drawFreePosition,
                  })
                }
                title={tr(
                  'Easier Draw Mode: start drawing anywhere while matching the visible shape',
                  'Modo Dibujo más accesible: dibuja desde cualquier punto respetando la forma'
                )}
                className={`col-span-2 inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-md border px-3 py-2 text-xs font-medium cursor-pointer transition-colors ${
                  modifiers.drawFreePosition
                    ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                    : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#525252]'
                }`}
              >
                <Move className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {modifiers.drawFreePosition
                    ? tr('Draw anywhere (Match shape): On', 'Dibujar donde sea (Emparejar forma): Sí')
                    : tr('Draw anywhere (Match shape): Off', 'Dibujar donde sea (Emparejar forma): No')}
                </span>
              </button>

              <button
                type="button"
                onClick={() =>
                  onChangeModifiers({
                    ...modifiers,
                    previewNextStroke: !modifiers.previewNextStroke,
                  })
                }
                title={tr(
                  'Always show a subtle guide of the next stroke in Draw mode (shortcut: N)',
                  'Muestra siempre una guía suave del siguiente trazo en modo Dibujo (atajo: N)'
                )}
                className={`col-span-2 inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-md border px-3 py-2 text-xs font-medium cursor-pointer transition-colors ${
                  modifiers.previewNextStroke
                    ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                    : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#525252]'
                }`}
              >
                <Route className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {modifiers.previewNextStroke
                    ? tr('Preview next stroke: On', 'Ver siguiente trazo: Sí')
                    : tr('Preview next stroke: Off', 'Ver siguiente trazo: No')}
                </span>
              </button>

              <button
                type="button"
                onClick={onOpenPenStudio}
                className="col-span-2 inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-md border border-[#0A0A0A] bg-[#FFFFFF] px-3 py-2 text-xs font-medium text-[#0A0A0A] cursor-pointer transition-colors hover:bg-[#0A0A0A] hover:text-[#FFFFFF]"
              >
                <PenTool className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {tr('Pen studio', 'Estudio de pinceles')} ({activePresetName})
                </span>
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1 sm:col-span-2">
                <span className="text-xs font-medium text-[#525252]">
                  {tr('Language', 'Idioma')}
                </span>
                <div className="grid grid-cols-2 border border-[#D4D4D4] bg-[#FAFAFA] p-0.5">
                  <button
                    type="button"
                    onClick={() => setLang('en')}
                    className={`min-h-[38px] px-1.5 py-1.5 text-[11px] font-medium cursor-pointer transition-colors ${
                      lang === 'en'
                        ? 'bg-[#0A0A0A] text-[#FFFFFF]'
                        : 'text-[#525252] hover:text-[#0A0A0A]'
                    }`}
                  >
                    English (Default)
                  </button>
                  <button
                    type="button"
                    onClick={() => setLang('es')}
                    className={`min-h-[38px] px-1.5 py-1.5 text-[11px] font-medium cursor-pointer transition-colors ${
                      lang === 'es'
                        ? 'bg-[#0A0A0A] text-[#FFFFFF]'
                        : 'text-[#525252] hover:text-[#0A0A0A]'
                    }`}
                  >
                    Español
                  </button>
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <span className="text-xs font-medium text-[#525252]">
                  {tr('Ink trail', 'Estela de tinta')}
                </span>
                <div className="grid grid-cols-3 border border-[#D4D4D4] bg-[#FAFAFA] p-0.5">
                  {INK_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() =>
                        onChangeModifiers({ ...modifiers, inkTrailMode: opt.value })
                      }
                      className={`min-h-[38px] px-1.5 py-1.5 text-[11px] font-medium cursor-pointer transition-colors ${
                        modifiers.inkTrailMode === opt.value
                          ? 'bg-[#0A0A0A] text-[#FFFFFF]'
                          : 'text-[#525252] hover:text-[#0A0A0A]'
                      }`}
                    >
                      {lang === 'es' ? opt.es : opt.en}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <span className="text-xs font-medium text-[#525252]">
                  {tr('Game speed', 'Velocidad')}
                </span>
                <div className="grid grid-cols-3 border border-[#D4D4D4] bg-[#FAFAFA] p-0.5">
                  {SPEED_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() =>
                        onChangeModifiers({ ...modifiers, playbackRate: opt.value })
                      }
                      className={`min-h-[38px] px-1.5 py-1.5 text-[11px] font-medium cursor-pointer transition-colors ${
                        modifiers.playbackRate === opt.value
                          ? 'bg-[#0A0A0A] text-[#FFFFFF]'
                          : 'text-[#525252] hover:text-[#0A0A0A]'
                      }`}
                    >
                      {lang === 'es' ? opt.es : opt.en}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-1 sm:col-span-2">
                <span className="text-xs font-medium text-[#525252]">
                  {tr('Corridor width (Draw)', 'Ancho de carril (Dibujo)')}
                </span>
                <div className="grid grid-cols-5 border border-[#D4D4D4] bg-[#FAFAFA] p-0.5">
                  {WIDTH_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() =>
                        onChangeModifiers({ ...modifiers, corridorWidthScale: opt.value })
                      }
                      className={`min-h-[38px] px-1 py-1.5 text-[11px] font-medium cursor-pointer transition-colors ${
                        modifiers.corridorWidthScale === opt.value
                          ? 'bg-[#0A0A0A] text-[#FFFFFF]'
                          : 'text-[#525252] hover:text-[#0A0A0A]'
                      }`}
                    >
                      {lang === 'es' ? opt.es : opt.en}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <span className="text-xs font-medium text-[#525252]">
                  {tr('Challenge (optional)', 'Desafío (opcional)')}
                </span>
                <div className="grid grid-cols-3 border border-[#D4D4D4] bg-[#FAFAFA] p-0.5">
                  {SURVIVAL_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() =>
                        onChangeModifiers({ ...modifiers, survivalMode: opt.value })
                      }
                      className={`min-h-[38px] px-1.5 py-1.5 text-[11px] font-medium cursor-pointer transition-colors ${
                        modifiers.survivalMode === opt.value
                          ? 'bg-[#0A0A0A] text-[#FFFFFF]'
                          : 'text-[#525252] hover:text-[#0A0A0A]'
                      }`}
                    >
                      {lang === 'es' ? opt.es : opt.en}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <span className="text-xs font-medium text-[#525252]">
                  {tr('Audio offset (Bluetooth / Touch)', 'Compensación de audio (Bluetooth / Táctil)')}
                </span>
                <div className="flex min-h-[40px] items-center justify-between border border-[#D4D4D4] bg-[#FAFAFA] p-0.5">
                  <button
                    type="button"
                    onClick={() =>
                      onChangeModifiers({
                        ...modifiers,
                        audioOffsetMs: Math.max(-200, modifiers.audioOffsetMs - 10),
                      })
                    }
                    className="min-h-[36px] flex-1 font-mono text-xs font-medium text-[#0A0A0A] cursor-pointer hover:bg-[#FFFFFF]"
                  >
                    -10 ms
                  </button>
                  <span className="min-w-[72px] px-2 text-center font-mono text-xs font-semibold tabular-nums text-[#0A0A0A]">
                    {modifiers.audioOffsetMs > 0
                      ? `+${modifiers.audioOffsetMs} ms`
                      : `${modifiers.audioOffsetMs} ms`}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onChangeModifiers({
                        ...modifiers,
                        audioOffsetMs: Math.min(200, modifiers.audioOffsetMs + 10),
                      })
                    }
                    className="min-h-[36px] flex-1 font-mono text-xs font-medium text-[#0A0A0A] cursor-pointer hover:bg-[#FFFFFF]"
                  >
                    +10 ms
                  </button>
                  {modifiers.audioOffsetMs !== 0 && (
                    <button
                      type="button"
                      onClick={() => onChangeModifiers({ ...modifiers, audioOffsetMs: 0 })}
                      className="min-h-[36px] border-l border-[#D4D4D4] px-3 text-xs font-medium text-[#525252] cursor-pointer hover:text-[#0A0A0A]"
                    >
                      0
                    </button>
                  )}
                </div>
              </div>
            </div>

            {onSwitchToDesk && (
              <div className="flex items-center justify-between border-t border-[#F0F0F0] pt-3">
                <span className="text-[11px] text-[#737373]">
                  {tr('Menu layout', 'Diseño del menú')}
                </span>
                <button
                  type="button"
                  onClick={onSwitchToDesk}
                  className="text-xs font-medium text-[#525252] underline decoration-[#D4D4D4] underline-offset-4 cursor-pointer hover:text-[#0A0A0A]"
                >
                  {tr('Switch to desk menu', 'Cambiar a menú escritorio')}
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      {notice && (
        <div
          className={`mb-5 border px-4 py-3 text-xs sm:text-sm font-medium ${
            notice.isError
              ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
              : 'border-[#0A0A0A] bg-[#FFFFFF] text-[#0A0A0A]'
          }`}
        >
          {notice.text}
        </div>
      )}

      {levels.length === 0 ? (
        <section className="sumi-sheet border border-[#E5E5E5] bg-[#FFFFFF] px-4 py-8 sm:px-8 sm:py-10">
          <div className="text-center">
            <h1 className="font-display text-2xl font-bold tracking-tight text-[#0A0A0A] [text-wrap:balance]">
              {tr('Compose your first level from scratch', 'Compón tu primer nivel desde cero')}
            </h1>
            <p className="mt-2.5 text-sm leading-relaxed text-[#525252]">
              {tr(
                'No pre-made tracks. Upload your own MP3, WAV, or OGG file from your phone or tablet, pick a mode, and design your level by touch or stylus.',
                'Sin pistas prefabricadas. Sube tu propio MP3, WAV u OGG desde tu teléfono o tableta, elige un modo y diseña tu nivel con el dedo o lápiz.'
              )}
            </p>

            <div className="mt-6 grid gap-3 text-left sm:grid-cols-2">
              <div className="border border-[#E5E5E5] bg-[#FAFAFA] p-4">
                <div className="font-display text-sm font-semibold text-[#0A0A0A]">
                  {tr('8 Directions', '8 Direcciones')}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-[#525252]">
                  {tr(
                    'Swipe your finger in any of the 8 directions in rhythm over the central compass.',
                    'Desliza el dedo en cualquiera de las 8 direcciones al ritmo sobre el compás central.'
                  )}
                </p>
              </div>

              <div className="border border-[#E5E5E5] bg-[#FAFAFA] p-4">
                <div className="font-display text-sm font-semibold text-[#0A0A0A]">
                  {tr('Real-Time Drawing', 'Dibujo en Tiempo Real')}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-[#525252]">
                  {tr(
                    'Continuous strokes with an adaptive corridor, pauses, and live tempo recording.',
                    'Trazos continuos con carril adaptable, pausas y grabación al ritmo en directo.'
                  )}
                </p>
              </div>
            </div>

            <div className="mt-6 flex flex-col gap-2.5 sm:grid sm:grid-cols-2">
              <button
                type="button"
                onClick={onCreateNew}
                className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-md bg-[#0A0A0A] px-4 py-2.5 text-sm font-medium text-[#FFFFFF] cursor-pointer transition-colors hover:bg-[#262626] sm:col-span-2"
              >
                <Plus className="h-4 w-4" />
                <span>{tr('Upload audio and create level', 'Subir audio y crear nivel')}</span>
              </button>
              <button
                type="button"
                onClick={() => importInputRef.current?.click()}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md border border-[#D4D4D4] bg-[#FFFFFF] px-4 py-2.5 text-xs font-medium text-[#0A0A0A] cursor-pointer transition-colors hover:bg-[#F5F5F5]"
              >
                <Upload className="h-4 w-4" />
                <span>{tr('Import .sumibeat.json', 'Importar .sumibeat.json')}</span>
              </button>
              <button
                type="button"
                onClick={onOpenGuide}
                className="inline-flex min-h-[44px] w-full items-center justify-center rounded-md border border-[#D4D4D4] bg-[#FFFFFF] px-4 py-2.5 text-xs font-medium text-[#0A0A0A] cursor-pointer transition-colors hover:bg-[#F5F5F5]"
              >
                {tr('View touch tutorial', 'Ver tutorial táctil')}
              </button>
              <div className="sm:col-span-2">
                <PWAInstallButton fullWidth />
              </div>
            </div>
          </div>
        </section>
      ) : (
        <section>
          <div className="mb-4 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-baseline gap-2.5">
                <h1 className="font-display text-xl font-bold tracking-tight text-[#0A0A0A]">
                  {tr('Local levels', 'Niveles locales')}
                </h1>
                <span className="font-mono text-xs tabular-nums text-[#525252]">
                  {filteredLevels.length} {tr('of', 'de')} {levels.length}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => importInputRef.current?.click()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[#D4D4D4] bg-[#FFFFFF] px-2.5 text-xs font-medium text-[#0A0A0A] whitespace-nowrap cursor-pointer hover:bg-[#F5F5F5]"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>{tr('Import', 'Importar')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleExportAllClick()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[#D4D4D4] bg-[#FFFFFF] px-2.5 text-xs font-medium text-[#0A0A0A] whitespace-nowrap cursor-pointer hover:bg-[#F5F5F5]"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>{tr('Export All', 'Exportar todo')}</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="grid flex-1 grid-cols-3 border border-[#D4D4D4] bg-[#FFFFFF] p-0.5">
                {(
                  [
                    { id: 'all', en: 'All', es: 'Todo' },
                    { id: 'directions', en: '8 Dir.', es: '8 Dir.' },
                    { id: 'draw', en: 'Draw', es: 'Dibujo' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilterMode(tab.id)}
                    className={`min-h-[38px] px-2 py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                      filterMode === tab.id
                        ? 'bg-[#0A0A0A] text-[#FFFFFF]'
                        : 'text-[#525252] hover:text-[#0A0A0A]'
                    }`}
                  >
                    {lang === 'es' ? tab.es : tab.en}
                  </button>
                ))}
              </div>

              {confirmClearAllLevels ? (
                <div className="inline-flex items-center gap-1.5 border border-[#0A0A0A] bg-[#FFFFFF] px-2.5 py-1">
                  <span className="text-xs font-semibold text-[#0A0A0A]">
                    {tr('Delete all?', '¿Borrar todo?')}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmClearAllLevels(false);
                      onClearAllLevels?.();
                    }}
                    className="rounded bg-[#0A0A0A] px-2.5 py-1.5 text-xs font-medium text-[#FFFFFF] cursor-pointer"
                  >
                    {tr('Yes', 'Sí')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearAllLevels(false)}
                    className="rounded border border-[#D4D4D4] bg-[#FFFFFF] px-2 py-1.5 text-xs font-medium text-[#525252] cursor-pointer"
                  >
                    No
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClearAllLevels(true)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-[#E5E5E5] bg-[#FFFFFF] px-3 text-xs font-medium text-[#525252] whitespace-nowrap cursor-pointer hover:border-[#0A0A0A] hover:text-[#0A0A0A]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{tr('Clear', 'Vaciar')}</span>
                </button>
              )}
            </div>
          </div>

          {filteredLevels.length === 0 ? (
            <div className="sumi-sheet border border-[#E5E5E5] bg-[#FFFFFF] px-5 py-10 text-center">
              <p className="text-sm text-[#525252]">
                {tr('No levels saved in this category yet.', 'No hay niveles guardados en esta categoría todavía.')}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredLevels.map((level) => {
                const itemCount =
                  level.mode === 'directions'
                    ? level.directionEvents.length
                    : level.drawStrokes.length;
                const itemLabel =
                  level.mode === 'directions'
                    ? `${itemCount} ${
                        itemCount === 1 ? tr('gesture', 'gesto') : tr('gestures', 'gestos')
                      }`
                    : `${itemCount} ${
                        itemCount === 1 ? tr('stroke', 'trazo') : tr('strokes', 'trazos')
                      }`;
                const modeLabel =
                  level.mode === 'directions'
                    ? tr('8 Directions', '8 Direcciones')
                    : tr('Real-time drawing', 'Dibujo en tiempo real');
                const canPlay = itemCount > 0;

                return (
                  <article
                    key={level.id}
                    className="sumi-sheet border border-[#E5E5E5] bg-[#FFFFFF] p-4"
                  >
                    <div className="flex min-w-0 items-center gap-3.5">
                      <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden border border-[#E5E5E5] bg-[#FAFAFA] sm:h-16 sm:w-16">
                        {level.coverImage ? (
                          <img
                            src={level.coverImage}
                            alt=""
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <span className="font-display text-lg font-bold text-[#737373]">
                            {level.title.trim().charAt(0).toUpperCase() || 'I'}
                          </span>
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <h3 className="truncate font-display text-base font-semibold text-[#0A0A0A]">
                          {level.title}
                        </h3>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#525252]">
                          <span className="font-medium text-[#0A0A0A]">{modeLabel}</span>
                          <span aria-hidden="true">·</span>
                          <span>{localizeDifficulty(level.difficulty, lang)}</span>
                          {level.songArtist && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="truncate max-w-[140px]">
                                ♪ {level.songArtist}
                              </span>
                            </>
                          )}
                          {level.author && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="truncate max-w-[140px]">
                                {tr('chart by', 'nivel por')} {level.author}
                              </span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {formatTime(level.duration, false)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">{itemLabel}</span>
                          {level.hasBackgroundVideo && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{tr('Video', 'Vídeo')}</span>
                            </>
                          )}
                          {level.playCount > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums text-[#0A0A0A]">
                                {level.bestAccuracy.toFixed(0)}% ({level.bestScore} pts)
                              </span>
                            </>
                          )}
                          {level.suggestedPen && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1">
                                <span
                                  aria-hidden="true"
                                  className="inline-block h-2 w-2 rounded-full border border-[#0A0A0A]/25"
                                  style={{
                                    backgroundColor: getPrimaryColorHex(level.suggestedPen),
                                  }}
                                />
                                <span className="truncate max-w-[110px]">
                                  {level.suggestedPenLabel || tr('Brush', 'Pincel')}
                                </span>
                              </span>
                            </>
                          )}
                          {level.ambientEffect && level.ambientEffect !== 'none' && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{localizeAmbientEffect(level.ambientEffect, lang)}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="mt-3.5 flex flex-col gap-2">
                      <button
                        type="button"
                        disabled={!canPlay}
                        onClick={() => onPlayLevel(level)}
                        className={`inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md px-4 text-sm font-medium transition-colors ${
                          canPlay
                            ? 'bg-[#0A0A0A] text-[#FFFFFF] cursor-pointer hover:bg-[#262626]'
                            : 'bg-[#E5E5E5] text-[#737373] cursor-not-allowed'
                        }`}
                      >
                        <Play className="h-4 w-4" />
                        <span>
                          {canPlay
                            ? modifiers.autoPlay
                              ? tr('Watch in Auto Mode', 'Ver en Modo Auto')
                              : tr('Play level', 'Jugar nivel')
                            : tr(
                                'Add gestures or strokes in Edit to play',
                                'Añade gestos o trazos en Editar para jugar'
                              )}
                        </span>
                      </button>

                      <div className="grid grid-cols-4 gap-1.5">
                        <button
                          type="button"
                          onClick={() => onEditLevel(level)}
                          className="inline-flex min-h-[42px] flex-col items-center justify-center gap-0.5 rounded-md border border-[#D4D4D4] bg-[#FFFFFF] px-1 py-1 text-[10px] font-medium text-[#0A0A0A] cursor-pointer hover:bg-[#F5F5F5]"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          <span>{tr('Edit', 'Editar')}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onExportLevel(level.id)}
                          className="inline-flex min-h-[42px] flex-col items-center justify-center gap-0.5 rounded-md border border-[#D4D4D4] bg-[#FFFFFF] px-1 py-1 text-[10px] font-medium text-[#0A0A0A] cursor-pointer hover:bg-[#F5F5F5]"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>{tr('Export', 'Exportar')}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onDuplicateLevel(level.id)}
                          className="inline-flex min-h-[42px] flex-col items-center justify-center gap-0.5 rounded-md border border-[#D4D4D4] bg-[#FFFFFF] px-1 py-1 text-[10px] font-medium text-[#525252] cursor-pointer hover:bg-[#F5F5F5] hover:text-[#0A0A0A]"
                        >
                          <Copy className="h-3.5 w-3.5" />
                          <span>{tr('Copy', 'Duplicar')}</span>
                        </button>

                        {confirmDeleteId === level.id ? (
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteId(null);
                              onDeleteLevel(level.id);
                            }}
                            className="inline-flex min-h-[42px] flex-col items-center justify-center gap-0.5 rounded-md bg-[#0A0A0A] px-1 py-1 text-[10px] font-semibold text-[#FFFFFF] cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>{tr('Confirm', 'Confirmar')}</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(level.id)}
                            className="inline-flex min-h-[42px] flex-col items-center justify-center gap-0.5 rounded-md border border-[#E5E5E5] bg-[#FFFFFF] px-1 py-1 text-[10px] font-medium text-[#525252] cursor-pointer hover:border-[#0A0A0A] hover:text-[#0A0A0A]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>{tr('Delete', 'Eliminar')}</span>
                          </button>
                        )}
                      </div>

                      {confirmDeleteId === level.id && (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-[36px] w-full rounded border border-[#D4D4D4] bg-[#FAFAFA] text-xs font-medium text-[#525252] cursor-pointer"
                        >
                          {tr('Cancel delete', 'Cancelar eliminación')}
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {showChangelog && (
        <ChangelogModal theme="classic" onClose={() => setShowChangelog(false)} />
      )}
    </main>
  );
}
