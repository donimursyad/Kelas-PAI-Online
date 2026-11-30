import React, { useEffect } from 'react';
import { ChevronDown, ChevronUp, LayoutGrid, X } from 'lucide-react';
import type { CbtRenderedQuestion } from './types';
import type { OptionLetter } from '../../data/cbtQuestionBank';

interface CbtQuestionNavPanelProps {
  questions: CbtRenderedQuestion[];
  currentIndex: number;
  answers: Record<string, OptionLetter>;
  flaggedIds: string[];
  isOpen: boolean;
  onToggleOpen: () => void;
  onJumpToIndex: (index: number) => void;
}

export function CbtQuestionNavPanel({
  questions,
  currentIndex,
  answers,
  flaggedIds,
  isOpen,
  onToggleOpen,
  onJumpToIndex,
}: CbtQuestionNavPanelProps) {
  const flaggedSet = new Set(flaggedIds);
  const answeredCount = questions.filter((q) => Boolean(answers[q.questionId])).length;
  const flaggedCount = questions.filter((q) => flaggedSet.has(q.questionId)).length;
  const unansweredCount = Math.max(0, questions.length - answeredCount);

  // Tombol Esc menutup pop-up (HP)
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onToggleOpen();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onToggleOpen]);

  const summary = `(${answeredCount} dijawab · ${flaggedCount} ragu · ${unansweredCount} belum)`;

  const legend = (
    <div className="mb-3 flex flex-wrap items-center gap-4 text-[11px] font-bold text-slate-700">
      <span className="inline-flex items-center gap-1.5">
        <span className="h-3.5 w-3.5 rounded border border-slate-300 bg-slate-100" />
        Belum dijawab
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="h-3.5 w-3.5 rounded border border-blue-700 bg-blue-600" />
        Sudah dijawab
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="h-3.5 w-3.5 rounded border border-amber-500 bg-amber-400" />
        Ragu-ragu
      </span>
    </div>
  );

  const renderTiles = (closeOnPick: boolean) => (
    <div className="grid grid-cols-7 gap-2 sm:grid-cols-10">
      {questions.map((q, idx) => {
        const isFlagged = flaggedSet.has(q.questionId);
        const isAnswered = Boolean(answers[q.questionId]);
        const isCurrent = idx === currentIndex;

        let tileClasses = 'border-slate-300 bg-slate-100 text-slate-700 hover:bg-slate-200';
        let statusText = 'Belum dijawab';
        if (isFlagged) {
          tileClasses = 'border-amber-500 bg-amber-400 text-slate-950 hover:bg-amber-300';
          statusText = 'Ragu-ragu';
        } else if (isAnswered) {
          tileClasses = 'border-blue-700 bg-blue-600 text-white hover:bg-blue-700';
          statusText = 'Sudah dijawab';
        }

        return (
          <button
            key={q.questionId}
            type="button"
            onClick={() => {
              onJumpToIndex(idx);
              if (closeOnPick) onToggleOpen();
            }}
            aria-label={`Soal nomor ${idx + 1}: ${statusText}${isCurrent ? ' (sedang dibuka)' : ''}`}
            aria-current={isCurrent ? 'step' : undefined}
            className={`flex h-10 items-center justify-center rounded-lg border text-xs font-extrabold tabular-nums transition-all active:scale-95 ${tileClasses} ${
              isCurrent ? 'ring-2 ring-[#14274e] ring-offset-2' : ''
            }`}
          >
            {idx + 1}
          </button>
        );
      })}
    </div>
  );

  return (
    <>
      {/* Kartu tetap di posisi semula. Di laptop isinya tampil di tempat; di HP hanya judulnya. */}
      <section
        aria-label="Panel Nomor Soal"
        className="rounded-xl border border-slate-200 bg-white shadow-xs"
      >
        <button
          type="button"
          onClick={onToggleOpen}
          aria-expanded={isOpen}
          className="flex min-h-[46px] w-full items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors hover:bg-slate-50"
        >
          <div className="flex flex-wrap items-center gap-2 text-xs font-extrabold text-[#14274e] sm:text-sm">
            <LayoutGrid className="h-4 w-4 text-[#14274e]" />
            <span>Panel Nomor Soal</span>
            <span className="font-semibold text-slate-500 tabular-nums">{summary}</span>
          </div>
          <span className="flex shrink-0 items-center gap-1 text-xs font-bold text-[#14274e]">
            <span>{isOpen ? 'Tutup' : 'Buka'}</span>
            {isOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </span>
        </button>

        {isOpen && (
          <div className="hidden border-t border-slate-200 px-4 py-3.5 lg:block">
            {legend}
            {renderTiles(false)}
          </div>
        )}
      </section>

      {/* Pop-up khusus HP */}
      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#14274e]/40 p-4 lg:hidden"
          onClick={(e) => {
            if (e.target === e.currentTarget) onToggleOpen();
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-label="Panel Nomor Soal"
            className="max-h-[80vh] w-full max-w-md overflow-y-auto rounded-xl border border-slate-200 bg-white p-4 shadow-xl"
          >
            <div className="mb-3 flex items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-xs font-extrabold text-[#14274e] sm:text-sm">
                <LayoutGrid className="h-4 w-4 text-[#14274e]" />
                <span>Panel Nomor Soal</span>
                <span className="font-semibold text-slate-500 tabular-nums">{summary}</span>
              </div>
              <button
                type="button"
                onClick={onToggleOpen}
                aria-label="Tutup daftar soal"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {legend}
            {renderTiles(true)}
          </section>
        </div>
      )}
    </>
  );
}
