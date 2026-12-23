import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { ChangelogEntry, PreJamBaseline } from '../data/changelog';
import type { LevelDifficulty } from '../types/game';

export type Language = 'en' | 'es';

const LANGUAGE_KEY = 'inkbeat-language-v1';

function loadInitialLanguage(): Language {
  try {
    const raw = localStorage.getItem(LANGUAGE_KEY);
    if (raw === 'es' || raw === 'en') return raw;
  } catch {
    // Ignore storage read errors
  }
  return 'en';
}

interface LanguageContextValue {
  lang: Language;
  setLang: (next: Language) => void;
  toggleLang: () => void;
  tr: (en: string, es: string) => string;
}

const LanguageContext = createContext<LanguageContextValue>({
  lang: 'en',
  setLang: () => {},
  toggleLang: () => {},
  tr: (en) => en,
});

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Language>(loadInitialLanguage);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const setLang = useCallback((next: Language) => {
    setLangState(next);
    try {
      localStorage.setItem(LANGUAGE_KEY, next);
    } catch {
      // Ignore storage write errors
    }
  }, []);

  const toggleLang = useCallback(() => {
    setLang(lang === 'en' ? 'es' : 'en');
  }, [lang, setLang]);

  const tr = useCallback(
    (en: string, es: string) => (lang === 'es' ? es : en),
    [lang]
  );

  const value = useMemo(
    () => ({ lang, setLang, toggleLang, tr }),
    [lang, setLang, toggleLang, tr]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): LanguageContextValue {
  return useContext(LanguageContext);
}

export function getStoredLanguage(): Language {
  return loadInitialLanguage();
}

export function translateText(en: string, es: string): string {
  return loadInitialLanguage() === 'es' ? es : en;
}

export function localizeDirectionName(index: number, lang: Language): string {
  const en = ['North', 'Northeast', 'East', 'Southeast', 'South', 'Southwest', 'West', 'Northwest'];
  const es = ['Norte', 'Noreste', 'Este', 'Sureste', 'Sur', 'Suroeste', 'Oeste', 'Noroeste'];
  return (lang === 'es' ? es : en)[index] ?? en[0];
}

export function localizeDifficulty(
  difficulty: LevelDifficulty | undefined,
  lang: Language
): string {
  if (lang === 'en') {
    switch (difficulty) {
      case 'suave':
        return 'Easy';
      case 'intenso':
        return 'Hard';
      case 'maestro':
        return 'Master';
      case 'normal':
      default:
        return 'Normal';
    }
  }
  switch (difficulty) {
    case 'suave':
      return 'Suave';
    case 'intenso':
      return 'Intenso';
    case 'maestro':
      return 'Maestro';
    case 'normal':
    default:
      return 'Normal';
  }
}

const PRESET_NAME_ES: Record<string, string> = {
  'sumi-clasico': 'Pincel Sumi',
  'pluma-g': 'Pluma G (Manga)',
  'caligrafia-bisel': 'Caligrafía Biselada',
  estilografo: 'Estilógrafo Técnico',
  'kasure-seco': 'Pincel Seco (Kasure)',
  'carboncillo-aspero': 'Carboncillo Áspero',
  'aerografo-tinta': 'Aguada / Aerógrafo',
  'punteado-ritmo': 'Punteado Rítmico',
  'pluma-hueca': 'Pluma Hueca (Contorno)',
  'doble-pluma': 'Doble Pluma Paralela',
  'trama-manga': 'Trama Manga (Puntos)',
  'indigo-washi': 'Tinta Índigo Washi',
  'linea-discontinua': 'Pentagrama Discontinuo',
  'pincel-diamante': 'Estampado Diamante',
  'relieve-indigo': 'Tinta en Relieve',
  'cinta-cromatica': 'Cinta Cromática',
  'sello-bermellon': 'Sello Bermellón (Hanko)',
  'bambu-jade': 'Bambú Jade',
  'atardecer-bicolor': 'Degradado Atardecer',
  'resplandor-violeta': 'Resplandor Violeta',
  'estrella-fuga': 'Gel Estelar',
  'corazon-sello': 'Sello de Corazón',
  'pulso-velocidad': 'Tinta de Velocidad',
  'aguada-humeda': 'Aguada Húmeda',
  'lapiz-2b': 'Lápiz Grafito 2B',
  'pastel-oleo': 'Pastel al Óleo',
  'pluma-tintero': 'Pluma con Tintero',
  'bambu-hoja': 'Pincel Hoja de Bambú',
  'boceto-cruzado': 'Pluma Rayado Cruzado',
  'sakura-sello': 'Flor de Cerezo (Sakura)',
};

