import React, { useEffect, useRef } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Flag,
  Loader2,
  Send,
  XCircle,
} from 'lucide-react';
import { CBT_CONFIG } from '../../config/cbtConfig';
import { CbtQuestionNavPanel } from './CbtQuestionNavPanel';
import type { OptionLetter } from '../../data/cbtQuestionBank';
import { ArabicAwareParagraphs, ArabicAwareText } from '../SharedUI';
import type {
  CbtExamMode,
  CbtPracticeFeedbackItem,
  CbtRenderedQuestion,
} from './types';

interface CbtQuestionPageProps {
  mode: CbtExamMode;
  questions: CbtRenderedQuestion[];
  currentIndex: number;
  answers: Record<string, OptionLetter>;
  flaggedIds: string[];
  remainingSeconds: number;
  navPanelOpen: boolean;
  checkingPracticeQId: string | null;
  practiceFeedbackMap: Record<string, CbtPracticeFeedbackItem>;
  submittingBusy: boolean;
  onToggleNavPanel: () => void;
  onJumpToIndex: (index: number) => void;
  onSelectOption: (questionId: string, chosenDisplayLetter: OptionLetter) => void;
  onToggleFlag: (questionId: string) => void;
  onPrev: () => void;
  onNext: () => void;
  onRequestSubmit: () => void;
}

