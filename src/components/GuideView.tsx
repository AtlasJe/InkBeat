import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Eye, Play, RotateCcw } from 'lucide-react';
import { AudioEngine } from '../lib/audioEngine';
import { useLanguage } from '../lib/i18n';
import { InkFXLayer, InkTrailEngine } from '../lib/inkTrail';
import {
  angularDiffRad,
  DIRECTIONS,
  vectorToDirection,
  type DirectionIndex,
} from '../types/game';
import {
  InkBrushUnderline,
  InkChoiceButton,
  InkCompassDoodle,
  InkSealStamp,
  InkStrokeRule,
} from './InkSketchPrimitives';

interface GuideViewProps {
  theme?: 'desk' | 'classic';
  onCreateNew: () => void;
  onBack: () => void;
}

type DirPlayableLessonIndex = 0 | 1 | 2 | 3 | 4 | 5;
type DirLessonIndex = DirPlayableLessonIndex | 6;

interface TimedBeatNote {
  id: number;
  direction: DirectionIndex;
  targetOffsetMs: number;
  resolved: boolean;
}

const CATCH_SEQUENCE: Array<{ direction: DirectionIndex; offsetMs: number }> = [
  { direction: 2, offsetMs: 1200 },
  { direction: 3, offsetMs: 2450 },
];

const TIMED_SEQUENCE: Array<{ direction: DirectionIndex; offsetMs: number }> = [
  { direction: 0, offsetMs: 1100 },
  { direction: 2, offsetMs: 2150 },
  { direction: 4, offsetMs: 3200 },
  { direction: 6, offsetMs: 4250 },
];

