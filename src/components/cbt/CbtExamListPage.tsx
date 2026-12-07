import React from 'react';
import { BookOpenCheck, Clock, FileCheck2, PlayCircle, RotateCcw } from 'lucide-react';
import { formatWibDateTime } from '../../lib/gradingEngine';
import { getServerNowMs } from '../../lib/serverClock';
import type { CbtExamCardItem, CbtExamStatus } from './types';

interface CbtExamListPageProps {
  items: CbtExamCardItem[];
  kkm: number;
  isReadOnlyArchive: boolean;
  onSelectExam: (item: CbtExamCardItem) => void;
  // Hanya diisi saat pratinjau Owner: membuka hasil per soal ulangan yang sudah selesai
  onReviewFinished?: (item: CbtExamCardItem) => void;
}

function getStatusPresentation(status: CbtExamStatus): {
  label: string;
  classes: string;
} {
  if (status === 'SEDANG_DIKERJAKAN') {
    return {
      label: 'Sedang Dikerjakan',
      classes: 'border-amber-300 bg-amber-50 text-amber-800',
    };
  }
  if (status === 'SELESAI') {
    return {
      label: 'Selesai',
      classes: 'border-emerald-300 bg-emerald-50 text-emerald-800',
    };
  }
  return {
    label: 'Belum Dikerjakan',
    classes: 'border-slate-200 bg-slate-100 text-slate-700',
  };
}

