import React from 'react';
import { ArrowLeft, CheckCircle2, HelpCircle, RotateCcw, XCircle } from 'lucide-react';
import { CBT_CONFIG } from '../../config/cbtConfig';
import { ArabicAwareParagraphs, ArabicAwareText } from '../SharedUI';
import type { CbtResultSummary } from './types';

interface CbtResultPageProps {
  result: CbtResultSummary;
  onRetryPractice?: () => void;
  onBackToList: () => void;
}

export function CbtResultPage({
  result,
  onRetryPractice,
  onBackToList,
}: CbtResultPageProps) {
  const isPractice = result.mode === 'LATIHAN';
  const showPracticeReview = isPractice && CBT_CONFIG.showExplanationOnPracticeResult;

  return (
    <div className="mx-auto max-w-3xl space-y-5 px-3.5 py-6 pb-20 sm:px-6 sm:py-8">
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs sm:p-7">
        <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-center">
          <div>
            <p className="text-xs font-extrabold text-[#059669]">
              {isPractice
                ? 'HASIL LATIHAN SOAL MANDIRI'
                : result.autoSubmitted
                  ? 'HASIL ULANGAN HARIAN (DIKUMPULKAN OTOMATIS)'
                  : 'HASIL ULANGAN HARIAN RESMI'}
            </p>
            <h2 className="mt-1 text-lg font-extrabold text-[#14274e] sm:text-xl">
              {result.assessment.title}
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              {isPractice
                ? 'Latihan selesai dikoreksi. Skor latihan tidak memengaruhi nilai rapor.'
                : 'Jawaban Anda telah berhasil disimpan dan dinilai di server.'}
            </p>
          </div>

          <div className="shrink-0 rounded-xl border border-slate-200 bg-[#14274e] px-5 py-3 text-center text-white tabular-nums">
            <p className="text-[11px] font-bold text-white/75">Nilai Akhir</p>
            <p className="text-3xl font-extrabold">{result.computedScore}</p>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-3 gap-2.5 sm:gap-4">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-center tabular-nums">
            <p className="flex items-center justify-center gap-1 text-[11px] font-bold text-emerald-800">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Benar
            </p>
            <p className="mt-1 text-xl font-extrabold text-[#059669]">{result.correctCount}</p>
          </div>

          <div className="rounded-xl border border-red-200 bg-red-50/70 p-3.5 text-center tabular-nums">
            <p className="flex items-center justify-center gap-1 text-[11px] font-bold text-red-800">
              <XCircle className="h-3.5 w-3.5" />
              Salah
            </p>
            <p className="mt-1 text-xl font-extrabold text-red-600">{result.wrongCount}</p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-center tabular-nums">
            <p className="flex items-center justify-center gap-1 text-[11px] font-bold text-slate-600">
              <HelpCircle className="h-3.5 w-3.5" />
              Kosong
            </p>
            <p className="mt-1 text-xl font-extrabold text-slate-700">{result.unansweredCount}</p>
          </div>
        </div>

        <div className="mt-6 flex flex-col gap-2.5 border-t border-slate-200 pt-4 sm:flex-row sm:justify-between">
          <button
            type="button"
            onClick={onBackToList}
            className="flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-5 text-xs font-bold text-[#14274e] transition-colors hover:bg-slate-50"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Kembali ke Daftar Ujian</span>
          </button>

          {isPractice && onRetryPractice && (
            <button
              type="button"
              onClick={onRetryPractice}
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[#059669] px-5 text-xs font-extrabold text-white transition-colors hover:bg-[#047857]"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Kerjakan Ulang Latihan</span>
            </button>
          )}
        </div>
      </section>

      {showPracticeReview && (
        <section className="space-y-3">
          <div className="border-b border-slate-200 pb-2">
            <h3 className="text-sm font-extrabold text-[#14274e] sm:text-base">
              Pembahasan Soal ({result.questions.length} Soal)
            </h3>
          </div>

          {result.questions.map((q, idx) => {
            const chosenDisplayLetter = result.answersByQuestionId[q.questionId];
            const chosenOptionObj = chosenDisplayLetter
              ? q.options.find((o) => o.displayLetter === chosenDisplayLetter)
              : undefined;
            const fb = result.feedbackByQuestionId[q.questionId];
            const correctOptionObj = fb
              ? q.options.find((o) => o.canonicalLetter === fb.correctCanonicalLetter)
              : undefined;

            const isUnanswered = !chosenDisplayLetter;
            const isCorrect = Boolean(fb?.isCorrect);

            return (
              <article
                key={q.questionId}
                className="rounded-xl border border-slate-200 bg-white p-4 text-xs shadow-xs sm:p-5 sm:text-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-extrabold text-[#14274e] tabular-nums">
                    Soal #{idx + 1}
                  </span>
                  <span
                    className={`rounded-md border px-2.5 py-0.5 text-[11px] font-bold ${
                      isUnanswered
                        ? 'border-slate-300 bg-slate-100 text-slate-700'
                        : isCorrect
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                          : 'border-red-300 bg-red-50 text-red-800'
                    }`}
                  >
                    {isUnanswered ? 'Tidak Dijawab' : isCorrect ? 'Benar' : 'Salah'}
                  </span>
                </div>

                <div className="mt-2.5 font-semibold leading-relaxed text-[#14274e]">
                  <ArabicAwareParagraphs text={q.stemText} />
                </div>

                <div className="mt-3 space-y-1.5 text-xs">
                  <p className="text-slate-700">
                    <strong>Jawaban Anda:</strong>{' '}
                    {chosenOptionObj ? (
                      <>
                        {chosenOptionObj.displayLetter}.{' '}
                        <ArabicAwareText text={chosenOptionObj.text} />
                      </>
                    ) : (
                      <span className="italic text-slate-500">Belum dipilih</span>
                    )}
                  </p>
                  {fb && (
                    <p className="font-bold text-[#059669]">
                      <strong>Kunci Jawaban Benar:</strong>{' '}
                      {correctOptionObj
                        ? `${correctOptionObj.displayLetter}. `
                        : `${fb.correctCanonicalLetter}. `}
                      {correctOptionObj && <ArabicAwareText text={correctOptionObj.text} />}
                    </p>
                  )}
                  {fb?.explanation && (
                    <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-slate-700">
                      <strong>Pembahasan:</strong> <ArabicAwareText text={fb.explanation} />
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
}
