import React from 'react';
import { AlertCircle } from 'lucide-react';
import { ThemedModal } from '../SharedUI';

interface CbtConfirmSubmitModalProps {
  open: boolean;
  answeredCount: number;
  totalQuestions: number;
  flaggedCount: number;
  submittingBusy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function CbtConfirmSubmitModal({
  open,
  answeredCount,
  totalQuestions,
  flaggedCount,
  submittingBusy,
  onCancel,
  onConfirm,
}: CbtConfirmSubmitModalProps) {
  return (
    <ThemedModal
      open={open}
      title="Konfirmasi Pengumpulan"
      onClose={submittingBusy ? () => {} : onCancel}
      maxWidthClass="max-w-md"
    >
      <div className="space-y-4">
        <div className="flex items-start gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-sm leading-relaxed text-[#14274e]">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#059669]" />
          <p className="font-semibold tabular-nums">
            Anda yakin ingin mengumpulkan? Terjawab {answeredCount} dari {totalQuestions} soal,
            ragu-ragu {flaggedCount} soal.
          </p>
        </div>

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            disabled={submittingBusy}
            onClick={onCancel}
            className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-5 text-xs font-bold text-[#14274e] transition-colors hover:bg-slate-50 disabled:opacity-50"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={submittingBusy}
            onClick={onConfirm}
            className="min-h-[42px] rounded-lg bg-[#059669] px-5 text-xs font-extrabold text-white transition-colors hover:bg-[#047857] disabled:opacity-50"
          >
            {submittingBusy ? 'Mengirim...' : 'Kumpulkan'}
          </button>
        </div>
      </div>
    </ThemedModal>
  );
}