export function GuideView({ theme = 'classic', onCreateNew, onBack }: GuideViewProps) {
  const isDesk = theme === 'desk';
  const { tr } = useLanguage();

  const steps = [
    {
      n: '01',
      title: tr('Upload audio', 'Sube tu audio'),
      desc: tr(
        'MP3, WAV, or OGG file stored locally on your device.',
        'Archivo MP3, WAV u OGG guardado localmente en tu dispositivo.'
      ),
    },
    {
      n: '02',
      title: tr('Select mode', 'Elige modo'),
      desc: tr(
        '8 Directions (swipe, catch & stretch) or Real-time Draw.',
        '8 Direcciones (deslizar, mantener y estirar) o Dibujo en tiempo real.'
      ),
    },
    {
      n: '03',
      title: tr('Compose', 'Compón'),
      desc: tr(
        'Use the waveform timeline or live record with stabilizer.',
        'Usa la línea de tiempo o graba en vivo con estabilizador.'
      ),
    },
    {
      n: '04',
      title: tr('Play or export', 'Juega o exporta'),
      desc: tr(
        'Enable visual aids, Auto Mode, or export as .sumibeat.json.',
        'Activa ayudas visuales, Modo Auto o exporta en .sumibeat.json.'
      ),
    },
  ];

  if (isDesk) {
    return (
      <main className="w-full space-y-7">
        {/* Top Intro & Workflow Sheet */}
        <section className="paper-sheet paper-stack paper-ruled relative p-5 sm:p-7 lg:-rotate-[0.35deg]">
          <div
            aria-hidden="true"
            className="desk-tape pointer-events-none absolute -top-3 left-1/2 h-6 w-20 -translate-x-1/2 -rotate-[1.5deg]"
          />

          <button
            type="button"
            onClick={onBack}
            className="mb-3 inline-flex items-center gap-1.5 text-[15px] font-semibold text-[#171513] underline decoration-[#171513]/40 underline-offset-4 cursor-pointer hover:decoration-[#171513]"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>{tr('Back to menu', 'Volver al menú')}</span>
          </button>

          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <h1 className="font-display text-4xl leading-none font-bold tracking-tight text-[#171513] [text-wrap:balance]">
                {tr('InkBeat Interactive Tutorial', 'Tutorial Interactivo de InkBeat')}
              </h1>
              <p className="mt-2 max-w-3xl text-[15px] leading-relaxed text-[#57524C]">
                {tr(
                  'There are no pre-made songs: upload your own MP3, WAV, or OGG audio file and compose from scratch. Practice each mechanic here with touch or stylus before creating your first beatmap.',
                  'No hay canciones prefabricadas: sube tu propio archivo MP3, WAV u OGG y compón desde cero. Practica cada mecánica aquí con el dedo o stylus antes de crear tu primer nivel.'
                )}
              </p>
            </div>
            <InkCompassDoodle className="hidden h-15 w-15 shrink-0 opacity-80 sm:block" />
          </div>

          <InkStrokeRule className="my-4" />

          {/* 4-step handwritten workflow directly on ruled paper */}
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 sm:gap-6">
            {steps.map((step) => (
              <div key={step.n} className="min-w-0">
                <div className="inline-flex items-baseline gap-1.5">
                  <span className="font-display text-xl leading-none font-bold text-[#9E2A2B]">
                    {step.n}
                  </span>
                  <span className="h-[1.5px] w-4 bg-[#171513]/25" />
                </div>
                <div className="mt-0.5 font-display text-2xl leading-none font-bold text-[#171513]">
                  {step.title}
                </div>
                <p className="mt-1 text-[14px] leading-snug text-[#57524C]">{step.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Interactive Practice Sheets Side-by-Side on the Desk */}
        <div className="grid items-start gap-7 md:grid-cols-2 lg:gap-8">
          <DirectionsTutorialSandbox theme={theme} />
          <DrawTutorialSandbox theme={theme} />
        </div>

        {/* Two Reference Notebook Sheets */}
        <div className="grid items-start gap-7 md:grid-cols-2 lg:gap-8">
          <section className="paper-sheet paper-notebook relative space-y-4 p-5 sm:p-7 lg:rotate-[0.45deg]">
            <div
              aria-hidden="true"
              className="desk-tape pointer-events-none absolute -top-2.5 right-8 h-5 w-16 rotate-[3deg]"
            />
            <div>
              <h2 className="font-display text-2xl leading-none font-bold text-[#171513] sm:text-3xl">
                {tr('01. 8 Directions Mode', '01. Modo 8 Direcciones')}
              </h2>
              <InkBrushUnderline className="mt-1.5 max-w-[165px] opacity-80" />
            </div>
            <p className="text-[15px] leading-relaxed text-[#57524C]">
              {tr(
                'The central compass points toward one of the eight cardinal and diagonal directions in sync with your music.',
                'La brújula central apunta hacia una de las ocho direcciones cardinales y diagonales en sincronía con tu música.'
              )}
            </p>
            <ul className="space-y-2.5 text-[15px] text-[#171513]">
              <li className="border-t border-[#171513]/12 pt-2.5">
                <strong className="font-semibold">
                  {tr('Swipe to the beat:', 'Desliza al ritmo:')}
                </strong>{' '}
                {tr(
                  'quickly swipe toward the indicated direction right as the pulse ring touches the compass edge.',
                  'desliza rápido hacia la dirección indicada justo cuando el anillo de pulso toca el borde de la brújula.'
                )}
              </li>
              <li className="border-t border-[#171513]/12 pt-2.5">
                <strong className="font-semibold">
                  {tr('Catch notes (Diamond):', 'Notas de mantener (Rombo):')}
                </strong>{' '}
                {tr(
                  'rest your finger or stylus inside the highlighted crimson sector when the diamond arrives — no swipe needed.',
                  'apoya y mantén tu dedo o stylus dentro del sector rojo iluminado cuando llegue el rombo, sin deslizar.'
                )}
              </li>
              <li className="border-t border-[#171513]/12 pt-2.5">
                <strong className="font-semibold">
                  {tr('Stretch notes (Follow tip):', 'Notas de estirar (Sigue la punta):')}
                </strong>{' '}
                {tr(
                  'press the inner start ring and slowly track the moving crimson arrow tip out to the edge; waiting only at the end will miss.',
                  'pulsa la base interior y acompaña despacio la punta roja hasta el borde; quedarte solo al final contará como fallo.'
                )}
              </li>
              <li className="border-t border-[#171513]/12 pt-2.5">
                <strong className="font-semibold">
                  {tr('Stacked arrows (×2, ×3):', 'Flechas apiladas (×2, ×3):')}
                </strong>{' '}
                {tr(
                  'when multiple arrows arrive in the same direction, they separate laterally with white outlines, sequence badges, and multiplier counts.',
                  'cuando llegan varias flechas en la misma dirección, se separan lateralmente con contorno blanco, número de orden y multiplicador.'
                )}
              </li>
              <li className="border-t border-[#171513]/12 pt-2.5">
                <strong className="font-semibold">
                  {tr('Full visual & chart editor:', 'Editor visual y de nivel:')}
                </strong>{' '}
                {tr(
                  'switch cleanly between charting notes on the waveform (with BPM grid & live pad recording) and painting visual darkening sections.',
                  'alterna fácil entre chartear notas sobre la onda (con cuadrícula BPM y pad en vivo) y personalizar efectos visuales por secciones.'
                )}
              </li>
            </ul>
          </section>

          <section className="paper-sheet paper-notebook relative space-y-4 p-5 sm:p-7 lg:-rotate-[0.45deg]">
            <div
              aria-hidden="true"
              className="desk-tape pointer-events-none absolute -top-2.5 left-8 h-5 w-16 -rotate-[3deg]"
            />
            <div>
              <h2 className="font-display text-2xl leading-none font-bold text-[#171513] sm:text-3xl">
                {tr('02. Real-time Draw Mode', '02. Modo Dibujo en Tiempo Real')}
              </h2>
              <InkBrushUnderline className="mt-1.5 max-w-[185px] opacity-80" />
            </div>
            <p className="text-[15px] leading-relaxed text-[#57524C]">
              {tr(
                'Continuous rhythmic calligraphy with a single active stroke at a time and adaptable lateral tolerance.',
                'Caligrafía rítmica continua con un único trazo activo a la vez y tolerancia lateral adaptable.'
              )}
            </p>
            <ul className="space-y-2.5 text-[15px] text-[#171513]">
              <li className="border-t border-[#171513]/12 pt-2.5">
                <strong className="font-semibold">
                  {tr('Expanded corridor:', 'Corredor ampliado:')}
                </strong>{' '}
                {tr(
                  'recorded strokes expand into a fairway corridor; adjust tolerance with modifiers before or during pauses.',
                  'los trazos grabados forman un corredor guía; ajusta su anchura con los modificadores antes o durante las pausas.'
                )}
              </li>
              <li className="border-t border-[#171513]/12 pt-2.5">
                <strong className="font-semibold">
                  {tr('Pauses and speed curves:', 'Pausas y curvas de velocidad:')}
                </strong>{' '}
                {tr(
                  'the chart records whether you held still or accelerated; if you lag behind, the guide prompts you to speed up.',
                  'el mapa guarda si te detuviste o aceleraste; si te quedas atrás, la guía te avisará para acelerar.'
                )}
              </li>
              <li className="border-t border-[#171513]/12 pt-2.5">
                <strong className="font-semibold">
                  {tr('Stabilizer and live editing:', 'Estabilizador y edición en vivo:')}
                </strong>{' '}
                {tr(
                  'select stabilizer strength (0 to 5) when recording, erase specific segments, or wipe clean and redraw.',
                  'elige intensidad de estabilizador (de 0 a 5) al grabar, borra tramos concretos o limpia y vuelve a trazar.'
                )}
              </li>
            </ul>
          </section>
        </div>

        {/* Bottom Compact Desk Slip CTA */}
        <section className="paper-sheet relative flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-7 lg:rotate-[0.2deg]">
          <p className="text-[15px] text-[#57524C]">
            {tr(
              'Toggle visual guides and ink trails anytime, test beatmaps in Auto Mode, and export your creations as .sumibeat.json.',
              'Activa o desactiva guías visuales y estelas de tinta cuando quieras, prueba mapas en Modo Auto y exporta en .sumibeat.json.'
            )}
          </p>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onBack}
              className="ink-btn-outline min-h-[42px] px-4 py-2 text-[15px] font-medium whitespace-nowrap cursor-pointer"
            >
              {tr('Main menu', 'Menú principal')}
            </button>
            <button
              type="button"
              onClick={onCreateNew}
              className="ink-btn-fill min-h-[42px] px-5 py-2 text-[15px] font-semibold whitespace-nowrap cursor-pointer"
            >
              {tr('Create Beatmap', 'Crear Nivel')}
            </button>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="w-full px-3.5 py-4 sm:px-5 sm:py-6">
      <div className="mb-6 border-b border-[#E5E5E5] pb-5">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-[#0A0A0A] [text-wrap:balance]">
              {tr('InkBeat Interactive Tutorial', 'Tutorial Interactivo de InkBeat')}
            </h1>
            <p className="mt-2 text-xs leading-relaxed text-[#525252] sm:text-sm">
              {tr(
                'There are no pre-made songs: upload your own MP3, WAV, or OGG audio file and compose from scratch. Practice each mechanic here with touch or stylus before creating your first beatmap.',
                'No hay canciones prefabricadas: sube tu propio archivo MP3, WAV u OGG y compón desde cero. Practica cada mecánica aquí con el dedo o stylus antes de crear tu primer nivel.'
              )}
            </p>
          </div>
        </div>

        {/* 4-step studio workflow */}
        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {steps.map((step) => (
            <div
              key={step.n}
              className="border border-[#E5E5E5] bg-[#FFFFFF] px-3.5 py-3"
            >
              <div className="font-mono text-[11px] font-bold text-[#78716C]">{step.n}</div>
              <div className="mt-0.5 font-display text-sm font-semibold text-[#0A0A0A]">
                {step.title}
              </div>
              <p className="mt-1.5 text-[11px] leading-snug text-[#525252]">
                {step.desc}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Interactive Practice Sandboxes */}
      <div className="grid gap-5 md:grid-cols-2">
        <DirectionsTutorialSandbox theme={theme} />
        <DrawTutorialSandbox theme={theme} />
      </div>

      {/* Mode Rules & Editor Reference (no mode icons) */}
      <div className="mt-8 grid gap-5 md:grid-cols-2 md:gap-8">
        <section className="sumi-sheet space-y-4 border border-[#E5E5E5] bg-[#FFFFFF] p-5 sm:p-6">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#0A0A0A] sm:text-xl">
              {tr('01. 8 Directions Mode', '01. Modo 8 Direcciones')}
            </h2>
          </div>
          <p className="text-sm leading-relaxed text-[#525252]">
            {tr(
              'The central compass points toward one of the eight cardinal and diagonal directions in sync with your music.',
              'La brújula central apunta hacia una de las ocho direcciones cardinales y diagonales en sincronía con tu música.'
            )}
          </p>
          <ul className="space-y-2.5 text-sm text-[#0A0A0A]">
            <li className="border-t border-[#F0F0F0] pt-2.5">
              <strong className="font-semibold">
                {tr('Swipe to the beat:', 'Desliza al ritmo:')}
              </strong>{' '}
              {tr(
                'quickly swipe toward the indicated direction right as the pulse ring touches the compass edge.',
                'desliza rápido hacia la dirección indicada justo cuando el anillo de pulso toca el borde de la brújula.'
              )}
            </li>
            <li className="border-t border-[#F0F0F0] pt-2.5">
              <strong className="font-semibold">
                {tr('Catch notes (Diamond):', 'Notas de mantener (Rombo):')}
              </strong>{' '}
              {tr(
                'rest your finger or stylus inside the highlighted crimson sector when the diamond arrives — no swipe needed.',
                'apoya y mantén tu dedo o stylus dentro del sector rojo iluminado cuando llegue el rombo, sin deslizar.'
              )}
            </li>
            <li className="border-t border-[#F0F0F0] pt-2.5">
              <strong className="font-semibold">
                {tr('Stretch notes (Follow tip):', 'Notas de estirar (Sigue la punta):')}
              </strong>{' '}
              {tr(
                'press the inner start ring and slowly track the moving crimson arrow tip out to the edge; waiting only at the end will miss.',
                'pulsa la base interior y acompaña despacio la punta roja hasta el borde; quedarte solo al final contará como fallo.'
              )}
            </li>
            <li className="border-t border-[#F0F0F0] pt-2.5">
              <strong className="font-semibold">
                {tr('Stacked arrows (×2, ×3):', 'Flechas apiladas (×2, ×3):')}
              </strong>{' '}
              {tr(
                'when multiple arrows arrive in the same direction, they separate laterally with white outlines, sequence badges, and multiplier counts.',
                'cuando llegan varias flechas en la misma dirección, se separan lateralmente con contorno blanco, número de orden y multiplicador.'
              )}
            </li>
            <li className="border-t border-[#F0F0F0] pt-2.5">
              <strong className="font-semibold">
                {tr('Full visual & chart editor:', 'Editor visual y de nivel:')}
              </strong>{' '}
              {tr(
                'switch cleanly between charting notes on the waveform (with BPM grid & live pad recording) and painting visual darkening sections.',
                'alterna fácil entre chartear notas sobre la onda (con cuadrícula BPM y pad en vivo) y personalizar efectos visuales por secciones.'
              )}
            </li>
          </ul>
        </section>

        <section className="sumi-sheet space-y-4 border border-[#E5E5E5] bg-[#FFFFFF] p-5 sm:p-6">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#0A0A0A] sm:text-xl">
              {tr('02. Real-time Draw Mode', '02. Modo Dibujo en Tiempo Real')}
            </h2>
          </div>
          <p className="text-sm leading-relaxed text-[#525252]">
            {tr(
              'Continuous rhythmic calligraphy with a single active stroke at a time and adaptable lateral tolerance.',
              'Caligrafía rítmica continua con un único trazo activo a la vez y tolerancia lateral adaptable.'
            )}
          </p>
          <ul className="space-y-2.5 text-sm text-[#0A0A0A]">
            <li className="border-t border-[#F0F0F0] pt-2.5">
              <strong className="font-semibold">
                {tr('Expanded corridor:', 'Corredor ampliado:')}
              </strong>{' '}
              {tr(
                'recorded strokes expand into a fairway corridor; adjust tolerance with modifiers before or during pauses.',
                'los trazos grabados forman un corredor guía; ajusta su anchura con los modificadores antes o durante las pausas.'
              )}
            </li>
            <li className="border-t border-[#F0F0F0] pt-2.5">
              <strong className="font-semibold">
                {tr('Pauses and speed curves:', 'Pausas y curvas de velocidad:')}
              </strong>{' '}
              {tr(
                'the chart records whether you held still or accelerated; if you lag behind, the guide prompts you to speed up.',
                'el mapa guarda si te detuviste o aceleraste; si te quedas atrás, la guía te avisará para acelerar.'
              )}
            </li>
            <li className="border-t border-[#F0F0F0] pt-2.5">
              <strong className="font-semibold">
                {tr('Stabilizer and live editing:', 'Estabilizador y edición en vivo:')}
              </strong>{' '}
              {tr(
                'select stabilizer strength (0 to 5) when recording or playing, erase specific segments, or wipe clean and redraw.',
                'elige intensidad de estabilizador (0 a 5) al grabar o jugar, borra tramos concretos o limpia y vuelve a trazar.'
              )}
            </li>
          </ul>
        </section>
      </div>

      <div className="mt-6 flex flex-col gap-3 border-t border-[#E5E5E5] pt-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs sm:text-sm text-[#525252]">
          {tr(
            'Toggle visual guides and ink trails anytime, test beatmaps in Auto Mode, and export your creations as .sumibeat.json.',
            'Activa o desactiva guías visuales y estelas de tinta cuando quieras, prueba mapas en Modo Auto y exporta en .sumibeat.json.'
          )}
        </p>
        <div className="grid grid-cols-2 gap-2.5 sm:flex sm:shrink-0">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[44px] rounded-md border border-[#D4D4D4] bg-[#FFFFFF] px-4 py-2 text-xs sm:text-sm font-medium text-[#0A0A0A] whitespace-nowrap cursor-pointer hover:bg-[#F5F5F5]"
          >
            {tr('Library', 'Biblioteca')}
          </button>
          <button
            type="button"
            onClick={onCreateNew}
            className="min-h-[44px] rounded-md bg-[#0A0A0A] px-4 py-2 text-xs sm:text-sm font-medium text-[#FFFFFF] whitespace-nowrap cursor-pointer hover:bg-[#262626]"
          >
            {tr('Create Beatmap', 'Crear Nivel')}
          </button>
        </div>
      </div>
    </main>
  );
}

function DirectionsTutorialSandbox({ theme = 'classic' }: { theme?: 'desk' | 'classic' }) {
  const isDesk = theme === 'desk';
  const { lang, tr } = useLanguage();
  const isDeskRef = useRef(isDesk);
  isDeskRef.current = isDesk;
  const langRef = useRef(lang);
  langRef.current = lang;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const inkRef = useRef(new InkTrailEngine());
  const fxRef = useRef(new InkFXLayer());
  const sfxRef = useRef<AudioEngine | null>(null);

  const [lesson, setLesson] = useState<DirLessonIndex>(0);
  const [completedLessons, setCompletedLessons] = useState<Set<DirPlayableLessonIndex>>(() => new Set());
  const [stackHits, setStackHits] = useState(0);
  const [catchHits, setCatchHits] = useState(0);
  const [timedHits, setTimedHits] = useState(0);
  const [showDemo, setShowDemo] = useState(false);

  const lessonRef = useRef(lesson);
  lessonRef.current = lesson;
  const stackHitsRef = useRef(stackHits);
  stackHitsRef.current = stackHits;
  const catchHitsRef = useRef(catchHits);
  catchHitsRef.current = catchHits;
  const timedHitsRef = useRef(timedHits);
  timedHitsRef.current = timedHits;
  const showDemoRef = useRef(showDemo);
  showDemoRef.current = showDemo;

  const catchRunRef = useRef<{
    startedAtMs: number;
    notes: TimedBeatNote[];
  }>({
    startedAtMs: 0,
    notes: [],
  });

  const stretchRef = useRef<{
    active: boolean;
    startedAtMs: number;
    trackedMs: number;
    minProj: number;
    maxProj: number;
    lastMs: number;
    trackingNow: boolean;
    warnedJumpEnd: boolean;
  }>({
    active: false,
    startedAtMs: 0,
    trackedMs: 0,
    minProj: Infinity,
    maxProj: -Infinity,
    lastMs: 0,
    trackingNow: false,
    warnedJumpEnd: false,
  });

  const timedRunRef = useRef<{
    startedAtMs: number;
    notes: TimedBeatNote[];
  }>({
    startedAtMs: 0,
    notes: [],
  });

  const feedbackRef = useRef<{
    text: string;
    subtext?: string;
    tone?: 'good' | 'miss';
    createdAtMs: number;
  } | null>(null);
  const ptrRef = useRef({
    isDown: false,
    downX: 0,
    downY: 0,
    curX: 0,
    curY: 0,
    liveDir: null as DirectionIndex | null,
  });

  useEffect(() => {
    const engine = new AudioEngine();
    sfxRef.current = engine;
    return () => engine.dispose();
  }, []);

  const startCatchSequence = () => {
    catchRunRef.current = {
      startedAtMs: performance.now(),
      notes: CATCH_SEQUENCE.map((item, idx) => ({
        id: idx,
        direction: item.direction,
        targetOffsetMs: item.offsetMs,
        resolved: false,
      })),
    };
    setCatchHits(0);
    catchHitsRef.current = 0;
  };

  const resetStretchState = () => {
    stretchRef.current = {
      active: false,
      startedAtMs: 0,
      trackedMs: 0,
      minProj: Infinity,
      maxProj: -Infinity,
      lastMs: 0,
      trackingNow: false,
      warnedJumpEnd: false,
    };
  };

  const startTimedSequence = () => {
    timedRunRef.current = {
      startedAtMs: performance.now(),
      notes: TIMED_SEQUENCE.map((item, idx) => ({
        id: idx,
        direction: item.direction,
        targetOffsetMs: item.offsetMs,
        resolved: false,
      })),
    };
    setTimedHits(0);
    timedHitsRef.current = 0;
  };

  const markLessonCompleted = (doneId: DirPlayableLessonIndex) => {
    setCompletedLessons((prev) => {
      if (prev.has(doneId)) return prev;
      const next = new Set(prev);
      next.add(doneId);
      return next;
    });
  };

  const selectLesson = (target: DirLessonIndex, resetProgress = false) => {
    if (resetProgress) {
      setCompletedLessons(new Set());
    }
    setLesson(target);
    lessonRef.current = target;
    setStackHits(0);
    stackHitsRef.current = 0;
    setCatchHits(0);
    catchHitsRef.current = 0;
    setShowDemo(false);
    resetStretchState();
    feedbackRef.current = null;
    inkRef.current.clear();
    fxRef.current.clear();
    if (target === 3) {
      startCatchSequence();
    } else if (target === 5) {
      startTimedSequence();
    }
  };

  const hintText =
    lesson === 0
      ? tr('Lesson 1: Quickly swipe up (↑ N) inside the box.', 'Lección 1: Desliza rápido hacia arriba (↑ N) dentro del cuadro.')
      : lesson === 1
        ? tr('Lesson 2: Now swipe diagonally up-right (↗ NE).', 'Lección 2: Ahora desliza en diagonal arriba-derecha (↗ NE).')
        : lesson === 2
          ? stackHits >= 1
            ? tr('One more! Quickly swipe right (→) again.', '¡Una más! Desliza rápido hacia la derecha (→) de nuevo.')
            : tr('Lesson 3: 2 stacked arrows (×2). Swipe right (→) twice in succession.', 'Lección 3: 2 flechas apiladas (×2). Desliza a la derecha (→) dos veces seguidas.')
          : lesson === 3
            ? tr(
                'Lesson 4 (Catch): No swipe! Hold your finger/stylus inside the highlighted crimson sector (→ then ↘) as each diamond arrives.',
                'Lección 4 (Mantener): ¡Sin deslizar! Mantén tu dedo o stylus dentro del sector rojo (→ y luego ↘) cuando llegue cada rombo.'
              )
            : lesson === 4
              ? tr(
                  'Lesson 5 (Stretch): Press the inner start point (→) and slowly follow the moving tip to the rim. Waiting at the end will miss!',
                  'Lección 5 (Estirar): Pulsa en la base interior (→) y sigue despacio la punta en movimiento hasta el borde. ¡Quedarse al final falla!'
                )
              : lesson === 5
                ? tr('Lesson 6: Swipe in each direction right as the ring reaches the compass edge.', 'Lección 6: Desliza en cada dirección justo cuando el anillo toca el borde.')
                : tr('All 8 Directions lessons completed!', '¡Completaste todas las lecciones de 8 Direcciones!');

  useEffect(() => {
    let raf = 0;
    const APPROACH_MS = 1100;
    const MISS_MS = 320;

    const render = () => {
      const canvas = canvasRef.current;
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
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            const w = rect.width;
            const h = rect.height;
            const cx = w / 2;
            const cy = h / 2;
            const compassR = Math.min(w * 0.33, h * 0.34, 108);
            const nowMs = performance.now();

            const desk = isDeskRef.current;
            const inkColor = desk ? '#171513' : '#0A0A0A';
            const paperColor = desk ? '#FAF8F2' : '#FFFFFF';
            const inkRgb = desk ? '23, 21, 19' : '10, 10, 10';
            const stampAccent = desk ? '#9E2A2B' : '#0A0A0A';

            ctx.fillStyle = desk ? '#FAF8F2' : '#FAFAFA';
            ctx.fillRect(0, 0, w, h);

            if (desk) {
              ctx.fillStyle = 'rgba(23, 21, 19, 0.032)';
              const step = 24;
              for (let gx = step / 2; gx < w; gx += step) {
                for (let gy = step / 2; gy < h; gy += step) {
                  ctx.fillRect(gx, gy, 1.2, 1.2);
                }
              }

              // Corner drafting registration brackets
              const pad = 12;
              const arm = 10;
              ctx.strokeStyle = 'rgba(23, 21, 19, 0.2)';
              ctx.lineWidth = 1.25;
              ctx.beginPath();
              ctx.moveTo(pad, pad + arm);
              ctx.lineTo(pad, pad);
              ctx.lineTo(pad + arm, pad);
              ctx.moveTo(w - pad - arm, pad);
              ctx.lineTo(w - pad, pad);
              ctx.lineTo(w - pad, pad + arm);
              ctx.moveTo(pad, h - pad - arm);
              ctx.lineTo(pad, h - pad);
              ctx.lineTo(pad + arm, h - pad);
              ctx.moveTo(w - pad - arm, h - pad);
              ctx.lineTo(w - pad, h - pad);
              ctx.lineTo(w - pad, h - pad - arm);
              ctx.stroke();
            }

            const curLesson = lessonRef.current;
            const p = ptrRef.current;

            // Highlight target sector in static lessons (0, 1, 2, 4) or active timed/catch note (3, 5)
            let activeHighlightDir: DirectionIndex | null =
              curLesson === 0 ? 0 : curLesson === 1 ? 1 : curLesson === 2 || curLesson === 4 ? 2 : null;
            let primaryTimedDt: number | null = null;
            let primaryCatchDt: number | null = null;

            if (curLesson === 3) {
              const run = catchRunRef.current;
              const elapsed = nowMs - run.startedAtMs;
              const distFromCenter = Math.hypot(p.curX - cx, p.curY - cy);
              const ptrAngle = Math.atan2(p.curY - cy, p.curX - cx);
              const ptrSector =
                distFromCenter >= compassR * 0.18 ? vectorToDirection(p.curX - cx, p.curY - cy) : null;

              for (const n of run.notes) {
                if (n.resolved) continue;
                const targetMeta = DIRECTIONS[n.direction];
                const inSector =
                  p.isDown &&
                  distFromCenter >= compassR * 0.18 &&
                  (ptrSector === n.direction || angularDiffRad(ptrAngle, targetMeta.angleRad) <= 0.62);
                if (inSector && elapsed >= n.targetOffsetMs - 90 && elapsed <= n.targetOffsetMs + 280) {
                  n.resolved = true;
                  const dtAbs = Math.abs(elapsed - n.targetOffsetMs);
                  const grade = dtAbs <= 160 ? 'perfect' : 'good';
                  const tx = cx + targetMeta.dx * compassR * 0.88;
                  const ty = cy + targetMeta.dy * compassR * 0.88;
                  fxRef.current.triggerBurst(tx, ty, grade, nowMs);
                  sfxRef.current?.playSfx(grade);
                  feedbackRef.current = {
                    text:
                      grade === 'perfect'
                        ? langRef.current === 'es'
                          ? 'Perfecto'
                          : 'Perfect'
                        : langRef.current === 'es'
                          ? 'Bien'
                          : 'Good',
                    tone: 'good',
                    createdAtMs: nowMs,
                  };
                  const nextCatch = catchHitsRef.current + 1;
                  catchHitsRef.current = nextCatch;
                  setCatchHits(nextCatch);
                  if (nextCatch >= CATCH_SEQUENCE.length) {
                    markLessonCompleted(3);
                    selectLesson(4);
                  }
                  continue;
                }
                if (elapsed > n.targetOffsetMs + MISS_MS) {
                  n.resolved = true;
                  feedbackRef.current = {
                    text: langRef.current === 'es' ? 'Sin mantener' : 'Not held',
                    subtext: langRef.current === 'es' ? 'Apoya dentro del sector' : 'Rest inside sector',
                    tone: 'miss',
                    createdAtMs: nowMs,
                  };
                  sfxRef.current?.playSfx('miss');
                }
              }

              const nextPending = run.notes.find((n) => !n.resolved);
              if (nextPending) {
                activeHighlightDir = nextPending.direction;
                primaryCatchDt = nextPending.targetOffsetMs - elapsed;
              } else if (
                lessonRef.current === 3 &&
                elapsed > (CATCH_SEQUENCE[CATCH_SEQUENCE.length - 1]?.offsetMs ?? 0) + 550
              ) {
                startCatchSequence();
              }
            } else if (curLesson === 4) {
              const STRETCH_DUR_MS = 1350;
              const stretch = stretchRef.current;
              const dir = DIRECTIONS[2];
              if (stretch.active) {
                const stretchP = Math.max(0, Math.min(1, (nowMs - stretch.startedAtMs) / STRETCH_DUR_MS));
                const expectedTipNorm = 0.348 + 0.592 * stretchP;
                const dtMs = Math.min(50, Math.max(0, nowMs - stretch.lastMs));
                stretch.lastMs = nowMs;

                if (p.isDown) {
                  const radius = Math.max(40, compassR);
                  const relX = p.curX - cx;
                  const relY = p.curY - cy;
                  const alongNorm = (relX * dir.dx + relY * dir.dy) / radius;
                  const perpNorm = Math.abs(-relX * dir.dy + relY * dir.dx) / radius;

                  if (perpNorm <= 0.36 && Math.abs(alongNorm - expectedTipNorm) <= 0.25) {
                    stretch.trackingNow = true;
                    stretch.trackedMs += dtMs;
                    stretch.minProj = Math.min(stretch.minProj, alongNorm);
                    stretch.maxProj = Math.max(stretch.maxProj, alongNorm);
                  } else {
                    stretch.trackingNow = false;
                    if (!stretch.warnedJumpEnd && alongNorm > expectedTipNorm + 0.28 && stretchP < 0.72) {
                      stretch.warnedJumpEnd = true;
                      feedbackRef.current = {
                        text: langRef.current === 'es' ? '¡Muy rápido!' : 'Too fast!',
                        subtext: langRef.current === 'es' ? 'Sigue la punta despacio' : 'Follow the moving tip',
                        tone: 'miss',
                        createdAtMs: nowMs,
                      };
                    }
                  }
                } else {
                  stretch.trackingNow = false;
                }

                if (stretchP >= 1) {
                  const ratio = stretch.trackedMs / STRETCH_DUR_MS;
                  const passed = ratio >= 0.5 && stretch.minProj <= 0.62 && stretch.maxProj >= 0.7;
                  resetStretchState();
                  const tipX = cx + dir.dx * compassR * 0.94;
                  const tipY = cy + dir.dy * compassR * 0.94;
                  if (passed) {
                    fxRef.current.triggerBurst(tipX, tipY, 'perfect', nowMs);
                    sfxRef.current?.playSfx('perfect');
                    feedbackRef.current = {
                      text: langRef.current === 'es' ? 'Perfecto' : 'Perfect',
                      tone: 'good',
                      createdAtMs: nowMs,
                    };
                    markLessonCompleted(4);
                    selectLesson(5);
                  } else {
                    fxRef.current.triggerBurst(tipX, tipY, 'miss', nowMs);
                    sfxRef.current?.playSfx('miss');
                    feedbackRef.current = {
                      text: langRef.current === 'es' ? '¡Sigue la punta!' : 'Follow the tip!',
                      subtext: langRef.current === 'es' ? 'Acompaña del inicio al borde' : 'Track smoothly start to rim',
                      tone: 'miss',
                      createdAtMs: nowMs,
                    };
                  }
                }
              }
            } else if (curLesson === 5) {
              const run = timedRunRef.current;
              const elapsed = nowMs - run.startedAtMs;
              for (const n of run.notes) {
                if (!n.resolved && elapsed > n.targetOffsetMs + MISS_MS) {
                  n.resolved = true;
                  feedbackRef.current = {
                    text: langRef.current === 'es' ? 'Tarde' : 'Late',
                    subtext: langRef.current === 'es' ? 'Sigue el pulso' : 'Match the beat',
                    tone: 'miss',
                    createdAtMs: nowMs,
                  };
                  sfxRef.current?.playSfx('miss');
                }
              }
              const nextPending = run.notes.find((n) => !n.resolved);
              if (nextPending) {
                activeHighlightDir = nextPending.direction;
                primaryTimedDt = nextPending.targetOffsetMs - elapsed;
              } else if (elapsed > (TIMED_SEQUENCE[TIMED_SEQUENCE.length - 1]?.offsetMs ?? 0) + 550) {
                startTimedSequence();
              }
            }

            // Base compass with soft shadow
            ctx.save();
            ctx.shadowColor = desk ? 'rgba(23, 21, 19, 0.08)' : 'rgba(0, 0, 0, 0.04)';
            ctx.shadowBlur = 12;
            ctx.shadowOffsetY = 2;
            ctx.fillStyle = desk ? '#FDFCF8' : '#FFFFFF';
            ctx.beginPath();
            ctx.arc(cx, cy, compassR, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();

            if (activeHighlightDir !== null) {
              const meta = DIRECTIONS[activeHighlightDir];
              const grad = ctx.createRadialGradient(cx, cy, compassR * 0.16, cx, cy, compassR);
              grad.addColorStop(0, `rgba(${inkRgb}, 0.02)`);
              grad.addColorStop(1, `rgba(${inkRgb}, 0.13)`);
              ctx.save();
              ctx.fillStyle = grad;
              ctx.beginPath();
              ctx.moveTo(cx, cy);
              ctx.arc(cx, cy, compassR, meta.angleRad - Math.PI / 8, meta.angleRad + Math.PI / 8);
              ctx.closePath();
              ctx.fill();

              ctx.strokeStyle = `rgba(${inkRgb}, 0.52)`;
              ctx.lineWidth = 3;
              ctx.beginPath();
              ctx.arc(cx, cy, compassR, meta.angleRad - Math.PI / 8, meta.angleRad + Math.PI / 8);
              ctx.stroke();
              ctx.restore();
            }

            // Live swipe sector ring
            if (p.isDown && p.liveDir !== null) {
              const liveMeta = DIRECTIONS[p.liveDir];
              ctx.save();
              ctx.strokeStyle = inkColor;
              ctx.lineWidth = 4.5;
              ctx.lineCap = 'round';
              ctx.beginPath();
              ctx.arc(cx, cy, compassR + 6, liveMeta.angleRad - Math.PI / 8, liveMeta.angleRad + Math.PI / 8);
              ctx.stroke();
              ctx.restore();
            }

            // Double-ring compass perimeter & inner hub
            ctx.strokeStyle = desk ? 'rgba(23, 21, 19, 0.28)' : '#D4D4D4';
            ctx.lineWidth = 1.65;
            ctx.beginPath();
            ctx.arc(cx, cy, compassR, 0, Math.PI * 2);
            ctx.stroke();

            ctx.strokeStyle = desk ? 'rgba(23, 21, 19, 0.1)' : '#EAEAEA';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.arc(cx, cy, compassR * 0.94, 0, Math.PI * 2);
            ctx.stroke();

            // Dotted guide spokes
            for (const d of DIRECTIONS) {
              const isCardinal = d.index % 2 === 0;
              ctx.strokeStyle = desk
                ? isCardinal
                  ? 'rgba(23, 21, 19, 0.15)'
                  : 'rgba(23, 21, 19, 0.08)'
                : '#EFEFEF';
              ctx.lineWidth = isCardinal ? 1.1 : 0.9;
              ctx.setLineDash(isCardinal ? [4, 4] : [2, 5]);
              ctx.beginPath();
              ctx.moveTo(cx + d.dx * (compassR * 0.23), cy + d.dy * (compassR * 0.23));
              ctx.lineTo(cx + d.dx * (compassR * 0.99), cy + d.dy * (compassR * 0.99));
              ctx.stroke();
            }
            ctx.setLineDash([]);

            // 16 Calibration edge ticks
            for (let i = 0; i < 16; i++) {
              const ang = (Math.PI * 2 * i) / 16;
              const isCardinal = i % 4 === 0;
              const isDir = i % 2 === 0;
              const innerR = isCardinal ? compassR * 0.91 : isDir ? compassR * 0.94 : compassR * 0.965;
              ctx.strokeStyle = desk
                ? isCardinal
                  ? 'rgba(23, 21, 19, 0.42)'
                  : isDir
                    ? 'rgba(23, 21, 19, 0.22)'
                    : 'rgba(23, 21, 19, 0.11)'
                : isDir
                  ? '#B0B0B0'
                  : '#E0E0E0';
              ctx.lineWidth = isCardinal ? 1.6 : isDir ? 1.2 : 0.9;
              ctx.beginPath();
              ctx.moveTo(cx + Math.cos(ang) * innerR, cy + Math.sin(ang) * innerR);
              ctx.lineTo(cx + Math.cos(ang) * compassR, cy + Math.sin(ang) * compassR);
              ctx.stroke();
            }

            // Central sumi hub & pivot
            ctx.strokeStyle = desk ? 'rgba(23, 21, 19, 0.22)' : '#DCDCDC';
            ctx.lineWidth = 1.25;
            ctx.beginPath();
            ctx.arc(cx, cy, compassR * 0.22, 0, Math.PI * 2);
            ctx.stroke();

            ctx.fillStyle = desk ? 'rgba(23, 21, 19, 0.18)' : 'rgba(10, 10, 10, 0.12)';
            ctx.beginPath();
            ctx.arc(cx, cy, 3, 0, Math.PI * 2);
            ctx.fill();

            // Perimeter direction labels
            for (const d of DIRECTIONS) {
              const isCardinal = d.index % 2 === 0;
              const lx = cx + d.dx * (compassR + 20);
              const ly = cy + d.dy * (compassR + 20);
              const isActive = activeHighlightDir === d.index || (p.isDown && p.liveDir === d.index);
              if (isActive) {
                ctx.fillStyle = `rgba(${inkRgb}, 0.08)`;
                ctx.beginPath();
                ctx.arc(lx, ly, 11, 0, Math.PI * 2);
                ctx.fill();
              }
              ctx.fillStyle = isActive
                ? inkColor
                : desk
                  ? isCardinal
                    ? '#44403C'
                    : '#8C8479'
                  : '#949494';
              ctx.font = desk
                ? `${isActive || isCardinal ? '700' : '500'} ${isCardinal ? 13 : 11}px "Patrick Hand", "DM Sans", sans-serif`
                : `${isActive ? '700' : '600'} 10px "JetBrains Mono", monospace`;
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(d.short, lx, ly);
            }

            const pulse = 0.5 + 0.5 * Math.sin(nowMs * 0.006);

            // Target rim seal helper
            const drawRimSeal = (dirIdx: DirectionIndex, inBeatWindow: boolean) => {
              const d = DIRECTIONS[dirIdx];
              const rx = cx + d.dx * compassR;
              const ry = cy + d.dy * compassR;
              if (inBeatWindow) {
                ctx.strokeStyle = `rgba(${inkRgb}, 0.24)`;
                ctx.lineWidth = 2.5;
                ctx.beginPath();
                ctx.arc(rx, ry, 14, 0, Math.PI * 2);
                ctx.stroke();
              }
              ctx.fillStyle = inBeatWindow ? inkColor : paperColor;
              ctx.strokeStyle = inkColor;
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.arc(rx, ry, 11, 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();
              ctx.fillStyle = inBeatWindow ? paperColor : inkColor;
              ctx.font = '700 11px "DM Sans", sans-serif';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(d.symbol, rx, ry + 0.5);
            };

            if (curLesson === 0 || curLesson === 1) {
              const dir = DIRECTIONS[curLesson === 0 ? 0 : 1];
              drawTutorialArrow(ctx, cx, cy, compassR, dir.dx, dir.dy, dir.angleRad, 0, inkColor, paperColor, 1);
              drawRimSeal(dir.index, pulse > 0.72);
              drawPulseRing(ctx, cx, cy, compassR * (1 + (1 - pulse) * 0.34), inkRgb);
              if (showDemoRef.current) {
                drawGhostSwipe(ctx, cx, cy, compassR, dir.dx, dir.dy, (nowMs % 1050) / 1050, inkRgb, paperColor);
              }
            } else if (curLesson === 2) {
              const dir = DIRECTIONS[2];
              const remaining = Math.max(1, 2 - stackHitsRef.current);
              if (remaining >= 2) {
                drawTutorialArrow(
                  ctx,
                  cx,
                  cy,
                  compassR,
                  dir.dx,
                  dir.dy,
                  dir.angleRad,
                  16,
                  `rgba(${inkRgb}, 0.68)`,
                  paperColor,
                  0.78
                );
                // Numbered order marker '2'
                const perpX = -dir.dy * 16;
                const perpY = dir.dx * 16;
                const nx = cx + dir.dx * (compassR * 0.25) + perpX;
                const ny = cy + dir.dy * (compassR * 0.25) + perpY;
                ctx.fillStyle = paperColor;
                ctx.strokeStyle = inkColor;
                ctx.lineWidth = 1.6;
                ctx.beginPath();
                ctx.arc(nx, ny, 8.5, 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();
                ctx.fillStyle = inkColor;
                ctx.font = '700 9px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText('2', nx, ny + 0.5);
              }
              drawTutorialArrow(ctx, cx, cy, compassR, dir.dx, dir.dy, dir.angleRad, 0, inkColor, paperColor, 1);
              drawRimSeal(dir.index, pulse > 0.72);
              if (remaining > 1) {
                const bx = cx + dir.dx * compassR * 0.92 - dir.dy * 22;
                const by = cy + dir.dy * compassR * 0.92 + dir.dx * 22;
                ctx.fillStyle = stampAccent;
                ctx.strokeStyle = paperColor;
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.roundRect(bx - 12, by - 9.5, 24, 19, 5);
                ctx.fill();
                ctx.stroke();
                ctx.fillStyle = paperColor;
                ctx.font = '700 10px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(`×${remaining}`, bx, by + 0.5);
              }
              drawPulseRing(ctx, cx, cy, compassR * (1 + (1 - pulse) * 0.3), inkRgb);
              if (showDemoRef.current) {
                drawGhostSwipe(ctx, cx, cy, compassR, dir.dx, dir.dy, (nowMs % 650) / 650, inkRgb, paperColor);
              }
            } else if (curLesson === 3) {
              const catchAccent = desk ? '#9E2A2B' : '#B91C1C';
              const catchRgb = desk ? '158, 42, 43' : '185, 28, 28';
              const elapsed = nowMs - catchRunRef.current.startedAtMs;
              const visible = catchRunRef.current.notes.filter(
                (n) => !n.resolved && n.targetOffsetMs - elapsed <= APPROACH_MS && elapsed <= n.targetOffsetMs + MISS_MS
              );

              // Show ghost diamond target on upcoming sector so user knows where to rest
              if (visible.length === 0 && activeHighlightDir !== null) {
                const dir = DIRECTIONS[activeHighlightDir];
                const tx = cx + dir.dx * compassR * 0.88;
                const ty = cy + dir.dy * compassR * 0.88;
                ctx.save();
                ctx.translate(tx, ty);
                ctx.rotate(Math.PI / 4);
                ctx.fillStyle = paperColor;
                ctx.strokeStyle = `rgba(${catchRgb}, 0.45)`;
                ctx.lineWidth = 2;
                ctx.fillRect(-12, -12, 24, 24);
                ctx.strokeRect(-12, -12, 24, 24);
                ctx.restore();
                ctx.fillStyle = `rgba(${catchRgb}, 0.65)`;
                ctx.font = '700 12px "DM Sans", sans-serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(dir.symbol, tx, ty + 0.5);
              }

              for (let i = visible.length - 1; i >= 0; i--) {
                const n = visible[i];
                const isFirst = i === 0;
                const dt = n.targetOffsetMs - elapsed;
                const dir = DIRECTIONS[n.direction];
                const tx = cx + dir.dx * compassR * 0.88;
                const ty = cy + dir.dy * compassR * 0.88;
                const approachScale = 1 + Math.max(0, dt / APPROACH_MS) * 1.2;
                const inBeat = dt <= 160;
                const ringR = compassR * (1 + Math.max(-0.1, dt / APPROACH_MS) * 0.55);

                if (isFirst) {
                  drawPulseRing(ctx, cx, cy, ringR, catchRgb);
                }

                ctx.save();
                ctx.translate(tx, ty);
                ctx.rotate(Math.PI / 4);
                ctx.strokeStyle = `rgba(${catchRgb}, ${isFirst ? '0.62' : '0.3'})`;
                ctx.lineWidth = 2;
                ctx.strokeRect(-13 * approachScale, -13 * approachScale, 26 * approachScale, 26 * approachScale);

                ctx.fillStyle = inBeat ? catchAccent : paperColor;
                ctx.strokeStyle = catchAccent;
                ctx.lineWidth = isFirst ? 3 : 2;
                ctx.fillRect(-12, -12, 24, 24);
                ctx.strokeRect(-12, -12, 24, 24);
                ctx.restore();

                ctx.fillStyle = inBeat ? paperColor : catchAccent;
                ctx.font = '700 12px "DM Sans", sans-serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(dir.symbol, tx, ty + 0.5);
              }

              if (primaryCatchDt !== null && primaryCatchDt <= 260) {
                ctx.fillStyle = catchAccent;
                ctx.font = desk ? '700 15px "Patrick Hand", sans-serif' : '700 11px "DM Sans", sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText(
                  langRef.current === 'es' ? 'Mantén quieto' : 'Hold steady',
                  cx,
                  Math.max(18, cy - compassR - 36)
                );
              }

              if (showDemoRef.current) {
                drawGhostCatch(ctx, cx, cy, compassR, (nowMs % 2400) / 2400, catchRgb, paperColor);
              }
            } else if (curLesson === 4) {
              const stretchAccent = desk ? '#9E2A2B' : '#B91C1C';
              const stretchRgb = desk ? '158, 42, 43' : '185, 28, 28';
              const dir = DIRECTIONS[2];
              const STRETCH_DUR_MS = 1350;
              const stretch = stretchRef.current;

              const stretchP = stretch.active
                ? Math.max(0, Math.min(1, (nowMs - stretch.startedAtMs) / STRETCH_DUR_MS))
                : showDemoRef.current
                  ? Math.min(1, ((nowMs % 1900) / 1350))
                  : 0;

              const baseDist = compassR * 0.2;
              const startHubDist = compassR * 0.348;
              const fullDist = compassR * 0.94;
              const activeTipDist = startHubDist + (fullDist - startHubDist) * stretchP;

              const sx = cx + dir.dx * baseDist;
              const sy = cy + dir.dy * baseDist;
              const startX = cx + dir.dx * startHubDist;
              const startY = cy + dir.dy * startHubDist;
              const fullX = cx + dir.dx * fullDist;
              const fullY = cy + dir.dy * fullDist;
              const tipX = cx + dir.dx * activeTipDist;
              const tipY = cy + dir.dy * activeTipDist;

              // Dashed outer track rail
              ctx.save();
              ctx.strokeStyle = `rgba(${stretchRgb}, 0.3)`;
              ctx.lineWidth = 13;
              ctx.lineCap = 'round';
              ctx.setLineDash([4, 6]);
              ctx.beginPath();
              ctx.moveTo(sx, sy);
              ctx.lineTo(fullX, fullY);
              ctx.stroke();
              ctx.setLineDash([]);

              // Filled stretched body
              ctx.strokeStyle = stretchAccent;
              ctx.globalAlpha = 0.85;
              ctx.lineWidth = 9;
              ctx.beginPath();
              ctx.moveTo(sx, sy);
              ctx.lineTo(tipX, tipY);
              ctx.stroke();
              ctx.globalAlpha = 1;

              // End rim target ring
              ctx.fillStyle = paperColor;
              ctx.strokeStyle = stretchAccent;
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.arc(fullX, fullY, 8.5, 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();

              // Tapered arrow at active tip
              const arrowSpanDist = Math.max(24, activeTipDist - baseDist);
              const tipRatio = Math.max(0.05, (arrowSpanDist - compassR * 0.14) / (compassR * 0.5));
              drawTutorialArrow(
                ctx,
                cx,
                cy,
                compassR,
                dir.dx,
                dir.dy,
                dir.angleRad,
                0,
                stretchAccent,
                paperColor,
                Math.min(1.12, tipRatio)
              );

              // Moving tip tracking halo (dashed when idle/missed, glowing crimson when tracking)
              const haloTargetX = stretch.active ? tipX : startX;
              const haloTargetY = stretch.active ? tipY : startY;
              const ringPulse = stretch.active ? 0 : Math.sin(nowMs * 0.008) * 2.5;
              ctx.beginPath();
              ctx.arc(
                haloTargetX,
                haloTargetY,
                (stretch.trackingNow ? 19 : 16) + ringPulse,
                0,
                Math.PI * 2
              );
              if (stretch.trackingNow) {
                ctx.fillStyle = `rgba(${stretchRgb}, 0.2)`;
                ctx.fill();
                ctx.strokeStyle = stretchAccent;
                ctx.lineWidth = 3;
              } else {
                ctx.setLineDash([4, 4]);
                ctx.strokeStyle = stretchAccent;
                ctx.lineWidth = 2.2;
              }
              ctx.stroke();
              ctx.setLineDash([]);
              ctx.restore();

              if (showDemoRef.current && !stretch.active) {
                drawGhostStretch(ctx, cx, cy, compassR, dir.dx, dir.dy, stretchP, stretchRgb, paperColor);
              }
            } else if (curLesson === 5) {
              const elapsed = nowMs - timedRunRef.current.startedAtMs;
              const visible = timedRunRef.current.notes.filter(
                (n) => !n.resolved && n.targetOffsetMs - elapsed <= APPROACH_MS && elapsed <= n.targetOffsetMs + MISS_MS
              );
              for (let i = visible.length - 1; i >= 0; i--) {
                const n = visible[i];
                const isFirst = i === 0;
                const dt = n.targetOffsetMs - elapsed;
                const prog = Math.max(0, Math.min(1.15, 1 - dt / APPROACH_MS));
                const dir = DIRECTIONS[n.direction];
                const ringR = compassR * (1 + Math.max(-0.1, dt / APPROACH_MS) * 0.65);

                ctx.save();
                if (isFirst && dt <= 180) {
                  ctx.strokeStyle = `rgba(${inkRgb}, 0.2)`;
                  ctx.lineWidth = 7;
                  ctx.beginPath();
                  ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
                  ctx.stroke();
                }
                ctx.strokeStyle = isFirst
                  ? dt <= 200
                    ? inkColor
                    : `rgba(${inkRgb}, 0.8)`
                  : `rgba(${inkRgb}, 0.42)`;
                ctx.lineWidth = isFirst ? (dt <= 200 ? 3.5 : 2.5) : 1.5;
                ctx.beginPath();
                ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
                ctx.stroke();
                ctx.restore();

                drawTutorialArrow(
                  ctx,
                  cx,
                  cy,
                  compassR,
                  dir.dx,
                  dir.dy,
                  dir.angleRad,
                  0,
                  isFirst ? inkColor : `rgba(${inkRgb}, 0.5)`,
                  paperColor,
                  0.38 + prog * 0.62
                );
              }
              if (activeHighlightDir !== null) {
                drawRimSeal(activeHighlightDir, primaryTimedDt !== null && primaryTimedDt <= 180);
              }
            } else {
              ctx.fillStyle = inkColor;
              ctx.font = desk
                ? '700 28px "Caveat", "Plus Jakarta Sans", cursive'
                : '800 18px "Plus Jakarta Sans", sans-serif';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(langRef.current === 'es' ? '¡Completado!' : 'Completed!', cx, cy - 8);
              ctx.fillStyle = desk ? '#57524C' : '#525252';
              ctx.font = desk ? '500 15px "Patrick Hand", sans-serif' : '500 12px "DM Sans", sans-serif';
              ctx.fillText(
                langRef.current === 'es' ? 'Listo para jugar niveles reales' : 'Ready to play real levels',
                cx,
                cy + 16
              );
            }

            fxRef.current.render(ctx, nowMs);
            inkRef.current.render(ctx, 'fast-fade', nowMs);

            // Floating judgment feedback with spring pop
            const fb = feedbackRef.current;
            if (fb) {
              const age = nowMs - fb.createdAtMs;
              if (age < 520) {
                const t = age / 520;
                const alpha = Math.max(0, 1 - t * t);
                const popScale =
                  age < 85 ? 0.88 + (age / 85) * 0.17 : Math.max(1, 1.05 - ((age - 85) / 130) * 0.05);
                const isMissTone = fb.tone === 'miss';
                ctx.save();
                ctx.translate(cx, cy - 8 - t * 14);
                ctx.scale(popScale, popScale);
                ctx.fillStyle = isMissTone && desk
                  ? `rgba(158, 42, 43, ${alpha.toFixed(2)})`
                  : `rgba(${inkRgb}, ${alpha.toFixed(2)})`;
                ctx.font = desk
                  ? '700 26px "Caveat", "Plus Jakarta Sans", cursive'
                  : '800 18px "Plus Jakarta Sans", sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText(fb.text, 0, 0);
                if (!isMissTone && desk) {
                  ctx.strokeStyle = `rgba(${inkRgb}, ${(alpha * 0.55).toFixed(2)})`;
                  ctx.lineWidth = 2;
                  ctx.lineCap = 'round';
                  ctx.beginPath();
                  ctx.moveTo(-24, 9);
                  ctx.quadraticCurveTo(0, 5, 24, 8);
                  ctx.stroke();
                }
                if (fb.subtext) {
                  ctx.fillStyle = desk
                    ? `rgba(87, 82, 76, ${alpha.toFixed(2)})`
                    : `rgba(82, 82, 82, ${alpha.toFixed(2)})`;
                  ctx.font = desk
                    ? '600 14px "Patrick Hand", sans-serif'
                    : '500 11px "DM Sans", sans-serif';
                  ctx.fillText(fb.subtext, 0, 20);
                }
                ctx.restore();
              } else {
                feedbackRef.current = null;
              }
            }
          }
        }
      }
      raf = requestAnimationFrame(render);
    };
    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, []);

  const handleDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    inkRef.current.startStroke(x, y, e.pressure || 0.6);
    ptrRef.current = { isDown: true, downX: x, downY: y, curX: x, curY: y, liveDir: null };

    if (lesson === 4) {
      const cx = rect.width / 2;
      const cy = rect.height / 2;
      const compassR = Math.min(rect.width * 0.33, rect.height * 0.34, 108);
      const radius = Math.max(40, compassR);
      const dir = DIRECTIONS[2];
      const relX = x - cx;
      const relY = y - cy;
      const alongNorm = (relX * dir.dx + relY * dir.dy) / radius;
      const perpNorm = Math.abs(-relX * dir.dy + relY * dir.dx) / radius;
      const nowMs = performance.now();

      if (alongNorm >= 0.04 && alongNorm <= 0.66 && perpNorm <= 0.42) {
        stretchRef.current = {
          active: true,
          startedAtMs: nowMs,
          trackedMs: 0,
          minProj: alongNorm,
          maxProj: alongNorm,
          lastMs: nowMs,
          trackingNow: true,
          warnedJumpEnd: false,
        };
        feedbackRef.current = null;
      } else {
        sfxRef.current?.playSfx('miss');
        feedbackRef.current = {
          text: tr('Start at inner ring', 'Empieza en la base'),
          subtext: tr('Touch near base → and track slowly', 'Pulsa cerca de la base y sigue despacio'),
          tone: 'miss',
          createdAtMs: nowMs,
        };
      }
    }
  };

  const handleMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const p = ptrRef.current;
    if (!canvas || !p.isDown) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    p.curX = x;
    p.curY = y;
    inkRef.current.addPoint(x, y, e.pressure || 0.6);
    const dx = x - p.downX;
    const dy = y - p.downY;
    if (Math.hypot(dx, dy) >= 12) {
      p.liveDir = vectorToDirection(dx, dy);
    }
  };

  const handleUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (canvas && canvas.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }
    inkRef.current.endStroke();
    const p = ptrRef.current;
    if (!p.isDown) return;
    p.isDown = false;
    p.liveDir = null;

    const nowMs = performance.now();
    if (lesson === 3) {
      return;
    }
    if (lesson === 4) {
      const stretch = stretchRef.current;
      if (stretch.active) {
        const STRETCH_DUR_MS = 1350;
        const stretchP = (nowMs - stretch.startedAtMs) / STRETCH_DUR_MS;
        const ratio = stretch.trackedMs / STRETCH_DUR_MS;
        const passed = stretchP >= 0.88 && ratio >= 0.5 && stretch.minProj <= 0.62 && stretch.maxProj >= 0.7;
        resetStretchState();
        if (passed) {
          const rect = canvas?.getBoundingClientRect();
          const cx = rect ? rect.width / 2 : p.downX;
          const cy = rect ? rect.height / 2 : p.downY;
          const compassR = rect ? Math.min(rect.width * 0.33, rect.height * 0.34, 108) : 90;
          fxRef.current.triggerBurst(cx + compassR * 0.94, cy, 'perfect', nowMs);
          sfxRef.current?.playSfx('perfect');
          feedbackRef.current = { text: tr('Perfect', 'Perfecto'), tone: 'good', createdAtMs: nowMs };
          markLessonCompleted(4);
          selectLesson(5);
        } else {
          sfxRef.current?.playSfx('miss');
          feedbackRef.current = {
            text: tr('Hold to the rim', 'Mantén hasta el borde'),
            subtext: tr('Follow the moving tip all the way', 'Sigue la punta todo el recorrido'),
            tone: 'miss',
            createdAtMs: nowMs,
          };
        }
      }
      return;
    }

    const rect = canvas?.getBoundingClientRect();
    const x = rect ? e.clientX - rect.left : p.downX;
    const y = rect ? e.clientY - rect.top : p.downY;
    const dx = x - p.downX;
    const dy = y - p.downY;
    if (Math.hypot(dx, dy) < 16) return;

    const swipeAngle = Math.atan2(dy, dx);
    const swipeDir = vectorToDirection(dx, dy);

    if (lesson === 0) {
      if (swipeDir === 0) {
        fxRef.current.triggerBurst(x, y, 'perfect', nowMs);
        sfxRef.current?.playSfx('perfect');
        feedbackRef.current = { text: tr('Perfect', 'Perfecto'), tone: 'good', createdAtMs: nowMs };
        markLessonCompleted(0);
        selectLesson(1);
      } else {
        fxRef.current.triggerBurst(x, y, 'miss', nowMs);
        sfxRef.current?.playSfx('miss');
        feedbackRef.current = { text: tr('Swipe ↑', 'Desliza ↑'), tone: 'miss', createdAtMs: nowMs };
      }
    } else if (lesson === 1) {
      if (swipeDir === 1) {
        fxRef.current.triggerBurst(x, y, 'perfect', nowMs);
        sfxRef.current?.playSfx('perfect');
        feedbackRef.current = { text: tr('Perfect', 'Perfecto'), tone: 'good', createdAtMs: nowMs };
        markLessonCompleted(1);
        selectLesson(2);
      } else {
        fxRef.current.triggerBurst(x, y, 'miss', nowMs);
        sfxRef.current?.playSfx('miss');
        feedbackRef.current = { text: tr('Try ↗ NE', 'Prueba ↗ NE'), tone: 'miss', createdAtMs: nowMs };
      }
    } else if (lesson === 2) {
      if (swipeDir === 2) {
        fxRef.current.triggerBurst(x, y, 'perfect', nowMs);
        sfxRef.current?.playSfx('perfect');
        const next = stackHits + 1;
        setStackHits(next);
        feedbackRef.current = {
          text: next >= 2 ? tr('Double!', '¡Doble!') : tr('1 of 2', '1 de 2'),
          tone: 'good',
          createdAtMs: nowMs,
        };
        if (next >= 2) {
          markLessonCompleted(2);
          selectLesson(3);
        }
      } else {
        fxRef.current.triggerBurst(x, y, 'miss', nowMs);
        sfxRef.current?.playSfx('miss');
        feedbackRef.current = { text: tr('Swipe →', 'Desliza →'), tone: 'miss', createdAtMs: nowMs };
      }
    } else if (lesson === 5) {
      const elapsed = nowMs - timedRunRef.current.startedAtMs;
      const candidate = timedRunRef.current.notes.find(
        (n) => !n.resolved && Math.abs(n.targetOffsetMs - elapsed) <= 320
      );
      if (!candidate) return;
      const targetMeta = DIRECTIONS[candidate.direction];
      const err = angularDiffRad(swipeAngle, targetMeta.angleRad);
      candidate.resolved = true;
      if (err <= 0.6 || swipeDir === candidate.direction) {
        const dt = Math.abs(candidate.targetOffsetMs - elapsed);
        const grade = dt <= 140 ? 'perfect' : 'good';
        fxRef.current.triggerBurst(x, y, grade, nowMs);
        sfxRef.current?.playSfx(grade);
        feedbackRef.current = {
          text: grade === 'perfect' ? tr('Perfect', 'Perfecto') : tr('Good', 'Bien'),
          tone: 'good',
          createdAtMs: nowMs,
        };
        const nextCount = timedHits + 1;
        setTimedHits(nextCount);
        if (nextCount >= TIMED_SEQUENCE.length) {
          markLessonCompleted(5);
          setLesson(6);
        }
      } else {
        fxRef.current.triggerBurst(x, y, 'miss', nowMs);
        sfxRef.current?.playSfx('miss');
        feedbackRef.current = {
          text: tr('Miss', 'Fallo'),
          subtext: `${tr('Was', 'Era')} ${targetMeta.symbol}`,
          tone: 'miss',
          createdAtMs: nowMs,
        };
      }
    }
  };

  return (
    <section
      className={
        isDesk
          ? 'paper-sheet paper-sheet-lift relative flex flex-col p-5 sm:p-6 lg:-rotate-[0.55deg] lg:hover:rotate-0'
          : 'sumi-sheet flex flex-col border border-[#E5E5E5] bg-[#FFFFFF] p-4 sm:p-5'
      }
    >
      {isDesk && (
        <div
          aria-hidden="true"
          className="desk-tape pointer-events-none absolute -top-2.5 left-10 h-5 w-16 -rotate-[2deg]"
        />
      )}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 ${
          isDesk ? 'pb-1' : 'border-b border-[#F0F0F0] pb-3'
        }`}
      >
        <div>
          <h2
            className={`font-display font-bold ${
              isDesk ? 'text-2xl leading-none text-[#171513]' : 'text-base font-semibold text-[#0A0A0A]'
            }`}
          >
            {tr('Practice · 8 Directions', 'Práctica · 8 Direcciones')}
          </h2>
          <p
            className={
              isDesk
                ? 'mt-1 text-[14px] text-[#57524C]'
                : 'font-mono text-[11px] tabular-nums text-[#525252]'
            }
          >
            {lesson < 6
              ? tr(`Lesson ${lesson + 1} of 6`, `Lección ${lesson + 1} de 6`)
              : tr('Completed', 'Completado')}
            {lesson === 3 ? ` · ${catchHits}/${CATCH_SEQUENCE.length} ${tr('held', 'mantenidos')}` : ''}
            {lesson === 5 ? ` · ${timedHits}/${TIMED_SEQUENCE.length} ${tr('on beat', 'al ritmo')}` : ''}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {isDesk && completedLessons.size === 6 && (
            <InkSealStamp
              text="✓"
              subtext={tr('Done', 'Listo')}
              className="-my-2 -rotate-6 text-[#9E2A2B] scale-[0.72]"
            />
          )}
          {lesson < 5 && (
            <button
              type="button"
              onClick={() => setShowDemo((v) => !v)}
              className={
                isDesk
                  ? `${showDemo ? 'ink-btn-fill' : 'ink-btn-outline'} inline-flex items-center gap-1 px-2.5 py-1 text-[14px] font-medium whitespace-nowrap cursor-pointer`
                  : `inline-flex items-center gap-1 rounded border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer ${
                      showDemo
                        ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                        : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A] hover:bg-[#F5F5F5]'
                    }`
              }
            >
              <Eye className="h-3.5 w-3.5" />
              <span>{tr('Demo', 'Demo')}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => selectLesson(0, true)}
            className={
              isDesk
                ? 'ink-btn-outline inline-flex items-center gap-1 px-2.5 py-1 text-[14px] font-medium whitespace-nowrap cursor-pointer'
                : 'inline-flex items-center gap-1 rounded border border-[#D4D4D4] bg-[#FFFFFF] px-2.5 py-1.5 text-xs font-medium text-[#0A0A0A] whitespace-nowrap cursor-pointer hover:bg-[#F5F5F5]'
            }
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>{tr('Reset', 'Reiniciar')}</span>
          </button>
        </div>
      </div>

      {isDesk && <InkStrokeRule className="my-2.5 opacity-75" />}

      {/* Quick lesson selector tabs */}
      <div className="mt-2.5 flex flex-wrap gap-1">
        {(
          [
            { id: 0, label: tr('1. Straight', '1. Recta') },
            { id: 1, label: tr('2. Diagonal', '2. Diagonal') },
            { id: 2, label: tr('3. Double ×2', '3. Doble ×2') },
            { id: 3, label: tr('4. Catch', '4. Mantener') },
            { id: 4, label: tr('5. Stretch', '5. Estirar') },
            { id: 5, label: tr('6. On beat', '6. Al ritmo') },
          ] as const
        ).map((tab) => {
          const isDone = completedLessons.has(tab.id);
          return isDesk ? (
            <InkChoiceButton
              key={tab.id}
              active={lesson === tab.id}
              onClick={() => selectLesson(tab.id)}
              className="text-[14px]"
            >
              {tab.label}
              {isDone && (
                <span className="ml-1 font-bold text-[#9E2A2B]" aria-label="completed">
                  ✓
                </span>
              )}
            </InkChoiceButton>
          ) : (
            <button
              key={tab.id}
              type="button"
              onClick={() => selectLesson(tab.id)}
              className={`px-2.5 py-1 text-[11px] font-medium whitespace-nowrap cursor-pointer border ${
                lesson === tab.id
                  ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                  : 'border-[#E5E5E5] bg-[#FAFAFA] text-[#525252] hover:text-[#0A0A0A]'
              }`}
            >
              {tab.label}
              {isDone ? ' ✓' : ''}
            </button>
          );
        })}
      </div>

      <div className="mt-3">
        <canvas
          ref={canvasRef}
          onPointerDown={handleDown}
          onPointerMove={handleMove}
          onPointerUp={handleUp}
          onPointerCancel={handleUp}
          className={`ink-canvas h-64 w-full ${
            isDesk ? 'ink-canvas-frame' : 'border border-[#E5E5E5]'
          }`}
        />
      </div>

      <p className={`mt-3 font-medium ${isDesk ? 'text-[15px] text-[#171513]' : 'text-xs text-[#0A0A0A]'}`}>
        {hintText}
      </p>
    </section>
  );
}

function DrawTutorialSandbox({ theme = 'classic' }: { theme?: 'desk' | 'classic' }) {
  const isDesk = theme === 'desk';
  const { lang, tr } = useLanguage();
  const isDeskRef = useRef(isDesk);
  isDeskRef.current = isDesk;
  const langRef = useRef(lang);
  langRef.current = lang;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const inkRef = useRef(new InkTrailEngine());
  const fxRef = useRef(new InkFXLayer());
  const sfxRef = useRef<AudioEngine | null>(null);

  const [stage, setStage] = useState<0 | 1>(0);
  const [completedStages, setCompletedStages] = useState<Set<0 | 1>>(() => new Set());
  const [corridorRadius, setCorridorRadius] = useState<number>(0.085);
  const [isDemoPlaying, setIsDemoPlaying] = useState(false);
  const [liveAccuracy, setLiveAccuracy] = useState<number | null>(null);
  const [feedbackKey, setFeedbackKey] = useState<
    | { type: 'intro' }
    | { type: 'stage0' }
    | { type: 'stage1' }
    | { type: 'demo' }
    | { type: 'demoDone' }
    | { type: 'play0' }
    | { type: 'play1' }
    | { type: 'released' }
    | { type: 'miss'; pct: number }
    | { type: 'win0'; pct: number }
    | { type: 'win1'; pct: number }
  >({ type: 'intro' });

  const stageRef = useRef(stage);
  stageRef.current = stage;
  const corridorRef = useRef(corridorRadius);
  corridorRef.current = corridorRadius;

  const simRef = useRef({
    mode: 'idle' as 'idle' | 'demo' | 'playing' | 'done',
    startedAtMs: 0,
    isDown: false,
    inCorridor: 0,
    samples: 0,
    progress: 0,
    playerNormX: 0.16,
    playerNormY: 0.5,
  });

  useEffect(() => {
    const engine = new AudioEngine();
    sfxRef.current = engine;
    return () => engine.dispose();
  }, []);

  // Stage 0: Smooth S-curve with mid-stroke pause. Stage 1: Brisk wave accelerating on curve.
  const sampleGuide = (p: number, activeStage: 0 | 1): { x: number; y: number; waiting: boolean; fast: boolean } => {
    if (activeStage === 0) {
      let s = p;
      let waiting = false;
      if (p < 0.38) {
        s = (p / 0.38) * 0.5;
      } else if (p <= 0.62) {
        s = 0.5;
        waiting = true;
      } else {
        s = 0.5 + ((p - 0.62) / 0.38) * 0.5;
      }
      const x = 0.16 + s * 0.68;
      const y = 0.5 - Math.sin(s * Math.PI * 2) * 0.23;
      return { x, y, waiting, fast: false };
    }

    // Stage 1: starts steady, then speeds up sharply in second half
    const eased = p < 0.55 ? (p / 0.55) * 0.35 : 0.35 + ((p - 0.55) / 0.45) * 0.65;
    const x = 0.14 + eased * 0.72;
    const y = 0.52 - Math.sin(eased * Math.PI * 2.5) * 0.25;
    return { x, y, waiting: false, fast: p >= 0.55 };
  };

  const resetDrawSandbox = (nextStage?: 0 | 1, resetProgress = false) => {
    const target = nextStage ?? stage;
    if (resetProgress) {
      setCompletedStages(new Set());
    }
    if (nextStage !== undefined) setStage(nextStage);
    simRef.current = {
      mode: 'idle',
      startedAtMs: 0,
      isDown: false,
      inCorridor: 0,
      samples: 0,
      progress: 0,
      playerNormX: 0.16,
      playerNormY: 0.5,
    };
    inkRef.current.clear();
    fxRef.current.clear();
    setIsDemoPlaying(false);
    setLiveAccuracy(null);
    setFeedbackKey({ type: target === 0 ? 'stage0' : 'stage1' });
  };

  const startDemo = () => {
    inkRef.current.clear();
    fxRef.current.clear();
    const startPt = sampleGuide(0, stage);
    simRef.current = {
      mode: 'demo',
      startedAtMs: performance.now(),
      isDown: false,
      inCorridor: 0,
      samples: 0,
      progress: 0,
      playerNormX: startPt.x,
      playerNormY: startPt.y,
    };
    setIsDemoPlaying(true);
    setLiveAccuracy(null);
    setFeedbackKey({ type: 'demo' });
  };

  useEffect(() => {
    let raf = 0;

    const render = () => {
      const canvas = canvasRef.current;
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
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            const w = rect.width;
            const h = rect.height;
            const nowMs = performance.now();
            const sim = simRef.current;
            const curStage = stageRef.current;
            const totalMs = curStage === 0 ? 4000 : 3200;

            if (sim.mode === 'demo' || sim.mode === 'playing') {
              const elapsed = nowMs - sim.startedAtMs;
              sim.progress = Math.min(1, elapsed / totalMs);
              const target = sampleGuide(sim.progress, curStage);

              if (sim.mode === 'demo') {
                if (sim.progress === 0) {
                  inkRef.current.startStroke(target.x * w, target.y * h, 0.72, nowMs);
                } else {
                  inkRef.current.addPoint(target.x * w, target.y * h, 0.72, nowMs);
                }
              } else if (sim.isDown) {
                const dist = Math.hypot(sim.playerNormX - target.x, sim.playerNormY - target.y);
                sim.samples += 1;
                if (dist <= corridorRef.current * 1.18) {
                  sim.inCorridor += 1;
                }
                const pct = Math.round((sim.inCorridor / Math.max(1, sim.samples)) * 100);
                setLiveAccuracy(pct);
              }

              if (sim.progress >= 1) {
                const endPt = sampleGuide(1, curStage);
                inkRef.current.endStroke();
                if (sim.mode === 'demo') {
                  sim.mode = 'idle';
                  setIsDemoPlaying(false);
                  fxRef.current.triggerBurst(endPt.x * w, endPt.y * h, 'perfect', nowMs);
                  setFeedbackKey({ type: 'demoDone' });
                } else {
                  sim.mode = 'done';
                  const ratio = sim.samples > 0 ? sim.inCorridor / sim.samples : 0;
                  const grade = ratio >= 0.78 ? 'perfect' : ratio >= 0.5 ? 'good' : 'miss';
                  fxRef.current.triggerBurst(endPt.x * w, endPt.y * h, grade, nowMs);
                  sfxRef.current?.playSfx(grade);
                  const pct = Math.round(ratio * 100);
                  setLiveAccuracy(pct);
                  if (grade !== 'miss') {
                    const completedId = curStage;
                    setCompletedStages((prev) => {
                      if (prev.has(completedId)) return prev;
                      const next = new Set(prev);
                      next.add(completedId);
                      return next;
                    });
                  }
                  setFeedbackKey(
                    grade === 'miss'
                      ? { type: 'miss', pct }
                      : curStage === 0
                        ? { type: 'win0', pct }
                        : { type: 'win1', pct }
                  );
                }
              }
            }

            const desk = isDeskRef.current;
            const inkDot = desk ? '#171513' : '#0A0A0A';
            const paperFill = desk ? '#FAF8F2' : '#FFFFFF';
            const inkRgb = desk ? '23, 21, 19' : '10, 10, 10';
            const warnAccent = '#9E2A2B';

            ctx.fillStyle = desk ? '#FAF8F2' : '#FAFAFA';
            ctx.fillRect(0, 0, w, h);

            if (desk) {
              ctx.fillStyle = 'rgba(23, 21, 19, 0.032)';
              const step = 24;
              for (let gx = step / 2; gx < w; gx += step) {
                for (let gy = step / 2; gy < h; gy += step) {
                  ctx.fillRect(gx, gy, 1.2, 1.2);
                }
              }

              const pad = 12;
              const arm = 10;
              ctx.strokeStyle = 'rgba(23, 21, 19, 0.2)';
              ctx.lineWidth = 1.25;
              ctx.beginPath();
              ctx.moveTo(pad, pad + arm);
              ctx.lineTo(pad, pad);
              ctx.lineTo(pad + arm, pad);
              ctx.moveTo(w - pad - arm, pad);
              ctx.lineTo(w - pad, pad);
              ctx.lineTo(w - pad, pad + arm);
              ctx.moveTo(pad, h - pad - arm);
              ctx.lineTo(pad, h - pad);
              ctx.lineTo(pad + arm, h - pad);
              ctx.moveTo(w - pad - arm, h - pad);
              ctx.lineTo(w - pad, h - pad);
              ctx.lineTo(w - pad, h - pad - arm);
              ctx.stroke();
            }

            // Build corridor path once
            const corridorPx = corridorRef.current * 2 * Math.min(w, h);
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.beginPath();
            for (let i = 0; i <= 48; i++) {
              const pt = sampleGuide(i / 48, curStage);
              const px = pt.x * w;
              const py = pt.y * h;
              if (i === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            }

            // Dashed outer corridor boundary rails + warm inner wash
            if (desk) {
              ctx.strokeStyle = 'rgba(23, 21, 19, 0.26)';
              ctx.lineWidth = corridorPx + 2.5;
              ctx.setLineDash([5, 5]);
              ctx.stroke();
              ctx.setLineDash([]);
            }

            ctx.strokeStyle = desk ? '#EAE4D6' : '#E5E5E5';
            ctx.lineWidth = desk ? Math.max(8, corridorPx - 1.5) : corridorPx;
            ctx.stroke();

            // Center dashed centerline
            ctx.strokeStyle = desk ? 'rgba(23, 21, 19, 0.42)' : '#737373';
            ctx.lineWidth = 1.8;
            ctx.setLineDash([6, 6]);
            ctx.stroke();
            ctx.setLineDash([]);

            const startPt = sampleGuide(0, curStage);
            const endPt = sampleGuide(1, curStage);

            // Start bullseye + handwritten label
            ctx.fillStyle = inkDot;
            ctx.beginPath();
            ctx.arc(startPt.x * w, startPt.y * h, 7.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = paperFill;
            ctx.beginPath();
            ctx.arc(startPt.x * w, startPt.y * h, 2.5, 0, Math.PI * 2);
            ctx.fill();

            if (desk) {
              ctx.fillStyle = '#57524C';
              ctx.font = '600 13px "Patrick Hand", sans-serif';
              ctx.textAlign = 'center';
              ctx.fillText(
                langRef.current === 'es' ? 'Inicio' : 'Start',
                startPt.x * w,
                startPt.y * h + 22
              );
            }

            // Stage 0 midpoint pause node + animated hold arc
            if (curStage === 0) {
              const pausePt = sampleGuide(0.5, 0);
              const px = pausePt.x * w;
              const py = pausePt.y * h;
              ctx.fillStyle = paperFill;
              ctx.strokeStyle = inkDot;
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.arc(px, py, 7, 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();

              if ((sim.mode === 'playing' || sim.mode === 'demo') && sim.progress >= 0.38 && sim.progress <= 0.62) {
                const holdFrac = Math.max(0, Math.min(1, (sim.progress - 0.38) / 0.24));
                ctx.strokeStyle = warnAccent;
                ctx.lineWidth = 3;
                ctx.beginPath();
                ctx.arc(px, py, 16, -Math.PI / 2, -Math.PI / 2 + holdFrac * Math.PI * 2);
                ctx.stroke();
              }

              if (desk) {
                ctx.fillStyle = '#57524C';
                ctx.font = '600 13px "Patrick Hand", sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText(
                  langRef.current === 'es' ? 'Pausa' : 'Pause',
                  px,
                  py + 24
                );
              }
            }

            // End target double circle + label
            ctx.fillStyle = paperFill;
            ctx.strokeStyle = inkDot;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(endPt.x * w, endPt.y * h, 7, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = inkDot;
            ctx.beginPath();
            ctx.arc(endPt.x * w, endPt.y * h, 2.5, 0, Math.PI * 2);
            ctx.fill();

            if (desk) {
              ctx.fillStyle = '#57524C';
              ctx.font = '600 13px "Patrick Hand", sans-serif';
              ctx.textAlign = 'center';
              ctx.fillText(
                langRef.current === 'es' ? 'Fin' : 'End',
                endPt.x * w,
                endPt.y * h + 22
              );
            }

            // Animated target ring + live cues
            const guideNow = sampleGuide(sim.mode === 'idle' ? 0 : sim.progress, curStage);
            const gx = guideNow.x * w;
            const gy = guideNow.y * h;

            if (sim.mode === 'idle') {
              const pulse = 0.5 + 0.5 * Math.sin(nowMs * 0.006);
              ctx.strokeStyle = `rgba(${inkRgb}, ${(0.45 - pulse * 0.2).toFixed(2)})`;
              ctx.lineWidth = 1.6;
              ctx.beginPath();
              ctx.arc(gx, gy, 11 + pulse * 8, 0, Math.PI * 2);
              ctx.stroke();
            }

            const distToGuide =
              sim.mode === 'playing' && sim.isDown
                ? Math.hypot(sim.playerNormX - guideNow.x, sim.playerNormY - guideNow.y)
                : 0;
            const outOfCorridor =
              sim.mode === 'playing' && sim.isDown && distToGuide > corridorRef.current * 1.18;

            if (outOfCorridor && desk) {
              ctx.strokeStyle = 'rgba(158, 42, 43, 0.35)';
              ctx.lineWidth = 5;
              ctx.beginPath();
              ctx.arc(gx, gy, 15, 0, Math.PI * 2);
              ctx.stroke();
            }

            ctx.fillStyle = guideNow.waiting ? inkDot : paperFill;
            ctx.strokeStyle = outOfCorridor && desk ? warnAccent : inkDot;
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.arc(gx, gy, guideNow.waiting ? 12 : 9.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();

            // Check distance/lag cues while playing
            if (sim.mode === 'playing' && sim.isDown) {
              const lagX = guideNow.x - sim.playerNormX;
              if (guideNow.waiting) {
                ctx.fillStyle = inkDot;
                ctx.font = desk
                  ? '700 20px "Caveat", "Plus Jakarta Sans", cursive'
                  : '700 12px "Plus Jakarta Sans", sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText(
                  langRef.current === 'es' ? 'Mantén quieto · Pausa' : 'Hold still · Pause',
                  gx,
                  Math.max(24, gy - 24)
                );
              } else if (distToGuide > corridorRef.current * 1.25 && lagX > 0.08) {
                ctx.fillStyle = desk ? warnAccent : '#0A0A0A';
                ctx.font = desk
                  ? '700 20px "Caveat", "Plus Jakarta Sans", cursive'
                  : '700 12px "Plus Jakarta Sans", sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText(
                  langRef.current === 'es' ? '¡Acelera!' : 'Speed up!',
                  gx,
                  Math.max(24, gy - 24)
                );
              } else if (guideNow.fast) {
                ctx.fillStyle = desk ? '#57524C' : '#525252';
                ctx.font = desk
                  ? '700 16px "Patrick Hand", sans-serif'
                  : '600 11px "DM Sans", sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText(
                  langRef.current === 'es' ? 'Rápido →' : 'Fast →',
                  gx,
                  Math.max(22, gy - 20)
                );
              }
            } else if (sim.mode === 'demo' && guideNow.waiting) {
              ctx.fillStyle = inkDot;
              ctx.font = desk
                ? '700 19px "Caveat", "Plus Jakarta Sans", cursive'
                : '700 11px "DM Sans", sans-serif';
              ctx.textAlign = 'center';
              ctx.fillText(
                langRef.current === 'es' ? 'Pausa...' : 'Pause...',
                gx,
                Math.max(22, gy - 22)
              );
            }

            fxRef.current.render(ctx, nowMs);
            inkRef.current.render(ctx, 'persistent', nowMs);
          }
        }
      }
      raf = requestAnimationFrame(render);
    };
    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, []);

  const handleDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const nx = x / rect.width;
    const ny = y / rect.height;

    setIsDemoPlaying(false);
    setLiveAccuracy(100);
    inkRef.current.clear();
    inkRef.current.startStroke(x, y, e.pressure || 0.6);

    simRef.current = {
      mode: 'playing',
      startedAtMs: performance.now(),
      isDown: true,
      inCorridor: 0,
      samples: 0,
      progress: 0,
      playerNormX: nx,
      playerNormY: ny,
    };
    sfxRef.current?.playSfx('tick');
    setFeedbackKey({ type: stage === 0 ? 'play0' : 'play1' });
  };

  const handleMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const sim = simRef.current;
    if (!canvas || !sim.isDown || sim.mode !== 'playing') return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    inkRef.current.addPoint(x, y, e.pressure || 0.6);
    sim.playerNormX = x / rect.width;
    sim.playerNormY = y / rect.height;
  };

  const handleUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (canvas && canvas.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }
    inkRef.current.endStroke();
    const sim = simRef.current;
    if (sim.isDown && sim.mode === 'playing') {
      sim.isDown = false;
      sim.mode = 'idle';
      sfxRef.current?.playSfx('miss');
      setFeedbackKey({ type: 'released' });
    }
    sim.isDown = false;
  };

  const feedbackText =
    feedbackKey.type === 'intro'
      ? tr(
          'Tap the black starting dot (or click Watch demo) and follow the guide honoring the pause.',
          'Toca el punto negro inicial (o pulsa Ver demo) y sigue la guía respetando la pausa.'
        )
      : feedbackKey.type === 'stage0'
        ? tr(
            'Stage 1: Press the black start dot, follow the curve, and hold still during the central pause.',
            'Etapa 1: Mantén pulsado el punto inicial, sigue la curva y quédate quieto durante la pausa central.'
          )
        : feedbackKey.type === 'stage1'
          ? tr(
              'Stage 2: Press the start dot and accelerate through the fast curve.',
              'Etapa 2: Pulsa el punto inicial y acelera al entrar en la curva rápida.'
            )
          : feedbackKey.type === 'demo'
            ? tr(
                'Watch how the brush follows the tempo and halts during the pause.',
                'Observa cómo el pincel sigue el ritmo y se detiene durante la pausa.'
              )
            : feedbackKey.type === 'demoDone'
              ? tr(
                  'Now it is your turn: press the black start dot and draw along the path.',
                  'Ahora te toca: pulsa el punto negro inicial y dibuja siguiendo el camino.'
                )
              : feedbackKey.type === 'play0'
                ? tr(
                    'Follow the circle inside the grey band and hold still during the pause.',
                    'Sigue el círculo dentro de la banda gris y quédate quieto en la pausa.'
                  )
                : feedbackKey.type === 'play1'
                  ? tr(
                      'Follow the guide inside the corridor and speed up along the final curve.',
                      'Sigue la guía dentro del corredor y acelera en la curva final.'
                    )
                  : feedbackKey.type === 'released'
                    ? tr(
                        'Released before reaching the end. Tap the black starting dot to retry.',
                        'Soltaste antes de llegar al final. Toca el punto inicial para reintentar.'
                      )
                    : feedbackKey.type === 'miss'
                      ? tr(
                          `Accuracy ${feedbackKey.pct}%. Try staying inside the grey corridor.`,
                          `Precisión ${feedbackKey.pct}%. Intenta mantenerte dentro del corredor gris.`
                        )
                      : feedbackKey.type === 'win0'
                        ? tr(
                            `Perfect (${feedbackKey.pct}%)! Now try Stage 2 with speed variation.`,
                            `¡Perfecto (${feedbackKey.pct}%)! Ahora prueba la Etapa 2 con cambio de velocidad.`
                          )
                        : tr(
                            `Tutorial completed (${feedbackKey.pct}%)! You have mastered Draw mode.`,
                            `¡Tutorial completado (${feedbackKey.pct}%)! Ya dominas el modo Dibujo.`
                          );

  return (
    <section
      className={
        isDesk
          ? 'paper-sheet paper-sheet-lift relative flex flex-col p-5 sm:p-6 lg:rotate-[0.55deg] lg:hover:rotate-0'
          : 'sumi-sheet flex flex-col border border-[#E5E5E5] bg-[#FFFFFF] p-4 sm:p-5'
      }
    >
      {isDesk && (
        <div
          aria-hidden="true"
          className="desk-tape pointer-events-none absolute -top-2.5 right-10 h-5 w-16 rotate-[2.5deg]"
        />
      )}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 ${
          isDesk ? 'pb-1' : 'border-b border-[#F0F0F0] pb-3'
        }`}
      >
        <div>
          <h2
            className={`font-display font-bold ${
              isDesk ? 'text-2xl leading-none text-[#171513]' : 'text-base font-semibold text-[#0A0A0A]'
            }`}
          >
            {tr('Practice · Real-time Draw', 'Práctica · Dibujo en tiempo real')}
          </h2>
          <p
            className={
              isDesk
                ? 'mt-1 text-[14px] text-[#57524C]'
                : 'font-mono text-[11px] tabular-nums text-[#525252]'
            }
          >
            {tr(`Stage ${stage + 1} of 2`, `Etapa ${stage + 1} de 2`)}
            {liveAccuracy !== null ? ` · ${tr('Accuracy', 'Precisión')} ${liveAccuracy}%` : ''}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {isDesk && completedStages.size === 2 && (
            <InkSealStamp
              text="✓"
              subtext={tr('Done', 'Listo')}
              className="-my-2 -rotate-6 text-[#9E2A2B] scale-[0.72]"
            />
          )}
          <button
            type="button"
            onClick={startDemo}
            disabled={isDemoPlaying}
            className={
              isDesk
                ? `${isDemoPlaying ? 'ink-btn-fill' : 'ink-btn-outline'} inline-flex items-center gap-1 px-2.5 py-1 text-[14px] font-medium whitespace-nowrap cursor-pointer`
                : `inline-flex items-center gap-1 rounded border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer ${
                    isDemoPlaying
                      ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                      : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A] hover:bg-[#F5F5F5]'
                  }`
            }
          >
            <Play className="h-3.5 w-3.5" />
            <span>{tr('Watch demo', 'Ver demo')}</span>
          </button>
          <button
            type="button"
            onClick={() => resetDrawSandbox(undefined, true)}
            className={
              isDesk
                ? 'ink-btn-outline inline-flex items-center gap-1 px-2.5 py-1 text-[14px] font-medium whitespace-nowrap cursor-pointer'
                : 'inline-flex items-center gap-1 rounded border border-[#D4D4D4] bg-[#FFFFFF] px-2.5 py-1.5 text-xs font-medium text-[#0A0A0A] whitespace-nowrap cursor-pointer hover:bg-[#F5F5F5]'
            }
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>{tr('Reset', 'Reiniciar')}</span>
          </button>
        </div>
      </div>

      {isDesk && <InkStrokeRule className="my-2.5 opacity-75" />}

      {/* Stage & Corridor width quick selector */}
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1">
          {isDesk ? (
            <>
              <InkChoiceButton
                active={stage === 0}
                onClick={() => resetDrawSandbox(0)}
                className="text-[14px]"
              >
                {tr('1. Pause', '1. Pausa')}
                {completedStages.has(0) && (
                  <span className="ml-1 font-bold text-[#9E2A2B]" aria-label="completed">
                    ✓
                  </span>
                )}
              </InkChoiceButton>
              <InkChoiceButton
                active={stage === 1}
                onClick={() => resetDrawSandbox(1)}
                className="text-[14px]"
              >
                {tr('2. Speed', '2. Velocidad')}
                {completedStages.has(1) && (
                  <span className="ml-1 font-bold text-[#9E2A2B]" aria-label="completed">
                    ✓
                  </span>
                )}
              </InkChoiceButton>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => resetDrawSandbox(0)}
                className={`px-2.5 py-1 text-[11px] font-medium whitespace-nowrap cursor-pointer border ${
                  stage === 0
                    ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                    : 'border-[#E5E5E5] bg-[#FAFAFA] text-[#525252] hover:text-[#0A0A0A]'
                }`}
              >
                {tr('1. Pause', '1. Pausa')}
                {completedStages.has(0) ? ' ✓' : ''}
              </button>
              <button
                type="button"
                onClick={() => resetDrawSandbox(1)}
                className={`px-2.5 py-1 text-[11px] font-medium whitespace-nowrap cursor-pointer border ${
                  stage === 1
                    ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                    : 'border-[#E5E5E5] bg-[#FAFAFA] text-[#525252] hover:text-[#0A0A0A]'
                }`}
              >
                {tr('2. Speed', '2. Velocidad')}
                {completedStages.has(1) ? ' ✓' : ''}
              </button>
            </>
          )}
        </div>

        <div
          className={
            isDesk
              ? 'flex flex-wrap items-center gap-0.5'
              : 'inline-flex border border-[#D4D4D4] bg-[#FAFAFA] p-0.5'
          }
        >
          {(
            [
              { val: 0.055, label: tr('Narrow', 'Estrecho') },
              { val: 0.085, label: tr('Normal', 'Normal') },
              { val: 0.12, label: tr('Wide', 'Ancho') },
            ] as const
          ).map((w) =>
            isDesk ? (
              <InkChoiceButton
                key={w.val}
                active={corridorRadius === w.val}
                onClick={() => setCorridorRadius(w.val)}
                className="text-[13px]"
              >
                {w.label}
              </InkChoiceButton>
            ) : (
              <button
                key={w.val}
                type="button"
                onClick={() => setCorridorRadius(w.val)}
                className={`px-2 py-0.5 text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                  corridorRadius === w.val
                    ? 'bg-[#0A0A0A] text-[#FFFFFF]'
                    : 'text-[#525252] hover:text-[#0A0A0A]'
                }`}
              >
                {w.label}
              </button>
            )
          )}
        </div>
      </div>

      <div className="mt-3">
        <canvas
          ref={canvasRef}
          onPointerDown={handleDown}
          onPointerMove={handleMove}
          onPointerUp={handleUp}
          onPointerCancel={handleUp}
          className={`ink-canvas h-64 w-full ${
            isDesk ? 'ink-canvas-frame' : 'border border-[#E5E5E5]'
          }`}
        />
      </div>

      <p className={`mt-3 font-medium ${isDesk ? 'text-[15px] text-[#171513]' : 'text-xs text-[#0A0A0A]'}`}>
        {feedbackText}
      </p>
    </section>
  );
}

function drawTutorialArrow(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  compassR: number,
  dx: number,
  dy: number,
  angleRad: number,
  lateralPx: number,
  color: string,
  haloColor: string,
  tipRatio: number
) {
  const perpX = -dy;
  const perpY = dx;
  const offX = perpX * lateralPx;
  const offY = perpY * lateralPx;
  const sx = cx + dx * (compassR * 0.24) + offX;
  const sy = cy + dy * (compassR * 0.24) + offY;
  const tipDist = compassR * (0.38 + Math.min(1, tipRatio) * 0.5);
  const tx = cx + dx * tipDist + offX;
  const ty = cy + dy * tipDist + offY;
  const shaftW = 6.5;
  const headSize = 14.5;
  const tailHalf = shaftW * 0.36;
  const shoulderHalf = shaftW * 0.56;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = haloColor;
  ctx.lineWidth = shaftW + 4.5;
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(tx, ty);
  ctx.stroke();

  ctx.fillStyle = haloColor;
  ctx.save();
  ctx.translate(tx, ty);
  ctx.rotate(angleRad);
  ctx.beginPath();
  ctx.moveTo(8, 0);
  ctx.lineTo(-(headSize + 3), -(headSize + 3) * 0.58);
  ctx.lineTo(-(headSize + 3) * 0.64, 0);
  ctx.lineTo(-(headSize + 3), (headSize + 3) * 0.58);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Tapered ink shaft
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(sx + perpX * tailHalf, sy + perpY * tailHalf);
  ctx.lineTo(tx + perpX * shoulderHalf, ty + perpY * shoulderHalf);
  ctx.lineTo(tx - perpX * shoulderHalf, ty - perpY * shoulderHalf);
  ctx.lineTo(sx - perpX * tailHalf, sy - perpY * tailHalf);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.arc(sx, sy, tailHalf, 0, Math.PI * 2);
  ctx.fill();

  // Calligraphic arrowhead
  ctx.translate(tx, ty);
  ctx.rotate(angleRad);
  ctx.beginPath();
  ctx.moveTo(6, 0);
  ctx.lineTo(-headSize, -headSize * 0.58);
  ctx.lineTo(-headSize * 0.62, 0);
  ctx.lineTo(-headSize, headSize * 0.58);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawGhostSwipe(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  compassR: number,
  dx: number,
  dy: number,
  frac: number,
  inkRgb: string,
  paperColor: string
) {
  const eased = 1 - Math.pow(1 - frac, 2);
  const startR = compassR * 0.14;
  const dist = startR + (compassR * 0.94 - startR) * eased;
  const sx = cx + dx * startR;
  const sy = cy + dy * startR;
  const gx = cx + dx * dist;
  const gy = cy + dy * dist;
  const perpX = -dy;
  const perpY = dx;

  ctx.save();
  // Smooth tapering ink brush tail
  ctx.fillStyle = `rgba(${inkRgb}, 0.24)`;
  ctx.beginPath();
  ctx.moveTo(sx + perpX * 1.2, sy + perpY * 1.2);
  ctx.lineTo(gx + perpX * 4.2, gy + perpY * 4.2);
  ctx.lineTo(gx - perpX * 4.2, gy - perpY * 4.2);
  ctx.lineTo(sx - perpX * 1.2, sy - perpY * 1.2);
  ctx.closePath();
  ctx.fill();

  // Pen nib halo + tip
  ctx.fillStyle = `rgba(${inkRgb}, 0.9)`;
  ctx.strokeStyle = paperColor;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(gx, gy, 6.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawGhostCatch(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  compassR: number,
  frac: number,
  accentRgb: string,
  paperColor: string
) {
  const dirA = DIRECTIONS[2];
  const dirB = DIRECTIONS[3];
  const dist = compassR * 0.88;
  const ax = cx + dirA.dx * dist;
  const ay = cy + dirA.dy * dist;
  const bx = cx + dirB.dx * dist;
  const by = cy + dirB.dy * dist;

  let gx = ax;
  let gy = ay;
  if (frac > 0.45 && frac < 0.68) {
    const t = (frac - 0.45) / 0.23;
    const eased = t * t * (3 - 2 * t);
    gx = ax + (bx - ax) * eased;
    gy = ay + (by - ay) * eased;
  } else if (frac >= 0.68) {
    gx = bx;
    gy = by;
  }

  const pulse = 0.5 + 0.5 * Math.sin(frac * Math.PI * 6);
  ctx.save();
  ctx.strokeStyle = `rgba(${accentRgb}, 0.4)`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(gx, gy, 10 + pulse * 5, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = `rgba(${accentRgb}, 0.9)`;
  ctx.strokeStyle = paperColor;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(gx, gy, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawGhostStretch(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  compassR: number,
  dx: number,
  dy: number,
  frac: number,
  accentRgb: string,
  paperColor: string
) {
  const startR = compassR * 0.348;
  const endR = compassR * 0.94;
  const dist = startR + (endR - startR) * Math.max(0, Math.min(1, frac));
  const sx = cx + dx * startR;
  const sy = cy + dy * startR;
  const gx = cx + dx * dist;
  const gy = cy + dy * dist;

  ctx.save();
  ctx.strokeStyle = `rgba(${accentRgb}, 0.26)`;
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(gx, gy);
  ctx.stroke();

  ctx.fillStyle = `rgba(${accentRgb}, 0.92)`;
  ctx.strokeStyle = paperColor;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(gx, gy, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawPulseRing(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  inkRgb: string
) {
  ctx.save();
  ctx.strokeStyle = `rgba(${inkRgb}, 0.62)`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}
