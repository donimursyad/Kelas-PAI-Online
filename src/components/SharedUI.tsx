import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, animate, motion, useMotionValue } from 'motion/react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';
import {
  fetchProtectedFileBlobUrl,
  getCachedProtectedBlobUrl,
  invalidateProtectedBlobUrl,
} from '../lib/driveUploadClient';
import { containsArabicScript, resolveSafeEmbedUrl } from '../lib/gradingEngine';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  text: string;
}

export function BrandBookLogo({ size = 38 }: { size?: number }) {
  return (
    <div
      className="flex shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#10b981] to-[#059669] text-white shadow-[0_8px_16px_-4px_rgba(5,150,105,0.42),inset_0_2px_3px_rgba(255,255,255,0.4),inset_0_-3px_5px_rgba(4,120,87,0.4)]"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg
        width={Math.round(size * 0.58)}
        height={Math.round(size * 0.58)}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2z" />
        <path d="M22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z" />
        <path d="m9 11 2 2 4-4" stroke="#fef08a" />
      </svg>
    </div>
  );
}

/**
 * Avatar terlindungi yang memuat foto profil dari Drive/Vault melalui token autentikasi Firebase
 * dan otomatis kembali menampilkan inisial rapi bila foto belum tersedia atau perangkat offline.
 */
export function ProtectedAvatar({
  fileId,
  name,
  sizeClass = 'h-9 w-9',
  textSizeClass = 'text-xs',
  roundedClass = 'rounded-xl',
  bgClass = 'bg-[#059669]',
}: {
  fileId?: string;
  name: string;
  sizeClass?: string;
  textSizeClass?: string;
  roundedClass?: string;
  bgClass?: string;
}) {
  const [blobUrl, setBlobUrl] = useState<string | null>(() =>
    fileId ? getCachedProtectedBlobUrl(fileId) : null
  );

  useEffect(() => {
    let active = true;
    const cleanId = (fileId || '').trim();
    if (!cleanId) {
      setBlobUrl(null);
      return;
    }
    const cachedUrl = getCachedProtectedBlobUrl(cleanId);
    if (cachedUrl) {
      setBlobUrl(cachedUrl);
      return;
    }
    void fetchProtectedFileBlobUrl(cleanId).then((url) => {
      if (active) {
        setBlobUrl(url);
      }
    });
    return () => {
      active = false;
    };
  }, [fileId]);

  const initials =
    (name || 'U')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('') || 'U';

  if (blobUrl) {
    return (
      <img
        src={blobUrl}
        alt={`Foto ${name}`}
        className={`${sizeClass} ${roundedClass} shrink-0 border border-[#14274e]/15 bg-[#f4efdf] object-cover`}
        onError={() => {
          invalidateProtectedBlobUrl(fileId || '');
          setBlobUrl(null);
        }}
      />
    );
  }

  return (
    <div
      className={`flex ${sizeClass} ${roundedClass} shrink-0 items-center justify-center ${bgClass} ${textSizeClass} font-extrabold text-white`}
      aria-hidden="true"
    >
      {initials}
    </div>
  );
}

/**
 * Judul Halaman sesuai PRD Bagian 9.2:
 * Kicker hijau kecil, judul besar dengan kata terakhir disorot khaki, dan satu kalimat penjelasan.
 */
export function PageHeader({
  kicker,
  title,
  subtitle,
  rightAction,
}: {
  kicker: string;
  title: string;
  subtitle: string;
  rightAction?: React.ReactNode;
}) {
  const words = title.trim().split(/\s+/);
  const lastWord = words.pop() || '';
  const leadingWords = words.join(' ');

  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <p className="text-[11px] font-extrabold tracking-wider text-[#059669] uppercase">{kicker}</p>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-[#14274e] sm:text-3xl">
          {leadingWords ? `${leadingWords} ` : ''}
          <span className="inline-block rounded-2xl bg-[#e4d8b4]/75 px-3 py-0.5 text-[#14274e] shadow-[inset_0_2px_3px_rgba(255,255,255,0.8)]">
            {lastWord}
          </span>
        </h1>
        <p className="mt-1.5 max-w-2xl text-left text-xs leading-relaxed font-medium text-[#14274e]/72 sm:text-sm">
          {subtitle}
        </p>
      </div>
      {rightAction && <div className="w-full shrink-0 sm:w-auto">{rightAction}</div>}
    </div>
  );
}

/**
 * BR-25: Teks yang otomatis menyesuaikan arah & huruf Arab bila memuat aksara Arab.
 */
export function ArabicAwareText({
  text,
  className = '',
}: {
  text?: string;
  className?: string;
}) {
  if (!text) return null;
  const hasArabic = containsArabicScript(text);
  return (
    <span
      dir="auto"
      className={`${hasArabic ? 'font-arabic leading-loose' : ''} ${className}`}
    >
      {text}
    </span>
  );
}

/**
 * Menampilkan teks soal per baris: setiap baris yang dipisah Enter di sumber
 * menjadi blok sendiri. Baris berhuruf Arab diratakan kanan.
 */
export function ArabicAwareParagraphs({
  text,
  className = '',
}: {
  text?: string;
  className?: string;
}) {
  if (!text) return null;
  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
  return (
    <div className={`space-y-2 ${className}`}>
      {lines.map((line, idx) => {
        const isArabic = containsArabicScript(line);
        return (
          <div
            key={idx}
            dir={isArabic ? 'rtl' : 'ltr'}
            className={isArabic ? 'text-right' : ''}
          >
            <ArabicAwareText text={line} />
          </div>
        );
      })}
    </div>
  );
}

/**
 * Dialog Pop-up Bertema (PRD Bagian 3 & 9.2: tepi 2px #14274e, di tengah layar, latar buram).
 */
