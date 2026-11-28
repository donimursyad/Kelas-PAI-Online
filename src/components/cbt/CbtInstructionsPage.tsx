import React from 'react';
import { AlertCircle, ArrowLeft, BookOpen, CheckSquare, Clock, Play } from 'lucide-react';
import type { CbtExamCardItem } from './types';

interface CbtInstructionsPageProps {
  item: CbtExamCardItem;
  startingBusy: boolean;
  onBack: () => void;
  onStart: () => void;
}

export function CbtInstructionsPage({
  item,
  startingBusy,
  onBack,
  onStart,
}: CbtInstructionsPageProps) {
  const isUh = item.mode === 'UH';
  const isResuming = item.status === 'SEDANG_DIKERJAKAN';

  return (
    <div className="mx-auto max-w-2xl px-3.5 py-6 sm:px-6 sm:py-8">
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs sm:p-7">
        <div className="border-b border-slate-200 pb-4">
          <p
            className={`text-xs font-extrabold ${isUh ? 'text-[#14274e]' : 'text-[#059669]'}`}
          >
            {isUh
              ? item.attemptKind === 'REMEDIAL'
                ? 'PETUNJUK ULANGAN HARIAN (REMEDIAL)'
                : 'PETUNJUK ULANGAN HARIAN RESMI'
              : 'PETUNJUK LATIHAN SOAL MANDIRI'}
          </p>
          <h2 className="mt-1 text-lg font-extrabold text-[#14274e] sm:text-xl">
            {item.assessment.title}
          </h2>
          {item.assessment.instructions && (
            <p className="mt-2 text-xs leading-relaxed text-slate-600 sm:text-sm">
              {item.assessment.instructions}
            </p>
          )}
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5">
            <BookOpen className="h-5 w-5 shrink-0 text-[#14274e]" />
            <div>
              <p className="text-[11px] font-bold text-slate-500">Jumlah Soal</p>
              <p className="text-sm font-extrabold text-[#14274e] tabular-nums">
                {item.questionCount} Pilihan Ganda (A–E)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5">
            <Clock className="h-5 w-5 shrink-0 text-[#059669]" />
            <div>
              <p className="text-[11px] font-bold text-slate-500">Durasi Pengerjaan</p>
              <p className="text-sm font-extrabold text-[#14274e] tabular-nums">
                {isUh ? `${item.durationMinutes} Menit` : 'Tidak Dibatasi Waktu'}
              </p>
            </div>
          </div>
        </div>

        <div className="mt-5 space-y-2.5 rounded-lg border border-slate-200 bg-[#faf8f2] p-4 text-xs leading-relaxed text-[#14274e] sm:text-sm">
          <p className="flex items-center gap-2 font-extrabold">
            <CheckSquare className="h-4 w-4 text-[#059669]" />
            Aturan Pengerjaan CBT PAI:
          </p>
          <ul className="list-disc space-y-1.5 pl-5 text-xs text-slate-700 sm:text-[13px]">
            <li>
              Soal ditampilkan satu per layar. Setiap kali Anda memilih jawaban A–E, pilihan langsung
              tersimpan otomatis.
            </li>
            <li>
              Gunakan tombol <strong>Ragu-ragu</strong> apabila ingin menandai soal agar mudah ditinjau
              kembali melalui Panel Nomor Soal.
            </li>
            {isUh ? (
              <>
                <li>
                  <strong>Timer tidak dapat dihentikan</strong> setelah Anda menekan tombol{' '}
                  <strong>Mulai</strong>.
                </li>
                <li>
                  Sistem akan menampilkan peringatan saat sisa waktu mencapai{' '}
                  <strong>5 menit</strong> dan mengumpulkan jawaban secara otomatis ketika waktu
                  habis.
                </li>
                <li>
                  Pembahasan soal tidak ditampilkan selama Ulangan Harian berlangsung, dan ujian
                  hanya dapat dikerjakan <strong>1 kali</strong> kecuali dibuka ulang oleh Guru.
                </li>
              </>
            ) : (
              <>
                <li>
                  Latihan soal dapat dikerjakan berulang kali tanpa batas waktu dan tidak memengaruhi
                  nilai rapor.
                </li>
                <li>
                  Setelah memilih jawaban, keterangan benar/salah beserta pembahasan singkat akan
                  langsung ditampilkan.
                </li>
              </>
            )}
          </ul>
        </div>

        {isUh && (
          <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs font-semibold text-amber-900">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Pastikan koneksi internet stabil sebelum menekan tombol Mulai. Setelah dimulai, waktu
              hitung mundur berjalan terus sampai pengumpulan.
            </span>
          </div>
        )}

        <div className="mt-6 flex flex-col-reverse gap-2.5 border-t border-slate-200 pt-4 sm:flex-row sm:justify-between">
          <button
            type="button"
            disabled={startingBusy}
            onClick={onBack}
            className="flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-5 text-xs font-bold text-[#14274e] transition-colors hover:bg-slate-50 disabled:opacity-50"
          >
            <ArrowLeft className="h-4 w-4" />
            Kembali ke Daftar
          </button>
          <button
            type="button"
            disabled={startingBusy}
            onClick={onStart}
            className={`flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-6 text-xs font-extrabold text-white transition-colors active:scale-[0.98] disabled:opacity-50 ${
              isUh ? 'bg-[#14274e] hover:bg-[#1d3668]' : 'bg-[#059669] hover:bg-[#047857]'
            }`}
          >
            <Play className="h-4 w-4" />
            {startingBusy ? 'Menyiapkan Soal...' : isResuming ? 'Lanjutkan' : 'Mulai'}
          </button>
        </div>
      </div>
    </div>
  );
}
