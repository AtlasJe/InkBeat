import { Download, Edit3, RotateCcw } from 'lucide-react';
import { localizeDifficulty, type Language, useLanguage } from '../lib/i18n';
import type { PlayResult } from '../types/game';
import { InkSealStamp, InkStrokeRule } from './InkSketchPrimitives';

interface ResultsViewProps {
  theme?: 'desk' | 'classic';
  result: PlayResult;
  onRetry: () => void;
  onEdit: () => void;
  onExport: () => void;
  onBackToLibrary: () => void;
}

function getSumiRank(
  accuracy: number,
  lang: Language,
  failed?: boolean
): { grade: string; label: string } {
  if (failed) return { grade: 'X', label: lang === 'es' ? 'Fallido' : 'Failed' };
  if (accuracy >= 95) return { grade: 'S', label: lang === 'es' ? 'Maestro' : 'Master' };
  if (accuracy >= 85) return { grade: 'A', label: lang === 'es' ? 'Preciso' : 'Accurate' };
  if (accuracy >= 70) return { grade: 'B', label: lang === 'es' ? 'Constante' : 'Steady' };
  if (accuracy >= 55) return { grade: 'C', label: lang === 'es' ? 'Practicando' : 'Practicing' };
  return { grade: 'D', label: lang === 'es' ? 'Iniciando' : 'Learning' };
}