export function ThemedModal({
  open,
  title,
  onClose,
  children,
  maxWidthClass = 'max-w-lg',
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  maxWidthClass?: string;
}) {
  const sheetY = useMotionValue(0);
  const panelRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  const suppressGrabberClickRef = useRef(false);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    sheetY.stop();
    sheetY.set(0);
    suppressGrabberClickRef.current = false;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, sheetY]);

  useEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    if (!panel) return;

    const drag = {
      active: false,
      engaged: false,
      fromHeader: false,
      startX: 0,
      startY: 0,
      lastY: 0,
      lastTime: 0,
      velocityY: 0,
    };

    const finishDrag = () => {
      if (!drag.active) return;
      const wasEngaged = drag.engaged;
      drag.active = false;
      drag.engaged = false;

      if (!wasEngaged) return;

      suppressGrabberClickRef.current = true;
      window.setTimeout(() => {
        suppressGrabberClickRef.current = false;
      }, 150);

      const currentY = sheetY.get();
      const panelHeight = panel.offsetHeight || 360;
      const dismissThreshold = Math.min(105, Math.max(64, panelHeight * 0.24));

      if (currentY > dismissThreshold || (currentY > 22 && drag.velocityY > 0.36)) {
        animate(sheetY, Math.max(currentY + 150, 260), {
          duration: 0.11,
          ease: [0.32, 0.72, 0, 1],
        });
        onCloseRef.current();
      } else {
        animate(sheetY, 0, {
          type: 'spring',
          stiffness: 700,
          damping: 42,
          mass: 0.6,
        });
      }
    };

    const hasScrolledContainer = (targetEl: HTMLElement | null): boolean => {
      if ((scrollRef.current?.scrollTop ?? 0) > 2) return true;
      let curr: HTMLElement | null = targetEl;
      while (curr && curr !== panel) {
        if (curr.scrollHeight > curr.clientHeight + 2 && curr.scrollTop > 1) {
          return true;
        }
        curr = curr.parentElement;
      }
      return false;
    };

    const handleTouchStart = (e: TouchEvent) => {
      if (window.innerWidth >= 640 || e.touches.length !== 1) return;
      const target = e.target as HTMLElement | null;
      if (target && target.closest('input, textarea, select, [data-no-sheet-drag]')) {
        return;
      }

      const touch = e.touches[0];
      const fromHeader = Boolean(headerRef.current && target && headerRef.current.contains(target));

      if (!fromHeader && hasScrolledContainer(target)) return;

      sheetY.stop();
      const now = performance.now();
      drag.active = true;
      drag.engaged = false;
      drag.fromHeader = fromHeader;
      drag.startX = touch.clientX;
      drag.startY = touch.clientY;
      drag.lastY = touch.clientY;
      drag.lastTime = now;
      drag.velocityY = 0;
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (!drag.active || e.touches.length !== 1) return;
      const touch = e.touches[0];
      const target = e.target as HTMLElement | null;
      const dx = touch.clientX - drag.startX;
      const dy = touch.clientY - drag.startY;

      if (!drag.engaged) {
        if (dy < -6 || Math.abs(dx) > Math.abs(dy) + 5) {
          drag.active = false;
          return;
        }
        if (dy > 6 && dy > Math.abs(dx)) {
          if (!drag.fromHeader && hasScrolledContainer(target)) {
            drag.active = false;
            return;
          }
          drag.engaged = true;
        } else {
          return;
        }
      }

      if (e.cancelable) e.preventDefault();

      const now = performance.now();
      const dt = Math.max(1, now - drag.lastTime);
      drag.velocityY = (touch.clientY - drag.lastY) / dt;
      drag.lastY = touch.clientY;
      drag.lastTime = now;

      sheetY.set(Math.max(0, dy));
    };

    panel.addEventListener('touchstart', handleTouchStart, { passive: true });
    panel.addEventListener('touchmove', handleTouchMove, { passive: false });
    panel.addEventListener('touchend', finishDrag, { passive: true });
    panel.addEventListener('touchcancel', finishDrag, { passive: true });

    return () => {
      panel.removeEventListener('touchstart', handleTouchStart);
      panel.removeEventListener('touchmove', handleTouchMove);
      panel.removeEventListener('touchend', finishDrag);
      panel.removeEventListener('touchcancel', finishDrag);
    };
  }, [open, sheetY]);

  const handleHeaderMouseDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse' || e.button !== 0 || window.innerWidth >= 640) return;
    const target = e.target as HTMLElement | null;
    if (target && target.closest('[data-close-modal-btn="true"]')) return;

    const panel = panelRef.current;
    if (!panel) return;

    sheetY.stop();
    const startY = e.clientY;
    let lastY = e.clientY;
    let lastTime = performance.now();
    let velocityY = 0;
    let engaged = false;

    const handleMove = (ev: PointerEvent) => {
      const dy = ev.clientY - startY;
      if (!engaged) {
        if (dy <= 4) return;
        engaged = true;
      }
      const now = performance.now();
      const dt = Math.max(1, now - lastTime);
      velocityY = (ev.clientY - lastY) / dt;
      lastY = ev.clientY;
      lastTime = now;
      sheetY.set(Math.max(0, dy));
    };

    const handleUp = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);

      if (!engaged) return;

      suppressGrabberClickRef.current = true;
      window.setTimeout(() => {
        suppressGrabberClickRef.current = false;
      }, 150);

      const currentY = sheetY.get();
      const panelHeight = panel.offsetHeight || 360;
      const dismissThreshold = Math.min(105, Math.max(64, panelHeight * 0.24));

      if (currentY > dismissThreshold || (currentY > 22 && velocityY > 0.36)) {
        animate(sheetY, Math.max(currentY + 150, 260), {
          duration: 0.11,
          ease: [0.32, 0.72, 0, 1],
        });
        onCloseRef.current();
      } else {
        animate(sheetY, 0, {
          type: 'spring',
          stiffness: 700,
          damping: 42,
          mass: 0.6,
        });
      }
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
  };

  const modalNode = (
    <AnimatePresence>
      {open && (
        <motion.div
          key="themed-modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.11, ease: 'easeOut' }}
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#14274e]/42 p-0 sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={title}
        >
          <motion.div
            key="themed-modal-panel"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            transition={{ duration: 0.13, ease: [0.22, 1, 0.36, 1] }}
            className={`w-full ${maxWidthClass}`}
          >
            <motion.div
              ref={panelRef}
              style={{ y: sheetY }}
              className="flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-[32px] border-[1.5px] border-white/95 bg-[#fffdf8] shadow-[0_-14px_40px_rgba(20,39,78,0.18),inset_0_2px_6px_rgba(255,255,255,0.95)] sm:rounded-[30px] sm:shadow-[0_24px_54px_rgba(20,39,78,0.22),inset_0_2px_6px_rgba(255,255,255,0.95)]"
            >
              <div
                ref={headerRef}
                onPointerDown={handleHeaderMouseDown}
                className="flex touch-none flex-col border-b border-[#14274e]/8 bg-[#f8f3e5]/85 px-4 pt-1.5 pb-3 select-none sm:touch-auto sm:select-auto sm:px-5 sm:py-3.5"
              >
                <button
                  type="button"
                  onClick={() => {
                    if (suppressGrabberClickRef.current) {
                      suppressGrabberClickRef.current = false;
                      return;
                    }
                    onClose();
                  }}
                  aria-label="Geser ke bawah atau ketuk untuk menutup"
                  className="group mx-auto mb-1 flex w-24 cursor-grab items-center justify-center py-1.5 active:cursor-grabbing sm:hidden"
                >
                  <span
                    className="h-[5px] w-10 rounded-full bg-[#14274e]/25 transition-colors group-active:bg-[#14274e]/45"
                    aria-hidden="true"
                  />
                </button>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="min-w-0 flex-1 text-sm font-bold text-[#14274e] sm:text-base">
                    {title}
                  </h2>
                  <button
                    type="button"
                    data-close-modal-btn="true"
                    onClick={onClose}
                    aria-label="Tutup dialog"
                    className="flex h-9 w-9 min-h-[36px] min-w-[36px] shrink-0 items-center justify-center rounded-full bg-[#14274e]/[0.07] text-xs font-bold text-[#14274e]/75 transition-colors duration-100 hover:bg-[#14274e]/15 hover:text-[#14274e] active:scale-90"
                  >
                    ✕
                  </button>
                </div>
              </div>
              <div
                ref={scrollRef}
                className="touch-pan-y overflow-y-auto overscroll-y-contain p-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:p-5"
              >
                {children}
              </div>
            </motion.div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  if (typeof document === 'undefined') return null;
  return createPortal(modalNode, document.body);
}

/**
 * Dialog Konfirmasi Aksi Kritis (BR-28, BR-34, BR-48) — mendukung ketik kata wajib seperti 'TUTUP'.
 */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Ya, Lanjutkan',
  danger = false,
  requireKeyword,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  danger?: boolean;
  requireKeyword?: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const [typed, setTyped] = useState('');
  const canProceed = requireKeyword ? typed.trim() === requireKeyword : true;

  return (
    <ThemedModal open={open} title={title} onClose={onCancel} maxWidthClass="max-w-md">
      <p className="text-sm leading-relaxed text-[#14274e]/85">{description}</p>
      {requireKeyword && (
        <div className="mt-4">
          <label className="block text-xs font-semibold text-[#14274e]">
            Ketik <span className="font-mono font-bold">{requireKeyword}</span> untuk mengonfirmasi:
          </label>
          <input
            type="text"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder={requireKeyword}
            className="mt-1.5 min-h-[44px] w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/40 px-4 py-2.5 text-sm font-semibold text-[#14274e] transition-colors duration-100 focus:border-[#059669] focus:bg-white focus:ring-4 focus:ring-[#059669]/12 focus:outline-none"
          />
        </div>
      )}
      <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end sm:gap-2.5">
        <button
          type="button"
          onClick={() => {
            setTyped('');
            onCancel();
          }}
          className="min-h-[44px] w-full rounded-2xl bg-[#14274e]/[0.07] px-5 py-2 text-sm font-semibold text-[#14274e] transition-colors duration-100 hover:bg-[#14274e]/12 active:scale-[0.97] sm:w-auto"
        >
          Batal
        </button>
        <button
          type="button"
          disabled={!canProceed}
          onClick={() => {
            setTyped('');
            onConfirm();
          }}
          className={`min-h-[44px] w-full rounded-2xl px-5 py-2 text-sm font-bold text-white transition-colors duration-100 active:scale-[0.97] disabled:opacity-40 sm:w-auto ${
            danger
              ? 'bg-[#dc2626] shadow-[0_6px_16px_rgba(220,38,38,0.24)] hover:bg-[#b91c1c]'
              : 'bg-[#059669] shadow-[0_6px_16px_rgba(5,150,105,0.24)] hover:bg-[#047857]'
          }`}
        >
          {confirmLabel}
        </button>
      </div>
    </ThemedModal>
  );
}

/**
 * Pemilih Pilihan Bertema (Pengganti select bawaan perangkat — PRD Bagian 3 & 9.2).
 */
export function ThemedSelectButton({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: Array<{ value: string; label: string; sublabel?: string }>;
  onChange: (val: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.value === value);

  return (
    <div>
      {label && <label className="mb-1 block text-xs font-semibold text-[#14274e]">{label}</label>}
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="clay-btn-soft flex min-h-[44px] w-full items-center justify-between gap-2 rounded-2xl px-4 py-2 text-left text-sm font-semibold text-[#14274e]"
      >
        <span className="truncate">{current ? current.label : 'Pilih...'}</span>
        <span className="text-xs text-[#14274e]/55">▾</span>
      </button>

      <ThemedModal open={open} title={label || 'Pilih Opsi'} onClose={() => setOpen(false)} maxWidthClass="max-w-sm">
        <div className="divide-y divide-[#14274e]/8 overflow-hidden rounded-2xl border border-[#14274e]/10 bg-white">
          {options.map((opt) => {
            const active = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`flex min-h-[48px] w-full items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors ${
                  active
                    ? 'bg-[#059669]/[0.08] text-[#14274e]'
                    : 'bg-white text-[#14274e] hover:bg-[#f4efdf]/60'
                }`}
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold">{opt.label}</span>
                  {opt.sublabel && <span className="block text-xs text-[#14274e]/65">{opt.sublabel}</span>}
                </span>
                {active && (
                  <span className="shrink-0 text-sm font-extrabold text-[#059669]" aria-hidden="true">
                    ✓
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </ThemedModal>
    </div>
  );
}

/**
 * BR-46 & FT-49: Pemilih Tanggal & Jam Bertema (Kalender bulan + tambah/kurang jam & menit kelipatan 5).
 */
export function ThemedDateTimePicker({
  label,
  valueIso,
  onChangeIso,
}: {
  label: string;
  valueIso: string;
  onChangeIso: (iso: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const initialDate = valueIso ? new Date(valueIso) : new Date();
  const safeInit = Number.isNaN(initialDate.getTime()) ? new Date() : initialDate;

  const [year, setYear] = useState(safeInit.getFullYear());
  const [month, setMonth] = useState(safeInit.getMonth());
  const [day, setDay] = useState(safeInit.getDate());
  const [hour, setHour] = useState(safeInit.getHours());
  const [minute, setMinute] = useState(safeInit.getMinutes());

  useEffect(() => {
    const parsed = valueIso ? new Date(valueIso) : new Date();
    if (!Number.isNaN(parsed.getTime())) {
      setYear(parsed.getFullYear());
      setMonth(parsed.getMonth());
      setDay(parsed.getDate());
      setHour(parsed.getHours());
      setMinute(parsed.getMinutes());
    }
  }, [valueIso, open]);

  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstWeekday = new Date(year, month, 1).getDay();
  const monthNames = [
    'Januari',
    'Februari',
    'Maret',
    'April',
    'Mei',
    'Juni',
    'Juli',
    'Agustus',
    'September',
    'Oktober',
    'November',
    'Desember',
  ];

  const dateInputVal = `${year}-${String(month + 1).padStart(2, '0')}-${String(
    Math.min(day, daysInMonth)
  ).padStart(2, '0')}`;
  const timeInputVal = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;

  const handleManualDateChange = (raw: string) => {
    const parts = raw.split('-').map((n) => parseInt(n, 10));
    if (parts.length === 3 && parts.every((n) => !Number.isNaN(n))) {
      setYear(parts[0]);
      setMonth(Math.max(0, Math.min(11, parts[1] - 1)));
      setDay(Math.max(1, Math.min(31, parts[2])));
    }
  };

  const handleManualTimeChange = (raw: string) => {
    const parts = raw.split(':').map((n) => parseInt(n, 10));
    if (parts.length >= 2 && !Number.isNaN(parts[0]) && !Number.isNaN(parts[1])) {
      setHour(Math.max(0, Math.min(23, parts[0])));
      setMinute(Math.max(0, Math.min(59, parts[1])));
    }
  };

  const applySelection = () => {
    const clampedDay = Math.min(day, daysInMonth);
    const selected = new Date(year, month, clampedDay, hour, minute, 0);
    onChangeIso(selected.toISOString());
    setOpen(false);
  };

  const formattedLabel = valueIso
    ? new Intl.DateTimeFormat('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(safeInit)
    : 'Pilih tanggal & jam';

  return (
    <div>
      {label && (
        <label className="mb-1 block text-xs font-semibold text-[#14274e]">{label}</label>
      )}
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-2xl border border-[#14274e]/15 bg-white px-4 py-2 text-left text-xs font-semibold text-[#14274e] shadow-[0_1px_3px_rgba(20,39,78,0.04)] tabular-nums transition-colors duration-100 hover:border-[#14274e]/30 active:scale-[0.99] sm:text-sm"
      >
        <span className="truncate">{formattedLabel}</span>
        <span className="shrink-0 text-xs font-extrabold text-[#047857]">Atur Manual</span>
      </button>

      <ThemedModal
        open={open}
        title={label || 'Atur Tanggal & Jam'}
        onClose={() => setOpen(false)}
        maxWidthClass="max-w-sm"
      >
        {/* Input Manual Langsung untuk HP & Desktop */}
        <div className="mb-3.5 grid grid-cols-2 gap-2 rounded-xl border border-[#14274e]/15 bg-[#f4efdf]/70 p-3">
          <div>
            <label className="mb-1 block text-[11px] font-bold text-[#14274e]">
              Tanggal Manual
            </label>
            <input
              type="date"
              value={dateInputVal}
              onChange={(e) => handleManualDateChange(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-[#14274e]/30 bg-white px-2.5 text-sm font-bold text-[#14274e] tabular-nums"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-bold text-[#14274e]">
              Jam Manual
            </label>
            <input
              type="time"
              value={timeInputVal}
              onChange={(e) => handleManualTimeChange(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-[#14274e]/30 bg-white px-2.5 text-sm font-bold text-[#14274e] tabular-nums"
            />
          </div>
        </div>

        <div className="flex items-center justify-between pb-3">
          <button
            type="button"
            aria-label="Bulan sebelumnya"
            onClick={() => {
              if (month === 0) {
                setMonth(11);
                setYear((y) => y - 1);
              } else {
                setMonth((m) => m - 1);
              }
            }}
            className="min-h-[44px] min-w-[44px] rounded-full border border-[#14274e]/20 font-bold text-[#14274e] transition-colors hover:bg-[#f4efdf] active:scale-95"
          >
            ‹
          </button>
          <span className="text-sm font-bold text-[#14274e]">
            {monthNames[month]} {year}
          </span>
          <button
            type="button"
            aria-label="Bulan berikutnya"
            onClick={() => {
              if (month === 11) {
                setMonth(0);
                setYear((y) => y + 1);
              } else {
                setMonth((m) => m + 1);
              }
            }}
            className="min-h-[44px] min-w-[44px] rounded-full border border-[#14274e]/20 font-bold text-[#14274e] transition-colors hover:bg-[#f4efdf] active:scale-95"
          >
            ›
          </button>
        </div>

        <div className="grid grid-cols-7 gap-1 text-center text-xs font-semibold text-[#14274e]/60">
          {['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'].map((d) => (
            <div key={d} className="py-1">
              {d}
            </div>
          ))}
        </div>

        <div className="mt-1 grid grid-cols-7 gap-1 text-center">
          {Array.from({ length: firstWeekday }).map((_, idx) => (
            <div key={`empty_${idx}`} />
          ))}
          {Array.from({ length: daysInMonth }).map((_, idx) => {
            const dNum = idx + 1;
            const selected = dNum === day;
            return (
              <button
                key={dNum}
                type="button"
                onClick={() => setDay(dNum)}
                className={`min-h-[40px] rounded-lg text-xs font-bold tabular-nums transition-colors duration-100 active:scale-95 sm:h-9 sm:min-h-[36px] ${
                  selected
                    ? 'bg-[#059669] text-white'
                    : 'text-[#14274e] hover:bg-[#f4efdf]'
                }`}
              >
                {dNum}
              </button>
            );
          })}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#14274e]/15 bg-[#f4efdf] px-3.5 py-2.5">
          <span className="text-xs font-bold text-[#14274e]">Geser Jam</span>
          <div className="flex items-center gap-1.5 tabular-nums">
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Kurangi jam"
                onClick={() => setHour((h) => (h + 23) % 24)}
                className="flex h-10 w-10 items-center justify-center rounded-full border border-[#14274e]/25 bg-white font-bold active:scale-95 sm:h-9 sm:w-9"
              >
                −
              </button>
              <span className="w-6 text-center text-xs font-extrabold">
                {String(hour).padStart(2, '0')}
              </span>
              <button
                type="button"
                aria-label="Tambah jam"
                onClick={() => setHour((h) => (h + 1) % 24)}
                className="flex h-10 w-10 items-center justify-center rounded-full border border-[#14274e]/25 bg-white font-bold active:scale-95 sm:h-9 sm:w-9"
              >
                +
              </button>
            </div>
            <span className="font-bold">:</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Kurangi menit"
                onClick={() => setMinute((m) => (m + 55) % 60)}
                className="flex h-10 w-10 items-center justify-center rounded-full border border-[#14274e]/25 bg-white font-bold active:scale-95 sm:h-9 sm:w-9"
              >
                −
              </button>
              <span className="w-6 text-center text-xs font-extrabold">
                {String(minute).padStart(2, '0')}
              </span>
              <button
                type="button"
                aria-label="Tambah menit"
                onClick={() => setMinute((m) => (m + 5) % 60)}
                className="flex h-10 w-10 items-center justify-center rounded-full border border-[#14274e]/25 bg-white font-bold active:scale-95 sm:h-9 sm:w-9"
              >
                +
              </button>
            </div>
          </div>
        </div>

        <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={() => {
              setHour(23);
              setMinute(55);
            }}
            className="min-h-[44px] w-full rounded-full border border-[#14274e]/20 px-4 text-xs font-semibold text-[#14274e] hover:bg-[#f4efdf] sm:w-auto"
          >
            Setel 23:55
          </button>
          <button
            type="button"
            onClick={applySelection}
            className="min-h-[44px] w-full rounded-full bg-[#059669] px-5 text-xs font-bold text-white hover:bg-[#047857] sm:w-auto sm:text-sm"
          >
            Simpan Waktu
          </button>
        </div>
      </ThemedModal>
    </div>
  );
}

/**
 * BR-44, FT-47, EC-24: Penampil Sematan Materi (Tombol Tampilkan / Sembunyikan tanpa ikon sematan,
 * video tidak autoplay, ditambah tombol Buka di tab baru).
 */
export function MaterialEmbedViewer({ url, title }: { url?: string; title: string }) {
  const [expanded, setExpanded] = useState(false);
  if (!url) return null;

  const { canEmbed, embedUrl } = resolveSafeEmbedUrl(url);

  return (
    <div className="mt-3">
      <div className="flex flex-wrap items-center gap-2.5">
        {canEmbed && (
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="min-h-[44px] rounded-2xl bg-[#059669] px-5 py-2 text-xs font-bold text-white shadow-[0_6px_16px_rgba(5,150,105,0.22)] transition-colors duration-100 hover:bg-[#047857] active:scale-[0.97]"
          >
            {expanded ? 'Sembunyikan' : 'Tampilkan'}
          </button>
        )}
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-[44px] items-center rounded-2xl border border-[#14274e]/15 bg-white px-4 py-2 text-xs font-bold text-[#14274e] shadow-[0_2px_8px_rgba(20,39,78,0.05)] transition-colors duration-100 hover:bg-[#f4efdf] active:scale-[0.97]"
        >
          Buka di tab baru
        </a>
      </div>

      <AnimatePresence initial={false}>
        {canEmbed && expanded && (
          <motion.div
            key="embed-iframe-wrap"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.12, ease: [0.22, 1, 0.36, 1] }}
            className="mt-3 overflow-hidden rounded-2xl border border-[#14274e]/12 bg-black/5 shadow-[0_6px_20px_rgba(20,39,78,0.08)]"
          >
            <iframe
              src={embedUrl}
              title={title}
              className="aspect-video w-full"
              allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              loading="lazy"
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/**
 * BR-49 & FT-44: Dialog Ganti Kata Sandi untuk Guru & Siswa.
 */
export function ChangePasswordModal({
  open,
  minLength,
  onClose,
  onSubmitPassword,
}: {
  open: boolean;
  minLength: number;
  onClose: () => void;
  onSubmitPassword: (oldPassword: string, newPassword: string) => Promise<void>;
}) {
  const [oldPass, setOldPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    if (newPass.length < minLength) {
      setErr(`Kata sandi baru minimal ${minLength} karakter.`);
      return;
    }
    if (newPass !== confirmPass) {
      setErr('Konfirmasi kata sandi baru belum sama.');
      return;
    }
    setBusy(true);
    try {
      await onSubmitPassword(oldPass, newPass);
      setOldPass('');
      setNewPass('');
      setConfirmPass('');
      onClose();
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Gagal memperbarui kata sandi.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ThemedModal open={open} title="Ganti Kata Sandi" onClose={onClose} maxWidthClass="max-w-md">
      <form onSubmit={handleSave} className="space-y-3.5">
        <div>
          <label className="mb-1 block text-xs font-semibold text-[#14274e]">Kata Sandi Lama</label>
          <input
            type="password"
            required
            value={oldPass}
            onChange={(e) => setOldPass(e.target.value)}
            className="min-h-[44px] w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 px-4 py-2.5 text-sm transition-colors duration-100 focus:border-[#059669] focus:bg-white focus:ring-4 focus:ring-[#059669]/12 focus:outline-none"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-[#14274e]">
            Kata Sandi Baru (Minimal {minLength} karakter)
          </label>
          <input
            type="password"
            required
            minLength={minLength}
            value={newPass}
            onChange={(e) => setNewPass(e.target.value)}
            className="min-h-[44px] w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 px-4 py-2.5 text-sm transition-colors duration-100 focus:border-[#059669] focus:bg-white focus:ring-4 focus:ring-[#059669]/12 focus:outline-none"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-[#14274e]">
            Ulangi Kata Sandi Baru
          </label>
          <input
            type="password"
            required
            minLength={minLength}
            value={confirmPass}
            onChange={(e) => setConfirmPass(e.target.value)}
            className="min-h-[44px] w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 px-4 py-2.5 text-sm transition-colors duration-100 focus:border-[#059669] focus:bg-white focus:ring-4 focus:ring-[#059669]/12 focus:outline-none"
          />
        </div>
        {err && <p className="text-xs font-semibold text-[#dc2626]">{err}</p>}
        <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] w-full rounded-2xl bg-[#14274e]/[0.07] px-5 text-sm font-semibold text-[#14274e] transition-colors duration-100 hover:bg-[#14274e]/12 active:scale-[0.97] sm:w-auto"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={busy}
            className="min-h-[44px] w-full rounded-2xl bg-[#059669] px-5 text-sm font-bold text-white shadow-[0_6px_16px_rgba(5,150,105,0.24)] transition-colors duration-100 hover:bg-[#047857] active:scale-[0.97] disabled:opacity-50 sm:w-auto"
          >
            {busy ? 'Menyimpan...' : 'Simpan Sandi'}
          </button>
        </div>
      </form>
    </ThemedModal>
  );
}

export function NavIcon({
  name,
  className = 'w-5 h-5',
  active = false,
}: {
  name: string;
  className?: string;
  active?: boolean;
}) {
  const fillTint = active ? 'currentColor' : 'none';
  const fillOpacity = active ? 0.18 : 0;

  switch (name) {
    case 'dasbor':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={active ? '2.35' : '2'} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect width="7" height="9" x="3" y="3" rx="1.75" fill={fillTint} fillOpacity={fillOpacity} />
          <rect width="7" height="5" x="14" y="3" rx="1.75" fill={fillTint} fillOpacity={fillOpacity} />
          <rect width="7" height="9" x="14" y="12" rx="1.75" fill={fillTint} fillOpacity={fillOpacity} />
          <rect width="7" height="5" x="3" y="16" rx="1.75" fill={fillTint} fillOpacity={fillOpacity} />
        </svg>
      );
    case 'tugas':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={active ? '2.35' : '2'} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" fill={fillTint} fillOpacity={fillOpacity} />
          <rect width="8" height="4" x="8" y="2" rx="1" fill={active ? 'currentColor' : 'none'} fillOpacity={active ? 0.28 : 0} />
          <path d="m9 14 2 2 4-4" />
        </svg>
      );
    case 'ulangan':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={active ? '2.35' : '2'} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 2v4" />
          <path d="m4.93 4.93 2.83 2.83" />
          <path d="M2 12h4" />
          <circle cx="12" cy="14" r="8" fill={fillTint} fillOpacity={fillOpacity} />
          <polyline points="12 10 12 14 15 14" />
        </svg>
      );
    case 'nilai':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={active ? '2.5' : '2.1'} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          {active && (
            <rect x="4" y="3" width="16" height="18" rx="3" fill="currentColor" fillOpacity={0.12} stroke="none" />
          )}
          <line x1="18" x2="18" y1="20" y2="10" />
          <line x1="12" x2="12" y1="20" y2="4" />
          <line x1="6" x2="6" y1="20" y2="14" />
        </svg>
      );
    case 'siswa':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={active ? '2.35' : '2'} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" fill={fillTint} fillOpacity={fillOpacity} />
          <circle cx="9" cy="7" r="4" fill={fillTint} fillOpacity={fillOpacity} />
          <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
      );
    case 'materi':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={active ? '2.35' : '2'} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1-2.5-2.5Z" fill={fillTint} fillOpacity={fillOpacity} />
          <path d="M6 6h10" />
          <path d="M6 10h10" />
        </svg>
      );
    case 'jadwal':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={active ? '2.35' : '2'} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect width="18" height="18" x="3" y="4" rx="2" fill={fillTint} fillOpacity={fillOpacity} />
          <line x1="16" x2="16" y1="2" y2="6" />
          <line x1="8" x2="8" y1="2" y2="6" />
          <line x1="3" x2="21" y1="10" y2="10" />
        </svg>
      );
    case 'pengaturan':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={active ? '2.35' : '2'} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" fill={fillTint} fillOpacity={fillOpacity} />
          <circle cx="12" cy="12" r="3" />
        </svg>
      );
    case 'sampah':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={active ? '2.35' : '2'} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 6h18" />
          <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" fill={fillTint} fillOpacity={fillOpacity} />
          <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
        </svg>
      );
    case 'audit':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={active ? '2.35' : '2'} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="10" fill={fillTint} fillOpacity={fillOpacity} />
          <polyline points="12 6 12 12 16 14" />
        </svg>
      );
    case 'profil':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={active ? '2.35' : '2'} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" fill={fillTint} fillOpacity={fillOpacity} />
          <circle cx="12" cy="7" r="4" fill={fillTint} fillOpacity={fillOpacity} />
        </svg>
      );
    case 'chat':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={active ? '2.35' : '2'} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" fill={fillTint} fillOpacity={fillOpacity} />
        </svg>
      );
    case 'kegiatan':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={active ? '2.35' : '2'} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" fill={fillTint} fillOpacity={fillOpacity} />
          <path d="M19 3v4" />
          <path d="M21 5h-4" />
        </svg>
      );
    case 'presensi':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={active ? '2.35' : '2'} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M9 11l3 3L22 4" />
          <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" fill={fillTint} fillOpacity={fillOpacity} />
        </svg>
      );
    case 'hafalan':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={active ? '2.35' : '2'} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" fill={fillTint} fillOpacity={fillOpacity} />
          <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" fill={fillTint} fillOpacity={fillOpacity} />
        </svg>
      );
    case 'lainnya':
    default:
      return (
        <svg className={className} viewBox="0 0 24 24" fill={active ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={active ? '2.35' : '2'} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="1.6" />
          <circle cx="19" cy="12" r="1.6" />
          <circle cx="5" cy="12" r="1.6" />
        </svg>
      );
  }
}

export interface IosMobileTabItem {
  id: string;
  label: string;
  icon: string;
  badgeCount?: number;
}

/**
 * Bilah Navigasi Bawah Bergaya iPhone (Floating Frosted Glass Capsule Dock + Sliding Pill).
 */
export function IosMobileTabBar({
  items,
  activeId,
  onSelect,
  ariaLabel,
  layoutId,
}: {
  items: IosMobileTabItem[];
  activeId: string;
  onSelect: (id: string) => void;
  ariaLabel: string;
  layoutId: string;
}) {
  const gridColsClass =
    items.length <= 3
      ? 'grid-cols-3'
      : items.length === 4
        ? 'grid-cols-4'
        : 'grid-cols-5';

  return (
    <nav
      aria-label={ariaLabel}
      className="pointer-events-none fixed right-0 bottom-0 left-0 z-30 px-3 pb-[max(0.5rem,env(safe-area-inset-bottom))] lg:hidden"
    >
      <div
        className={`pointer-events-auto mx-auto grid h-[64px] max-w-md ${gridColsClass} items-center gap-1 rounded-[32px] border-[1.5px] border-white/95 bg-[#fffdf8]/95 p-1.5 shadow-[0_14px_32px_rgba(20,39,78,0.16),0_4px_10px_rgba(20,39,78,0.06),inset_0_2px_5px_rgba(255,255,255,0.95)] backdrop-blur-md`}
      >
        {items.map((tab) => {
          const isActive = activeId === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelect(tab.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`relative flex h-full min-h-[48px] min-w-0 flex-col items-center justify-center gap-0.5 rounded-[24px] px-1 text-[10px] tracking-[-0.01em] transition-transform duration-75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#047857] active:scale-[0.94] ${
                isActive
                  ? 'font-extrabold text-white'
                  : 'font-semibold text-[#14274e]/75 hover:text-[#14274e]'
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId={layoutId}
                  transition={{ type: 'spring', stiffness: 720, damping: 44, mass: 0.55 }}
                  className="clay-nav-active absolute inset-0 rounded-[24px]"
                  aria-hidden="true"
                />
              )}
              <span className="relative z-10 inline-flex items-center justify-center">
                <NavIcon
                  name={tab.icon}
                  active={isActive}
                  className="h-[20px] w-[20px] shrink-0"
                />
                {typeof tab.badgeCount === 'number' && tab.badgeCount > 0 && (
                  <span className="absolute -top-1 -right-2.5 flex h-[16px] min-w-[16px] items-center justify-center rounded-full bg-[#dc2626] px-1 text-[9px] font-extrabold leading-none text-white ring-2 ring-white tabular-nums">
                    {tab.badgeCount > 99 ? '99+' : tab.badgeCount}
                  </span>
                )}
              </span>
              <span className="relative z-10 max-w-full truncate whitespace-nowrap text-center leading-tight">
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}

/**
 * Notifikasi Banner Atas Bergaya iPhone (Frosted Glass Push Notification Banner).
 */
export function ToastHost({
  toasts,
  onDismiss,
}: {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}) {
  return (
    <div
      className="pointer-events-none fixed top-[max(0.65rem,env(safe-area-inset-top))] right-3 left-3 z-[60] mx-auto flex max-w-md flex-col gap-2 sm:right-5 sm:left-auto sm:mx-0 sm:w-[390px]"
      aria-live="polite"
    >
      <AnimatePresence initial={false}>
        {toasts.map((t) => {
          const isError = t.type === 'error';
          const isInfo = t.type === 'info';
          const badgeBg = isError
            ? 'bg-[#dc2626] text-white'
            : isInfo
              ? 'bg-[#0284c7] text-white'
              : 'bg-[#059669] text-white';
          const titleLabel = isError ? 'Perhatian' : isInfo ? 'Informasi' : 'Berhasil';

          return (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, y: -16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
              className="pointer-events-auto flex items-center gap-3 rounded-[24px] border border-white/90 bg-white/94 px-3.5 py-2.5 text-[#14274e] shadow-[0_12px_32px_rgba(20,39,78,0.15),0_2px_8px_rgba(20,39,78,0.06)] ring-1 ring-[#14274e]/10 backdrop-blur-md"
            >
              <div
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl shadow-sm ${badgeBg}`}
                aria-hidden="true"
              >
                {isError ? (
                  <svg className="h-4.5 w-4.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="9" />
                    <line x1="12" x2="12" y1="8" y2="12.5" />
                    <line x1="12" x2="12.01" y1="16" y2="16" />
                  </svg>
                ) : isInfo ? (
                  <svg className="h-4.5 w-4.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="9" />
                    <line x1="12" x2="12" y1="11" y2="16" />
                    <line x1="12" x2="12.01" y1="8" y2="8" />
                  </svg>
                ) : (
                  <svg className="h-4.5 w-4.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                )}
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-extrabold tracking-tight text-[#14274e]">
                    {titleLabel}
                  </span>
                  <span className="text-[10px] font-medium text-[#14274e]/45">Baru saja</span>
                </div>
                <p className="mt-0.5 text-xs font-medium leading-snug text-[#14274e]/85">
                  {t.text}
                </p>
              </div>

              <button
                type="button"
                onClick={() => onDismiss(t.id)}
                aria-label="Tutup notifikasi"
                className="flex h-8 w-8 min-h-[32px] min-w-[32px] shrink-0 items-center justify-center rounded-full bg-[#14274e]/[0.06] text-[11px] font-bold text-[#14274e]/65 transition-colors duration-100 hover:bg-[#14274e]/12 hover:text-[#14274e] active:scale-90"
              >
                ✕
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}

// Tampilan "Pasang Aplikasi ke HP" disembunyikan sementara. Ubah ke true untuk menampilkannya kembali.
const SHOW_PWA_INSTALL_BUTTON = false;

/**
 * Tombol & Panduan Pemasangan Aplikasi Web ke Layar HP (Android / iPhone PWA).
 * Otomatis tersembunyi bila aplikasi sudah berjalan dalam mode standalone (terpasang).
 */
export function PWAInstallButton({
  variant = 'menuItem',
  onAfterAction,
}: {
  variant?: 'authPill' | 'sidebar' | 'menuItem' | 'compactHeader';
  onAfterAction?: () => void;
}) {
  const { isInstallable, isInstalled, isIOS, isEmbeddedIframe, install } = usePWAInstall();
  const [guideOpen, setGuideOpen] = useState(false);

  if (!SHOW_PWA_INSTALL_BUTTON || isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      onAfterAction?.();
      return;
    }
    setGuideOpen(true);
  };

  const buttonClass =
    variant === 'authPill'
      ? 'inline-flex min-h-[40px] items-center justify-center gap-2 rounded-full border border-[#14274e]/15 bg-white/85 px-4 py-1.5 text-xs font-bold text-[#14274e] shadow-[0_2px_10px_rgba(20,39,78,0.06)] transition-colors duration-100 hover:bg-white active:scale-[0.97]'
      : variant === 'sidebar'
        ? 'clay-btn-soft mt-2 flex min-h-[40px] w-full items-center justify-center gap-2 rounded-2xl px-3 text-xs font-extrabold text-[#14274e]'
        : variant === 'compactHeader'
          ? 'inline-flex min-h-[36px] items-center gap-1.5 whitespace-nowrap rounded-full border border-[#14274e]/15 bg-white/90 px-3 text-[11px] font-bold text-[#14274e] transition-colors duration-100 hover:bg-white active:scale-95'
          : 'flex min-h-[44px] w-full items-center gap-3 rounded-xl border border-[#059669]/25 bg-[#059669]/10 px-3.5 text-left text-xs font-extrabold text-[#047857] transition-colors duration-100 hover:bg-[#059669]/18 active:scale-[0.98]';

  const labelText = isInstallable
    ? variant === 'compactHeader'
      ? 'Pasang App'
      : 'Pasang Aplikasi ke HP'
    : variant === 'compactHeader'
      ? 'Pasang App'
      : isIOS
        ? 'Pasang ke Layar iPhone'
        : 'Pasang Aplikasi ke HP';

  return (
    <>
      <button type="button" onClick={() => void handleClick()} className={buttonClass}>
        <svg
          className="h-4 w-4 shrink-0"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M12 3v12" />
          <path d="m7 10 5 5 5-5" />
          <path d="M5 21h14" />
        </svg>
        <span className="truncate">{labelText}</span>
      </button>

      <ThemedModal
        open={guideOpen}
        title="Pasang Kelas PAI Digital ke HP"
        onClose={() => setGuideOpen(false)}
        maxWidthClass="max-w-md"
      >
        <div className="space-y-3.5 text-xs leading-relaxed text-[#14274e]">
          <p className="text-[#14274e]/85">
            Aplikasi ini mendukung <strong>PWA (Progressive Web App)</strong> sehingga bisa
            dipasang langsung ke layar beranda HP Android maupun iPhone tanpa perlu Play Store / App
            Store dan tampil penuh seperti aplikasi asli.
          </p>

          {isEmbeddedIframe && (
            <div className="rounded-2xl border border-[#c8b78a]/60 bg-[#f4efdf]/80 p-3 text-[11px] text-[#14274e]">
              <strong>Catatan Pratinjau:</strong> Saat ini halaman dibuka di dalam jendela pratinjau.
              Buka tautan aplikasi langsung di tab browser <strong>Chrome (Android)</strong> atau{' '}
              <strong>Safari (iPhone)</strong> agar menu pemasangan langsung muncul.
            </div>
          )}

          <div
            className={`rounded-2xl border p-3.5 ${
              isIOS
                ? 'border-[#059669]/35 bg-[#059669]/[0.06]'
                : 'border-[#14274e]/12 bg-[#f4efdf]/45'
            }`}
          >
            <p className="font-extrabold text-[#14274e]">Cara Pasang di iPhone / iPad (Safari)</p>
            <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-[#14274e]/85">
              <li>
                Pastikan Anda membuka link aplikasi ini menggunakan browser <strong>Safari</strong>.
              </li>
              <li>
                Ketuk ikon <strong>Bagikan (Share)</strong> — kotak dengan panah ke atas — di bilah
                Safari.
              </li>
              <li>
                Gulir ke bawah lalu pilih <strong>Tambah ke Layar Utama (Add to Home Screen)</strong>.
              </li>
              <li>
                Ketuk <strong>Tambah</strong>. Ikon <strong>PAI Digital</strong> langsung muncul di
                layar utama.
              </li>
            </ol>
          </div>

          <div
            className={`rounded-2xl border p-3.5 ${
              !isIOS
                ? 'border-[#059669]/35 bg-[#059669]/[0.06]'
                : 'border-[#14274e]/12 bg-[#f4efdf]/45'
            }`}
          >
            <p className="font-extrabold text-[#14274e]">Cara Pasang di Android (Chrome)</p>
            <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-[#14274e]/85">
              <li>
                Buka link aplikasi di browser <strong>Google Chrome</strong>.
              </li>
              <li>
                Ketuk tombol <strong>Pasang</strong> bila muncul di layar, atau ketuk menu{' '}
                <strong>⋮</strong> (kanan atas Chrome).
              </li>
              <li>
                Pilih <strong>Tambahkan ke layar utama</strong> / <strong>Instal aplikasi</strong>.
              </li>
            </ol>
          </div>

          <button
            type="button"
            onClick={() => setGuideOpen(false)}
            className="min-h-[44px] w-full rounded-2xl bg-[#14274e] px-5 text-xs font-extrabold text-[#f4efdf] transition-colors duration-100 hover:bg-[#1e3a6e] active:scale-[0.98]"
          >
            Mengerti
          </button>
        </div>
      </ThemedModal>
    </>
  );
}

/**
 * Penanda non-intrusif saat perangkat sedang offline.
 */
export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[76px] left-3.5 z-[55] flex items-center gap-2 rounded-full border border-[#c8b78a]/50 bg-[#14274e]/95 px-3.5 py-1.5 text-[11px] font-bold text-[#f4efdf] shadow-[0_8px_20px_rgba(20,39,78,0.22)] lg:bottom-5 lg:left-5"
    >
      <span className="h-2 w-2 animate-pulse rounded-full bg-[#ffb4a8]" aria-hidden="true" />
      <span>Mode Offline — Data tersimpan ditampilkan</span>
    </div>
  );
}

/**
 * Menu foto profil di pojok kanan bilah atas (Profil, Pasang App, Ganti Sandi bila ada, & Keluar).
 */
export function HeaderAccountMenu({
  photoFileId,
  name,
  subtitle,
  onOpenProfile,
  onLogout,
  onChangePassword,
}: {
  photoFileId?: string;
  name: string;
  subtitle: string;
  onOpenProfile: () => void;
  onLogout: () => void;
  onChangePassword?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (target.closest('[role="dialog"]')) return;
      if (containerRef.current && !containerRef.current.contains(target)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Menu Profil & Akun"
        className="flex h-10 w-10 items-center justify-center rounded-full border-2 border-white/95 bg-[#fffdf8] shadow-[0_8px_18px_-4px_rgba(20,39,78,0.16),inset_0_2px_4px_rgba(255,255,255,0.95)] transition-transform duration-100 hover:scale-[1.03] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#059669]"
      >
        <ProtectedAvatar
          fileId={photoFileId}
          name={name}
          sizeClass="h-9 w-9"
          roundedClass="rounded-full"
        />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            key="header-account-popover"
            role="menu"
            initial={{ opacity: 0, scale: 0.96, y: -4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -4 }}
            transition={{ duration: 0.12, ease: [0.22, 1, 0.36, 1] }}
            className="clay-card absolute right-0 top-[calc(100%+10px)] z-50 w-64 origin-top-right p-3.5 text-left"
          >
            <div className="flex items-center gap-2.5 border-b border-[#14274e]/10 pb-2.5">
              <ProtectedAvatar
                fileId={photoFileId}
                name={name}
                sizeClass="h-10 w-10"
                roundedClass="rounded-2xl"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-extrabold text-[#14274e]">{name}</p>
                <p className="truncate text-[11px] font-semibold text-[#14274e]/65">{subtitle}</p>
              </div>
            </div>

            <div className="mt-2.5 space-y-1.5">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  onOpenProfile();
                }}
                className="flex min-h-[42px] w-full items-center gap-2.5 rounded-xl bg-[#f4efdf]/65 px-3.5 text-left text-xs font-extrabold text-[#14274e] transition-colors hover:bg-[#f4efdf]"
              >
                <NavIcon name="profil" className="h-4 w-4 shrink-0 text-[#059669]" />
                <span>Profil Saya</span>
              </button>

              <PWAInstallButton
                variant="menuItem"
                onAfterAction={() => setOpen(false)}
              />

              {onChangePassword && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpen(false);
                    onChangePassword();
                  }}
                  className="flex min-h-[42px] w-full items-center gap-2.5 rounded-xl border border-[#14274e]/15 px-3.5 text-left text-xs font-bold text-[#14274e] transition-colors hover:bg-[#f4efdf]/60"
                >
                  <span className="text-sm" aria-hidden="true">🔑</span>
                  <span>Ganti Kata Sandi</span>
                </button>
              )}

              <div className="pt-1">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpen(false);
                    onLogout();
                  }}
                  className="flex min-h-[42px] w-full items-center justify-center rounded-xl bg-[#dc2626]/10 px-3.5 text-xs font-extrabold text-[#b91c1c] transition-colors hover:bg-[#dc2626] hover:text-white active:scale-[0.98]"
                >
                  Keluar Akun
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