export function localizePresetName(id: string, fallback: string, lang: Language): string {
  if (lang === 'en') return fallback;
  return PRESET_NAME_ES[id] ?? fallback;
}

const TIP_SHAPE_EN: Record<string, string> = {
  redondo: 'Round',
  lapiz: 'Pencil',
  cincel: 'Chisel',
  cerdas: 'Bristles',
  aerosol: 'Spray',
  cuadrado: 'Square',
  diamante: 'Diamond',
  caligrafico: 'Ink cross',
  hoja: 'Leaf',
  flor: 'Blossom',
  estrella: 'Star',
  corazon: 'Heart',
};

const TIP_SHAPE_ES: Record<string, string> = {
  redondo: 'Redonda',
  lapiz: 'Lápiz',
  cincel: 'Bisel',
  cerdas: 'Cerdas',
  aerosol: 'Aerosol',
  cuadrado: 'Cuadrada',
  diamante: 'Diamante',
  caligrafico: 'Cruz tinta',
  hoja: 'Hoja',
  flor: 'Flor',
  estrella: 'Estrella',
  corazon: 'Corazón',
};

export function localizeTipShape(shape: string, lang: Language): string {
  if (lang === 'en') return TIP_SHAPE_EN[shape] ?? shape;
  return TIP_SHAPE_ES[shape] ?? shape;
}

export const CHANGELOG_ENTRIES_ES: ChangelogEntry[] = [
  {
    version: '1.0',
    label: 'Edición Final / Jam',
    date: 'Dic 2026',
    summary:
      'Rediseño completo de papel y escritorio en toda la app, modo Dibujar donde sea, mejoras jugables y de edición, y más personalización de pinceles.',
    sections: [
      {
        heading: 'Rediseño Visual y Menú',
        items: [
          'Se reconstruyó el menú principal como hojas de papel algodón sobre un escritorio oscuro mate, con vista previa en vivo del pincel y cinta adhesiva.',
          'Se extendió el tema de papel y escritorio a cada pantalla: Componer, Estudio de Pinceles, Tutorial, Resultados, ambos editores, ambos modos de juego y ajustes.',
          'Se añadió un banner editorial ilustrado de Edición Game Jam con sello bermellón en ambos menús principales.',
          'Se movió el cambio entre menú Clásico y menú Escritorio a Ajustes guardando tu preferencia localmente.',
          'Soporte bilingüe completo con cambio instantáneo entre Inglés (por defecto) y Español.',
        ],
      },
      {
        heading: 'Modo Dibujo y Pulido Jugable',
        items: [
          'El juego se enmarca en una hoja de papel táctil, o pasa automáticamente a video completo sin recortes y oscurecido cuando el nivel tiene video de fondo.',
          'Se añadió el modificador Dibujar donde sea (Emparejar forma) para trazar desde cualquier punto del lienzo manteniendo la forma y el ritmo.',
          'El relleno de progreso ahora usa el color y estilo de tu pincel activo en lugar de tinta negra plana.',
          'Se unificó el Estabilizador de Trazo en escala 0–5 en el Estudio de Pinceles, Editor de Dibujo y gameplay en vivo.',
          'Se mejoró la detección de pausas con marcadores de Pausa sobre el trazado y una barra de progreso navegable en el HUD.',
        ],
      },
      {
        heading: 'Estudio de Pinceles Ampliado',
        items: [
          '12 formas de punta (Lápiz, Hoja, Flor, Estrella, Corazón y más) y 30 presets listos para usar incluyendo Lápiz 2B, Pastel al Óleo, Pluma con Tintero, Hoja de Bambú, Rayado Cruzado y Sakura.',
          'Medios secos con grano real de papel: Grafito, Pastel al Óleo y Rayado Cruzado con escala de textura ajustable.',
          'Modos de color reactivos a Velocidad, Presión y Dirección, además de Variación de Matiz, Gota de tinta inicial y Fibras secas al final del trazo.',
          'Modos de fusión (Normal, Multiplicar, Luminoso), Cinta Eco secundaria, Resplandor suave para videos, Sangrado en papel, Borde húmedo y formas de destello.',
          '8 cursores en juego (incluyendo Lápiz, Pluma y Anillo) con modo de color Principal, Secundario o Alto Contraste.',
        ],
      },
      {
        heading: 'Editores y Línea de Tiempo',
        items: [
          'Se añadió enderezado automático en el Editor de Dibujo para tramos rectos y esquinas o cambios bruscos de dirección.',
          'Se reemplazó la barra horizontal pequeña del Editor de 8 Direcciones por un deslizador panorámico táctil de toda la canción y saltos de -5s / +5s.',
          'Se fijó el panel de grabación en vivo a la izquierda y se amplía cuando grabas en directo.',
          'Se integró este historial de cambios con una lista comparativa de lo que ya existía antes de la jam.',
        ],
      },
    ],
  },
];

