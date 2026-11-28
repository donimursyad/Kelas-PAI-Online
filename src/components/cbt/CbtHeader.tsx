import React from 'react';
import { AlertTriangle, ArrowLeft, CheckCircle2, Clock } from 'lucide-react';
import { CBT_CONFIG } from '../../config/cbtConfig';
import { formatCountdownMmSs, type CbtExamMode, type CbtPageStage } from './types';

interface CbtHeaderProps {
  stage: CbtPageStage;
  title: string;
  mode?: CbtExamMode;
  attemptKind?: 'UTAMA' | 'REMEDIAL' | 'LATIHAN';
  remainingSeconds?: number;
  answeredCount?: number;
  totalQuestions?: number;
  onExitToList?: () => void;
}

export function CbtHeader({
  stage,
  title,
  mode,
  attemptKind,
  remainingSeconds = 0,
  answeredCount = 0,
  totalQuestions = 0,
  onExitToList,
}: CbtHeaderProps) {
  const isUhExamActive = stage === 'EXAM' && mode === 'UH';
  const isWarningWindow =
    isUhExamActive && remainingSeconds > 0 && remainingSeconds <= CBT_CONFIG.uhWarningThresholdSeconds;
  const isCriticalWindow = isUhExamActive && remainingSeconds > 0 && remainingSeconds <= 60;

  return (
    <header className="border-b border-slate-200 bg-white/95 backdrop-blur-md sm:sticky sm:top-0 sm:z-30">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-3.5 py-2.5 sm:px-6 sm:py-3">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          {stage !== 'LIST' && !isUhExamActive && onExitToList && (
            <button
              type="button"
              onClick={onExitToList}
              className="flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-[#14274e] transition-colors hover:bg-slate-100 active:scale-[0.98]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Daftar Ujian</span>
            </button>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 overflow-hidden whitespace-nowrap text-[11px] font-bold text-slate-500">
              <span className="hidden sm:inline">CBT Pendidikan Agama Islam</span>
              {mode && (
                <>
                  <span className="hidden sm:inline">·</span>
                  <span className={mode === 'UH' ? 'text-[#14274e]' : 'text-[#059669]'}>
                    {mode === 'LATIHAN'
                      ? 'Mode Latihan Soal'
                      : attemptKind === 'REMEDIAL'
                        ? 'Ulangan Harian (Remedial)'
                        : 'Ulangan Harian Resmi'}
                  </span>
                </>
              )}
            </div>
            <h1 className="truncate text-sm font-extrabold text-[#14274e] sm:text-base">{title}</h1>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          {stage === 'EXAM' && totalQuestions > 0 && (
            <div className="hidden items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-[#14274e] tabular-nums sm:flex">
              <CheckCircle2 className="h-3.5 w-3.5 text-[#059669]" />
              <span>
                {answeredCount}/{totalQuestions} Terjawab
              </span>
            </div>
          )}

          {isUhExamActive ? (
            <div
              role="timer"
              aria-live="polite"
              className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 font-mono text-sm font-extrabold tabular-nums sm:px-3.5 sm:text-base ${
                isCriticalWindow
                  ? 'border-red-300 bg-red-50 text-red-700'
                  : isWarningWindow
                    ? 'border-amber-300 bg-amber-50 text-amber-800'
                    : 'border-[#14274e]/20 bg-[#14274e] text-white'
              }`}
            >
              {isWarningWindow ? (
                <AlertTriangle className="h-4 w-4 shrink-0" />
              ) : (
                <Clock className="h-4 w-4 shrink-0" />
              )}
              <span>{formatCountdownMmSs(remainingSeconds)}</span>
            </div>
          ) : stage === 'EXAM' && mode === 'LATIHAN' ? (
            <div className="flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-extrabold text-[#047857]">
              <Clock className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Tanpa Batas Waktu</span>
            </div>
          ) : null}
        </div>
      </div>
    </header>
  );
}
