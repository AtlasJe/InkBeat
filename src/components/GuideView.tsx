import { useEffect, useRef, useState } from 'react';
import { Eye, Play, RotateCcw } from 'lucide-react';
import { AudioEngine } from '../lib/audioEngine';
import { InkFXLayer, InkTrailEngine } from '../lib/inkTrail';
import {
  angularDiffRad,
  DIRECTIONS,
  vectorToDirection,
  type DirectionIndex,
} from '../types/game';

interface GuideViewProps {
  onCreateNew: () => void;
  onBack: () => void;
}

type DirLessonIndex = 0 | 1 | 2 | 3 | 4;

interface TimedBeatNote {
  id: number;
  direction: DirectionIndex;
  targetOffsetMs: number;
  resolved: boolean;
}

const TIMED_SEQUENCE: Array<{ direction: DirectionIndex; offsetMs: number }> = [
  { direction: 0, offsetMs: 1100 },
  { direction: 2, offsetMs: 2150 },
  { direction: 4, offsetMs: 3200 },
  { direction: 6, offsetMs: 4250 },
];

export function GuideView({ onCreateNew, onBack }: GuideViewProps) {
  return (
    <main className="w-full px-3.5 py-4 sm:px-5 sm:py-6">
      <div className="mb-6 border-b border-[#E5E5E5] pb-5">
        <h1 className="font-display text-xl font-bold tracking-tight text-[#0A0A0A] [text-wrap:balance] sm:text-2xl">
          Tutorial interactivo de InkBeat
        </h1>
        <p className="mt-2 text-xs leading-relaxed text-[#525252] sm:text-sm">
          No hay canciones prehechas: siempre subes tu propio archivo MP3, WAV u OGG y compones desde cero. Practica aquí cada mecánica con tu dedo o lápiz óptico antes de crear tu primer nivel.
        </p>

        {/* 4-step studio workflow */}
        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {[
            { n: '01', title: 'Sube audio', desc: 'Archivo MP3, WAV u OGG guardado solo en tu dispositivo.' },
            { n: '02', title: 'Elige modo', desc: '8 Direcciones (deslizar) o Dibujar en Tiempo Real.' },
            { n: '03', title: 'Compón', desc: 'Usa la línea de tiempo o graba en vivo con estabilizador.' },
            { n: '04', title: 'Juega o exporta', desc: 'Activa ayudas, Modo Auto o exporta en .sumibeat.json.' },
          ].map((step) => (
            <div key={step.n} className="border border-[#E5E5E5] bg-[#FFFFFF] px-3 py-2.5">
              <div className="font-mono text-[11px] font-bold text-[#737373]">{step.n}</div>
              <div className="mt-0.5 font-display text-sm font-semibold text-[#0A0A0A]">
                {step.title}
              </div>
              <p className="mt-0.5 text-[11px] leading-snug text-[#525252]">{step.desc}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Interactive Practice Sandboxes */}
      <div className="grid gap-5 md:grid-cols-2">
        <DirectionsTutorialSandbox />
        <DrawTutorialSandbox />
      </div>

      {/* Mode Rules & Editor Reference (no mode icons) */}
      <div className="mt-8 grid gap-5 md:grid-cols-2 md:gap-8">
        <section className="sumi-sheet space-y-4 border border-[#E5E5E5] bg-[#FFFFFF] p-5 sm:p-6">
          <h2 className="font-display text-lg font-semibold text-[#0A0A0A] sm:text-xl">
            01. Modo 8 Direcciones
          </h2>
          <p className="text-sm leading-relaxed text-[#525252]">
            La brújula central señala hacia una de las ocho direcciones cardinales y diagonales al ritmo de tu música.
          </p>
          <ul className="space-y-2.5 text-sm text-[#0A0A0A]">
            <li className="border-t border-[#F0F0F0] pt-2.5">
              <strong className="font-semibold">Deslizar al compás:</strong> desliza rápido hacia la dirección indicada justo cuando el anillo alcance el borde de la brújula.
            </li>
            <li className="border-t border-[#F0F0F0] pt-2.5">
              <strong className="font-semibold">Flechas encimadas (×2, ×3):</strong> cuando vienen varias flechas seguidas en la misma dirección, se separan lateralmente con contorno blanco, número de orden y sello de cantidad.
            </li>
            <li className="border-t border-[#F0F0F0] pt-2.5">
              <strong className="font-semibold">Editor visual completo:</strong> coloca flechas sobre la forma de onda, ajusta tiempos al milisegundo, usa rejilla por BPM o graba en vivo con el pad.
            </li>
          </ul>
        </section>

        <section className="sumi-sheet space-y-4 border border-[#E5E5E5] bg-[#FFFFFF] p-5 sm:p-6">
          <h2 className="font-display text-lg font-semibold text-[#0A0A0A] sm:text-xl">
            02. Modo Dibujar en Tiempo Real
          </h2>
          <p className="text-sm leading-relaxed text-[#525252]">
            Caligrafía rítmica continua con un único trazo activo a la vez y tolerancia lateral adaptable.
          </p>
          <ul className="space-y-2.5 text-sm text-[#0A0A0A]">
            <li className="border-t border-[#F0F0F0] pt-2.5">
              <strong className="font-semibold">Corredor ensanchado:</strong> el trazo grabado se amplía hacia los lados; puedes achicarlo o agrandarlo con modificadores antes o durante la pausa.
            </li>
            <li className="border-t border-[#F0F0F0] pt-2.5">
              <strong className="font-semibold">Pausas y aceleración:</strong> el nivel guarda si esperaste quieto o si aceleraste; si te atrasas al jugar, el indicador te avisa para acelerar.
            </li>
            <li className="border-t border-[#F0F0F0] pt-2.5">
              <strong className="font-semibold">Estabilizador y edición en vivo:</strong> elige estabilizador (No, Suave, Alto) al grabar, borra tramos concretos o limpia todo y vuelve a dibujar encima.
            </li>
          </ul>
        </section>
      </div>

      <div className="mt-6 flex flex-col gap-3 border-t border-[#E5E5E5] pt-5 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs sm:text-sm text-[#525252]">
          Puedes activar o desactivar ayudas visuales y rastro de tinta, probar niveles en Modo Auto y exportar en .sumibeat.json.
        </p>
        <div className="grid grid-cols-2 gap-2.5 sm:flex sm:shrink-0">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[44px] rounded-md border border-[#D4D4D4] bg-[#FFFFFF] px-4 py-2 text-xs sm:text-sm font-medium text-[#0A0A0A] whitespace-nowrap cursor-pointer hover:bg-[#F5F5F5]"
          >
            Biblioteca
          </button>
          <button
            type="button"
            onClick={onCreateNew}
            className="min-h-[44px] rounded-md bg-[#0A0A0A] px-4 py-2 text-xs sm:text-sm font-medium text-[#FFFFFF] whitespace-nowrap cursor-pointer hover:bg-[#262626]"
          >
            Crear nivel
          </button>
        </div>
      </div>
    </main>
  );
}

function DirectionsTutorialSandbox() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const inkRef = useRef(new InkTrailEngine());
  const fxRef = useRef(new InkFXLayer());
  const sfxRef = useRef<AudioEngine | null>(null);

  const [lesson, setLesson] = useState<DirLessonIndex>(0);
  const [stackHits, setStackHits] = useState(0);
  const [timedHits, setTimedHits] = useState(0);
  const [showDemo, setShowDemo] = useState(false);
  const [hint, setHint] = useState('Desliza rápido hacia arriba (↑) dentro del recuadro.');

  const lessonRef = useRef(lesson);
  lessonRef.current = lesson;
  const stackHitsRef = useRef(stackHits);
  stackHitsRef.current = stackHits;
  const showDemoRef = useRef(showDemo);
  showDemoRef.current = showDemo;

  const timedRunRef = useRef<{
    startedAtMs: number;
    notes: TimedBeatNote[];
  }>({
    startedAtMs: 0,
    notes: [],
  });

  const feedbackRef = useRef<{ text: string; subtext?: string; createdAtMs: number } | null>(null);
  const ptrRef = useRef({
    isDown: false,
    downX: 0,
    downY: 0,
    liveDir: null as DirectionIndex | null,
  });

  useEffect(() => {
    const engine = new AudioEngine();
    sfxRef.current = engine;
    return () => engine.dispose();
  }, []);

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
  };

  const selectLesson = (target: DirLessonIndex) => {
    setLesson(target);
    setStackHits(0);
    setShowDemo(false);
    feedbackRef.current = null;
    inkRef.current.clear();
    fxRef.current.clear();

    if (target === 0) {
      setHint('Lección 1: Desliza rápido hacia arriba (↑ N).');
    } else if (target === 1) {
      setHint('Lección 2: Ahora en diagonal hacia arriba-derecha (↗ NE).');
    } else if (target === 2) {
      setHint('Lección 3: Hay 2 flechas encimadas (×2). Desliza dos veces a la derecha (→).');
    } else if (target === 3) {
      startTimedSequence();
      setHint('Lección 4: Desliza en cada dirección justo cuando el anillo llegue al borde.');
    } else {
      setHint('¡Completaste todas las lecciones de 8 Direcciones!');
    }
  };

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

            ctx.fillStyle = '#FAFAFA';
            ctx.fillRect(0, 0, w, h);

            const curLesson = lessonRef.current;
            const p = ptrRef.current;

            // Highlight target sector in static lessons (0, 1, 2) or active timed note (3)
            let activeHighlightDir: DirectionIndex | null =
              curLesson === 0 ? 0 : curLesson === 1 ? 1 : curLesson === 2 ? 2 : null;

            if (curLesson === 3) {
              const run = timedRunRef.current;
              const elapsed = nowMs - run.startedAtMs;
              for (const n of run.notes) {
                if (!n.resolved && elapsed > n.targetOffsetMs + MISS_MS) {
                  n.resolved = true;
                  feedbackRef.current = {
                    text: 'Tarde',
                    subtext: 'Inténtalo al compás',
                    createdAtMs: nowMs,
                  };
                  sfxRef.current?.playSfx('miss');
                }
              }
              const nextPending = run.notes.find((n) => !n.resolved);
              if (nextPending) {
                activeHighlightDir = nextPending.direction;
              } else if (elapsed > (TIMED_SEQUENCE[TIMED_SEQUENCE.length - 1]?.offsetMs ?? 0) + 550) {
                // Loop timed sequence cleanly if player hasn't hit all 4 yet
                startTimedSequence();
              }
            }

            if (activeHighlightDir !== null) {
              const meta = DIRECTIONS[activeHighlightDir];
              ctx.save();
              ctx.fillStyle = 'rgba(10, 10, 10, 0.07)';
              ctx.beginPath();
              ctx.moveTo(cx, cy);
              ctx.arc(cx, cy, compassR, meta.angleRad - Math.PI / 8, meta.angleRad + Math.PI / 8);
              ctx.closePath();
              ctx.fill();
              ctx.restore();
            }

            // Live swipe sector ring
            if (p.isDown && p.liveDir !== null) {
              const liveMeta = DIRECTIONS[p.liveDir];
              ctx.save();
              ctx.strokeStyle = '#0A0A0A';
              ctx.lineWidth = 4;
              ctx.beginPath();
              ctx.arc(cx, cy, compassR + 6, liveMeta.angleRad - Math.PI / 8, liveMeta.angleRad + Math.PI / 8);
              ctx.stroke();
              ctx.restore();
            }

            // Base compass
            ctx.fillStyle = '#FFFFFF';
            ctx.beginPath();
            ctx.arc(cx, cy, compassR, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#D4D4D4';
            ctx.lineWidth = 1.5;
            ctx.stroke();

            ctx.strokeStyle = '#E5E5E5';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.arc(cx, cy, compassR * 0.24, 0, Math.PI * 2);
            ctx.stroke();

            for (const d of DIRECTIONS) {
              ctx.strokeStyle = '#EFEFEF';
              ctx.beginPath();
              ctx.moveTo(cx + d.dx * (compassR * 0.24), cy + d.dy * (compassR * 0.24));
              ctx.lineTo(cx + d.dx * compassR, cy + d.dy * compassR);
              ctx.stroke();

              const lx = cx + d.dx * (compassR + 17);
              const ly = cy + d.dy * (compassR + 17);
              ctx.fillStyle = activeHighlightDir === d.index ? '#0A0A0A' : '#949494';
              ctx.font = `${activeHighlightDir === d.index ? '700' : '600'} 10px "JetBrains Mono", monospace`;
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(d.short, lx, ly);
            }

            const pulse = 0.5 + 0.5 * Math.sin(nowMs * 0.006);

            if (curLesson === 0 || curLesson === 1) {
              const dir = DIRECTIONS[curLesson === 0 ? 0 : 1];
              drawTutorialArrow(ctx, cx, cy, compassR, dir.dx, dir.dy, dir.angleRad, 0, '#0A0A0A', 1);
              drawPulseRing(ctx, cx, cy, compassR * (1 + (1 - pulse) * 0.34));
              if (showDemoRef.current) {
                drawGhostSwipe(ctx, cx, cy, compassR, dir.dx, dir.dy, (nowMs % 1050) / 1050);
              }
            } else if (curLesson === 2) {
              const dir = DIRECTIONS[2];
              const remaining = Math.max(1, 2 - stackHitsRef.current);
              if (remaining >= 2) {
                drawTutorialArrow(ctx, cx, cy, compassR, dir.dx, dir.dy, dir.angleRad, 16, 'rgba(10,10,10,0.68)', 0.78);
                // Numbered order marker '2'
                const perpX = -dir.dy * 16;
                const perpY = dir.dx * 16;
                const nx = cx + dir.dx * (compassR * 0.25) + perpX;
                const ny = cy + dir.dy * (compassR * 0.25) + perpY;
                ctx.fillStyle = '#FFFFFF';
                ctx.strokeStyle = '#0A0A0A';
                ctx.lineWidth = 1.5;
                ctx.beginPath();
                ctx.arc(nx, ny, 8, 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();
                ctx.fillStyle = '#0A0A0A';
                ctx.font = '700 9px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText('2', nx, ny + 0.5);
              }
              drawTutorialArrow(ctx, cx, cy, compassR, dir.dx, dir.dy, dir.angleRad, 0, '#0A0A0A', 1);
              if (remaining > 1) {
                const bx = cx + dir.dx * compassR * 0.92 - dir.dy * 21;
                const by = cy + dir.dy * compassR * 0.92 + dir.dx * 21;
                ctx.fillStyle = '#0A0A0A';
                ctx.strokeStyle = '#FFFFFF';
                ctx.lineWidth = 2;
                ctx.fillRect(bx - 11, by - 9, 22, 18);
                ctx.strokeRect(bx - 11, by - 9, 22, 18);
                ctx.fillStyle = '#FFFFFF';
                ctx.font = '700 10px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(`×${remaining}`, bx, by + 0.5);
              }
              drawPulseRing(ctx, cx, cy, compassR * (1 + (1 - pulse) * 0.3));
              if (showDemoRef.current) {
                drawGhostSwipe(ctx, cx, cy, compassR, dir.dx, dir.dy, (nowMs % 650) / 650);
              }
            } else if (curLesson === 3) {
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
                ctx.strokeStyle = isFirst ? (dt <= 200 ? '#0A0A0A' : 'rgba(10,10,10,0.8)') : 'rgba(10,10,10,0.45)';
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
                  isFirst ? '#0A0A0A' : 'rgba(10,10,10,0.5)',
                  0.38 + prog * 0.62
                );
              }
            } else {
              ctx.fillStyle = '#0A0A0A';
              ctx.font = '800 18px "Plus Jakarta Sans", sans-serif';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText('¡Completado!', cx, cy - 8);
              ctx.fillStyle = '#525252';
              ctx.font = '500 12px "DM Sans", sans-serif';
              ctx.fillText('Listo para jugar niveles reales', cx, cy + 14);
            }

            fxRef.current.render(ctx, nowMs);
            inkRef.current.render(ctx, 'fast-fade', nowMs);

            // Floating judgment feedback
            const fb = feedbackRef.current;
            if (fb) {
              const age = nowMs - fb.createdAtMs;
              if (age < 520) {
                const t = age / 520;
                const alpha = Math.max(0, 1 - t * t);
                ctx.save();
                ctx.fillStyle = `rgba(10, 10, 10, ${alpha.toFixed(2)})`;
                ctx.font = '800 18px "Plus Jakarta Sans", sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText(fb.text, cx, cy - 8 - t * 14);
                if (fb.subtext) {
                  ctx.fillStyle = `rgba(82, 82, 82, ${alpha.toFixed(2)})`;
                  ctx.font = '500 11px "DM Sans", sans-serif';
                  ctx.fillText(fb.subtext, cx, cy + 10 - t * 14);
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
    ptrRef.current = { isDown: true, downX: x, downY: y, liveDir: null };
  };

  const handleMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const p = ptrRef.current;
    if (!canvas || !p.isDown) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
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

    const rect = canvas?.getBoundingClientRect();
    const x = rect ? e.clientX - rect.left : p.downX;
    const y = rect ? e.clientY - rect.top : p.downY;
    const dx = x - p.downX;
    const dy = y - p.downY;
    if (Math.hypot(dx, dy) < 16) return;

    const swipeAngle = Math.atan2(dy, dx);
    const swipeDir = vectorToDirection(dx, dy);
    const nowMs = performance.now();

    if (lesson === 0) {
      if (swipeDir === 0) {
        fxRef.current.triggerBurst(x, y, 'perfect', nowMs);
        sfxRef.current?.playSfx('perfect');
        feedbackRef.current = { text: 'Perfecto', createdAtMs: nowMs };
        selectLesson(1);
      } else {
        fxRef.current.triggerBurst(x, y, 'miss', nowMs);
        sfxRef.current?.playSfx('miss');
        feedbackRef.current = { text: 'Desliza ↑', createdAtMs: nowMs };
      }
    } else if (lesson === 1) {
      if (swipeDir === 1) {
        fxRef.current.triggerBurst(x, y, 'perfect', nowMs);
        sfxRef.current?.playSfx('perfect');
        feedbackRef.current = { text: 'Perfecto', createdAtMs: nowMs };
        selectLesson(2);
      } else {
        fxRef.current.triggerBurst(x, y, 'miss', nowMs);
        sfxRef.current?.playSfx('miss');
        feedbackRef.current = { text: 'Prueba ↗ NE', createdAtMs: nowMs };
      }
    } else if (lesson === 2) {
      if (swipeDir === 2) {
        fxRef.current.triggerBurst(x, y, 'perfect', nowMs);
        sfxRef.current?.playSfx('perfect');
        const next = stackHits + 1;
        setStackHits(next);
        feedbackRef.current = { text: next >= 2 ? '¡Doble!' : '1 de 2', createdAtMs: nowMs };
        if (next >= 2) {
          selectLesson(3);
        } else {
          setHint('¡Una más! Vuelve a deslizar rápido hacia la derecha (→).');
        }
      } else {
        fxRef.current.triggerBurst(x, y, 'miss', nowMs);
        sfxRef.current?.playSfx('miss');
        feedbackRef.current = { text: 'Desliza →', createdAtMs: nowMs };
      }
    } else if (lesson === 3) {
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
          text: grade === 'perfect' ? 'Perfecto' : 'Bien',
          createdAtMs: nowMs,
        };
        const nextCount = timedHits + 1;
        setTimedHits(nextCount);
        if (nextCount >= TIMED_SEQUENCE.length) {
          setLesson(4);
          setHint('¡Completado! Ya dominas deslizar, diagonales, flechas encimadas y ritmo.');
        }
      } else {
        fxRef.current.triggerBurst(x, y, 'miss', nowMs);
        sfxRef.current?.playSfx('miss');
        feedbackRef.current = {
          text: 'Fallo',
          subtext: `Era ${targetMeta.symbol}`,
          createdAtMs: nowMs,
        };
      }
    }
  };

  return (
    <section className="sumi-sheet flex flex-col border border-[#E5E5E5] bg-[#FFFFFF] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F0F0F0] pb-3">
        <div>
          <h2 className="font-display text-base font-semibold text-[#0A0A0A]">
            Práctica · 8 Direcciones (Deslizar)
          </h2>
          <p className="font-mono text-[11px] tabular-nums text-[#525252]">
            {lesson < 4 ? `Lección ${lesson + 1} de 4` : 'Completado'}
            {lesson === 3 ? ` · ${timedHits}/${TIMED_SEQUENCE.length} al ritmo` : ''}
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          {lesson < 3 && (
            <button
              type="button"
              onClick={() => setShowDemo((v) => !v)}
              className={`inline-flex items-center gap-1 rounded border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer ${
                showDemo
                  ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                  : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A] hover:bg-[#F5F5F5]'
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              <span>Demo</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => selectLesson(0)}
            className="inline-flex items-center gap-1 rounded border border-[#D4D4D4] bg-[#FFFFFF] px-2.5 py-1.5 text-xs font-medium text-[#0A0A0A] whitespace-nowrap cursor-pointer hover:bg-[#F5F5F5]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reiniciar</span>
          </button>
        </div>
      </div>

      {/* Quick lesson selector tabs */}
      <div className="mt-2.5 flex flex-wrap gap-1">
        {(
          [
            { id: 0, label: '1. Recta' },
            { id: 1, label: '2. Diagonal' },
            { id: 2, label: '3. Doble ×2' },
            { id: 3, label: '4. Al ritmo' },
          ] as const
        ).map((tab) => (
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
          </button>
        ))}
      </div>

      <div className="mt-3">
        <canvas
          ref={canvasRef}
          onPointerDown={handleDown}
          onPointerMove={handleMove}
          onPointerUp={handleUp}
          onPointerCancel={handleUp}
          className="ink-canvas h-64 w-full border border-[#E5E5E5]"
        />
      </div>

      <p className="mt-3 text-xs font-medium text-[#0A0A0A]">{hint}</p>
    </section>
  );
}

function DrawTutorialSandbox() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const inkRef = useRef(new InkTrailEngine());
  const fxRef = useRef(new InkFXLayer());
  const sfxRef = useRef<AudioEngine | null>(null);

  const [stage, setStage] = useState<0 | 1>(0);
  const [corridorRadius, setCorridorRadius] = useState<number>(0.085);
  const [isDemoPlaying, setIsDemoPlaying] = useState(false);
  const [liveAccuracy, setLiveAccuracy] = useState<number | null>(null);
  const [feedback, setFeedback] = useState(
    'Toca el punto negro inicial (o pulsa Ver demo) y sigue la guía respetando la pausa.'
  );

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

  const resetDrawSandbox = (nextStage?: 0 | 1) => {
    const target = nextStage ?? stage;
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
    setFeedback(
      target === 0
        ? 'Etapa 1: Presiona el punto negro inicial, avanza y detente en la pausa central.'
        : 'Etapa 2: Presiona el punto inicial y acelera cuando la curva cambie rápido.'
    );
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
    setFeedback('Observa cómo el pincel sigue el ritmo y se detiene durante la pausa.');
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
                  setFeedback('Ahora es tu turno: presiona el punto negro inicial y dibújalo.');
                } else {
                  sim.mode = 'done';
                  const ratio = sim.samples > 0 ? sim.inCorridor / sim.samples : 0;
                  const grade = ratio >= 0.78 ? 'perfect' : ratio >= 0.5 ? 'good' : 'miss';
                  fxRef.current.triggerBurst(endPt.x * w, endPt.y * h, grade, nowMs);
                  sfxRef.current?.playSfx(grade);
                  const pct = Math.round(ratio * 100);
                  setLiveAccuracy(pct);
                  setFeedback(
                    grade === 'miss'
                      ? `Precisión ${pct}%. Intenta mantener el trazo dentro del corredor.`
                      : curStage === 0
                        ? `¡Perfecto (${pct}%)! Prueba ahora la Etapa 2 de cambio de velocidad.`
                        : `¡Tutorial completado (${pct}%)! Ya dominas el modo Dibujar.`
                  );
                }
              }
            }

            ctx.fillStyle = '#FAFAFA';
            ctx.fillRect(0, 0, w, h);

            // Widened corridor proportional to selected corridorRadius
            const corridorPx = corridorRef.current * 2 * Math.min(w, h);
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.strokeStyle = '#E5E5E5';
            ctx.lineWidth = corridorPx;
            ctx.beginPath();
            for (let i = 0; i <= 48; i++) {
              const pt = sampleGuide(i / 48, curStage);
              const px = pt.x * w;
              const py = pt.y * h;
              if (i === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            }
            ctx.stroke();

            // Center dashed centerline
            ctx.strokeStyle = '#737373';
            ctx.lineWidth = 2;
            ctx.setLineDash([6, 6]);
            ctx.stroke();
            ctx.setLineDash([]);

            const startPt = sampleGuide(0, curStage);
            const endPt = sampleGuide(1, curStage);

            // Start & End markers
            ctx.fillStyle = '#0A0A0A';
            ctx.beginPath();
            ctx.arc(startPt.x * w, startPt.y * h, 7, 0, Math.PI * 2);
            ctx.fill();

            if (curStage === 0) {
              const pausePt = sampleGuide(0.5, 0);
              ctx.fillStyle = '#FFFFFF';
              ctx.strokeStyle = '#0A0A0A';
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.arc(pausePt.x * w, pausePt.y * h, 6, 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();
            }

            ctx.fillStyle = '#FFFFFF';
            ctx.strokeStyle = '#0A0A0A';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(endPt.x * w, endPt.y * h, 6, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();

            // Animated target ring + live cues
            const guideNow = sampleGuide(sim.mode === 'idle' ? 0 : sim.progress, curStage);
            const gx = guideNow.x * w;
            const gy = guideNow.y * h;

            if (sim.mode === 'idle') {
              const pulse = 0.5 + 0.5 * Math.sin(nowMs * 0.006);
              ctx.strokeStyle = 'rgba(10, 10, 10, 0.5)';
              ctx.lineWidth = 1.5;
              ctx.beginPath();
              ctx.arc(gx, gy, 11 + pulse * 7, 0, Math.PI * 2);
              ctx.stroke();
            }

            ctx.fillStyle = guideNow.waiting ? '#0A0A0A' : '#FFFFFF';
            ctx.strokeStyle = '#0A0A0A';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.arc(gx, gy, guideNow.waiting ? 12 : 9, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();

            // Check distance/lag cues while playing
            if (sim.mode === 'playing' && sim.isDown) {
              const dist = Math.hypot(sim.playerNormX - guideNow.x, sim.playerNormY - guideNow.y);
              const lagX = guideNow.x - sim.playerNormX;
              if (guideNow.waiting) {
                ctx.fillStyle = '#0A0A0A';
                ctx.font = '700 12px "Plus Jakarta Sans", sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText('Mantén quieto · Pausa', gx, Math.max(22, gy - 22));
              } else if (dist > corridorRef.current * 1.25 && lagX > 0.08) {
                ctx.fillStyle = '#0A0A0A';
                ctx.font = '700 12px "Plus Jakarta Sans", sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText('¡Acelera!', gx, Math.max(22, gy - 22));
              } else if (guideNow.fast) {
                ctx.fillStyle = '#525252';
                ctx.font = '600 11px "DM Sans", sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText('Rápido →', gx, Math.max(22, gy - 20));
              }
            } else if (sim.mode === 'demo' && guideNow.waiting) {
              ctx.fillStyle = '#0A0A0A';
              ctx.font = '700 11px "DM Sans", sans-serif';
              ctx.textAlign = 'center';
              ctx.fillText('Pausa...', gx, Math.max(22, gy - 20));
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
    setFeedback(
      stage === 0
        ? 'Sigue el círculo dentro de la banda gris y espera quieto en la pausa.'
        : 'Sigue la guía dentro del corredor y acelera en la curva final.'
    );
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
      setFeedback('Soltaste antes de llegar al final. Toca el punto negro inicial para reintentar.');
    }
    sim.isDown = false;
  };

  return (
    <section className="sumi-sheet flex flex-col border border-[#E5E5E5] bg-[#FFFFFF] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F0F0F0] pb-3">
        <div>
          <h2 className="font-display text-base font-semibold text-[#0A0A0A]">
            Práctica · Dibujar en Tiempo Real
          </h2>
          <p className="font-mono text-[11px] tabular-nums text-[#525252]">
            Etapa {stage + 1} de 2
            {liveAccuracy !== null ? ` · Precisión ${liveAccuracy}%` : ''}
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={startDemo}
            disabled={isDemoPlaying}
            className={`inline-flex items-center gap-1 rounded border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer ${
              isDemoPlaying
                ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A] hover:bg-[#F5F5F5]'
            }`}
          >
            <Play className="h-3.5 w-3.5" />
            <span>Ver demo</span>
          </button>
          <button
            type="button"
            onClick={() => resetDrawSandbox()}
            className="inline-flex items-center gap-1 rounded border border-[#D4D4D4] bg-[#FFFFFF] px-2.5 py-1.5 text-xs font-medium text-[#0A0A0A] whitespace-nowrap cursor-pointer hover:bg-[#F5F5F5]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reiniciar</span>
          </button>
        </div>
      </div>

      {/* Stage & Corridor width quick selector */}
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1">
          <button
            type="button"
            onClick={() => resetDrawSandbox(0)}
            className={`px-2.5 py-1 text-[11px] font-medium whitespace-nowrap cursor-pointer border ${
              stage === 0
                ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                : 'border-[#E5E5E5] bg-[#FAFAFA] text-[#525252] hover:text-[#0A0A0A]'
            }`}
          >
            1. Pausa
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
            2. Velocidad
          </button>
        </div>

        <div className="inline-flex border border-[#D4D4D4] bg-[#FAFAFA] p-0.5">
          {(
            [
              { val: 0.055, label: 'Estrecho' },
              { val: 0.085, label: 'Normal' },
              { val: 0.12, label: 'Amplio' },
            ] as const
          ).map((w) => (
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
          ))}
        </div>
      </div>

      <div className="mt-3">
        <canvas
          ref={canvasRef}
          onPointerDown={handleDown}
          onPointerMove={handleMove}
          onPointerUp={handleUp}
          onPointerCancel={handleUp}
          className="ink-canvas h-64 w-full border border-[#E5E5E5]"
        />
      </div>

      <p className="mt-3 text-xs font-medium text-[#0A0A0A]">{feedback}</p>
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
  tipRatio: number
) {
  const perpX = -dy * lateralPx;
  const perpY = dx * lateralPx;
  const sx = cx + dx * (compassR * 0.24) + perpX;
  const sy = cy + dy * (compassR * 0.24) + perpY;
  const tipDist = compassR * (0.38 + Math.min(1, tipRatio) * 0.5);
  const tx = cx + dx * tipDist + perpX;
  const ty = cy + dy * tipDist + perpY;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 10.5;
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(tx, ty);
  ctx.stroke();

  ctx.strokeStyle = color;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(tx, ty);
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.translate(tx, ty);
  ctx.rotate(angleRad);
  ctx.beginPath();
  ctx.moveTo(6, 0);
  ctx.lineTo(-14, -8);
  ctx.lineTo(-9, 0);
  ctx.lineTo(-14, 8);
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
  frac: number
) {
  const dist = compassR * 0.92 * frac;
  const gx = cx + dx * dist;
  const gy = cy + dy * dist;
  ctx.save();
  ctx.strokeStyle = 'rgba(10, 10, 10, 0.35)';
  ctx.lineWidth = 3;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(gx, gy);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = '#0A0A0A';
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(gx, gy, 6.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawPulseRing(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number
) {
  ctx.save();
  ctx.strokeStyle = 'rgba(10, 10, 10, 0.65)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}