export function CbtExamListPage({
  items,
  kkm,
  isReadOnlyArchive,
  onSelectExam,
  onReviewFinished,
}: CbtExamListPageProps) {
  const practiceItems = items.filter((it) => it.mode === 'LATIHAN');
  const utamaItems = items.filter((it) => it.mode === 'UH' && it.attemptKind !== 'REMEDIAL');
  const remedialItems = items.filter((it) => it.mode === 'UH' && it.attemptKind === 'REMEDIAL');

  const renderCard = (item: CbtExamCardItem) => {
  const dueMs = item.deadline?.dueAtIso ? Date.parse(item.deadline.dueAtIso) : NaN;
  const tenggatLewat =
    !Number.isNaN(dueMs) &&
    getServerNowMs() > dueMs &&
    (item.mode === 'LATIHAN' || item.status !== 'SEDANG_DIKERJAKAN');
  const statusInfo = item.isSusulan
    ? { label: 'Ulangan Susulan', classes: 'border-amber-300 bg-amber-50 text-amber-800' }
    : tenggatLewat && item.mode === 'LATIHAN' && item.status === 'SEDANG_DIKERJAKAN'
      ? { label: 'Tenggat Lewat', classes: 'border-red-300 bg-red-50 text-red-800' }
      : getStatusPresentation(item.status);
    const isPractice = item.mode === 'LATIHAN';
    const hasQuestions = item.questionCount > 0;
    const canStartUh =
      !isPractice &&
      !item.isMethodLuring &&
      !item.isLockedFuture &&
      !isReadOnlyArchive &&
      hasQuestions &&
      (item.status !== 'SELESAI' || item.eligibleRemedial);

    const canStartPractice = isPractice && !item.isLockedFuture && hasQuestions;

    return (
      <article
        key={`${item.assessment.assessmentId}_${item.attemptKind}`}
        id={`focus-${item.assessment.assessmentId}`}
        className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs transition-colors hover:border-slate-300 sm:p-5"
      >
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
              <span className={isPractice ? 'text-[#059669]' : 'text-[#14274e]'}>
                {isPractice
                  ? 'Latihan Soal Mandiri'
                  : item.attemptKind === 'REMEDIAL'
                    ? 'Ulangan Harian (Remedial)'
                    : 'Ulangan Harian Resmi'}
              </span>
              <span className="text-slate-300">·</span>
              <span className="text-slate-600 tabular-nums">{item.questionCount} Soal A–E</span>
              {!isPractice && (
                <>
                  <span className="text-slate-300">·</span>
                  <span className="inline-flex items-center gap-1 text-slate-600 tabular-nums">
                    <Clock className="h-3.5 w-3.5" />
                    {item.isMethodLuring ? 'Tatap Muka' : `${item.durationMinutes} Menit`}
                  </span>
                </>
              )}
              <span className="text-slate-300">·</span>
              <span
                className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-bold ${statusInfo.classes}`}
              >
                {statusInfo.label}
              </span>
            </div>

            <h3 className="text-base font-extrabold text-[#14274e] sm:text-lg">
              {item.assessment.title}
            </h3>

            {item.assessment.instructions && (
              <p className="line-clamp-2 text-xs leading-relaxed text-slate-600">
                {item.assessment.instructions}
              </p>
            )}

            {item.deadline?.dueAtIso && !isPractice && (
              <p className="text-[11px] font-semibold text-slate-500 tabular-nums">
                {item.attemptKind === 'REMEDIAL' ? 'Batas remedial' : 'Batas pengerjaan'}:{' '}
                {formatWibDateTime(item.deadline.dueAtIso)}
              </p>
            )}
          </div>

          <div className="flex shrink-0 flex-row items-center justify-between gap-3 sm:flex-col sm:items-end">
            {isPractice && item.practiceRecord ? (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-1.5 text-right tabular-nums">
                <p className="text-[10px] font-bold text-emerald-700">Skor Terbaik</p>
                <p className="text-lg font-extrabold text-[#059669]">
                  {item.practiceRecord.bestScore}
                </p>
              </div>
            ) : !isPractice && item.scoreRecord ? (
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-right tabular-nums">
                <p className="text-[10px] font-bold text-slate-500">Nilai Akhir UH</p>
                <p className="text-lg font-extrabold text-[#14274e]">
                  {item.scoreRecord.effectiveScore}
                </p>
              </div>
            ) : null}
          </div>
        </div>

        <div className="mt-4 flex flex-col gap-2 border-t border-slate-100 pt-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-xs text-slate-600">
            {item.isLockedFuture ? (
              <span className="font-semibold text-amber-700 tabular-nums">
                Dibuka pada {formatWibDateTime(item.deadline?.openAtIso)}
              </span>
            ) : !hasQuestions && !item.isMethodLuring ? (
              <span className="text-slate-500">Guru sedang menyiapkan butir soal.</span>
            ) : item.isMethodLuring ? (
              <span className="text-slate-600">
                Dilaksanakan secara tatap muka di kelas bersama Guru PAI.
              </span>
            ) : isPractice ? (
              <span>
                Bisa diulang kapan saja · Pembahasan tampil setelah selesai dikumpulkan · Tidak masuk rapor.
              </span>
            ) : item.eligibleRemedial ? (
              <span className="font-semibold text-amber-800">
                Nilai di bawah batas tuntas ({kkm}). Kesempatan remedial tersedia.
              </span>
            ) : item.status === 'SELESAI' ? (
              <span>Ulangan Harian telah diselesaikan dan terekam di server.</span>
            ) : (
              <span>Dikerjakan 1 kali.</span>
            )}
          </div>

          <div className="shrink-0">
            {canStartPractice && tenggatLewat && (
              <button
                type="button"
                disabled
                className="flex min-h-[42px] w-full items-center justify-center rounded-lg bg-slate-300 px-4 text-xs font-extrabold text-slate-600"
              >
                Tenggat Lewat
              </button>
            )}
            {canStartPractice && !tenggatLewat && (
              <button
                type="button"
                onClick={() => onSelectExam(item)}
                className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg bg-[#059669] px-4 text-xs font-extrabold text-white transition-colors hover:bg-[#047857] active:scale-[0.98] sm:w-auto"
              >
                {item.status === 'SEDANG_DIKERJAKAN' ? (
                  <>
                    <PlayCircle className="h-4 w-4" />
                    Lanjutkan Latihan
                  </>
                ) : item.status === 'SELESAI' ? (
                  <>
                    <RotateCcw className="h-4 w-4" />
                    Kerjakan Latihan Ulang
                  </>
                ) : (
                  <>
                    <PlayCircle className="h-4 w-4" />
                    Buka Latihan Soal
                  </>
                )}
              </button>
            )}

            {canStartUh && tenggatLewat && (
              <button
                type="button"
                disabled
                className="flex min-h-[42px] w-full items-center justify-center rounded-lg bg-slate-300 px-4 text-xs font-extrabold text-slate-600"
              >
                Tenggat Lewat
              </button>
            )}
            {canStartUh && !tenggatLewat && (
              <button
                type="button"
                onClick={() => onSelectExam(item)}
                className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg bg-[#14274e] px-4 text-xs font-extrabold text-white transition-colors hover:bg-[#1d3668] active:scale-[0.98] sm:w-auto"
              >
                <PlayCircle className="h-4 w-4" />
                {item.status === 'SEDANG_DIKERJAKAN'
                  ? 'Lanjutkan Ulangan'
                  : item.eligibleRemedial
                    ? 'Kerjakan Remedial UH'
                    : 'Mulai Ulangan Harian'}
              </button>
            )}
            {onReviewFinished && !isPractice && item.status === 'SELESAI' && (
              <button
                type="button"
                onClick={() => onReviewFinished(item)}
                className="mt-2 flex min-h-[42px] w-full items-center justify-center rounded-lg border border-[#14274e]/30 bg-white px-4 text-xs font-extrabold text-[#14274e] sm:w-auto"
              >
                Lihat Hasil per Soal (Owner)
              </button>
            )}
          </div>
        </div>
      </article>
    );
  };

  if (items.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs font-semibold text-slate-600">
        Belum ada paket Latihan Soal atau Ulangan Harian pada semester ini.
      </div>
    );
  }

  return (
    <div className="space-y-7">
      {practiceItems.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
            <BookOpenCheck className="h-4 w-4 text-[#059669]" />
            <div>
              <h2 className="text-sm font-extrabold text-[#14274e] sm:text-base">
                Latihan Soal PAI ({practiceItems.length})
              </h2>
              <p className="text-xs text-slate-600">
                Latihan mandiri tanpa batas waktu dengan pembahasan langsung per soal.
              </p>
            </div>
          </div>
          <div className="space-y-3">{practiceItems.map(renderCard)}</div>
        </section>
      )}

      <section className="space-y-3">
        <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
          <FileCheck2 className="h-4 w-4 text-[#14274e]" />
          <div>
            <h2 className="text-sm font-extrabold text-[#14274e] sm:text-base">
              Ulangan Harian Resmi ({utamaItems.length})
            </h2>
            <p className="text-xs text-slate-600">
              Evaluasi resmi berbatas waktu dengan pengumpulan otomatis dan masuk nilai rapor.
            </p>
          </div>
        </div>
        {utamaItems.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-xs font-semibold text-slate-600">
            Belum ada jadwal Ulangan Harian pada semester ini.
          </div>
        ) : (
          <div className="space-y-3">{utamaItems.map(renderCard)}</div>
        )}
      </section>

      {remedialItems.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
            <FileCheck2 className="h-4 w-4 text-[#14274e]" />
            <div>
              <h2 className="text-sm font-extrabold text-[#14274e] sm:text-base">
                Remedial ({remedialItems.length})
              </h2>
              <p className="text-xs text-slate-600">
                Untuk siswa yang nilai ulangan utamanya di bawah KKM. Batas pengerjaan mengikuti batas remedial.
              </p>
            </div>
          </div>
          <div className="space-y-3">{remedialItems.map(renderCard)}</div>
        </section>
      )}
    </div>
  );
}
