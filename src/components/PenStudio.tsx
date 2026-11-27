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
  type PenCapStyle,
  type PenColorMode,
  type PenComboReactive,
  type PenConfig,
  type PenCursor,
  type PenDashMode,
  type PenHitBurstStyle,
  type PenOutlineMode,
  type PenPaperTexture,
  type PenPressureCurve,
  type PenTipShape,
} from '../types/game';

interface PenStudioProps {
  penConfig: PenConfig;
  inkTrailMode: InkTrailMode;
  onChangePenConfig: (next: PenConfig) => void;
  onChangeInkTrailMode: (mode: InkTrailMode) => void;
  onClose: () => void;
  variant?: 'page' | 'modal';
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
        description: typeof b.description === 'string' ? b.description : 'Pincel personalizado',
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


const COLOR_MODE_OPTS: Array<{ id: PenColorMode; label: string }> = [
  { id: 'solido', label: 'Sólido' },
  { id: 'degradado', label: 'Aguada' },
  { id: 'bicolor', label: 'Bicolor' },
  { id: 'arcoiris', label: 'Cromático' },
];

const CAP_STYLE_OPTS: Array<{ id: PenCapStyle; label: string }> = [
  { id: 'redondo', label: 'Redondeado' },
  { id: 'plano', label: 'Plano / Técnico' },
];

const CURVE_OPTS: Array<{ id: PenPressureCurve; label: string }> = [
  { id: 'lineal', label: 'Lineal' },
  { id: 'suave', label: 'Suave' },
  { id: 'firme', label: 'Firme' },
  { id: 'ligera', label: 'Ligera' },
];

const ANGLE_MODE_OPTS: Array<{ id: PenAngleMode; label: string }> = [
  { id: 'fijo', label: 'Fijo' },
  { id: 'seguir', label: 'Seguir trazo' },
  { id: 'aleatorio', label: 'Aleatorio' },
];

const TIP_SHAPES: Array<{ id: PenTipShape; label: string }> = [
  { id: 'redondo', label: 'Redondo' },
  { id: 'cincel', label: 'Cincel' },
  { id: 'cerdas', label: 'Cerdas' },
  { id: 'aerosol', label: 'Aerosol' },
  { id: 'cuadrado', label: 'Cuadrado' },
  { id: 'diamante', label: 'Diamante' },
  { id: 'caligrafico', label: 'Cruz tinta' },
];

const PAPER_TEXTURE_OPTS: Array<{ id: PenPaperTexture; label: string }> = [
  { id: 'ninguna', label: 'Ninguna' },
  { id: 'washi', label: 'Washi' },
  { id: 'lino', label: 'Lino' },
  { id: 'trama', label: 'Trama' },
  { id: 'rayado', label: 'Rayado' },
];

const DASH_MODE_OPTS: Array<{ id: PenDashMode; label: string }> = [
  { id: 'solido', label: 'Continuo' },
  { id: 'guiones', label: 'Guiones' },
  { id: 'puntos', label: 'Punteado' },
  { id: 'morse', label: 'Morse' },
];

const OUTLINE_MODE_OPTS: Array<{ id: PenOutlineMode; label: string }> = [
  { id: 'ninguno', label: 'Ninguno' },
  { id: 'hueco', label: 'Pluma hueca' },
  { id: 'halo', label: 'Halo suave' },
];

const PARALLEL_OPTS: Array<{ value: 1 | 2 | 3; label: string }> = [
  { value: 1, label: '1 Simple' },
  { value: 2, label: '2 Doble' },
  { value: 3, label: '3 Triple' },
];

const CURSOR_OPTS: Array<{ id: PenCursor; label: string }> = [
  { id: 'pincel', label: 'Pincel' },
  { id: 'punto', label: 'Punto' },
  { id: 'mira', label: 'Mira' },
  { id: 'cruz', label: 'Cruz' },
  { id: 'ninguno', label: 'Oculto' },
];

const TRAIL_MODE_OPTS: Array<{ id: InkTrailMode; label: string }> = [
  { id: 'fast-fade', label: 'Desvanece rápido' },
  { id: 'persistent', label: 'Tinta fija' },
  { id: 'off', label: 'Sin rastro' },
];

const HIT_BURST_OPTS: Array<{ id: PenHitBurstStyle; label: string }> = [
  { id: 'anillos', label: 'Anillos' },
  { id: 'salpicadura', label: 'Salpicadura' },
  { id: 'caligrafico', label: 'Caligráfico' },
  { id: 'minimal', label: 'Minimal' },
];

const COMBO_REACTIVE_OPTS: Array<{ id: PenComboReactive; label: string }> = [
  { id: 'normal', label: 'Normal' },
  { id: 'creciente', label: 'Creciente' },
  { id: 'pulso', label: 'Pulso' },
];

const PACK_EMBLEM_OPTS: Array<{ id: SumiPackEmblem; label: string }> = [
  { id: 'nota-pincel', label: 'Pincel + Nota' },
  { id: 'gota', label: 'Gota tinta' },
  { id: 'pluma', label: 'Pluma' },
  { id: 'onda', label: 'Onda ritmo' },
  { id: 'compas', label: 'Compás' },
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
  onChange,
}: SliderRowProps) {
  return (
    <div className="flex flex-col gap-1.5 py-2">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-xs font-medium text-[#0A0A0A]">{label}</span>
        <span className="font-mono text-xs font-semibold tabular-nums text-[#0A0A0A]">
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
        className="h-2 w-full cursor-pointer appearance-none bg-[#E5E5E5] accent-[#0A0A0A]"
      />
      {hint && <span className="text-[11px] text-[#737373]">{hint}</span>}
    </div>
  );
}

function PresetMiniPreview({ config }: { config: PenConfig }) {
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
    renderBrushPreviewStrip(ctx, w, h, {
      ...config,
      thicknessPx: Math.min(13, config.thicknessPx),
    });
  }, [config]);

  return (
    <canvas
      ref={canvasRef}
      className="h-[30px] w-[88px] shrink-0 border border-[#E5E5E5] bg-[#FFFFFF]"
    />
  );
}

