import { Download, Edit3, RotateCcw } from 'lucide-react';
import { getDifficultyLabel, type PlayResult } from '../types/game';

interface ResultsViewProps {
  result: PlayResult;
  onRetry: () => void;
  onEdit: () => void;
  onExport: () => void;
  onBackToLibrary: () => void;
}

function getSumiRank(accuracy: number, failed?: boolean): { grade: string; label: string } {
  if (failed) return { grade: 'X', label: 'Fallido' };
  if (accuracy >= 95) return { grade: 'S', label: 'Maestro' };
  if (accuracy >= 85) return { grade: 'A', label: 'Preciso' };
  if (accuracy >= 70) return { grade: 'B', label: 'Firme' };
  return { grade: 'C', label: 'En práctica' };
}

export function ResultsView({
  result,
  onRetry,
  onEdit,
  onExport,
  onBackToLibrary,
}: ResultsViewProps) {
  const modeLabel =
    result.mode === 'directions' ? '8 Direcciones' : 'Dibujar en tiempo real';
  const rank = getSumiRank(result.accuracy, result.failed);
  const survivalLabel =
    result.survivalMode === 'sudden-death'
      ? 'Muerte súbita'
      : result.survivalMode === 'life'
        ? 'Barra de vida'
        : null;
  const hasTimingStats =
    result.earlyCount !== undefined &&
    result.lateCount !== undefined &&
    !result.wasAuto;
  const totalHits = result.perfectCount + result.goodCount;
  const earlyCount = result.earlyCount ?? 0;
  const lateCount = result.lateCount ?? 0;
  const exactCount = Math.max(0, totalHits - earlyCount - lateCount);

  let timingNote = 'Sincronización equilibrada con el pulso.';
  if (earlyCount > lateCount + 2 && earlyCount >= totalHits * 0.35) {
    timingNote = 'Tendencia a adelantarte · prueba bajar el offset unos -10 o -20 ms.';
  } else if (lateCount > earlyCount + 2 && lateCount >= totalHits * 0.35) {
    timingNote = 'Tendencia a atrasarte · prueba subir el offset unos +10 o +20 ms.';
  }

  return (
    <main className="w-full px-3.5 py-5 sm:px-5 sm:py-8">
      <section className="sumi-sheet border border-[#E5E5E5] bg-[#FFFFFF] p-4 sm:p-6">
        <div className="flex items-start justify-between gap-4 border-b border-[#F0F0F0] pb-5 sm:pb-6">
          <div className="flex min-w-0 items-center gap-3.5">
            {result.coverImage && (
              <div className="h-14 w-14 shrink-0 overflow-hidden border border-[#E5E5E5] bg-[#FAFAFA] sm:h-16 sm:w-16">
                <img
                  src={result.coverImage}
                  alt=""
                  className="h-full w-full object-cover"
                />
              </div>
            )}
            <div className="min-w-0">
              <p className="text-xs font-medium text-[#525252]">
                {result.failed ? 'Partida detenida' : 'Resultado final'} · {modeLabel}
                {result.difficulty ? ` · ${getDifficultyLabel(result.difficulty)}` : ''}
                {result.author ? ` · por ${result.author}` : ''}
                {survivalLabel ? ` · ${survivalLabel}` : ''}
                {result.playbackRate && result.playbackRate !== 1
                  ? result.playbackRate < 1
                    ? ` · Práctica ${result.playbackRate}x`
                    : ` · Velocidad ${result.playbackRate}x`
                  : ''}
                {result.wasAuto ? ' · Modo Auto' : ''}
              </p>
              <h1 className="mt-1 truncate font-display text-xl font-bold tracking-tight text-[#0A0A0A] sm:text-2xl">
                {result.levelTitle}
              </h1>
            </div>
          </div>

          <div
            className={`flex h-14 w-14 shrink-0 flex-col items-center justify-center border-2 sm:h-16 sm:w-16 ${
              result.failed
                ? 'border-[#0A0A0A] bg-[#FFFFFF] text-[#0A0A0A]'
                : 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
            }`}
            title={`Rango ${rank.grade} (${rank.label})`}
          >
            <span className="font-display text-2xl leading-none font-bold sm:text-3xl">
              {rank.grade}
            </span>
            <span className="mt-0.5 text-[10px] font-medium tracking-wide opacity-80">
              {rank.label}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3 border-b border-[#F0F0F0] py-5 sm:gap-6 sm:py-6">
          <div>
            <div className="text-xs text-[#525252]">Puntuación</div>
            <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#0A0A0A] sm:text-3xl">
              {result.score}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#525252]">Precisión</div>
            <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#0A0A0A] sm:text-3xl">
              {result.accuracy}%
            </div>
          </div>
          <div>
            <div className="text-xs text-[#525252]">Combo máximo</div>
            <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#0A0A0A] sm:text-3xl">
              {result.maxCombo}x
            </div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3 py-5 font-mono text-sm tabular-nums sm:gap-6 sm:py-6">
          <div>
            <span className="block font-sans text-xs text-[#525252]">Perfectos</span>
            <strong className="mt-0.5 block text-lg text-[#0A0A0A]">{result.perfectCount}</strong>
          </div>
          <div>
            <span className="block font-sans text-xs text-[#525252]">Bien</span>
            <strong className="mt-0.5 block text-lg text-[#0A0A0A]">{result.goodCount}</strong>
          </div>
          <div>
            <span className="block font-sans text-xs text-[#525252]">Fallos</span>
            <strong className="mt-0.5 block text-lg text-[#525252]">{result.missCount}</strong>
          </div>
        </div>

        {hasTimingStats && totalHits > 0 && (
          <div className="border-t border-[#F0F0F0] py-4 sm:py-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-display text-xs font-semibold uppercase tracking-wide text-[#525252]">
                Sincronización (Temprano vs. Tardío)
              </h2>
              <span className="text-xs text-[#525252]">{timingNote}</span>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-3 font-mono text-sm tabular-nums sm:gap-6">
              <div>
                <span className="block font-sans text-xs text-[#525252]">Temprano</span>
                <strong className="mt-0.5 block text-base text-[#0A0A0A]">{earlyCount}</strong>
              </div>
              <div>
                <span className="block font-sans text-xs text-[#525252]">En el pulso</span>
                <strong className="mt-0.5 block text-base text-[#0A0A0A]">{exactCount}</strong>
              </div>
              <div>
                <span className="block font-sans text-xs text-[#525252]">Tardío</span>
                <strong className="mt-0.5 block text-base text-[#0A0A0A]">{lateCount}</strong>
              </div>
            </div>
          </div>
        )}

        <div className="mt-4 flex flex-col-reverse gap-2.5 border-t border-[#E5E5E5] pt-5 sm:flex-row sm:items-center sm:justify-between">
          <button
            type="button"
            onClick={onBackToLibrary}
            className="min-h-[44px] w-full rounded-md border border-[#D4D4D4] bg-[#FFFFFF] px-4 py-2.5 text-sm font-medium text-[#0A0A0A] whitespace-nowrap shrink-0 cursor-pointer hover:bg-[#F5F5F5] sm:w-auto"
          >
            Volver a Biblioteca
          </button>

          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
            <button
              type="button"
              onClick={onExport}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-md border border-[#D4D4D4] bg-[#FFFFFF] px-3.5 py-2.5 text-sm font-medium text-[#0A0A0A] whitespace-nowrap shrink-0 cursor-pointer hover:bg-[#F5F5F5]"
            >
              <Download className="h-4 w-4" />
              <span>Exportar</span>
            </button>
            <button
              type="button"
              onClick={onEdit}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-md border border-[#D4D4D4] bg-[#FFFFFF] px-4 py-2.5 text-sm font-medium text-[#0A0A0A] whitespace-nowrap shrink-0 cursor-pointer hover:bg-[#F5F5F5]"
            >
              <Edit3 className="h-4 w-4" />
              <span>Editar</span>
            </button>
            <button
              type="button"
              onClick={onRetry}
              className="col-span-2 inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-md bg-[#0A0A0A] px-5 py-2.5 text-sm font-medium text-[#FFFFFF] whitespace-nowrap shrink-0 cursor-pointer hover:bg-[#262626] sm:col-span-1"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Jugar otra vez</span>
            </button>
          </div>
        </div>
      </section>
    </main>
  );
}