export const PRE_JAM_BASELINE_ES: PreJamBaseline = {
  label: 'Antes de la Jam (Base Beta)',
  date: 'Pre-Jam',
  summary:
    'Motor rítmico base, editores, gestión de audio e interfaz monocromática inicial que ya existían antes de empezar la Game Jam.',
  sections: [
    {
      heading: 'Modos Jugables',
      items: [
        'Modo rítmico de 8 Direcciones con pad direccional, entrada por teclado/ratón/táctil, ventanas de precisión, combo y calificación.',
        'Modo Dibujo en Tiempo Real con guías continuas curvas, tolerancia de corredor y relleno de progreso básico.',
        'Asistencias y modificadores base: Modo Auto, Velocidad, Ancho de corredor, guías/estelas y Supervivencia (Vida / Muerte súbita).',
        'Pantalla de Resultados con puntuación, precisión, combo y desglose de aciertos.',
      ],
    },
    {
      heading: 'Editores y Formato de Niveles',
      items: [
        'Editor original de 8 Direcciones con cuadrícula temporal, onda de audio, flechas, cadenas mantenidas y grabación en vivo.',
        'Editor original de Dibujo con grabación a mano alzada, suavizado básico, borrado de segmentos y limpiar/rehacer.',
        'Biblioteca local con subida de audio, IndexedDB, metadatos, portada/video de fondo e importación/exportación .sumibeat.json.',
      ],
    },
    {
      heading: 'Estudio de Pinceles (Versión Inicial)',
      items: [
        'Estudio monocromático clásico con 20 presets, pinceles guardados, paleta de color, presión/afinado, 7 formas de punta, texturas de papel, guiones/paralelas y 5 cursores.',
        'Compartir pinceles mediante tarjetas QR compactas y exportación/importación .sumibrush y packs.',
      ],
    },
    {
      heading: 'Interfaz y Guías Originales',
      items: [
        'Interfaz clásica plana en blanco y negro con navegación superior y textos inicialmente en español.',
        'Tutorial básico dentro de la app explicando los modos de 8 Direcciones y Dibujo.',
      ],
    },
  ],
};
