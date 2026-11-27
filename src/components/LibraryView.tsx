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
  PenTool,
  Play,
  Plus,
  SlidersHorizontal,
  Smartphone,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { LevelCustomizationModal } from './LevelCustomizationModal';
import { PWAInstallButton } from './PWAInstallButton';
import { formatTime } from '../lib/format';
import {
  getDifficultyLabel,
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
}

const WIDTH_OPTIONS: Array<{ value: CorridorWidthScale; label: string }> = [
  { value: 0.55, label: 'Muy estrecho' },
  { value: 0.75, label: 'Estrecho' },
  { value: 1.0, label: 'Normal' },
  { value: 1.35, label: 'Amplio' },
  { value: 1.75, label: 'Muy amplio' },
];

const INK_OPTIONS: Array<{ value: InkTrailMode; label: string }> = [
  { value: 'fast-fade', label: 'Desvanece rápido' },
  { value: 'persistent', label: 'Tinta fija' },
  { value: 'off', label: 'Sin rastro' },
];

const SPEED_OPTIONS: Array<{ value: PlaybackRateOption; label: string }> = [
  { value: 0.75, label: '0.75x Práctica' },
  { value: 1, label: '1x Normal' },
  { value: 1.25, label: '1.25x Rápido' },
];

const SURVIVAL_OPTIONS: Array<{ value: SurvivalMode; label: string }> = [
  { value: 'off', label: 'Sin límite' },
  { value: 'life', label: 'Barra de vida' },
  { value: 'sudden-death', label: 'Muerte súbita' },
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
  onUpdateLevel,
  onDuplicateLevel,
  onExportLevel,
  onExportAllLevels,
  onImportFile,
  onDeleteLevel,
  onClearAllLevels,
}: LibraryViewProps) {
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const [filterMode, setFilterMode] = useState<'all' | GameMode>('all');
  const [showModifiers, setShowModifiers] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmClearAllLevels, setConfirmClearAllLevels] = useState(false);
  const [customizingLevel, setCustomizingLevel] = useState<LevelRecord | null>(null);
  const [notice, setNotice] = useState<{ text: string; isError?: boolean } | null>(null);

  const activePresetName =
    PEN_PRESETS.find((p) => p.id === modifiers.penConfig.presetId)?.name ?? 'Personalizado';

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
        count === 1
          ? 'Se importó 1 nivel correctamente.'
          : `Se importaron ${count} niveles correctamente.`
      );
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'No se pudo importar el archivo seleccionado.',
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
      showNotice(`Exportados ${count} ${count === 1 ? 'nivel' : 'niveles'} en .sumibeat.json.`);
    }
  };

  if (isLoading) {
    return (
      <main className="w-full px-3.5 py-8 sm:px-5">
        <div className="sumi-sheet border border-[#E5E5E5] bg-[#FFFFFF] p-8 text-center">
          <p className="text-sm text-[#525252]">Cargando biblioteca local...</p>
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
                Ajustes de tinta y partida
              </h2>
              <p className="mt-0.5 truncate text-[11px] text-[#525252]">
                {activePresetName} · {modifiers.playbackRate}x ·{' '}
                {modifiers.assistsEnabled ? 'Ayudas sí' : 'Sin ayudas'}
                {modifiers.autoPlay ? ' · Modo Auto' : ''}
              </p>
            </div>
            <span className="inline-flex h-9 shrink-0 items-center gap-1 rounded-md border border-[#D4D4D4] bg-[#FAFAFA] px-2.5 text-xs font-medium text-[#0A0A0A]">
              <span>{showModifiers ? 'Ocultar' : 'Ajustar'}</span>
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
                <span>{modifiers.assistsEnabled ? 'Ayudas: Sí' : 'Ayudas: No'}</span>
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
                <span>{modifiers.autoPlay ? 'Auto: Activo' : 'Modo Auto: No'}</span>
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
                    <span>Sonido: Sí</span>
                  </>
                ) : (
                  <>
                    <VolumeX className="h-3.5 w-3.5 shrink-0 text-[#525252]" />
                    <span className="text-[#525252]">Sonido: No</span>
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
                  {modifiers.hapticsEnabled ? 'Vibración: Sí' : 'Vibración: No'}
                </span>
              </button>

              <button
                type="button"
                onClick={onOpenPenStudio}
                className="col-span-2 inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-md border border-[#0A0A0A] bg-[#FFFFFF] px-3 py-2 text-xs font-medium text-[#0A0A0A] cursor-pointer transition-colors hover:bg-[#0A0A0A] hover:text-[#FFFFFF]"
              >
                <PenTool className="h-3.5 w-3.5 shrink-0" />
                <span>Estudio de pincel ({activePresetName})</span>
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1">
                <span className="text-xs font-medium text-[#525252]">Rastro de tinta</span>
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
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <span className="text-xs font-medium text-[#525252]">Velocidad de juego</span>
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
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-1 sm:col-span-2">
                <span className="text-xs font-medium text-[#525252]">
                  Ancho corredor (Dibujar)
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
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <span className="text-xs font-medium text-[#525252]">Desafío (opcional)</span>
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
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <span className="text-xs font-medium text-[#525252]">
                  Offset audio (Bluetooth / táctil)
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
              Compón tu primer nivel desde cero
            </h1>
            <p className="mt-2.5 text-sm leading-relaxed text-[#525252]">
              No hay canciones prehechas. Sube tu propio archivo MP3, WAV u OGG desde tu teléfono o tablet, elige el modo y diseña tu nivel al tacto o con lápiz óptico.
            </p>

            <div className="mt-6 grid gap-3 text-left sm:grid-cols-2">
              <div className="border border-[#E5E5E5] bg-[#FAFAFA] p-4">
                <div className="font-display text-sm font-semibold text-[#0A0A0A]">
                  8 Direcciones
                </div>
                <p className="mt-1 text-xs leading-relaxed text-[#525252]">
                  Desliza el dedo en cualquiera de las 8 direcciones al compás sobre la brújula central.
                </p>
              </div>

              <div className="border border-[#E5E5E5] bg-[#FAFAFA] p-4">
                <div className="font-display text-sm font-semibold text-[#0A0A0A]">
                  Dibujar en Tiempo Real
                </div>
                <p className="mt-1 text-xs leading-relaxed text-[#525252]">
                  Trazos continuos con corredor adaptable, pausas y velocidad real grabada al ritmo.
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
                <span>Subir audio y crear nivel</span>
              </button>
              <button
                type="button"
                onClick={() => importInputRef.current?.click()}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md border border-[#D4D4D4] bg-[#FFFFFF] px-4 py-2.5 text-xs font-medium text-[#0A0A0A] cursor-pointer transition-colors hover:bg-[#F5F5F5]"
              >
                <Upload className="h-4 w-4" />
                <span>Importar .sumibeat.json</span>
              </button>
              <button
                type="button"
                onClick={onOpenGuide}
                className="inline-flex min-h-[44px] w-full items-center justify-center rounded-md border border-[#D4D4D4] bg-[#FFFFFF] px-4 py-2.5 text-xs font-medium text-[#0A0A0A] cursor-pointer transition-colors hover:bg-[#F5F5F5]"
              >
                Ver tutorial táctil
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
                  Niveles locales
                </h1>
                <span className="font-mono text-xs tabular-nums text-[#525252]">
                  {filteredLevels.length} de {levels.length}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => importInputRef.current?.click()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[#D4D4D4] bg-[#FFFFFF] px-2.5 text-xs font-medium text-[#0A0A0A] whitespace-nowrap cursor-pointer hover:bg-[#F5F5F5]"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Importar</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleExportAllClick()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[#D4D4D4] bg-[#FFFFFF] px-2.5 text-xs font-medium text-[#0A0A0A] whitespace-nowrap cursor-pointer hover:bg-[#F5F5F5]"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Todo</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="grid flex-1 grid-cols-3 border border-[#D4D4D4] bg-[#FFFFFF] p-0.5">
                {(
                  [
                    { id: 'all', label: 'Todos' },
                    { id: 'directions', label: '8 Dir.' },
                    { id: 'draw', label: 'Dibujar' },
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
                    {tab.label}
                  </button>
                ))}
              </div>

              {confirmClearAllLevels ? (
                <div className="inline-flex items-center gap-1.5 border border-[#0A0A0A] bg-[#FFFFFF] px-2.5 py-1">
                  <span className="text-xs font-semibold text-[#0A0A0A]">¿Borrar todo?</span>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmClearAllLevels(false);
                      onClearAllLevels?.();
                    }}
                    className="rounded bg-[#0A0A0A] px-2.5 py-1.5 text-xs font-medium text-[#FFFFFF] cursor-pointer"
                  >
                    Sí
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
                  <span>Limpiar</span>
                </button>
              )}
            </div>
          </div>

          {filteredLevels.length === 0 ? (
            <div className="sumi-sheet border border-[#E5E5E5] bg-[#FFFFFF] px-5 py-10 text-center">
              <p className="text-sm text-[#525252]">
                No tienes niveles guardados en esta categoría todavía.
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
                    ? `${itemCount} ${itemCount === 1 ? 'gesto' : 'gestos'}`
                    : `${itemCount} ${itemCount === 1 ? 'trazo' : 'trazos'}`;
                const modeLabel =
                  level.mode === 'directions' ? '8 Direcciones' : 'Dibujar en tiempo real';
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
                          <span>{getDifficultyLabel(level.difficulty)}</span>
                          {level.author && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="truncate max-w-[140px]">por {level.author}</span>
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
                              <span>Video</span>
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
                              ? 'Ver en Modo Auto'
                              : 'Jugar nivel'
                            : 'Añade gestos o trazos en Editar para jugar'}
                        </span>
                      </button>

                      <div className="grid grid-cols-5 gap-1.5">
                        <button
                          type="button"
                          onClick={() => onEditLevel(level)}
                          className="inline-flex min-h-[42px] flex-col items-center justify-center gap-0.5 rounded-md border border-[#D4D4D4] bg-[#FFFFFF] px-1 py-1 text-[10px] font-medium text-[#0A0A0A] cursor-pointer hover:bg-[#F5F5F5]"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          <span>Editar</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setCustomizingLevel(level)}
                          className="inline-flex min-h-[42px] flex-col items-center justify-center gap-0.5 rounded-md border border-[#D4D4D4] bg-[#FFFFFF] px-1 py-1 text-[10px] font-medium text-[#0A0A0A] cursor-pointer hover:bg-[#F5F5F5]"
                        >
                          <SlidersHorizontal className="h-3.5 w-3.5" />
                          <span>Portada</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onExportLevel(level.id)}
                          className="inline-flex min-h-[42px] flex-col items-center justify-center gap-0.5 rounded-md border border-[#D4D4D4] bg-[#FFFFFF] px-1 py-1 text-[10px] font-medium text-[#0A0A0A] cursor-pointer hover:bg-[#F5F5F5]"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>Exportar</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onDuplicateLevel(level.id)}
                          className="inline-flex min-h-[42px] flex-col items-center justify-center gap-0.5 rounded-md border border-[#D4D4D4] bg-[#FFFFFF] px-1 py-1 text-[10px] font-medium text-[#525252] cursor-pointer hover:bg-[#F5F5F5] hover:text-[#0A0A0A]"
                        >
                          <Copy className="h-3.5 w-3.5" />
                          <span>Copiar</span>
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
                            <span>Confirmar</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(level.id)}
                            className="inline-flex min-h-[42px] flex-col items-center justify-center gap-0.5 rounded-md border border-[#E5E5E5] bg-[#FFFFFF] px-1 py-1 text-[10px] font-medium text-[#525252] cursor-pointer hover:border-[#0A0A0A] hover:text-[#0A0A0A]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Borrar</span>
                          </button>
                        )}
                      </div>

                      {confirmDeleteId === level.id && (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-[36px] w-full rounded border border-[#D4D4D4] bg-[#FAFAFA] text-xs font-medium text-[#525252] cursor-pointer"
                        >
                          Cancelar borrado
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

      {customizingLevel && (
        <LevelCustomizationModal
          levelId={customizingLevel.id}
          initialTitle={customizingLevel.title}
          initialAuthor={customizingLevel.author}
          initialDifficulty={customizingLevel.difficulty}
          initialCoverImage={customizingLevel.coverImage}
          initialHasVideo={customizingLevel.hasBackgroundVideo}
          initialVideoFileName={customizingLevel.videoFileName}
          initialVideoOpacity={customizingLevel.videoOpacity}
          initialVideoMuted={customizingLevel.videoMuted}
          onSaveCustomization={async (patch) => {
            await onUpdateLevel({
              ...customizingLevel,
              title: patch.title,
              author: patch.author,
              difficulty: patch.difficulty,
              coverImage: patch.coverImage,
              hasBackgroundVideo: patch.hasBackgroundVideo,
              videoFileName: patch.videoFileName,
              videoOpacity: patch.videoOpacity,
              videoMuted: patch.videoMuted,
              updatedAt: Date.now(),
            });
            showNotice('Personalización del nivel actualizada.');
          }}
          onClose={() => setCustomizingLevel(null)}
        />
      )}
    </main>
  );
}
