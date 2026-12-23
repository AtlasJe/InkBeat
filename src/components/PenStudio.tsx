import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  FileDown,
  FileUp,
  Package,
  Plus,
  QrCode,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import {
  decodeBrushFromQRImage,
  downloadBrushQRCardPng,
  downloadProprietaryBrushFile,
  downloadProprietaryBrushPackFile,
  encodeBrushCompact,
  renderQRToCanvas,
  type SumiPackEmblem,
} from '../lib/brushShare';
import { PackEmblemIcon } from './BrandIcon';
import {
  InkBrushNibDoodle,
  InkBrushUnderline,
  InkChoiceButton,
  InkStrokeRule,
} from './InkSketchPrimitives';
import {
  localizePresetName,
  localizeTipShape,
  useLanguage,
} from '../lib/i18n';
import {
  InkFXLayer,
  InkTrailEngine,
  getPrimaryColorHex,
  renderBrushPreviewStrip,
  renderPenCursor,
} from '../lib/inkTrail';
import {
  DEFAULT_PEN_CONFIG,
  PEN_COLOR_PALETTE,
  PEN_PRESETS,
  normalizePenConfig,
  type CustomPenPreset,
  type InkTrailMode,
  type PenAngleMode,
  type PenBlendMode,
  type PenCapStyle,
  type PenColorMode,
  type PenComboReactive,
  type PenConfig,
  type PenCursor,
  type PenCursorColorMode,
  type PenDashMode,
  type PenDryMedia,
  type PenHitBurstStyle,
  type PenOutlineMode,
  type PenPaperTexture,
  type PenPressureCurve,
  type PenSparkleShape,
  type PenTipShape,
} from '../types/game';

interface PenStudioProps {
  penConfig: PenConfig;
  inkTrailMode: InkTrailMode;
  onChangePenConfig: (next: PenConfig) => void;
  onChangeInkTrailMode: (mode: InkTrailMode) => void;
  onClose: () => void;
  variant?: 'page' | 'modal';
  theme?: 'desk' | 'classic';
}

type StudioTab = 'basico' | 'dinamica' | 'textura' | 'efectos' | 'juego';
type PadGridMode = 'liso' | 'cuadricula' | 'puntos';

const CUSTOM_BRUSHES_KEY = 'sumibeat-custom-brushes-v1';

