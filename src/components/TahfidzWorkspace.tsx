import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Film,
  Mic,
  Pause,
  Play,
  RotateCcw,
  Square,
  UploadCloud,
  Video,
  VideoOff,
} from 'lucide-react';
import {
  fetchProtectedFileBlobUrl,
  registerSimulationFileBlobUrl,
  uploadFileToBackendOrDrive,
} from '../lib/driveUploadClient';
import {
  formatWibDateTime,
  neutralizeSpreadsheetFormula,
  sortStudentsAlphabetically,
} from '../lib/gradingEngine';
import type {
  ActiveSession,
  GradeLevel,
  SchoolClassRecord,
  StoredFileRecord,
  StudentRecord,
  TahfidzMethod,
  TahfidzStatus,
  TahfidzSubmissionRecord,
  TahfidzTargetRecord,
} from '../types/domain';
import {
  ConfirmDialog,
  PageHeader,
  ThemedModal,
  ThemedSelectButton,
} from './SharedUI';

const MAX_TAHFIDZ_DURATION_SEC = 300; // Hard cap: 5 menit per surah

function formatSecondsMmSs(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function getTahfidzStatusMeta(status?: TahfidzStatus): {
  label: string;
  badgeClass: string;
} {
  switch (status) {
    case 'LANCAR':
      return {
        label: 'Lancar / Tuntas',
        badgeClass: 'bg-[#059669]/15 text-[#047857] border-[#059669]/30',
      };
    case 'PERLU_MUROJAAH':
      return {
        label: "Perlu Muroja'ah",
        badgeClass: 'bg-amber-500/15 text-amber-800 border-amber-500/35',
      };
    case 'MENUNGGU_PENILAIAN':
      return {
        label: 'Menunggu Penilaian Video',
        badgeClass: 'bg-[#14274e]/10 text-[#14274e] border-[#14274e]/25',
      };
    default:
      return {
        label: 'Belum Setor',
        badgeClass: 'bg-[#14274e]/6 text-[#14274e]/75 border-[#14274e]/15',
      };
  }
}

export function ProtectedVideoPlayer({
  fileId,
  title,
}: {
  fileId: string;
  title?: string;
}) {
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    const clean = (fileId || '').trim();
    if (!clean) {
      setVideoUrl(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(false);
    void fetchProtectedFileBlobUrl(clean).then((url) => {
      if (!active) return;
      if (url) {
        setVideoUrl(url);
        setError(false);
      } else {
        setVideoUrl(null);
        setError(true);
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [fileId]);

  if (loading) {
    return (
      <div className="flex h-44 items-center justify-center rounded-2xl border border-[#14274e]/12 bg-[#f4efdf]/60 text-xs font-semibold text-[#14274e]/70">
        Memuat video setoran hafalan...
      </div>
    );
  }

  if (error || !videoUrl) {
    return (
      <div className="rounded-2xl border border-amber-500/30 bg-amber-50/70 p-4 text-xs text-[#14274e]">
        <p className="font-bold">Video belum dapat diputar pada perangkat ini.</p>
        <p className="mt-0.5 text-[11px] text-[#14274e]/75">
          Pastikan koneksi internet aktif atau rekaman video telah selesai diunggah ke server.
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-[#14274e]/15 bg-black shadow-sm">
      <video
        controls
        playsInline
        preload="metadata"
        src={videoUrl}
        aria-label={title || 'Video setoran hafalan'}
        className="max-h-[340px] w-full object-contain"
      />
    </div>
  );
}

interface VideoRecorderBoxProps {
  maxDurationSec: number;
  surahTitle: string;
  studentName: string;
  existingSubmission?: TahfidzSubmissionRecord;
  disabled?: boolean;
  onUploadAndSaveVideo: (payload: {
    file: File;
    durationSec: number;
    studentNote: string;
    onProgressLabel?: (label: string) => void;
  }) => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

function VideoRecorderBox({
  maxDurationSec,
  surahTitle,
  studentName,
  existingSubmission,
  disabled = false,
  onUploadAndSaveVideo,
  onNotify,
}: VideoRecorderBoxProps) {
  const effectiveMaxSec = Math.max(
    30,
    Math.min(MAX_TAHFIDZ_DURATION_SEC, Math.round(maxDurationSec || MAX_TAHFIDZ_DURATION_SEC))
  );

  const [panelOpen, setPanelOpen] = useState(false);
  const [recorderPhase, setRecorderPhase] = useState<
    'IDLE' | 'CAMERA_READY' | 'RECORDING' | 'REVIEW' | 'ERROR'
  >('IDLE');
  const [cameraError, setCameraError] = useState('');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [recordedMime, setRecordedMime] = useState<string>('video/webm');
  const [studentNote, setStudentNote] = useState(existingSubmission?.studentNote || '');
  const [submitting, setSubmitting] = useState(false);
  const [paused, setPaused] = useState(false);

  const liveVideoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);
  const elapsedRef = useRef<number>(0);
  const fallbackFileInputRef = useRef<HTMLInputElement | null>(null);
  const isInIframe = typeof window !== 'undefined' && window.self !== window.top;

  const stopTimer = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const stopMediaStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // Ignore track stop failure
        }
      });
      streamRef.current = null;
    }
    if (liveVideoRef.current) {
      liveVideoRef.current.srcObject = null;
    }
  };

  const cleanupRecordedPreview = () => {
    if (recordedUrl) {
      URL.revokeObjectURL(recordedUrl);
      setRecordedUrl(null);
    }
    setRecordedBlob(null);
  };

  useEffect(() => {
    return () => {
      stopTimer();
      stopMediaStream();
      if (recordedUrl) {
        URL.revokeObjectURL(recordedUrl);
      }
    };
  }, [recordedUrl]);

  // Bind live camera preview whenever stream changes
  useEffect(() => {
    if (
      (recorderPhase === 'CAMERA_READY' || recorderPhase === 'RECORDING') &&
      liveVideoRef.current &&
      streamRef.current
    ) {
      liveVideoRef.current.srcObject = streamRef.current;
      void liveVideoRef.current.play().catch(() => {
        // Autoplay fallback handled by muted + playsInline
      });
    }
  }, [recorderPhase]);

  const handleOpenCamera = async () => {
    if (disabled) return;
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setCameraError(
        'Peramban atau perangkat ini belum mendukung perekaman video langsung. Gunakan Chrome, Edge, atau Safari terbaru.'
      );
      setRecorderPhase('ERROR');
      setPanelOpen(true);
      return;
    }

    setPanelOpen(true);
    setCameraError('');
    cleanupRecordedPreview();
    stopMediaStream();

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 640, max: 960 },
          height: { ideal: 480, max: 720 },
        },
        audio: true,
      });
      streamRef.current = stream;
      setElapsedSec(0);
      elapsedRef.current = 0;
      setRecorderPhase('CAMERA_READY');
    } catch (err) {
      const name = (err as { name?: string })?.name || '';
      const msg =
        name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError'
          ? isInIframe
            ? 'Akses kamera/mikrofon diblokir oleh pengaturan browser atau wadah pratinjau (iframe). Anda bisa izinkan kamera di ikon gembok/kamera address bar browser, membuka aplikasi di tab penuh, atau mengunggah rekaman video dari perangkat.'
            : 'Izin kamera atau mikrofon ditolak oleh browser. Klik ikon gembok/kamera di sebelah alamat URL browser untuk mengizinkan Kamera & Mikrofon, lalu klik Coba Lagi.'
          : name === 'NotFoundError' || name === 'DevicesNotFoundError'
            ? 'Kamera atau mikrofon tidak terdeteksi pada perangkat ini. Anda tetap dapat mengunggah video rekaman dari perangkat.'
            : 'Gagal menyalakan kamera. Pastikan tidak ada aplikasi lain yang sedang menggunakan kamera/mikrofon.';
      setCameraError(msg);
      setRecorderPhase('ERROR');
    }
  };

  const handleFallbackVideoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || disabled) return;

    const lowerName = file.name.toLowerCase();
    const mime = (file.type || '').toLowerCase();
    const isAllowedVideo =
      mime === 'video/mp4' ||
      mime === 'video/webm' ||
      mime === 'video/quicktime' ||
      lowerName.endsWith('.mp4') ||
      lowerName.endsWith('.webm') ||
      lowerName.endsWith('.mov');

    if (!isAllowedVideo) {
      onNotify('error', 'Format video harus MP4, WebM, atau MOV.');
      return;
    }

    if (file.size > 25 * 1024 * 1024) {
      onNotify(
        'error',
        'Ukuran video melebihi 25 MB. Mohon kompres atau perkecil durasi video maksimal 5 menit.'
      );
      return;
    }

    const tempUrl = URL.createObjectURL(file);
    const probeVideo = document.createElement('video');
    probeVideo.preload = 'metadata';
    probeVideo.src = tempUrl;

    const finalizeSelection = (detectedSec: number) => {
      if (detectedSec > effectiveMaxSec + 1) {
        URL.revokeObjectURL(tempUrl);
        onNotify(
          'error',
          `Durasi video (${formatSecondsMmSs(detectedSec)}) melebihi batas maksimal ${formatSecondsMmSs(effectiveMaxSec)} per surah.`
        );
        return;
      }
      stopMediaStream();
      cleanupRecordedPreview();
      const safeDuration = Math.max(1, Math.min(effectiveMaxSec, Math.round(detectedSec || 60)));
      elapsedRef.current = safeDuration;
      setElapsedSec(safeDuration);
      setRecordedMime(
        mime === 'video/mp4' || lowerName.endsWith('.mp4')
          ? 'video/mp4'
          : mime === 'video/quicktime' || lowerName.endsWith('.mov')
            ? 'video/quicktime'
            : 'video/webm'
      );
      setRecordedBlob(file);
      setRecordedUrl(tempUrl);
      setRecorderPhase('REVIEW');
      setPanelOpen(true);
    };

    probeVideo.onloadedmetadata = () => {
      const dur = Number.isFinite(probeVideo.duration) ? probeVideo.duration : 0;
      finalizeSelection(dur);
    };
    probeVideo.onerror = () => {
      finalizeSelection(60);
    };
  };

  const handleStopRecording = () => {
    stopTimer();
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop();
      } catch {
        // Ignore stop errors
      }
    }
  };

  const handleStartRecording = () => {
    const stream = streamRef.current;
    if (!stream) return;

    const candidates = [
      'video/webm;codecs=vp8,opus',
      'video/webm;codecs=vp9,opus',
      'video/mp4',
      'video/webm',
    ];
    const chosenMime =
      candidates.find(
        (m) => typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(m)
      ) || '';

    chunksRef.current = [];
    setElapsedSec(0);
    elapsedRef.current = 0;
    setPaused(false);

    let recorder: MediaRecorder;
    try {
      recorder = chosenMime
        ? new MediaRecorder(stream, {
            mimeType: chosenMime,
            videoBitsPerSecond: 450_000,
            audioBitsPerSecond: 64_000,
          })
        : new MediaRecorder(stream, {
            videoBitsPerSecond: 450_000,
            audioBitsPerSecond: 64_000,
          });
    } catch {
      recorder = chosenMime
        ? new MediaRecorder(stream, { mimeType: chosenMime })
        : new MediaRecorder(stream);
    }

    const finalMime = recorder.mimeType || chosenMime || 'video/webm';
    setRecordedMime(finalMime.split(';')[0] || 'video/webm');

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        chunksRef.current.push(ev.data);
      }
    };

    recorder.onstop = () => {
      stopTimer();
      const baseType = (finalMime.split(';')[0] || 'video/webm').trim();
      const normalizedType =
        baseType === 'video/mp4' || baseType === 'video/quicktime'
          ? baseType
          : 'video/webm';
      const blob = new Blob(chunksRef.current, { type: normalizedType });
      const url = URL.createObjectURL(blob);
      setRecordedBlob(blob);
      setRecordedUrl(url);
      stopMediaStream();
      setRecorderPhase('REVIEW');
    };

    mediaRecorderRef.current = recorder;
    recorder.start(1000);
    setRecorderPhase('RECORDING');

    timerRef.current = window.setInterval(() => {
      const rec = mediaRecorderRef.current;
      if (!rec || rec.state !== 'recording') return;
      elapsedRef.current += 1;
      setElapsedSec(elapsedRef.current);
      if (elapsedRef.current >= effectiveMaxSec) {
        onNotify(
          'info',
          `Batas durasi maksimal ${formatSecondsMmSs(effectiveMaxSec)} tercapai — rekaman dihentikan otomatis.`
        );
        handleStopRecording();
      }
    }, 1000);
  };

  const handleTogglePause = () => {
    const rec = mediaRecorderRef.current;
    if (!rec) return;
    if (rec.state === 'recording' && typeof rec.pause === 'function') {
      rec.pause();
      setPaused(true);
    } else if (rec.state === 'paused' && typeof rec.resume === 'function') {
      rec.resume();
      setPaused(false);
    }
  };

  const handleCancelRecorder = () => {
    stopTimer();
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.ondataavailable = null;
        mediaRecorderRef.current.onstop = null;
        mediaRecorderRef.current.stop();
      } catch {
        // Ignore
      }
    }
    stopMediaStream();
    cleanupRecordedPreview();
    setRecorderPhase('IDLE');
    setPanelOpen(false);
  };

  const handleSubmitVideo = async () => {
    if (!recordedBlob || submitting) return;
    if (recordedBlob.size > 25 * 1024 * 1024) {
      onNotify(
        'error',
        'Ukuran video melebihi 25 MB. Mohon rekam ulang dengan durasi lebih ringkas (maksimal 5 menit).'
      );
      return;
    }

    const safeExt = recordedMime.includes('mp4')
      ? 'mp4'
      : recordedMime.includes('quicktime')
        ? 'mov'
        : 'webm';
    const cleanSurah = surahTitle
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 32);
    const cleanStudent = studentName
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 24);
    const fileName = `Hafalan_${cleanSurah || 'Quran'}_${cleanStudent || 'Siswa'}.${safeExt}`;
    const videoFile = new File([recordedBlob], fileName, {
      type: recordedMime.includes('mp4')
        ? 'video/mp4'
        : recordedMime.includes('quicktime')
          ? 'video/quicktime'
          : 'video/webm',
    });

    setSubmitting(true);
    try {
      await onUploadAndSaveVideo({
        file: videoFile,
        durationSec: Math.max(1, Math.min(effectiveMaxSec, elapsedRef.current || elapsedSec || 1)),
        studentNote: studentNote.trim().slice(0, 500),
      });
      cleanupRecordedPreview();
      setRecorderPhase('IDLE');
      setPanelOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  const hiddenFileInput = (
    <input
      ref={fallbackFileInputRef}
      type="file"
      accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"
      className="hidden"
      onChange={handleFallbackVideoFileChange}
    />
  );

  if (!panelOpen) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        {hiddenFileInput}
        <button
          type="button"
          disabled={disabled}
          onClick={() => void handleOpenCamera()}
          className="clay-btn-emerald inline-flex min-h-[44px] w-full items-center justify-center gap-2 px-5 text-xs font-extrabold active:scale-[0.98] disabled:opacity-50 sm:w-auto"
        >
          <Video className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            {existingSubmission?.videoFileId
              ? 'Rekam Ulang Video Hafalan'
              : 'Rekam Video Hafalan di Sini'}
          </span>
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => fallbackFileInputRef.current?.click()}
          className="clay-btn-soft inline-flex min-h-[44px] w-full items-center justify-center gap-2 px-4 text-xs font-bold text-[#14274e] disabled:opacity-50 sm:w-auto"
        >
          <UploadCloud className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Pilih Video dari Perangkat</span>
        </button>
      </div>
    );
  }

  const progressPct = Math.min(100, Math.round((elapsedSec / effectiveMaxSec) * 100));

  return (
    <div className="clay-inset mt-3 border border-[#059669]/25 p-4">
      {hiddenFileInput}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-extrabold text-[#14274e]">
            Perekam Video Hafalan — {surahTitle}
          </p>
          <p className="text-[11px] font-semibold text-[#14274e]/75 tabular-nums">
            Batas durasi maksimal: {formatSecondsMmSs(effectiveMaxSec)} (
            {Math.floor(effectiveMaxSec / 60)} menit)
          </p>
        </div>
        <button
          type="button"
          onClick={handleCancelRecorder}
          disabled={submitting}
          className="min-h-[36px] rounded-xl border border-[#14274e]/15 bg-white px-3 text-[11px] font-bold text-[#14274e] hover:bg-[#f4efdf]"
        >
          Tutup Kamera
        </button>
      </div>

      {recorderPhase === 'ERROR' && (
        <div className="mt-3 rounded-2xl border border-[#dc2626]/25 bg-[#ffb4a8]/35 p-3.5 text-xs text-[#14274e]">
          <div className="flex items-start gap-2.5">
            <VideoOff className="mt-0.5 h-4 w-4 shrink-0 text-[#b91c1c]" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="font-extrabold">Kamera Tidak Dapat Diakses</p>
              <p className="mt-0.5 leading-relaxed">{cameraError}</p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleOpenCamera()}
                  className="min-h-[38px] rounded-xl bg-[#14274e] px-3.5 text-[11px] font-extrabold text-[#f4efdf] hover:bg-[#0f1e3d]"
                >
                  Coba Nyalakan Kamera Lagi
                </button>
                <button
                  type="button"
                  onClick={() => fallbackFileInputRef.current?.click()}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#059669] px-3.5 text-[11px] font-extrabold text-white hover:bg-[#047857]"
                >
                  <UploadCloud className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Unggah Video dari Perangkat</span>
                </button>
                {isInIframe && typeof window !== 'undefined' && (
                  <a
                    href={window.location.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#14274e]/20 bg-white px-3.5 text-[11px] font-bold text-[#14274e] hover:bg-[#f4efdf]"
                  >
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Buka di Tab Penuh</span>
                  </a>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {(recorderPhase === 'CAMERA_READY' || recorderPhase === 'RECORDING') && (
        <div className="mt-3 space-y-3">
          <div className="relative overflow-hidden rounded-2xl border border-[#14274e]/20 bg-black">
            <video
              ref={liveVideoRef}
              muted
              autoPlay
              playsInline
              className="aspect-video max-h-[320px] w-full scale-x-[-1] object-cover"
            />
            <div className="absolute top-3 left-3 flex items-center gap-2 rounded-xl bg-black/70 px-3 py-1.5 text-xs font-extrabold text-white backdrop-blur-sm tabular-nums">
              {recorderPhase === 'RECORDING' && (
                <span
                  className={`h-2.5 w-2.5 rounded-full ${
                    paused ? 'bg-amber-400' : 'animate-pulse bg-[#dc2626]'
                  }`}
                />
              )}
              <span>
                {formatSecondsMmSs(elapsedSec)} / {formatSecondsMmSs(effectiveMaxSec)}
              </span>
            </div>
          </div>

          {recorderPhase === 'RECORDING' && (
            <div className="h-2 w-full overflow-hidden rounded-full bg-[#14274e]/15">
              <div
                className={`h-full transition-[width] duration-300 ${
                  progressPct >= 85 ? 'bg-amber-600' : 'bg-[#059669]'
                }`}
                style={{ width: `${progressPct}%` }}
              />
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {recorderPhase === 'CAMERA_READY' ? (
              <button
                type="button"
                onClick={handleStartRecording}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-2xl bg-[#dc2626] px-5 text-xs font-extrabold text-white shadow-sm transition-colors hover:bg-[#b91c1c] active:scale-[0.98] sm:flex-none"
              >
                <Mic className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Mulai Rekam Hafalan</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleTogglePause}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-2xl border border-[#14274e]/20 bg-white px-4 text-xs font-extrabold text-[#14274e] hover:bg-[#f4efdf]"
                >
                  {paused ? (
                    <>
                      <Play className="h-4 w-4" aria-hidden="true" />
                      <span>Lanjutkan</span>
                    </>
                  ) : (
                    <>
                      <Pause className="h-4 w-4" aria-hidden="true" />
                      <span>Jeda</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleStopRecording}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-2xl bg-[#14274e] px-5 text-xs font-extrabold text-[#f4efdf] transition-colors hover:bg-[#0f1e3d] sm:flex-none"
                >
                  <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                  <span>Selesai Rekam</span>
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {recorderPhase === 'REVIEW' && recordedUrl && recordedBlob && (
        <div className="mt-3 space-y-3">
          <div className="overflow-hidden rounded-2xl border border-[#14274e]/15 bg-black">
            <video
              controls
              playsInline
              src={recordedUrl}
              className="max-h-[320px] w-full object-contain"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/85 px-3.5 py-2 text-[11px] font-bold text-[#14274e] tabular-nums">
            <span>
              Durasi rekaman: {formatSecondsMmSs(elapsedSec)} (batas{' '}
              {formatSecondsMmSs(effectiveMaxSec)})
            </span>
            <span>
              Ukuran:{' '}
              {recordedBlob.size < 1024 * 1024
                ? `${Math.max(1, Math.round(recordedBlob.size / 1024))} KB`
                : `${(recordedBlob.size / (1024 * 1024)).toFixed(2)} MB`}
            </span>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-[#14274e]">
              Catatan untuk Guru PAI (Opsional)
            </label>
            <textarea
              rows={2}
              maxLength={500}
              value={studentNote}
              onChange={(e) => setStudentNote(e.target.value)}
              placeholder="Contoh: Alhamdulillah sudah saya hafalkan ayat 48 beserta tajwidnya, Pak."
              className="w-full rounded-2xl border border-[#14274e]/15 bg-white p-3 text-xs transition-colors focus:border-[#059669] focus:ring-4 focus:ring-[#059669]/12 focus:outline-none"
            />
          </div>

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleOpenCamera()}
              className="clay-btn-soft inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 px-4 text-xs font-bold text-[#14274e] disabled:opacity-50 sm:w-auto"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Rekam Ulang</span>
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleSubmitVideo()}
              className="clay-btn-emerald inline-flex min-h-[44px] w-full items-center justify-center gap-2 px-5 text-xs font-extrabold disabled:opacity-50 sm:w-auto"
            >
              <UploadCloud className="h-4 w-4" aria-hidden="true" />
              <span>{submitting ? 'Mengunggah Video...' : 'Kirim Rekaman Hafalan'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// KOMPONEN GURU PAI: Kelola Target per Jenjang + Penilaian Tatap Muka & Video
// ============================================================================

interface TeacherTahfidzWorkspaceProps {
  session: ActiveSession;
  activeSemesterId: string;
  targets: TahfidzTargetRecord[];
  submissions: TahfidzSubmissionRecord[];
  classes: SchoolClassRecord[];
  students: StudentRecord[];
  isReadOnly?: boolean;
  onSaveTarget?: (target: TahfidzTargetRecord) => Promise<void>;
  onDeleteTarget?: (target: TahfidzTargetRecord) => Promise<void>;
  onGradeSubmission?: (submission: TahfidzSubmissionRecord) => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function TeacherTahfidzWorkspace({
  session,
  activeSemesterId,
  targets,
  submissions,
  classes,
  students,
  isReadOnly = false,
  onSaveTarget,
  onDeleteTarget,
  onGradeSubmission,
  onNotify,
}: TeacherTahfidzWorkspaceProps) {
  const activeTargets = useMemo(
    () =>
      targets
        .filter((t) => !t.deletedAtIso && t.semesterId === activeSemesterId)
        .sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0)),
    [targets, activeSemesterId]
  );

  const [selectedTargetId, setSelectedTargetId] = useState<string>('');
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [studentQuery, setStudentQuery] = useState<string>('');

  // Modal Target Hafalan
  const [targetModalOpen, setTargetModalOpen] = useState(false);
  const [editingTarget, setEditingTarget] = useState<TahfidzTargetRecord | null>(null);
  const [menuTitleInput, setMenuTitleInput] = useState("Setoran Hafalan Qur'an");
  const [surahTitleInput, setSurahTitleInput] = useState('');
  const [ayatRangeInput, setAyatRangeInput] = useState('');
  const [arabicExcerptInput, setArabicExcerptInput] = useState('');
  const [instructionsInput, setInstructionsInput] = useState('');
  const [targetGradesInput, setTargetGradesInput] = useState<GradeLevel[]>(['X']);
  const [isVisibleInput, setIsVisibleInput] = useState(true);
  const [allowFaceInput, setAllowFaceInput] = useState(true);
  const [allowVideoInput, setAllowVideoInput] = useState(true);
  const [maxDurationInput, setMaxDurationInput] = useState<number>(300);
  const [savingTarget, setSavingTarget] = useState(false);

  // Confirm Hapus Target
  const [deleteConfirmTarget, setDeleteConfirmTarget] = useState<TahfidzTargetRecord | null>(null);

  // Modal Nilai / Putar Video Siswa
  const [gradingTarget, setGradingTarget] = useState<{
    target: TahfidzTargetRecord;
    student: StudentRecord;
    className: string;
    gradeLevel: GradeLevel;
    existing?: TahfidzSubmissionRecord;
  } | null>(null);
  const [gradeMethod, setGradeMethod] = useState<TahfidzMethod>('TATAP_MUKA');
  const [gradeStatus, setGradeStatus] = useState<TahfidzStatus>('LANCAR');
  const [gradeScoreInput, setGradeScoreInput] = useState<string>('90');
  const [gradePublishedInput, setGradePublishedInput] = useState<boolean>(true);
  const [gradeFeedbackInput, setGradeFeedbackInput] = useState<string>('');
  const [savingGrade, setSavingGrade] = useState(false);

  useEffect(() => {
    if (activeTargets.length === 0) {
      setSelectedTargetId('');
      return;
    }
    if (!activeTargets.some((t) => t.targetId === selectedTargetId)) {
      setSelectedTargetId(activeTargets[0].targetId);
    }
  }, [activeTargets, selectedTargetId]);

  const selectedTarget = useMemo(
    () => activeTargets.find((t) => t.targetId === selectedTargetId) || activeTargets[0],
    [activeTargets, selectedTargetId]
  );

  const eligibleClasses = useMemo(() => {
    if (!selectedTarget) return classes;
    const matched = classes.filter((c) => selectedTarget.targetGrades.includes(c.gradeLevel));
    return matched.length > 0 ? matched : classes;
  }, [classes, selectedTarget]);

  useEffect(() => {
    if (eligibleClasses.length === 0) {
      setSelectedClassId('');
      return;
    }
    if (!eligibleClasses.some((c) => c.classId === selectedClassId)) {
      setSelectedClassId(eligibleClasses[0].classId);
    }
  }, [eligibleClasses, selectedClassId]);

  const selectedClass = useMemo(
    () => eligibleClasses.find((c) => c.classId === selectedClassId) || eligibleClasses[0],
    [eligibleClasses, selectedClassId]
  );

  const classRosterRows = useMemo(() => {
    if (!selectedTarget || !selectedClass) return [];
    const clsStudents = sortStudentsAlphabetically(
      students.filter(
        (s) => s.status === 'AKTIF' && !s.deletedAtIso && s.activeClassId === selectedClass.classId
      )
    );
    const q = studentQuery.trim().toLowerCase();
    return clsStudents
      .map((stu) => {
        const sub = submissions.find(
          (sb) => sb.targetId === selectedTarget.targetId && sb.studentId === stu.studentId
        );
        return { stu, sub };
      })
      .filter(({ stu, sub }) => {
        const queryOk =
          !q ||
          stu.fullName.toLowerCase().includes(q) ||
          stu.nis.toLowerCase().includes(q);
        if (!queryOk) return false;
        if (statusFilter === 'ALL') return true;
        const st: TahfidzStatus = sub?.status || 'BELUM_SETOR';
        return st === statusFilter;
      });
  }, [selectedTarget, selectedClass, students, submissions, studentQuery, statusFilter]);

  const openNewTargetModal = () => {
    setEditingTarget(null);
    setMenuTitleInput(activeTargets[0]?.menuTitle || "Setoran Hafalan Qur'an");
    setSurahTitleInput('');
    setAyatRangeInput('');
    setArabicExcerptInput('');
    setInstructionsInput('');
    setTargetGradesInput(['X']);
    setIsVisibleInput(true);
    setAllowFaceInput(true);
    setAllowVideoInput(true);
    setMaxDurationInput(300);
    setTargetModalOpen(true);
  };

  const openEditTargetModal = (t: TahfidzTargetRecord) => {
    setEditingTarget(t);
    setMenuTitleInput(t.menuTitle || "Setoran Hafalan Qur'an");
    setSurahTitleInput(t.surahTitle);
    setAyatRangeInput(t.ayatRange || '');
    setArabicExcerptInput(t.arabicExcerpt || '');
    setInstructionsInput(t.instructions || '');
    setTargetGradesInput(t.targetGrades.length > 0 ? t.targetGrades : ['X']);
    setIsVisibleInput(t.isVisibleToStudents);
    setAllowFaceInput(t.allowFaceToFace !== false);
    setAllowVideoInput(t.allowVideoRecord !== false);
    setMaxDurationInput(Math.min(300, Math.max(30, t.maxDurationSec || 300)));
    setTargetModalOpen(true);
  };

  const handleToggleGradeCheckbox = (grade: GradeLevel) => {
    setTargetGradesInput((prev) => {
      if (prev.includes(grade)) {
        if (prev.length === 1) return prev; // Keep at least 1 grade
        return prev.filter((g) => g !== grade);
      }
      return [...prev, grade];
    });
  };

  const handleSubmitTargetForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveTarget || isReadOnly) return;
    if (!surahTitleInput.trim()) {
      onNotify('error', 'Judul surah atau target hafalan wajib diisi.');
      return;
    }
    if (!allowFaceInput && !allowVideoInput) {
      onNotify('error', 'Pilih minimal satu metode setoran (Tatap Muka atau Rekam Video).');
      return;
    }

    setSavingTarget(true);
    try {
      const nextTarget: TahfidzTargetRecord = {
        targetId: editingTarget?.targetId || `thf_${Date.now()}`,
        teacherUid: editingTarget?.teacherUid || session.teacherOwnerUid,
        semesterId: editingTarget?.semesterId || activeSemesterId,
        menuTitle: menuTitleInput.trim().slice(0, 80) || "Setoran Hafalan Qur'an",
        surahTitle: surahTitleInput.trim().slice(0, 140),
        ayatRange: ayatRangeInput.trim().slice(0, 60),
        arabicExcerpt: arabicExcerptInput.trim().slice(0, 2500),
        instructions: instructionsInput.trim().slice(0, 1200),
        targetGrades: Array.from(new Set(targetGradesInput)).slice(0, 3) as GradeLevel[],
        isVisibleToStudents: isVisibleInput,
        allowFaceToFace: allowFaceInput,
        allowVideoRecord: allowVideoInput,
        maxDurationSec: Math.max(30, Math.min(300, Math.round(maxDurationInput || 300))),
        orderIndex: editingTarget?.orderIndex ?? activeTargets.length + 1,
      };
      await onSaveTarget(nextTarget);
      setTargetModalOpen(false);
    } finally {
      setSavingTarget(false);
    }
  };

  const openGradingModal = (
    target: TahfidzTargetRecord,
    stu: StudentRecord,
    cls: SchoolClassRecord,
    sub?: TahfidzSubmissionRecord
  ) => {
    setGradingTarget({
      target,
      student: stu,
      className: cls.className,
      gradeLevel: cls.gradeLevel,
      existing: sub,
    });
    setGradeMethod(sub?.method || 'TATAP_MUKA');
    setGradeStatus(
      sub?.status && sub.status !== 'MENUNGGU_PENILAIAN' ? sub.status : 'LANCAR'
    );
    setGradeScoreInput(
      typeof sub?.score === 'number' ? String(sub.score) : '90'
    );
    setGradePublishedInput(sub?.isScorePublished ?? true);
    setGradeFeedbackInput(sub?.teacherFeedback || '');
  };

  const handleSaveStudentGrade = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gradingTarget || !onGradeSubmission || isReadOnly) return;

    const trimmedScore = gradeScoreInput.trim();
    let numericScore: number | undefined;
    if (trimmedScore !== '') {
      const parsed = Number(trimmedScore);
      if (Number.isNaN(parsed) || parsed < 0 || parsed > 100) {
        onNotify('error', 'Nilai hafalan harus berupa angka 0 sampai 100.');
        return;
      }
      numericScore = Math.round(parsed * 100) / 100;
    }

    setSavingGrade(true);
    try {
      const nowIso = new Date().toISOString();
      const { target, student, className, gradeLevel, existing } = gradingTarget;
      const nextSub: TahfidzSubmissionRecord = {
        submissionId: existing?.submissionId || `${target.targetId}_${student.studentId}`,
        targetId: target.targetId,
        surahTitle: target.surahTitle,
        teacherUid: session.teacherOwnerUid,
        semesterId: activeSemesterId,
        classId: selectedClass?.classId || student.activeClassId || '',
        className,
        gradeLevel,
        studentId: student.studentId,
        studentUid: existing?.studentUid || student.studentUid || '',
        studentName: student.fullName,
        method: existing?.videoFileId ? existing.method : gradeMethod,
        ...(existing?.videoFileId ? { videoFileId: existing.videoFileId } : {}),
        ...(existing?.videoFileName ? { videoFileName: existing.videoFileName } : {}),
        ...(typeof existing?.videoDurationSec === 'number'
          ? { videoDurationSec: existing.videoDurationSec }
          : {}),
        ...(existing?.studentNote ? { studentNote: existing.studentNote } : {}),
        status: gradeStatus,
        ...(numericScore !== undefined ? { score: numericScore } : {}),
        isScorePublished: gradePublishedInput,
        teacherFeedback: gradeFeedbackInput.trim().slice(0, 400),
        submittedAtIso: existing?.submittedAtIso || nowIso,
        reviewedAtIso: nowIso,
      };
      await onGradeSubmission(nextSub);
      setGradingTarget(null);
    } finally {
      setSavingGrade(false);
    }
  };

  const handleExportExcel = () => {
    if (!selectedTarget || !selectedClass) return;
    const rows = classRosterRows.map(({ stu, sub }, idx) => ({
      No: idx + 1,
      NIS: neutralizeSpreadsheetFormula(stu.nis),
      'Nama Siswa': neutralizeSpreadsheetFormula(stu.fullName),
      Kelas: neutralizeSpreadsheetFormula(selectedClass.className),
      Target: neutralizeSpreadsheetFormula(selectedTarget.surahTitle),
      Metode: sub?.method === 'VIDEO_REKAM' ? 'Rekam Video' : sub ? 'Tatap Muka' : '–',
      Status: getTahfidzStatusMeta(sub?.status).label,
      'Nilai Praktik': typeof sub?.score === 'number' ? sub.score : '',
      Catatan: neutralizeSpreadsheetFormula(sub?.teacherFeedback || ''),
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Hafalan');
    XLSX.writeFile(
      wb,
      `Rekap_Hafalan_${selectedClass.className.replace(/[^a-zA-Z0-9_-]/g, '_')}.xlsx`
    );
  };

  const totalPendingVideos = useMemo(
    () => submissions.filter((s) => s.status === 'MENUNGGU_PENILAIAN').length,
    [submissions]
  );
  const totalLancar = useMemo(
    () => submissions.filter((s) => s.status === 'LANCAR').length,
    [submissions]
  );

  return (
    <div>
      <PageHeader
        kicker="MENU KHUSUS PER JENJANG • MASUK KOMPONEN TUGAS PRAKTIK"
        title="Setoran Hafalan Qur'an"
        subtitle="Atur surah pilihan dan tentukan jenjang (X, XI, atau XII) yang dapat melihat menu ini. Siswa bisa setor tatap muka atau merekam video langsung maksimal 5 menit."
        rightAction={
          !isReadOnly ? (
            <button
              type="button"
              onClick={openNewTargetModal}
              className="clay-btn-emerald min-h-[44px] w-full px-5 text-xs font-extrabold active:scale-[0.97] sm:w-auto"
            >
              + Tambah Target Hafalan
            </button>
          ) : undefined
        }
      />

      {/* Strip KPI Ringkas */}
      <div className="mb-6 grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <div className="clay-card-sm p-4">
          <p className="text-[11px] font-semibold text-[#14274e]/70">Target Semester Ini</p>
          <p className="mt-1 text-2xl font-extrabold text-[#14274e] tabular-nums">
            {activeTargets.length}
          </p>
          <p className="mt-0.5 text-[11px] text-[#047857] tabular-nums">
            {activeTargets.filter((t) => t.isVisibleToStudents).length} tampil di siswa
          </p>
        </div>
        <div className="clay-card-sm p-4">
          <p className="text-[11px] font-semibold text-[#14274e]/70">Video Menunggu Nilai</p>
          <p className="mt-1 text-2xl font-extrabold text-amber-700 tabular-nums">
            {totalPendingVideos}
          </p>
          <p className="mt-0.5 text-[11px] text-[#14274e]/65">Rekaman siap disimak</p>
        </div>
        <div className="clay-card-sm p-4">
          <p className="text-[11px] font-semibold text-[#14274e]/70">Setoran Lancar</p>
          <p className="mt-1 text-2xl font-extrabold text-[#059669] tabular-nums">
            {totalLancar}
          </p>
          <p className="mt-0.5 text-[11px] text-[#14274e]/65">Masuk nilai Tugas Praktik</p>
        </div>
        <div className="clay-banner-sage p-4">
          <p className="text-[11px] font-bold text-[#14274e]">Batas Durasi Rekam</p>
          <p className="mt-1 text-2xl font-extrabold text-[#14274e] tabular-nums">5 Menit</p>
          <p className="mt-0.5 text-[11px] text-[#14274e]/75">Otomatis berhenti per surah</p>
        </div>
      </div>

      {/* Daftar Target Surah Pilihan */}
      <section className="mb-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-extrabold text-[#14274e] sm:text-base">
            Daftar Surah Pilihan &amp; Pengaturan Tampil per Jenjang
          </h2>
        </div>

        {activeTargets.length === 0 ? (
          <div className="clay-card border-2 border-dashed border-[#14274e]/15 p-8 text-center">
            <p className="text-sm font-extrabold text-[#14274e]">
              Belum ada target setoran hafalan pada semester ini.
            </p>
            <p className="mt-1 text-xs text-[#14274e]/70">
              Tambahkan target surah pilihan dan pilih jenjang X, XI, atau XII untuk mengaktifkan menu di dasbor siswa.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {activeTargets.map((t) => {
              const isSelected = selectedTarget?.targetId === t.targetId;
              return (
                <div
                  key={t.targetId}
                  className={`clay-card p-4 transition-all sm:p-5 ${
                    isSelected ? 'ring-2 ring-[#059669]/45' : ''
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                        <span
                          className={`rounded-lg px-2 py-0.5 ${
                            t.isVisibleToStudents
                              ? 'bg-[#059669]/15 text-[#047857]'
                              : 'bg-[#14274e]/10 text-[#14274e]/70'
                          }`}
                        >
                          {t.isVisibleToStudents ? 'Tampil ke Siswa' : 'Disembunyikan'}
                        </span>
                        <span className="rounded-lg bg-[#e4d8b4]/80 px-2 py-0.5 text-[#14274e]">
                          Jenjang: {t.targetGrades.join(', ')}
                        </span>
                        <span className="rounded-lg bg-[#f4efdf] px-2 py-0.5 text-[#14274e]/80 tabular-nums">
                          Maks {Math.floor((t.maxDurationSec || 300) / 60)} menit
                        </span>
                      </div>
                      <h3 className="mt-2 text-base font-extrabold text-[#14274e]">
                        {t.surahTitle}
                      </h3>
                      {t.ayatRange && (
                        <p className="text-xs font-semibold text-[#047857]">{t.ayatRange}</p>
                      )}
                    </div>
                  </div>

                  {t.arabicExcerpt && (
                    <p
                      dir="rtl"
                      className="font-arabic clay-inset mt-3 p-3 text-right text-base leading-loose text-[#14274e]"
                    >
                      {t.arabicExcerpt}
                    </p>
                  )}

                  {t.instructions && (
                    <p className="mt-2.5 text-xs leading-relaxed text-[#14274e]/80">
                      {t.instructions}
                    </p>
                  )}

                  <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#14274e]/10 pt-3">
                    <button
                      type="button"
                      onClick={() => setSelectedTargetId(t.targetId)}
                      className={`min-h-[38px] rounded-xl px-3.5 text-xs font-extrabold transition-all ${
                        isSelected
                          ? 'clay-btn-navy !rounded-xl'
                          : 'clay-btn-soft !rounded-xl text-[#14274e]'
                      }`}
                    >
                      {isSelected ? 'Sedang Dinilai' : 'Nilai Setoran'}
                    </button>
                    {!isReadOnly && (
                      <>
                        <button
                          type="button"
                          onClick={async () => {
                            if (!onSaveTarget) return;
                            await onSaveTarget({
                              ...t,
                              isVisibleToStudents: !t.isVisibleToStudents,
                            });
                          }}
                          className="clay-btn-soft min-h-[38px] !rounded-xl px-3 text-xs font-bold text-[#14274e]"
                        >
                          {t.isVisibleToStudents ? 'Sembunyikan' : 'Tampilkan'}
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditTargetModal(t)}
                          className="clay-btn-soft min-h-[38px] !rounded-xl px-3 text-xs font-bold text-[#14274e]"
                        >
                          Ubah
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteConfirmTarget(t)}
                          className="min-h-[38px] rounded-xl bg-[#ffb4a8]/45 px-3 text-xs font-bold text-[#991b1b] hover:bg-[#ffb4a8]/70"
                        >
                          Hapus
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Panel Penilaian Per Kelas */}
      {selectedTarget && (
        <section className="clay-card p-4 sm:p-6">
          <div className="flex flex-col justify-between gap-3 border-b border-[#14274e]/10 pb-4 lg:flex-row lg:items-end">
            <div>
              <p className="text-[11px] font-bold text-[#047857]">
                PENILAIAN SETORAN • OTOMATIS MASUK KOMPONEN TUGAS PRAKTIK
              </p>
              <h2 className="mt-0.5 text-lg font-extrabold text-[#14274e]">
                {selectedTarget.surahTitle}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {eligibleClasses.length > 0 && (
                <div className="w-44">
                  <ThemedSelectButton
                    label="Pilih Kelas"
                    value={selectedClassId}
                    options={eligibleClasses.map((c) => ({
                      value: c.classId,
                      label: `${c.className} (${c.gradeLevel})`,
                    }))}
                    onChange={setSelectedClassId}
                  />
                </div>
              )}
              <div className="w-48">
                <ThemedSelectButton
                  label="Filter Status"
                  value={statusFilter}
                  options={[
                    { value: 'ALL', label: 'Semua Siswa' },
                    { value: 'MENUNGGU_PENILAIAN', label: 'Menunggu Nilai Video' },
                    { value: 'BELUM_SETOR', label: 'Belum Setor' },
                    { value: 'PERLU_MUROJAAH', label: "Perlu Muroja'ah" },
                    { value: 'LANCAR', label: 'Lancar / Tuntas' },
                  ]}
                  onChange={setStatusFilter}
                />
              </div>
              {selectedClass && (
                <button
                  type="button"
                  onClick={handleExportExcel}
                  className="clay-btn-soft inline-flex min-h-[44px] items-center gap-1.5 self-end px-4 text-xs font-extrabold text-[#14274e]"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>Ekspor Excel</span>
                </button>
              )}
            </div>
          </div>

          <div className="mt-4">
            <input
              type="search"
              value={studentQuery}
              onChange={(e) => setStudentQuery(e.target.value)}
              placeholder="Cari nama siswa atau NIS..."
              className="min-h-[44px] w-full max-w-sm rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 px-4 text-xs font-semibold transition-colors focus:border-[#059669] focus:bg-white focus:outline-none"
            />
          </div>

          {!selectedClass ? (
            <p className="mt-4 text-xs text-[#14274e]/75">
              Belum ada kelas aktif yang sesuai dengan jenjang {selectedTarget.targetGrades.join(', ')}.
            </p>
          ) : classRosterRows.length === 0 ? (
            <p className="mt-4 text-xs text-[#14274e]/75">
              Tidak ada siswa yang sesuai dengan filter pada kelas {selectedClass.className}.
            </p>
          ) : (
            <div className="mt-4 divide-y divide-[#14274e]/10">
              {classRosterRows.map(({ stu, sub }) => {
                const stMeta = getTahfidzStatusMeta(sub?.status);
                return (
                  <div
                    key={stu.studentId}
                    className="flex flex-col justify-between gap-3 py-3.5 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-extrabold text-[#14274e]">{stu.fullName}</p>
                        <span className="font-mono text-[11px] text-[#14274e]/65 tabular-nums">
                          NIS {stu.nis}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                        <span className={`rounded-lg border px-2 py-0.5 ${stMeta.badgeClass}`}>
                          {stMeta.label}
                        </span>
                        {sub && (
                          <span className="rounded-lg bg-[#f4efdf] px-2 py-0.5 text-[#14274e]">
                            {sub.method === 'VIDEO_REKAM'
                              ? `Rekam Video${sub.videoDurationSec ? ` (${formatSecondsMmSs(sub.videoDurationSec)})` : ''}`
                              : 'Tatap Muka'}
                          </span>
                        )}
                        {typeof sub?.score === 'number' && (
                          <span className="rounded-lg bg-[#059669]/12 px-2 py-0.5 text-[#047857] tabular-nums">
                            Nilai Praktik: {sub.score}
                            {sub.isScorePublished ? ' · Terpublikasi' : ' · Draf'}
                          </span>
                        )}
                      </div>
                      {sub?.teacherFeedback && (
                        <p className="mt-1 text-xs text-[#14274e]/75">
                          Catatan: <em>"{sub.teacherFeedback}"</em>
                        </p>
                      )}
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {sub?.videoFileId && (
                        <button
                          type="button"
                          onClick={() =>
                            openGradingModal(selectedTarget, stu, selectedClass, sub)
                          }
                          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-2xl border border-[#059669]/35 bg-[#059669]/10 px-3.5 text-xs font-extrabold text-[#047857] hover:bg-[#059669]/20"
                        >
                          <Film className="h-4 w-4" aria-hidden="true" />
                          <span>Putar Video &amp; Nilai</span>
                        </button>
                      )}
                      {!isReadOnly && (
                        <button
                          type="button"
                          onClick={() =>
                            openGradingModal(selectedTarget, stu, selectedClass, sub)
                          }
                          className="clay-btn-navy min-h-[42px] px-4 text-xs font-extrabold"
                        >
                          {sub ? 'Ubah Nilai / Status' : 'Catat Tatap Muka & Nilai'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Modal Tambah / Edit Target Hafalan */}
      <ThemedModal
        open={targetModalOpen}
        title={editingTarget ? 'Ubah Target Hafalan Qur\'an' : 'Tambah Target Hafalan Qur\'an'}
        onClose={() => setTargetModalOpen(false)}
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleSubmitTargetForm} className="space-y-3.5">
          <div>
            <label className="mb-1 block text-xs font-bold text-[#14274e]">
              Nama Menu di Dasbor Siswa
            </label>
            <input
              type="text"
              maxLength={80}
              value={menuTitleInput}
              onChange={(e) => setMenuTitleInput(e.target.value)}
              placeholder="Setoran Hafalan Qur'an"
              className="min-h-[44px] w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 px-4 text-sm font-bold focus:border-[#059669] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-bold text-[#14274e]">
                Surah / Target Pilihan *
              </label>
              <input
                type="text"
                required
                maxLength={140}
                value={surahTitleInput}
                onChange={(e) => setSurahTitleInput(e.target.value)}
                placeholder="Contoh: Q.S. Al-Maidah: 48"
                className="min-h-[44px] w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 px-4 text-sm font-bold focus:border-[#059669] focus:bg-white focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[#14274e]">Ayat</label>
              <input
                type="text"
                maxLength={60}
                value={ayatRangeInput}
                onChange={(e) => setAyatRangeInput(e.target.value)}
                placeholder="Ayat 48"
                className="min-h-[44px] w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 px-4 text-sm font-bold focus:border-[#059669] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-[#14274e]">
              Teks Ayat Arab (Opsional, ditampilkan rata kanan)
            </label>
            <textarea
              rows={2}
              dir="rtl"
              maxLength={2500}
              value={arabicExcerptInput}
              onChange={(e) => setArabicExcerptInput(e.target.value)}
              placeholder="وَأَنزَلْنَا إِلَيْكَ الْكِتَابَ بِالْحَقِّ..."
              className="font-arabic w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 p-3 text-base leading-loose focus:border-[#059669] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-[#14274e]">
              Petunjuk Setoran untuk Siswa
            </label>
            <textarea
              rows={2}
              maxLength={1200}
              value={instructionsInput}
              onChange={(e) => setInstructionsInput(e.target.value)}
              placeholder="Perhatikan hukum tajwid, panjang mad, dan kelancaran bacaan..."
              className="w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 p-3 text-xs focus:border-[#059669] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <p className="mb-1.5 text-xs font-bold text-[#14274e]">
              Tampilkan Khusus untuk Jenjang Kelas:
            </p>
            <div className="flex flex-wrap gap-2">
              {(['X', 'XI', 'XII'] as GradeLevel[]).map((g) => {
                const checked = targetGradesInput.includes(g);
                return (
                  <button
                    key={g}
                    type="button"
                    onClick={() => handleToggleGradeCheckbox(g)}
                    className={`min-h-[42px] rounded-xl border px-4 text-xs font-extrabold transition-colors ${
                      checked
                        ? 'border-[#059669] bg-[#059669] text-white'
                        : 'border-[#14274e]/20 bg-white text-[#14274e] hover:bg-[#f4efdf]'
                    }`}
                  >
                    Kelas {g}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 rounded-2xl border border-[#14274e]/10 bg-[#f4efdf]/55 p-3.5 text-xs">
            <label className="flex cursor-pointer items-center gap-2.5 font-bold text-[#14274e]">
              <input
                type="checkbox"
                checked={isVisibleInput}
                onChange={(e) => setIsVisibleInput(e.target.checked)}
                className="h-4 w-4 accent-[#059669]"
              />
              <span>Tampilkan menu hafalan ini sekarang ke siswa pada jenjang terpilih</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2.5 font-semibold text-[#14274e]">
              <input
                type="checkbox"
                checked={allowFaceInput}
                onChange={(e) => setAllowFaceInput(e.target.checked)}
                className="h-4 w-4 accent-[#059669]"
              />
              <span>Izinkan setoran langsung tatap muka (luring di kelas)</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2.5 font-semibold text-[#14274e]">
              <input
                type="checkbox"
                checked={allowVideoInput}
                onChange={(e) => setAllowVideoInput(e.target.checked)}
                className="h-4 w-4 accent-[#059669]"
              />
              <span>Izinkan siswa rekam video setoran langsung di dasbor</span>
            </label>
          </div>

          {allowVideoInput && (
            <ThemedSelectButton
              label="Batas Durasi Maksimal Video per Surah (Maks. 5 Menit)"
              value={String(maxDurationInput)}
              options={[
                { value: '120', label: '2 Menit (120 detik)' },
                { value: '180', label: '3 Menit (180 detik)' },
                { value: '240', label: '4 Menit (240 detik)' },
                { value: '300', label: '5 Menit — Batas Maksimal (300 detik)' },
              ]}
              onChange={(val) => setMaxDurationInput(Math.min(300, Math.max(30, Number(val) || 300)))}
            />
          )}

          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => setTargetModalOpen(false)}
              className="clay-btn-soft min-h-[44px] w-full px-4 text-xs font-bold text-[#14274e] sm:w-auto"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={savingTarget}
              className="clay-btn-emerald min-h-[44px] w-full px-5 text-xs font-extrabold disabled:opacity-50 sm:w-auto"
            >
              {savingTarget ? 'Menyimpan...' : 'Simpan Target Hafalan'}
            </button>
          </div>
        </form>
      </ThemedModal>

      {/* Modal Penilaian Tatap Muka / Video Siswa */}
      <ThemedModal
        open={Boolean(gradingTarget)}
        title={`Nilai Hafalan — ${gradingTarget?.student.fullName || ''}`}
        onClose={() => setGradingTarget(null)}
        maxWidthClass="max-w-lg"
      >
        {gradingTarget && (
          <form onSubmit={handleSaveStudentGrade} className="space-y-4">
            <div className="rounded-2xl bg-[#f4efdf]/70 p-3 text-xs">
              <p className="font-extrabold text-[#14274e]">{gradingTarget.target.surahTitle}</p>
              <p className="mt-0.5 text-[#14274e]/75">
                Kelas {gradingTarget.className} · NIS {gradingTarget.student.nis}
              </p>
            </div>

            {gradingTarget.existing?.videoFileId && (
              <div className="space-y-2">
                <p className="text-xs font-extrabold text-[#14274e]">
                  Rekaman Video Setoran Siswa
                  {gradingTarget.existing.videoDurationSec
                    ? ` (${formatSecondsMmSs(gradingTarget.existing.videoDurationSec)})`
                    : ''}
                </p>
                <ProtectedVideoPlayer
                  fileId={gradingTarget.existing.videoFileId}
                  title={`Video hafalan ${gradingTarget.student.fullName}`}
                />
                {gradingTarget.existing.studentNote && (
                  <p className="rounded-xl bg-[#f4efdf]/60 px-3 py-2 text-xs text-[#14274e]">
                    Catatan siswa: <em>"{gradingTarget.existing.studentNote}"</em>
                  </p>
                )}
              </div>
            )}

            {!gradingTarget.existing?.videoFileId && (
              <ThemedSelectButton
                label="Metode Setoran"
                value={gradeMethod}
                options={[
                  { value: 'TATAP_MUKA', label: 'Setor Langsung Tatap Muka (Luring)' },
                  { value: 'VIDEO_REKAM', label: 'Rekam Video Dasbor' },
                ]}
                onChange={(v) => setGradeMethod(v as TahfidzMethod)}
              />
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <ThemedSelectButton
                label="Status Kelancaran"
                value={gradeStatus}
                options={[
                  { value: 'LANCAR', label: 'Lancar / Tuntas' },
                  { value: 'PERLU_MUROJAAH', label: "Perlu Muroja'ah" },
                  { value: 'BELUM_SETOR', label: 'Belum Setor' },
                ]}
                onChange={(v) => setGradeStatus(v as TahfidzStatus)}
              />

              <div>
                <label className="mb-1 block text-xs font-bold text-[#14274e]">
                  Nilai Tugas Praktik (0–100)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="1"
                  value={gradeScoreInput}
                  onChange={(e) => setGradeScoreInput(e.target.value)}
                  className="min-h-[44px] w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 px-4 text-sm font-extrabold tabular-nums focus:border-[#059669] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <label className="flex cursor-pointer items-center gap-2.5 text-xs font-bold text-[#14274e]">
              <input
                type="checkbox"
                checked={gradePublishedInput}
                onChange={(e) => setGradePublishedInput(e.target.checked)}
                className="h-4 w-4 accent-[#059669]"
              />
              <span>Tampilkan nilai ini ke siswa &amp; hitung ke komponen Tugas Praktik rapor</span>
            </label>

            <div>
              <label className="mb-1 block text-xs font-bold text-[#14274e]">
                Catatan Pembinaan / Tajwid (Opsional)
              </label>
              <textarea
                rows={2}
                maxLength={400}
                value={gradeFeedbackInput}
                onChange={(e) => setGradeFeedbackInput(e.target.value)}
                placeholder="Contoh: Makhraj sudah bagus, perhatikan dengung ikhfa pada pertengahan ayat."
                className="w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 p-3 text-xs focus:border-[#059669] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setGradingTarget(null)}
                className="clay-btn-soft min-h-[44px] w-full px-4 text-xs font-bold text-[#14274e] sm:w-auto"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingGrade}
                className="clay-btn-emerald min-h-[44px] w-full px-5 text-xs font-extrabold disabled:opacity-50 sm:w-auto"
              >
                {savingGrade ? 'Menyimpan Nilai...' : 'Simpan Nilai Hafalan'}
              </button>
            </div>
          </form>
        )}
      </ThemedModal>

      <ConfirmDialog
        open={Boolean(deleteConfirmTarget)}
        title="Hapus Target Hafalan?"
        description={
          deleteConfirmTarget
            ? `Target "${deleteConfirmTarget.surahTitle}" akan disembunyikan dari siswa dan tidak lagi menjadi tugas praktik aktif.`
            : ''
        }
        confirmLabel="Ya, Hapus Target"
        danger
        onCancel={() => setDeleteConfirmTarget(null)}
        onConfirm={async () => {
          if (deleteConfirmTarget && onDeleteTarget) {
            await onDeleteTarget(deleteConfirmTarget);
          }
          setDeleteConfirmTarget(null);
        }}
      />
    </div>
  );
}

// ============================================================================
// KOMPONEN SISWA: Banner Beranda + Halaman Setoran Hafalan & Rekam Video 5 Menit
// ============================================================================

export function StudentTahfidzBanner({
  targets,
  submissions,
  onOpenTahfidz,
}: {
  targets: TahfidzTargetRecord[];
  submissions: TahfidzSubmissionRecord[];
  onOpenTahfidz: () => void;
}) {
  if (targets.length === 0) return null;

  const menuTitle = targets[0]?.menuTitle || "Setoran Hafalan Qur'an";
  const completedCount = targets.filter((t) =>
    submissions.some((s) => s.targetId === t.targetId && s.status === 'LANCAR')
  ).length;

  return (
    <div className="clay-card mt-5 flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center sm:p-5">
      <div className="min-w-0">
        <p className="text-[11px] font-bold text-[#047857]">
          TUGAS PRAKTIK • {completedCount} / {targets.length} TARGET LANCAR
        </p>
        <h3 className="mt-0.5 text-base font-extrabold text-[#14274e]">{menuTitle}</h3>
        <p className="mt-0.5 text-xs text-[#14274e]/75">
          Setor langsung tatap muka dengan Guru PAI atau rekam video hafalan langsung dari dasbor Anda (maksimal 5 menit per surah).
        </p>
      </div>
      <button
        type="button"
        onClick={onOpenTahfidz}
        className="clay-btn-emerald min-h-[44px] w-full shrink-0 px-5 text-xs font-extrabold active:scale-[0.98] sm:w-auto"
      >
        Buka {menuTitle}
      </button>
    </div>
  );
}

interface StudentTahfidzWorkspaceProps {
  session: ActiveSession;
  student: StudentRecord;
  activeSemesterId: string;
  activeClassId: string;
  activeClassName: string;
  activeGradeLevel: GradeLevel;
  targets: TahfidzTargetRecord[];
  submissions: TahfidzSubmissionRecord[];
  isReadOnly?: boolean;
  onSubmitVideo?: (
    submission: TahfidzSubmissionRecord,
    uploadedFile: StoredFileRecord
  ) => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function StudentTahfidzWorkspace({
  session,
  student,
  activeSemesterId,
  activeClassId,
  activeClassName,
  activeGradeLevel,
  targets,
  submissions,
  isReadOnly = false,
  onSubmitVideo,
  onNotify,
}: StudentTahfidzWorkspaceProps) {
  const menuTitle = targets[0]?.menuTitle || "Setoran Hafalan Qur'an";

  return (
    <div>
      <PageHeader
        kicker={`TUGAS PRAKTIK KELAS ${activeGradeLevel}`}
        title={menuTitle}
        subtitle="Setorkan hafalan surat pilihan secara tatap muka di kelas atau rekam video langsung di dasbor Anda maksimal 5 menit per surah."
      />

      {targets.length === 0 ? (
        <div className="clay-card border-2 border-dashed border-[#14274e]/15 p-8 text-center text-xs text-[#14274e]/75">
          Belum ada target setoran hafalan untuk jenjang Kelas {activeGradeLevel}.
        </div>
      ) : (
        <div className="space-y-5">
          {targets.map((target) => {
            const sub = submissions.find((s) => s.targetId === target.targetId);
            const stMeta = getTahfidzStatusMeta(sub?.status);
            const maxSec = Math.min(300, Math.max(30, target.maxDurationSec || 300));

            return (
              <div
                key={target.targetId}
                className="clay-card p-5"
              >
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                      <span className={`rounded-lg border px-2.5 py-0.5 ${stMeta.badgeClass}`}>
                        {stMeta.label}
                      </span>
                      {target.ayatRange && (
                        <span className="rounded-lg bg-[#e4d8b4]/75 px-2.5 py-0.5 text-[#14274e]">
                          {target.ayatRange}
                        </span>
                      )}
                      {target.allowVideoRecord && (
                        <span className="inline-flex items-center gap-1 rounded-lg bg-[#f4efdf] px-2.5 py-0.5 text-[#14274e]/80 tabular-nums">
                          <Clock className="h-3 w-3" aria-hidden="true" />
                          Maks. {Math.floor(maxSec / 60)} Menit Video
                        </span>
                      )}
                    </div>
                    <h2 className="mt-2 text-lg font-extrabold text-[#14274e]">
                      {target.surahTitle}
                    </h2>
                  </div>

                  {sub && sub.isScorePublished && typeof sub.score === 'number' && (
                    <div className="clay-inset shrink-0 bg-[#059669]/10 px-4 py-2 text-right tabular-nums">
                      <p className="text-[10px] font-bold text-[#047857]">Nilai Tugas Praktik</p>
                      <p className="text-2xl font-extrabold text-[#059669]">{sub.score}</p>
                    </div>
                  )}
                </div>

                {target.arabicExcerpt && (
                  <p
                    dir="rtl"
                    className="font-arabic clay-inset mt-4 border border-[#c8b78a]/35 p-4 text-right text-lg leading-loose text-[#14274e] sm:text-xl"
                  >
                    {target.arabicExcerpt}
                  </p>
                )}

                {target.instructions && (
                  <p className="mt-3 text-xs leading-relaxed text-[#14274e]/85">
                    {target.instructions}
                  </p>
                )}

                {sub && (
                  <div className="clay-inset mt-4 space-y-2.5 p-4 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-extrabold text-[#14274e]">
                        <CheckCircle2 className="h-4 w-4 text-[#059669]" aria-hidden="true" />
                        Metode:{' '}
                        {sub.method === 'VIDEO_REKAM'
                          ? 'Rekam Video di Dasbor'
                          : 'Setor Langsung Tatap Muka'}
                      </span>
                      <span className="text-[11px] text-[#14274e]/70 tabular-nums">
                        Diperbarui: {formatWibDateTime(sub.reviewedAtIso || sub.submittedAtIso)}
                      </span>
                    </div>

                    {sub.teacherFeedback && (
                      <p className="rounded-xl bg-white/85 px-3 py-2 text-[#14274e]">
                        Catatan Guru PAI: <em>"{sub.teacherFeedback}"</em>
                      </p>
                    )}

                    {sub.videoFileId && (
                      <div className="pt-1">
                        <p className="mb-1.5 text-[11px] font-bold text-[#14274e]/80">
                          Video Setoran Anda
                          {sub.videoDurationSec
                            ? ` (${formatSecondsMmSs(sub.videoDurationSec)})`
                            : ''}
                          :
                        </p>
                        <ProtectedVideoPlayer
                          fileId={sub.videoFileId}
                          title={`Video setoran ${target.surahTitle}`}
                        />
                      </div>
                    )}
                  </div>
                )}

                <div className="mt-4 space-y-3 border-t border-[#14274e]/10 pt-4">
                  {target.allowFaceToFace && (
                    <div className="clay-inset px-3.5 py-2.5 text-xs text-[#14274e]/85">
                      <strong>Setor Tatap Muka (Luring):</strong> Silakan menghadap Guru PAI saat jam pelajaran; status &amp; nilai praktik Anda akan dicatat langsung oleh guru.
                    </div>
                  )}

                  {!isReadOnly && target.allowVideoRecord && sub?.status !== 'LANCAR' && (
                    <VideoRecorderBox
                      maxDurationSec={maxSec}
                      surahTitle={target.surahTitle}
                      studentName={student.fullName}
                      existingSubmission={sub}
                      onNotify={onNotify}
                      onUploadAndSaveVideo={async ({ file, durationSec, studentNote }) => {
                        if (!onSubmitVideo) return;
                        const reqId = `req_thf_${target.targetId}_${student.studentId}_${Date.now()}`;
                        let uploadedStored: StoredFileRecord;

                        if (session.isSimulation) {
                          const simFileId = `sim_vid_${Date.now()}`;
                          registerSimulationFileBlobUrl(simFileId, file);
                          uploadedStored = {
                            fileId: simFileId,
                            driveFileId: simFileId,
                            teacherUid: session.teacherOwnerUid,
                            ownerStudentId: student.studentId,
                            semesterId: activeSemesterId,
                            category: 'STUDENT_SUBMISSION',
                            retentionPolicy: 'PURGE_30D_AFTER_CLOSE',
                            isPinned: false,
                            originalName: file.name,
                            mimeType: file.type || 'video/webm',
                            sizeBytes: file.size,
                            status: 'ACTIVE',
                          };
                        } else {
                          const uploaded = await uploadFileToBackendOrDrive({
                            file,
                            category: 'STUDENT_SUBMISSION',
                            semesterId: activeSemesterId,
                            ownerStudentId: student.studentId,
                            studentName: student.fullName || '',
                            className: activeClassName || student.activeClassName || '',
                            assessmentTitle: `Hafalan_${target.surahTitle}`,
                            uploadedByUid: session.uid,
                            isPinned: false,
                            requestId: reqId,
                          });
                          uploadedStored = {
                            fileId: uploaded.fileId,
                            driveFileId: uploaded.driveFileId,
                            teacherUid: session.teacherOwnerUid,
                            ownerStudentId: student.studentId,
                            semesterId: activeSemesterId,
                            category: 'STUDENT_SUBMISSION',
                            retentionPolicy: 'PURGE_30D_AFTER_CLOSE',
                            isPinned: false,
                            originalName: uploaded.originalName,
                            mimeType: uploaded.mimeType,
                            sizeBytes: uploaded.sizeBytes,
                            status: 'ACTIVE',
                          };
                        }

                        const nowIso = new Date().toISOString();
                        const nextSubmission: TahfidzSubmissionRecord = {
                          submissionId: sub?.submissionId || `${target.targetId}_${student.studentId}`,
                          targetId: target.targetId,
                          surahTitle: target.surahTitle,
                          teacherUid: target.teacherUid || session.teacherOwnerUid,
                          semesterId: activeSemesterId,
                          classId: activeClassId,
                          className: activeClassName || student.activeClassName || '',
                          gradeLevel: activeGradeLevel,
                          studentId: student.studentId,
                          studentUid: student.studentUid || session.uid,
                          studentName: student.fullName,
                          method: 'VIDEO_REKAM',
                          videoFileId: uploadedStored.fileId,
                          videoFileName: uploadedStored.originalName,
                          videoDurationSec: durationSec,
                          studentNote,
                          status: 'MENUNGGU_PENILAIAN',
                          ...(typeof sub?.score === 'number' ? { score: sub.score } : {}),
                          isScorePublished: false,
                          ...(sub?.teacherFeedback ? { teacherFeedback: sub.teacherFeedback } : {}),
                          submittedAtIso: nowIso,
                        };

                        await onSubmitVideo(nextSubmission, uploadedStored);
                      }}
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
