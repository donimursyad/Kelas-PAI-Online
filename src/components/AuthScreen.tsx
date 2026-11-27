import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  auth,
  googleProvider,
  signInWithPopup,
  signInWithRedirect,
} from '../lib/firebase';
import {
  claimStudentActivationDirectlyInFirestore,
  fetchUnclaimedStudentOptionsFromFirestore,
} from '../services/firestoreService';
import type { ActiveSession, StudentRecord } from '../types/domain';
import islamicSmaGirlClayImg from '../assets/images/islamic_sma_girl_clay.png';
import islamicSmaBoyClayImg from '../assets/images/islamic_sma_boy_clay.png';
import { PWAInstallButton, ThemedModal } from './SharedUI';

export const DEVICE_STUDENT_ACTIVATED_KEY = 'pai_student_activated_device';

export interface PendingGoogleClaim {
  uid: string;
  email: string;
  displayName: string;
}

interface UnclaimedClassOption {
  classId: string;
  className: string;
  gradeLevel: 'X' | 'XI' | 'XII';
  unclaimedCount: number;
}

interface UnclaimedStudentOption {
  studentId: string;
  fullName: string;
  classId: string;
  className: string;
  gradeLevel: 'X' | 'XI' | 'XII';
}

interface AuthScreenProps {
  sampleStudents?: StudentRecord[];
  pendingGoogleClaim?: PendingGoogleClaim | null;
  authProgress?: {
    active: boolean;
    email?: string;
    label: string;
  };
  onCancelPendingGoogleClaim?: () => Promise<void>;
  onStudentGoogleAuthenticated: (payload: {
    studentId: string;
    studentUid: string;
    googleEmail: string;
    nis: string;
    fullName: string;
    classId?: string;
    className?: string;
    gradeLevel?: 'X' | 'XI' | 'XII';
    justActivated?: boolean;
  }) => Promise<void>;
  activeSession?: ActiveSession | null;
}