function loadCustomBrushes(): CustomPenPreset[] {
  try {
    const raw = localStorage.getItem(CUSTOM_BRUSHES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Array<Partial<CustomPenPreset>>;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((b) => typeof b.id === 'string' && typeof b.name === 'string')
      .map((b) => ({
        id: b.id as string,
        name: b.name as string,
        description: typeof b.description === 'string' ? b.description : 'Custom brush',
        config: normalizePenConfig(b.config),
      }));
  } catch {
    return [];
  }
}

function saveCustomBrushes(list: CustomPenPreset[]): void {
  try {
    localStorage.setItem(CUSTOM_BRUSHES_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage write errors
  }
}

const COLOR_MODE_OPTS: Array<{ id: PenColorMode; en: string; es: string }> = [
  { id: 'solido', en: 'Solid', es: 'Sólido' },
  { id: 'degradado', en: 'Wash / Gradient', es: 'Aguada / Degradado' },
  { id: 'bicolor', en: 'Two-tone', es: 'Bicolor' },
  { id: 'arcoiris', en: 'Chromatic', es: 'Cromático' },
  { id: 'velocidad', en: 'Velocity', es: 'Velocidad' },
  { id: 'presion', en: 'Pressure', es: 'Presión' },
  { id: 'angulo', en: 'Direction', es: 'Dirección' },
];

const CAP_STYLE_OPTS: Array<{ id: PenCapStyle; en: string; es: string }> = [
  { id: 'redondo', en: 'Rounded', es: 'Redondo' },
  { id: 'plano', en: 'Flat / Technical', es: 'Plano / Técnico' },
];

const CURVE_OPTS: Array<{ id: PenPressureCurve; en: string; es: string }> = [
  { id: 'lineal', en: 'Linear', es: 'Lineal' },
  { id: 'suave', en: 'Soft', es: 'Suave' },
  { id: 'firme', en: 'Firm', es: 'Firme' },
  { id: 'ligera', en: 'Light', es: 'Ligera' },
];

const ANGLE_MODE_OPTS: Array<{ id: PenAngleMode; en: string; es: string }> = [
  { id: 'fijo', en: 'Fixed', es: 'Fijo' },
  { id: 'seguir', en: 'Follow stroke', es: 'Seguir trazo' },
  { id: 'aleatorio', en: 'Random', es: 'Aleatorio' },
];

const TIP_SHAPES: Array<{ id: PenTipShape; en: string; es: string }> = [
  { id: 'redondo', en: 'Round', es: 'Redonda' },
  { id: 'lapiz', en: 'Pencil', es: 'Lápiz' },
  { id: 'cincel', en: 'Chisel', es: 'Bisel' },
  { id: 'cerdas', en: 'Bristles', es: 'Cerdas' },
  { id: 'aerosol', en: 'Spray', es: 'Aerosol' },
  { id: 'cuadrado', en: 'Square', es: 'Cuadrada' },
  { id: 'diamante', en: 'Diamond', es: 'Diamante' },
  { id: 'caligrafico', en: 'Ink cross', es: 'Cruz tinta' },
  { id: 'hoja', en: 'Leaf', es: 'Hoja' },
  { id: 'flor', en: 'Blossom', es: 'Flor' },
  { id: 'estrella', en: 'Star', es: 'Estrella' },
  { id: 'corazon', en: 'Heart', es: 'Corazón' },
];

const DRY_MEDIA_OPTS: Array<{ id: PenDryMedia; en: string; es: string }> = [
  { id: 'ninguna', en: 'None', es: 'Ninguno' },
  { id: 'grafito', en: 'Graphite', es: 'Grafito' },
  { id: 'pastel', en: 'Oil pastel', es: 'Pastel' },
  { id: 'rayado-cruz', en: 'Cross-hatch', es: 'Rayado cruz' },
];

const BLEND_MODE_OPTS: Array<{ id: PenBlendMode; en: string; es: string }> = [
  { id: 'normal', en: 'Normal', es: 'Normal' },
  { id: 'multiply', en: 'Multiply', es: 'Multiplicar' },
  { id: 'lighter', en: 'Luminous', es: 'Luminoso' },
];

const PAPER_TEXTURE_OPTS: Array<{ id: PenPaperTexture; en: string; es: string }> = [
  { id: 'ninguna', en: 'None', es: 'Ninguna' },
  { id: 'washi', en: 'Washi paper', es: 'Papel Washi' },
  { id: 'lino', en: 'Linen', es: 'Lino' },
  { id: 'trama', en: 'Halftone', es: 'Trama manga' },
  { id: 'rayado', en: 'Lined', es: 'Rayado' },
];

const DASH_MODE_OPTS: Array<{ id: PenDashMode; en: string; es: string }> = [
  { id: 'solido', en: 'Continuous', es: 'Continuo' },
  { id: 'guiones', en: 'Dashed', es: 'Guiones' },
  { id: 'puntos', en: 'Dotted', es: 'Puntos' },
  { id: 'morse', en: 'Morse', es: 'Morse' },
];

const OUTLINE_MODE_OPTS: Array<{ id: PenOutlineMode; en: string; es: string }> = [
  { id: 'ninguno', en: 'None', es: 'Ninguno' },
  { id: 'hueco', en: 'Hollow nib', es: 'Pluma hueca' },
  { id: 'halo', en: 'Soft halo', es: 'Halo suave' },
];

const PARALLEL_OPTS: Array<{ value: 1 | 2 | 3; en: string; es: string }> = [
  { value: 1, en: '1 Single', es: '1 Simple' },
  { value: 2, en: '2 Double', es: '2 Doble' },
  { value: 3, en: '3 Triple', es: '3 Triple' },
];

const CURSOR_OPTS: Array<{ id: PenCursor; en: string; es: string }> = [
  { id: 'pincel', en: 'Brush', es: 'Pincel' },
  { id: 'lapiz', en: 'Pencil', es: 'Lápiz' },
  { id: 'pluma', en: 'Fountain', es: 'Pluma' },
  { id: 'anillo', en: 'Ring', es: 'Anillo' },
  { id: 'punto', en: 'Dot', es: 'Punto' },
  { id: 'mira', en: 'Crosshair', es: 'Mira' },
  { id: 'cruz', en: 'Plus', es: 'Cruz' },
  { id: 'ninguno', en: 'Hidden', es: 'Oculto' },
];

const SPARKLE_SHAPE_OPTS: Array<{ id: PenSparkleShape; en: string; es: string }> = [
  { id: 'cruz', en: 'Cross', es: 'Cruz' },
  { id: 'estrella', en: 'Star', es: 'Estrella' },
  { id: 'punto', en: 'Dot', es: 'Punto' },
  { id: 'diamante', en: 'Diamond', es: 'Diamante' },
];

const CURSOR_COLOR_OPTS: Array<{ id: PenCursorColorMode; en: string; es: string }> = [
  { id: 'tinta', en: 'Primary ink', es: 'Tinta principal' },
  { id: 'secundario', en: 'Secondary', es: 'Secundario' },
  { id: 'contraste', en: 'Contrast', es: 'Alto contraste' },
];

const TRAIL_MODE_OPTS: Array<{ id: InkTrailMode; en: string; es: string }> = [
  { id: 'fast-fade', en: 'Fast fade', es: 'Desvanecer rápido' },
  { id: 'persistent', en: 'Persistent ink', es: 'Tinta persistente' },
  { id: 'off', en: 'No trail', es: 'Sin estela' },
];

const HIT_BURST_OPTS: Array<{ id: PenHitBurstStyle; en: string; es: string }> = [
  { id: 'anillos', en: 'Rings', es: 'Anillos' },
  { id: 'salpicadura', en: 'Splatter', es: 'Salpicadura' },
  { id: 'caligrafico', en: 'Calligraphic', es: 'Caligráfico' },
  { id: 'minimal', en: 'Minimal', es: 'Mínimo' },
];

const COMBO_REACTIVE_OPTS: Array<{ id: PenComboReactive; en: string; es: string }> = [
  { id: 'normal', en: 'Normal', es: 'Normal' },
  { id: 'creciente', en: 'Growing', es: 'Creciente' },
  { id: 'pulso', en: 'Pulse', es: 'Pulso' },
];

const PACK_EMBLEM_OPTS: Array<{ id: SumiPackEmblem; en: string; es: string }> = [
  { id: 'nota-pincel', en: 'Brush + Note', es: 'Pincel + Nota' },
  { id: 'gota', en: 'Ink Drop', es: 'Gota de Tinta' },
  { id: 'pluma', en: 'Quill', es: 'Pluma' },
  { id: 'onda', en: 'Rhythm Wave', es: 'Onda Rítmica' },
  { id: 'compas', en: 'Compass', es: 'Compás' },
];

const PACK_ACCENT_SWATCHES = [
  '#0A0A0A',
  '#B91C1C',
  '#D97706',
  '#047857',
  '#1D4ED8',
  '#6D28D9',
];


interface SliderRowProps {
  label: string;
  valueLabel: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  hint?: string;
  isDesk?: boolean;
  onChange: (val: number) => void;
}

function SliderRow({
  label,
  valueLabel,
  value,
  min,
  max,
  step = 1,
  hint,
  isDesk = false,
  onChange,
}: SliderRowProps) {
  return (
    <div className="flex flex-col gap-1.5 py-2.5">
      <div className="flex items-baseline justify-between gap-2">
        <span
          className={
            isDesk
              ? 'text-[15px] font-medium text-[#171513]'
              : 'text-xs font-medium text-[#0A0A0A]'
          }
        >
          {label}
        </span>
        <span className="font-mono text-xs font-semibold tabular-nums text-[#171513]">
          {valueLabel}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className={`h-2 w-full cursor-pointer appearance-none ${
          isDesk ? 'bg-[#E2DDD0] accent-[#171513]' : 'bg-[#E5E5E5] accent-[#0A0A0A]'
        }`}
      />
      {hint && (
        <span className={isDesk ? 'text-[13px] text-[#57524C]' : 'text-[11px] text-[#737373]'}>
          {hint}
        </span>
      )}
    </div>
  );
}

function PresetMiniPreview({ config, isDesk = false }: { config: PenConfig; isDesk?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const w = 88;
    const h = 30;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    renderBrushPreviewStrip(
      ctx,
      w,
      h,
      {
        ...config,
        thicknessPx: Math.min(13, config.thicknessPx),
      },
      0,
      isDesk ? '#FAF8F2' : '#FFFFFF',
      isDesk ? '#E7E2D6' : '#F0F0F0'
    );
  }, [config, isDesk]);

  return (
    <canvas
      ref={canvasRef}
      className={`h-[30px] w-[88px] shrink-0 ${
        isDesk ? 'ink-canvas-frame' : 'border border-[#E5E5E5] bg-[#FFFFFF]'
      }`}
    />
  );
}

function OptionGroup<T extends string | number>({
  options,
  value,
  onSelect,
  isDesk,
  classicGridClass,
  lang,
}: {
  options: Array<{ id?: T; value?: T; en: string; es: string }>;
  value: T;
  onSelect: (val: T) => void;
  isDesk: boolean;
  classicGridClass: string;
  lang: 'en' | 'es';
}) {
  if (isDesk) {
    return (
      <div className="flex flex-wrap items-center gap-1.5">
        {options.map((opt) => {
          const itemVal = (opt.id !== undefined ? opt.id : opt.value) as T;
          return (
            <InkChoiceButton
              key={String(itemVal)}
              active={value === itemVal}
              onClick={() => onSelect(itemVal)}
              className="px-3 py-1 text-[15px]"
            >
              {lang === 'es' ? opt.es : opt.en}
            </InkChoiceButton>
          );
        })}
      </div>
    );
  }

  return (
    <div className={`${classicGridClass} border border-[#D4D4D4] bg-[#FAFAFA] p-0.5`}>
      {options.map((opt) => {
        const itemVal = (opt.id !== undefined ? opt.id : opt.value) as T;
        return (
          <button
            key={String(itemVal)}
            type="button"
            onClick={() => onSelect(itemVal)}
            className={`px-2 py-2 text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
              value === itemVal
                ? 'bg-[#0A0A0A] text-[#FFFFFF]'
                : 'text-[#525252] hover:text-[#0A0A0A]'
            }`}
          >
            {lang === 'es' ? opt.es : opt.en}
          </button>
        );
      })}
    </div>
  );
}

export function PenStudio({
  penConfig,
  inkTrailMode,
  onChangePenConfig,
  onChangeInkTrailMode,
  onClose,
  variant = 'page',
  theme = 'classic',
}: PenStudioProps) {
  const { lang, tr } = useLanguage();
  const isDesk = theme === 'desk';
  const [activeTab, setActiveTab] = useState<StudioTab>('basico');
  const [padGrid, setPadGrid] = useState<PadGridMode>('puntos');
  const [simCombo, setSimCombo] = useState<number>(0);
  const [customBrushes, setCustomBrushes] = useState<CustomPenPreset[]>(loadCustomBrushes);
  const [showSaveForm, setShowSaveForm] = useState(false);
  const [newBrushName, setNewBrushName] = useState('');
  const [showSharePanel, setShowSharePanel] = useState(false);
  const [showPackBuilder, setShowPackBuilder] = useState(false);
  const [packName, setPackName] = useState('My Sumi Collection');
  const [packAuthor, setPackAuthor] = useState('');
  const [packDescription, setPackDescription] = useState('');
  const [packAccentColor, setPackAccentColor] = useState('#0A0A0A');
  const [packEmblem, setPackEmblem] = useState<SumiPackEmblem>('nota-pincel');
  const [packIncludeActive, setPackIncludeActive] = useState(true);
  const [packShowPresets, setPackShowPresets] = useState(false);
  const [packExcludedCustomIds, setPackExcludedCustomIds] = useState<string[]>([]);
  const [packIncludedPresetIds, setPackIncludedPresetIds] = useState<string[]>([]);
  const [shareMsg, setShareMsg] = useState<string | null>(null);

  const stripCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const testPadRef = useRef<HTMLCanvasElement | null>(null);
  const qrCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const inkEngineRef = useRef(new InkTrailEngine());
  const fxEngineRef = useRef(new InkFXLayer());
  const pointerRef = useRef({ x: 0, y: 0, down: false, visible: false });

  const penRef = useRef(penConfig);
  penRef.current = penConfig;
  const padGridRef = useRef(padGrid);
  padGridRef.current = padGrid;
  const simComboRef = useRef(simCombo);
  simComboRef.current = simCombo;
  const isDeskRef = useRef(isDesk);
  isDeskRef.current = isDesk;

  const updatePen = (patch: Partial<PenConfig>) => {
    const nextThick = patch.thicknessPx ?? penConfig.thicknessPx;
    const nextDark = patch.inkDarkness ?? penConfig.inkDarkness;
    const nextSize =
      nextThick <= 7 ? 'fino' : nextThick >= 15 ? 'grueso' : 'medio';
    const nextShade =
      nextDark <= 68 ? 'gris' : nextDark <= 88 ? 'tinta' : 'negro';

    onChangePenConfig({
      ...penConfig,
      ...patch,
      size: patch.size ?? nextSize,
      shade: patch.shade ?? nextShade,
    });
  };

  useEffect(() => {
    const canvas = stripCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(rect.width * dpr);
    canvas.height = Math.floor(rect.height * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    renderBrushPreviewStrip(
      ctx,
      rect.width,
      rect.height,
      penConfig,
      simCombo,
      isDesk ? '#FAF8F2' : '#FFFFFF',
      isDesk ? '#E7E2D6' : '#F0F0F0'
    );
  }, [penConfig, simCombo, isDesk]);

  useEffect(() => {
    let raf = 0;
    const renderPad = () => {
      const canvas = testPadRef.current;
      if (canvas) {
        const rect = canvas.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          const dpr = window.devicePixelRatio || 1;
          if (
            canvas.width !== Math.floor(rect.width * dpr) ||
            canvas.height !== Math.floor(rect.height * dpr)
          ) {
            canvas.width = Math.floor(rect.width * dpr);
            canvas.height = Math.floor(rect.height * dpr);
          }
          const ctx = canvas.getContext('2d');
          if (ctx) {
            const nowMs = performance.now();
            const deskCanvas = isDeskRef.current;
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.fillStyle = deskCanvas ? '#FAF8F2' : '#FFFFFF';
            ctx.fillRect(0, 0, rect.width, rect.height);

            const grid = padGridRef.current;
            if (grid === 'cuadricula') {
              ctx.strokeStyle = deskCanvas ? '#E7E2D6' : '#F0F0F0';
              ctx.lineWidth = 1;
              ctx.beginPath();
              for (let x = 24; x < rect.width; x += 24) {
                ctx.moveTo(x, 0);
                ctx.lineTo(x, rect.height);
              }
              for (let y = 24; y < rect.height; y += 24) {
                ctx.moveTo(0, y);
                ctx.lineTo(rect.width, y);
              }
              ctx.stroke();
            } else if (grid === 'puntos') {
              ctx.fillStyle = deskCanvas ? '#CFC9BB' : '#DCDCDC';
              for (let x = 20; x < rect.width; x += 24) {
                for (let y = 20; y < rect.height; y += 24) {
                  ctx.fillRect(x, y, 1.5, 1.5);
                }
              }
            }

            fxEngineRef.current.render(ctx, nowMs);
            inkEngineRef.current.render(
              ctx,
              'persistent',
              nowMs,
              penRef.current,
              simComboRef.current
            );

            if (pointerRef.current.visible) {
              renderPenCursor(
                ctx,
                pointerRef.current.x,
                pointerRef.current.y,
                penRef.current,
                pointerRef.current.down
              );
            }
          }
        }
      }
      raf = requestAnimationFrame(renderPad);
    };
    raf = requestAnimationFrame(renderPad);
    return () => cancelAnimationFrame(raf);
  }, []);

  const allPresets = [...PEN_PRESETS, ...customBrushes];
  const activePreset = allPresets.find((p) => p.id === penConfig.presetId);
  const activeBrushName = activePreset
    ? localizePresetName(activePreset.id, activePreset.name, lang)
    : tr('Custom brush', 'Pincel personalizado');

  useEffect(() => {
    if (!showSharePanel || !qrCanvasRef.current) return;
    const payload = encodeBrushCompact(penConfig, activeBrushName);
    void renderQRToCanvas(qrCanvasRef.current, payload, 176);
  }, [showSharePanel, penConfig, activeBrushName]);

  const handleSaveCustomBrush = () => {
    const trimmed = newBrushName.trim();
    if (!trimmed) return;
    const id = `custom-${Date.now()}`;
    const saved: CustomPenPreset = {
      id,
      name: trimmed,
      description: `${penConfig.thicknessPx}px · ${penConfig.tipShape}`,
      config: { ...penConfig, presetId: id },
    };
    const nextList = [...customBrushes, saved];
    setCustomBrushes(nextList);
    saveCustomBrushes(nextList);
    onChangePenConfig(saved.config);
    setNewBrushName('');
    setShowSaveForm(false);
  };

  const handleDeleteCustomBrush = (id: string) => {
    const nextList = customBrushes.filter((b) => b.id !== id);
    setCustomBrushes(nextList);
    saveCustomBrushes(nextList);
    if (penConfig.presetId === id) {
      onChangePenConfig({ ...DEFAULT_PEN_CONFIG });
    }
  };

  const handleResetToPreset = () => {
    const base = PEN_PRESETS.find((p) => p.id === penConfig.presetId)?.config ?? DEFAULT_PEN_CONFIG;
    onChangePenConfig({ ...base });
  };

  const selectedCustomBrushes = customBrushes.filter(
    (b) => !packExcludedCustomIds.includes(b.id)
  );
  const selectedPresetBrushes: CustomPenPreset[] = packShowPresets
    ? PEN_PRESETS.filter((p) => packIncludedPresetIds.includes(p.id)).map((p) => ({
        id: `pack-${p.id}`,
        name: p.name,
        description: p.description,
        config: p.config,
      }))
    : [];
  const activeAlreadyInSelected = selectedCustomBrushes.some(
    (b) => b.id === penConfig.presetId
  );
  const totalPackBrushCount =
    selectedCustomBrushes.length +
    selectedPresetBrushes.length +
    (packIncludeActive && !activeAlreadyInSelected ? 1 : 0);

  const toggleCustomInPack = (id: string) => {
    setPackExcludedCustomIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const togglePresetInPack = (id: string) => {
    setPackIncludedPresetIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleExportBrushFile = () => {
    downloadProprietaryBrushFile(penConfig, activeBrushName);
    setShareMsg(
      tr('Brush exported as .sumibrush file.', 'Pincel exportado como archivo .sumibrush.')
    );
  };

  const handleExportCustomPack = () => {
    const brushesToExport: CustomPenPreset[] = [
      ...selectedCustomBrushes,
      ...selectedPresetBrushes,
    ];
    if (packIncludeActive && !activeAlreadyInSelected) {
      brushesToExport.unshift({
        id: `custom-pack-active-${Date.now()}`,
        name: activeBrushName,
        description: `${penConfig.thicknessPx}px · ${penConfig.tipShape}`,
        config: { ...penConfig },
      });
    }
    if (brushesToExport.length === 0) {
      setShareMsg(
        tr(
          'Select at least one brush to create your .sumipack.',
          'Selecciona al menos un pincel para crear tu .sumipack.'
        )
      );
      return;
    }

    downloadProprietaryBrushPackFile(
      {
        name: packName,
        author: packAuthor,
        description: packDescription,
        accentColor: packAccentColor,
        emblem: packEmblem,
      },
      brushesToExport,
      packIncludeActive ? { name: activeBrushName, config: penConfig } : undefined
    );
    const label = packName.trim() || tr('My Sumi Collection', 'Mi Colección Sumi');
    setShareMsg(
      lang === 'es'
        ? `Paquete "${label}" exportado con ${brushesToExport.length} ${
            brushesToExport.length === 1 ? 'pincel' : 'pinceles'
          }.`
        : `Pack "${label}" exported with ${brushesToExport.length} ${
            brushesToExport.length === 1 ? 'brush' : 'brushes'
          }.`
    );
  };

  const handleDownloadQRCard = async () => {
    await downloadBrushQRCardPng(penConfig, activeBrushName);
    setShareMsg(
      tr('QR card downloaded as PNG image.', 'Tarjeta QR descargada como imagen PNG.')
    );
  };

  const handleImportBrushFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      // 1. If image file (QR code or QR card PNG), decode QR via jsQR
      if (
        file.type.startsWith('image/') ||
        /\.(png|jpe?g|webp)$/i.test(file.name)
      ) {
        const decodedQR = await decodeBrushFromQRImage(file);
        if (!decodedQR) {
          setShareMsg(
            tr(
              'No valid InkBeat QR code found in the image.',
              'No se encontró ningún código QR de InkBeat válido en la imagen.'
            )
          );
          return;
        }
        const id = `custom-qr-${Date.now()}`;
        const brushName =
          decodedQR.name || file.name.replace(/-qr\.(png|jpe?g|webp)$/i, '');
        const entry: CustomPenPreset = {
          id,
          name: brushName,
          description: `${decodedQR.config.thicknessPx}px · ${decodedQR.config.tipShape}`,
          config: { ...decodedQR.config, presetId: id },
        };
        const nextList = [...customBrushes, entry];
        setCustomBrushes(nextList);
        saveCustomBrushes(nextList);
        onChangePenConfig(entry.config);
        setShareMsg(
          lang === 'es'
            ? `Pincel "${brushName}" importado desde QR y guardado.`
            : `Brush "${brushName}" imported from QR and saved.`
        );
        return;
      }

      // 2. Otherwise read proprietary .sumibrush / .sumipack / .json file
      const text = await file.text();
      const parsed = JSON.parse(text) as {
        format?: string;
        magic?: string;
        name?: string;
        author?: string;
        config?: Partial<PenConfig>;
        active?: { name?: string; config?: Partial<PenConfig> };
        brushes?: Array<Partial<CustomPenPreset>>;
      };

      if (
        (parsed.format === 'sumibeat-brush-pack-v1' ||
          parsed.magic === 'SUMIBEAT_BRUSH_PACK_V1') &&
        Array.isArray(parsed.brushes)
      ) {
        const importedList: CustomPenPreset[] = parsed.brushes
          .filter((b) => typeof b.name === 'string' && b.config)
          .map((b, idx) => {
            const id = `custom-imp-${Date.now()}-${idx}`;
            return {
              id,
              name: b.name as string,
              description: typeof b.description === 'string' ? b.description : 'Imported',
              config: normalizePenConfig({ ...b.config, presetId: id }),
            };
          });

        if (importedList.length > 0) {
          const merged = [...customBrushes, ...importedList];
          setCustomBrushes(merged);
          saveCustomBrushes(merged);
        }
        if (parsed.active?.config) {
          onChangePenConfig(
            normalizePenConfig({ ...parsed.active.config, presetId: 'importado' })
          );
        } else if (importedList[0]) {
          onChangePenConfig(importedList[0].config);
        }
        const packLabel =
          typeof parsed.name === 'string' && parsed.name.trim()
            ? `"${parsed.name.trim()}"`
            : 'SumiPack';
        const authorSuffix =
          typeof parsed.author === 'string' && parsed.author.trim()
            ? ` ${tr('by', 'por')} ${parsed.author.trim()}`
            : '';
        setShareMsg(
          lang === 'es'
            ? `Paquete ${packLabel}${authorSuffix} importado (${importedList.length} ${
                importedList.length === 1 ? 'pincel' : 'pinceles'
              }).`
            : `Pack ${packLabel}${authorSuffix} imported (${importedList.length} ${
                importedList.length === 1 ? 'brush' : 'brushes'
              }).`
        );
        return;
      }

      const rawCfg = parsed.config ?? (parsed as Partial<PenConfig>);
      if (!rawCfg || typeof rawCfg !== 'object') {
        setShareMsg(tr('Unrecognized brush file.', 'Archivo de pincel no reconocido.'));
        return;
      }
      const id = `custom-imp-${Date.now()}`;
      const brushName =
        typeof parsed.name === 'string' && parsed.name.trim()
          ? parsed.name.trim()
          : file.name.replace(/\.(sumibrush|sumipack|json)$/i, '');
      const normalized = normalizePenConfig({ ...rawCfg, presetId: id });
      const entry: CustomPenPreset = {
        id,
        name: brushName,
        description: `${normalized.thicknessPx}px · ${normalized.tipShape}`,
        config: normalized,
      };
      const nextList = [...customBrushes, entry];
      setCustomBrushes(nextList);
      saveCustomBrushes(nextList);
      onChangePenConfig(normalized);
      setShareMsg(
        lang === 'es'
          ? `Pincel "${brushName}" importado y guardado en tus pinceles.`
          : `Brush "${brushName}" imported and saved to your brushes.`
      );
    } catch {
      setShareMsg(tr('Could not read brush file.', 'No se pudo leer el archivo del pincel.'));
    }
  };

  const triggerSampleBurst = () => {
    const canvas = testPadRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    fxEngineRef.current.triggerBurst(
      rect.width * 0.5,
      rect.height * 0.5,
      'perfect',
      performance.now(),
      penConfig.bloomIntensity,
      penConfig.hitBurstStyle,
      penConfig
    );
  };

  const isDeskPage = variant === 'page' && isDesk;

  const headerControls = (
    <div
      className={`flex flex-wrap items-start justify-between gap-3 ${
        variant === 'modal'
          ? isDesk
            ? 'border-b border-[#171513]/14 px-4 py-3 sm:px-6'
            : 'border-b border-[#E5E5E5] bg-[#FFFFFF] px-4 py-3 sm:px-5'
          : isDeskPage
            ? ''
            : 'mb-5 border border-[#E5E5E5] bg-[#FFFFFF] p-3.5'
      }`}
    >
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center gap-3">
          {variant === 'page' && !isDesk && (
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-10 items-center gap-1.5 rounded-md border border-[#D4D4D4] bg-[#FFFFFF] px-3 text-xs font-medium text-[#0A0A0A] whitespace-nowrap shrink-0 cursor-pointer hover:bg-[#F5F5F5]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>{tr('Back', 'Volver')}</span>
            </button>
          )}
          <div>
            <div className="flex items-center gap-2.5">
              <h1
                className={`font-display font-bold tracking-tight ${
                  isDesk
                    ? 'text-4xl leading-none text-[#171513]'
                    : 'text-lg text-[#0A0A0A] sm:text-xl'
                }`}
              >
                {tr('Brush Studio', 'Estudio de Pinceles')}
              </h1>
              {isDesk && <InkBrushNibDoodle className="h-8 w-9 shrink-0 opacity-80" />}
            </div>
            <p
              className={`mt-1 flex flex-wrap items-center gap-1.5 ${
                isDesk ? 'text-[14px] text-[#57524C]' : 'text-xs text-[#525252]'
              }`}
            >
              <span
                className="inline-block h-3 w-3 rounded-full border border-[#171513]/30"
                style={{ backgroundColor: getPrimaryColorHex(penConfig) }}
              />
              <span>
                {activePreset
                  ? localizePresetName(activePreset.id, activePreset.name, lang)
                  : tr('Custom', 'Personalizado')}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{penConfig.thicknessPx}px</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {penConfig.opacity}% {tr('opacity', 'opacidad')}
              </span>
            </p>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => {
            setShowSharePanel((v) => !v);
            setShareMsg(null);
          }}
          className={
            isDesk
              ? `inline-flex h-9 items-center gap-1.5 px-3 text-[14px] font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                  showSharePanel ? 'ink-btn-fill' : 'ink-btn-outline'
                }`
              : `inline-flex h-10 items-center gap-1.5 rounded-md border px-3 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                  showSharePanel
                    ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                    : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A] hover:bg-[#F5F5F5]'
                }`
          }
        >
          <FileDown className="h-3.5 w-3.5" />
          <span>{tr('Export / Import', 'Exportar / Importar')}</span>
        </button>

        <button
          type="button"
          onClick={handleResetToPreset}
          className={
            isDesk
              ? 'ink-btn-outline inline-flex h-9 items-center gap-1.5 px-3 text-[14px] font-medium whitespace-nowrap shrink-0 cursor-pointer'
              : 'inline-flex h-10 items-center gap-1.5 rounded-md border border-[#D4D4D4] bg-[#FFFFFF] px-3 text-xs font-medium text-[#0A0A0A] whitespace-nowrap shrink-0 cursor-pointer hover:bg-[#F5F5F5]'
          }
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>{tr('Reset', 'Restablecer')}</span>
        </button>

        {variant === 'modal' ? (
          <button
            type="button"
            onClick={onClose}
            className={
              isDesk
                ? 'ink-btn-fill inline-flex h-9 items-center gap-1.5 px-3.5 text-[14px] font-semibold whitespace-nowrap shrink-0 cursor-pointer'
                : 'inline-flex h-10 items-center gap-1.5 rounded-md bg-[#0A0A0A] px-4 text-xs font-medium text-[#FFFFFF] whitespace-nowrap shrink-0 cursor-pointer hover:bg-[#262626]'
            }
          >
            <Check className="h-3.5 w-3.5" />
            <span>{tr('Apply & Close', 'Aplicar y cerrar')}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setShowSaveForm((v) => !v)}
            className={
              isDesk
                ? 'ink-btn-fill inline-flex h-9 items-center gap-1.5 px-3.5 text-[14px] font-semibold whitespace-nowrap shrink-0 cursor-pointer'
                : 'inline-flex h-10 items-center gap-1.5 rounded-md bg-[#0A0A0A] px-4 text-xs font-medium text-[#FFFFFF] whitespace-nowrap shrink-0 cursor-pointer hover:bg-[#262626]'
            }
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{tr('Save Brush', 'Guardar pincel')}</span>
          </button>
        )}
      </div>
    </div>
  );

  const sharePanelBlock = showSharePanel ? (
    <div
      className={`${
        isDeskPage
          ? 'paper-sheet relative p-5 sm:p-6'
          : isDesk
            ? 'ink-sketch-box-light bg-[#FDFCF8]/90 p-4'
            : 'border border-[#0A0A0A] bg-[#FAFAFA] p-4'
      } ${variant === 'modal' ? 'mx-4 mt-3 sm:mx-6' : isDeskPage ? '' : 'mb-5'}`}
    >
      {isDeskPage && (
        <div
          aria-hidden="true"
          className="desk-tape pointer-events-none absolute -top-2.5 right-10 h-5 w-16 rotate-[2deg]"
        />
      )}
      <input
        ref={fileInputRef}
        type="file"
        accept=".sumibrush,.sumipack,.json,image/png,image/jpeg,image/webp"
        onChange={handleImportBrushFile}
        className="hidden"
      />

      <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
        {/* Live Scannable QR Preview */}
        <div
          className={`flex shrink-0 flex-col items-center gap-2 p-2.5 ${
            isDesk
              ? 'ink-canvas-frame'
              : 'border border-[#D4D4D4] bg-[#FFFFFF]'
          }`}
        >
          <canvas
            ref={qrCanvasRef}
            width={176}
            height={176}
            className="block h-[132px] w-[132px] sm:h-[148px] sm:w-[148px]"
          />
          <span className="font-mono text-[10px] uppercase tracking-wider text-[#57524C]">
            {tr('Brush QR', 'QR del Pincel')}
          </span>
        </div>

            {/* Export / Import Actions */}
            <div className="flex min-w-0 flex-1 flex-col gap-3">
              <div>
                <span
                  className={
                    isDesk
                      ? 'font-display text-xl font-bold text-[#171513]'
                      : 'text-xs font-semibold text-[#0A0A0A]'
                  }
                >
                  {tr('Export and Import', 'Exportar e Importar')} ({activeBrushName})
                </span>
                <p
                  className={`mt-0.5 ${
                    isDesk ? 'text-[14px] text-[#57524C]' : 'text-[11px] text-[#525252]'
                  }`}
                >
                  {tr(
                    'Download your brush as a native .sumibrush file, as a PNG QR card, create a customized .sumipack, or import a brush file or QR image.',
                    'Descarga tu pincel como archivo .sumibrush nativo, como tarjeta QR en PNG, crea un .sumipack personalizado o importa un archivo o imagen QR.'
                  )}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportBrushFile}
                  className={
                    isDesk
                      ? 'ink-btn-fill inline-flex h-9 items-center gap-1.5 px-3 text-[14px] font-medium whitespace-nowrap cursor-pointer'
                      : 'inline-flex h-9 items-center gap-1.5 rounded bg-[#0A0A0A] px-3 text-xs font-medium text-[#FFFFFF] whitespace-nowrap cursor-pointer hover:bg-[#262626]'
                  }
                >
                  <FileDown className="h-3.5 w-3.5" />
                  <span>{tr('.sumibrush file', 'Archivo .sumibrush')}</span>
                </button>

                <button
                  type="button"
                  onClick={handleDownloadQRCard}
                  className={
                    isDesk
                      ? 'ink-btn-outline inline-flex h-9 items-center gap-1.5 px-3 text-[14px] font-medium whitespace-nowrap cursor-pointer'
                      : 'inline-flex h-9 items-center gap-1.5 rounded border border-[#0A0A0A] bg-[#FFFFFF] px-3 text-xs font-medium text-[#0A0A0A] whitespace-nowrap cursor-pointer hover:bg-[#F5F5F5]'
                  }
                >
                  <QrCode className="h-3.5 w-3.5" />
                  <span>{tr('QR Card (.png)', 'Tarjeta QR (.png)')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowPackBuilder((v) => !v)}
                  className={
                    isDesk
                      ? `inline-flex h-9 items-center gap-1.5 px-3 text-[14px] font-medium whitespace-nowrap cursor-pointer ${
                          showPackBuilder ? 'ink-btn-fill' : 'ink-btn-outline'
                        }`
                      : `inline-flex h-9 items-center gap-1.5 rounded border px-3 text-xs font-medium whitespace-nowrap cursor-pointer ${
                          showPackBuilder
                            ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                            : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A] hover:bg-[#F5F5F5]'
                        }`
                  }
                >
                  <Package className="h-3.5 w-3.5" />
                  <span>
                    {tr('Customize .sumipack', 'Personalizar .sumipack')} ({totalPackBrushCount})
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className={
                    isDesk
                      ? 'ink-btn-outline inline-flex h-9 items-center gap-1.5 px-3 text-[14px] font-medium whitespace-nowrap cursor-pointer'
                      : 'inline-flex h-9 items-center gap-1.5 rounded border border-[#0A0A0A] bg-[#FFFFFF] px-3 text-xs font-medium text-[#0A0A0A] whitespace-nowrap cursor-pointer hover:bg-[#F5F5F5]'
                  }
                >
                  <FileUp className="h-3.5 w-3.5" />
                  <span>{tr('Import file or QR', 'Importar archivo o QR')}</span>
                </button>
              </div>

              {showPackBuilder && (
                <div
                  className={`mt-1 p-3.5 ${
                    isDesk
                      ? 'ink-sketch-box-light bg-[#FAF8F2]/90'
                      : 'border border-[#D4D4D4] bg-[#FFFFFF]'
                  }`}
                >
                  <div
                    className={`mb-3 flex flex-wrap items-center justify-between gap-2 pb-2.5 ${
                      isDesk ? 'border-b border-[#171513]/14' : 'border-b border-[#F0F0F0]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        className="inline-flex h-9 w-9 shrink-0 items-center justify-center border border-[#0A0A0A]/20 text-[#FFFFFF]"
                        style={{ backgroundColor: packAccentColor }}
                      >
                        <PackEmblemIcon emblem={packEmblem} className="h-5 w-5" />
                      </span>
                      <div className="min-w-0">
                        <div
                          className={`truncate font-bold text-[#171513] ${
                            isDesk ? 'text-[15px]' : 'text-xs text-[#0A0A0A]'
                          }`}
                        >
                          {packName.trim() || tr('My Sumi Collection', 'Mi Colección Sumi')}
                        </div>
                        <div
                          className={`truncate ${
                            isDesk ? 'text-[13px] text-[#57524C]' : 'text-[11px] text-[#525252]'
                          }`}
                        >
                          {packAuthor.trim() ? `${packAuthor.trim()} · ` : ''}
                          {totalPackBrushCount}{' '}
                          {totalPackBrushCount === 1
                            ? tr('brush', 'pincel')
                            : tr('brushes', 'pinceles')}{' '}
                          · .sumipack
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={handleExportCustomPack}
                      disabled={totalPackBrushCount === 0}
                      className={
                        isDesk
                          ? `inline-flex h-9 items-center gap-1.5 px-3.5 text-[14px] font-medium whitespace-nowrap ${
                              totalPackBrushCount > 0
                                ? 'ink-btn-fill cursor-pointer'
                                : 'ink-sketch-box-light bg-[#E5E0D4] text-[#737373] cursor-not-allowed'
                            }`
                          : `inline-flex h-9 items-center gap-1.5 rounded px-3 text-xs font-medium whitespace-nowrap ${
                              totalPackBrushCount > 0
                                ? 'bg-[#0A0A0A] text-[#FFFFFF] cursor-pointer hover:bg-[#262626]'
                                : 'bg-[#E5E5E5] text-[#737373] cursor-not-allowed'
                            }`
                      }
                    >
                      <FileDown className="h-3.5 w-3.5" />
                      <span>
                        {tr('Download .sumipack', 'Descargar .sumipack')} ({totalPackBrushCount})
                      </span>
                    </button>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="flex flex-col gap-2">
                      <label className="flex flex-col gap-1">
                        <span
                          className={
                            isDesk
                              ? 'text-[13px] font-medium text-[#57524C]'
                              : 'text-[11px] font-medium text-[#525252]'
                          }
                        >
                          {tr('SumiPack Name', 'Nombre del SumiPack')}
                        </span>
                        <input
                          type="text"
                          value={packName}
                          onChange={(e) => setPackName(e.target.value)}
                          maxLength={36}
                          placeholder={tr('e.g. Ink & Rhythm', 'ej. Tinta y Ritmo')}
                          className={
                            isDesk
                              ? 'border-0 border-b-2 border-[#171513]/35 bg-transparent px-1 py-1.5 text-[15px] text-[#171513] focus:border-[#171513] focus:outline-none'
                              : 'border border-[#D4D4D4] bg-[#FFFFFF] px-2.5 py-1.5 text-xs text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none'
                          }
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <span
                          className={
                            isDesk
                              ? 'text-[13px] font-medium text-[#57524C]'
                              : 'text-[11px] font-medium text-[#525252]'
                          }
                        >
                          {tr('Author / Signature (optional)', 'Autor / Firma (opcional)')}
                        </span>
                        <input
                          type="text"
                          value={packAuthor}
                          onChange={(e) => setPackAuthor(e.target.value)}
                          maxLength={28}
                          placeholder={tr('Your name or studio', 'Tu nombre o estudio')}
                          className={
                            isDesk
                              ? 'border-0 border-b-2 border-[#171513]/35 bg-transparent px-1 py-1.5 text-[15px] text-[#171513] focus:border-[#171513] focus:outline-none'
                              : 'border border-[#D4D4D4] bg-[#FFFFFF] px-2.5 py-1.5 text-xs text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none'
                          }
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <span
                          className={
                            isDesk
                              ? 'text-[13px] font-medium text-[#57524C]'
                              : 'text-[11px] font-medium text-[#525252]'
                          }
                        >
                          {tr('Short description (optional)', 'Descripción breve (opcional)')}
                        </span>
                        <input
                          type="text"
                          value={packDescription}
                          onChange={(e) => setPackDescription(e.target.value)}
                          maxLength={64}
                          placeholder={tr(
                            'e.g. Fast calligraphic pens for rhythm play',
                            'ej. Plumas rápidas de caligrafía para jugar'
                          )}
                          className={
                            isDesk
                              ? 'border-0 border-b-2 border-[#171513]/35 bg-transparent px-1 py-1.5 text-[15px] text-[#171513] focus:border-[#171513] focus:outline-none'
                              : 'border border-[#D4D4D4] bg-[#FFFFFF] px-2.5 py-1.5 text-xs text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none'
                          }
                        />
                      </label>
                    </div>

                    <div className="flex flex-col gap-2.5">
                      <div>
                        <span
                          className={
                            isDesk
                              ? 'mb-1.5 block text-[13px] font-medium text-[#57524C]'
                              : 'mb-1.5 block text-[11px] font-medium text-[#525252]'
                          }
                        >
                          {tr('Pack emblem', 'Emblema del paquete')}
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {PACK_EMBLEM_OPTS.map((em) =>
                            isDesk ? (
                              <InkChoiceButton
                                key={em.id}
                                active={packEmblem === em.id}
                                onClick={() => setPackEmblem(em.id)}
                                title={lang === 'es' ? em.es : em.en}
                                className="inline-flex h-8 items-center gap-1.5 px-2.5 text-[13px]"
                              >
                                <span className="inline-flex items-center gap-1.5">
                                  <PackEmblemIcon emblem={em.id} className="h-3.5 w-3.5" />
                                  <span>{lang === 'es' ? em.es : em.en}</span>
                                </span>
                              </InkChoiceButton>
                            ) : (
                              <button
                                key={em.id}
                                type="button"
                                onClick={() => setPackEmblem(em.id)}
                                title={lang === 'es' ? em.es : em.en}
                                className={`inline-flex h-8 items-center gap-1.5 border px-2 text-[11px] font-medium cursor-pointer ${
                                  packEmblem === em.id
                                    ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                                    : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#525252] hover:text-[#0A0A0A]'
                                }`}
                              >
                                <PackEmblemIcon emblem={em.id} className="h-3.5 w-3.5" />
                                <span>{lang === 'es' ? em.es : em.en}</span>
                              </button>
                            )
                          )}
                        </div>
                      </div>

                      <div>
                        <span
                          className={
                            isDesk
                              ? 'mb-1.5 block text-[13px] font-medium text-[#57524C]'
                              : 'mb-1.5 block text-[11px] font-medium text-[#525252]'
                          }
                        >
                          {tr('Seal accent color', 'Color del sello')}
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {PACK_ACCENT_SWATCHES.map((hex) => (
                            <button
                              key={hex}
                              type="button"
                              aria-label={`${tr('Pack color', 'Color del paquete')} ${hex}`}
                              onClick={() => setPackAccentColor(hex)}
                              className={`h-6 w-6 rounded-full border cursor-pointer ${
                                packAccentColor.toUpperCase() === hex
                                  ? 'border-[#0A0A0A] ring-2 ring-[#0A0A0A] ring-offset-1'
                                  : 'border-[#D4D4D4]'
                              }`}
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                          <label
                            className={`inline-flex cursor-pointer items-center gap-1 px-2 py-1 text-[10px] font-mono text-[#0A0A0A] ${
                              isDesk
                                ? 'ink-sketch-box-light bg-[#FDFCF8]'
                                : 'rounded border border-[#D4D4D4] bg-[#FFFFFF]'
                            }`}
                          >
                            <input
                              type="color"
                              value={packAccentColor}
                              onChange={(e) => setPackAccentColor(e.target.value.toUpperCase())}
                              className="h-3.5 w-3.5 cursor-pointer border-0 bg-transparent p-0"
                            />
                            <span>{packAccentColor}</span>
                          </label>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Brush Selection inside SumiPack */}
                  <div
                    className={`mt-3 pt-2.5 ${
                      isDesk ? 'border-t border-[#171513]/14' : 'border-t border-[#F0F0F0]'
                    }`}
                  >
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={
                          isDesk
                            ? 'text-[13px] font-semibold text-[#171513]'
                            : 'text-[11px] font-semibold text-[#0A0A0A]'
                        }
                      >
                        {tr('Brushes included in pack', 'Pinceles incluidos en el paquete')}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setPackShowPresets((v) => !v)}
                          className={`font-medium underline underline-offset-2 cursor-pointer ${
                            isDesk
                              ? 'text-[13px] text-[#57524C] hover:text-[#171513]'
                              : 'text-[11px] text-[#525252] hover:text-[#0A0A0A]'
                          }`}
                        >
                          {packShowPresets
                            ? tr('Hide presets', 'Ocultar preajustes')
                            : tr('Add presets', 'Añadir preajustes')}
                        </button>
                      </div>
                    </div>

                    <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto">
                      {!activeAlreadyInSelected && (
                        <button
                          type="button"
                          onClick={() => setPackIncludeActive((v) => !v)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[12px] font-medium cursor-pointer ${
                            isDesk
                              ? packIncludeActive
                                ? 'ink-btn-fill'
                                : 'ink-btn-outline'
                              : `border ${
                                  packIncludeActive
                                    ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                                    : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#525252]'
                                }`
                          }`}
                        >
                          <span
                            className="h-2 w-2 rounded-full border border-white/40"
                            style={{ backgroundColor: getPrimaryColorHex(penConfig) }}
                          />
                          <span>
                            {tr('Active:', 'Activo:')} {activeBrushName}
                          </span>
                        </button>
                      )}

                      {customBrushes.map((b) => {
                        const included = !packExcludedCustomIds.includes(b.id);
                        return (
                          <button
                            key={b.id}
                            type="button"
                            onClick={() => toggleCustomInPack(b.id)}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[12px] font-medium cursor-pointer ${
                              isDesk
                                ? included
                                  ? 'ink-btn-fill'
                                  : 'ink-btn-outline'
                                : `border ${
                                    included
                                      ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                                      : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#525252]'
                                  }`
                            }`}
                          >
                            <span
                              className="h-2 w-2 rounded-full border border-white/40"
                              style={{ backgroundColor: getPrimaryColorHex(b.config) }}
                            />
                            <span>{b.name}</span>
                          </button>
                        );
                      })}

                      {packShowPresets &&
                        PEN_PRESETS.map((p) => {
                          const included = packIncludedPresetIds.includes(p.id);
                          return (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => togglePresetInPack(p.id)}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[12px] font-medium cursor-pointer ${
                                isDesk
                                  ? included
                                    ? 'ink-btn-fill'
                                    : 'ink-btn-outline'
                                  : `border ${
                                      included
                                        ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                                        : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#525252]'
                                    }`
                              }`}
                            >
                              <span
                                className="h-2 w-2 rounded-full border border-white/40"
                                style={{ backgroundColor: getPrimaryColorHex(p.config) }}
                              />
                              <span>{localizePresetName(p.id, p.name, lang)}</span>
                            </button>
                          );
                        })}
                    </div>
                  </div>
                </div>
              )}

              {shareMsg && (
                <p
                  className={
                    isDesk
                      ? 'text-[14px] font-medium text-[#171513]'
                      : 'text-xs font-medium text-[#0A0A0A]'
                  }
                >
                  {shareMsg}
                </p>
              )}
            </div>
          </div>
        </div>
  ) : null;

  const previewStripBlock = (
    <div
      className={
        isDeskPage
          ? ''
          : isDesk
            ? 'bg-[#FDFCF8]/60 p-3 sm:p-4 border border-[#171513]/14 [border-radius:4px_6px_4px_5px]'
            : 'border border-[#E5E5E5] bg-[#FFFFFF] p-3 sm:p-4'
      }
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <span
          className={
            isDesk
              ? 'font-display text-2xl leading-none font-bold text-[#171513]'
              : 'text-xs font-semibold text-[#0A0A0A]'
          }
        >
          {tr('Live stroke preview', 'Vista previa del trazo')}
        </span>
        <div className="flex items-center gap-2">
          {penConfig.comboReactive !== 'normal' && (
            <button
              type="button"
              onClick={() => setSimCombo((c) => (c === 0 ? 35 : 0))}
              className={
                isDesk
                  ? `${simCombo > 0 ? 'ink-btn-fill' : 'ink-btn-outline'} px-2.5 py-0.5 font-mono text-[11px] font-medium cursor-pointer`
                  : `border px-2 py-0.5 font-mono text-[10px] font-medium cursor-pointer ${
                      simCombo > 0
                        ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                        : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#525252]'
                    }`
              }
            >
              {tr('Combo:', 'Combo:')} {simCombo}x
            </button>
          )}
          <span className="font-mono text-[11px] tabular-nums text-[#57524C]">
            {localizeTipShape(penConfig.tipShape, lang)} ·{' '}
            {tr('stab.', 'estab.')} {penConfig.stabilizer}/5
          </span>
        </div>
      </div>
      <canvas
        ref={stripCanvasRef}
        className={`block h-20 w-full ${
          isDesk ? 'ink-canvas-frame' : 'border border-[#E5E5E5] bg-[#FFFFFF]'
        }`}
      />
    </div>
  );

  const testPadBlock = (
    <div
      className={
        isDeskPage
          ? ''
          : isDesk
            ? 'bg-[#FDFCF8]/60 p-3 sm:p-4 border border-[#171513]/14 [border-radius:4px_6px_4px_5px]'
            : 'border border-[#E5E5E5] bg-[#FFFFFF] p-3 sm:p-4'
      }
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <span
          className={
            isDesk
              ? 'font-display text-2xl leading-none font-bold text-[#171513]'
              : 'text-xs font-semibold text-[#0A0A0A]'
          }
        >
          {tr('Live test pad', 'Lienzo de prueba')}
        </span>
        <div className="flex flex-wrap items-center gap-2">
          {isDesk ? (
            <div className="inline-flex items-center gap-0.5">
              {(
                [
                  { id: 'liso', en: 'Plain', es: 'Liso' },
                  { id: 'puntos', en: 'Dots', es: 'Puntos' },
                  { id: 'cuadricula', en: 'Grid', es: 'Cuadrícula' },
                ] as const
              ).map((g) => (
                <InkChoiceButton
                  key={g.id}
                  active={padGrid === g.id}
                  onClick={() => setPadGrid(g.id)}
                  className="px-2.5 py-1 text-[14px]"
                >
                  {lang === 'es' ? g.es : g.en}
                </InkChoiceButton>
              ))}
            </div>
          ) : (
            <div className="inline-flex border border-[#D4D4D4] bg-[#FAFAFA] p-0.5">
              {(
                [
                  { id: 'liso', en: 'Plain', es: 'Liso' },
                  { id: 'puntos', en: 'Dots', es: 'Puntos' },
                  { id: 'cuadricula', en: 'Grid', es: 'Cuadrícula' },
                ] as const
              ).map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setPadGrid(g.id)}
                  className={`px-2 py-1 text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                    padGrid === g.id
                      ? 'bg-[#0A0A0A] text-[#FFFFFF]'
                      : 'text-[#525252] hover:text-[#0A0A0A]'
                  }`}
                >
                  {lang === 'es' ? g.es : g.en}
                </button>
              ))}
            </div>
          )}
          <button
            type="button"
            onClick={triggerSampleBurst}
            className={
              isDesk
                ? 'ink-btn-outline px-2.5 py-1 text-[13px] font-medium whitespace-nowrap cursor-pointer'
                : 'rounded border border-[#D4D4D4] bg-[#FFFFFF] px-2.5 py-1 text-[11px] font-medium text-[#0A0A0A] whitespace-nowrap cursor-pointer hover:bg-[#F5F5F5]'
            }
          >
            {tr('Test hit FX', 'Probar efecto')}
          </button>
          <button
            type="button"
            onClick={() => {
              inkEngineRef.current.clear();
              fxEngineRef.current.clear();
            }}
            className={
              isDesk
                ? 'inline-flex items-center px-1.5 py-1 text-[14px] font-medium text-[#57524C] whitespace-nowrap cursor-pointer hover:text-[#171513] hover:underline underline-offset-4'
                : 'rounded border border-[#D4D4D4] bg-[#FFFFFF] px-2.5 py-1 text-[11px] font-medium text-[#0A0A0A] whitespace-nowrap cursor-pointer hover:bg-[#F5F5F5]'
            }
          >
            {tr('Clear', 'Limpiar')}
          </button>
        </div>
      </div>

      <canvas
        ref={testPadRef}
        onPointerDown={(e) => {
          const canvas = testPadRef.current;
          if (!canvas) return;
          canvas.setPointerCapture(e.pointerId);
          const rect = canvas.getBoundingClientRect();
          const x = e.clientX - rect.left;
          const y = e.clientY - rect.top;
          pointerRef.current = { x, y, down: true, visible: true };
          inkEngineRef.current.startStroke(x, y, e.pressure || 0.5);
        }}
        onPointerMove={(e) => {
          const canvas = testPadRef.current;
          if (!canvas) return;
          const rect = canvas.getBoundingClientRect();
          const x = e.clientX - rect.left;
          const y = e.clientY - rect.top;
          pointerRef.current.x = x;
          pointerRef.current.y = y;
          pointerRef.current.visible = true;
          if (pointerRef.current.down) {
            inkEngineRef.current.addPoint(
              x,
              y,
              e.pressure || 0.5,
              performance.now(),
              penRef.current
            );
          }
        }}
        onPointerUp={(e) => {
          const canvas = testPadRef.current;
          if (canvas && canvas.hasPointerCapture(e.pointerId)) {
            canvas.releasePointerCapture(e.pointerId);
          }
          pointerRef.current.down = false;
          inkEngineRef.current.endStroke();
        }}
        onPointerCancel={() => {
          pointerRef.current.down = false;
          inkEngineRef.current.endStroke();
        }}
        onPointerLeave={() => {
          pointerRef.current.visible = false;
          pointerRef.current.down = false;
          inkEngineRef.current.endStroke();
        }}
        className={`ink-canvas block h-44 sm:h-52 w-full ${
          isDesk ? 'ink-canvas-frame' : 'border border-[#D4D4D4] bg-[#FFFFFF]'
        }`}
      />
    </div>
  );

  const presetsBlock = (
    <div
      className={
        isDeskPage
          ? ''
          : isDesk
            ? 'bg-[#FDFCF8]/60 p-3 sm:p-4 border border-[#171513]/14 [border-radius:4px_6px_4px_5px]'
            : 'border border-[#E5E5E5] bg-[#FFFFFF] p-3 sm:p-4'
      }
    >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <span
                className={
                  isDesk
                    ? 'font-display text-xl font-bold text-[#171513]'
                    : 'text-xs font-semibold text-[#0A0A0A]'
                }
              >
                {tr('Preset & custom brushes', 'Preajustes y pinceles propios')} ({allPresets.length})
              </span>
              {variant === 'modal' && (
                <button
                  type="button"
                  onClick={() => setShowSaveForm((v) => !v)}
                  className={
                    isDesk
                      ? 'ink-btn-outline inline-flex items-center gap-1 px-2.5 py-1 text-[13px] font-medium whitespace-nowrap cursor-pointer'
                      : 'inline-flex items-center gap-1 rounded border border-[#D4D4D4] bg-[#FFFFFF] px-2.5 py-1 text-[11px] font-medium text-[#0A0A0A] whitespace-nowrap cursor-pointer hover:bg-[#F5F5F5]'
                  }
                >
                  <Plus className="h-3 w-3" />
                  <span>{tr('Save current', 'Guardar actual')}</span>
                </button>
              )}
            </div>

            {showSaveForm && (
              <div
                className={`mb-3 flex items-center gap-2 p-2.5 ${
                  isDesk
                    ? 'ink-sketch-box-light bg-[#FAF8F2]'
                    : 'border border-[#0A0A0A] bg-[#FAFAFA]'
                }`}
              >
                <input
                  type="text"
                  value={newBrushName}
                  onChange={(e) => setNewBrushName(e.target.value)}
                  placeholder={tr(
                    'Brush name (e.g. Fine Calligraphy)',
                    'Nombre del pincel (ej. Caligrafía Fina)'
                  )}
                  maxLength={32}
                  className={
                    isDesk
                      ? 'min-w-0 flex-1 border-0 border-b-2 border-[#171513]/35 bg-transparent px-1 py-1.5 text-[15px] text-[#171513] focus:border-[#171513] focus:outline-none'
                      : 'min-w-0 flex-1 border border-[#D4D4D4] bg-[#FFFFFF] px-2.5 py-1.5 text-xs text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none'
                  }
                />
                <button
                  type="button"
                  onClick={handleSaveCustomBrush}
                  className={
                    isDesk
                      ? 'ink-btn-fill px-3 py-1.5 text-[14px] font-medium whitespace-nowrap cursor-pointer'
                      : 'rounded bg-[#0A0A0A] px-3 py-1.5 text-xs font-medium text-[#FFFFFF] whitespace-nowrap cursor-pointer hover:bg-[#262626]'
                  }
                >
                  {tr('Save', 'Guardar')}
                </button>
                <button
                  type="button"
                  onClick={() => setShowSaveForm(false)}
                  aria-label={tr('Cancel', 'Cancelar')}
                  className={
                    isDesk
                      ? 'ink-btn-outline p-1.5 text-[#57524C] cursor-pointer hover:text-[#171513]'
                      : 'rounded border border-[#D4D4D4] bg-[#FFFFFF] p-1.5 text-[#525252] cursor-pointer hover:text-[#0A0A0A]'
                  }
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            <div
              className={`grid gap-x-4 overflow-y-auto pr-1.5 sm:grid-cols-2 ${
                isDeskPage ? 'max-h-[360px] gap-y-0.5' : 'max-h-64 gap-y-2'
              }`}
            >
              {PEN_PRESETS.map((preset) => {
                const selected = penConfig.presetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onChangePenConfig({ ...preset.config })}
                    className={
                      isDesk
                        ? `flex items-center justify-between gap-2.5 border-b border-[#171513]/10 px-2 py-2.5 text-left cursor-pointer transition-colors ${
                            selected
                              ? 'bg-[#171513]/[0.055]'
                              : 'hover:bg-[#171513]/[0.03]'
                          }`
                        : `flex items-center justify-between gap-2 border p-2 text-left cursor-pointer transition-colors ${
                            selected
                              ? 'border-[#0A0A0A] bg-[#F7F7F7]'
                              : 'border-[#E5E5E5] bg-[#FFFFFF] hover:border-[#A3A3A3]'
                          }`
                    }
                  >
                    <div className="min-w-0 flex-1">
                      <div className="inline-block max-w-full">
                        <div
                          className={`truncate font-semibold ${
                            isDesk ? 'text-[16px] leading-tight text-[#171513]' : 'text-xs text-[#0A0A0A]'
                          }`}
                        >
                          {localizePresetName(preset.id, preset.name, lang)}
                        </div>
                        {isDesk && selected && (
                          <InkBrushUnderline className="mt-0.5 h-1 w-full text-[#171513] opacity-85" />
                        )}
                      </div>
                      <div
                        className={`truncate ${
                          isDesk ? 'text-[12px] text-[#57524C]' : 'text-[10px] text-[#525252]'
                        }`}
                      >
                        {preset.config.thicknessPx}px ·{' '}
                        {localizeTipShape(preset.config.tipShape, lang)}
                      </div>
                    </div>
                    <PresetMiniPreview config={preset.config} isDesk={isDesk} />
                  </button>
                );
              })}

              {customBrushes.map((preset) => {
                const selected = penConfig.presetId === preset.id;
                return (
                  <div
                    key={preset.id}
                    className={
                      isDesk
                        ? `flex items-center justify-between gap-1.5 border-b border-[#171513]/10 px-2 py-2.5 transition-colors ${
                            selected
                              ? 'bg-[#171513]/[0.055]'
                              : 'hover:bg-[#171513]/[0.03]'
                          }`
                        : `flex items-center justify-between gap-1.5 border p-2 transition-colors ${
                            selected
                              ? 'border-[#0A0A0A] bg-[#F7F7F7]'
                              : 'border-[#E5E5E5] bg-[#FFFFFF] hover:border-[#A3A3A3]'
                          }`
                    }
                  >
                    <button
                      type="button"
                      onClick={() => onChangePenConfig({ ...preset.config })}
                      className="flex min-w-0 flex-1 items-center justify-between gap-2 text-left cursor-pointer"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="inline-block max-w-full">
                          <div
                            className={`truncate font-semibold ${
                              isDesk ? 'text-[16px] leading-tight text-[#171513]' : 'text-xs text-[#0A0A0A]'
                            }`}
                          >
                            {preset.name}
                          </div>
                          {isDesk && selected && (
                            <InkBrushUnderline className="mt-0.5 h-1 w-full text-[#171513] opacity-85" />
                          )}
                        </div>
                        <div
                          className={`truncate ${
                            isDesk ? 'text-[12px] text-[#57524C]' : 'text-[10px] text-[#525252]'
                          }`}
                        >
                          {tr('Custom', 'Propio')} · {preset.config.thicknessPx}px
                        </div>
                      </div>
                      <PresetMiniPreview config={preset.config} isDesk={isDesk} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteCustomBrush(preset.id)}
                      title={tr('Delete custom brush', 'Eliminar pincel propio')}
                      className="p-1 text-[#737373] cursor-pointer hover:text-[#171513]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
    </div>
  );

  const parametersBlock = (
    <div
      className={
        isDeskPage
          ? 'flex flex-col'
          : isDesk
            ? 'flex flex-col border border-[#171513]/14 bg-[#FDFCF8]/60 [border-radius:4px_6px_4px_5px]'
            : 'flex flex-col border border-[#E5E5E5] bg-[#FFFFFF]'
      }
    >
      {isDesk ? (
        <div className={isDeskPage ? 'pb-1' : 'px-3 pt-3 sm:px-4'}>
          <div className="no-scrollbar flex flex-wrap items-center gap-1.5 overflow-x-auto pb-2.5">
            {(
              [
                { id: 'basico', en: 'Basic', es: 'Básico' },
                { id: 'dinamica', en: 'Dynamics', es: 'Dinámica' },
                { id: 'textura', en: 'Texture', es: 'Textura' },
                { id: 'efectos', en: 'Effects', es: 'Efectos' },
                { id: 'juego', en: 'Gameplay', es: 'Juego' },
              ] as const
            ).map((tab) => (
              <InkChoiceButton
                key={tab.id}
                active={activeTab === tab.id}
                onClick={() => setActiveTab(tab.id)}
                className="px-3.5 py-1.5 text-[16px]"
              >
                {lang === 'es' ? tab.es : tab.en}
              </InkChoiceButton>
            ))}
          </div>
          <InkStrokeRule />
        </div>
      ) : (
        <div className="no-scrollbar flex overflow-x-auto border-b border-[#E5E5E5] bg-[#FAFAFA] p-1 sm:grid sm:grid-cols-5">
          {(
            [
              { id: 'basico', en: 'Basic', es: 'Básico' },
              { id: 'dinamica', en: 'Dynamics', es: 'Dinámica' },
              { id: 'textura', en: 'Texture', es: 'Textura' },
              { id: 'efectos', en: 'Effects', es: 'Efectos' },
              { id: 'juego', en: 'Gameplay', es: 'Juego' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[42px] min-w-[76px] flex-1 px-3 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                activeTab === tab.id
                  ? 'bg-[#0A0A0A] text-[#FFFFFF]'
                  : 'text-[#525252] hover:text-[#0A0A0A]'
              }`}
            >
              {lang === 'es' ? tab.es : tab.en}
            </button>
          ))}
        </div>
      )}

      <div
        className={`${isDeskPage ? 'pt-2' : 'p-4 sm:p-5'} ${
          isDesk ? 'divide-y divide-[#171513]/10' : 'divide-y divide-[#F0F0F0]'
        }`}
      >
        {activeTab === 'basico' && (
          <>
            <div className="py-2.5">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span
                  className={
                    isDesk
                      ? 'text-[15px] font-medium text-[#171513]'
                      : 'text-xs font-medium text-[#0A0A0A]'
                  }
                >
                  {tr('Pen color', 'Color de tinta')}
                </span>
                <span className="font-mono text-[11px] uppercase text-[#57524C]">
                  {getPrimaryColorHex(penConfig)}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {PEN_COLOR_PALETTE.map((pig) => {
                  const active =
                    penConfig.inkPigment === pig.id ||
                    (penConfig.inkPigment === 'personalizado' &&
                      penConfig.customColor.toUpperCase() === pig.hex.toUpperCase());
                  return (
                    <button
                      key={pig.id}
                      type="button"
                      title={pig.label}
                      aria-label={pig.label}
                      onClick={() =>
                        updatePen({ inkPigment: pig.id, customColor: pig.hex })
                      }
                      className={`relative h-7 w-7 rounded-full border transition-transform cursor-pointer ${
                        active
                          ? 'scale-110 border-[#171513] ring-2 ring-[#171513] ring-offset-2 ring-offset-[#FAF8F2]'
                          : 'border-[#171513]/25 hover:scale-105'
                      }`}
                      style={{ backgroundColor: pig.hex }}
                    />
                  );
                })}

                <label
                  title={tr('Choose custom color', 'Elegir color personalizado')}
                  className={`inline-flex h-8 cursor-pointer items-center gap-1.5 px-2.5 font-medium whitespace-nowrap ${
                    isDesk
                      ? `text-[14px] ${
                          penConfig.inkPigment === 'personalizado'
                            ? 'ink-btn-fill'
                            : 'ink-btn-outline'
                        }`
                      : `rounded-full border text-[11px] ${
                          penConfig.inkPigment === 'personalizado'
                            ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                            : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A] hover:bg-[#F5F5F5]'
                        }`
                  }`}
                >
                  <input
                    type="color"
                    value={getPrimaryColorHex(penConfig)}
                    onChange={(e) =>
                      updatePen({
                        inkPigment: 'personalizado',
                        customColor: e.target.value.toUpperCase(),
                      })
                    }
                    className="h-4 w-4 cursor-pointer border-0 bg-transparent p-0"
                  />
                  <span>{tr('Custom', 'Personalizado')}</span>
                </label>
              </div>
            </div>

                <div className="py-2.5">
                  <span
                    className={`mb-2 block font-medium ${
                      isDesk ? 'text-[15px] text-[#171513]' : 'text-xs text-[#0A0A0A]'
                    }`}
                  >
                    {tr('Stroke color mode', 'Modo de color del trazo')}
                  </span>
                  <OptionGroup
                    options={COLOR_MODE_OPTS}
                    value={penConfig.colorMode}
                    onSelect={(v) => updatePen({ colorMode: v })}
                    isDesk={isDesk}
                    classicGridClass="grid grid-cols-3 gap-0.5"
                    lang={lang}
                  />

                  {(penConfig.colorMode === 'degradado' ||
                    penConfig.colorMode === 'bicolor' ||
                    penConfig.colorMode === 'velocidad' ||
                    penConfig.colorMode === 'presion' ||
                    penConfig.colorMode === 'angulo') && (
                    <div
                      className={`mt-2.5 flex flex-wrap items-center justify-between gap-2 px-3 py-2 ${
                        isDesk
                          ? 'ink-sketch-box-light bg-[#FAF8F2]'
                          : 'border border-[#E5E5E5] bg-[#FAFAFA]'
                      }`}
                    >
                      <span
                        className={
                          isDesk
                            ? 'text-[14px] font-medium text-[#171513]'
                            : 'text-xs font-medium text-[#0A0A0A]'
                        }
                      >
                        {tr('Secondary color', 'Color secundario')} (
                        {penConfig.colorMode === 'degradado'
                          ? tr('end', 'final')
                          : penConfig.colorMode === 'velocidad'
                            ? tr('fast strokes', 'trazos rápidos')
                            : penConfig.colorMode === 'presion'
                              ? tr('heavy pressure', 'alta presión')
                              : penConfig.colorMode === 'angulo'
                                ? tr('angled strokes', 'según dirección')
                                : tr('alternated', 'alternado')}
                        )
                      </span>
                      <div className="flex items-center gap-1.5">
                        {['#DC2626', '#D97706', '#059669', '#0284C7', '#7C3AED', '#FFFFFF'].map(
                          (hex) => (
                            <button
                              key={hex}
                              type="button"
                              aria-label={`${tr('Secondary color', 'Color secundario')} ${hex}`}
                              onClick={() => updatePen({ secondaryColor: hex })}
                              className={`h-6 w-6 rounded-full border cursor-pointer ${
                                penConfig.secondaryColor.toUpperCase() === hex
                                  ? isDesk
                                    ? 'border-[#171513] ring-2 ring-[#171513] ring-offset-2 ring-offset-[#FAF8F2]'
                                    : 'border-[#0A0A0A] ring-2 ring-[#0A0A0A] ring-offset-1'
                                  : isDesk
                                    ? 'border-[#171513]/25'
                                    : 'border-[#D4D4D4]'
                              }`}
                              style={{ backgroundColor: hex }}
                            />
                          )
                        )}
                        <label
                          className={`inline-flex cursor-pointer items-center gap-1 px-2 py-1 text-[11px] font-mono ${
                            isDesk
                              ? 'ink-sketch-box-light bg-[#FDFCF8] text-[#171513]'
                              : 'rounded border border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A]'
                          }`}
                        >
                          <input
                            type="color"
                            value={penConfig.secondaryColor}
                            onChange={(e) =>
                              updatePen({ secondaryColor: e.target.value.toUpperCase() })
                            }
                            className="h-4 w-4 cursor-pointer border-0 bg-transparent p-0"
                          />
                          <span>{penConfig.secondaryColor}</span>
                        </label>
                      </div>
                    </div>
                  )}
                </div>

                <div className="py-2.5">
                  <span
                    className={`mb-2 block font-medium ${
                      isDesk ? 'text-[15px] text-[#171513]' : 'text-xs text-[#0A0A0A]'
                    }`}
                  >
                    {tr('End cap style (Cap)', 'Remate del trazo (Punta)')}
                  </span>
                  <OptionGroup
                    options={CAP_STYLE_OPTS}
                    value={penConfig.capStyle}
                    onSelect={(v) => updatePen({ capStyle: v })}
                    isDesk={isDesk}
                    classicGridClass="grid grid-cols-2"
                    lang={lang}
                  />
                </div>

                <SliderRow
                  isDesk={isDesk}
                  label={tr('Brush thickness', 'Grosor del pincel')}
                  valueLabel={`${penConfig.thicknessPx} px`}
                  value={penConfig.thicknessPx}
                  min={2}
                  max={36}
                  step={0.5}
                  onChange={(v) => updatePen({ thicknessPx: v })}
                />
                <SliderRow
                  isDesk={isDesk}
                  label={tr('General opacity', 'Opacidad general')}
                  valueLabel={`${penConfig.opacity}%`}
                  value={penConfig.opacity}
                  min={10}
                  max={100}
                  onChange={(v) => updatePen({ opacity: v })}
                />
                <SliderRow
                  isDesk={isDesk}
                  label={tr('Ink flow', 'Flujo de tinta')}
                  valueLabel={`${penConfig.flow}%`}
                  value={penConfig.flow}
                  min={15}
                  max={100}
                  onChange={(v) => updatePen({ flow: v })}
                />
                <SliderRow
                  isDesk={isDesk}
                  label={tr('Darkness / Value', 'Intensidad / Tono')}
                  valueLabel={`${penConfig.inkDarkness}%`}
                  value={penConfig.inkDarkness}
                  min={20}
                  max={100}
                  onChange={(v) => updatePen({ inkDarkness: v })}
                />
                <SliderRow
                  isDesk={isDesk}
                  label={tr('Stamp spacing', 'Espaciado de sello')}
                  valueLabel={`${penConfig.spacing}%`}
                  value={penConfig.spacing}
                  min={4}
                  max={120}
                  onChange={(v) => updatePen({ spacing: v })}
                />
                <SliderRow
                  isDesk={isDesk}
                  label={tr('Stabilizer', 'Estabilizador')}
                  valueLabel={`${penConfig.stabilizer}/5`}
                  value={penConfig.stabilizer}
                  min={0}
                  max={5}
                  onChange={(v) => updatePen({ stabilizer: v })}
                />
                <SliderRow
                  isDesk={isDesk}
                  label={tr('Pigment hue jitter', 'Variación de matiz (Color)')}
                  valueLabel={`${penConfig.hueJitter}%`}
                  value={penConfig.hueJitter}
                  min={0}
                  max={100}
                  hint={tr(
                    'Adds subtle per-dab color shift like colored pencils or oil pastels.',
                    'Añade ligera variación de tono como lápices de color o pasteles.'
                  )}
                  onChange={(v) => updatePen({ hueJitter: v })}
                />
              </>
            )}

            {activeTab === 'dinamica' && (
              <>
                <div className="py-2.5">
                  <span
                    className={`mb-2 block font-medium ${
                      isDesk ? 'text-[15px] text-[#171513]' : 'text-xs text-[#0A0A0A]'
                    }`}
                  >
                    {tr('Response curve (Pressure / Velocity)', 'Curva de respuesta (Presión / Velocidad)')}
                  </span>
                  <OptionGroup
                    options={CURVE_OPTS}
                    value={penConfig.pressureCurve}
                    onSelect={(v) => updatePen({ pressureCurve: v })}
                    isDesk={isDesk}
                    classicGridClass="grid grid-cols-4"
                    lang={lang}
                  />
                </div>

                <SliderRow
                  isDesk={isDesk}
                  label={tr('Entry taper', 'Afinado inicial')}
                  valueLabel={`${penConfig.taperStart}%`}
                  value={penConfig.taperStart}
                  min={0}
                  max={100}
                  onChange={(v) => updatePen({ taperStart: v })}
                />
                <SliderRow
                  isDesk={isDesk}
                  label={tr('Exit taper', 'Afinado final')}
                  valueLabel={`${penConfig.taperEnd}%`}
                  value={penConfig.taperEnd}
                  min={0}
                  max={100}
                  onChange={(v) => updatePen({ taperEnd: v })}
                />
                <SliderRow
                  isDesk={isDesk}
                  label={tr('Ink pool at start', 'Gota de tinta inicial')}
                  valueLabel={`${penConfig.startDrop}%`}
                  value={penConfig.startDrop}
                  min={0}
                  max={100}
                  hint={tr(
                    'Deposits a weighted ink blot where each stroke starts.',
                    'Deposita una gota cargada de tinta al iniciar cada trazo.'
                  )}
                  onChange={(v) => updatePen({ startDrop: v })}
                />
                <SliderRow
                  isDesk={isDesk}
                  label={tr('Flick whiskers at end', 'Fibras al final del trazo')}
                  valueLabel={`${penConfig.tailFlick}%`}
                  value={penConfig.tailFlick}
                  min={0}
                  max={100}
                  hint={tr(
                    'Adds crisp dry-brush hair streaks fanning off stroke endings.',
                    'Añade finas cerdas secas saliendo del final del trazo.'
                  )}
                  onChange={(v) => updatePen({ tailFlick: v })}
                />
                <SliderRow
                  isDesk={isDesk}
                  label={tr('Velocity width modifier', 'Modificador de grosor por velocidad')}
                  valueLabel={`${penConfig.velocityWidth > 0 ? `+${penConfig.velocityWidth}` : penConfig.velocityWidth}%`}
                  value={penConfig.velocityWidth}
                  min={-100}
                  max={100}
                  hint={tr(
                    'Negative: thinner when fast (brush). Positive: thicker when fast.',
                    'Negativo: más fino al acelerar (pincel). Positivo: más grueso al acelerar.'
                  )}
                  onChange={(v) => updatePen({ velocityWidth: v })}
                />
                <SliderRow
                  isDesk={isDesk}
                  label={tr('Velocity opacity fade', 'Desvanecido por velocidad')}
                  valueLabel={`${penConfig.velocityOpacity}%`}
                  value={penConfig.velocityOpacity}
                  min={0}
                  max={100}
                  onChange={(v) => updatePen({ velocityOpacity: v })}
                />
                <SliderRow
                  isDesk={isDesk}
                  label={tr('Pressure sensitivity (stylus)', 'Sensibilidad a la presión (lápiz)')}
                  valueLabel={`${penConfig.pressureSensitivity}%`}
                  value={penConfig.pressureSensitivity}
                  min={0}
                  max={100}
                  onChange={(v) => updatePen({ pressureSensitivity: v })}
                />

                <div className="py-2.5">
                  <span
                    className={`mb-2 block font-medium ${
                      isDesk ? 'text-[15px] text-[#171513]' : 'text-xs text-[#0A0A0A]'
                    }`}
                  >
                    {tr('Nib angle mode', 'Modo del ángulo de punta')}
                  </span>
                  <OptionGroup
                    options={ANGLE_MODE_OPTS}
                    value={penConfig.angleMode}
                    onSelect={(v) => updatePen({ angleMode: v })}
                    isDesk={isDesk}
                    classicGridClass="grid grid-cols-3"
                    lang={lang}
                  />
                </div>

                <SliderRow
                  isDesk={isDesk}
                  label={tr('Base nib angle', 'Ángulo base de la punta')}
                  valueLabel={`${penConfig.nibAngleDeg}°`}
                  value={penConfig.nibAngleDeg}
                  min={0}
                  max={180}
                  onChange={(v) => updatePen({ nibAngleDeg: v })}
                />
                <SliderRow
                  isDesk={isDesk}
                  label={tr('Angle jitter', 'Variación de ángulo')}
                  valueLabel={`${penConfig.angleJitter}%`}
                  value={penConfig.angleJitter}
                  min={0}
                  max={100}
                  onChange={(v) => updatePen({ angleJitter: v })}
                />
                <SliderRow
                  isDesk={isDesk}
                  label={tr('Roundness / Flatness', 'Redondez / Aplanado')}
                  valueLabel={`${penConfig.nibRoundness}%`}
                  value={penConfig.nibRoundness}
                  min={15}
                  max={100}
                  onChange={(v) => updatePen({ nibRoundness: v })}
                />
              </>
            )}

            {activeTab === 'textura' && (
              <>
                <div className="py-2.5">
                  <span
                    className={`mb-2 block font-medium ${
                      isDesk ? 'text-[15px] text-[#171513]' : 'text-xs text-[#0A0A0A]'
                    }`}
                  >
                    {tr('Tip shape (12 types)', 'Forma de punta (12 tipos)')}
                  </span>
                  <OptionGroup
                    options={TIP_SHAPES}
                    value={penConfig.tipShape}
                    onSelect={(v) => updatePen({ tipShape: v })}
                    isDesk={isDesk}
                    classicGridClass="grid grid-cols-3 sm:grid-cols-4 gap-0.5"
                    lang={lang}
                  />
                </div>

                <div className="py-2.5">
                  <span
                    className={`mb-2 block font-medium ${
                      isDesk ? 'text-[15px] text-[#171513]' : 'text-xs text-[#0A0A0A]'
                    }`}
                  >
                    {tr('Dry media / Pencil tooth', 'Medio seco / Grano de lápiz')}
                  </span>
                  <OptionGroup
                    options={DRY_MEDIA_OPTS}
                    value={penConfig.dryMedia}
                    onSelect={(v) => updatePen({ dryMedia: v })}
                    isDesk={isDesk}
                    classicGridClass="grid grid-cols-4 gap-0.5"
                    lang={lang}
                  />
                </div>

                <SliderRow
                  isDesk={isDesk}
                  label={tr('Paper tooth scale', 'Escala del grano / rayado')}
                  valueLabel={`${penConfig.toothScale}%`}
                  value={penConfig.toothScale}
                  min={50}
                  max={200}
                  step={5}
                  onChange={(v) => updatePen({ toothScale: v })}
                />

                <div className="py-2.5">
                  <span
                    className={`mb-2 block font-medium ${
                      isDesk ? 'text-[15px] text-[#171513]' : 'text-xs text-[#0A0A0A]'
                    }`}
                  >
                    {tr('Paper texture / Manga halftone', 'Textura de papel / Trama manga')}
                  </span>
                  <OptionGroup
                    options={PAPER_TEXTURE_OPTS}
                    value={penConfig.paperTexture}
                    onSelect={(v) => updatePen({ paperTexture: v })}
                    isDesk={isDesk}
                    classicGridClass="grid grid-cols-5"
                    lang={lang}
                  />
                </div>

                <SliderRow
                  isDesk={isDesk}
                  label={tr('Texture strength', 'Intensidad de textura')}
                  valueLabel={`${penConfig.textureStrength}%`}
                  value={penConfig.textureStrength}
                  min={0}
                  max={100}
                  onChange={(v) => updatePen({ textureStrength: v })}
                />
                <SliderRow
                  isDesk={isDesk}
                  label={tr('Bristles / Grain', 'Cerdas / Grano')}
                  valueLabel={`${penConfig.bristleGrain}%`}
                  value={penConfig.bristleGrain}
                  min={0}
                  max={100}
                  onChange={(v) => updatePen({ bristleGrain: v })}
                />
                <SliderRow
                  isDesk={isDesk}
                  label={tr('Position scatter (Jitter)', 'Dispersión de posición')}
                  valueLabel={`${penConfig.scatterPx} px`}
                  value={penConfig.scatterPx}
                  min={0}
                  max={24}
                  step={0.5}
                  onChange={(v) => updatePen({ scatterPx: v })}
                />
                <SliderRow
                  isDesk={isDesk}
                  label={tr('Size variation (Jitter)', 'Variación de tamaño')}
                  valueLabel={`${penConfig.sizeJitter}%`}
                  value={penConfig.sizeJitter}
                  min={0}
                  max={100}
                  onChange={(v) => updatePen({ sizeJitter: v })}
                />
                <SliderRow
                  isDesk={isDesk}
                  label={tr('Opacity variation (Jitter)', 'Variación de opacidad')}
                  valueLabel={`${penConfig.opacityJitter}%`}
                  value={penConfig.opacityJitter}
                  min={0}
                  max={100}
                  onChange={(v) => updatePen({ opacityJitter: v })}
                />
                <SliderRow
                  isDesk={isDesk}
                  label={tr('Edge softness (Blur)', 'Suavizado de bordes')}
                  valueLabel={`${penConfig.edgeSoftness}%`}
                  value={penConfig.edgeSoftness}
                  min={0}
                  max={100}
                  onChange={(v) => updatePen({ edgeSoftness: v })}
                />
                <SliderRow
                  isDesk={isDesk}
                  label={tr('Paper bleed (Ink soak)', 'Sangrado en papel (Absorción)')}
                  valueLabel={`${penConfig.paperBleed}%`}
                  value={penConfig.paperBleed}
                  min={0}
                  max={100}
                  hint={tr(
                    'Soft radial ink absorption into cotton paper fibers.',
                    'Absorción radial suave de la tinta en las fibras del papel.'
                  )}
                  onChange={(v) => updatePen({ paperBleed: v })}
                />
                <SliderRow
                  isDesk={isDesk}
                  label={tr('Wet edge pooling', 'Borde húmedo (Acumulación)')}
                  valueLabel={`${penConfig.wetEdge}%`}
                  value={penConfig.wetEdge}
                  min={0}
                  max={100}
                  hint={tr(
                    'Darkens the outer rim of strokes like drying watercolor ink.',
                    'Oscurece el contorno del trazo como acuarela o tinta al secar.'
                  )}
                  onChange={(v) => updatePen({ wetEdge: v })}
                />
              </>
            )}

            {activeTab === 'efectos' && (
              <>
                <div className="py-2.5">
                  <span
                    className={`mb-2 block font-medium ${
                      isDesk ? 'text-[15px] text-[#171513]' : 'text-xs text-[#0A0A0A]'
                    }`}
                  >
                    {tr('Line pattern (Dashing)', 'Patrón de línea (Guiones)')}
                  </span>
                  <OptionGroup
                    options={DASH_MODE_OPTS}
                    value={penConfig.dashMode}
                    onSelect={(v) => updatePen({ dashMode: v })}
                    isDesk={isDesk}
                    classicGridClass="grid grid-cols-4"
                    lang={lang}
                  />
                </div>

                <div className="py-2.5">
                  <span
                    className={`mb-2 block font-medium ${
                      isDesk ? 'text-[15px] text-[#171513]' : 'text-xs text-[#0A0A0A]'
                    }`}
                  >
                    {tr('Simultaneous parallel lines', 'Líneas paralelas simultáneas')}
                  </span>
                  <OptionGroup
                    options={PARALLEL_OPTS}
                    value={penConfig.parallelLines}
                    onSelect={(v) => updatePen({ parallelLines: v })}
                    isDesk={isDesk}
                    classicGridClass="grid grid-cols-3"
                    lang={lang}
                  />
                </div>

                <SliderRow
                  isDesk={isDesk}
                  label={tr('Parallel line gap', 'Separación entre líneas paralelas')}
                  valueLabel={`${penConfig.parallelGapPx} px`}
                  value={penConfig.parallelGapPx}
                  min={2}
                  max={18}
                  step={0.5}
                  onChange={(v) => updatePen({ parallelGapPx: v })}
                />

                <div className="py-2.5">
                  <span
                    className={`mb-2 block font-medium ${
                      isDesk ? 'text-[15px] text-[#171513]' : 'text-xs text-[#0A0A0A]'
                    }`}
                  >
                    {tr('Stroke outline / border', 'Contorno / borde del trazo')}
                  </span>
                  <OptionGroup
                    options={OUTLINE_MODE_OPTS}
                    value={penConfig.outlineMode}
                    onSelect={(v) => updatePen({ outlineMode: v })}
                    isDesk={isDesk}
                    classicGridClass="grid grid-cols-3"
                    lang={lang}
                  />
                </div>

                <SliderRow
                  isDesk={isDesk}
                  label={tr('Outline / halo width', 'Ancho del contorno / halo')}
                  valueLabel={`${penConfig.outlineWidthPx} px`}
                  value={penConfig.outlineWidthPx}
                  min={1}
                  max={8}
                  step={0.5}
                  onChange={(v) => updatePen({ outlineWidthPx: v })}
                />

                <SliderRow
                  isDesk={isDesk}
                  label={tr('Drop shadow offset (Relief)', 'Desplazamiento de sombra (Relieve)')}
                  valueLabel={`${penConfig.shadowOffsetPx} px`}
                  value={penConfig.shadowOffsetPx}
                  min={0}
                  max={12}
                  step={0.5}
                  onChange={(v) =>
                    updatePen({
                      shadowOffsetPx: v,
                      shadowOpacity:
                        v > 0 && penConfig.shadowOpacity === 0 ? 30 : penConfig.shadowOpacity,
                    })
                  }
                />

                <SliderRow
                  isDesk={isDesk}
                  label={tr('Shadow opacity', 'Opacidad de la sombra')}
                  valueLabel={`${penConfig.shadowOpacity}%`}
                  value={penConfig.shadowOpacity}
                  min={0}
                  max={80}
                  onChange={(v) => updatePen({ shadowOpacity: v })}
                />

                <SliderRow
                  isDesk={isDesk}
                  label={tr('Sparkle / shimmer trail', 'Estela de destellos')}
                  valueLabel={`${penConfig.sparkleTrail}%`}
                  value={penConfig.sparkleTrail}
                  min={0}
                  max={100}
                  onChange={(v) => updatePen({ sparkleTrail: v })}
                />

                <div className="py-2.5">
                  <span
                    className={`mb-2 block font-medium ${
                      isDesk ? 'text-[15px] text-[#171513]' : 'text-xs text-[#0A0A0A]'
                    }`}
                  >
                    {tr('Sparkle shape', 'Forma del destello')}
                  </span>
                  <OptionGroup
                    options={SPARKLE_SHAPE_OPTS}
                    value={penConfig.sparkleShape}
                    onSelect={(v) => updatePen({ sparkleShape: v })}
                    isDesk={isDesk}
                    classicGridClass="grid grid-cols-4"
                    lang={lang}
                  />
                </div>

                <SliderRow
                  isDesk={isDesk}
                  label={tr('Ink splatter on swipe', 'Salpicadura al trazar')}
                  valueLabel={`${penConfig.splatter}%`}
                  value={penConfig.splatter}
                  min={0}
                  max={100}
                  onChange={(v) => updatePen({ splatter: v })}
                />

                <div className="py-2.5">
                  <span
                    className={`mb-2 block font-medium ${
                      isDesk ? 'text-[15px] text-[#171513]' : 'text-xs text-[#0A0A0A]'
                    }`}
                  >
                    {tr('Ink blend mode', 'Modo de fusión de tinta')}
                  </span>
                  <OptionGroup
                    options={BLEND_MODE_OPTS}
                    value={penConfig.blendMode}
                    onSelect={(v) => updatePen({ blendMode: v })}
                    isDesk={isDesk}
                    classicGridClass="grid grid-cols-3"
                    lang={lang}
                  />
                </div>

                <SliderRow
                  isDesk={isDesk}
                  label={tr('Echo ghost ribbon', 'Cinta eco secundaria')}
                  valueLabel={`${penConfig.echoTrail}%`}
                  value={penConfig.echoTrail}
                  min={0}
                  max={100}
                  hint={tr(
                    'Adds a subtle secondary ink ribbon shifted behind the main stroke.',
                    'Añade una cinta secundaria sutil desplazada detrás del trazo principal.'
                  )}
                  onChange={(v) => updatePen({ echoTrail: v })}
                />

                <SliderRow
                  isDesk={isDesk}
                  label={tr('Soft glow (great on video)', 'Resplandor suave (ideal en video)')}
                  valueLabel={`${penConfig.trailGlow}%`}
                  value={penConfig.trailGlow}
                  min={0}
                  max={100}
                  onChange={(v) => updatePen({ trailGlow: v })}
                />
              </>
            )}

            {activeTab === 'juego' && (
              <>
                <div className="py-2.5">
                  <span
                    className={`mb-2 block font-medium ${
                      isDesk ? 'text-[15px] text-[#171513]' : 'text-xs text-[#0A0A0A]'
                    }`}
                  >
                    {tr('In-game cursor shape', 'Forma del cursor en juego')}
                  </span>
                  <OptionGroup
                    options={CURSOR_OPTS}
                    value={penConfig.cursor}
                    onSelect={(v) => updatePen({ cursor: v })}
                    isDesk={isDesk}
                    classicGridClass="grid grid-cols-4 gap-0.5"
                    lang={lang}
                  />
                </div>

                <SliderRow
                  isDesk={isDesk}
                  label={tr('Cursor scale', 'Escala del cursor')}
                  valueLabel={`${penConfig.cursorScale}%`}
                  value={penConfig.cursorScale}
                  min={50}
                  max={200}
                  step={5}
                  onChange={(v) => updatePen({ cursorScale: v })}
                />

                <div className="py-2.5">
                  <span
                    className={`mb-2 block font-medium ${
                      isDesk ? 'text-[15px] text-[#171513]' : 'text-xs text-[#0A0A0A]'
                    }`}
                  >
                    {tr('Cursor color mode', 'Color del cursor')}
                  </span>
                  <OptionGroup
                    options={CURSOR_COLOR_OPTS}
                    value={penConfig.cursorColorMode}
                    onSelect={(v) => updatePen({ cursorColorMode: v })}
                    isDesk={isDesk}
                    classicGridClass="grid grid-cols-3"
                    lang={lang}
                  />
                </div>

                <div className="py-2.5">
                  <span
                    className={`mb-2 block font-medium ${
                      isDesk ? 'text-[15px] text-[#171513]' : 'text-xs text-[#0A0A0A]'
                    }`}
                  >
                    {tr('In-game trail behavior', 'Comportamiento de la estela en juego')}
                  </span>
                  <OptionGroup
                    options={TRAIL_MODE_OPTS}
                    value={inkTrailMode}
                    onSelect={(v) => onChangeInkTrailMode(v)}
                    isDesk={isDesk}
                    classicGridClass="grid grid-cols-3"
                    lang={lang}
                  />
                </div>

                <SliderRow
                  isDesk={isDesk}
                  label={tr('Trail fade duration (fast trail)', 'Duración de desvanecimiento (estela rápida)')}
                  valueLabel={`${penConfig.trailFadeMs} ms`}
                  value={penConfig.trailFadeMs}
                  min={180}
                  max={1200}
                  step={20}
                  onChange={(v) => updatePen({ trailFadeMs: v })}
                />

                <div className="py-2.5">
                  <span
                    className={`mb-2 block font-medium ${
                      isDesk ? 'text-[15px] text-[#171513]' : 'text-xs text-[#0A0A0A]'
                    }`}
                  >
                    {tr('Hit burst style', 'Estilo de explosión al acertar')}
                  </span>
                  <OptionGroup
                    options={HIT_BURST_OPTS}
                    value={penConfig.hitBurstStyle}
                    onSelect={(v) => updatePen({ hitBurstStyle: v })}
                    isDesk={isDesk}
                    classicGridClass="grid grid-cols-4"
                    lang={lang}
                  />
                </div>

                <div className="py-2.5">
                  <span
                    className={`mb-2 block font-medium ${
                      isDesk ? 'text-[15px] text-[#171513]' : 'text-xs text-[#0A0A0A]'
                    }`}
                  >
                    {tr('Combo reactivity', 'Reactividad al combo')}
                  </span>
                  <OptionGroup
                    options={COMBO_REACTIVE_OPTS}
                    value={penConfig.comboReactive}
                    onSelect={(v) => updatePen({ comboReactive: v })}
                    isDesk={isDesk}
                    classicGridClass="grid grid-cols-3"
                    lang={lang}
                  />
                </div>

                <SliderRow
                  isDesk={isDesk}
                  label={tr('Ink bloom on Perfect hits', 'Expansión de tinta en aciertos Perfect')}
                  valueLabel={`${penConfig.bloomIntensity}%`}
                  value={penConfig.bloomIntensity}
                  min={0}
                  max={150}
                  step={5}
                  onChange={(v) => updatePen({ bloomIntensity: v })}
                />
              </>
            )}
          </div>
        </div>
  );

  const content = isDeskPage ? (
    <div className="grid items-start gap-7 lg:grid-cols-12 lg:gap-8">
      {/* Left Desk Column: Sketchpad + Saved Brush Presets Sheet */}
      <div className="flex flex-col gap-6 lg:col-span-6">
        <section className="paper-sheet paper-stack relative p-5 sm:p-7 lg:-rotate-[0.45deg]">
          <div
            aria-hidden="true"
            className="desk-tape pointer-events-none absolute -top-3 left-1/2 h-6 w-20 -translate-x-1/2 -rotate-[1.5deg]"
          />
          <button
            type="button"
            onClick={onClose}
            className="mb-3 inline-flex items-center gap-1.5 text-[15px] font-semibold text-[#171513] underline decoration-[#171513]/40 underline-offset-4 cursor-pointer hover:decoration-[#171513]"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>{tr('Back to menu', 'Volver al menú')}</span>
          </button>
          {headerControls}
          <InkStrokeRule className="my-4" />
          <div className="space-y-5">
            {previewStripBlock}
            <InkStrokeRule className="opacity-70" />
            {testPadBlock}
          </div>
        </section>

        {sharePanelBlock}

        <section className="paper-sheet relative p-5 sm:p-6 lg:rotate-[0.55deg]">
          <div
            aria-hidden="true"
            className="desk-tape pointer-events-none absolute -top-2.5 right-8 h-5 w-16 rotate-[3deg]"
          />
          {presetsBlock}
        </section>
      </div>

      {/* Right Desk Column: Handwritten Ink Specs Notebook Sheet */}
      <section className="paper-sheet paper-stack paper-notebook relative p-5 sm:p-7 lg:col-span-6 lg:rotate-[0.4deg]">
        <div
          aria-hidden="true"
          className="desk-tape pointer-events-none absolute -top-3 left-1/2 h-6 w-20 -translate-x-1/2 rotate-[1deg]"
        />
        {parametersBlock}
      </section>
    </div>
  ) : (
    <div
      className={
        variant === 'modal'
          ? isDesk
            ? 'paper-sheet paper-stack relative mx-auto flex max-h-[92dvh] w-full max-w-[840px] flex-col overflow-hidden'
            : 'sumi-sheet mx-auto flex max-h-[92dvh] w-full max-w-[840px] flex-col overflow-hidden border border-[#0A0A0A] bg-[#FFFFFF]'
          : 'w-full px-3.5 py-4 sm:px-5 sm:py-6'
      }
    >
      {headerControls}
      {sharePanelBlock}
      <div
        className={`flex flex-col gap-4 ${
          variant === 'modal' ? 'flex-1 overflow-y-auto p-3.5 sm:p-5' : ''
        }`}
      >
        <div className="flex flex-col gap-4">
          {previewStripBlock}
          {testPadBlock}
          {presetsBlock}
        </div>
        {parametersBlock}
      </div>
    </div>
  );

  if (variant === 'modal') {
    return (
      <div
        className={`fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 ${
          isDesk ? 'bg-[#2A2622]/78' : 'bg-[#0A0A0A]/45'
        }`}
      >
        {content}
      </div>
    );
  }

  return (
    <main className={theme === 'desk' ? 'w-full bg-transparent' : 'w-full bg-[#FAFAFA]'}>
      {content}
    </main>
  );
}