export function CbtQuestionPage({
  mode,
  questions,
  currentIndex,
  answers,
  flaggedIds,
  remainingSeconds,
  navPanelOpen,
  checkingPracticeQId,
  practiceFeedbackMap,
  submittingBusy,
  onToggleNavPanel,
  onJumpToIndex,
  onSelectOption,
  onToggleFlag,
  onPrev,
  onNext,
  onRequestSubmit,
}: CbtQuestionPageProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    scrollerRef.current?.scrollTo({ top: 0 });
  }, [currentIndex]);

  const question = questions[currentIndex];
  if (!question) return null;

  const isUh = mode === 'UH';
  const showFiveMinWarning =
    isUh && remainingSeconds > 0 && remainingSeconds <= CBT_CONFIG.uhWarningThresholdSeconds;
  const isFlagged = flaggedIds.includes(question.questionId);
  const selectedDisplayLetter = answers[question.questionId];
  const isCheckingPractice = checkingPracticeQId === question.questionId;
  const feedback =
    mode === 'LATIHAN' && CBT_CONFIG.showExplanationImmediatelyInPractice
      ? practiceFeedbackMap[question.questionId]
      : undefined;

  const correctDisplayOption = feedback
    ? question.options.find((o) => o.canonicalLetter === feedback.correctCanonicalLetter)
    : undefined;

  const isFirst = currentIndex === 0;
  const isLast = currentIndex === questions.length - 1;

  return (
    <>
    {/* Panel Nomor Soal di HP: kartu tetap di atas, tidak ikut digulir */}
    <div className="shrink-0 px-3.5 pt-3 sm:px-6 lg:hidden">
      <div className="mx-auto max-w-3xl">
        <CbtQuestionNavPanel
          variant="mobile"
          questions={questions}
          currentIndex={currentIndex}
          answers={answers}
          flaggedIds={flaggedIds}
          isOpen={navPanelOpen}
          onToggleOpen={onToggleNavPanel}
          onJumpToIndex={onJumpToIndex}
        />
      </div>
    </div>

    {/* Area utama: soal digulir, panel nomor di laptop tetap diam */}
    <div className="mx-auto flex min-h-0 w-full max-w-3xl flex-1 px-3.5 sm:px-6 lg:max-w-5xl lg:gap-5">
      <div
        id="cbt-soal-atas"
        ref={scrollerRef}
        className="scroll-mt-4 min-h-0 min-w-0 flex-1 space-y-4 overflow-y-auto overscroll-contain py-5 sm:py-6"
      >
        {showFiveMinWarning && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs font-bold text-amber-950"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <span>
              Peringatan: Sisa waktu Ulangan Harian tinggal kurang dari 5 menit! Segera periksa
              jawaban Anda sebelum sistem mengumpulkan secara otomatis.
            </span>
          </div>
        )}

        {/* Kartu 1 Soal per Layar */}
        <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2 text-xs font-extrabold text-[#14274e] tabular-nums">
              <span>
                Soal {currentIndex + 1} dari {questions.length}
              </span>
              {isFlagged && (
                <>
                  <span className="text-slate-300">·</span>
                  <span className="text-amber-700">Ditandai Ragu-ragu</span>
                </>
              )}
            </div>
            <span className="text-[11px] font-semibold text-slate-500">
              Pilihan Ganda A–E · Tersimpan otomatis
            </span>
          </div>

          <div className="mt-4 text-sm leading-relaxed font-semibold text-[#14274e] sm:text-base">
            <ArabicAwareParagraphs text={question.stemText} />
          </div>

          <div className="mt-5 space-y-2.5">
            {question.options.map((opt) => {
              const isChosen = selectedDisplayLetter === opt.displayLetter;
              const showPracticeHighlight = Boolean(feedback && isChosen);

              let rowClasses =
                'border-slate-200 bg-white text-[#14274e] hover:border-slate-300 hover:bg-slate-50';
              let badgeClasses = 'bg-slate-100 text-[#14274e]';

              if (showPracticeHighlight && feedback) {
                if (feedback.isCorrect) {
                  rowClasses = 'border-emerald-600 bg-emerald-50 text-[#14274e]';
                  badgeClasses = 'bg-emerald-600 text-white';
                } else {
                  rowClasses = 'border-red-500 bg-red-50 text-[#14274e]';
                  badgeClasses = 'bg-red-600 text-white';
                }
              } else if (isChosen) {
                rowClasses = 'border-blue-600 bg-blue-50/80 text-[#14274e]';
                badgeClasses = 'bg-blue-600 text-white';
              }

              return (
                <button
                  key={opt.displayLetter}
                  type="button"
                  disabled={submittingBusy}
                  onClick={() => onSelectOption(question.questionId, opt.displayLetter)}
                  className={`flex min-h-[48px] w-full items-start gap-3 rounded-xl border-2 px-3.5 py-2.5 text-left text-xs font-semibold transition-colors active:scale-[0.995] disabled:opacity-60 sm:text-sm ${rowClasses}`}
                >
                  <span
                    className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-xs font-extrabold ${badgeClasses}`}
                  >
                    {opt.displayLetter}
                  </span>
                  <span className="flex-1 pt-0.5 leading-relaxed">
                    <ArabicAwareText text={opt.text} />
                  </span>
                </button>
              );
            })}
          </div>

          {/* Mode 1: Latihan Soal — Umpan balik langsung & pembahasan singkat */}
          {mode === 'LATIHAN' && CBT_CONFIG.showExplanationImmediatelyInPractice && (
            <div className="mt-4">
              {isCheckingPractice ? (
                <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-semibold text-slate-600">
                  <Loader2 className="h-4 w-4 animate-spin text-[#059669]" />
                  <span>Memeriksa jawaban &amp; memuat pembahasan...</span>
                </div>
              ) : feedback ? (
                <div
                  className={`rounded-xl border p-3.5 text-xs leading-relaxed sm:p-4 ${
                    feedback.isCorrect
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
                      : 'border-red-300 bg-red-50 text-red-950'
                  }`}
                >
                  <p className="flex items-center gap-1.5 font-extrabold">
                    {feedback.isCorrect ? (
                      <>
                        <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                        <span>Jawaban Benar!</span>
                      </>
                    ) : (
                      <>
                        <XCircle className="h-4 w-4 text-red-700" />
                        <span>
                          Jawaban Belum Tepat. Kunci Benar: Pilihan{' '}
                          {correctDisplayOption?.displayLetter || feedback.correctCanonicalLetter}
                        </span>
                      </>
                    )}
                  </p>
                  {feedback.explanation && (
                    <p className="mt-1.5 text-slate-800">
                      <strong>Pembahasan:</strong> <ArabicAwareText text={feedback.explanation} />
                    </p>
                  )}
                </div>
              ) : null}
            </div>
          )}

        </article>
      </div>

      <aside className="hidden min-h-0 w-[280px] shrink-0 overflow-y-auto overscroll-contain py-5 sm:py-6 lg:block">
        <CbtQuestionNavPanel
          variant="desktop"
          questions={questions}
          currentIndex={currentIndex}
          answers={answers}
          flaggedIds={flaggedIds}
          isOpen={navPanelOpen}
          onToggleOpen={onToggleNavPanel}
          onJumpToIndex={onJumpToIndex}
        />
      </aside>
    </div>

    {/* Bar bawah: sejajar dengan kolom soal. HP: 3 ikon, lalu Kumpulkan di bawah. Laptop: satu baris. */}
    <div className="shrink-0 border-t border-slate-200 bg-white py-3">
      <div className="mx-auto w-full max-w-3xl px-3.5 sm:px-6 lg:grid lg:max-w-5xl lg:grid-cols-[minmax(0,1fr)_280px] lg:gap-5">
        <div className="grid grid-cols-3 gap-2 lg:grid-cols-4">
          <button
            type="button"
            disabled={isFirst || submittingBusy}
            onClick={onPrev}
            aria-label="Soal sebelumnya"
            title="Soal sebelumnya"
            className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-[#14274e] transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden lg:inline">Sebelumnya</span>
          </button>

          <button
            type="button"
            disabled={submittingBusy}
            onClick={() => onToggleFlag(question.questionId)}
            aria-pressed={isFlagged}
            aria-label={isFlagged ? 'Batal tandai ragu-ragu' : 'Tandai ragu-ragu'}
            title={isFlagged ? 'Batal tandai ragu-ragu' : 'Tandai ragu-ragu'}
            className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border text-xs font-extrabold transition-colors ${
              isFlagged
                ? 'border-amber-500 bg-amber-400 text-slate-950 hover:bg-amber-300'
                : 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
            }`}
          >
            <Flag className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden lg:inline">Ragu-ragu</span>
          </button>

          <button
            type="button"
            disabled={isLast || submittingBusy}
            onClick={onNext}
            aria-label="Soal berikutnya"
            title="Soal berikutnya"
            className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-[#14274e] text-xs font-extrabold text-white transition-colors hover:bg-[#1d3668] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <span className="hidden lg:inline">Berikutnya</span>
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          {!isLast ? (
            <button
              type="button"
              disabled={submittingBusy}
              onClick={onRequestSubmit}
              className="col-span-3 flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-emerald-600 bg-white text-xs font-extrabold text-[#059669] transition-colors hover:bg-emerald-50 lg:col-span-1"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Kumpulkan</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={submittingBusy}
              onClick={onRequestSubmit}
              className="col-span-3 flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-[#059669] text-xs font-extrabold text-white transition-colors hover:bg-[#047857] disabled:opacity-50 lg:col-span-1"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{submittingBusy ? 'Mengumpulkan...' : 'Selesai & Kumpulkan'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
    </>
  );
}
