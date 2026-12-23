import { useState } from 'react';
import { ArrowLeft, X } from 'lucide-react';
import { CHANGELOG_ENTRIES, PRE_JAM_BASELINE } from '../data/changelog';
import { CHANGELOG_ENTRIES_ES, PRE_JAM_BASELINE_ES, useLanguage } from '../lib/i18n';
import { InkChoiceButton, InkSealStamp, InkStrokeRule } from './InkSketchPrimitives';

interface ChangelogModalProps {
  theme?: 'desk' | 'classic';
  variant?: 'modal' | 'desk-sheet';
  onClose: () => void;
}

type ChangelogFilter = 'all' | 'jam' | 'pre-jam';

export function ChangelogModal({
  theme = 'classic',
  variant = 'modal',
  onClose,
}: ChangelogModalProps) {
  const { lang, tr } = useLanguage();
  const [filter, setFilter] = useState<ChangelogFilter>('all');
  const isDesk = theme === 'desk';
  const entries = lang === 'es' ? CHANGELOG_ENTRIES_ES : CHANGELOG_ENTRIES;
  const baseline = lang === 'es' ? PRE_JAM_BASELINE_ES : PRE_JAM_BASELINE;

  const filterOptions: Array<{ id: ChangelogFilter; en: string; es: string }> = [
    { id: 'all', en: 'Compare all', es: 'Comparar todo' },
    { id: 'jam', en: 'New in v1.0', es: 'Nuevo en v1.0' },
    { id: 'pre-jam', en: 'Before the Jam', es: 'Antes de la Jam' },
  ];

  const showJam = filter === 'all' || filter === 'jam';
  const showBaseline = filter === 'all' || filter === 'pre-jam';

  const sheetBody = (
    <div
      className={
        variant === 'desk-sheet'
          ? 'paper-sheet paper-stack paper-notebook relative mx-auto w-full max-w-2xl p-6 sm:p-9 lg:-rotate-[0.4deg]'
          : isDesk
            ? 'paper-sheet paper-stack relative max-h-[86dvh] w-full max-w-lg overflow-y-auto p-5 sm:p-7'
            : 'sumi-sheet relative max-h-[86dvh] w-full max-w-lg overflow-y-auto border border-[#0A0A0A] bg-[#FFFFFF] p-5 sm:p-6'
      }
    >
      {isDesk && (
        <div
          aria-hidden="true"
          className="desk-tape pointer-events-none absolute -top-3 left-1/2 h-6 w-20 -translate-x-1/2 -rotate-[1.5deg]"
        />
      )}

      {variant === 'desk-sheet' && (
        <div className="mb-3 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 text-[15px] font-semibold text-[#171513] underline decoration-[#171513]/40 underline-offset-4 cursor-pointer hover:decoration-[#171513]"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>{tr('Back to menu', 'Volver al menú')}</span>
          </button>
          <InkSealStamp text="JAM" subtext="v1.0" className="h-14 w-14 -rotate-[6deg] text-[#B91C1C]" />
        </div>
      )}

      <div
        className={`flex items-start justify-between gap-3 ${
          isDesk ? '' : 'border-b border-[#E5E5E5] pb-3.5'
        }`}
      >
        <div>
          <h2
            className={`font-display font-bold tracking-tight text-[#171513] ${
              isDesk ? 'text-3xl sm:text-4xl leading-none' : 'text-lg sm:text-xl text-[#0A0A0A]'
            }`}
          >
            {tr('Changelog', 'Historial de cambios')}
          </h2>
          <p className={isDesk ? 'mt-1 text-[15px] text-[#57524C]' : 'mt-0.5 text-xs text-[#525252]'}>
            {tr(
              'Compare v1.0 Jam Edition against what existed before the Jam',
              'Compara la v1.0 Edición Jam con lo que ya existía antes de la Jam'
            )}
          </p>
        </div>

        {variant === 'modal' && (
          <button
            type="button"
            onClick={onClose}
            aria-label={tr('Close changelog', 'Cerrar historial de cambios')}
            className={`inline-flex h-9 w-9 shrink-0 items-center justify-center border cursor-pointer ${
              isDesk
                ? 'ink-sketch-box-light bg-[#FAF8F2] text-[#171513] hover:border-[#171513]'
                : 'rounded-md border-[#D4D4D4] bg-[#FFFFFF] text-[#0A0A0A] hover:bg-[#F5F5F5]'
            }`}
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className={`flex flex-wrap items-center gap-1.5 ${isDesk ? 'mt-4' : 'mt-3.5'}`}>
        {filterOptions.map((opt) =>
          isDesk ? (
            <InkChoiceButton
              key={opt.id}
              active={filter === opt.id}
              onClick={() => setFilter(opt.id)}
              className="px-3 py-1.5 text-[14px]"
            >
              {lang === 'es' ? opt.es : opt.en}
            </InkChoiceButton>
          ) : (
            <button
              key={opt.id}
              type="button"
              onClick={() => setFilter(opt.id)}
              className={`min-h-[32px] border px-3 text-xs font-medium cursor-pointer transition-colors ${
                filter === opt.id
                  ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF]'
                  : 'border-[#D4D4D4] bg-[#FFFFFF] text-[#262626] hover:bg-[#F5F5F5]'
              }`}
            >
              {lang === 'es' ? opt.es : opt.en}
            </button>
          )
        )}
      </div>

      {isDesk && <InkStrokeRule className="mt-4 mb-5" />}

      <div className={isDesk ? 'space-y-8' : 'mt-5 space-y-8'}>
        {showJam &&
          entries.map((entry) => (
            <article key={entry.version} className="space-y-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3
                  className={`font-display font-bold text-[#171513] ${
                    isDesk ? 'text-2xl leading-none' : 'text-base text-[#0A0A0A]'
                  }`}
                >
                  v{entry.version} · {entry.label}
                </h3>
                <span className="font-mono text-[11px] tabular-nums text-[#525252]">
                  {entry.date}
                </span>
              </div>

              <p
                className={
                  isDesk
                    ? 'text-[16px] leading-relaxed text-[#44403C]'
                    : 'text-xs leading-relaxed text-[#525252] sm:text-sm'
                }
              >
                {entry.summary}
              </p>

              <div className="space-y-4">
                {entry.sections.map((section) => (
                  <div
                    key={section.heading}
                    className={isDesk ? 'pt-2' : 'border-t border-[#F0F0F0] pt-3'}
                  >
                    {isDesk && <InkStrokeRule className="mb-2.5 opacity-70" />}
                    <h4
                      className={
                        isDesk
                          ? 'font-display text-xl font-bold text-[#171513]'
                          : 'font-display text-xs font-semibold uppercase tracking-wide text-[#0A0A0A]'
                      }
                    >
                      {section.heading}
                    </h4>
                    <ul
                      className={
                        isDesk
                          ? 'mt-1.5 space-y-1.5 text-[15px] leading-relaxed text-[#292524]'
                          : 'mt-2 space-y-1.5 text-xs leading-relaxed text-[#262626] sm:text-[13px]'
                      }
                    >
                      {section.items.map((item) => (
                        <li key={item} className="flex gap-2">
                          <span aria-hidden="true" className="font-semibold text-[#171513]">
                            +
                          </span>
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </article>
          ))}

        {showJam && showBaseline && (
          isDesk ? (
            <InkStrokeRule className="my-2 opacity-90" />
          ) : (
            <div className="border-t-2 border-dashed border-[#D4D4D4]" />
          )
        )}

        {showBaseline && (
          <article
            className={`space-y-4 ${
              isDesk
                ? 'ink-sketch-box-light bg-[#F6F2E7]/80 p-4 sm:p-5'
                : 'border border-[#E5E5E5] bg-[#FAFAFA] p-4'
            }`}
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3
                className={`font-display font-bold ${
                  isDesk ? 'text-2xl leading-none text-[#44403C]' : 'text-base text-[#404040]'
                }`}
              >
                {baseline.label}
              </h3>
              <span className="font-mono text-[11px] tabular-nums text-[#737373]">
                {baseline.date}
              </span>
            </div>

            <p
              className={
                isDesk
                  ? 'text-[15px] leading-relaxed text-[#57524C]'
                  : 'text-xs leading-relaxed text-[#525252] sm:text-sm'
              }
            >
              {baseline.summary}
            </p>

            <div className="space-y-4">
              {baseline.sections.map((section) => (
                <div
                  key={section.heading}
                  className={isDesk ? 'pt-2' : 'border-t border-[#E5E5E5] pt-3'}
                >
                  {isDesk && <InkStrokeRule className="mb-2.5 opacity-45" />}
                  <h4
                    className={
                      isDesk
                        ? 'font-display text-lg font-bold text-[#44403C]'
                        : 'font-display text-xs font-semibold uppercase tracking-wide text-[#404040]'
                    }
                  >
                    {section.heading}
                  </h4>
                  <ul
                    className={
                      isDesk
                        ? 'mt-1.5 space-y-1.5 text-[14px] leading-relaxed text-[#44403C]'
                        : 'mt-2 space-y-1.5 text-xs leading-relaxed text-[#525252] sm:text-[13px]'
                    }
                  >
                    {section.items.map((item) => (
                      <li key={item} className="flex gap-2">
                        <span aria-hidden="true" className="text-[#78716C]">
                          ·
                        </span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </article>
        )}
      </div>

      <div
        className={`mt-6 flex justify-end pt-4 ${
          isDesk ? '' : 'border-t border-[#E5E5E5]'
        }`}
      >
        <button
          type="button"
          onClick={onClose}
          className={
            isDesk
              ? 'ink-btn-fill min-h-[42px] px-6 text-[15px] font-semibold cursor-pointer'
              : 'min-h-[40px] bg-[#0A0A0A] px-5 text-xs font-semibold text-[#FFFFFF] cursor-pointer hover:bg-[#262626]'
          }
        >
          {variant === 'desk-sheet'
            ? tr('Back to menu', 'Volver al menú')
            : tr('Close', 'Cerrar')}
        </button>
      </div>
    </div>
  );

  if (variant === 'desk-sheet') {
    return sheetBody;
  }

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 ${
        isDesk ? 'bg-[#2A2622]/75' : 'bg-[#0A0A0A]/45'
      }`}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={tr('Changelog', 'Historial de cambios')}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg"
      >
        {sheetBody}
      </div>
    </div>
  );
}