export function ResultsView({
  theme = 'classic',
  result,
  onRetry,
  onEdit,
  onExport,
  onBackToLibrary,
}: ResultsViewProps) {
  const { lang, tr } = useLanguage();
  const isDesk = theme === 'desk';
  const modeLabel =
    result.mode === 'directions'
      ? tr('8 Directions', '8 Direcciones')
      : tr('Real-time Draw', 'Dibujo en Tiempo Real');
  const rank = getSumiRank(result.accuracy, lang, result.failed);
  const survivalLabel =
    result.survivalMode === 'sudden-death'
      ? tr('Sudden Death', 'Muerte súbita')
      : result.survivalMode === 'life'
        ? tr('Life Gauge', 'Barra de vida')
        : null;
  const hasTimingStats =
    result.earlyCount !== undefined &&
    result.lateCount !== undefined &&
    !result.wasAuto;
  const totalHits = result.perfectCount + result.goodCount;
  const earlyCount = result.earlyCount ?? 0;
  const lateCount = result.lateCount ?? 0;
  const exactCount = Math.max(0, totalHits - earlyCount - lateCount);

  let timingNote = tr(
    'Balanced synchronization with the beat.',
    'Sincronización equilibrada con el ritmo.'
  );
  if (earlyCount > lateCount + 2 && earlyCount >= totalHits * 0.35) {
    timingNote = tr(
      'Tending early · try decreasing audio offset by -10 to -20 ms.',
      'Tendencia temprana · prueba bajar la compensación de audio entre -10 y -20 ms.'
    );
  } else if (lateCount > earlyCount + 2 && lateCount >= totalHits * 0.35) {
    timingNote = tr(
      'Tending late · try increasing audio offset by +10 to +20 ms.',
      'Tendencia tardía · prueba subir la compensación de audio entre +10 y +20 ms.'
    );
  }

  return (
    <main
      className={
        isDesk
          ? 'mx-auto w-full max-w-6xl px-4 py-7 sm:px-8 sm:py-10'
          : 'w-full px-3.5 py-5 sm:px-5 sm:py-8'
      }
    >
      <section
        className={
          isDesk
            ? 'paper-sheet paper-stack paper-notebook relative mx-auto w-full max-w-3xl p-6 sm:p-8 lg:-rotate-[0.35deg]'
            : 'sumi-sheet border border-[#E5E5E5] bg-[#FFFFFF] p-4 sm:p-6'
        }
      >
        {isDesk && (
          <div
            aria-hidden="true"
            className="desk-tape pointer-events-none absolute -top-3 left-1/2 h-6 w-20 -translate-x-1/2 rotate-[1.4deg]"
          />
        )}

        <div
          className={`flex items-start justify-between gap-4 pb-5 sm:pb-6 ${
            isDesk ? '' : 'border-b border-[#F0F0F0]'
          }`}
        >
          <div className="flex min-w-0 items-center gap-3.5">
            {result.coverImage && (
              <div
                className={`h-14 w-14 shrink-0 overflow-hidden sm:h-16 sm:w-16 ${
                  isDesk
                    ? 'ink-sketch-box-light bg-[#FAF8F2]'
                    : 'border border-[#E5E5E5] bg-[#FAFAFA]'
                }`}
              >
                <img
                  src={result.coverImage}
                  alt=""
                  className="h-full w-full object-cover"
                />
              </div>
            )}
            <div className="min-w-0">
              <p className={isDesk ? 'text-[14px] font-medium text-[#57524C]' : 'text-xs font-medium text-[#525252]'}>
                {result.failed
                  ? tr('Run aborted', 'Partida interrumpida')
                  : tr('Final result', 'Resultado final')}{' '}
                · {modeLabel}
                {result.difficulty ? ` · ${localizeDifficulty(result.difficulty, lang)}` : ''}
                {result.songArtist ? ` · ♪ ${result.songArtist}` : ''}
                {result.author ? ` · ${tr('chart by', 'nivel por')} ${result.author}` : ''}
                {survivalLabel ? ` · ${survivalLabel}` : ''}
                {result.playbackRate && result.playbackRate !== 1
                  ? result.playbackRate < 1
                    ? ` · ${tr('Practice', 'Práctica')} ${result.playbackRate}x`
                    : ` · ${tr('Speed', 'Velocidad')} ${result.playbackRate}x`
                  : ''}
                {result.wasAuto ? ` · ${tr('Auto Mode', 'Modo Auto')}` : ''}
              </p>
              <h1
                className={`mt-1 truncate font-display font-bold tracking-tight ${
                  isDesk
                    ? 'text-3xl leading-none text-[#171513] sm:text-4xl'
                    : 'text-xl text-[#0A0A0A] sm:text-2xl'
                }`}
              >
                {result.levelTitle}
              </h1>
            </div>
          </div>

          <InkSealStamp
            text={rank.grade}
            subtext={rank.label}
            className={`h-16 w-16 shrink-0 -rotate-[4deg] sm:h-[72px] sm:w-[72px] ${
              result.failed
                ? isDesk
                  ? 'text-[#57524C]'
                  : 'text-[#525252]'
                : 'text-[#B91C1C]'
            }`}
          />
        </div>

        {isDesk && <InkStrokeRule />}

        <div
          className={`grid grid-cols-3 gap-3 py-5 sm:gap-6 sm:py-6 ${
            isDesk ? '' : 'border-b border-[#F0F0F0]'
          }`}
        >
          <div>
            <div className={isDesk ? 'text-[15px] text-[#57524C]' : 'text-xs text-[#525252]'}>
              {tr('Score', 'Puntuación')}
            </div>
            <div
              className={`mt-1 font-mono text-2xl font-bold tabular-nums sm:text-3xl ${
                isDesk ? 'text-[#171513]' : 'text-[#0A0A0A]'
              }`}
            >
              {result.score}
            </div>
          </div>
          <div>
            <div className={isDesk ? 'text-[15px] text-[#57524C]' : 'text-xs text-[#525252]'}>
              {tr('Accuracy', 'Precisión')}
            </div>
            <div
              className={`mt-1 font-mono text-2xl font-bold tabular-nums sm:text-3xl ${
                isDesk ? 'text-[#171513]' : 'text-[#0A0A0A]'
              }`}
            >
              {result.accuracy}%
            </div>
          </div>
          <div>
            <div className={isDesk ? 'text-[15px] text-[#57524C]' : 'text-xs text-[#525252]'}>
              {tr('Max Combo', 'Combo Máx')}
            </div>
            <div
              className={`mt-1 font-mono text-2xl font-bold tabular-nums sm:text-3xl ${
                isDesk ? 'text-[#171513]' : 'text-[#0A0A0A]'
              }`}
            >
              {result.maxCombo}x
            </div>
          </div>
        </div>

        {isDesk && <InkStrokeRule className="opacity-70" />}

        <div className="grid grid-cols-3 gap-3 py-5 font-mono text-sm tabular-nums sm:gap-6 sm:py-6">
          <div>
            <span className={`block font-sans ${isDesk ? 'text-[15px] text-[#57524C]' : 'text-xs text-[#525252]'}`}>
              {tr('Perfect', 'Perfecto')}
            </span>
            <strong className={`mt-0.5 block text-lg ${isDesk ? 'text-[#171513]' : 'text-[#0A0A0A]'}`}>
              {result.perfectCount}
            </strong>
          </div>
          <div>
            <span className={`block font-sans ${isDesk ? 'text-[15px] text-[#57524C]' : 'text-xs text-[#525252]'}`}>
              {tr('Good', 'Bien')}
            </span>
            <strong className={`mt-0.5 block text-lg ${isDesk ? 'text-[#171513]' : 'text-[#0A0A0A]'}`}>
              {result.goodCount}
            </strong>
          </div>
          <div>
            <span className={`block font-sans ${isDesk ? 'text-[15px] text-[#57524C]' : 'text-xs text-[#525252]'}`}>
              {tr('Miss', 'Fallo')}
            </span>
            <strong className={`mt-0.5 block text-lg ${isDesk ? 'text-[#57524C]' : 'text-[#525252]'}`}>
              {result.missCount}
            </strong>
          </div>
        </div>

        {hasTimingStats && totalHits > 0 && (
          <div className={`${isDesk ? 'pt-2 pb-4' : 'border-t border-[#F0F0F0] py-4 sm:py-5'}`}>
            {isDesk && <InkStrokeRule className="mb-3 opacity-70" />}
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2
                className={
                  isDesk
                    ? 'font-display text-xl font-bold text-[#171513]'
                    : 'font-display text-xs font-semibold uppercase tracking-wide text-[#525252]'
                }
              >
                {tr('Timing (Early vs. Late)', 'Sincronización (Temprano vs. Tarde)')}
              </h2>
              <span className={isDesk ? 'text-[14px] text-[#57524C]' : 'text-xs text-[#525252]'}>
                {timingNote}
              </span>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-3 font-mono text-sm tabular-nums sm:gap-6">
              <div>
                <span className={`block font-sans ${isDesk ? 'text-[14px] text-[#57524C]' : 'text-xs text-[#525252]'}`}>
                  {tr('Early', 'Temprano')}
                </span>
                <strong className={`mt-0.5 block text-base ${isDesk ? 'text-[#171513]' : 'text-[#0A0A0A]'}`}>
                  {earlyCount}
                </strong>
              </div>
              <div>
                <span className={`block font-sans ${isDesk ? 'text-[14px] text-[#57524C]' : 'text-xs text-[#525252]'}`}>
                  {tr('On beat', 'Al ritmo')}
                </span>
                <strong className={`mt-0.5 block text-base ${isDesk ? 'text-[#171513]' : 'text-[#0A0A0A]'}`}>
                  {exactCount}
                </strong>
              </div>
              <div>
                <span className={`block font-sans ${isDesk ? 'text-[14px] text-[#57524C]' : 'text-xs text-[#525252]'}`}>
                  {tr('Late', 'Tarde')}
                </span>
                <strong className={`mt-0.5 block text-base ${isDesk ? 'text-[#171513]' : 'text-[#0A0A0A]'}`}>
                  {lateCount}
                </strong>
              </div>
            </div>
          </div>
        )}

        <div
          className={`mt-4 flex flex-col-reverse gap-2.5 pt-5 sm:flex-row sm:items-center sm:justify-between ${
            isDesk ? '' : 'border-t border-[#E5E5E5]'
          }`}
        >
          <button
            type="button"
            onClick={onBackToLibrary}
            className={
              isDesk
                ? 'ink-btn-outline min-h-[44px] w-full px-4 py-2 text-[15px] font-medium whitespace-nowrap shrink-0 cursor-pointer sm:w-auto'
                : 'min-h-[44px] w-full rounded-md border border-[#D4D4D4] bg-[#FFFFFF] px-4 py-2.5 text-sm font-medium text-[#0A0A0A] whitespace-nowrap shrink-0 cursor-pointer hover:bg-[#F5F5F5] sm:w-auto'
            }
          >
            {isDesk ? tr('Back to menu', 'Volver al menú') : tr('Back to Library', 'Volver a biblioteca')}
          </button>

          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
            <button
              type="button"
              onClick={onExport}
              className={
                isDesk
                  ? 'ink-btn-outline inline-flex min-h-[44px] items-center justify-center gap-1.5 px-4 py-2 text-[15px] font-medium whitespace-nowrap shrink-0 cursor-pointer'
                  : 'inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-md border border-[#D4D4D4] bg-[#FFFFFF] px-3.5 py-2.5 text-sm font-medium text-[#0A0A0A] whitespace-nowrap shrink-0 cursor-pointer hover:bg-[#F5F5F5]'
              }
            >
              <Download className="h-4 w-4" />
              <span>{tr('Export', 'Exportar')}</span>
            </button>
            <button
              type="button"
              onClick={onEdit}
              className={
                isDesk
                  ? 'ink-btn-outline inline-flex min-h-[44px] items-center justify-center gap-1.5 px-4 py-2 text-[15px] font-medium whitespace-nowrap shrink-0 cursor-pointer'
                  : 'inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-md border border-[#D4D4D4] bg-[#FFFFFF] px-4 py-2.5 text-sm font-medium text-[#0A0A0A] whitespace-nowrap shrink-0 cursor-pointer hover:bg-[#F5F5F5]'
              }
            >
              <Edit3 className="h-4 w-4" />
              <span>{tr('Edit', 'Editar')}</span>
            </button>
            <button
              type="button"
              onClick={onRetry}
              className={
                isDesk
                  ? 'ink-btn-fill col-span-2 inline-flex min-h-[44px] items-center justify-center gap-1.5 px-5 py-2 text-[16px] font-semibold whitespace-nowrap shrink-0 cursor-pointer sm:col-span-1'
                  : 'col-span-2 inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-md bg-[#0A0A0A] px-5 py-2.5 text-sm font-medium text-[#FFFFFF] whitespace-nowrap shrink-0 cursor-pointer hover:bg-[#262626] sm:col-span-1'
              }
            >
              <RotateCcw className="h-4 w-4" />
              <span>{tr('Play Again', 'Jugar de nuevo')}</span>
            </button>
          </div>
        </div>
      </section>
    </main>
  );
}