export function PenStudio({
  penConfig,
  inkTrailMode,
  onChangePenConfig,
  onChangeInkTrailMode,
  onClose,
  variant = 'page',
}: PenStudioProps) {
  const [activeTab, setActiveTab] = useState<StudioTab>('basico');
  const [padGrid, setPadGrid] = useState<PadGridMode>('puntos');
  const [simCombo, setSimCombo] = useState<number>(0);
  const [customBrushes, setCustomBrushes] = useState<CustomPenPreset[]>(loadCustomBrushes);
  const [showSaveForm, setShowSaveForm] = useState(false);
  const [newBrushName, setNewBrushName] = useState('');
  const [showSharePanel, setShowSharePanel] = useState(false);
  const [showPackBuilder, setShowPackBuilder] = useState(false);
  const [packName, setPackName] = useState('Mi Colección Sumi');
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
    renderBrushPreviewStrip(ctx, rect.width, rect.height, penConfig, simCombo);
  }, [penConfig, simCombo]);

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
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(0, 0, rect.width, rect.height);

            const grid = padGridRef.current;
            if (grid === 'cuadricula') {
              ctx.strokeStyle = '#F0F0F0';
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
              ctx.fillStyle = '#DCDCDC';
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
  const activeBrushName = activePreset?.name ?? 'Pincel personalizado';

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
    setShareMsg('Pincel exportado como archivo .sumibrush.');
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
      setShareMsg('Selecciona al menos un pincel para crear tu .sumipack.');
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
    setShareMsg(
      `Paquete "${packName.trim() || 'Mi Colección Sumi'}" exportado con ${brushesToExport.length} ${
        brushesToExport.length === 1 ? 'pincel' : 'pinceles'
      }.`
    );
  };

  const handleDownloadQRCard = async () => {
    await downloadBrushQRCardPng(penConfig, activeBrushName);
    setShareMsg('Tarjeta QR descargada como imagen PNG.');
  };

  const handleImportBrushFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      // 1. If image file (QR code or Tarjeta QR PNG), decode QR via jsQR
      if (
        file.type.startsWith('image/') ||
        /\.(png|jpe?g|webp)$/i.test(file.name)
      ) {
        const decodedQR = await decodeBrushFromQRImage(file);
        if (!decodedQR) {
          setShareMsg('No se encontró un código QR de InkBeat válido en la imagen.');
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
        setShareMsg(`Pincel "${brushName}" importado desde QR y guardado.`);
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
              description: typeof b.description === 'string' ? b.description : 'Importado',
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
            ? ` de ${parsed.author.trim()}`
            : '';
        setShareMsg(
          `Paquete ${packLabel}${authorSuffix} importado (${importedList.length} ${
            importedList.length === 1 ? 'pincel' : 'pinceles'
          }).`
        );
        return;
      }

      const rawCfg = parsed.config ?? (parsed as Partial<PenConfig>);
      if (!rawCfg || typeof rawCfg !== 'object') {
        setShareMsg('Archivo de pincel no reconocido.');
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
      setShareMsg(`Pincel "${brushName}" importado y guardado en tus pinceles.`);
    } catch {
      setShareMsg('No se pudo leer el archivo de pincel.');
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

  const content = (
    <div
      className={
        variant === 'modal'
          ? 'sumi-sheet mx-auto flex max-h-[92dvh] w-full max-w-[840px] flex-col overflow-hidden border border-[#0A0A0A] bg-[#FFFFFF]'
          : 'w-full px-3.5 py-4 sm:px-5 sm:py-6'
      }
    >
      {/* Top Studio Header */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2.5 border-b border-[#E5E5E5] bg-[#FFFFFF] ${
          variant === 'modal' ? 'px-4 py-3 sm:px-5' : 'mb-5 p-3.5 border border-[#E5E5E5]'
        }`}
      >
        <div className="flex items-center gap-3">
          {variant === 'page' && (
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-10 items-center gap-1.5 rounded-md border border-[#D4D4D4] bg-[#FFFFFF] px-3 text-xs font-medium text-[#0A0A0A] whitespace-nowrap shrink-0 cursor-pointer hover:bg-[#F5F5F5]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Volver</span>
            </button>
          )}
          <div>
            <h1 className="font-display text-lg font-bold tracking-tight text-[#0A0A0A] sm:text-xl">
              Estudio de pincel
            </h1>
            <p className="flex flex-wrap items-center gap-1.5 text-xs text-[#525252]">
              <span
                className="inline-block h-2.5 w-2.5 rounded-full border border-[#0A0A0A]/25"
                style={{ backgroundColor: getPrimaryColorHex(penConfig) }}
              />
              <span>
                Activo: <strong className="text-[#0A0A0A]">{activePreset?.name ?? 'Personalizado'}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{penConfig.thicknessPx} px</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{penConfig.opacity}% opacidad</span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setShowSharePanel((v) => !v);
              setShareMsg(null);
            }}
            className={`inline-flex h-10 items-center gap-1.5 rounded-md border px-3 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
              showSharePanel
                ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A] hover:bg-[#F5F5F5]'
            }`}
          >
            <FileDown className="h-3.5 w-3.5" />
            <span>Exportar / Importar</span>
          </button>

          <button
            type="button"
            onClick={handleResetToPreset}
            className="inline-flex h-10 items-center gap-1.5 rounded-md border border-[#D4D4D4] bg-[#FFFFFF] px-3 text-xs font-medium text-[#0A0A0A] whitespace-nowrap shrink-0 cursor-pointer hover:bg-[#F5F5F5]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Restablecer</span>
          </button>

          {variant === 'modal' ? (
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-10 items-center gap-1.5 rounded-md bg-[#0A0A0A] px-4 text-xs font-medium text-[#FFFFFF] whitespace-nowrap shrink-0 cursor-pointer hover:bg-[#262626]"
            >
              <Check className="h-3.5 w-3.5" />
              <span>Aplicar y volver</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setShowSaveForm((v) => !v)}
              className="inline-flex h-10 items-center gap-1.5 rounded-md bg-[#0A0A0A] px-4 text-xs font-medium text-[#FFFFFF] whitespace-nowrap shrink-0 cursor-pointer hover:bg-[#262626]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Guardar pincel</span>
            </button>
          )}
        </div>
      </div>

      {/* Export / Import Proprietary Brush Files, Customizable SumiPack & QR Cards */}
      {showSharePanel && (
        <div
          className={`border border-[#0A0A0A] bg-[#FAFAFA] p-4 ${
            variant === 'modal' ? 'mx-4 mt-3 sm:mx-6' : 'mb-5'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".sumibrush,.sumipack,.json,image/png,image/jpeg,image/webp"
            onChange={handleImportBrushFile}
            className="hidden"
          />

          <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
            {/* Live Scannable QR Preview */}
            <div className="flex shrink-0 flex-col items-center gap-2 border border-[#D4D4D4] bg-[#FFFFFF] p-3">
              <canvas
                ref={qrCanvasRef}
                width={176}
                height={176}
                className="block h-[144px] w-[144px] sm:h-[164px] sm:w-[164px]"
              />
              <span className="font-mono text-[10px] uppercase tracking-wider text-[#525252]">
                QR de pincel
              </span>
            </div>

            {/* Export / Import Actions */}
            <div className="flex min-w-0 flex-1 flex-col gap-3">
              <div>
                <span className="text-xs font-semibold text-[#0A0A0A]">
                  Exportar e importar ({activeBrushName})
                </span>
                <p className="mt-0.5 text-[11px] text-[#525252]">
                  Descarga tu pincel como archivo propio <code>.sumibrush</code>, como tarjeta QR en PNG, arma tu paquete <code>.sumipack</code> personalizado o importa un archivo/imagen QR.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportBrushFile}
                  className="inline-flex h-9 items-center gap-1.5 rounded bg-[#0A0A0A] px-3 text-xs font-medium text-[#FFFFFF] whitespace-nowrap cursor-pointer hover:bg-[#262626]"
                >
                  <FileDown className="h-3.5 w-3.5" />
                  <span>Archivo .sumibrush</span>
                </button>

                <button
                  type="button"
                  onClick={handleDownloadQRCard}
                  className="inline-flex h-9 items-center gap-1.5 rounded border border-[#0A0A0A] bg-[#FFFFFF] px-3 text-xs font-medium text-[#0A0A0A] whitespace-nowrap cursor-pointer hover:bg-[#F5F5F5]"
                >
                  <QrCode className="h-3.5 w-3.5" />
                  <span>Tarjeta QR (.png)</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowPackBuilder((v) => !v)}
                  className={`inline-flex h-9 items-center gap-1.5 rounded border px-3 text-xs font-medium whitespace-nowrap cursor-pointer ${
                    showPackBuilder
                      ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                      : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A] hover:bg-[#F5F5F5]'
                  }`}
                >
                  <Package className="h-3.5 w-3.5" />
                  <span>Personalizar .sumipack ({totalPackBrushCount})</span>
                </button>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex h-9 items-center gap-1.5 rounded border border-[#0A0A0A] bg-[#FFFFFF] px-3 text-xs font-medium text-[#0A0A0A] whitespace-nowrap cursor-pointer hover:bg-[#F5F5F5]"
                >
                  <FileUp className="h-3.5 w-3.5" />
                  <span>Importar archivo o QR</span>
                </button>
              </div>

              {showPackBuilder && (
                <div className="mt-1 border border-[#D4D4D4] bg-[#FFFFFF] p-3.5">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#F0F0F0] pb-2.5">
                    <div className="flex items-center gap-2.5">
                      <span
                        className="inline-flex h-9 w-9 shrink-0 items-center justify-center border border-[#0A0A0A]/20 text-[#FFFFFF]"
                        style={{ backgroundColor: packAccentColor }}
                      >
                        <PackEmblemIcon emblem={packEmblem} className="h-5 w-5" />
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold text-[#0A0A0A]">
                          {packName.trim() || 'Mi Colección Sumi'}
                        </div>
                        <div className="truncate text-[11px] text-[#525252]">
                          {packAuthor.trim() ? `${packAuthor.trim()} · ` : ''}
                          {totalPackBrushCount}{' '}
                          {totalPackBrushCount === 1 ? 'pincel' : 'pinceles'} · .sumipack
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={handleExportCustomPack}
                      disabled={totalPackBrushCount === 0}
                      className={`inline-flex h-9 items-center gap-1.5 rounded px-3 text-xs font-medium whitespace-nowrap ${
                        totalPackBrushCount > 0
                          ? 'bg-[#0A0A0A] text-[#FFFFFF] cursor-pointer hover:bg-[#262626]'
                          : 'bg-[#E5E5E5] text-[#737373] cursor-not-allowed'
                      }`}
                    >
                      <FileDown className="h-3.5 w-3.5" />
                      <span>Descargar .sumipack ({totalPackBrushCount})</span>
                    </button>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="flex flex-col gap-2">
                      <label className="flex flex-col gap-1">
                        <span className="text-[11px] font-medium text-[#525252]">
                          Nombre del SumiPack
                        </span>
                        <input
                          type="text"
                          value={packName}
                          onChange={(e) => setPackName(e.target.value)}
                          maxLength={36}
                          placeholder="Ej. Tinta & Compás"
                          className="border border-[#D4D4D4] bg-[#FFFFFF] px-2.5 py-1.5 text-xs text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none"
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <span className="text-[11px] font-medium text-[#525252]">
                          Autor / Firma (opcional)
                        </span>
                        <input
                          type="text"
                          value={packAuthor}
                          onChange={(e) => setPackAuthor(e.target.value)}
                          maxLength={28}
                          placeholder="Tu nombre o estudio"
                          className="border border-[#D4D4D4] bg-[#FFFFFF] px-2.5 py-1.5 text-xs text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none"
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <span className="text-[11px] font-medium text-[#525252]">
                          Descripción breve (opcional)
                        </span>
                        <input
                          type="text"
                          value={packDescription}
                          onChange={(e) => setPackDescription(e.target.value)}
                          maxLength={64}
                          placeholder="Ej. Pinceles rápidos para trazos suaves"
                          className="border border-[#D4D4D4] bg-[#FFFFFF] px-2.5 py-1.5 text-xs text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none"
                        />
                      </label>
                    </div>

                    <div className="flex flex-col gap-2.5">
                      <div>
                        <span className="mb-1.5 block text-[11px] font-medium text-[#525252]">
                          Icono del paquete
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {PACK_EMBLEM_OPTS.map((em) => (
                            <button
                              key={em.id}
                              type="button"
                              onClick={() => setPackEmblem(em.id)}
                              title={em.label}
                              className={`inline-flex h-8 items-center gap-1.5 border px-2 text-[11px] font-medium cursor-pointer ${
                                packEmblem === em.id
                                  ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                                  : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#525252] hover:text-[#0A0A0A]'
                              }`}
                            >
                              <PackEmblemIcon emblem={em.id} className="h-3.5 w-3.5" />
                              <span>{em.label}</span>
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <span className="mb-1.5 block text-[11px] font-medium text-[#525252]">
                          Color de sello
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {PACK_ACCENT_SWATCHES.map((hex) => (
                            <button
                              key={hex}
                              type="button"
                              aria-label={`Color del paquete ${hex}`}
                              onClick={() => setPackAccentColor(hex)}
                              className={`h-6 w-6 rounded-full border cursor-pointer ${
                                packAccentColor.toUpperCase() === hex
                                  ? 'border-[#0A0A0A] ring-2 ring-[#0A0A0A] ring-offset-1'
                                  : 'border-[#D4D4D4]'
                              }`}
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                          <label className="inline-flex cursor-pointer items-center gap-1 rounded border border-[#D4D4D4] bg-[#FFFFFF] px-2 py-1 text-[10px] font-mono text-[#0A0A0A]">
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
                  <div className="mt-3 border-t border-[#F0F0F0] pt-2.5">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-[#0A0A0A]">
                        Pinceles incluidos en el paquete
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setPackShowPresets((v) => !v)}
                          className="text-[11px] font-medium text-[#525252] underline underline-offset-2 cursor-pointer hover:text-[#0A0A0A]"
                        >
                          {packShowPresets ? 'Ocultar preestablecidos' : 'Añadir preestablecidos'}
                        </button>
                      </div>
                    </div>

                    <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto">
                      {!activeAlreadyInSelected && (
                        <button
                          type="button"
                          onClick={() => setPackIncludeActive((v) => !v)}
                          className={`inline-flex items-center gap-1.5 border px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                            packIncludeActive
                              ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                              : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#525252]'
                          }`}
                        >
                          <span
                            className="h-2 w-2 rounded-full border border-white/40"
                            style={{ backgroundColor: getPrimaryColorHex(penConfig) }}
                          />
                          <span>Activo: {activeBrushName}</span>
                        </button>
                      )}

                      {customBrushes.map((b) => {
                        const included = !packExcludedCustomIds.includes(b.id);
                        return (
                          <button
                            key={b.id}
                            type="button"
                            onClick={() => toggleCustomInPack(b.id)}
                            className={`inline-flex items-center gap-1.5 border px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                              included
                                ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                                : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#525252]'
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
                              className={`inline-flex items-center gap-1.5 border px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                                included
                                  ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                                  : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#525252]'
                              }`}
                            >
                              <span
                                className="h-2 w-2 rounded-full border border-white/40"
                                style={{ backgroundColor: getPrimaryColorHex(p.config) }}
                              />
                              <span>{p.name}</span>
                            </button>
                          );
                        })}
                    </div>
                  </div>
                </div>
              )}

              {shareMsg && <p className="text-xs font-medium text-[#0A0A0A]">{shareMsg}</p>}
            </div>
          </div>
        </div>
      )}

      {/* Mobile/Tablet Vertical Studio Body */}
      <div
        className={`flex flex-col gap-4 ${
          variant === 'modal' ? 'flex-1 overflow-y-auto p-3.5 sm:p-5' : ''
        }`}
      >
        {/* Top Live Waveform + Interactive Test Pad + Presets */}
        <div className="flex flex-col gap-4">
          <div className="border border-[#E5E5E5] bg-[#FFFFFF] p-3 sm:p-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#0A0A0A]">
                Vista previa dinámica del trazo
              </span>
              <div className="flex items-center gap-2">
                {penConfig.comboReactive !== 'normal' && (
                  <button
                    type="button"
                    onClick={() => setSimCombo((c) => (c === 0 ? 35 : 0))}
                    className={`border px-2 py-0.5 font-mono text-[10px] font-medium cursor-pointer ${
                      simCombo > 0
                        ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                        : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#525252]'
                    }`}
                  >
                    Combo prueba: {simCombo}x
                  </button>
                )}
                <span className="font-mono text-[11px] tabular-nums text-[#525252]">
                  {penConfig.tipShape} · est. {penConfig.stabilizer}
                </span>
              </div>
            </div>
            <canvas
              ref={stripCanvasRef}
              className="block h-20 w-full border border-[#E5E5E5] bg-[#FFFFFF]"
            />
          </div>

          <div className="border border-[#E5E5E5] bg-[#FFFFFF] p-3 sm:p-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#0A0A0A]">
                Lienzo de prueba en vivo
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex border border-[#D4D4D4] bg-[#FAFAFA] p-0.5">
                  {(
                    [
                      { id: 'liso', label: 'Liso' },
                      { id: 'puntos', label: 'Puntos' },
                      { id: 'cuadricula', label: 'Rejilla' },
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
                      {g.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={triggerSampleBurst}
                  className="rounded border border-[#D4D4D4] bg-[#FFFFFF] px-2.5 py-1 text-[11px] font-medium text-[#0A0A0A] whitespace-nowrap cursor-pointer hover:bg-[#F5F5F5]"
                >
                  Probar impacto
                </button>
                <button
                  type="button"
                  onClick={() => {
                    inkEngineRef.current.clear();
                    fxEngineRef.current.clear();
                  }}
                  className="rounded border border-[#D4D4D4] bg-[#FFFFFF] px-2.5 py-1 text-[11px] font-medium text-[#0A0A0A] whitespace-nowrap cursor-pointer hover:bg-[#F5F5F5]"
                >
                  Limpiar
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
              className="ink-canvas block h-44 sm:h-52 w-full border border-[#D4D4D4] bg-[#FFFFFF]"
            />
          </div>

          {/* Preset Library & Custom Brushes */}
          <div className="border border-[#E5E5E5] bg-[#FFFFFF] p-3 sm:p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#0A0A0A]">
                Pinceles preestablecidos y propios ({allPresets.length})
              </span>
              {variant === 'modal' && (
                <button
                  type="button"
                  onClick={() => setShowSaveForm((v) => !v)}
                  className="inline-flex items-center gap-1 rounded border border-[#D4D4D4] bg-[#FFFFFF] px-2.5 py-1 text-[11px] font-medium text-[#0A0A0A] whitespace-nowrap cursor-pointer hover:bg-[#F5F5F5]"
                >
                  <Plus className="h-3 w-3" />
                  <span>Guardar actual</span>
                </button>
              )}
            </div>

            {showSaveForm && (
              <div className="mb-3 flex items-center gap-2 border border-[#0A0A0A] bg-[#FAFAFA] p-2">
                <input
                  type="text"
                  value={newBrushName}
                  onChange={(e) => setNewBrushName(e.target.value)}
                  placeholder="Nombre del pincel (ej. Mi Pluma Fina)"
                  maxLength={32}
                  className="min-w-0 flex-1 border border-[#D4D4D4] bg-[#FFFFFF] px-2.5 py-1.5 text-xs text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleSaveCustomBrush}
                  className="rounded bg-[#0A0A0A] px-3 py-1.5 text-xs font-medium text-[#FFFFFF] whitespace-nowrap cursor-pointer hover:bg-[#262626]"
                >
                  Guardar
                </button>
                <button
                  type="button"
                  onClick={() => setShowSaveForm(false)}
                  aria-label="Cancelar"
                  className="rounded border border-[#D4D4D4] bg-[#FFFFFF] p-1.5 text-[#525252] cursor-pointer hover:text-[#0A0A0A]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            <div className="grid max-h-64 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2">
              {PEN_PRESETS.map((preset) => {
                const selected = penConfig.presetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onChangePenConfig({ ...preset.config })}
                    className={`flex items-center justify-between gap-2 border p-2 text-left cursor-pointer transition-colors ${
                      selected
                        ? 'border-[#0A0A0A] bg-[#F7F7F7]'
                        : 'border-[#E5E5E5] bg-[#FFFFFF] hover:border-[#A3A3A3]'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-semibold text-[#0A0A0A]">
                        {preset.name}
                      </div>
                      <div className="truncate text-[10px] text-[#525252]">
                        {preset.config.thicknessPx}px · {preset.config.tipShape}
                      </div>
                    </div>
                    <PresetMiniPreview config={preset.config} />
                  </button>
                );
              })}

              {customBrushes.map((preset) => {
                const selected = penConfig.presetId === preset.id;
                return (
                  <div
                    key={preset.id}
                    className={`flex items-center justify-between gap-1.5 border p-2 transition-colors ${
                      selected
                        ? 'border-[#0A0A0A] bg-[#F7F7F7]'
                        : 'border-[#E5E5E5] bg-[#FFFFFF] hover:border-[#A3A3A3]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onChangePenConfig({ ...preset.config })}
                      className="flex min-w-0 flex-1 items-center justify-between gap-2 text-left cursor-pointer"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-semibold text-[#0A0A0A]">
                          {preset.name}
                        </div>
                        <div className="truncate text-[10px] text-[#525252]">
                          Propio · {preset.config.thicknessPx}px
                        </div>
                      </div>
                      <PresetMiniPreview config={preset.config} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteCustomBrush(preset.id)}
                      title="Eliminar pincel propio"
                      className="p-1 text-[#737373] cursor-pointer hover:text-[#0A0A0A]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Deep Parameter Tabs */}
        <div className="flex flex-col border border-[#E5E5E5] bg-[#FFFFFF]">
          <div className="no-scrollbar flex overflow-x-auto border-b border-[#E5E5E5] bg-[#FAFAFA] p-1 sm:grid sm:grid-cols-5">
            {(
              [
                { id: 'basico', label: 'Básico' },
                { id: 'dinamica', label: 'Dinámica' },
                { id: 'textura', label: 'Textura' },
                { id: 'efectos', label: 'Efectos' },
                { id: 'juego', label: 'Juego' },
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
                {tab.label}
              </button>
            ))}
          </div>

          <div className="divide-y divide-[#F0F0F0] p-4 sm:p-5">
            {activeTab === 'basico' && (
              <>
                <div className="py-2">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#0A0A0A]">
                      Color de la pluma
                    </span>
                    <span className="font-mono text-[11px] uppercase text-[#525252]">
                      {getPrimaryColorHex(penConfig)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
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
                          className={`relative h-8 w-8 rounded-full border transition-transform cursor-pointer ${
                            active
                              ? 'scale-110 border-[#0A0A0A] ring-2 ring-[#0A0A0A] ring-offset-2'
                              : 'border-[#D4D4D4] hover:scale-105'
                          }`}
                          style={{ backgroundColor: pig.hex }}
                        />
                      );
                    })}

                    <label
                      title="Elegir color libre"
                      className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-medium whitespace-nowrap ${
                        penConfig.inkPigment === 'personalizado'
                          ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                          : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A] hover:bg-[#F5F5F5]'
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
                      <span>Libre</span>
                    </label>
                  </div>
                </div>

                <div className="py-2">
                  <span className="mb-2 block text-xs font-medium text-[#0A0A0A]">
                    Modo de color del trazo
                  </span>
                  <div className="grid grid-cols-4 border border-[#D4D4D4] bg-[#FAFAFA] p-0.5">
                    {COLOR_MODE_OPTS.map((cm) => (
                      <button
                        key={cm.id}
                        type="button"
                        onClick={() => updatePen({ colorMode: cm.id })}
                        className={`px-2 py-2 text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                          penConfig.colorMode === cm.id
                            ? 'bg-[#0A0A0A] text-[#FFFFFF]'
                            : 'text-[#525252] hover:text-[#0A0A0A]'
                        }`}
                      >
                        {cm.label}
                      </button>
                    ))}
                  </div>

                  {(penConfig.colorMode === 'degradado' || penConfig.colorMode === 'bicolor') && (
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border border-[#E5E5E5] bg-[#FAFAFA] px-3 py-2">
                      <span className="text-xs font-medium text-[#0A0A0A]">
                        Segundo color ({penConfig.colorMode === 'degradado' ? 'final' : 'alternado'})
                      </span>
                      <div className="flex items-center gap-1.5">
                        {['#DC2626', '#D97706', '#059669', '#0284C7', '#7C3AED', '#FFFFFF'].map(
                          (hex) => (
                            <button
                              key={hex}
                              type="button"
                              aria-label={`Color secundario ${hex}`}
                              onClick={() => updatePen({ secondaryColor: hex })}
                              className={`h-6 w-6 rounded-full border cursor-pointer ${
                                penConfig.secondaryColor.toUpperCase() === hex
                                  ? 'border-[#0A0A0A] ring-2 ring-[#0A0A0A] ring-offset-1'
                                  : 'border-[#D4D4D4]'
                              }`}
                              style={{ backgroundColor: hex }}
                            />
                          )
                        )}
                        <label className="inline-flex cursor-pointer items-center gap-1 rounded border border-[#D4D4D4] bg-[#FFFFFF] px-2 py-1 text-[11px] font-mono text-[#0A0A0A]">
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

                <div className="py-2">
                  <span className="mb-2 block text-xs font-medium text-[#0A0A0A]">
                    Remate de extremos (Cap)
                  </span>
                  <div className="grid grid-cols-2 border border-[#D4D4D4] bg-[#FAFAFA] p-0.5">
                    {CAP_STYLE_OPTS.map((cap) => (
                      <button
                        key={cap.id}
                        type="button"
                        onClick={() => updatePen({ capStyle: cap.id })}
                        className={`px-2 py-2 text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                          penConfig.capStyle === cap.id
                            ? 'bg-[#0A0A0A] text-[#FFFFFF]'
                            : 'text-[#525252] hover:text-[#0A0A0A]'
                        }`}
                      >
                        {cap.label}
                      </button>
                    ))}
                  </div>
                </div>

                <SliderRow
                  label="Grosor del pincel"
                  valueLabel={`${penConfig.thicknessPx} px`}
                  value={penConfig.thicknessPx}
                  min={2}
                  max={36}
                  step={0.5}
                  onChange={(v) => updatePen({ thicknessPx: v })}
                />
                <SliderRow
                  label="Opacidad general"
                  valueLabel={`${penConfig.opacity}%`}
                  value={penConfig.opacity}
                  min={10}
                  max={100}
                  onChange={(v) => updatePen({ opacity: v })}
                />
                <SliderRow
                  label="Flujo de tinta"
                  valueLabel={`${penConfig.flow}%`}
                  value={penConfig.flow}
                  min={15}
                  max={100}
                  onChange={(v) => updatePen({ flow: v })}
                />
                <SliderRow
                  label="Oscuridad / Valor"
                  valueLabel={`${penConfig.inkDarkness}%`}
                  value={penConfig.inkDarkness}
                  min={20}
                  max={100}
                  onChange={(v) => updatePen({ inkDarkness: v })}
                />
                <SliderRow
                  label="Espaciado entre sellos"
                  valueLabel={`${penConfig.spacing}%`}
                  value={penConfig.spacing}
                  min={4}
                  max={120}
                  onChange={(v) => updatePen({ spacing: v })}
                />
                <SliderRow
                  label="Estabilizador"
                  valueLabel={`${penConfig.stabilizer}`}
                  value={penConfig.stabilizer}
                  min={0}
                  max={10}
                  onChange={(v) => updatePen({ stabilizer: v })}
                />
              </>
            )}

            {activeTab === 'dinamica' && (
              <>
                <div className="py-2">
                  <span className="mb-2 block text-xs font-medium text-[#0A0A0A]">
                    Curva de respuesta (Presión / Velocidad)
                  </span>
                  <div className="grid grid-cols-4 border border-[#D4D4D4] bg-[#FAFAFA] p-0.5">
                    {CURVE_OPTS.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => updatePen({ pressureCurve: c.id })}
                        className={`px-2 py-2 text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                          penConfig.pressureCurve === c.id
                            ? 'bg-[#0A0A0A] text-[#FFFFFF]'
                            : 'text-[#525252] hover:text-[#0A0A0A]'
                        }`}
                      >
                        {c.label}
                      </button>
                    ))}
                  </div>
                </div>

                <SliderRow
                  label="Afilado inicial (Taper entrada)"
                  valueLabel={`${penConfig.taperStart}%`}
                  value={penConfig.taperStart}
                  min={0}
                  max={100}
                  onChange={(v) => updatePen({ taperStart: v })}
                />
                <SliderRow
                  label="Afilado final (Taper salida)"
                  valueLabel={`${penConfig.taperEnd}%`}
                  value={penConfig.taperEnd}
                  min={0}
                  max={100}
                  onChange={(v) => updatePen({ taperEnd: v })}
                />
                <SliderRow
                  label="Grosor por velocidad"
                  valueLabel={`${penConfig.velocityWidth > 0 ? `+${penConfig.velocityWidth}` : penConfig.velocityWidth}%`}
                  value={penConfig.velocityWidth}
                  min={-100}
                  max={100}
                  hint="Negativo: más fino al acelerar (pincel). Positivo: más grueso al acelerar."
                  onChange={(v) => updatePen({ velocityWidth: v })}
                />
                <SliderRow
                  label="Desvanecimiento por velocidad"
                  valueLabel={`${penConfig.velocityOpacity}%`}
                  value={penConfig.velocityOpacity}
                  min={0}
                  max={100}
                  onChange={(v) => updatePen({ velocityOpacity: v })}
                />
                <SliderRow
                  label="Sensibilidad a presión (stylus)"
                  valueLabel={`${penConfig.pressureSensitivity}%`}
                  value={penConfig.pressureSensitivity}
                  min={0}
                  max={100}
                  onChange={(v) => updatePen({ pressureSensitivity: v })}
                />

                <div className="py-2">
                  <span className="mb-2 block text-xs font-medium text-[#0A0A0A]">
                    Modo de ángulo de la punta
                  </span>
                  <div className="grid grid-cols-3 border border-[#D4D4D4] bg-[#FAFAFA] p-0.5">
                    {ANGLE_MODE_OPTS.map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => updatePen({ angleMode: a.id })}
                        className={`px-2 py-2 text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                          penConfig.angleMode === a.id
                            ? 'bg-[#0A0A0A] text-[#FFFFFF]'
                            : 'text-[#525252] hover:text-[#0A0A0A]'
                        }`}
                      >
                        {a.label}
                      </button>
                    ))}
                  </div>
                </div>

                <SliderRow
                  label="Ángulo base de la punta"
                  valueLabel={`${penConfig.nibAngleDeg}°`}
                  value={penConfig.nibAngleDeg}
                  min={0}
                  max={180}
                  onChange={(v) => updatePen({ nibAngleDeg: v })}
                />
                <SliderRow
                  label="Jitter de ángulo"
                  valueLabel={`${penConfig.angleJitter}%`}
                  value={penConfig.angleJitter}
                  min={0}
                  max={100}
                  onChange={(v) => updatePen({ angleJitter: v })}
                />
                <SliderRow
                  label="Redondez / Aplanamiento"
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
                <div className="py-2">
                  <span className="mb-2 block text-xs font-medium text-[#0A0A0A]">
                    Forma de punta (7 tipos)
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-4 border border-[#D4D4D4] bg-[#FAFAFA] p-0.5 gap-0.5">
                    {TIP_SHAPES.map((shape) => (
                      <button
                        key={shape.id}
                        type="button"
                        onClick={() => updatePen({ tipShape: shape.id })}
                        className={`px-2 py-2 text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                          penConfig.tipShape === shape.id
                            ? 'bg-[#0A0A0A] text-[#FFFFFF]'
                            : 'text-[#525252] hover:text-[#0A0A0A]'
                        }`}
                      >
                        {shape.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="py-2">
                  <span className="mb-2 block text-xs font-medium text-[#0A0A0A]">
                    Textura de papel / Trama manga
                  </span>
                  <div className="grid grid-cols-5 border border-[#D4D4D4] bg-[#FAFAFA] p-0.5">
                    {PAPER_TEXTURE_OPTS.map((tex) => (
                      <button
                        key={tex.id}
                        type="button"
                        onClick={() => updatePen({ paperTexture: tex.id })}
                        className={`px-2 py-2 text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                          penConfig.paperTexture === tex.id
                            ? 'bg-[#0A0A0A] text-[#FFFFFF]'
                            : 'text-[#525252] hover:text-[#0A0A0A]'
                        }`}
                      >
                        {tex.label}
                      </button>
                    ))}
                  </div>
                </div>

                <SliderRow
                  label="Intensidad de textura"
                  valueLabel={`${penConfig.textureStrength}%`}
                  value={penConfig.textureStrength}
                  min={0}
                  max={100}
                  onChange={(v) => updatePen({ textureStrength: v })}
                />
                <SliderRow
                  label="Cerdas / Granulado"
                  valueLabel={`${penConfig.bristleGrain}%`}
                  value={penConfig.bristleGrain}
                  min={0}
                  max={100}
                  onChange={(v) => updatePen({ bristleGrain: v })}
                />
                <SliderRow
                  label="Dispersión de posición (Jitter)"
                  valueLabel={`${penConfig.scatterPx} px`}
                  value={penConfig.scatterPx}
                  min={0}
                  max={24}
                  step={0.5}
                  onChange={(v) => updatePen({ scatterPx: v })}
                />
                <SliderRow
                  label="Variación de grosor (Jitter)"
                  valueLabel={`${penConfig.sizeJitter}%`}
                  value={penConfig.sizeJitter}
                  min={0}
                  max={100}
                  onChange={(v) => updatePen({ sizeJitter: v })}
                />
                <SliderRow
                  label="Variación de opacidad (Jitter)"
                  valueLabel={`${penConfig.opacityJitter}%`}
                  value={penConfig.opacityJitter}
                  min={0}
                  max={100}
                  onChange={(v) => updatePen({ opacityJitter: v })}
                />
                <SliderRow
                  label="Suavidad de borde (Difuminado)"
                  valueLabel={`${penConfig.edgeSoftness}%`}
                  value={penConfig.edgeSoftness}
                  min={0}
                  max={100}
                  onChange={(v) => updatePen({ edgeSoftness: v })}
                />
              </>
            )}

            {activeTab === 'efectos' && (
              <>
                <div className="py-2">
                  <span className="mb-2 block text-xs font-medium text-[#0A0A0A]">
                    Patrón de línea (Discontinuidad)
                  </span>
                  <div className="grid grid-cols-4 border border-[#D4D4D4] bg-[#FAFAFA] p-0.5">
                    {DASH_MODE_OPTS.map((dm) => (
                      <button
                        key={dm.id}
                        type="button"
                        onClick={() => updatePen({ dashMode: dm.id })}
                        className={`px-2 py-2 text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                          penConfig.dashMode === dm.id
                            ? 'bg-[#0A0A0A] text-[#FFFFFF]'
                            : 'text-[#525252] hover:text-[#0A0A0A]'
                        }`}
                      >
                        {dm.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="py-2">
                  <span className="mb-2 block text-xs font-medium text-[#0A0A0A]">
                    Trazos paralelos simultáneos
                  </span>
                  <div className="grid grid-cols-3 border border-[#D4D4D4] bg-[#FAFAFA] p-0.5">
                    {PARALLEL_OPTS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => updatePen({ parallelLines: opt.value })}
                        className={`px-2 py-2 text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                          penConfig.parallelLines === opt.value
                            ? 'bg-[#0A0A0A] text-[#FFFFFF]'
                            : 'text-[#525252] hover:text-[#0A0A0A]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <SliderRow
                  label="Separación entre líneas paralelas"
                  valueLabel={`${penConfig.parallelGapPx} px`}
                  value={penConfig.parallelGapPx}
                  min={2}
                  max={18}
                  step={0.5}
                  onChange={(v) => updatePen({ parallelGapPx: v })}
                />

                <div className="py-2">
                  <span className="mb-2 block text-xs font-medium text-[#0A0A0A]">
                    Contorno / Borde del trazo
                  </span>
                  <div className="grid grid-cols-3 border border-[#D4D4D4] bg-[#FAFAFA] p-0.5">
                    {OUTLINE_MODE_OPTS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => updatePen({ outlineMode: opt.id })}
                        className={`px-2 py-2 text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                          penConfig.outlineMode === opt.id
                            ? 'bg-[#0A0A0A] text-[#FFFFFF]'
                            : 'text-[#525252] hover:text-[#0A0A0A]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <SliderRow
                  label="Grosor del contorno / halo"
                  valueLabel={`${penConfig.outlineWidthPx} px`}
                  value={penConfig.outlineWidthPx}
                  min={1}
                  max={8}
                  step={0.5}
                  onChange={(v) => updatePen({ outlineWidthPx: v })}
                />

                <SliderRow
                  label="Sombra desplazada (Relieve)"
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
                  label="Opacidad de sombra"
                  valueLabel={`${penConfig.shadowOpacity}%`}
                  value={penConfig.shadowOpacity}
                  min={0}
                  max={80}
                  onChange={(v) => updatePen({ shadowOpacity: v })}
                />

                <SliderRow
                  label="Estela de destellos / chispas"
                  valueLabel={`${penConfig.sparkleTrail}%`}
                  value={penConfig.sparkleTrail}
                  min={0}
                  max={100}
                  onChange={(v) => updatePen({ sparkleTrail: v })}
                />

                <SliderRow
                  label="Salpicaduras de tinta al deslizar"
                  valueLabel={`${penConfig.splatter}%`}
                  value={penConfig.splatter}
                  min={0}
                  max={100}
                  onChange={(v) => updatePen({ splatter: v })}
                />
              </>
            )}

            {activeTab === 'juego' && (
              <>
                <div className="py-2">
                  <span className="mb-2 block text-xs font-medium text-[#0A0A0A]">
                    Forma del puntero en partida
                  </span>
                  <div className="grid grid-cols-5 border border-[#D4D4D4] bg-[#FAFAFA] p-0.5">
                    {CURSOR_OPTS.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => updatePen({ cursor: c.id })}
                        className={`px-2 py-2 text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                          penConfig.cursor === c.id
                            ? 'bg-[#0A0A0A] text-[#FFFFFF]'
                            : 'text-[#525252] hover:text-[#0A0A0A]'
                        }`}
                      >
                        {c.label}
                      </button>
                    ))}
                  </div>
                </div>

                <SliderRow
                  label="Escala del puntero"
                  valueLabel={`${penConfig.cursorScale}%`}
                  value={penConfig.cursorScale}
                  min={50}
                  max={200}
                  step={5}
                  onChange={(v) => updatePen({ cursorScale: v })}
                />

                <div className="py-2">
                  <span className="mb-2 block text-xs font-medium text-[#0A0A0A]">
                    Comportamiento del rastro en juego
                  </span>
                  <div className="flex flex-wrap border border-[#D4D4D4] bg-[#FAFAFA] p-0.5">
                    {TRAIL_MODE_OPTS.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => onChangeInkTrailMode(m.id)}
                        className={`flex-1 px-2.5 py-2 text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                          inkTrailMode === m.id
                            ? 'bg-[#0A0A0A] text-[#FFFFFF]'
                            : 'text-[#525252] hover:text-[#0A0A0A]'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                <SliderRow
                  label="Duración de desvanecimiento (rastro rápido)"
                  valueLabel={`${penConfig.trailFadeMs} ms`}
                  value={penConfig.trailFadeMs}
                  min={180}
                  max={1200}
                  step={20}
                  onChange={(v) => updatePen({ trailFadeMs: v })}
                />

                <div className="py-2">
                  <span className="mb-2 block text-xs font-medium text-[#0A0A0A]">
                    Estilo de destello al acertar
                  </span>
                  <div className="grid grid-cols-4 border border-[#D4D4D4] bg-[#FAFAFA] p-0.5">
                    {HIT_BURST_OPTS.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => updatePen({ hitBurstStyle: b.id })}
                        className={`px-2 py-2 text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                          penConfig.hitBurstStyle === b.id
                            ? 'bg-[#0A0A0A] text-[#FFFFFF]'
                            : 'text-[#525252] hover:text-[#0A0A0A]'
                        }`}
                      >
                        {b.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="py-2">
                  <span className="mb-2 block text-xs font-medium text-[#0A0A0A]">
                    Reactividad al combo
                  </span>
                  <div className="grid grid-cols-3 border border-[#D4D4D4] bg-[#FAFAFA] p-0.5">
                    {COMBO_REACTIVE_OPTS.map((cr) => (
                      <button
                        key={cr.id}
                        type="button"
                        onClick={() => updatePen({ comboReactive: cr.id })}
                        className={`px-2 py-2 text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                          penConfig.comboReactive === cr.id
                            ? 'bg-[#0A0A0A] text-[#FFFFFF]'
                            : 'text-[#525252] hover:text-[#0A0A0A]'
                        }`}
                      >
                        {cr.label}
                      </button>
                    ))}
                  </div>
                </div>

                <SliderRow
                  label="Expansión de tinta en aciertos Perfecto"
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
      </div>
    </div>
  );

  if (variant === 'modal') {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A0A0A]/45 p-3 sm:p-6">
        {content}
      </div>
    );
  }

  return <main className="w-full bg-[#FAFAFA]">{content}</main>;
}