export function AuthScreen({
  pendingGoogleClaim,
  authProgress,
  onCancelPendingGoogleClaim,
  onStudentGoogleAuthenticated,
}: AuthScreenProps) {
  const [busy, setBusy] = useState(false);
  const [awaitingPostPopup, setAwaitingPostPopup] = useState(false);
  const [selectedGoogleEmail, setSelectedGoogleEmail] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [popupBlockedFallback, setPopupBlockedFallback] = useState(false);

  // Student Google Claim-by-Class-&-Name Modal State (Opsi A - Tanpa NIS/NISN)
  const [activateOpen, setActivateOpen] = useState(false);
  const [optionsLoading, setOptionsLoading] = useState(false);
  const [optionsError, setOptionsError] = useState('');
  const [classOptions, setClassOptions] = useState<UnclaimedClassOption[]>([]);
  const [studentOptions, setStudentOptions] = useState<UnclaimedStudentOption[]>([]);
  const [selectedClassId, setSelectedClassId] = useState('');
  const [nameSearch, setNameSearch] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [confirmedIdentity, setConfirmedIdentity] = useState(false);
  const [actBusy, setActBusy] = useState(false);
  const [actError, setActError] = useState('');
  const [girlImgError, setGirlImgError] = useState(false);
  const [boyImgError, setBoyImgError] = useState(false);
  const prefersReducedMotion = useReducedMotion();

  // Track active Google popup attempts and recover quickly when user returns without picking an account
  const popupAttemptIdRef = useRef(0);
  const focusRecoveryCleanupRef = useRef<(() => void) | null>(null);

  const cleanupFocusRecovery = () => {
    if (focusRecoveryCleanupRef.current) {
      focusRecoveryCleanupRef.current();
      focusRecoveryCleanupRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      cleanupFocusRecovery();
    };
  }, []);

  const wasAuthProgressActiveRef = useRef(false);
  useEffect(() => {
    if (authProgress?.active) {
      wasAuthProgressActiveRef.current = true;
      setAwaitingPostPopup(false);
    } else if (wasAuthProgressActiveRef.current) {
      wasAuthProgressActiveRef.current = false;
      setAwaitingPostPopup(false);
    }
  }, [authProgress?.active]);

  useEffect(() => {
    if (!awaitingPostPopup) return;
    const safetyTimer = window.setTimeout(() => {
      if (!authProgress?.active) {
        setAwaitingPostPopup(false);
      }
    }, 12000);
    return () => window.clearTimeout(safetyTimer);
  }, [awaitingPostPopup, authProgress?.active]);

  useEffect(() => {
    if (pendingGoogleClaim) {
      setAwaitingPostPopup(false);
    }
  }, [pendingGoogleClaim]);

  const watchPopupReturn = (attemptId: number, onAbandon: () => void) => {
    cleanupFocusRecovery();
    let timer: ReturnType<typeof setTimeout> | null = null;
    let cleaned = false;

    const stop = () => {
      if (cleaned) return;
      cleaned = true;
      if (timer) clearTimeout(timer);
      window.removeEventListener('focus', scheduleCheck);
      document.removeEventListener('visibilitychange', handleVisibility);
      if (focusRecoveryCleanupRef.current === stop) {
        focusRecoveryCleanupRef.current = null;
      }
    };

    const scheduleCheck = () => {
      if (cleaned || popupAttemptIdRef.current !== attemptId) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        if (cleaned || popupAttemptIdRef.current !== attemptId) return;
        if (auth.currentUser) return;
        stop();
        onAbandon();
      }, 8000);
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        scheduleCheck();
      }
    };

    window.addEventListener('focus', scheduleCheck);
    document.addEventListener('visibilitychange', handleVisibility);
    focusRecoveryCleanupRef.current = stop;
    return stop;
  };

  const fetchUnclaimedOptions = useCallback(async (forceRefresh = false) => {
    const currentUser = auth.currentUser;
    if (!currentUser) return;

    setOptionsLoading(true);
    setOptionsError('');

    const applyLoadedOptions = (
      loadedClasses: UnclaimedClassOption[],
      loadedStudents: UnclaimedStudentOption[]
    ) => {
      setClassOptions(loadedClasses);
      setStudentOptions(loadedStudents);
      setSelectedClassId((prev) => {
        if (prev && loadedClasses.some((c) => c.classId === prev)) return prev;
        return loadedClasses.length === 1 ? loadedClasses[0].classId : '';
      });
      setSelectedStudentId('');
      setConfirmedIdentity(false);
    };

    try {
      let fsData: {
        classes: UnclaimedClassOption[];
        students: UnclaimedStudentOption[];
      } | null = null;
      let fsErrorMsg = '';

      // Primary source: direct authenticated Firestore query (with 90s sessionStorage TTL cache)
      try {
        fsData = await fetchUnclaimedStudentOptionsFromFirestore(forceRefresh);
      } catch (fsErr) {
        fsErrorMsg = fsErr instanceof Error ? fsErr.message : String(fsErr);
      }

      if (fsData && fsData.classes.length > 0 && fsData.students.length > 0) {
        applyLoadedOptions(fsData.classes, fsData.students);
        return;
      }

      // Secondary fallback: backend API (handles cases where teacher hasn't synced studentActivationRoster yet, or Admin SDK lookup)
      let apiClasses: UnclaimedClassOption[] = [];
      let apiStudents: UnclaimedStudentOption[] = [];
      let apiHardBlockedMsg = '';
      let apiErrorMsg = '';

      try {
        const idToken = await currentUser.getIdToken();
        const res = await fetch('/api/auth/unclaimed-student-options', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken }),
        });
        const rawText = await res.text();
        let body: {
          status?: string;
          code?: string;
          message?: string;
          data?: {
            classes: UnclaimedClassOption[];
            students: UnclaimedStudentOption[];
          };
        } = {};
        try {
          body = JSON.parse(rawText);
        } catch {
          apiErrorMsg = `HTTP ${res.status}`;
        }

        if (res.status === 409 && body.code === 'ERR_ALREADY_ACTIVATED') {
          apiHardBlockedMsg =
            body.message ||
            'Akun Google ini sudah terhubung ke data siswa. Silakan muat ulang atau masuk ulang.';
        } else if (res.ok && body.status === 'ok' && body.data) {
          apiClasses = body.data.classes || [];
          apiStudents = body.data.students || [];
        } else if (!apiErrorMsg) {
          apiErrorMsg = body.message || `HTTP ${res.status}`;
        }
      } catch {
        apiErrorMsg = 'NETWORK_ERROR';
      }

      if (apiHardBlockedMsg) {
        setOptionsError(apiHardBlockedMsg);
        return;
      }

      if (apiClasses.length > 0 && apiStudents.length > 0) {
        applyLoadedOptions(apiClasses, apiStudents);
        return;
      }

      if (fsData) {
        applyLoadedOptions(fsData.classes, fsData.students);
        return;
      }

      if (!apiErrorMsg) {
        applyLoadedOptions(apiClasses, apiStudents);
        return;
      }

      const detail = fsErrorMsg || apiErrorMsg;
      setOptionsError(
        `Gagal memuat daftar kelas dan nama siswa${detail ? ` (${detail.slice(0, 120)})` : ''}. Silakan muat ulang.`
      );
    } finally {
      setOptionsLoading(false);
    }
  }, []);

  // Automatically open Class & Name picker modal if user signed in via Google with an unlinked Gmail
  useEffect(() => {
    if (pendingGoogleClaim) {
      cleanupFocusRecovery();
      setBusy(false);
      setActError('');
      setNameSearch('');
      setSelectedStudentId('');
      setConfirmedIdentity(false);
      setActivateOpen(true);
      void fetchUnclaimedOptions();
    } else {
      setActivateOpen(false);
    }
  }, [pendingGoogleClaim, fetchUnclaimedOptions]);

  const studentsInSelectedClass = useMemo(() => {
    if (!selectedClassId) return [];
    const needle = nameSearch.trim().toLowerCase();
    if (needle.length < 2) return [];
    return studentOptions.filter(
      (stu) => stu.classId === selectedClassId && stu.fullName.toLowerCase().includes(needle)
    );
  }, [studentOptions, selectedClassId, nameSearch]);

  const selectedClassObj = useMemo(
    () => classOptions.find((c) => c.classId === selectedClassId) || null,
    [classOptions, selectedClassId]
  );

  const selectedStudentObj = useMemo(
    () => studentOptions.find((s) => s.studentId === selectedStudentId) || null,
    [studentOptions, selectedStudentId]
  );

  const formatGoogleAuthError = (err: unknown): {
    ignored: boolean;
    message: string;
    isPopupBlocked: boolean;
  } => {
    const code = (err as { code?: string })?.code || '';
    const msg = err instanceof Error ? err.message : String(err);
    if (
      code === 'auth/popup-closed-by-user' ||
      code === 'auth/cancelled-popup-request' ||
      msg.includes('auth/popup-closed-by-user') ||
      msg.includes('auth/cancelled-popup-request')
    ) {
      return { ignored: true, message: '', isPopupBlocked: false };
    }
    if (code === 'auth/popup-blocked' || msg.includes('auth/popup-blocked')) {
      return {
        ignored: false,
        message: 'Jendela pop-up Google diblokir browser. Izinkan pop-up atau gunakan tombol Mode Redirect di bawah.',
        isPopupBlocked: true,
      };
    }
    if (code === 'auth/unauthorized-domain' || msg.includes('auth/unauthorized-domain')) {
      return {
        ignored: false,
        message: `Domain ${window.location.hostname} belum ditambahkan di Firebase Authentication (Authorized domains).`,
        isPopupBlocked: false,
      };
    }
    if (code === 'auth/network-request-failed' || msg.includes('auth/network-request-failed')) {
      return {
        ignored: false,
        message: 'Koneksi internet bermasalah saat menghubungi layanan login Google.',
        isPopupBlocked: false,
      };
    }
    return {
      ignored: false,
      message: `Gagal masuk menggunakan akun Google${code ? ` (${code})` : ''}. Pastikan pop-up browser diizinkan.`,
      isPopupBlocked: false,
    };
  };

  const handleGoogleSignIn = async () => {
    const attemptId = ++popupAttemptIdRef.current;
    setErrorMsg('');
    setPopupBlockedFallback(false);
    setSelectedGoogleEmail('');
    setBusy(true);
    const stopWatch = watchPopupReturn(attemptId, () => {
      setBusy(false);
    });
    try {
      googleProvider.setCustomParameters({ prompt: 'select_account' });
      const cred = await signInWithPopup(auth, googleProvider);
      stopWatch();
      setSelectedGoogleEmail(cred.user?.email || '');
      setAwaitingPostPopup(true);
      // Role routing & Google-to-Student lookup handled in App.tsx onAuthStateChanged
    } catch (err) {
      stopWatch();
      setAwaitingPostPopup(false);
      if (popupAttemptIdRef.current !== attemptId) return;
      const parsed = formatGoogleAuthError(err);
      if (!parsed.ignored) {
        setErrorMsg(parsed.message);
        setPopupBlockedFallback(parsed.isPopupBlocked);
      }
    } finally {
      stopWatch();
      if (popupAttemptIdRef.current === attemptId) {
        setBusy(false);
      }
    }
  };

  const handleGoogleRedirectFallback = async () => {
    setErrorMsg('');
    setBusy(true);
    try {
      googleProvider.setCustomParameters({ prompt: 'select_account' });
      await signInWithRedirect(auth, googleProvider);
    } catch (err) {
      const parsed = formatGoogleAuthError(err);
      setErrorMsg(parsed.message || 'Gagal membuka halaman masuk Google.');
      setBusy(false);
    }
  };

  const handleCloseActivateModal = async () => {
    cleanupFocusRecovery();
    popupAttemptIdRef.current += 1;
    setActBusy(false);
    setActivateOpen(false);
    setActError('');
    setOptionsError('');
    setSelectedClassId('');
    setSelectedStudentId('');
    setNameSearch('');
    setConfirmedIdentity(false);
    if (pendingGoogleClaim && onCancelPendingGoogleClaim) {
      await onCancelPendingGoogleClaim();
    }
  };

  const handleClaimByNameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setActError('');

    if (!selectedClassId || !selectedStudentObj) {
      setActError('Pilih Kelas dan Nama Lengkap Anda terlebih dahulu.');
      return;
    }
    if (!confirmedIdentity) {
      setActError('Centang kotak konfirmasi kebenaran nama dan kelas Anda.');
      return;
    }

    const currentUser = auth.currentUser;
    if (!currentUser) {
      setActError('Sesi Google Anda berakhir. Silakan masuk ulang dengan Google.');
      return;
    }

    setActBusy(true);
    try {
      let claimedResult: {
        studentId: string;
        studentUid: string;
        googleEmail: string;
        nis: string;
        fullName: string;
        classId?: string;
        className?: string;
        gradeLevel?: 'X' | 'XI' | 'XII';
      } | null = null;
      let hardConflictMessage = '';
      let shouldRefreshList = false;

      try {
        const idToken = await currentUser.getIdToken();
        const res = await fetch('/api/auth/claim-google-by-name', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            idToken,
            studentId: selectedStudentObj.studentId,
            confirmedByStudent: true,
          }),
        });

        const rawText = await res.text();
        let body: {
          status?: string;
          code?: string;
          message?: string;
          data?: {
            studentId: string;
            studentUid: string;
            googleEmail: string;
            nis: string;
            fullName: string;
            classId?: string;
            className?: string;
            gradeLevel?: 'X' | 'XI' | 'XII';
            firestoreUpdatedByServer?: boolean;
          };
        } = {};
        try {
          body = JSON.parse(rawText);
        } catch {
          body = {};
        }

        if (res.ok && body.status === 'ok' && body.data) {
          if (!body.data.firestoreUpdatedByServer) {
            const direct = await claimStudentActivationDirectlyInFirestore(
              body.data.studentId,
              currentUser.uid,
              currentUser.email || body.data.googleEmail || ''
            );
            claimedResult = direct;
          } else {
            claimedResult = body.data;
          }
        } else if (
          res.status === 409 ||
          (res.status === 403 &&
            (body.code === 'ERR_CLASS_CLOSED' || body.code === 'ERR_ACCOUNT_INACTIVE'))
        ) {
          hardConflictMessage = body.message || 'Gagal menautkan akun Google ke nama siswa.';
          if (body.code === 'ERR_ALREADY_ACTIVATED') {
            shouldRefreshList = true;
          }
        }
      } catch {
        // Fall through to direct Firestore activation below
      }

      if (hardConflictMessage) {
        setActError(hardConflictMessage);
        if (shouldRefreshList) {
          void fetchUnclaimedOptions();
        }
        return;
      }

      if (!claimedResult) {
        claimedResult = await claimStudentActivationDirectlyInFirestore(
          selectedStudentObj.studentId,
          currentUser.uid,
          currentUser.email || ''
        );
      }

      try {
        localStorage.setItem(DEVICE_STUDENT_ACTIVATED_KEY, '1');
      } catch {
        // Ignore storage errors
      }
      setActivateOpen(false);
      setSelectedStudentId('');
      setConfirmedIdentity(false);

      await onStudentGoogleAuthenticated({
        studentId: claimedResult.studentId,
        studentUid: claimedResult.studentUid,
        googleEmail: claimedResult.googleEmail,
        nis: claimedResult.nis,
        fullName: claimedResult.fullName,
        classId: claimedResult.classId,
        className: claimedResult.className,
        gradeLevel: claimedResult.gradeLevel,
        justActivated: true,
      });
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Gagal mengaktifkan akun siswa. Periksa koneksi internet Anda lalu coba lagi.';
      setActError(msg);
    } finally {
      setActBusy(false);
    }
  };

  const isCheckingSession = Boolean(authProgress?.active) || awaitingPostPopup;
  const isAnySignInBusy = busy || isCheckingSession;
  const activeEmail = authProgress?.email || selectedGoogleEmail;
  const progressTitle = isCheckingSession
    ? authProgress?.label || 'Sedang masuk ke kelas...'
    : 'Silakan pilih akun Gmail Anda...';

  return (
    <div className="relative flex min-h-screen min-h-[100dvh] w-full flex-col items-center justify-center overflow-x-hidden overflow-y-auto bg-gradient-to-b from-[#d5e6da] via-[#e5efe4] to-[#c7dccf] px-4 py-6 select-none text-[#14274e] sm:py-8">
      {/* Latar Diorama Clay Pastel & Ornamen Islami */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        {/* Siluet lengkung mihrab halus di tengah belakang */}
        <svg
          className="absolute top-1/2 left-1/2 h-[640px] w-[560px] -translate-x-1/2 -translate-y-1/2 opacity-35"
          viewBox="0 0 560 640"
          fill="none"
        >
          <path
            d="M40 640V270C40 142 156 54 280 18C404 54 520 142 520 270V640H40Z"
            fill="#f4efdf"
          />
          <path
            d="M72 640V280C72 170 172 90 280 56C388 90 488 170 488 280V640"
            stroke="#c8b78a"
            strokeWidth="2.5"
            strokeDasharray="8 10"
            opacity="0.55"
          />
        </svg>

        {/* Siluet Kubah Masjid & Menara Clay Pastel di Horizon Bawah */}
        <svg
          className="absolute inset-x-0 bottom-0 h-44 w-full object-cover opacity-85 sm:h-56"
          viewBox="0 0 1440 240"
          preserveAspectRatio="none"
          fill="none"
        >
          {/* Kubah & Menara Kiri */}
          <rect x="112" y="96" width="22" height="144" rx="11" fill="#b4cfbe" />
          <path d="M108 98c0-14 15-26 15-26s15 12 15 26h-30Z" fill="#a3c3b0" />
          <path d="M123 64v8" stroke="#97b9a5" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M150 240v-62c0-38 36-64 72-78 36 14 72 40 72 78v62H150Z" fill="#b8d2c2" />
          <circle cx="222" cy="92" r="4.5" fill="#d9c48c" />

          {/* Kubah & Menara Kanan */}
          <path d="M1110 240v-58c0-42 40-70 80-86 40 16 80 44 80 86v58h-160Z" fill="#b4cfbe" />
          <circle cx="1190" cy="88" r="5" fill="#d9c48c" />
          <rect x="1296" y="84" width="24" height="156" rx="12" fill="#a8c7b4" />
          <path d="M1292 86c0-16 16-28 16-28s16 12 16 28h-32Z" fill="#9abca7" />

          {/* Bukit Clay Lembut */}
          <path
            d="M0 198c180-36 330-26 520 4 190 30 340-18 540-26 150-6 270 12 380 28v36H0v-42Z"
            fill="#b1cdb9"
          />
          <path
            d="M0 218c240-22 460 10 720-6 250-16 490-20 720 10v18H0v-22Z"
            fill="#a3c2af"
          />
        </svg>

        {/* Bulan Sabit & Bintang Emas Clay (Kiri Atas) */}
        <motion.svg
          animate={
            prefersReducedMotion
              ? undefined
              : { y: [0, -6, 0], rotate: [-2, 2, -2] }
          }
          transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
          className="absolute top-[9%] left-[6%] h-14 w-14 drop-shadow-[0_10px_16px_rgba(20,39,78,0.12)] sm:h-16 sm:w-16 lg:left-[13%]"
          viewBox="0 0 72 72"
          fill="none"
        >
          <path
            d="M42 12a22 22 0 1 0 18 34.5A18 18 0 0 1 42 12Z"
            fill="#e9cc7c"
          />
          <path
            d="m52 17 2.1 4.2 4.6.7-3.3 3.2.8 4.6-4.2-2.2-4.1 2.2.8-4.6-3.3-3.2 4.6-.7L52 17Z"
            fill="#f7e39c"
          />
        </motion.svg>

        {/* Awan Clay Kiri & Kanan */}
        <svg
          className="absolute top-[22%] left-[4%] hidden h-16 w-28 drop-shadow-[0_10px_14px_rgba(20,39,78,0.08)] sm:block lg:left-[15%]"
          viewBox="0 0 120 70"
          fill="none"
        >
          <path
            d="M28 56h64c11 0 19-8 19-18 0-9-7-17-16-18-3-11-13-18-25-18-13 0-24 9-26 21-1 0-3-.5-5-.5-11 0-20 8.5-20 19 0 8 4 14.5 9 14.5Z"
            fill="#fbf8f0"
          />
          <path
            d="M22 54h72c8 0 14-5 16-12-3 5-9 8-16 8H24c-6 0-11-2.5-14-6.5 1.5 6 6.5 10.5 12 10.5Z"
            fill="#e5decb"
            opacity="0.55"
          />
        </svg>

        <svg
          className="absolute top-[28%] right-[4%] hidden h-14 w-24 drop-shadow-[0_10px_14px_rgba(20,39,78,0.08)] sm:block lg:right-[15%]"
          viewBox="0 0 120 70"
          fill="none"
        >
          <path
            d="M28 56h64c11 0 19-8 19-18 0-9-7-17-16-18-3-11-13-18-25-18-13 0-24 9-26 21-1 0-3-.5-5-.5-11 0-20 8.5-20 19 0 8 4 14.5 9 14.5Z"
            fill="#fbf8f0"
          />
        </svg>

        {/* Lentera Fanoos Clay Kiri Atas (Berayun Lembut) */}
        <motion.svg
          animate={
            prefersReducedMotion ? undefined : { rotate: [-2.5, 2.5, -2.5] }
          }
          transition={{ duration: 4.8, repeat: Infinity, ease: 'easeInOut' }}
          className="origin-top absolute top-0 left-[18%] hidden h-24 w-12 drop-shadow-[0_10px_16px_rgba(20,39,78,0.12)] md:block lg:left-[24%]"
          viewBox="0 0 64 120"
          fill="none"
        >
          <line x1="32" y1="0" x2="32" y2="28" stroke="#b99c62" strokeWidth="3" strokeLinecap="round" />
          <circle cx="32" cy="31" r="4" fill="#d9b25f" />
          <path d="M23 38c0-4.5 4-7.5 9-7.5s9 3 9 7.5H23Z" fill="#059669" />
          <rect x="20" y="38" width="24" height="30" rx="7" fill="#f7eed7" stroke="#c8b78a" strokeWidth="2.5" />
          <rect x="25" y="43" width="14" height="20" rx="4" fill="#fde68a" />
          <path d="M26 68h12l-2.5 6h-7L26 68Z" fill="#059669" />
        </motion.svg>

        {/* Lentera Fanoos Clay Kanan Atas (Berayun Lembut) */}
        <motion.svg
          animate={
            prefersReducedMotion ? undefined : { rotate: [2.5, -2.5, 2.5] }
          }
          transition={{ duration: 5.2, repeat: Infinity, ease: 'easeInOut', delay: 0.7 }}
          className="origin-top absolute top-0 right-[12%] hidden h-32 w-14 drop-shadow-[0_10px_16px_rgba(20,39,78,0.12)] md:block lg:right-[21%]"
          viewBox="0 0 64 136"
          fill="none"
        >
          <line x1="32" y1="0" x2="32" y2="38" stroke="#b99c62" strokeWidth="3" strokeLinecap="round" />
          <circle cx="32" cy="41" r="4.5" fill="#d9b25f" />
          <path d="M22 48c0-5 4.5-8 10-8s10 3 10 8H22Z" fill="#14274e" />
          <rect x="19" y="48" width="26" height="34" rx="8" fill="#f7eed7" stroke="#c8b78a" strokeWidth="2.5" />
          <rect x="24" y="53" width="16" height="24" rx="5" fill="#fde68a" />
          <path d="M26 82h12l-3 7h-6l-3-7Z" fill="#14274e" />
          <circle cx="32" cy="93" r="3" fill="#d9b25f" />
        </motion.svg>

        {/* Bintang Geometri Segi Delapan (Rub el Hizb - Kiri & Kanan) */}
        <svg
          className="absolute top-[42%] left-[7%] hidden h-12 w-12 opacity-80 drop-shadow-[0_6px_12px_rgba(20,39,78,0.1)] md:block lg:left-[17%]"
          viewBox="0 0 64 64"
          fill="none"
        >
          <rect x="14" y="14" width="36" height="36" rx="6" fill="#e9d8ac" />
          <rect x="14" y="14" width="36" height="36" rx="6" transform="rotate(45 32 32)" fill="#d6be83" />
          <circle cx="32" cy="32" r="7" fill="#059669" />
        </svg>

        <svg
          className="absolute top-[46%] right-[8%] hidden h-11 w-11 opacity-80 drop-shadow-[0_6px_12px_rgba(20,39,78,0.1)] md:block lg:right-[18%]"
          viewBox="0 0 64 64"
          fill="none"
        >
          <rect x="15" y="15" width="34" height="34" rx="6" fill="#f4e6bf" />
          <rect x="15" y="15" width="34" height="34" rx="6" transform="rotate(45 32 32)" fill="#d9be7c" />
          <circle cx="32" cy="32" r="6.5" fill="#14274e" />
        </svg>

        {/* Bintang Kecil Dekoratif Islami */}
        <svg
          className="absolute top-[14%] right-[24%] hidden h-7 w-7 opacity-80 sm:block"
          viewBox="0 0 32 32"
          fill="none"
        >
          <path
            d="M16 2l3.4 9.6L29 15l-9.6 3.4L16 28l-3.4-9.6L3 15l9.6-3.4L16 2Z"
            fill="#e6c875"
          />
        </svg>
        <svg
          className="absolute bottom-[24%] left-[12%] hidden h-6 w-6 opacity-75 lg:block"
          viewBox="0 0 32 32"
          fill="none"
        >
          <path
            d="M16 2l3.4 9.6L29 15l-9.6 3.4L16 28l-3.4-9.6L3 15l9.6-3.4L16 2Z"
            fill="#fbf8f0"
          />
        </svg>
      </div>

      {/* Panggung Utama Kartu Login + Ornamen Kiri/Kanan Mengapit */}
      <div className="relative z-10 my-auto flex w-full max-w-[430px] items-end justify-center sm:max-w-[580px] lg:max-w-[680px]">
        {/* Ornamen Kiri: Pot Tanaman Hijau Clay & Tasbih Mutiara */}
        <div
          className="pointer-events-none relative -mr-5 mb-2 hidden shrink-0 sm:block"
          aria-hidden="true"
        >
          <svg
            className="h-44 w-28 drop-shadow-[0_16px_22px_rgba(20,39,78,0.14)]"
            viewBox="0 0 120 190"
            fill="none"
          >
            {/* Batang & Daun Zaitun Clay */}
            <path d="M60 126V48" stroke="#4f8b62" strokeWidth="5" strokeLinecap="round" />
            <path d="M60 105C44 96 34 80 34 65c14 2 25 14 26 40Z" fill="#5da673" />
            <path d="M60 88c16-9 26-25 26-40-14 2-25 14-26 40Z" fill="#73ba87" />
            <path d="M60 66c-12-10-18-24-15-38 11 4 19 16 15 38Z" fill="#82c695" />
            <path d="M60 54c11-9 19-22 17-34-10 3-17 14-17 34Z" fill="#5da673" />
            {/* Pot Clay Krem Hangat */}
            <path d="M31 124h58l-7 48c-1 6-6 10-12 10H50c-6 0-11-4-12-10l-7-48Z" fill="#dfc49c" />
            <rect x="27" y="116" width="66" height="14" rx="7" fill="#ebd5b3" />
            <path d="M38 168c4 5 11 8 22 8s18-3 22-8l-2 6c-2 4-6 7-11 7H51c-5 0-9-3-11-7l-2-6Z" fill="#caa878" opacity="0.55" />
          </svg>
        </div>

        {/* Kartu Luar Bergaya Ponsel Clay Krem Hangat (Diselaraskan dengan Latar Karakter) */}
        <div className="relative w-full max-w-[404px] rounded-[40px] border border-white/85 bg-gradient-to-b from-[#f6e8c8] via-[#f4e4c1] to-[#f1deba] px-4 pt-5 pb-4 shadow-[0_26px_58px_rgba(20,39,78,0.16),0_8px_20px_rgba(20,39,78,0.08),inset_0_3px_6px_rgba(255,255,255,0.88),inset_0_-6px_12px_rgba(196,174,128,0.28)] sm:px-5 sm:pt-6 sm:pb-5">
          {/* Header Salam & Ornamen Hilal Emas */}
          <div className="relative z-10 text-center">
            {/* Emblem Bulan Sabit & Bintang PAI */}
            <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-b from-[#1a3363] to-[#14274e] shadow-[0_6px_14px_rgba(20,39,78,0.22),inset_0_1px_2px_rgba(255,255,255,0.3)]">
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M14.8 4.2a7.6 7.6 0 1 0 5.4 12.8 6.4 6.4 0 0 1-5.4-12.8Z"
                  fill="#e5c87b"
                />
                <path
                  d="m17.5 6.3.7 1.4 1.5.2-1.1 1.1.3 1.5-1.4-.7-1.4.7.3-1.5-1.1-1.1 1.5-.2.7-1.4Z"
                  fill="#fef08a"
                />
              </svg>
            </div>

            {/* Judul Sapaan dengan Goresan Sinar Emas seperti Referensi */}
            <div className="inline-flex items-center justify-center gap-2.5">
              <svg className="h-6 w-4 shrink-0 text-[#d8a645]" viewBox="0 0 16 24" fill="none" aria-hidden="true">
                <path d="M13 5L5 3M12 12H2M13 19l-8 2" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
              </svg>
              <h1 className="text-[26px] font-extrabold tracking-tight text-[#14274e] [text-wrap:balance] sm:text-[29px]">
                Selamat Datang
              </h1>
              <svg className="h-6 w-4 shrink-0 text-[#d8a645]" viewBox="0 0 16 24" fill="none" aria-hidden="true">
                <path d="M3 5l8-2M4 12h10M3 19l8 2" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
              </svg>
            </div>

            <p className="mt-1 text-xs font-bold text-[#047857]">
              Kelas PAI Digital · Pendidikan Agama Islam
            </p>
          </div>

          {/* Dua Karakter Siswa SMA Putih Abu-Abu Transparan Tanpa Kotak Pembungkus */}
          <div className="relative z-10 mx-auto mt-1 flex items-end justify-center -space-x-5 sm:-space-x-6">
            {/* Karakter 1: Siswa Muslim SMA (Peci + Putih Abu) */}
            <motion.div
              animate={
                prefersReducedMotion
                  ? undefined
                  : { y: [0, -6, 0], rotate: [-1.5, 1.5, -1.5], scale: [1, 1.018, 1] }
              }
              transition={{ duration: 3.4, repeat: Infinity, ease: 'easeInOut' }}
              whileHover={prefersReducedMotion ? undefined : { y: -9, scale: 1.04 }}
              className="relative -mb-2 will-change-transform"
            >
              {!boyImgError ? (
                <img
                  src={islamicSmaBoyClayImg}
                  alt="Ilustrasi siswa muslim berseragam SMA putih abu-abu"
                  referrerPolicy="no-referrer"
                  onError={() => setBoyImgError(true)}
                  className="h-[154px] w-auto max-w-none select-none object-contain drop-shadow-[0_12px_18px_rgba(20,39,78,0.16)] sm:h-[172px]"
                />
              ) : (
                <div className="my-3 flex h-28 w-28 flex-col items-center justify-center rounded-full border-2 border-[#c8b78a]/50 bg-[#fffdf7] shadow-inner">
                  <span className="text-xs font-extrabold text-[#14274e]">Siswa SMA</span>
                </div>
              )}
            </motion.div>

            {/* Karakter 2: Siswi Muslimah SMA (Hijab Putih + Putih Abu) */}
            <motion.div
              animate={
                prefersReducedMotion
                  ? undefined
                  : { y: [0, -6, 0], rotate: [1.5, -1.5, 1.5], scale: [1, 1.018, 1] }
              }
              transition={{ duration: 3.8, repeat: Infinity, ease: 'easeInOut', delay: 0.75 }}
              whileHover={prefersReducedMotion ? undefined : { y: -9, scale: 1.04 }}
              className="relative -mb-2 will-change-transform"
            >
              {!girlImgError ? (
                <img
                  src={islamicSmaGirlClayImg}
                  alt="Ilustrasi siswi muslimah berseragam SMA putih abu-abu"
                  referrerPolicy="no-referrer"
                  onError={() => setGirlImgError(true)}
                  className="h-[154px] w-auto max-w-none select-none object-contain drop-shadow-[0_12px_18px_rgba(20,39,78,0.16)] sm:h-[172px]"
                />
              ) : (
                <div className="my-3 flex h-28 w-28 flex-col items-center justify-center rounded-full border-2 border-[#c8b78a]/50 bg-[#fffdf7] shadow-inner">
                  <span className="text-xs font-extrabold text-[#047857]">Siswi SMA</span>
                </div>
              )}
            </motion.div>
          </div>

          {/* Kartu Dalam Clay Porselen Terangkat (Bersih Tanpa Kartu Siswa/Guru PAI) */}
          <div className="relative z-20 -mt-6 rounded-[30px] border border-white/95 bg-[#fffdf8] px-5 pt-6 pb-6 shadow-[0_16px_34px_rgba(20,39,78,0.11),0_-4px_12px_rgba(20,39,78,0.03),inset_0_2px_4px_rgba(255,255,255,0.95),inset_0_-4px_8px_rgba(200,183,138,0.16)] sm:px-6">
            <div className="mb-4 text-center">
              <h2 className="text-base font-extrabold tracking-tight text-[#14274e] sm:text-lg">
                Masuk ke Ruang Belajar
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[#14274e]/75">
                Gunakan Akun Google/Gmail aktif sekolah atau pribadi Anda.
              </p>
            </div>

            {errorMsg && (
              <div className="mb-3.5 space-y-2 rounded-2xl border border-[#dc2626]/20 bg-[#ffb4a8]/35 px-3.5 py-2.5 text-xs font-semibold text-[#14274e]">
                <p>{errorMsg}</p>
                {popupBlockedFallback && (
                  <button
                    type="button"
                    disabled={isAnySignInBusy}
                    onClick={handleGoogleRedirectFallback}
                    className="min-h-[40px] rounded-xl bg-[#14274e] px-3.5 py-1.5 text-[11px] font-bold text-[#f4efdf] hover:bg-[#1e3a6e]"
                  >
                    Coba Masuk Tanpa Pop-up
                  </button>
                )}
              </div>
            )}

            {/* Tombol Utama Clay 3D Masuk dengan Google */}
            <div className="space-y-3">
              <button
                type="button"
                disabled={isAnySignInBusy}
                onClick={handleGoogleSignIn}
                className="flex min-h-[52px] w-full items-center justify-center gap-3 rounded-full bg-gradient-to-b from-[#07aa77] to-[#059669] px-5 py-3 text-sm font-extrabold text-white shadow-[0_10px_22px_rgba(5,150,105,0.28),inset_0_2px_3px_rgba(255,255,255,0.35),inset_0_-4px_6px_rgba(4,90,62,0.28)] transition-all duration-150 hover:from-[#06996a] hover:to-[#047857] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#059669]/30 disabled:cursor-wait disabled:opacity-90"
              >
                {isAnySignInBusy ? (
                  <span
                    className="h-5 w-5 shrink-0 animate-spin rounded-full border-2 border-white/35 border-t-white"
                    aria-hidden="true"
                  />
                ) : (
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white shadow-[0_2px_6px_rgba(20,39,78,0.16)]">
                    <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#EA4335"
                        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53Z"
                      />
                      <path
                        fill="#4285F4"
                        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09Z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.84 14.09A6.97 6.97 0 0 1 5.49 12c0-.72.13-1.43.35-2.09V7.07H2.18A11 11 0 0 0 1 12c0 1.77.43 3.45 1.18 4.93l2.85-2.22.81-.62Z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23Z"
                      />
                    </svg>
                  </span>
                )}
                <span className="whitespace-nowrap">
                  {isCheckingSession
                    ? 'Sedang masuk...'
                    : busy
                      ? 'Memilih akun Google...'
                      : 'Masuk dengan Google'}
                </span>
              </button>

              {isAnySignInBusy && (
                <div
                  role="status"
                  aria-live="polite"
                  className="flex items-center gap-3 rounded-2xl border border-[#059669]/25 bg-[#059669]/[0.08] px-3.5 py-2.5 text-left"
                >
                  <span
                    className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-[#059669]/25 border-t-[#059669]"
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-[#14274e]">{progressTitle}</p>
                    <p className="truncate text-[11px] text-[#14274e]/70">
                      {activeEmail ? `Akun: ${activeEmail}` : 'Tunggu sebentar ya...'}
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* Pembatas & Tombol Pasang Aplikasi (PWA) */}
            <div className="mt-4 flex items-center gap-3 text-[11px] font-semibold text-[#14274e]/55">
              <div className="h-px flex-1 bg-[#14274e]/12" />
              <span>atau pasang aplikasi</span>
              <div className="h-px flex-1 bg-[#14274e]/12" />
            </div>

            <div className="mt-3 flex justify-center">
              <PWAInstallButton variant="authPill" />
            </div>

            <p className="mt-3 text-center text-[11px] leading-relaxed text-[#14274e]/70">
              Siswa baru? Masuk dengan Google lalu pilih kelas &amp; nama Anda.
            </p>
          </div>
        </div>

        {/* Ornamen Kanan: Kitab PAI / Mushaf di Rehal Kayu & Bunga Rosette Clay */}
        <div
          className="pointer-events-none relative -ml-4 mb-2 hidden shrink-0 sm:block"
          aria-hidden="true"
        >
          <svg
            className="h-36 w-28 drop-shadow-[0_16px_22px_rgba(20,39,78,0.14)]"
            viewBox="0 0 120 150"
            fill="none"
          >
            {/* Bunga Clay Kecil di Pot Terakota Lembut */}
            <path d="M56 105V76" stroke="#5da673" strokeWidth="4" strokeLinecap="round" />
            <ellipse cx="47" cy="91" rx="8" ry="4.5" transform="rotate(-24 47 91)" fill="#73ba87" />
            <ellipse cx="66" cy="88" rx="8" ry="4.5" transform="rotate(24 66 88)" fill="#5da673" />
            <circle cx="56" cy="59" r="7" fill="#f3a69b" />
            <circle cx="48" cy="65" r="7" fill="#f7b7ad" />
            <circle cx="64" cy="65" r="7" fill="#f7b7ad" />
            <circle cx="51" cy="73" r="7" fill="#f3a69b" />
            <circle cx="61" cy="73" r="7" fill="#f3a69b" />
            <circle cx="56" cy="66" r="5.5" fill="#f5d167" />
            {/* Pot Kecil */}
            <path d="M39 106h34l-4 32c-.5 4-4 7-8 7H51c-4 0-7.5-3-8-7l-4-32Z" fill="#e9a99d" />
            <rect x="36" y="100" width="40" height="9" rx="4.5" fill="#f2beb4" />
            {/* Kitab PAI / Buku Terbuka Mini di Sebelah Pot */}
            <rect x="70" y="119" width="38" height="26" rx="5" fill="#14274e" />
            <rect x="74" y="123" width="30" height="18" rx="3" fill="#c8b78a" />
            <path d="M89 123v18" stroke="#14274e" strokeWidth="2" />
            <path d="M81 139v9l3-2 3 2v-9" fill="#059669" />
          </svg>
        </div>
      </div>

      {/* Modal Pilih Kelas & Nama Anda setelah Masuk Google (Tanpa NIS/NISN) */}
      <ThemedModal
        open={activateOpen}
        title="Pilih Kelas & Nama Anda"
        onClose={() => {
          void handleCloseActivateModal();
        }}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleClaimByNameSubmit} className="space-y-3.5">
          {optionsLoading ? (
            <div className="rounded-2xl border border-[#14274e]/10 bg-[#f4efdf]/45 px-4 py-6 text-center text-xs font-semibold text-[#14274e]/75">
              Memuat daftar kelas dan nama siswa...
            </div>
          ) : optionsError ? (
            <div className="space-y-2 rounded-2xl border border-[#dc2626]/20 bg-[#ffb4a8]/35 px-3.5 py-3 text-xs font-semibold text-[#14274e]">
              <p>{optionsError}</p>
              <button
                type="button"
                onClick={() => void fetchUnclaimedOptions(true)}
                className="rounded-xl bg-[#14274e] px-3 py-1.5 text-[11px] font-bold text-[#f4efdf] hover:bg-[#1e3a6e]"
              >
                Muat Ulang Daftar
              </button>
            </div>
          ) : classOptions.length === 0 ? (
            <div className="space-y-2 rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/60 px-3.5 py-3 text-xs text-[#14274e]">
              <p className="font-bold">Belum ada kelas dengan akses terbuka saat ini.</p>
              <p className="text-[#14274e]/75">
                Hubungi Guru PAI agar kelas Anda dibuka atau data siswa disinkronkan.
              </p>
              <button
                type="button"
                onClick={() => void fetchUnclaimedOptions(true)}
                className="rounded-xl bg-[#14274e] px-3 py-1.5 text-[11px] font-bold text-[#f4efdf] hover:bg-[#1e3a6e]"
              >
                Cek Ulang
              </button>
            </div>
          ) : (
            <>
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="block text-xs font-bold text-[#14274e]">
                    1. Pilih Kelas Anda
                  </label>
                  <button
                    type="button"
                    onClick={() => void fetchUnclaimedOptions(true)}
                    className="text-[11px] font-bold text-[#047857] hover:underline"
                  >
                    Segarkan
                  </button>
                </div>
                <select
                  value={selectedClassId}
                  onChange={(e) => {
                    setSelectedClassId(e.target.value);
                    setSelectedStudentId('');
                    setNameSearch('');
                    setConfirmedIdentity(false);
                    setActError('');
                  }}
                  className="min-h-[44px] w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 px-3.5 py-2 text-sm font-bold text-[#14274e] transition-colors duration-100 focus:border-[#059669] focus:bg-white focus:ring-4 focus:ring-[#059669]/12 focus:outline-none"
                >
                  <option value="">-- Pilih Kelas --</option>
                  {classOptions.map((cls) => (
                    <option key={cls.classId} value={cls.classId}>
                      {cls.className}
                    </option>
                  ))}
                </select>
              </div>

              {selectedClassId && (
                <div>
                  <label className="mb-1 block text-xs font-bold text-[#14274e]">
                    2. Ketik Nama Lengkap Anda
                  </label>
                  {selectedClassObj && selectedClassObj.unclaimedCount === 0 ? (
                    <div className="rounded-2xl border border-[#14274e]/12 bg-[#f4efdf]/55 px-3.5 py-3 text-xs text-[#14274e]/85">
                      <p className="font-bold text-[#14274e]">
                        Semua siswa di kelas {selectedClassObj.className} sudah menautkan akun Google.
                      </p>
                      <p className="mt-1">
                        Jika nama Anda sudah tertaut ke akun Google lain atau keliru dipilih, silakan hubungi Guru PAI untuk menekan <strong>Reset Aktivasi</strong>.
                      </p>
                    </div>
                  ) : selectedStudentObj ? (
                    <div className="flex items-center justify-between gap-2 rounded-2xl border border-[#059669]/40 bg-[#d1fae5]/55 px-3.5 py-2.5 text-xs">
                      <span className="truncate font-extrabold text-[#14274e]">
                        {selectedStudentObj.fullName}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedStudentId('');
                          setNameSearch('');
                          setConfirmedIdentity(false);
                          setActError('');
                        }}
                        className="shrink-0 font-bold text-[#047857] underline hover:text-[#14274e]"
                      >
                        Ubah
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <input
                        type="text"
                        value={nameSearch}
                        onChange={(e) => {
                          setNameSearch(e.target.value);
                          if (selectedStudentId) setSelectedStudentId('');
                          if (confirmedIdentity) setConfirmedIdentity(false);
                          if (actError) setActError('');
                        }}
                        placeholder="Ketik minimal 2 huruf nama Anda..."
                        className="min-h-[44px] w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 px-3.5 py-2 text-sm font-semibold text-[#14274e] transition-colors duration-100 focus:border-[#059669] focus:bg-white focus:ring-4 focus:ring-[#059669]/12 focus:outline-none"
                      />
                      {nameSearch.trim().length > 0 && nameSearch.trim().length < 2 && (
                        <p className="px-1 text-[11px] text-[#14274e]/65">
                          Ketik minimal 2 huruf untuk memunculkan pilihan nama.
                        </p>
                      )}
                      {nameSearch.trim().length >= 2 && (
                        <div
                          data-no-sheet-drag
                          className="max-h-48 touch-pan-y space-y-1.5 overflow-y-auto overscroll-y-contain rounded-2xl border border-[#14274e]/12 bg-[#f4efdf]/25 p-2"
                        >
                          {studentsInSelectedClass.length === 0 ? (
                            <p className="py-3 text-center text-xs text-[#14274e]/65">
                              Nama "{nameSearch.trim()}" tidak ditemukan di kelas{' '}
                              {selectedClassObj?.className}.
                            </p>
                          ) : (
                            studentsInSelectedClass.map((stu) => (
                              <button
                                key={stu.studentId}
                                type="button"
                                onClick={() => {
                                  setSelectedStudentId(stu.studentId);
                                  setNameSearch(stu.fullName);
                                  setConfirmedIdentity(false);
                                  setActError('');
                                }}
                                className="flex min-h-[42px] w-full items-center justify-between rounded-xl bg-white px-3 py-2 text-left text-xs font-bold text-[#14274e] transition-colors duration-100 hover:bg-[#d1fae5]/55"
                              >
                                <span className="truncate">{stu.fullName}</span>
                                <span className="ml-2 shrink-0 text-[11px] font-extrabold text-[#059669]">
                                  Pilih
                                </span>
                              </button>
                            ))
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {selectedStudentObj && (
                <label className="flex cursor-pointer items-start gap-2.5 rounded-2xl border border-[#059669]/35 bg-[#d1fae5]/45 px-3.5 py-2.5 text-xs text-[#14274e]">
                  <input
                    type="checkbox"
                    checked={confirmedIdentity}
                    onChange={(e) => {
                      setConfirmedIdentity(e.target.checked);
                      setActError('');
                    }}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded accent-[#059669]"
                  />
                  <span className="leading-relaxed">
                    Benar, saya <strong>{selectedStudentObj.fullName}</strong> dari kelas{' '}
                    <strong>{selectedStudentObj.className}</strong> dan ingin memakai akun Google ini.
                  </span>
                </label>
              )}
            </>
          )}

          {actError && (
            <p className="rounded-2xl bg-[#ffb4a8]/40 px-3.5 py-2.5 text-xs font-semibold text-[#14274e]">
              {actError}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                void handleCloseActivateModal();
              }}
              className="min-h-[44px] rounded-2xl bg-[#14274e]/[0.07] px-5 text-xs font-bold text-[#14274e] transition-colors duration-100 hover:bg-[#14274e]/12 active:scale-[0.97]"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={actBusy || optionsLoading || !selectedStudentObj || !confirmedIdentity}
              className="min-h-[44px] rounded-2xl bg-[#059669] px-5 text-xs font-extrabold text-white shadow-[0_6px_16px_rgba(5,150,105,0.24)] transition-colors duration-100 hover:bg-[#047857] active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-55"
            >
              {actBusy ? 'Menyimpan...' : 'Konfirmasi & Masuk'}
            </button>
          </div>
        </form>
      </ThemedModal>
    </div>
  );
}
