/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getAdditionalUserInfo, onAuthStateChanged } from 'firebase/auth';
import {
  auth,
  EmailAuthProvider,
  getRedirectResult,
  googleProvider,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  signOut,
  updatePassword,
  updateProfile,
} from './lib/firebase';
import {
  buildStudentGradeSummary,
  parseIndonesianAcademicYear,
  pickPrimaryRunningSemester,
  sortSchoolClasses,
  sortSemestersIndonesian,
  sortStudentsAlphabetically,
} from './lib/gradingEngine';
import { createInitialSeedWorkspace } from './lib/seedData';
import {
  connectRealtimeEventStream,
  emitRealtimeSyncSignal,
  type RealtimeDomain,
} from './lib/realtimeClient';
import {
  buildClassDiscussionRoomId,
  buildPrivateChatRoomId,
  checkIsActiveTeacherByUid,
  claimStudentGoogleLinkInFirestore,
  clearWorkspaceCache,
  createFirestoreDoc,
  createNotificationInFirestore,
  deleteAttendanceSessionFromFirestore,
  deleteQuestionBankFromSql,
  deleteTahfidzTargetFromFirestore,
  ensureOwnerBootstrapped,
  fetchStudentAssessmentsAndDeadlinesOnce,
  fetchStudentAttendanceEntriesOnce,
  fetchStudentBootExtraDataOnce,
  fetchStudentBroadcastNotificationsOnce,
  fetchStudentChaptersAndMaterialsOnce,
  fetchStudentOwnReportGradesOnce,
  fetchStudentOwnScoresOnce,
  fetchStudentOwnSubmissionsAndGroupsOnce,
  fetchStudentOwnUhAttemptsOnce,
  fetchStudentSeasonalEntriesOnce,
  fetchStudentSeasonalProgramsOnce,
  fetchStudentSettingsAndSemestersOnce,
  fetchStudentTahfidzSubmissionsOnce,
  fetchStudentTahfidzTargetsOnce,
  fetchStudentUhQuestionsOnce,
  fetchStudentWorkspaceFromFirestore,
  fetchTeacherArchivesOnce,
  fetchTeacherAttendanceDataOnce,
  fetchTeacherAuditLogsOnce,
  fetchTeacherNotificationsOnce,
  fetchTeacherPendingTahfidzSubmissionsOnce,
  fetchTeacherSeasonalDataOnce,
  fetchTeacherTahfidzDataOnce,
  fetchTeacherTrashItemsOnce,
  fetchTeacherWorkspaceFromFirestore,
  gradeTahfidzSubmissionInFirestore,
  isDbNotConfiguredError,
  isSqlUnavailableError,
  loadExtraWorkspaceCache,
  loadWorkspaceCacheWithMeta,
  markChatRoomAsReadInFirestore,
  removeFirestoreDoc,
  reviewSeasonalReportInFirestore,
  saveAttendanceBatchToFirestore,
  saveExtraWorkspaceCache,
  saveQuestionBankToSql,
  saveQuestionBatchToSql,
  saveSeasonalJournalToFirestore,
  saveSeasonalProgramToFirestore,
  saveSeasonalReportToFirestore,
  saveStudentTahfidzVideoToFirestore,
  saveTahfidzTargetToFirestore,
  saveWorkspaceCache,
  seedInitialPilotDataToFirestore,
  sendChatMessageToFirestore,
  subscribeNotificationReadState,
  subscribeStudentChatRooms,
  subscribeStudentDirectNotifications,
  subscribeTeacherChatRooms,
  subscribeTeacherCollectionDelta,
  syncAnswerKeysWithBackend,
  syncRosterWithBackend,
  syncStudentActivationRosterToFirestore,
  toggleChatRoomLockInFirestore,
  updateFirestoreDocFields,
  updateStudentOwnProfileInFirestore,
  updateTeacherFullProfileInFirestore,
  updateTeacherProfileNameInFirestore,
  upsertFirestoreDoc,
  upsertNotificationReadStateInFirestore,
  WORKSPACE_CACHE_TTL_MS,
  writeAuditLogToFirestore,
} from './services/firestoreService';
import { dispatchWebPushNotification } from './services/pushService';
import type { BackupRestoreResult } from './services/backupRestoreService';
import type {
  ActiveSession,
  ArchiveRecord,
  AssessmentRecord,
  AssessmentScoreRecord,
  AttendanceEntryRecord,
  AttendanceSessionRecord,
  AuditLogRecord,
  ChapterRecord,
  ChatMessageRecord,
  ChatRoomRecord,
  ClassDeadlineRecord,
  ClassEnrollmentRecord,
  ClassScheduleRecord,
  GradeLevel,
  MaterialRecord,
  NotificationCategory,
  NotificationReadStateRecord,
  NotificationRecord,
  NotificationScope,
  PaiWorkspaceData,
  PracticeAttemptRecord,
  QuestionBankItemRecord,
  QuestionBankRecord,
  ReportGradeRecord,
  ReportTeacherNoteRecord,
  SchoolClassRecord,
  SeasonalJournalEntryRecord,
  SeasonalProgramRecord,
  SeasonalReportReviewStatus,
  SeasonalReportSubmissionRecord,
  SemesterRecord,
  StoredFileRecord,
  StudentRecord,
  SubmissionRecord,
  SystemSettingRecord,
  TahfidzSubmissionRecord,
  TahfidzTargetRecord,
  TaskGroupRecord,
  TeacherPublicProfileRecord,
  TeacherRecord,
  TrashItemRecord,
  UhAnswerKeyRecord,
  UhAttemptRecord,
  UhQuestionRecord,
} from './types/domain';
import {
  AuthScreen,
  DEVICE_STUDENT_ACTIVATED_KEY,
  type PendingGoogleClaim,
} from './components/AuthScreen';
import { OfflineIndicator, ToastHost, type ToastMessage } from './components/SharedUI';
import { StudentWorkspace, type StudentTabId } from './components/StudentWorkspace';
import type { WorkspaceHandlers } from './components/TeacherModules';
import {
  TeacherWorkspace,
  type AdminStudentPreviewRequest,
  type TeacherMenuId,
} from './components/TeacherWorkspace';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const raw = error instanceof Error ? error.message : String(error);
    return { hasError: true, message: raw };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#f4efdf] p-6 text-[#14274e]">
          <div className="max-w-lg rounded-[28px] border border-white/90 bg-white/94 p-6 shadow-[0_20px_50px_rgba(20,39,78,0.12)] ring-1 ring-[#14274e]/10 backdrop-blur-md">
            <h1 className="text-lg font-extrabold">Terjadi Kendala Pemrosesan Data</h1>
            <p className="mt-2 text-xs leading-relaxed text-[#14274e]/80">
              Sistem mendeteksi penolakan izin atau gangguan koneksi. Silakan muat ulang tampilan
              atau periksa status akun Anda.
            </p>
            <pre className="mt-3 max-h-40 overflow-auto rounded-2xl bg-[#f4efdf]/80 p-3 font-mono text-[11px]">
              {this.state.message}
            </pre>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 min-h-[44px] rounded-2xl bg-[#059669] px-5 text-xs font-extrabold text-white shadow-[0_6px_16px_rgba(5,150,105,0.24)] transition-colors duration-100 hover:bg-[#047857] active:scale-[0.97]"
            >
              Muat Ulang Aplikasi
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const [workspace, setWorkspace] = useState<PaiWorkspaceData>(() =>
    createInitialSeedWorkspace('sim_owner_pak_doni')
  );
  const [session, setSession] = useState<ActiveSession | null>(null);
  const [teacherPreviewBackup, setTeacherPreviewBackup] = useState<{
    session: ActiveSession;
    workspace: PaiWorkspaceData;
    lastLiveConfig?: AdminStudentPreviewRequest;
  } | null>(null);
  const [pendingGoogleClaim, setPendingGoogleClaim] = useState<PendingGoogleClaim | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authProgress, setAuthProgress] = useState<{
    active: boolean;
    email?: string;
    label: string;
  }>({ active: false, label: '' });
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [chatRooms, setChatRooms] = useState<ChatRoomRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [directStudentNotifs, setDirectStudentNotifs] = useState<NotificationRecord[]>([]);
  const [broadcastStudentNotifs, setBroadcastStudentNotifs] = useState<NotificationRecord[]>([]);
  const [notificationReadState, setNotificationReadState] =
    useState<NotificationReadStateRecord | null>(null);
  const [notificationReadStateReady, setNotificationReadStateReady] = useState(false);
  const [simulationMessagesByRoom, setSimulationMessagesByRoom] = useState<
    Record<string, ChatMessageRecord[]>
  >({});
  const [seasonalPrograms, setSeasonalPrograms] = useState<SeasonalProgramRecord[]>([]);
  const [seasonalJournals, setSeasonalJournals] = useState<SeasonalJournalEntryRecord[]>([]);
  const [seasonalReports, setSeasonalReports] = useState<SeasonalReportSubmissionRecord[]>([]);
  const [attendanceSessions, setAttendanceSessions] = useState<AttendanceSessionRecord[]>([]);
  const [attendanceEntries, setAttendanceEntries] = useState<AttendanceEntryRecord[]>([]);
  const [tahfidzTargets, setTahfidzTargets] = useState<TahfidzTargetRecord[]>([]);
  const [tahfidzSubmissions, setTahfidzSubmissions] = useState<TahfidzSubmissionRecord[]>([]);
  const [refreshingWorkspace, setRefreshingWorkspace] = useState(false);

  const loadedTeacherModulesRef = useRef<{
    seasonalAt?: number;
    attendanceAt?: number;
    tahfidzAt?: number;
    trashAt?: number;
    auditAt?: number;
    archivesAt?: number;
  }>({});
  const loadedStudentSeasonalAtRef = useRef<number>(0);
  const lastNotifRefreshAtRef = useRef<number>(0);
  const workspaceBootCursorMsRef = useRef<number>(Date.now() - 5000);
  const sessionStartedIsoRef = useRef<string>(new Date().toISOString());
  const seenLiveNotifIdsRef = useRef<Set<string>>(new Set());

  const resetLazyLoadFlags = useCallback(() => {
    loadedTeacherModulesRef.current = {};
    loadedStudentSeasonalAtRef.current = 0;
    lastNotifRefreshAtRef.current = 0;
  }, []);

  // Pastikan setiap perubahan workspace Guru maupun Siswa langsung tersimpan ke cache lokal
  // agar muat ulang halaman dalam jendela cache TTL tidak pernah mengembalikan data lama.
  useEffect(() => {
    if (!session || session.isSimulation || !session.uid) return;
    if (
      workspace.semesters.length === 0 &&
      workspace.classes.length === 0 &&
      workspace.assessments.length === 0 &&
      workspace.students.length === 0
    ) {
      return;
    }
    saveWorkspaceCache(session.uid, workspace);
  }, [session, workspace]);

  const notify = useCallback((type: 'success' | 'error' | 'info', text: string) => {
    const id = `tst_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, type, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // PWA Service Worker fallback: complete Drive OAuth code exchange if SW served cached index.html on /auth/callback
  useEffect(() => {
    if (!window.location.pathname.startsWith('/auth/callback')) return;
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');
    const state = params.get('state') || '';
    const oauthErr = params.get('error');

    const finishPopup = (ok: boolean, message?: string) => {
      if (window.opener) {
        try {
          window.opener.postMessage(
            ok
              ? { type: 'OAUTH_AUTH_SUCCESS', provider: 'google_drive' }
              : { type: 'OAUTH_AUTH_ERROR', provider: 'google_drive', message },
            '*'
          );
        } catch {
          // Ignore cross-origin opener errors
        }
        setTimeout(() => window.close(), 350);
      } else {
        window.history.replaceState({}, '', '/');
        notify(
          ok ? 'success' : 'error',
          ok
            ? 'Google Drive Pemilik berhasil terhubung!'
            : message || 'Gagal menghubungkan Google Drive Pemilik.'
        );
      }
    };

    if (oauthErr) {
      finishPopup(false, `Otorisasi Google Drive dibatalkan (${oauthErr}).`);
      return;
    }
    if (!code) {
      window.history.replaceState({}, '', '/');
      return;
    }

    void fetch('/api/drive/exchange-code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, origin: window.location.origin, state }),
    })
      .then(async (r) => {
        const body = (await r.json().catch(() => ({}))) as { status?: string; message?: string };
        if (r.ok && body.status === 'ok') {
          finishPopup(true);
        } else {
          finishPopup(false, body.message || 'Gagal menyelesaikan koneksi Google Drive.');
        }
      })
      .catch(() => finishPopup(false, 'Gangguan jaringan saat menyelesaikan koneksi Google Drive.'));
  }, [notify]);

  // Complete redirect sign-in if returning from Google redirect
  useEffect(() => {
    void getRedirectResult(auth).catch((err) => {
      const code = (err as { code?: string })?.code || '';
      if (code && code !== 'auth/no-auth-event') {
        notify('error', `Gagal menyelesaikan masuk Google (${code}). Silakan coba lagi.`);
      }
    });

    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setAuthProgress({ active: false, label: '' });
        setPendingGoogleClaim(null);
        setAuthLoading(false);
        return;
      }

      // Skip routing override if currently using internal custom-token student fallback
      if (fbUser.email && fbUser.email.endsWith('@siswa.kelaspai.local')) {
        setAuthProgress({ active: false, label: '' });
        setAuthLoading(false);
        return;
      }

      setAuthProgress({
        active: true,
        email: fbUser.email || undefined,
        label: 'Memeriksa akun Google Anda...',
      });

      try {
        const emailLower = (fbUser.email || '').toLowerCase();
        const isBootstrappedOwner = emailLower === 'donimursyad90@gmail.com';
        let isTeacher = isBootstrappedOwner;

        if (!isTeacher) {
          try {
            isTeacher = await checkIsActiveTeacherByUid(fbUser.uid);
          } catch {
            isTeacher = false;
          }
        }

        if (isTeacher) {
          setAuthProgress({
            active: true,
            email: fbUser.email || undefined,
            label: 'Membuka ruang kerja Guru PAI...',
          });

          const cached = loadWorkspaceCacheWithMeta(fbUser.uid);
          const cachedBelongsToTeacher =
            Boolean(cached) &&
            (cached?.data.settings.teacherUid === fbUser.uid ||
              Boolean(
                cached?.data.teachers.some(
                  (t) => t.uid === fbUser.uid || t.teacherId === fbUser.uid
                )
              ));
          const hasValidTeacherCache =
            cachedBelongsToTeacher &&
            Date.now() - (cached?.savedAtMs || 0) < WORKSPACE_CACHE_TTL_MS;

          const restoreExtraTeacherCache = () => {
            const extraCached = loadExtraWorkspaceCache(fbUser.uid);
            if (!extraCached) return;
            if (extraCached.data.seasonalPrograms) setSeasonalPrograms(extraCached.data.seasonalPrograms);
            if (extraCached.data.seasonalJournals) setSeasonalJournals(extraCached.data.seasonalJournals);
            if (extraCached.data.seasonalReports) setSeasonalReports(extraCached.data.seasonalReports);
            if (extraCached.data.attendanceSessions) setAttendanceSessions(extraCached.data.attendanceSessions);
            if (extraCached.data.attendanceEntries) setAttendanceEntries(extraCached.data.attendanceEntries);
            if (extraCached.data.tahfidzTargets) setTahfidzTargets(extraCached.data.tahfidzTargets);
            if (extraCached.data.tahfidzSubmissions) setTahfidzSubmissions(extraCached.data.tahfidzSubmissions);
            if (extraCached.data.notifications) setNotifications(extraCached.data.notifications);
          };

          let liveData: PaiWorkspaceData;
          let fallbackPreviewSimulation = false;

          if (hasValidTeacherCache && cached) {
            const bootKey = `pai_owner_boot_${fbUser.uid}`;
            if (isBootstrappedOwner && fbUser.email && sessionStorage.getItem(bootKey) !== '1') {
              try {
                await ensureOwnerBootstrapped(
                  fbUser.uid,
                  fbUser.email,
                  fbUser.displayName || 'Pak Doni (Guru PAI)'
                );
                try {
                  sessionStorage.setItem(bootKey, '1');
                } catch {
                  // Ignore storage errors
                }
              } catch (bootErr) {
                if (!isSqlUnavailableError(bootErr)) {
                  throw bootErr;
                }
                fallbackPreviewSimulation = isDbNotConfiguredError(bootErr);
              }
            }
            liveData = cached.data;
            workspaceBootCursorMsRef.current = Math.max(0, (cached.savedAtMs || Date.now()) - 5000);
            restoreExtraTeacherCache();
            const tabSyncKey = `pai_backend_sync_${fbUser.uid}`;
            if (!fallbackPreviewSimulation && sessionStorage.getItem(tabSyncKey) !== '1') {
              void Promise.all([
                syncRosterWithBackend(liveData.students, liveData.classes, false, liveData.teachers),
                syncAnswerKeysWithBackend(liveData.uhAnswerKeys),
              ]).then(() => {
                try {
                  sessionStorage.setItem(tabSyncKey, '1');
                } catch {
                  // Ignore
                }
              });
            }
          } else {
            try {
              const bootKey = `pai_owner_boot_${fbUser.uid}`;
              if (isBootstrappedOwner && fbUser.email && sessionStorage.getItem(bootKey) !== '1') {
                await ensureOwnerBootstrapped(
                  fbUser.uid,
                  fbUser.email,
                  fbUser.displayName || 'Pak Doni (Guru PAI)'
                );
                try {
                  sessionStorage.setItem(bootKey, '1');
                } catch {
                  // Ignore storage errors
                }
              }
              liveData = await fetchTeacherWorkspaceFromFirestore(fbUser.uid, {
                includeSecondaryMaintenance: false,
              });
              workspaceBootCursorMsRef.current = Date.now() - 5000;
              resetLazyLoadFlags();
              try {
                sessionStorage.setItem(`pai_backend_sync_${fbUser.uid}`, '1');
              } catch {
                // Ignore
              }
              void Promise.all([
                fetchTeacherNotificationsOnce(fbUser.uid),
                fetchTeacherPendingTahfidzSubmissionsOnce(fbUser.uid),
              ])
                .then(([initialNotifs, pendingSubs]) => {
                  setNotifications(initialNotifs);
                  setTahfidzSubmissions(pendingSubs);
                  saveExtraWorkspaceCache(fbUser.uid, {
                    notifications: initialNotifs,
                    tahfidzSubmissions: pendingSubs,
                  });
                })
                .catch(() => {
                  // Non-fatal background notification load
                });
            } catch (loadErr) {
              if (!isSqlUnavailableError(loadErr)) {
                throw loadErr;
              }
              if (cachedBelongsToTeacher && cached) {
                liveData = cached.data;
                fallbackPreviewSimulation = isDbNotConfiguredError(loadErr);
                workspaceBootCursorMsRef.current = Math.max(0, (cached.savedAtMs || Date.now()) - 5000);
                restoreExtraTeacherCache();
                notify(
                  'info',
                  fallbackPreviewSimulation
                    ? 'Mode pratinjau lokal aktif menggunakan data tersimpan sementara.'
                    : 'Menampilkan data tersimpan sementara sambil menunggu koneksi server.'
                );
              } else if (isDbNotConfiguredError(loadErr)) {
                const seed = createInitialSeedWorkspace(fbUser.uid);
                const ownerDisplayName = fbUser.displayName?.trim() || 'Pak Doni (Guru PAI)';
                liveData = {
                  ...seed,
                  teachers: seed.teachers.map((t, idx) =>
                    idx === 0
                      ? {
                          ...t,
                          uid: fbUser.uid,
                          teacherId: fbUser.uid,
                          email: fbUser.email || t.email,
                          fullName: ownerDisplayName,
                          isOwner: isBootstrappedOwner,
                        }
                      : t
                  ),
                };
                fallbackPreviewSimulation = true;
                workspaceBootCursorMsRef.current = Date.now() - 5000;
                resetLazyLoadFlags();
                notify('info', 'Mode pratinjau lokal aktif untuk melihat antarmuka aplikasi.');
              } else {
                throw loadErr;
              }
            }
          }

          sessionStartedIsoRef.current = new Date().toISOString();
          seenLiveNotifIdsRef.current.clear();

          const storedTeacherProfile = liveData.teachers.find(
            (t) => t.uid === fbUser.uid || t.teacherId === fbUser.uid
          );
          const resolvedDisplayName =
            storedTeacherProfile?.fullName?.trim() ||
            fbUser.displayName?.trim() ||
            fbUser.email ||
            'Guru PAI';
          setPendingGoogleClaim(null);
          setWorkspace(liveData);
          setSession({
            uid: fbUser.uid,
            role: isBootstrappedOwner ? 'OWNER' : 'GURU',
            displayName: resolvedDisplayName,
            email: fbUser.email || '',
            isSimulation: fallbackPreviewSimulation,
            teacherOwnerUid: fbUser.uid,
          });
          setAuthLoading(false);
          return;
        }

        setAuthProgress({
          active: true,
          email: fbUser.email || undefined,
          label: 'Mencocokkan data siswa & kelas...',
        });

        const studentCached = loadWorkspaceCacheWithMeta(fbUser.uid);
        const cachedActiveStudent =
          studentCached && Date.now() - studentCached.savedAtMs < WORKSPACE_CACHE_TTL_MS
            ? studentCached.data.students.find(
                (s) => s.studentUid === fbUser.uid && s.status === 'AKTIF'
              )
            : undefined;

        if (studentCached && cachedActiveStudent) {
          try {
            localStorage.setItem(DEVICE_STUDENT_ACTIVATED_KEY, '1');
          } catch {
            // Ignore storage errors
          }
          workspaceBootCursorMsRef.current = Math.max(0, (studentCached.savedAtMs || Date.now()) - 5000);
          sessionStartedIsoRef.current = new Date().toISOString();
          seenLiveNotifIdsRef.current.clear();
          const extraCached = loadExtraWorkspaceCache(fbUser.uid);
          if (extraCached) {
            if (extraCached.data.seasonalPrograms) setSeasonalPrograms(extraCached.data.seasonalPrograms);
            if (extraCached.data.seasonalJournals) setSeasonalJournals(extraCached.data.seasonalJournals);
            if (extraCached.data.seasonalReports) setSeasonalReports(extraCached.data.seasonalReports);
            if (extraCached.data.attendanceEntries) setAttendanceEntries(extraCached.data.attendanceEntries);
            if (extraCached.data.tahfidzTargets) setTahfidzTargets(extraCached.data.tahfidzTargets);
            if (extraCached.data.tahfidzSubmissions) setTahfidzSubmissions(extraCached.data.tahfidzSubmissions);
            if (extraCached.data.notifications) setBroadcastStudentNotifs(extraCached.data.notifications);
          }
          setPendingGoogleClaim(null);
          setWorkspace(studentCached.data);
          setSession({
            uid: fbUser.uid,
            role: 'SISWA',
            displayName: cachedActiveStudent.fullName,
            email: fbUser.email || cachedActiveStudent.googleEmail,
            studentId: cachedActiveStudent.studentId,
            nis: cachedActiveStudent.nis,
            isSimulation: false,
            teacherOwnerUid:
              cachedActiveStudent.teacherUid ||
              studentCached.data.settings.teacherUid ||
              'sim_owner_pak_doni',
          });
          setAuthLoading(false);

          // Sinkronisasi latar belakang senyap bila cache > 20 detik agar latihan/UH baru langsung muncul
          if (Date.now() - (studentCached.savedAtMs || 0) > 20_000) {
            void fetchStudentWorkspaceFromFirestore(fbUser.uid, undefined, {
              forceClaimCheck: false,
            })
              .then((fresh) => {
                if (fresh?.workspace) {
                  setWorkspace(fresh.workspace);
                  workspaceBootCursorMsRef.current = Date.now() - 5000;
                }
              })
              .catch(() => {
                // Tetap gunakan cache jika jaringan sedang lambat
              });
          }
          return;
        }

        // Student lookup via verified Google token (checks server vault & Firestore)
        const idToken = await fbUser.getIdToken();
        let lookupHint:
          | {
              studentId: string;
              nis: string;
              fullName: string;
              googleEmail?: string;
              classId?: string;
              className?: string;
              gradeLevel?: 'X' | 'XI' | 'XII';
            }
          | undefined;

        try {
          const lookupRes = await fetch('/api/auth/google-student-lookup', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ idToken }),
          });
          const lookupBody = (await lookupRes.json()) as {
            status: string;
            code?: string;
            message?: string;
            data?: {
              linked: boolean;
              needsClaimInFirestore?: boolean;
              student?: {
                studentId: string;
                nis: string;
                fullName: string;
                googleEmail?: string;
                classId?: string;
                className?: string;
                gradeLevel?: 'X' | 'XI' | 'XII';
              };
            };
          };

          if (
            lookupRes.status === 403 &&
            (lookupBody.code === 'ERR_ACCOUNT_INACTIVE' || lookupBody.code === 'ERR_CLASS_CLOSED')
          ) {
            notify('error', lookupBody.message || 'Akun siswa tidak dapat masuk saat ini.');
            setPendingGoogleClaim(null);
            await signOut(auth);
            setAuthLoading(false);
            return;
          }

          if (lookupRes.ok && lookupBody.status === 'ok' && lookupBody.data?.linked && lookupBody.data.student) {
            lookupHint = lookupBody.data.student;
            if (lookupBody.data.needsClaimInFirestore) {
              try {
                await claimStudentGoogleLinkInFirestore(
                  lookupHint.studentId,
                  fbUser.uid,
                  fbUser.email || lookupHint.googleEmail || ''
                );
              } catch {
                // Non-fatal fallback; student workspace loader handles synthetic fallback if needed
              }
            }
          }
        } catch {
          // Proceed to Firestore direct check even if lookup fetch fails temporarily
        }

        let studentLoaded: { student: StudentRecord; workspace: PaiWorkspaceData } | null = null;
        let studentSimulationFallback = false;
        try {
          studentLoaded = await fetchStudentWorkspaceFromFirestore(fbUser.uid, lookupHint);
        } catch (stuErr) {
          if (!isSqlUnavailableError(stuErr)) {
            throw stuErr;
          }
          const staleStudentRec = studentCached?.data.students.find(
            (s) => s.studentUid === fbUser.uid && s.status === 'AKTIF'
          );
          if (studentCached && staleStudentRec) {
            studentLoaded = { student: staleStudentRec, workspace: studentCached.data };
            studentSimulationFallback = isDbNotConfiguredError(stuErr);
            notify('info', 'Menampilkan data tersimpan sementara pada perangkat ini.');
          } else {
            throw stuErr;
          }
        }

        if (studentLoaded) {
          try {
            localStorage.setItem(DEVICE_STUDENT_ACTIVATED_KEY, '1');
          } catch {
            // Ignore storage errors
          }
          const resolvedTeacherUid =
            studentLoaded.student.teacherUid ||
            studentLoaded.workspace.settings.teacherUid ||
            'sim_owner_pak_doni';
          const activeEnr =
            studentLoaded.workspace.enrollments.find(
              (e) => e.semesterId === studentLoaded.workspace.activeSemesterId
            ) || studentLoaded.workspace.enrollments[0];
          workspaceBootCursorMsRef.current = Date.now() - 5000;
          sessionStartedIsoRef.current = new Date().toISOString();
          seenLiveNotifIdsRef.current.clear();
          resetLazyLoadFlags();
          setPendingGoogleClaim(null);
          setWorkspace(studentLoaded.workspace);
          setSession({
            uid: fbUser.uid,
            role: 'SISWA',
            displayName: studentLoaded.student.fullName,
            email: fbUser.email || studentLoaded.student.googleEmail,
            studentId: studentLoaded.student.studentId,
            nis: studentLoaded.student.nis,
            isSimulation: studentSimulationFallback,
            teacherOwnerUid: resolvedTeacherUid,
          });
          if (!studentSimulationFallback) {
            void Promise.all([
              fetchStudentBootExtraDataOnce({
                uid: fbUser.uid,
                teacherUid: resolvedTeacherUid,
              }).catch(() => ({
                seasonalPrograms: [],
                tahfidzTargets: [],
                tahfidzSubmissions: [],
                attendanceEntries: [],
              })),
              fetchStudentBroadcastNotificationsOnce({
                uid: fbUser.uid,
                teacherUid: resolvedTeacherUid,
                classId: activeEnr?.classId || studentLoaded.student.activeClassId,
                gradeLevel: activeEnr?.gradeLevel || studentLoaded.student.activeGradeLevel,
              }),
            ])
              .then(([extraBoot, broadcastNotifs]) => {
                setSeasonalPrograms(extraBoot.seasonalPrograms);
                setTahfidzTargets(extraBoot.tahfidzTargets);
                setTahfidzSubmissions(extraBoot.tahfidzSubmissions);
                setAttendanceEntries(extraBoot.attendanceEntries);
                setBroadcastStudentNotifs(broadcastNotifs);
                saveExtraWorkspaceCache(fbUser.uid, {
                  seasonalPrograms: extraBoot.seasonalPrograms,
                  tahfidzTargets: extraBoot.tahfidzTargets,
                  tahfidzSubmissions: extraBoot.tahfidzSubmissions,
                  attendanceEntries: extraBoot.attendanceEntries,
                  notifications: broadcastNotifs,
                });
              })
              .catch(() => {
                // Non-fatal background student extra boot
              });
          }
        } else {
          // Gmail is verified via Google, prompt student once to bind NIS + NISN
          try {
            localStorage.removeItem(DEVICE_STUDENT_ACTIVATED_KEY);
          } catch {
            // Ignore storage errors
          }
          setPendingGoogleClaim({
            uid: fbUser.uid,
            email: fbUser.email || '',
            displayName: fbUser.displayName || '',
          });
        }
      } catch (err) {
        if (isSqlUnavailableError(err)) {
          console.warn('Koneksi ruang kerja belum tersedia sementara:', err instanceof Error ? err.message : String(err));
          notify(
            'info',
            isDbNotConfiguredError(err)
              ? 'Ruang belajar belum aktif pada mode pratinjau ini.'
              : 'Layanan data sedang sibuk. Silakan coba kembali sebentar lagi.'
          );
          setPendingGoogleClaim(null);
          await signOut(auth);
          return;
        }
        console.error('Gagal memuat ruang kerja Firestore:', err);
        let detail = '';
        if (err instanceof Error && err.message) {
          try {
            const parsed = JSON.parse(err.message) as { error?: string; path?: string };
            if (parsed?.error) {
              detail = ` (${parsed.path ? `${parsed.path}: ` : ''}${parsed.error})`;
            }
          } catch {
            detail = ` (${err.message.slice(0, 120)})`;
          }
        }
        notify(
          'error',
          `Gagal memverifikasi akun Google pada Kelas PAI Digital${detail}. Silakan coba kembali.`
        );
        setPendingGoogleClaim(null);
        await signOut(auth);
      } finally {
        setAuthProgress({ active: false, label: '' });
        setAuthLoading(false);
      }
    });

    return () => unsubscribe();
  }, [notify]);

  const appendAudit = useCallback(
    async (action: string, entityType: string, entityId: string, summary: string) => {
      if (!session) return;
      const logEntry: AuditLogRecord = {
        logId: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        teacherUid: session.teacherOwnerUid,
        actorUid: session.uid,
        actorName: session.displayName,
        action,
        entityType,
        entityId,
        summary,
        traceId: `trc_${Date.now().toString(36)}`,
        createdAtIso: new Date().toISOString(),
      };
      setWorkspace((prev) => ({
        ...prev,
        auditLogs: [logEntry, ...prev.auditLogs],
      }));
      if (!session.isSimulation && (session.role === 'OWNER' || session.role === 'GURU')) {
        try {
          await writeAuditLogToFirestore(logEntry);
        } catch {
          // Non-blocking audit write
        }
      }
    },
    [session]
  );

  // Admin Student Preview Mode (hanya tersedia di TeacherWorkspace untuk Guru Admin / OWNER)
  const handleStartAdminStudentPreview = async (req: AdminStudentPreviewRequest) => {
    const baseSession = teacherPreviewBackup?.session || session;
    const baseWorkspace = teacherPreviewBackup?.workspace || workspace;
    if (!baseSession || baseSession.role !== 'OWNER') return;

    if (req.mode === 'SEED_SCENARIO') {
      const simData = createInitialSeedWorkspace('sim_owner_pak_doni');
      await syncRosterWithBackend(simData.students, simData.classes);
      await syncAnswerKeysWithBackend(simData.uhAnswerKeys);

      const persona = req.seedPersona || 'stu_1001';
      const stu =
        simData.students.find((s) => s.studentId === persona) || simData.students[0];

      setTeacherPreviewBackup({
        session: baseSession,
        workspace: baseWorkspace,
        lastLiveConfig: teacherPreviewBackup?.lastLiveConfig,
      });
      setWorkspace(simData);
      setSession({
        uid: stu.studentId,
        role: 'SISWA',
        displayName: `${stu.fullName} (Uji Skenario)`,
        studentId: stu.studentId,
        nis: stu.nis,
        isSimulation: true,
        teacherOwnerUid: 'sim_owner_pak_doni',
      });
      notify(
        'info',
        'Mode Uji Tampilan Siswa aktif (Skenario Contoh). Perubahan tidak memengaruhi data produksi.'
      );
      return;
    }

    // LIVE_SANDBOX: Pratinjau memakai salinan aman data Guru Admin saat ini (termasuk draf)
    const activeSemId =
      baseWorkspace.activeSemesterId || baseWorkspace.semesters[0]?.semesterId || 'sem_preview';
    const includeDrafts = req.includeDrafts !== false;

    const chosenExisting = req.studentId
      ? baseWorkspace.students.find((s) => s.studentId === req.studentId)
      : undefined;

    const targetGrade = chosenExisting?.activeGradeLevel || req.gradeLevel || 'X';
    const matchingClass =
      (chosenExisting?.activeClassId
        ? baseWorkspace.classes.find((c) => c.classId === chosenExisting.activeClassId)
        : undefined) ||
      baseWorkspace.classes.find(
        (c) => c.semesterId === activeSemId && !c.deletedAtIso && c.gradeLevel === targetGrade
      ) ||
      baseWorkspace.classes.find((c) => c.semesterId === activeSemId && !c.deletedAtIso);

    const previewClassId =
      chosenExisting?.activeClassId || matchingClass?.classId || `cls_preview_${targetGrade}`;
    const previewClassName =
      chosenExisting?.activeClassName ||
      matchingClass?.className ||
      `Kelas ${targetGrade} (Pratinjau)`;

    const previewStudent: StudentRecord = chosenExisting
      ? {
          ...chosenExisting,
          activeClassId: previewClassId,
          activeClassName: previewClassName,
          activeGradeLevel: targetGrade,
          isActivated: true,
        }
      : {
          studentId: 'stu_admin_preview',
          studentUid: 'stu_admin_preview',
          teacherUid: baseSession.teacherOwnerUid,
          nis: '999001',
          nisn: '0000999001',
          fullName: `Siswa Penguji Kelas ${targetGrade}`,
          gender: 'L',
          status: 'AKTIF',
          isActivated: true,
          activeClassId: previewClassId,
          activeClassName: previewClassName,
          activeGradeLevel: targetGrade,
        };

    const previewSemesters =
      baseWorkspace.semesters.length > 0
        ? baseWorkspace.semesters
        : [
            {
              semesterId: activeSemId,
              academicYearId: 'ay_preview',
              academicYearLabel: '2026/2027',
              teacherUid: baseSession.teacherOwnerUid,
              term: 'GANJIL' as const,
              status: 'BERJALAN' as const,
            },
          ];

    const previewMaterials = includeDrafts
      ? baseWorkspace.materials.map((m) => (m.deletedAtIso ? m : { ...m, isPublished: true }))
      : baseWorkspace.materials;

    const previewAssessments = includeDrafts
      ? baseWorkspace.assessments.map((a) => (a.deletedAtIso ? a : { ...a, isPublished: true }))
      : baseWorkspace.assessments;

    const fallbackDueIso = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const nextDeadlines = [...baseWorkspace.deadlines];
    for (const ass of previewAssessments) {
      if (ass.deletedAtIso) continue;
      const hasDl = nextDeadlines.some(
        (d) => d.assessmentId === ass.assessmentId && d.classId === previewClassId
      );
      if (!hasDl) {
        nextDeadlines.push({
          deadlineId: `dl_preview_${ass.assessmentId}_${previewClassId}`,
          assessmentId: ass.assessmentId,
          classId: previewClassId,
          semesterId: ass.semesterId || activeSemId,
          teacherUid: baseSession.teacherOwnerUid,
          dueAtIso: fallbackDueIso,
          scoresPublished: true,
        });
      }
    }

    const hasPreviewEnrollment = baseWorkspace.enrollments.some(
      (e) =>
        e.studentId === previewStudent.studentId &&
        e.semesterId === activeSemId &&
        e.visibilityToStudent
    );
    const nextEnrollments: ClassEnrollmentRecord[] = hasPreviewEnrollment
      ? baseWorkspace.enrollments
      : [
          ...baseWorkspace.enrollments,
          {
            enrollmentId: `enr_preview_${activeSemId}_${previewStudent.studentId}`,
            studentId: previewStudent.studentId,
            studentUid: previewStudent.studentUid,
            teacherUid: baseSession.teacherOwnerUid,
            classId: previewClassId,
            className: previewClassName,
            academicYearId: previewSemesters[0]?.academicYearId || 'ay_preview',
            semesterId: activeSemId,
            gradeLevel: targetGrade,
            status: 'ACTIVE',
            startDateIso: new Date().toISOString(),
            visibilityToStudent: true,
          },
        ];

    const nextStudents = chosenExisting
      ? baseWorkspace.students.map((s) =>
          s.studentId === previewStudent.studentId ? previewStudent : s
        )
      : [previewStudent, ...baseWorkspace.students];

    const sandboxData: PaiWorkspaceData = {
      ...baseWorkspace,
      semesters: previewSemesters,
      activeSemesterId: activeSemId,
      students: nextStudents,
      enrollments: nextEnrollments,
      materials: previewMaterials,
      assessments: previewAssessments,
      deadlines: nextDeadlines,
    };

    await syncAnswerKeysWithBackend(baseWorkspace.uhAnswerKeys);

    setTeacherPreviewBackup({
      session: baseSession,
      workspace: baseWorkspace,
      lastLiveConfig: req,
    });
    setWorkspace(sandboxData);
    setSession({
      uid: previewStudent.studentId,
      role: 'SISWA',
      displayName: `${previewStudent.fullName} (Pratinjau)`,
      studentId: previewStudent.studentId,
      nis: previewStudent.nis,
      isSimulation: true,
      teacherOwnerUid: baseSession.teacherOwnerUid,
    });
    notify(
      'info',
      `Pratinjau Siswa aktif (${previewStudent.fullName}). Perubahan uji coba tidak disimpan ke database.`
    );
  };

  const handleExitStudentPreviewToTeacher = () => {
    if (!teacherPreviewBackup) {
      void handleLogout();
      return;
    }
    const { session: savedSession, workspace: savedWorkspace } = teacherPreviewBackup;
    setWorkspace(savedWorkspace);
    setSession(savedSession);
    setTeacherPreviewBackup(null);
    void syncRosterWithBackend(savedWorkspace.students, savedWorkspace.classes);
    void syncAnswerKeysWithBackend(savedWorkspace.uhAnswerKeys);
    notify('info', 'Kembali ke ruang kerja Guru Admin. Seluruh aktivitas uji coba tidak mengubah data asli.');
  };

  // Student Google Activation & Login Handler
  const handleStudentGoogleAuthenticated = async (payload: {
    studentId: string;
    studentUid: string;
    googleEmail: string;
    nis: string;
    fullName: string;
    classId?: string;
    className?: string;
    gradeLevel?: 'X' | 'XI' | 'XII';
    justActivated?: boolean;
  }) => {
    try {
      localStorage.setItem(DEVICE_STUDENT_ACTIVATED_KEY, '1');
    } catch {
      // Ignore storage errors
    }
    setPendingGoogleClaim(null);
    let resolvedTeacherUid = workspace.settings.teacherUid || 'sim_owner_pak_doni';

    try {
      const loaded = await fetchStudentWorkspaceFromFirestore(
        payload.studentUid,
        {
          studentId: payload.studentId,
          nis: payload.nis,
          fullName: payload.fullName,
          googleEmail: payload.googleEmail,
          classId: payload.classId,
          className: payload.className,
          gradeLevel: payload.gradeLevel,
        },
        { forceClaimCheck: Boolean(payload.justActivated) }
      );
      if (loaded) {
        setWorkspace(loaded.workspace);
        workspaceBootCursorMsRef.current = Date.now() - 5000;
        sessionStartedIsoRef.current = new Date().toISOString();
        seenLiveNotifIdsRef.current.clear();
        resolvedTeacherUid =
          loaded.student.teacherUid ||
          loaded.workspace.settings.teacherUid ||
          resolvedTeacherUid;
        resetLazyLoadFlags();
        const activeEnr =
          loaded.workspace.enrollments.find(
            (e) => e.semesterId === loaded.workspace.activeSemesterId
          ) || loaded.workspace.enrollments[0];
        void Promise.all([
          fetchStudentBootExtraDataOnce({
            uid: payload.studentUid,
            teacherUid: resolvedTeacherUid,
          }),
          fetchStudentBroadcastNotificationsOnce({
            uid: payload.studentUid,
            teacherUid: resolvedTeacherUid,
            classId: activeEnr?.classId || payload.classId || loaded.student.activeClassId,
            gradeLevel:
              activeEnr?.gradeLevel || payload.gradeLevel || loaded.student.activeGradeLevel,
          }),
        ]).then(([extraBoot, broadcastNotifs]) => {
          setSeasonalPrograms(extraBoot.seasonalPrograms);
          setTahfidzTargets(extraBoot.tahfidzTargets);
          setTahfidzSubmissions(extraBoot.tahfidzSubmissions);
          setAttendanceEntries(extraBoot.attendanceEntries);
          setBroadcastStudentNotifs(broadcastNotifs);
          saveExtraWorkspaceCache(payload.studentUid, {
            seasonalPrograms: extraBoot.seasonalPrograms,
            tahfidzTargets: extraBoot.tahfidzTargets,
            tahfidzSubmissions: extraBoot.tahfidzSubmissions,
            attendanceEntries: extraBoot.attendanceEntries,
            notifications: broadcastNotifs,
          });
        });
      } else {
        setWorkspace((prev) => ({
          ...prev,
          students: prev.students.map((s) =>
            s.studentId === payload.studentId || s.nis === payload.nis
              ? {
                  ...s,
                  isActivated: true,
                  studentUid: payload.studentUid,
                  googleEmail: payload.googleEmail,
                }
              : s
          ),
        }));
      }
    } catch {
      setWorkspace((prev) => ({
        ...prev,
        students: prev.students.map((s) =>
          s.studentId === payload.studentId || s.nis === payload.nis
            ? {
                ...s,
                isActivated: true,
                studentUid: payload.studentUid,
                googleEmail: payload.googleEmail,
              }
            : s
        ),
      }));
    }

    setSession({
      uid: payload.studentUid,
      role: 'SISWA',
      displayName: payload.fullName,
      email: payload.googleEmail,
      studentId: payload.studentId,
      nis: payload.nis,
      isSimulation: false,
      teacherOwnerUid: resolvedTeacherUid,
    });

    notify(
      'success',
      payload.justActivated
        ? `Alhamdulillah, akun ${payload.fullName} berhasil ditautkan ke ${payload.googleEmail}!`
        : `Selamat datang kembali, ${payload.fullName}.`
    );
  };

  const handleCancelPendingGoogleClaim = async () => {
    setAuthProgress({ active: false, label: '' });
    setPendingGoogleClaim(null);
    try {
      await signOut(auth);
    } catch {
      // Ignore
    }
  };

  const handleLogout = async () => {
    if (session?.uid) {
      clearWorkspaceCache(session.uid);
    }
    resetLazyLoadFlags();
    setAuthProgress({ active: false, label: '' });
    setPendingGoogleClaim(null);
    setChatRooms([]);
    setNotifications([]);
    setDirectStudentNotifs([]);
    setBroadcastStudentNotifs([]);
    setNotificationReadState(null);
        setNotificationReadStateReady(false);
    setSimulationMessagesByRoom({});
    setSeasonalPrograms([]);
    setSeasonalJournals([]);
    setSeasonalReports([]);
    setAttendanceSessions([]);
    setAttendanceEntries([]);
    setTahfidzTargets([]);
    setTahfidzSubmissions([]);
    try {
      await signOut(auth);
    } catch {
      // Ignore
    }
    setSession(null);
    notify('info', 'Anda telah keluar dari sesi aplikasi.');
  };

  const activeStudentRecord =
    session?.role === 'SISWA'
      ? workspace.students.find(
          (s) => s.studentId === session.studentId || s.nis === session.nis
        )
      : undefined;

  // Gabungkan notifikasi langsung siswa (real-time) dengan pengumuman siaran (on-demand)
  useEffect(() => {
    if (!session || session.isSimulation || session.role !== 'SISWA') return;
    const dedup = new Map<string, NotificationRecord>();
    for (const n of directStudentNotifs) dedup.set(n.notifId, n);
    for (const n of broadcastStudentNotifs) {
      if (!dedup.has(n.notifId)) dedup.set(n.notifId, n);
    }
    setNotifications(
      Array.from(dedup.values()).sort((a, b) =>
        String(b.createdAtIso || '').localeCompare(String(a.createdAtIso || ''))
      )
    );
  }, [session, directStudentNotifs, broadcastStudentNotifs]);

  const syncStudentDomains = useCallback(
    async (domainsInput: RealtimeDomain[], toastLabel?: string) => {
      if (!session || session.isSimulation || session.role !== 'SISWA' || !activeStudentRecord) {
        return;
      }
      const uniqueDomains = Array.from(new Set(domainsInput));
      if (uniqueDomains.length === 0) return;

      const uid = session.uid;
      const teacherUid = session.teacherOwnerUid;
      const domSet = new Set(uniqueDomains);

      try {
        let nextAssessments: AssessmentRecord[] | undefined;
        let nextDeadlines: ClassDeadlineRecord[] | undefined;
        let nextQuestions: UhQuestionRecord[] | undefined;
        let nextChapters: ChapterRecord[] | undefined;
        let nextMaterials: MaterialRecord[] | undefined;
        let nextSubmissions: SubmissionRecord[] | undefined;
        let nextTaskGroups: TaskGroupRecord[] | undefined;
        let nextScores: AssessmentScoreRecord[] | undefined;
        let nextUhAttempts: UhAttemptRecord[] | undefined;
        let nextReportGrades: ReportGradeRecord[] | undefined;
        let nextSettings: SystemSettingRecord | null | undefined;
        let nextSemesters: SemesterRecord[] | undefined;

        const jobs: Array<Promise<void>> = [];

        if (domSet.has('assessments') || domSet.has('deadlines')) {
          jobs.push(
            fetchStudentAssessmentsAndDeadlinesOnce(teacherUid).then((res) => {
              nextAssessments = res.assessments;
              nextDeadlines = res.deadlines;
            })
          );
        }
        if (domSet.has('uhQuestions')) {
          jobs.push(
            fetchStudentUhQuestionsOnce(teacherUid).then((res) => {
              nextQuestions = res;
            })
          );
        }
        if (domSet.has('chapters') || domSet.has('materials')) {
          jobs.push(
            fetchStudentChaptersAndMaterialsOnce(teacherUid).then((res) => {
              nextChapters = res.chapters;
              nextMaterials = res.materials;
            })
          );
        }
        if (domSet.has('submissions') || domSet.has('taskGroups')) {
          jobs.push(
            fetchStudentOwnSubmissionsAndGroupsOnce(uid, teacherUid).then((res) => {
              nextSubmissions = res.submissions;
              nextTaskGroups = res.taskGroups;
            })
          );
        }
        if (domSet.has('scores')) {
          jobs.push(
            fetchStudentOwnScoresOnce(uid).then((res) => {
              nextScores = res;
            })
          );
        }
        if (domSet.has('uhAttempts')) {
          jobs.push(
            fetchStudentOwnUhAttemptsOnce(uid).then((res) => {
              nextUhAttempts = res;
            })
          );
        }
        if (domSet.has('reportGrades')) {
          jobs.push(
            fetchStudentOwnReportGradesOnce(uid).then((res) => {
              nextReportGrades = res;
            })
          );
        }
        if (domSet.has('settings') || domSet.has('semesters')) {
          jobs.push(
            fetchStudentSettingsAndSemestersOnce(teacherUid).then((res) => {
              nextSettings = res.settings;
              nextSemesters = res.semesters;
            })
          );
        }
        if (domSet.has('tahfidzTargets')) {
          jobs.push(
            fetchStudentTahfidzTargetsOnce(teacherUid).then((targets) => {
              setTahfidzTargets(targets);
              saveExtraWorkspaceCache(uid, { tahfidzTargets: targets });
            })
          );
        }
        if (domSet.has('tahfidzSubmissions')) {
          jobs.push(
            fetchStudentTahfidzSubmissionsOnce(uid).then((subs) => {
              setTahfidzSubmissions(subs);
              saveExtraWorkspaceCache(uid, { tahfidzSubmissions: subs });
            })
          );
        }
        if (domSet.has('seasonalPrograms')) {
          jobs.push(
            fetchStudentSeasonalProgramsOnce(teacherUid).then((progs) => {
              setSeasonalPrograms(progs);
              saveExtraWorkspaceCache(uid, { seasonalPrograms: progs });
            })
          );
        }
        if (domSet.has('seasonalReports')) {
          jobs.push(
            fetchStudentSeasonalEntriesOnce(uid).then((entries) => {
              setSeasonalJournals(entries.journals);
              setSeasonalReports(entries.reports);
              saveExtraWorkspaceCache(uid, {
                seasonalJournals: entries.journals,
                seasonalReports: entries.reports,
              });
            })
          );
        }
        if (domSet.has('attendanceEntries')) {
          jobs.push(
            fetchStudentAttendanceEntriesOnce(uid).then((entries) => {
              setAttendanceEntries(entries);
              saveExtraWorkspaceCache(uid, { attendanceEntries: entries });
            })
          );
        }
        if (domSet.has('notifications')) {
          jobs.push(
            fetchStudentBroadcastNotificationsOnce({
              uid,
              teacherUid,
              classId: activeStudentRecord.activeClassId,
              gradeLevel: activeStudentRecord.activeGradeLevel,
            }).then((items) => {
              setBroadcastStudentNotifs(items);
              saveExtraWorkspaceCache(uid, { notifications: items });
            })
          );
        }

        await Promise.all(jobs);

        if (
          nextAssessments !== undefined ||
          nextDeadlines !== undefined ||
          nextQuestions !== undefined ||
          nextChapters !== undefined ||
          nextMaterials !== undefined ||
          nextSubmissions !== undefined ||
          nextTaskGroups !== undefined ||
          nextScores !== undefined ||
          nextUhAttempts !== undefined ||
          nextReportGrades !== undefined ||
          nextSettings !== undefined ||
          nextSemesters !== undefined
        ) {
          setWorkspace((prev) => {
            const runningSem = nextSemesters
              ? pickPrimaryRunningSemester(nextSemesters)
              : undefined;
            const updated: PaiWorkspaceData = {
              ...prev,
              ...(nextAssessments !== undefined ? { assessments: nextAssessments } : {}),
              ...(nextDeadlines !== undefined ? { deadlines: nextDeadlines } : {}),
              ...(nextQuestions !== undefined ? { uhQuestions: nextQuestions } : {}),
              ...(nextChapters !== undefined ? { chapters: nextChapters } : {}),
              ...(nextMaterials !== undefined ? { materials: nextMaterials } : {}),
              ...(nextSubmissions !== undefined ? { submissions: nextSubmissions } : {}),
              ...(nextTaskGroups !== undefined ? { taskGroups: nextTaskGroups } : {}),
              ...(nextScores !== undefined ? { scores: nextScores } : {}),
              ...(nextUhAttempts !== undefined ? { uhAttempts: nextUhAttempts } : {}),
              ...(nextReportGrades !== undefined ? { reportGrades: nextReportGrades } : {}),
              ...(nextSettings ? { settings: nextSettings } : {}),
              ...(nextSemesters !== undefined
                ? {
                    semesters: nextSemesters,
                    activeSemesterId: runningSem?.semesterId || prev.activeSemesterId,
                  }
                : {}),
            };
            saveWorkspaceCache(uid, updated);
            return updated;
          });
        }

        if (toastLabel) {
          notify('info', toastLabel);
        }
      } catch (err) {
        console.warn('syncStudentDomains warning:', err);
      }
    },
    [session, activeStudentRecord, notify]
  );

  // Langganan real-time hemat kuota:
  // - Guru/Owner: Delta onSnapshot (hanya perubahan baru setelah cache/login) saat tab terlihat
  // - Siswa: Direct notifications + EventSource SSE untuk siaran tugas/materi/nilai tanpa polling boros
  useEffect(() => {
    if (!session) {
      setChatRooms([]);
      setNotifications([]);
      setDirectStudentNotifs([]);
      setBroadcastStudentNotifs([]);
      setNotificationReadState(null);
        setNotificationReadStateReady(false);
      setSeasonalPrograms([]);
      setSeasonalJournals([]);
      setSeasonalReports([]);
      setAttendanceSessions([]);
      setAttendanceEntries([]);
      setTahfidzTargets([]);
      setTahfidzSubmissions([]);
      return;
    }

    if (session.isSimulation) {
      if (session.teacherOwnerUid === 'sim_owner_pak_doni') {
        setSeasonalPrograms(workspace.seasonalPrograms || []);
        setSeasonalJournals(workspace.seasonalJournals || []);
        setSeasonalReports(workspace.seasonalReports || []);
        setAttendanceSessions(workspace.attendanceSessions || []);
        setAttendanceEntries(
          session.role === 'SISWA' && activeStudentRecord
            ? (workspace.attendanceEntries || []).filter(
                (e) => e.studentId === activeStudentRecord.studentId
              )
            : workspace.attendanceEntries || []
        );
        setTahfidzTargets(workspace.tahfidzTargets || []);
        setTahfidzSubmissions(
          session.role === 'SISWA' && activeStudentRecord
            ? (workspace.tahfidzSubmissions || []).filter(
                (s) => s.studentId === activeStudentRecord.studentId
              )
            : workspace.tahfidzSubmissions || []
        );
      }
      const sampleRoomId = buildClassDiscussionRoomId(
        activeStudentRecord?.activeClassId || workspace.classes[0]?.classId || 'cls_xe1'
      );
      setChatRooms((prev) =>
        prev.length > 0
          ? prev
          : [
              {
                roomId: sampleRoomId,
                roomType: 'CLASS_DISCUSSION',
                semesterId: workspace.activeSemesterId,
                teacherUid: session.teacherOwnerUid,
                teacherName: 'Pak Doni (Guru PAI)',
                classId:
                  activeStudentRecord?.activeClassId || workspace.classes[0]?.classId || 'cls_xe1',
                className:
                  activeStudentRecord?.activeClassName ||
                  workspace.classes[0]?.className ||
                  'X-E-1',
                teacherUnreadCount: 0,
                studentUnreadCount: 0,
                isLocked: false,
              },
            ]
      );
      return;
    }

    const unsubRead = subscribeNotificationReadState(session.uid, (st) => {
      setNotificationReadState(st);
      setNotificationReadStateReady(true);
    });

    if (session.role === 'OWNER' || session.role === 'GURU') {
      // Fitur chat dinonaktifkan selama ulangan: tidak ada langganan daftar ruang chat
      const unsubRooms = () => undefined;
      const callerEmailLower = (session.email || '').toLowerCase();
      const isBootstrappedOwner =
        session.role === 'OWNER' && callerEmailLower === 'donimursyad90@gmail.com';
      const teacherUid = session.teacherOwnerUid;

      const deltaCursors: Record<string, number> = {
        submissions: workspaceBootCursorMsRef.current,
        uhAttempts: workspaceBootCursorMsRef.current,
        assessmentScores: workspaceBootCursorMsRef.current,
        notifications: workspaceBootCursorMsRef.current,
        tahfidzSubmissions: workspaceBootCursorMsRef.current,
        seasonalReports: workspaceBootCursorMsRef.current,
      };

      let activeDeltaUnsubs: Array<() => void> = [];

      const detachTeacherDeltas = () => {
        activeDeltaUnsubs.forEach((u) => u());
        activeDeltaUnsubs = [];
      };

      const attachTeacherDeltas = () => {
        detachTeacherDeltas();
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;

        activeDeltaUnsubs.push(
          subscribeTeacherCollectionDelta<SubmissionRecord>({
            colName: 'submissions',
            teacherUid,
            isOwner: isBootstrappedOwner,
            sinceMs: Math.max(0, deltaCursors.submissions - 2000),
            onDelta: (items, maxMs) => {
              deltaCursors.submissions = Math.max(deltaCursors.submissions, maxMs);
              setWorkspace((prev) => {
                const map = new Map(prev.submissions.map((s) => [s.submissionId, s]));
                items.forEach((item) => map.set(item.submissionId, item));
                const updated: PaiWorkspaceData = {
                  ...prev,
                  submissions: Array.from(map.values()),
                };
                saveWorkspaceCache(session.uid, updated);
                return updated;
              });
            },
          })
        );

        activeDeltaUnsubs.push(
          subscribeTeacherCollectionDelta<UhAttemptRecord>({
            colName: 'uhAttempts',
            teacherUid,
            isOwner: isBootstrappedOwner,
            sinceMs: Math.max(0, deltaCursors.uhAttempts - 2000),
            onDelta: (items, maxMs) => {
              deltaCursors.uhAttempts = Math.max(deltaCursors.uhAttempts, maxMs);
              setWorkspace((prev) => {
                const map = new Map(prev.uhAttempts.map((a) => [a.attemptId, a]));
                items.forEach((item) => map.set(item.attemptId, item));
                const updated: PaiWorkspaceData = {
                  ...prev,
                  uhAttempts: Array.from(map.values()),
                };
                saveWorkspaceCache(session.uid, updated);
                return updated;
              });
            },
          })
        );

        activeDeltaUnsubs.push(
          subscribeTeacherCollectionDelta<AssessmentScoreRecord>({
            colName: 'assessmentScores',
            teacherUid,
            isOwner: isBootstrappedOwner,
            sinceMs: Math.max(0, deltaCursors.assessmentScores - 2000),
            onDelta: (items, maxMs) => {
              deltaCursors.assessmentScores = Math.max(deltaCursors.assessmentScores, maxMs);
              setWorkspace((prev) => {
                const map = new Map(prev.scores.map((sc) => [sc.scoreId, sc]));
                items.forEach((item) => map.set(item.scoreId, item));
                const updated: PaiWorkspaceData = {
                  ...prev,
                  scores: Array.from(map.values()),
                };
                saveWorkspaceCache(session.uid, updated);
                return updated;
              });
            },
          })
        );

        activeDeltaUnsubs.push(
          subscribeTeacherCollectionDelta<NotificationRecord>({
            colName: 'notifications',
            teacherUid,
            isOwner: isBootstrappedOwner,
            sinceMs: Math.max(0, deltaCursors.notifications - 2000),
            onDelta: (items, maxMs, isInitial) => {
              deltaCursors.notifications = Math.max(deltaCursors.notifications, maxMs);
              const filtered = items.filter(
                (n) => n.senderUid !== teacherUid || n.recipientUid === teacherUid
              );
              if (filtered.length === 0) return;

              setNotifications((prev) => {
                const map = new Map(prev.map((n) => [n.notifId, n]));
                filtered.forEach((n) => map.set(n.notifId, n));
                const next = Array.from(map.values()).sort((a, b) =>
                  String(b.createdAtIso || '').localeCompare(String(a.createdAtIso || ''))
                );
                saveExtraWorkspaceCache(session.uid, { notifications: next });
                return next;
              });

              if (!isInitial) {
                for (const n of filtered) {
                  if (
                    n.senderUid !== session.uid &&
                    !seenLiveNotifIdsRef.current.has(n.notifId) &&
                    n.createdAtIso >= sessionStartedIsoRef.current
                  ) {
                    seenLiveNotifIdsRef.current.add(n.notifId);
                    notify('info', `${n.title}: ${n.body}`);
                  }
                }
              }
            },
          })
        );

        activeDeltaUnsubs.push(
          subscribeTeacherCollectionDelta<TahfidzSubmissionRecord>({
            colName: 'tahfidzSubmissions',
            teacherUid,
            isOwner: isBootstrappedOwner,
            sinceMs: Math.max(0, deltaCursors.tahfidzSubmissions - 2000),
            onDelta: (items, maxMs) => {
              deltaCursors.tahfidzSubmissions = Math.max(deltaCursors.tahfidzSubmissions, maxMs);
              setTahfidzSubmissions((prev) => {
                const map = new Map(prev.map((s) => [s.submissionId, s]));
                items.forEach((item) => map.set(item.submissionId, item));
                const next = Array.from(map.values()).sort((a, b) =>
                  String(b.submittedAtIso || '').localeCompare(String(a.submittedAtIso || ''))
                );
                saveExtraWorkspaceCache(session.uid, { tahfidzSubmissions: next });
                return next;
              });
            },
          })
        );

        activeDeltaUnsubs.push(
          subscribeTeacherCollectionDelta<SeasonalReportSubmissionRecord>({
            colName: 'seasonalReports',
            teacherUid,
            isOwner: isBootstrappedOwner,
            sinceMs: Math.max(0, deltaCursors.seasonalReports - 2000),
            onDelta: (items, maxMs) => {
              deltaCursors.seasonalReports = Math.max(deltaCursors.seasonalReports, maxMs);
              setSeasonalReports((prev) => {
                const map = new Map(prev.map((r) => [r.reportId, r]));
                items.forEach((item) => map.set(item.reportId, item));
                const next = Array.from(map.values()).sort((a, b) =>
                  String(b.submittedAtIso || '').localeCompare(String(a.submittedAtIso || ''))
                );
                saveExtraWorkspaceCache(session.uid, { seasonalReports: next });
                return next;
              });
            },
          })
        );
      };

      const disconnectTeacherSse = connectRealtimeEventStream({
        role: session.role,
        teacherUid,
        initialBootMs: workspaceBootCursorMsRef.current,
        onSyncDomains: () => {
          // Local subscribers react via subscribeRealtimeSignals dispatched inside connectRealtimeEventStream
        },
      });

      attachTeacherDeltas();
      const handleTeacherVisibility = () => {
        if (!isBootstrappedOwner) return;
        if (document.visibilityState === 'hidden') {
          detachTeacherDeltas();
        } else {
          attachTeacherDeltas();
        }
      };
      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', handleTeacherVisibility);
      }

      return () => {
        unsubRooms();
        unsubRead();
        detachTeacherDeltas();
        disconnectTeacherSse();
        if (typeof document !== 'undefined') {
          document.removeEventListener('visibilitychange', handleTeacherVisibility);
        }
      };
    }

    if (session.role === 'SISWA' && activeStudentRecord) {
      // Fitur chat dinonaktifkan selama ulangan: tidak ada langganan daftar ruang chat
      const unsubRooms = () => undefined;
      const unsubDirectNotifs = subscribeStudentDirectNotifications(
        session.uid,
        session.teacherOwnerUid,
        (items) => {
          setDirectStudentNotifs(items);
          const domainsToSync = new Set<RealtimeDomain>();
          for (const n of items) {
            if (
              n.senderUid !== session.uid &&
              !seenLiveNotifIdsRef.current.has(n.notifId) &&
              n.createdAtIso >= sessionStartedIsoRef.current
            ) {
              seenLiveNotifIdsRef.current.add(n.notifId);
              notify('info', `${n.title}: ${n.body}`);
              if (n.category === 'NILAI') {
                domainsToSync.add('scores');
                if (n.targetTab === 'HAFALAN') domainsToSync.add('tahfidzSubmissions');
                else domainsToSync.add('reportGrades');
              } else if (n.category === 'TUGAS') {
                domainsToSync.add('submissions');
              } else if (n.targetTab === 'KEGIATAN_SITUASIONAL') {
                domainsToSync.add('seasonalReports');
              } else if (n.targetTab === 'HAFALAN') {
                domainsToSync.add('tahfidzSubmissions');
              }
            }
          }
          if (domainsToSync.size > 0) {
            void syncStudentDomains(Array.from(domainsToSync));
          }
        }
      );

      const disconnectSse = connectRealtimeEventStream({
        role: 'SISWA',
        teacherUid: session.teacherOwnerUid,
        classId: activeStudentRecord.activeClassId,
        gradeLevel: activeStudentRecord.activeGradeLevel,
        initialBootMs: workspaceBootCursorMsRef.current,
        onSyncDomains: (domains, label) => {
          void syncStudentDomains(domains, label);
        },
      });

      return () => {
        unsubRooms();
        unsubDirectNotifs();
        unsubRead();
        disconnectSse();
      };
    }

    return () => {
      unsubRead();
    };
  }, [
    session?.uid,
    session?.role,
    session?.email,
    session?.isSimulation,
    session?.teacherOwnerUid,
    activeStudentRecord?.activeClassId,
    activeStudentRecord?.activeGradeLevel,
    syncStudentDomains,
    notify,
  ]);

  const handleTeacherMenuActive = useCallback(
    async (menu: TeacherMenuId) => {
      if (!session || session.isSimulation) return;
      if (session.role !== 'OWNER' && session.role !== 'GURU') return;

      const teacherUid = session.teacherOwnerUid;
      const now = Date.now();
      const LAZY_TTL_MS = 3 * 60 * 1000;
      const isStale = (ts?: number) => !ts || now - ts > LAZY_TTL_MS;
      const refs = loadedTeacherModulesRef.current;

      const tasks: Array<Promise<void>> = [];

      const needSeasonal =
        (menu === 'KEGIATAN_SITUASIONAL' ||
          menu === 'SEMESTER_JADWAL' ||
          menu === 'PENGATURAN') &&
        isStale(refs.seasonalAt);
      const needAttendance =
        (menu === 'PRESENSI' || menu === 'SEMESTER_JADWAL' || menu === 'PENGATURAN') &&
        isStale(refs.attendanceAt);
      const needTahfidz =
        (menu === 'HAFALAN' || menu === 'SEMESTER_JADWAL' || menu === 'PENGATURAN') &&
        isStale(refs.tahfidzAt);
      const needTrash =
        (menu === 'SAMPAH' || menu === 'SEMESTER_JADWAL' || menu === 'PENGATURAN') &&
        isStale(refs.trashAt);
      const needAudit = menu === 'AUDIT' && isStale(refs.auditAt);
      const needArchives =
        (menu === 'SEMESTER_JADWAL' || menu === 'PENGATURAN') && isStale(refs.archivesAt);

      if (needSeasonal) {
        refs.seasonalAt = now;
        tasks.push(
          fetchTeacherSeasonalDataOnce(teacherUid).then((res) => {
            setSeasonalPrograms(res.programs);
            setSeasonalJournals(res.journals);
            setSeasonalReports(res.reports);
            saveExtraWorkspaceCache(session.uid, {
              seasonalPrograms: res.programs,
              seasonalJournals: res.journals,
              seasonalReports: res.reports,
            });
          })
        );
      }

      if (needAttendance) {
        refs.attendanceAt = now;
        tasks.push(
          fetchTeacherAttendanceDataOnce(teacherUid).then((res) => {
            setAttendanceSessions(res.sessions);
            setAttendanceEntries(res.entries);
            saveExtraWorkspaceCache(session.uid, {
              attendanceSessions: res.sessions,
              attendanceEntries: res.entries,
            });
          })
        );
      }

      if (needTahfidz) {
        refs.tahfidzAt = now;
        tasks.push(
          fetchTeacherTahfidzDataOnce(teacherUid).then((res) => {
            setTahfidzTargets(res.targets);
            setTahfidzSubmissions(res.submissions);
            saveExtraWorkspaceCache(session.uid, {
              tahfidzTargets: res.targets,
              tahfidzSubmissions: res.submissions,
            });
          })
        );
      }

      if (needTrash) {
        refs.trashAt = now;
        tasks.push(
          fetchTeacherTrashItemsOnce(teacherUid).then((trashItems) => {
            setWorkspace((prev) => {
              const updated = { ...prev, trashItems };
              saveWorkspaceCache(session.uid, updated);
              return updated;
            });
          })
        );
      }

      if (needAudit) {
        refs.auditAt = now;
        tasks.push(
          fetchTeacherAuditLogsOnce(teacherUid).then((auditLogs) => {
            setWorkspace((prev) => {
              const updated = { ...prev, auditLogs };
              saveWorkspaceCache(session.uid, updated);
              return updated;
            });
          })
        );
      }

      if (needArchives) {
        refs.archivesAt = now;
        tasks.push(
          fetchTeacherArchivesOnce(teacherUid).then((archives) => {
            setWorkspace((prev) => {
              const updated = { ...prev, archives };
              saveWorkspaceCache(session.uid, updated);
              return updated;
            });
          })
        );
      }

      if (tasks.length > 0) {
        await Promise.all(tasks);
      }
    },
    [session]
  );

  const handleStudentTabActive = useCallback(
    async (tab: StudentTabId) => {
      if (!session || session.isSimulation || session.role !== 'SISWA') return;
      if (tab !== 'KEGIATAN_SITUASIONAL') return;
      if (seasonalPrograms.length === 0) return;

      const now = Date.now();
      if (loadedStudentSeasonalAtRef.current && now - loadedStudentSeasonalAtRef.current < 3 * 60 * 1000) {
        return;
      }
      loadedStudentSeasonalAtRef.current = now;
      const entries = await fetchStudentSeasonalEntriesOnce(session.uid);
      setSeasonalJournals(entries.journals);
      setSeasonalReports(entries.reports);
      saveExtraWorkspaceCache(session.uid, {
        seasonalJournals: entries.journals,
        seasonalReports: entries.reports,
      });
    },
    [session, seasonalPrograms.length]
  );

  const handleRefreshNotifications = useCallback(() => {
    if (!session || session.isSimulation) return;
    const now = Date.now();
    if (now - lastNotifRefreshAtRef.current < 45_000) return;
    lastNotifRefreshAtRef.current = now;

    if (session.role === 'OWNER' || session.role === 'GURU') {
      void fetchTeacherNotificationsOnce(session.teacherOwnerUid).then((items) => {
        setNotifications(items);
        saveExtraWorkspaceCache(session.uid, { notifications: items });
      });
      return;
    }

    if (session.role === 'SISWA' && activeStudentRecord) {
      void fetchStudentBroadcastNotificationsOnce({
        uid: session.uid,
        teacherUid: session.teacherOwnerUid,
        classId: activeStudentRecord.activeClassId,
        gradeLevel: activeStudentRecord.activeGradeLevel,
      }).then((items) => {
        setBroadcastStudentNotifs(items);
        saveExtraWorkspaceCache(session.uid, { notifications: items });
      });
    }
  }, [session, activeStudentRecord]);

  const handleRefreshWorkspace = useCallback(async () => {
    if (!session || session.isSimulation || refreshingWorkspace) return;
    setRefreshingWorkspace(true);
    try {
      resetLazyLoadFlags();
      if (session.role === 'OWNER' || session.role === 'GURU') {
        const [freshWorkspace, freshNotifs, pendingSubs] = await Promise.all([
          fetchTeacherWorkspaceFromFirestore(session.teacherOwnerUid, {
            includeSecondaryMaintenance: false,
          }),
          fetchTeacherNotificationsOnce(session.teacherOwnerUid),
          fetchTeacherPendingTahfidzSubmissionsOnce(session.teacherOwnerUid),
        ]);
        setWorkspace(freshWorkspace);
        workspaceBootCursorMsRef.current = Date.now() - 5000;
        setNotifications(freshNotifs);
        setTahfidzSubmissions(pendingSubs);
        saveExtraWorkspaceCache(session.uid, {
          notifications: freshNotifs,
          tahfidzSubmissions: pendingSubs,
        });
        notify('success', 'Data terbaru berhasil dimuat dari server.');
        return;
      }

      if (session.role === 'SISWA') {
        const studentLoaded = await fetchStudentWorkspaceFromFirestore(session.uid, undefined, {
          forceClaimCheck: false,
        });
        if (studentLoaded) {
          const resolvedTeacherUid =
            studentLoaded.student.teacherUid ||
            studentLoaded.workspace.settings.teacherUid ||
            session.teacherOwnerUid;
          const activeEnr =
            studentLoaded.workspace.enrollments.find(
              (e) => e.semesterId === studentLoaded.workspace.activeSemesterId
            ) || studentLoaded.workspace.enrollments[0];
          const [extraBoot, broadcastNotifs] = await Promise.all([
            fetchStudentBootExtraDataOnce({
              uid: session.uid,
              teacherUid: resolvedTeacherUid,
            }),
            fetchStudentBroadcastNotificationsOnce({
              uid: session.uid,
              teacherUid: resolvedTeacherUid,
              classId: activeEnr?.classId || studentLoaded.student.activeClassId,
              gradeLevel: activeEnr?.gradeLevel || studentLoaded.student.activeGradeLevel,
            }),
          ]);
          setWorkspace(studentLoaded.workspace);
          workspaceBootCursorMsRef.current = Date.now() - 5000;
          setSeasonalPrograms(extraBoot.seasonalPrograms);
          setTahfidzTargets(extraBoot.tahfidzTargets);
          setTahfidzSubmissions(extraBoot.tahfidzSubmissions);
          setAttendanceEntries(extraBoot.attendanceEntries);
          setBroadcastStudentNotifs(broadcastNotifs);
          saveExtraWorkspaceCache(session.uid, {
            seasonalPrograms: extraBoot.seasonalPrograms,
            tahfidzTargets: extraBoot.tahfidzTargets,
            tahfidzSubmissions: extraBoot.tahfidzSubmissions,
            attendanceEntries: extraBoot.attendanceEntries,
            notifications: broadcastNotifs,
          });
          notify('success', 'Data terbaru berhasil dimuat dari server.');
        }
      }
    } catch {
      notify('error', 'Gagal menyegarkan data dari server. Periksa koneksi internet Anda.');
    } finally {
      setRefreshingWorkspace(false);
    }
  }, [session, refreshingWorkspace, resetLazyLoadFlags, notify]);

  const emitRealtimeNotification = useCallback(
    (input: {
      recipientScope: NotificationScope;
      recipientUid?: string;
      classId?: string;
      gradeLevel?: GradeLevel;
      includeTeacherUid?: string;
      category: NotificationCategory;
      title: string;
      body: string;
      targetTab?: string;
      targetRefId?: string;
    }) => {
      if (!session) return;
      const nowIso = new Date().toISOString();
      const notif: NotificationRecord = {
        notifId: `ntf_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        teacherUid: session.teacherOwnerUid,
        recipientScope: input.recipientScope,
        ...(input.recipientUid ? { recipientUid: input.recipientUid } : {}),
        ...(input.classId ? { classId: input.classId } : {}),
        ...(input.recipientScope === 'GRADE' && input.gradeLevel
          ? { gradeLevel: input.gradeLevel }
          : {}),
        category: input.category,
        title: input.title.trim().slice(0, 140),
        body: input.body.trim().slice(0, 500),
        senderUid: session.uid,
        senderName: session.displayName.trim().slice(0, 120) || 'Pengguna',
        ...(input.targetTab ? { targetTab: input.targetTab } : {}),
        ...(input.targetRefId ? { targetRefId: input.targetRefId } : {}),
        isRead: false,
        createdAtIso: nowIso,
      };

      if (session.isSimulation) {
        setNotifications((prev) => [notif, ...prev].slice(0, 50));
        return;
      }

      void createNotificationInFirestore(notif);
      void dispatchWebPushNotification({
        recipientScope: input.recipientScope,
        recipientUid: input.recipientUid,
        classId: input.classId,
        gradeLevel: input.gradeLevel,
        includeTeacherUid: input.includeTeacherUid,
        title: notif.title,
        body: notif.body,
        url: '/',
        tag: `${notif.category}_${notif.targetRefId || notif.notifId}`,
      });
    },
    [session]
  );

  const handleSendChatMessage = useCallback(
    async (room: ChatRoomRecord, rawBody: string) => {
      if (!session) return;
      const body = rawBody.trim().slice(0, 1500);
      if (!body) return;
      const nowIso = new Date().toISOString();
      const activeTeacher = workspace.teachers.find(
        (t) => t.uid === session.uid || t.teacherId === session.uid
      );
      const senderPhotoFileId =
        session.role === 'SISWA' ? activeStudentRecord?.photoFileId : activeTeacher?.photoFileId;

      const msg: ChatMessageRecord = {
        messageId: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        roomId: room.roomId,
        roomType: room.roomType,
        semesterId: room.semesterId || workspace.activeSemesterId,
        teacherUid: room.teacherUid || session.teacherOwnerUid,
        classId: room.classId,
        ...(room.roomType === 'PRIVATE_TEACHER_STUDENT' && room.studentUid
          ? { targetStudentUid: room.studentUid }
          : {}),
        senderUid: session.uid,
        senderRole: session.role,
        senderName: session.displayName.slice(0, 120),
        ...(senderPhotoFileId ? { senderPhotoFileId } : {}),
        body,
        createdAtIso: nowIso,
      };

      if (session.isSimulation) {
        setSimulationMessagesByRoom((prev) => ({
          ...prev,
          [room.roomId]: [...(prev[room.roomId] || []), msg],
        }));
        const isFromStudent = session.role === 'SISWA';
        setChatRooms((prev) => {
          const exists = prev.some((r) => r.roomId === room.roomId);
          const updatedRoom: ChatRoomRecord = {
            ...room,
            lastMessageText: body.slice(0, 300),
            lastMessageSenderUid: session.uid,
            lastMessageSenderName: session.displayName,
            lastMessageAtIso: nowIso,
            teacherUnreadCount: isFromStudent ? (room.teacherUnreadCount || 0) + 1 : 0,
            studentUnreadCount: isFromStudent ? 0 : (room.studentUnreadCount || 0) + 1,
          };
          return exists
            ? prev.map((r) => (r.roomId === room.roomId ? updatedRoom : r))
            : [updatedRoom, ...prev];
        });
        return;
      }

      await sendChatMessageToFirestore({ roomSeed: room, message: msg });

      if (room.roomType === 'PRIVATE_TEACHER_STUDENT') {
        const targetUid = session.role === 'SISWA' ? room.teacherUid : room.studentUid;
        if (targetUid && targetUid !== session.uid) {
          emitRealtimeNotification({
            recipientScope: 'USER',
            recipientUid: targetUid,
            classId: room.classId,
            category: 'CHAT_PRIVAT',
            title: `Pesan Baru dari ${session.displayName}`,
            body: body.slice(0, 160),
            targetTab: 'CHAT',
            targetRefId: room.roomId,
          });
        }
      } else {
        emitRealtimeNotification({
          recipientScope: 'CLASS',
          classId: room.classId,
          includeTeacherUid: room.teacherUid,
          category: 'CHAT_KELAS',
          title: `Diskusi Kelas ${room.className}`,
          body: `${session.displayName}: ${body.slice(0, 140)}`,
          targetTab: 'CHAT',
          targetRefId: room.roomId,
        });
      }
    },
    [session, workspace.teachers, workspace.activeSemesterId, activeStudentRecord, emitRealtimeNotification]
  );

  const handleMarkChatRoomRead = useCallback(
    async (roomId: string) => {
      if (!session) return;
      setChatRooms((prev) =>
        prev.map((r) =>
          r.roomId === roomId
            ? {
                ...r,
                teacherUnreadCount: session.role === 'SISWA' ? r.teacherUnreadCount : 0,
                studentUnreadCount: session.role === 'SISWA' ? 0 : r.studentUnreadCount,
              }
            : r
        )
      );
      if (!session.isSimulation) {
        await markChatRoomAsReadInFirestore(roomId, session.role);
      }
    },
    [session]
  );

  const handleToggleChatRoomLock = useCallback(
    async (room: ChatRoomRecord, nextLocked: boolean) => {
      if (!session) return;
      setChatRooms((prev) => {
        const exists = prev.some((r) => r.roomId === room.roomId);
        const updated = { ...room, isLocked: nextLocked };
        return exists
          ? prev.map((r) => (r.roomId === room.roomId ? updated : r))
          : [updated, ...prev];
      });
      if (!session.isSimulation) {
        await toggleChatRoomLockInFirestore(room, nextLocked);
      }
      notify(
        'info',
        nextLocked
          ? `Diskusi Kelas ${room.className} dikunci sementara (hanya-baca).`
          : `Diskusi Kelas ${room.className} dibuka kembali.`
      );
    },
    [session, notify]
  );

  const handleMarkAllNotificationsRead = useCallback(
    async (notifIds: string[], directUserNotifIds: string[]) => {
      if (!session) return;
      const nowIso = new Date().toISOString();
      const mergedIds = Array.from(
        new Set([...(notificationReadState?.readNotifIds || []), ...notifIds])
      ).slice(-100);
      setNotificationReadState({
        uid: session.uid,
        lastReadAtIso: nowIso,
        readNotifIds: mergedIds,
      });
      if (directUserNotifIds.length > 0) {
        const markSet = new Set(directUserNotifIds);
        setNotifications((prev) =>
          prev.map((n) => (markSet.has(n.notifId) ? { ...n, isRead: true } : n))
        );
      }
      if (!session.isSimulation) {
        await upsertNotificationReadStateInFirestore(session.uid, mergedIds, directUserNotifIds, true);
      }
    },
    [session, notificationReadState]
  );

  const handleMarkSingleNotificationRead = useCallback(
    async (notif: NotificationRecord) => {
      if (!session) return;
      const mergedIds = Array.from(
        new Set([...(notificationReadState?.readNotifIds || []), notif.notifId])
      ).slice(-100);
      setNotificationReadState((prev) => ({
        uid: session.uid,
        lastReadAtIso: prev?.lastReadAtIso,
        readNotifIds: mergedIds,
      }));
      if (notif.recipientScope === 'USER') {
        setNotifications((prev) =>
          prev.map((n) => (n.notifId === notif.notifId ? { ...n, isRead: true } : n))
        );
      }
      if (!session.isSimulation) {
        await upsertNotificationReadStateInFirestore(
          session.uid,
          mergedIds,
          notif.recipientScope === 'USER' ? [notif.notifId] : undefined
        );
      }
    },
    [session, notificationReadState]
  );

  const handleSendAnnouncement = useCallback(
    async (input: {
      recipientScope: 'ALL_STUDENTS' | 'GRADE' | 'CLASS';
      classId?: string;
      gradeLevel?: GradeLevel;
      title: string;
      body: string;
    }) => {
      emitRealtimeNotification({
        recipientScope: input.recipientScope,
        classId: input.classId,
        gradeLevel: input.gradeLevel,
        category: 'PENGUMUMAN',
        title: input.title,
        body: input.body,
        targetTab: 'BERANDA',
      });
      if (!session?.isSimulation && session?.teacherOwnerUid) {
        void emitRealtimeSyncSignal({
          teacherUid: session.teacherOwnerUid,
          scope: input.recipientScope,
          classId: input.classId,
          gradeLevel: input.gradeLevel,
          domains: ['notifications'],
          label: `${input.title}: ${input.body}`.slice(0, 120),
        });
      }
    },
    [emitRealtimeNotification, session]
  );

  // ============================================================================
  // Gelombang C Handlers: Menu Situasional (Jurnal & Laporan Non-Rapor)
  // ============================================================================
  const handleSaveSeasonalProgram = useCallback(
    async (program: SeasonalProgramRecord) => {
      if (!session) return;
      const prevProg = seasonalPrograms.find((p) => p.programId === program.programId);
      setSeasonalPrograms((prev) => {
        const exists = prev.some((p) => p.programId === program.programId);
        const next = exists
          ? prev.map((p) => (p.programId === program.programId ? program : p))
          : [program, ...prev];
        if (!session.isSimulation) {
          saveExtraWorkspaceCache(session.uid, { seasonalPrograms: next });
        }
        return next;
      });
      if (!session.isSimulation) {
        await saveSeasonalProgramToFirestore(program);
      }
      if (program.isVisibleToStudents && (!prevProg || !prevProg.isVisibleToStudents)) {
        emitRealtimeNotification({
          recipientScope: 'ALL_STUDENTS',
          category: 'PENGUMUMAN',
          title: `Kegiatan Baru: ${program.title}`,
          body:
            (program.subtitle || '').replace(/\s*\((?:Rekap\s+)?Non-Rapor\)/gi, '') ||
            'Jurnal harian dan laporan kegiatan kini sudah dibuka.',
          targetTab: 'KEGIATAN_SITUASIONAL',
          targetRefId: program.programId,
        });
      }
      if (!session.isSimulation) {
        void emitRealtimeSyncSignal({
          teacherUid: session.teacherOwnerUid,
          scope: 'ALL_STUDENTS',
          domains: program.isVisibleToStudents
            ? ['seasonalPrograms', 'notifications']
            : ['seasonalPrograms'],
          ...(program.isVisibleToStudents && (!prevProg || !prevProg.isVisibleToStudents)
            ? { label: `Kegiatan Baru: ${program.title}` }
            : {}),
        });
      }
      notify('success', `Kegiatan "${program.title}" berhasil disimpan.`);
    },
    [session, seasonalPrograms, emitRealtimeNotification, notify]
  );

  const handleDeleteSeasonalProgram = useCallback(
    async (program: SeasonalProgramRecord) => {
      if (!session) return;
      const deletedProg: SeasonalProgramRecord = {
        ...program,
        isVisibleToStudents: false,
        deletedAtIso: new Date().toISOString(),
      };
      setSeasonalPrograms((prev) => {
        const next = prev.filter((p) => p.programId !== program.programId);
        if (!session.isSimulation) {
          saveExtraWorkspaceCache(session.uid, { seasonalPrograms: next });
        }
        return next;
      });
      if (!session.isSimulation) {
        await saveSeasonalProgramToFirestore(deletedProg);
        void emitRealtimeSyncSignal({
          teacherUid: session.teacherOwnerUid,
          scope: 'ALL_STUDENTS',
          domains: ['seasonalPrograms'],
        });
      }
      notify('info', `Kegiatan "${program.title}" dihapus dari menu aktif.`);
    },
    [session, notify]
  );

  const handleSaveSeasonalJournal = useCallback(
    async (entry: SeasonalJournalEntryRecord) => {
      if (!session) return;
      setSeasonalJournals((prev) => {
        const exists = prev.some((j) => j.entryId === entry.entryId);
        const next = exists
          ? prev.map((j) => (j.entryId === entry.entryId ? entry : j))
          : [entry, ...prev];
        if (!session.isSimulation) {
          saveExtraWorkspaceCache(session.uid, { seasonalJournals: next });
        }
        return next;
      });
      if (!session.isSimulation) {
        await saveSeasonalJournalToFirestore(entry);
      }
      notify('success', `Jurnal harian tanggal ${entry.dateKey} berhasil disimpan.`);
    },
    [session, notify]
  );

  const handleSubmitSeasonalReport = useCallback(
    async (
      report: SeasonalReportSubmissionRecord,
      isNew: boolean,
      uploadedFile?: StoredFileRecord
    ) => {
      if (!session) return;
      setSeasonalReports((prev) => {
        const exists = prev.some((r) => r.reportId === report.reportId);
        const next = exists
          ? prev.map((r) => (r.reportId === report.reportId ? report : r))
          : [report, ...prev];
        if (!session.isSimulation) {
          saveExtraWorkspaceCache(session.uid, { seasonalReports: next });
        }
        return next;
      });
      if (uploadedFile) {
        setWorkspace((prev) => ({
          ...prev,
          files: [...prev.files, uploadedFile],
        }));
      }
      if (!session.isSimulation) {
        if (uploadedFile) {
          try {
            await createFirestoreDoc('files', uploadedFile.fileId, { ...uploadedFile });
          } catch (err) {
            console.warn('Catatan metadata file laporan situasional:', err);
          }
        }
        await saveSeasonalReportToFirestore(report, isNew);
      }
      emitRealtimeNotification({
        recipientScope: 'USER',
        recipientUid: report.teacherUid || session.teacherOwnerUid,
        classId: report.classId,
        category: 'TUGAS',
        title: 'Laporan Kegiatan Situasional',
        body: `${report.studentName} mengirim "${report.promptTitle}".`,
        targetTab: 'KEGIATAN_SITUASIONAL',
        targetRefId: report.reportId,
      });
      if (!session.isSimulation) {
        void emitRealtimeSyncSignal({
          teacherUid: report.teacherUid || session.teacherOwnerUid,
          scope: 'TEACHER',
          domains: ['seasonalReports', 'notifications'],
        });
      }
      notify('success', 'Alhamdulillah, laporan kegiatan Anda berhasil dikirim.');
    },
    [session, emitRealtimeNotification, notify]
  );

  const handleReviewSeasonalReport = useCallback(
    async (
      reportId: string,
      reviewStatus: SeasonalReportReviewStatus,
      teacherNote: string
    ) => {
      if (!session) return;
      const target = seasonalReports.find((r) => r.reportId === reportId);
      setSeasonalReports((prev) => {
        const next = prev.map((r) =>
          r.reportId === reportId ? { ...r, reviewStatus, teacherNote } : r
        );
        if (!session.isSimulation) {
          saveExtraWorkspaceCache(session.uid, { seasonalReports: next });
        }
        return next;
      });
      if (!session.isSimulation) {
        await reviewSeasonalReportInFirestore(reportId, reviewStatus, teacherNote);
      }
      if (target?.studentUid) {
        emitRealtimeNotification({
          recipientScope: 'USER',
          recipientUid: target.studentUid,
          classId: target.classId,
          category: 'PENGUMUMAN',
          title: `Pemeriksaan Laporan: ${target.promptTitle}`,
          body:
            reviewStatus === 'DITERIMA'
              ? 'Laporan kegiatan Anda telah diterima Guru PAI.'
              : 'Guru PAI meminta Anda melengkapi laporan kegiatan.',
          targetTab: 'KEGIATAN_SITUASIONAL',
          targetRefId: reportId,
        });
        if (!session.isSimulation) {
          void emitRealtimeSyncSignal({
            teacherUid: session.teacherOwnerUid,
            scope: 'USER',
            targetUid: target.studentUid,
            domains: ['seasonalReports', 'notifications'],
          });
        }
      }
      notify('success', 'Hasil pemeriksaan laporan berhasil disimpan.');
    },
    [session, seasonalReports, emitRealtimeNotification, notify]
  );

  // Handlers Presensi Pertemuan & Jurnal Mengajar KBM PAI (Gelombang D)
  const handleSaveAttendanceSession = useCallback(
    async (sessionRecord: AttendanceSessionRecord, entries: AttendanceEntryRecord[]) => {
      if (!session) return;
      const existingEntryIdSet = new Set(attendanceEntries.map((e) => e.entryId));
      const nextEntriesMap = new Map(entries.map((e) => [e.entryId, e]));

      setAttendanceSessions((prev) => {
        const next = [
          ...prev.filter((s) => s.sessionId !== sessionRecord.sessionId),
          sessionRecord,
        ];
        if (!session.isSimulation) {
          saveExtraWorkspaceCache(session.uid, { attendanceSessions: next });
        }
        return next;
      });
      setAttendanceEntries((prev) => {
        const next = [
          ...prev.filter((e) => !nextEntriesMap.has(e.entryId)),
          ...entries,
        ];
        if (!session.isSimulation) {
          saveExtraWorkspaceCache(session.uid, { attendanceEntries: next });
        }
        return next;
      });

      if (!session.isSimulation) {
        await saveAttendanceBatchToFirestore(sessionRecord, entries, existingEntryIdSet);
        void emitRealtimeSyncSignal({
          teacherUid: session.teacherOwnerUid,
          scope: 'CLASS',
          classId: sessionRecord.classId,
          domains: ['attendanceEntries'],
        });
        void appendAudit(
          'SAVE_ATTENDANCE_SESSION',
          'attendanceSessions',
          sessionRecord.sessionId,
          `Presensi KBM ${sessionRecord.className} Pertemuan #${sessionRecord.meetingNumber} (${sessionRecord.dateKey})`
        );
      }
      notify(
        'success',
        `Presensi Pertemuan #${sessionRecord.meetingNumber} (${sessionRecord.className}) berhasil disimpan.`
      );
    },
    [session, attendanceEntries, appendAudit, notify]
  );

  const handleDeleteAttendanceSession = useCallback(
    async (sessionRecord: AttendanceSessionRecord, entryIds: string[]) => {
      if (!session) return;
      const removeSet = new Set(entryIds);
      setAttendanceSessions((prev) => {
        const next = prev.filter((s) => s.sessionId !== sessionRecord.sessionId);
        if (!session.isSimulation) {
          saveExtraWorkspaceCache(session.uid, { attendanceSessions: next });
        }
        return next;
      });
      setAttendanceEntries((prev) => {
        const next = prev.filter(
          (e) => e.sessionId !== sessionRecord.sessionId && !removeSet.has(e.entryId)
        );
        if (!session.isSimulation) {
          saveExtraWorkspaceCache(session.uid, { attendanceEntries: next });
        }
        return next;
      });
      if (!session.isSimulation) {
        await deleteAttendanceSessionFromFirestore(sessionRecord.sessionId, entryIds);
        void emitRealtimeSyncSignal({
          teacherUid: session.teacherOwnerUid,
          scope: 'CLASS',
          classId: sessionRecord.classId,
          domains: ['attendanceEntries'],
        });
      }
      notify(
        'info',
        `Catatan Pertemuan #${sessionRecord.meetingNumber} (${sessionRecord.className}) telah dihapus.`
      );
    },
    [session, notify]
  );

  // Handlers Gelombang E: Setoran Hafalan Qur'an per Jenjang -> Masuk Komponen Tugas Praktik
  const handleSaveTahfidzTarget = useCallback(
    async (target: TahfidzTargetRecord) => {
      if (!session) return;
      const prevTarget = tahfidzTargets.find((t) => t.targetId === target.targetId);
      setTahfidzTargets((prev) => {
        const exists = prev.some((t) => t.targetId === target.targetId);
        const next = exists
          ? prev.map((t) => (t.targetId === target.targetId ? target : t))
          : [...prev, target];
        if (!session.isSimulation) {
          saveExtraWorkspaceCache(session.uid, { tahfidzTargets: next });
        }
        return next;
      });

      const nowIso = new Date().toISOString();
      const grades: GradeLevel[] = ['X', 'XI', 'XII'];
      const toCreate: AssessmentRecord[] = [];
      const toUpdate: AssessmentRecord[] = [];
      const syncedMap = new Map<string, AssessmentRecord>();

      for (const grade of grades) {
        const assId = `ass_thf_${target.targetId}_${grade}`;
        const existingAss = workspace.assessments.find((a) => a.assessmentId === assId);
        const isTargeted = target.targetGrades.includes(grade) && !target.deletedAtIso;

        if (!isTargeted && !existingAss) continue;

        const nextAss: AssessmentRecord = {
          assessmentId: assId,
          semesterId: target.semesterId || workspace.activeSemesterId,
          teacherUid: target.teacherUid || session.teacherOwnerUid,
          gradeLevel: grade,
          type: 'TUGAS',
          title: `[Praktik Hafalan] ${target.surahTitle}`.slice(0, 180),
          instructions: (target.instructions || '').slice(0, 5000),
          acceptsFile: false,
          acceptsLink: false,
          latePenaltyPerDay: 0,
          maxLatePenalty: 0,
          uhMethod: 'NONE',
          durationMinutes: 0,
          shuffleQuestions: false,
          autoRemedialEnabled: false,
          remedialWindowDays: 0,
          isPublished: Boolean(isTargeted && target.isVisibleToStudents),
          deletedAtIso: isTargeted ? '' : nowIso,
        };
        syncedMap.set(assId, nextAss);
        if (existingAss) {
          toUpdate.push(nextAss);
        } else {
          toCreate.push(nextAss);
        }
      }

      if (syncedMap.size > 0) {
        setWorkspace((prev) => ({
          ...prev,
          assessments: [
            ...prev.assessments.filter((a) => !syncedMap.has(a.assessmentId)),
            ...Array.from(syncedMap.values()),
          ],
        }));
      }

      if (!session.isSimulation) {
        await saveTahfidzTargetToFirestore(target);
        for (const ass of toCreate) {
          await createFirestoreDoc('assessments', ass.assessmentId, { ...ass });
        }
        for (const ass of toUpdate) {
          await updateFirestoreDocFields('assessments', ass.assessmentId, {
            title: ass.title,
            instructions: ass.instructions || '',
            isPublished: ass.isPublished,
            deletedAtIso: ass.deletedAtIso || '',
          });
        }
        void appendAudit(
          prevTarget ? 'UPDATE_TAHFIDZ_TARGET' : 'CREATE_TAHFIDZ_TARGET',
          'tahfidzTargets',
          target.targetId,
          `Target Hafalan "${target.surahTitle}" (Jenjang ${target.targetGrades.join(', ')})`
        );
      }

      if (target.isVisibleToStudents && (!prevTarget || !prevTarget.isVisibleToStudents)) {
        for (const g of target.targetGrades) {
          emitRealtimeNotification({
            recipientScope: 'GRADE',
            gradeLevel: g,
            category: 'TUGAS',
            title: `${target.menuTitle || 'Setoran Hafalan'} Kelas ${g}`,
            body: target.surahTitle,
            targetTab: 'HAFALAN',
            targetRefId: target.targetId,
          });
        }
      }
      if (!session.isSimulation) {
        void emitRealtimeSyncSignal({
          teacherUid: session.teacherOwnerUid,
          scope: 'ALL_STUDENTS',
          domains: target.isVisibleToStudents
            ? ['tahfidzTargets', 'assessments', 'notifications']
            : ['tahfidzTargets', 'assessments'],
          ...(target.isVisibleToStudents && (!prevTarget || !prevTarget.isVisibleToStudents)
            ? { label: `Target Hafalan Baru: ${target.surahTitle}` }
            : {}),
        });
      }
      notify('success', `Target hafalan "${target.surahTitle}" berhasil disimpan.`);
    },
    [session, tahfidzTargets, workspace.assessments, workspace.activeSemesterId, appendAudit, emitRealtimeNotification, notify]
  );

  const handleDeleteTahfidzTarget = useCallback(
    async (target: TahfidzTargetRecord) => {
      if (!session) return;
      const nowIso = new Date().toISOString();
      setTahfidzTargets((prev) => {
        const next = prev.filter((t) => t.targetId !== target.targetId);
        if (!session.isSimulation) {
          saveExtraWorkspaceCache(session.uid, { tahfidzTargets: next });
        }
        return next;
      });

      const linkedIds = new Set(
        (['X', 'XI', 'XII'] as GradeLevel[]).map((g) => `ass_thf_${target.targetId}_${g}`)
      );
      const existingLinked = workspace.assessments.filter((a) => linkedIds.has(a.assessmentId));

      if (existingLinked.length > 0) {
        setWorkspace((prev) => ({
          ...prev,
          assessments: prev.assessments.map((a) =>
            linkedIds.has(a.assessmentId)
              ? { ...a, isPublished: false, deletedAtIso: nowIso }
              : a
          ),
        }));
      }

      if (!session.isSimulation) {
        await deleteTahfidzTargetFromFirestore(target.targetId);
        for (const ass of existingLinked) {
          await updateFirestoreDocFields('assessments', ass.assessmentId, {
            isPublished: false,
            deletedAtIso: nowIso,
          });
        }
        void emitRealtimeSyncSignal({
          teacherUid: session.teacherOwnerUid,
          scope: 'ALL_STUDENTS',
          domains: ['tahfidzTargets', 'assessments'],
        });
      }
      notify('info', `Target hafalan "${target.surahTitle}" telah dihapus.`);
    },
    [session, workspace.assessments, notify]
  );

  const handleSubmitStudentTahfidzVideo = useCallback(
    async (submission: TahfidzSubmissionRecord, uploadedFile: StoredFileRecord) => {
      if (!session) return;
      const safeSubmission: TahfidzSubmissionRecord = {
        ...submission,
        studentUid: submission.studentUid || auth.currentUser?.uid || session.uid,
      };

      setTahfidzSubmissions((prev) => {
        const next = [
          ...prev.filter((s) => s.submissionId !== safeSubmission.submissionId),
          safeSubmission,
        ];
        if (!session.isSimulation) {
          saveExtraWorkspaceCache(session.uid, { tahfidzSubmissions: next });
        }
        return next;
      });
      setWorkspace((prev) => ({
        ...prev,
        files: [...prev.files, uploadedFile],
      }));

      if (!session.isSimulation && auth.currentUser) {
        try {
          await createFirestoreDoc('files', uploadedFile.fileId, { ...uploadedFile });
        } catch (fileErr) {
          console.warn('Catatan metadata file video hafalan:', fileErr);
        }
        await saveStudentTahfidzVideoToFirestore(safeSubmission);
      }

      emitRealtimeNotification({
        recipientScope: 'USER',
        recipientUid: safeSubmission.teacherUid || session.teacherOwnerUid,
        classId: safeSubmission.classId,
        category: 'TUGAS',
        title: 'Video Setoran Hafalan Baru',
        body: `${safeSubmission.studentName} mengirim rekaman "${safeSubmission.surahTitle}".`,
        targetTab: 'HAFALAN',
        targetRefId: safeSubmission.submissionId,
      });
      if (!session.isSimulation) {
        void emitRealtimeSyncSignal({
          teacherUid: safeSubmission.teacherUid || session.teacherOwnerUid,
          scope: 'TEACHER',
          domains: ['tahfidzSubmissions', 'notifications'],
        });
      }
      notify('success', 'Alhamdulillah, video setoran hafalan berhasil dikirim ke Guru PAI.');
    },
    [session, emitRealtimeNotification, notify]
  );

  const handleGradeTahfidzSubmission = useCallback(
    async (submission: TahfidzSubmissionRecord) => {
      if (!session) return;
      setTahfidzSubmissions((prev) => {
        const next = [
          ...prev.filter((s) => s.submissionId !== submission.submissionId),
          submission,
        ];
        if (!session.isSimulation) {
          saveExtraWorkspaceCache(session.uid, { tahfidzSubmissions: next });
        }
        return next;
      });

      const assId = `ass_thf_${submission.targetId}_${submission.gradeLevel}`;
      const existingAss = workspace.assessments.find((a) => a.assessmentId === assId);
      const parentTarget = tahfidzTargets.find((t) => t.targetId === submission.targetId);

      let createdAss: AssessmentRecord | undefined;
      if (!existingAss) {
        createdAss = {
          assessmentId: assId,
          semesterId: submission.semesterId || workspace.activeSemesterId,
          teacherUid: submission.teacherUid || session.teacherOwnerUid,
          gradeLevel: submission.gradeLevel,
          type: 'TUGAS',
          title: `[Praktik Hafalan] ${submission.surahTitle}`.slice(0, 180),
          instructions: (parentTarget?.instructions || '').slice(0, 5000),
          acceptsFile: false,
          acceptsLink: false,
          latePenaltyPerDay: 0,
          maxLatePenalty: 0,
          uhMethod: 'NONE',
          durationMinutes: 0,
          shuffleQuestions: false,
          autoRemedialEnabled: false,
          remedialWindowDays: 0,
          isPublished: parentTarget?.isVisibleToStudents ?? true,
        };
      }

      const hasScore = typeof submission.score === 'number' && !Number.isNaN(submission.score);
      const boundedScore = hasScore
        ? Math.max(0, Math.min(100, Math.round(submission.score! * 100) / 100))
        : undefined;
      const scoreId = `${assId}_${submission.studentId}`;
      const existingScore = workspace.scores.find((sc) => sc.scoreId === scoreId);

      const nextScore: AssessmentScoreRecord | undefined =
        boundedScore !== undefined
          ? {
              scoreId,
              assessmentId: assId,
              assessmentType: 'TUGAS',
              semesterId: submission.semesterId || workspace.activeSemesterId,
              classId: submission.classId,
              studentId: submission.studentId,
              studentUid: submission.studentUid || '',
              teacherUid: submission.teacherUid || session.teacherOwnerUid,
              rawScore: boundedScore,
              penaltyAppliedPercent: 0,
              originalScore: boundedScore,
              effectiveScore: boundedScore,
              teacherComment: (submission.teacherFeedback || '').trim().slice(0, 300),
              isPublishedToStudent: Boolean(submission.isScorePublished),
            }
          : undefined;

      setWorkspace((prev) => ({
        ...prev,
        assessments: createdAss ? [...prev.assessments, createdAss] : prev.assessments,
        scores: nextScore
          ? [...prev.scores.filter((sc) => sc.scoreId !== scoreId), nextScore]
          : prev.scores,
      }));

      if (!session.isSimulation) {
        await gradeTahfidzSubmissionInFirestore(submission);
        if (createdAss) {
          await createFirestoreDoc('assessments', createdAss.assessmentId, { ...createdAss });
        }
        if (nextScore) {
          if (existingScore) {
            await updateFirestoreDocFields('assessmentScores', scoreId, {
              studentUid: nextScore.studentUid || '',
              rawScore: nextScore.rawScore,
              penaltyAppliedPercent: 0,
              originalScore: nextScore.originalScore,
              effectiveScore: nextScore.effectiveScore,
              teacherComment: nextScore.teacherComment || '',
              isPublishedToStudent: nextScore.isPublishedToStudent,
            });
          } else {
            await createFirestoreDoc('assessmentScores', scoreId, { ...nextScore });
          }
        }
      }

      if (submission.isScorePublished && submission.studentUid) {
        emitRealtimeNotification({
          recipientScope: 'USER',
          recipientUid: submission.studentUid,
          classId: submission.classId,
          category: 'NILAI',
          title: `Nilai Hafalan: ${submission.surahTitle}`,
          body:
            boundedScore !== undefined
              ? `Nilai tugas praktik hafalan Anda: ${boundedScore}.`
              : 'Status setoran hafalan Anda telah diperbarui Guru PAI.',
          targetTab: 'HAFALAN',
          targetRefId: submission.targetId,
        });
      }
      if (!session.isSimulation && submission.studentUid) {
        void emitRealtimeSyncSignal({
          teacherUid: session.teacherOwnerUid,
          scope: 'USER',
          targetUid: submission.studentUid,
          domains: submission.isScorePublished
            ? ['tahfidzSubmissions', 'scores', 'notifications']
            : ['tahfidzSubmissions'],
        });
      }

      notify(
        'success',
        `Penilaian hafalan ${submission.studentName} berhasil disimpan ke komponen Tugas Praktik.`
      );
    },
    [
      session,
      workspace.assessments,
      workspace.activeSemesterId,
      workspace.scores,
      tahfidzTargets,
      emitRealtimeNotification,
      notify,
    ]
  );

  const isReadOnlySemester = useMemo(() => {
    const activeSem = workspace.semesters.find(
      (s) => s.semesterId === workspace.activeSemesterId
    );
    return activeSem?.status === 'ARSIP';
  }, [workspace.semesters, workspace.activeSemesterId]);

  const teacherHandlers: WorkspaceHandlers = useMemo(
    () => ({
      isReadOnlySemester,
      teacherUid: session?.teacherOwnerUid || 'sim_owner_pak_doni',
      actorName: session?.displayName || 'Guru PAI',
      onNotify: notify,

      onSaveChapter: async (chapter: ChapterRecord, isNew: boolean) => {
        setWorkspace((prev) => {
          const exists = prev.chapters.some((c) => c.chapterId === chapter.chapterId);
          return {
            ...prev,
            chapters: exists
              ? prev.chapters.map((c) => (c.chapterId === chapter.chapterId ? chapter : c))
              : [...prev.chapters, chapter],
          };
        });
        if (session && !session.isSimulation) {
          await upsertFirestoreDoc('chapters', chapter.chapterId, { ...chapter });
          void emitRealtimeSyncSignal({
            teacherUid: session.teacherOwnerUid,
            scope: 'GRADE',
            gradeLevel: chapter.gradeLevel,
            domains: ['chapters'],
          });
        }
        await appendAudit(
          isNew ? 'CREATE_CHAPTER' : 'UPDATE_CHAPTER',
          'CHAPTER',
          chapter.chapterId,
          `Menyimpan bab "${chapter.title}" (Kelas ${chapter.gradeLevel}).`
        );
        notify('success', 'Bab pembelajaran berhasil disimpan.');
      },

      onBulkSaveChapters: async (chapters: ChapterRecord[]) => {
        setWorkspace((prev) => {
          const map = new Map(prev.chapters.map((c) => [c.chapterId, c]));
          chapters.forEach((ch) => map.set(ch.chapterId, ch));
          return {
            ...prev,
            chapters: Array.from(map.values()).sort((a, b) => a.orderIndex - b.orderIndex),
          };
        });
        if (session && !session.isSimulation) {
          for (const ch of chapters) {
            await upsertFirestoreDoc('chapters', ch.chapterId, { ...ch });
          }
          void emitRealtimeSyncSignal({
            teacherUid: session.teacherOwnerUid,
            scope: 'ALL_STUDENTS',
            domains: ['chapters'],
          });
        }
        notify('success', `${chapters.length} bab berhasil diperbarui.`);
      },

      onSoftDeleteEntity: async (entityType, entityId, titleSnapshot) => {
        const nowIso = new Date().toISOString();
        const purgeIso = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
        const trashItem: TrashItemRecord = {
          trashId: `tr_${entityType}_${entityId}`,
          teacherUid: session?.teacherOwnerUid || 'sim_owner_pak_doni',
          entityType,
          entityId,
          titleSnapshot,
          purgeAfterIso: purgeIso,
          restored: false,
          createdAtIso: nowIso,
        };

        setWorkspace((prev) => ({
          ...prev,
          classes:
            entityType === 'CLASS'
              ? prev.classes.map((c) =>
                  c.classId === entityId ? { ...c, deletedAtIso: nowIso } : c
                )
              : prev.classes,
          chapters:
            entityType === 'CHAPTER'
              ? prev.chapters.map((c) =>
                  c.chapterId === entityId ? { ...c, deletedAtIso: nowIso } : c
                )
              : prev.chapters,
          materials:
            entityType === 'MATERIAL'
              ? prev.materials.map((m) =>
                  m.materialId === entityId ? { ...m, deletedAtIso: nowIso } : m
                )
              : prev.materials,
          assessments:
            entityType === 'ASSESSMENT'
              ? prev.assessments.map((a) =>
                  a.assessmentId === entityId ? { ...a, deletedAtIso: nowIso } : a
                )
              : prev.assessments,
          trashItems: [
            trashItem,
            ...prev.trashItems.filter((t) => t.trashId !== trashItem.trashId),
          ],
        }));

        if (session && !session.isSimulation) {
          const colMap = {
            CLASS: 'classes',
            CHAPTER: 'chapters',
            MATERIAL: 'materials',
            ASSESSMENT: 'assessments',
          } as const;
          const collectionName = colMap[entityType];
          const targetObj =
            entityType === 'CLASS'
              ? workspace.classes.find((c) => c.classId === entityId)
              : entityType === 'CHAPTER'
                ? workspace.chapters.find((c) => c.chapterId === entityId)
                : entityType === 'MATERIAL'
                  ? workspace.materials.find((m) => m.materialId === entityId)
                  : workspace.assessments.find((a) => a.assessmentId === entityId);

          if (targetObj) {
            await upsertFirestoreDoc(collectionName, entityId, {
              ...targetObj,
              deletedAtIso: nowIso,
            });
          }
          await upsertFirestoreDoc('trashItems', trashItem.trashId, { ...trashItem });
          if (entityType !== 'CLASS') {
            const syncDomain: RealtimeDomain =
              entityType === 'CHAPTER'
                ? 'chapters'
                : entityType === 'MATERIAL'
                  ? 'materials'
                  : 'assessments';
            void emitRealtimeSyncSignal({
              teacherUid: session.teacherOwnerUid,
              scope: 'ALL_STUDENTS',
              domains: [syncDomain],
            });
          }
        }

        await appendAudit(
          'SOFT_DELETE',
          entityType,
          entityId,
          `Memindahkan "${titleSnapshot}" ke Tempat Sampah (retensi 30 hari).`
        );
        notify('info', `"${titleSnapshot}" dipindahkan ke Tempat Sampah (dapat dipulihkan 30 hari).`);
      },

      onRestoreTrashItem: async (trash: TrashItemRecord) => {
        const colMap = {
          CLASS: 'classes',
          CHAPTER: 'chapters',
          MATERIAL: 'materials',
          ASSESSMENT: 'assessments',
        } as const;

        const restoredEntity =
          trash.entityType === 'CLASS'
            ? workspace.classes.find((c) => c.classId === trash.entityId)
            : trash.entityType === 'CHAPTER'
              ? workspace.chapters.find((c) => c.chapterId === trash.entityId)
              : trash.entityType === 'MATERIAL'
                ? workspace.materials.find((m) => m.materialId === trash.entityId)
                : workspace.assessments.find((a) => a.assessmentId === trash.entityId);

        setWorkspace((prev) => ({
          ...prev,
          classes:
            trash.entityType === 'CLASS'
              ? prev.classes.map((c) =>
                  c.classId === trash.entityId ? { ...c, deletedAtIso: undefined } : c
                )
              : prev.classes,
          chapters:
            trash.entityType === 'CHAPTER'
              ? prev.chapters.map((c) =>
                  c.chapterId === trash.entityId ? { ...c, deletedAtIso: undefined } : c
                )
              : prev.chapters,
          materials:
            trash.entityType === 'MATERIAL'
              ? prev.materials.map((m) =>
                  m.materialId === trash.entityId ? { ...m, deletedAtIso: undefined } : m
                )
              : prev.materials,
          assessments:
            trash.entityType === 'ASSESSMENT'
              ? prev.assessments.map((a) =>
                  a.assessmentId === trash.entityId ? { ...a, deletedAtIso: undefined } : a
                )
              : prev.assessments,
          trashItems: prev.trashItems.map((t) =>
            t.trashId === trash.trashId ? { ...t, restored: true } : t
          ),
        }));

        if (session && !session.isSimulation) {
          if (restoredEntity) {
            await upsertFirestoreDoc(colMap[trash.entityType], trash.entityId, {
              ...restoredEntity,
              deletedAtIso: undefined,
            });
          }
          await upsertFirestoreDoc('trashItems', trash.trashId, { ...trash, restored: true });
          if (trash.entityType !== 'CLASS') {
            const syncDomain: RealtimeDomain =
              trash.entityType === 'CHAPTER'
                ? 'chapters'
                : trash.entityType === 'MATERIAL'
                  ? 'materials'
                  : 'assessments';
            void emitRealtimeSyncSignal({
              teacherUid: session.teacherOwnerUid,
              scope: 'ALL_STUDENTS',
              domains: [syncDomain],
            });
          }
        }
        await appendAudit(
          'RESTORE_TRASH',
          trash.entityType,
          trash.entityId,
          `Memulihkan "${trash.titleSnapshot}" dari Tempat Sampah.`
        );
        notify('success', `"${trash.titleSnapshot}" berhasil dipulihkan.`);
      },

      onPermanentDeleteTrashItems: async (items: TrashItemRecord[]) => {
        if (items.length === 0) return;
        const colMap = {
          CLASS: 'classes',
          CHAPTER: 'chapters',
          MATERIAL: 'materials',
          ASSESSMENT: 'assessments',
        } as const;

        const trashIds = new Set(items.map((i) => i.trashId));
        const deletedClassIds = new Set(
          items.filter((i) => i.entityType === 'CLASS').map((i) => i.entityId)
        );
        const deletedChapterIds = new Set(
          items.filter((i) => i.entityType === 'CHAPTER').map((i) => i.entityId)
        );
        const deletedMaterialIds = new Set(
          items.filter((i) => i.entityType === 'MATERIAL').map((i) => i.entityId)
        );
        const deletedAssessmentIds = new Set(
          items.filter((i) => i.entityType === 'ASSESSMENT').map((i) => i.entityId)
        );

        setWorkspace((prev) => ({
          ...prev,
          classes: prev.classes.filter((c) => !deletedClassIds.has(c.classId)),
          chapters: prev.chapters.filter((c) => !deletedChapterIds.has(c.chapterId)),
          materials: prev.materials.filter((m) => !deletedMaterialIds.has(m.materialId)),
          assessments: prev.assessments.filter((a) => !deletedAssessmentIds.has(a.assessmentId)),
          trashItems: prev.trashItems.filter((t) => !trashIds.has(t.trashId)),
        }));

        if (session && !session.isSimulation) {
          for (const item of items) {
            try {
              await removeFirestoreDoc(colMap[item.entityType], item.entityId);
            } catch {
              // Abaikan bila dokumen sumber sudah dibersihkan sebelumnya
            }
            await removeFirestoreDoc('trashItems', item.trashId);
          }
        }

        if (items.length === 1) {
          const single = items[0];
          await appendAudit(
            'PERMANENT_DELETE_TRASH',
            single.entityType,
            single.entityId,
            `Menghapus permanen "${single.titleSnapshot}" dari Tempat Sampah sebelum masa 30 hari.`
          );
          notify('success', `"${single.titleSnapshot}" telah dihapus permanen.`);
        } else {
          await appendAudit(
            'EMPTY_TRASH',
            'TRASH',
            'bulk_empty',
            `Mengosongkan ${items.length} item dari Tempat Sampah secara permanen.`
          );
          notify('success', `${items.length} item di Tempat Sampah telah dihapus permanen.`);
        }
      },

      onSaveMaterial: async (material: MaterialRecord, newFile?: StoredFileRecord) => {
        setWorkspace((prev) => {
          const exists = prev.materials.some((m) => m.materialId === material.materialId);
          return {
            ...prev,
            materials: exists
              ? prev.materials.map((m) => (m.materialId === material.materialId ? material : m))
              : [...prev.materials, material],
            files: newFile ? [...prev.files, newFile] : prev.files,
          };
        });
        if (session && !session.isSimulation) {
          if (newFile) {
            await createFirestoreDoc('files', newFile.fileId, { ...newFile });
          }
          await upsertFirestoreDoc('materials', material.materialId, { ...material });
          void emitRealtimeSyncSignal({
            teacherUid: session.teacherOwnerUid,
            scope: 'GRADE',
            gradeLevel: material.gradeLevel,
            domains: material.isPublished ? ['materials', 'notifications'] : ['materials'],
            ...(material.isPublished && !material.deletedAtIso
              ? { label: `Materi Baru Kelas ${material.gradeLevel}: ${material.title}` }
              : {}),
          });
        }
        if (material.isPublished && !material.deletedAtIso) {
          emitRealtimeNotification({
            recipientScope: 'GRADE',
            gradeLevel: material.gradeLevel,
            category: 'MATERI',
            title: `Materi Baru Kelas ${material.gradeLevel}`,
            body: material.title,
            targetTab: 'MATERI',
            targetRefId: material.materialId,
          });
        }
        await appendAudit(
          'SAVE_MATERIAL',
          'MATERIAL',
          material.materialId,
          `Menyimpan bahan ajar "${material.title}" (${material.contentMode}).`
        );
        notify('success', 'Bahan ajar berhasil disimpan.');
      },

      onSaveAssessment: async (assessment: AssessmentRecord, rawDeadlines: ClassDeadlineRecord[]) => {
        const nowMarkIso = new Date().toISOString();
        const deadlines = rawDeadlines.map((d) => {
          const lama = workspace.deadlines.find((x) => x.deadlineId === d.deadlineId);
          const lewatSebelumnya = lama ? new Date(lama.dueAtIso).getTime() < Date.now() : false;
          const sekarangBerlaku = new Date(d.dueAtIso).getTime() > Date.now();
          return lewatSebelumnya && sekarangBerlaku ? { ...d, susulanSejakIso: nowMarkIso } : d;
        });
        setWorkspace((prev) => {
          const exists = prev.assessments.some(
            (a) => a.assessmentId === assessment.assessmentId
          );
          const dlMap = new Map(prev.deadlines.map((d) => [d.deadlineId, d]));
          deadlines.forEach((d) => dlMap.set(d.deadlineId, d));
          return {
            ...prev,
            assessments: exists
              ? prev.assessments.map((a) =>
                  a.assessmentId === assessment.assessmentId ? assessment : a
                )
              : [...prev.assessments, assessment],
            deadlines: Array.from(dlMap.values()),
          };
        });
        const assessmentLabel =
          assessment.type === 'TUGAS'
            ? 'Tugas'
            : assessment.type === 'UH' && assessment.uhMethod === 'NONE'
              ? 'Latihan Soal'
              : assessment.type === 'UH'
                ? 'Ulangan Harian'
                : 'Penilaian Akhir';
        if (session && !session.isSimulation) {
          await upsertFirestoreDoc('assessments', assessment.assessmentId, { ...assessment });
          for (const dl of deadlines) {
            await upsertFirestoreDoc('classDeadlines', dl.deadlineId, { ...dl });
          }
          if (assessment.type !== 'PAS') {
            void emitRealtimeSyncSignal({
              teacherUid: session.teacherOwnerUid,
              scope: 'GRADE',
              gradeLevel: assessment.gradeLevel,
              domains: assessment.isPublished
                ? ['assessments', 'deadlines', 'notifications']
                : ['assessments', 'deadlines'],
              ...(assessment.isPublished && !assessment.deletedAtIso
                ? { label: `${assessmentLabel} Baru Kelas ${assessment.gradeLevel}: ${assessment.title}` }
                : {}),
            });
          }
        }
        if (assessment.isPublished && !assessment.deletedAtIso && assessment.type !== 'PAS') {
          emitRealtimeNotification({
            recipientScope: 'GRADE',
            gradeLevel: assessment.gradeLevel,
            category: assessment.type === 'TUGAS' ? 'TUGAS' : 'UH',
            title: `${assessmentLabel} Baru Kelas ${assessment.gradeLevel}`,
            body: assessment.title,
            targetTab: assessment.type === 'TUGAS' ? 'TUGAS' : 'UH',
            targetRefId: assessment.assessmentId,
          });
        }
        await appendAudit(
          'SAVE_ASSESSMENT',
          assessment.type,
          assessment.assessmentId,
          `Menyimpan ${assessmentLabel} "${assessment.title}" beserta jadwal kelas.`
        );
        notify('success', `${assessmentLabel} berhasil disimpan.`);
      },

      onSaveTaskGroupsBatch: async (
        assessmentId: string,
        classId: string,
        groups: TaskGroupRecord[],
        deletedGroupIds: string[]
      ) => {
        const studentById = new Map(workspace.students.map((s) => [s.studentId, s]));
        const normalizedGroups: TaskGroupRecord[] = groups.map((g) => {
          const uniqueMemberIds = Array.from(new Set(g.memberStudentIds)).slice(0, 25);
          const memberStudentUids = uniqueMemberIds
            .map((id) => studentById.get(id)?.studentUid || '')
            .filter((u) => Boolean(u));
          const memberLabels = uniqueMemberIds.map((id) =>
            (studentById.get(id)?.fullName || id).slice(0, 120)
          );
          return {
            ...g,
            groupName: (g.groupName || 'Kelompok').trim().slice(0, 80) || 'Kelompok',
            memberStudentIds: uniqueMemberIds,
            memberStudentUids,
            memberLabels,
          };
        });

        const delSet = new Set(deletedGroupIds);
        const existingGroupSubUpdates: SubmissionRecord[] = [];
        const nextSubmissions = workspace.submissions.map((sub) => {
          if (sub.assessmentId !== assessmentId || sub.classId !== classId) return sub;
          const matchingGrp = normalizedGroups.find(
            (g) => g.groupId === sub.groupId || g.memberStudentIds.includes(sub.studentId)
          );
          if (matchingGrp) {
            const updatedSub: SubmissionRecord = {
              ...sub,
              groupId: matchingGrp.groupId,
              submittedByStudentId: sub.submittedByStudentId || sub.studentId,
              submittedByName:
                sub.submittedByName || studentById.get(sub.studentId)?.fullName || '',
              sharedStudentUids: matchingGrp.memberStudentUids,
            };
            existingGroupSubUpdates.push(updatedSub);
            return updatedSub;
          }
          if (sub.groupId && delSet.has(sub.groupId)) {
            const cleanedSub: SubmissionRecord = {
              ...sub,
              groupId: '',
              sharedStudentUids: [],
            };
            existingGroupSubUpdates.push(cleanedSub);
            return cleanedSub;
          }
          return sub;
        });

        setWorkspace((prev) => ({
          ...prev,
          taskGroups: [
            ...(prev.taskGroups || []).filter(
              (g) =>
                !(g.assessmentId === assessmentId && g.classId === classId) &&
                !delSet.has(g.groupId)
            ),
            ...normalizedGroups,
          ],
          submissions: nextSubmissions,
        }));

        if (session && !session.isSimulation) {
          for (const g of normalizedGroups) {
            await upsertFirestoreDoc('taskGroups', g.groupId, { ...g });
          }
          for (const delId of deletedGroupIds) {
            try {
              await removeFirestoreDoc('taskGroups', delId);
            } catch {
              // Abaikan jika kelompok belum pernah tersimpan di Firestore
            }
          }
          for (const updatedSub of existingGroupSubUpdates) {
            await updateFirestoreDocFields('submissions', updatedSub.submissionId, {
              groupId: updatedSub.groupId || '',
              submittedByStudentId: updatedSub.submittedByStudentId || '',
              submittedByName: (updatedSub.submittedByName || '').slice(0, 120),
              sharedStudentUids: updatedSub.sharedStudentUids || [],
            });
          }
          void emitRealtimeSyncSignal({
            teacherUid: session.teacherOwnerUid,
            scope: 'CLASS',
            classId,
            domains: ['taskGroups', 'submissions'],
          });
        }

        const clsName = workspace.classes.find((c) => c.classId === classId)?.className || classId;
        await appendAudit(
          'SAVE_TASK_GROUPS',
          'ASSESSMENT',
          assessmentId,
          `Mengatur ${normalizedGroups.length} kelompok tugas pada kelas ${clsName}.`
        );
        notify('success', `Susunan ${normalizedGroups.length} kelompok kelas ${clsName} berhasil disimpan.`);
      },

      onSaveQuestionWithKey: async (question: UhQuestionRecord, answerKey: UhAnswerKeyRecord) => {
        const prevQuestions = workspace.uhQuestions;
        const prevKeys = workspace.uhAnswerKeys;
        setWorkspace((prev) => ({
          ...prev,
          uhQuestions: [
            ...prev.uhQuestions.filter((q) => q.questionId !== question.questionId),
            question,
          ].sort((a, b) => a.orderIndex - b.orderIndex),
          uhAnswerKeys: [
            ...prev.uhAnswerKeys.filter((k) => k.questionId !== answerKey.questionId),
            answerKey,
          ],
        }));

        try {
          if (session && !session.isSimulation) {
            await upsertFirestoreDoc('uhQuestions', question.questionId, { ...question });
            await upsertFirestoreDoc('uhAnswerKeys', answerKey.questionId, { ...answerKey });
            await syncAnswerKeysWithBackend([answerKey]);
            void emitRealtimeSyncSignal({
              teacherUid: session.teacherOwnerUid,
              scope: 'ALL_STUDENTS',
              domains: ['uhQuestions'],
            });
          } else {
            await syncAnswerKeysWithBackend([answerKey]);
          }
          notify('success', 'Butir soal dan kunci jawaban berhasil disimpan.');
        } catch (err) {
          setWorkspace((prev) => ({
            ...prev,
            uhQuestions: prevQuestions,
            uhAnswerKeys: prevKeys,
          }));
          notify('error', 'Gagal menyimpan butir soal ke database. Periksa koneksi lalu coba lagi.');
          throw err;
        }
      },

      onSaveQuestionsBatch: async (
        questions: UhQuestionRecord[],
        answerKeys: UhAnswerKeyRecord[]
      ) => {
        if (questions.length === 0) return;
        const prevQuestions = workspace.uhQuestions;
        const prevKeys = workspace.uhAnswerKeys;
        const qIds = new Set(questions.map((q) => q.questionId));
        const kIds = new Set(answerKeys.map((k) => k.questionId));

        setWorkspace((prev) => ({
          ...prev,
          uhQuestions: [
            ...prev.uhQuestions.filter((q) => !qIds.has(q.questionId)),
            ...questions,
          ].sort((a, b) => a.orderIndex - b.orderIndex),
          uhAnswerKeys: [
            ...prev.uhAnswerKeys.filter((k) => !kIds.has(k.questionId)),
            ...answerKeys,
          ],
        }));

        try {
          if (session && !session.isSimulation) {
            await saveQuestionBatchToSql(questions, answerKeys);
            void emitRealtimeSyncSignal({
              teacherUid: session.teacherOwnerUid,
              scope: 'ALL_STUDENTS',
              domains: ['uhQuestions'],
            });
          } else {
            await syncAnswerKeysWithBackend(answerKeys);
          }
          notify('success', `${questions.length} butir soal berhasil ditambahkan.`);
        } catch (err) {
          setWorkspace((prev) => ({
            ...prev,
            uhQuestions: prevQuestions,
            uhAnswerKeys: prevKeys,
          }));
          notify('error', 'Gagal menyimpan batch soal ke database. Periksa koneksi internet Anda.');
          throw err;
        }
      },

      onSaveQuestionBank: async (bank: QuestionBankRecord, items: QuestionBankItemRecord[]) => {
        const prevBanks = workspace.questionBanks || [];
        const prevItems = workspace.questionBankItems || [];
        const normalizedBank: QuestionBankRecord = {
          ...bank,
          questionCount: items.length,
          updatedAtIso: new Date().toISOString(),
        };
        setWorkspace((prev) => ({
          ...prev,
          questionBanks: [
            ...(prev.questionBanks || []).filter((b) => b.bankId !== bank.bankId),
            normalizedBank,
          ],
          questionBankItems: [
            ...(prev.questionBankItems || []).filter((it) => it.bankId !== bank.bankId),
            ...items,
          ].sort((a, b) => a.orderIndex - b.orderIndex),
        }));

        try {
          if (session && !session.isSimulation) {
            await saveQuestionBankToSql(normalizedBank, items, true);
          }
          notify('success', `Bank Soal "${normalizedBank.title}" (${items.length} soal) tersimpan.`);
        } catch (err) {
          setWorkspace((prev) => ({
            ...prev,
            questionBanks: prevBanks,
            questionBankItems: prevItems,
          }));
          notify('error', 'Gagal menyimpan Bank Soal ke database.');
          throw err;
        }
      },

      onDeleteQuestionBank: async (bankId: string) => {
        const prevBanks = workspace.questionBanks || [];
        const prevItems = workspace.questionBankItems || [];
        setWorkspace((prev) => ({
          ...prev,
          questionBanks: (prev.questionBanks || []).filter((b) => b.bankId !== bankId),
          questionBankItems: (prev.questionBankItems || []).filter((it) => it.bankId !== bankId),
        }));
        try {
          if (session && !session.isSimulation) {
            await deleteQuestionBankFromSql(bankId);
          }
          notify('info', 'Bank Soal berhasil dihapus.');
        } catch (err) {
          setWorkspace((prev) => ({
            ...prev,
            questionBanks: prevBanks,
            questionBankItems: prevItems,
          }));
          notify('error', 'Gagal menghapus Bank Soal dari database.');
          throw err;
        }
      },

      onDeleteQuestion: async (questionId: string) => {
        setWorkspace((prev) => ({
          ...prev,
          uhQuestions: prev.uhQuestions.filter((q) => q.questionId !== questionId),
          uhAnswerKeys: prev.uhAnswerKeys.filter((k) => k.questionId !== questionId),
        }));
        if (session && !session.isSimulation) {
          await removeFirestoreDoc('uhQuestions', questionId);
          await removeFirestoreDoc('uhAnswerKeys', questionId);
          void emitRealtimeSyncSignal({
            teacherUid: session.teacherOwnerUid,
            scope: 'ALL_STUDENTS',
            domains: ['uhQuestions'],
          });
        }
        notify('info', 'Butir soal dihapus.');
      },

      onUpdateSubmission: async (
        submission: SubmissionRecord,
        updatedScore?: AssessmentScoreRecord
      ) => {
        const prevSubmission = workspace.submissions.find(
          (s) => s.submissionId === submission.submissionId
        );
        if (submission.revisionRequested && !prevSubmission?.revisionRequested && submission.studentUid) {
          const revAss = workspace.assessments.find(
            (a) => a.assessmentId === submission.assessmentId
          );
          emitRealtimeNotification({
            recipientScope: 'USER',
            recipientUid: submission.studentUid,
            classId: submission.classId,
            category: 'TUGAS',
            title: 'Permintaan Revisi Tugas',
            body: `${revAss?.title || 'Tugas'}: ${submission.revisionNote || 'Silakan perbaiki dan unggah ulang.'}`,
            targetTab: 'TUGAS',
            targetRefId: submission.assessmentId,
          });
        }
        setWorkspace((prev) => {
          const subExists = prev.submissions.some(
            (s) => s.submissionId === submission.submissionId
          );
          const nextSubmissions = subExists
            ? prev.submissions.map((s) =>
                s.submissionId === submission.submissionId ? submission : s
              )
            : [...prev.submissions, submission];

          let nextScores = prev.scores;
          if (updatedScore) {
            const scoreExists = prev.scores.some(
              (sc) => sc.scoreId === updatedScore.scoreId
            );
            nextScores = scoreExists
              ? prev.scores.map((sc) =>
                  sc.scoreId === updatedScore.scoreId ? updatedScore : sc
                )
              : [...prev.scores, updatedScore];
          }

          return {
            ...prev,
            submissions: nextSubmissions,
            scores: nextScores,
          };
        });
        if (session && !session.isSimulation) {
          await upsertFirestoreDoc('submissions', submission.submissionId, { ...submission });
          if (updatedScore) {
            await upsertFirestoreDoc('assessmentScores', updatedScore.scoreId, {
              ...updatedScore,
            });
          }
          const targetUids = Array.from(
            new Set([submission.studentUid, ...(submission.sharedStudentUids || [])].filter(Boolean))
          ) as string[];
          if (targetUids.length > 0) {
            void emitRealtimeSyncSignal({
              teacherUid: session.teacherOwnerUid,
              scope: 'USER',
              targetUids,
              domains: updatedScore?.isPublishedToStudent
                ? ['submissions', 'scores']
                : ['submissions'],
            });
          }
        }
      },

      onReopenUhAttempt: async (attemptId: string) => {
        const target = workspace.uhAttempts.find((a) => a.attemptId === attemptId);
        if (!target) return;
        // Hanya ulangan utama yang belum dijawab lengkap yang boleh dibuka ulang
        if (target.attemptKind !== 'REMEDIAL' && target.status !== 'BERJALAN') {
          const soalUtama = workspace.uhQuestions.filter(
            (q) => q.assessmentId === target.assessmentId && q.packetType === 'UTAMA'
          ).length;
          const jawabanKirim = target.submittedAnswers;
          const terjawab = jawabanKirim ? Object.values(jawabanKirim).filter(Boolean).length : 0;
          const sudahLengkap = !jawabanKirim || (soalUtama > 0 && terjawab >= soalUtama);
          if (sudahLengkap) {
            notify('error', 'Ulangan yang sudah dijawab lengkap tidak bisa dibuka ulang.');
            return;
          }
        }
        const cancelled: UhAttemptRecord = { ...target, status: 'DIBATALKAN_GURU' };
        setWorkspace((prev) => ({
          ...prev,
          uhAttempts: prev.uhAttempts.map((a) => (a.attemptId === attemptId ? cancelled : a)),
        }));
        if (session && !session.isSimulation) {
          // Nilai lama TIDAK dihapus: tetap tersimpan sampai siswa mengerjakan ulang.
          // Dasbor siswa sudah menganggap ulangan terbuka selama percobaan dibatalkan.
          await upsertFirestoreDoc('uhAttempts', attemptId, { ...cancelled });
          if (target.studentUid) {
            void emitRealtimeSyncSignal({
              teacherUid: session.teacherOwnerUid,
              scope: 'USER',
              targetUid: target.studentUid,
              domains: ['uhAttempts', 'scores'],
              label: 'Sesi Ulangan Harian Anda telah dibuka ulang oleh Guru PAI.',
            });
          }
        }
        await appendAudit(
          'REOPEN_UH_ATTEMPT',
          'UH_ATTEMPT',
          attemptId,
          `Membuka ulang percobaan ujian siswa ${target.studentId} karena kendala teknis.`
        );
        notify('success', 'Percobaan ujian siswa berhasil dibuka ulang.');
      },

      onSaveScoresBatch: async (scoresBatch, publishDeadlineIds) => {
        setWorkspace((prev) => {
          const scoreMap = new Map(prev.scores.map((s) => [s.scoreId, s]));
          scoresBatch.forEach((sc) => scoreMap.set(sc.scoreId, sc));
          const pubSet = new Set(publishDeadlineIds || []);
          return {
            ...prev,
            scores: Array.from(scoreMap.values()),
            deadlines:
              pubSet.size > 0
                ? prev.deadlines.map((d) =>
                    pubSet.has(d.deadlineId) ? { ...d, scoresPublished: true } : d
                  )
                : prev.deadlines,
          };
        });

        // Notifikasi langsung tampil; penyimpanan ke server berjalan di latar.
        notify('success', 'Nilai berhasil disimpan.');
        try {
        if (session && !session.isSimulation) {
          // Simpan nilai beberapa sekaligus (8 per kelompok) agar tidak menunggu satu per satu
      for (let i = 0; i < scoresBatch.length; i += 8) {
        await Promise.all(
          scoresBatch
            .slice(i, i + 8)
            .map((sc) => upsertFirestoreDoc('assessmentScores', sc.scoreId, { ...sc }))
        );
      }
          if (publishDeadlineIds) {
            for (const dlId of publishDeadlineIds) {
              const found = workspace.deadlines.find((d) => d.deadlineId === dlId);
              if (found) {
                await upsertFirestoreDoc('classDeadlines', dlId, {
                  ...found,
                  scoresPublished: true,
                });
              }
            }
          }
          if (publishDeadlineIds && publishDeadlineIds.length > 0) {
            const notifiedClassIds = new Set<string>();
            publishDeadlineIds.forEach((dlId) => {
              const dl = workspace.deadlines.find((d) => d.deadlineId === dlId);
              if (!dl || notifiedClassIds.has(dl.classId)) return;
              notifiedClassIds.add(dl.classId);
              void emitRealtimeSyncSignal({
                teacherUid: session.teacherOwnerUid,
                scope: 'CLASS',
                classId: dl.classId,
                domains: ['scores', 'deadlines', 'notifications'],
                label: 'Nilai penilaian baru telah dipublikasikan Guru PAI.',
              });
            });
          } else {
            const publishedStudentUids = Array.from(
              new Set(
                scoresBatch
                  .filter((s) => s.isPublishedToStudent && s.studentUid)
                  .map((s) => s.studentUid as string)
              )
            );
            if (publishedStudentUids.length > 0) {
              void emitRealtimeSyncSignal({
                teacherUid: session.teacherOwnerUid,
                scope: 'USER',
                targetUids: publishedStudentUids,
                domains: ['scores', 'notifications'],
              });
            }
          }
        }
        if (publishDeadlineIds && publishDeadlineIds.length > 0) {
          const notifiedClasses = new Set<string>();
          publishDeadlineIds.forEach((dlId) => {
            const dl = workspace.deadlines.find((d) => d.deadlineId === dlId);
            if (!dl || notifiedClasses.has(dl.classId)) return;
            notifiedClasses.add(dl.classId);
            const ass = workspace.assessments.find((a) => a.assessmentId === dl.assessmentId);
            emitRealtimeNotification({
              recipientScope: 'CLASS',
              classId: dl.classId,
              category: 'NILAI',
              title: 'Nilai Baru Dipublikasikan',
              body: ass ? `Nilai "${ass.title}" sudah dapat dilihat.` : 'Nilai penilaian baru telah tersedia.',
              targetTab: 'BERANDA',
              targetRefId: dl.assessmentId,
            });
          });
        } else if (scoresBatch.length === 1 && scoresBatch[0].isPublishedToStudent && scoresBatch[0].studentUid) {
          const single = scoresBatch[0];
          const ass = workspace.assessments.find((a) => a.assessmentId === single.assessmentId);
          emitRealtimeNotification({
            recipientScope: 'USER',
            recipientUid: single.studentUid,
            classId: single.classId,
            category: 'NILAI',
            title: 'Nilai Baru Masuk',
            body: ass
              ? `Nilai "${ass.title}": ${single.effectiveScore}`
              : `Nilai terbaru Anda: ${single.effectiveScore}`,
            targetTab: 'BERANDA',
            targetRefId: single.assessmentId,
          });
        }
        await appendAudit(
          'SAVE_SCORES',
          'SCORE',
          workspace.activeSemesterId,
          `Memperbarui ${scoresBatch.length} komponen nilai siswa.`
        );
        } catch {
          notify('error', 'Nilai belum tersimpan ke server. Silakan simpan ulang.');
        }
      },

      onSaveReportAdjustment: async (
        report: ReportGradeRecord,
        privateNote?: ReportTeacherNoteRecord
      ) => {
        setWorkspace((prev) => ({
          ...prev,
          reportGrades: [
            ...prev.reportGrades.filter((r) => r.reportId !== report.reportId),
            report,
          ],
          reportTeacherNotes: privateNote
            ? [
                ...prev.reportTeacherNotes.filter((n) => n.reportId !== privateNote.reportId),
                privateNote,
              ]
            : prev.reportTeacherNotes,
        }));
        if (session && !session.isSimulation) {
          await upsertFirestoreDoc('reportGrades', report.reportId, { ...report });
          if (privateNote) {
            await upsertFirestoreDoc('reportTeacherNotes', privateNote.reportId, {
              ...privateNote,
            });
          }
          if (report.isPublished && report.studentUid) {
            void emitRealtimeSyncSignal({
              teacherUid: session.teacherOwnerUid,
              scope: 'USER',
              targetUid: report.studentUid,
              domains: ['reportGrades'],
              label: 'Nilai Rapor Akhir Anda telah diperbarui Guru PAI.',
            });
          }
        }
        await appendAudit(
          'ADJUST_FINAL_REPORT',
          'REPORT_GRADE',
          report.reportId,
          `Menetapkan nilai rapor akhir (${report.adjustedFinalScore}) untuk siswa ${report.studentId}.`
        );
        notify('success', 'Nilai Rapor Akhir dan catatan pribadi guru berhasil disimpan.');
      },

      onSaveSettings: async (nextSettings: SystemSettingRecord) => {
        const sanitizedSettings: SystemSettingRecord = {
          ...nextSettings,
          settingKey: 'grading',
          teacherUid:
            nextSettings.teacherUid || session?.teacherOwnerUid || workspace.settings.teacherUid || 'sim_owner_pak_doni',
        };
        setWorkspace((prev) => {
          const semId = prev.activeSemesterId;
          const nextSummaries = prev.students
            .filter((s) => !s.deletedAtIso && s.status === 'AKTIF' && s.activeClassId)
            .map((stu) =>
              buildStudentGradeSummary({
                semesterId: semId,
                classId: stu.activeClassId || '',
                gradeLevel: stu.activeGradeLevel,
                studentId: stu.studentId,
                studentUid: stu.studentUid,
                teacherUid: sanitizedSettings.teacherUid,
                settings: sanitizedSettings,
                publishedAssessments: prev.assessments,
                studentScores: prev.scores.filter(
                  (sc) => sc.semesterId === semId && sc.studentId === stu.studentId
                ),
                forStudentView: false,
              })
            );
          const remaining = prev.gradeSummaries.filter((g) => g.semesterId !== semId);
          return {
            ...prev,
            settings: sanitizedSettings,
            gradeSummaries: [...remaining, ...nextSummaries],
          };
        });
        if (session && !session.isSimulation) {
          await upsertFirestoreDoc('systemSettings', 'grading', { ...sanitizedSettings });
          void emitRealtimeSyncSignal({
            teacherUid: session.teacherOwnerUid,
            scope: 'ALL_STUDENTS',
            domains: ['settings'],
          });
        }
        await appendAudit(
          'UPDATE_SETTINGS',
          'SETTINGS',
          'grading',
          `Memperbarui batas nilai tuntas (${sanitizedSettings.kkmX}/${sanitizedSettings.kkmXI}/${sanitizedSettings.kkmXII}) dan bobot (${sanitizedSettings.bobotTugas}%/${sanitizedSettings.bobotUh}%/${sanitizedSettings.bobotPas}%).`
        );
        notify('success', 'Pengaturan sistem berhasil diperbarui.');
      },

      onSaveTeacher: async (teacher: TeacherRecord) => {
        setWorkspace((prev) => ({
          ...prev,
          teachers: [...prev.teachers, teacher],
        }));
        if (session && !session.isSimulation) {
          await upsertFirestoreDoc('teachers', teacher.teacherId, { ...teacher });
        }
        await appendAudit(
          'ADD_TEACHER',
          'TEACHER',
          teacher.teacherId,
          `Menambahkan rekan Guru PAI: ${teacher.fullName} (${teacher.email}).`
        );
        notify('success', 'Rekan Guru PAI berhasil didaftarkan.');
      },

      onSaveSchedule: async (schedule: ClassScheduleRecord) => {
        setWorkspace((prev) => ({
          ...prev,
          schedules: [
            ...prev.schedules.filter((s) => s.scheduleId !== schedule.scheduleId),
            schedule,
          ],
        }));
        if (session && !session.isSimulation) {
          await upsertFirestoreDoc('classSchedules', schedule.scheduleId, { ...schedule });
        }
        notify('success', 'Jadwal mengajar mingguan berhasil disimpan.');
      },

      onDeleteSchedule: async (scheduleId: string) => {
        setWorkspace((prev) => ({
          ...prev,
          schedules: prev.schedules.filter((s) => s.scheduleId !== scheduleId),
        }));
        if (session && !session.isSimulation) {
          await removeFirestoreDoc('classSchedules', scheduleId);
        }
      },

      onCreateSemester: async (academicYearLabel: string, term: 'GANJIL' | 'GENAP') => {
        const parsed = parseIndonesianAcademicYear(academicYearLabel);
        if (!parsed.valid) {
          notify(
            'error',
            'Format Tahun Ajaran Indonesia harus berurutan, misalnya 2026/2027.'
          );
          return;
        }

        const existingSem = workspace.semesters.find(
          (s) => s.academicYearLabel === parsed.normalized && s.term === term
        );
        if (existingSem) {
          setWorkspace((prev) => ({
            ...prev,
            activeSemesterId: existingSem.semesterId,
          }));
          notify(
            'info',
            `Tahun Ajaran ${parsed.normalized} Semester ${
              term === 'GANJIL' ? 'Ganjil' : 'Genap'
            } sudah ada di daftar.`
          );
          return;
        }

        const ayId = `ay_${parsed.startYear}_${parsed.endYear}`;
        const semId = `sem_${parsed.startYear}_${term.toLowerCase()}_${Date.now()}`;
        const ownerUid = session?.teacherOwnerUid || 'sim_owner_pak_doni';
        const nowIso = new Date().toISOString();
        const purgeIso = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

        const previousRunning = workspace.semesters.filter((s) => s.status === 'BERJALAN');
        const archivedPrevIds = new Set(previousRunning.map((s) => s.semesterId));

        const newAy = {
          academicYearId: ayId,
          teacherUid: ownerUid,
          label: parsed.normalized,
          isCurrent: true,
        };
        const newSem: SemesterRecord = {
          semesterId: semId,
          academicYearId: ayId,
          academicYearLabel: parsed.normalized,
          teacherUid: ownerUid,
          term,
          status: 'BERJALAN',
        };

        setWorkspace((prev) => {
          const updatedAys = prev.academicYears.map((a) => ({
            ...a,
            isCurrent: a.academicYearId === ayId,
          }));
          const hasAy = updatedAys.some((a) => a.academicYearId === ayId);
          const nextAys = hasAy ? updatedAys : [newAy, ...updatedAys];

          const nextSems = sortSemestersIndonesian([
            newSem,
            ...prev.semesters.map((s) =>
              s.status === 'BERJALAN'
                ? {
                    ...s,
                    status: 'ARSIP' as const,
                    closedAtIso: s.closedAtIso || nowIso,
                    filePurgeAfterIso: s.filePurgeAfterIso || purgeIso,
                  }
                : s
            ),
          ]);

          const nextEnrollments =
            archivedPrevIds.size > 0
              ? prev.enrollments.map((e) =>
                  archivedPrevIds.has(e.semesterId) && e.status === 'ACTIVE'
                    ? { ...e, status: 'COMPLETED' as const, endDateIso: nowIso }
                    : e
                )
              : prev.enrollments;

          return {
            ...prev,
            academicYears: nextAys,
            semesters: nextSems,
            enrollments: nextEnrollments,
            activeSemesterId: semId,
          };
        });

        if (session && !session.isSimulation) {
          for (const prevRun of previousRunning) {
            await upsertFirestoreDoc('semesters', prevRun.semesterId, {
              ...prevRun,
              status: 'ARSIP',
              closedAtIso: prevRun.closedAtIso || nowIso,
              filePurgeAfterIso: prevRun.filePurgeAfterIso || purgeIso,
            });
          }
          await upsertFirestoreDoc('academicYears', ayId, { ...newAy });
          await upsertFirestoreDoc('semesters', semId, { ...newSem });
          void emitRealtimeSyncSignal({
            teacherUid: session.teacherOwnerUid,
            scope: 'ALL_STUDENTS',
            domains: ['semesters'],
          });
        }

        await appendAudit(
          'CREATE_SEMESTER',
          'SEMESTER',
          semId,
          `Membuka Tahun Ajaran ${parsed.normalized} Semester ${
            term === 'GANJIL' ? 'Ganjil' : 'Genap'
          }${
            previousRunning.length > 0
              ? ` (mengarsipkan ${previousRunning
                  .map((p) => `${p.academicYearLabel} ${p.term}`)
                  .join(', ')})`
              : ''
          }.`
        );
        notify(
          'success',
          `Tahun Ajaran ${parsed.normalized} Semester ${
            term === 'GANJIL' ? 'Ganjil' : 'Genap'
          } kini menjadi satu-satunya semester berjalan.`
        );
      },

      onSwitchActiveSemester: (semesterId: string) => {
        setWorkspace((prev) => ({ ...prev, activeSemesterId: semesterId }));
      },

      onDeleteEmptySemester: async (semesterId: string) => {
        const target = workspace.semesters.find((s) => s.semesterId === semesterId);
        if (!target) return;
        if (workspace.semesters.length <= 1) {
          notify('error', 'Minimal harus ada satu semester di dalam sistem.');
          return;
        }
        const hasLinkedData =
          workspace.classes.some((c) => c.semesterId === semesterId) ||
          workspace.enrollments.some((e) => e.semesterId === semesterId) ||
          workspace.assessments.some((a) => a.semesterId === semesterId) ||
          workspace.deadlines.some((d) => d.semesterId === semesterId) ||
          (workspace.taskGroups || []).some((g) => g.semesterId === semesterId) ||
          workspace.submissions.some((s) => s.semesterId === semesterId) ||
          workspace.scores.some((sc) => sc.semesterId === semesterId) ||
          workspace.gradeSummaries.some((g) => g.semesterId === semesterId) ||
          workspace.reportGrades.some((r) => r.semesterId === semesterId) ||
          workspace.schedules.some((sch) => sch.semesterId === semesterId);

        if (hasLinkedData) {
          notify(
            'error',
            'Semester ini sudah memiliki data kelas, penilaian, atau nilai sehingga tidak dapat dihapus (gunakan Tutup Semester untuk mengarsipkan).'
          );
          return;
        }

        const remaining = workspace.semesters.filter((s) => s.semesterId !== semesterId);
        const nextPrimary = pickPrimaryRunningSemester(remaining);

        setWorkspace((prev) => ({
          ...prev,
          semesters: remaining,
          activeSemesterId:
            prev.activeSemesterId === semesterId
              ? nextPrimary?.semesterId || remaining[0]?.semesterId || ''
              : prev.activeSemesterId,
        }));

        if (session && !session.isSimulation) {
          try {
            await removeFirestoreDoc('semesters', semesterId);
          } catch {
            // Fallback bila bukan admin: ubah menjadi arsip
            await upsertFirestoreDoc('semesters', semesterId, {
              ...target,
              status: 'ARSIP',
              closedAtIso: new Date().toISOString(),
            });
          }
        }

        await appendAudit(
          'DELETE_EMPTY_SEMESTER',
          'SEMESTER',
          semesterId,
          `Menghapus semester kosong Tahun Ajaran ${target.academicYearLabel} Semester ${
            target.term === 'GANJIL' ? 'Ganjil' : 'Genap'
          }.`
        );
        notify(
          'success',
          `Semester kosong ${target.academicYearLabel} (${
            target.term === 'GANJIL' ? 'Ganjil' : 'Genap'
          }) berhasil dihapus.`
        );
      },

      onNormalizeSemesters: async () => {
        const running = workspace.semesters.filter((s) => s.status === 'BERJALAN');
        if (running.length <= 1) return;

        const dataCountBySem: Record<string, number> = {};
        const bump = (id?: string) => {
          if (id) dataCountBySem[id] = (dataCountBySem[id] || 0) + 1;
        };
        workspace.classes.forEach((c) => bump(c.semesterId));
        workspace.enrollments.forEach((e) => bump(e.semesterId));
        workspace.assessments.forEach((a) => bump(a.semesterId));
        workspace.scores.forEach((s) => bump(s.semesterId));
        workspace.reportGrades.forEach((r) => bump(r.semesterId));

        const primary = pickPrimaryRunningSemester(running, dataCountBySem);
        if (!primary) return;

        const nowIso = new Date().toISOString();
        const purgeIso = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
        const nextSemesters: SemesterRecord[] = [];

        for (const sem of workspace.semesters) {
          if (sem.status !== 'BERJALAN' || sem.semesterId === primary.semesterId) {
            nextSemesters.push(sem);
            continue;
          }
          if ((dataCountBySem[sem.semesterId] || 0) === 0) {
            if (session && !session.isSimulation) {
              try {
                await removeFirestoreDoc('semesters', sem.semesterId);
              } catch {
                // Fallback ke arsip
                await upsertFirestoreDoc('semesters', sem.semesterId, {
                  ...sem,
                  status: 'ARSIP',
                  closedAtIso: nowIso,
                  filePurgeAfterIso: purgeIso,
                });
                nextSemesters.push({
                  ...sem,
                  status: 'ARSIP',
                  closedAtIso: nowIso,
                  filePurgeAfterIso: purgeIso,
                });
              }
            }
          } else {
            const archived: SemesterRecord = {
              ...sem,
              status: 'ARSIP',
              closedAtIso: sem.closedAtIso || nowIso,
              filePurgeAfterIso: sem.filePurgeAfterIso || purgeIso,
            };
            if (session && !session.isSimulation) {
              await upsertFirestoreDoc('semesters', sem.semesterId, { ...archived });
            }
            nextSemesters.push(archived);
          }
        }

        const sorted = sortSemestersIndonesian(nextSemesters);
        setWorkspace((prev) => ({
          ...prev,
          semesters: sorted,
          activeSemesterId: primary.semesterId,
        }));
        notify(
          'success',
          `Daftar semester disesuaikan ke kalender Indonesia: hanya ${primary.academicYearLabel} (${
            primary.term === 'GANJIL' ? 'Ganjil' : 'Genap'
          }) yang sedang berjalan.`
        );
      },

      onCloseSemester: async (
        semester: SemesterRecord,
        backupFileName?: string,
        sha256?: string
      ) => {
        const closedAtIso = new Date().toISOString();
        const filePurgeAfterIso = new Date(
          Date.now() + 30 * 24 * 60 * 60 * 1000
        ).toISOString();
        const closedSem: SemesterRecord = {
          ...semester,
          status: 'ARSIP',
          closedAtIso,
          filePurgeAfterIso,
        };

        const archiveRec: ArchiveRecord = {
          archiveId: `arc_${semester.semesterId}_${Date.now()}`,
          semesterId: semester.semesterId,
          teacherUid: session?.teacherOwnerUid || 'sim_owner_pak_doni',
          archiveKind: 'SEMESTER_CLOSE',
          fileId: backupFileName || '',
          sha256Checksum: sha256 || '',
          recordCount: workspace.students.length + workspace.scores.length,
          createdAtIso: closedAtIso,
        };

        setWorkspace((prev) => ({
          ...prev,
          semesters: sortSemestersIndonesian(
            prev.semesters.map((s) =>
              s.semesterId === semester.semesterId ? closedSem : s
            )
          ),
          enrollments: prev.enrollments.map((e) =>
            e.semesterId === semester.semesterId
              ? { ...e, status: 'COMPLETED', endDateIso: closedAtIso }
              : e
          ),
          archives: [archiveRec, ...prev.archives],
        }));

        if (session && !session.isSimulation) {
          await upsertFirestoreDoc('semesters', closedSem.semesterId, { ...closedSem });
          await upsertFirestoreDoc('archives', archiveRec.archiveId, { ...archiveRec });
        }

        await appendAudit(
          'CLOSE_SEMESTER',
          'SEMESTER',
          semester.semesterId,
          `Menutup & mengarsipkan Tahun Ajaran ${semester.academicYearLabel} ${semester.term} (retensi file reguler 30 hari s.d. ${filePurgeAfterIso.slice(0, 10)}).`
        );
        notify(
          'success',
          'Semester resmi ditutup menjadi arsip permanen dan paket cadangan otomatis telah disimpan.'
        );
      },

      onRecordBackupArchive: async (fileName: string, sha256: string, recordCount: number) => {
        const rec: ArchiveRecord = {
          archiveId: `arc_bkp_${Date.now()}`,
          semesterId: workspace.activeSemesterId,
          teacherUid: session?.teacherOwnerUid || 'sim_owner_pak_doni',
          archiveKind: 'MANUAL_EXPORT',
          fileId: fileName,
          sha256Checksum: sha256,
          recordCount,
          createdAtIso: new Date().toISOString(),
        };
        setWorkspace((prev) => ({ ...prev, archives: [rec, ...prev.archives] }));
        if (session && !session.isSimulation) {
          await upsertFirestoreDoc('archives', rec.archiveId, { ...rec });
        }
        await appendAudit(
          'EXPORT_FIRESTORE_BACKUP',
          'BACKUP',
          rec.archiveId,
          `Mengekspor cadangan terkontrol ${fileName} (SHA-256 terverifikasi).`
        );
      },

      onUpdateOwnProfileName: async (newDisplayName: string) => {
        const cleanName = newDisplayName.trim().slice(0, 120);
        if (!cleanName) return;

        if (session && !session.isSimulation) {
          const currentUser = auth.currentUser;
          if (currentUser) {
            try {
              await updateProfile(currentUser, { displayName: cleanName });
            } catch {
              // Non-fatal fallback: Firestore & session still updated
            }
          }
          await updateTeacherProfileNameInFirestore(session.uid, cleanName);
        }

        setSession((prev) => (prev ? { ...prev, displayName: cleanName } : prev));
        setWorkspace((prev) => {
          const updated = {
            ...prev,
            teachers: prev.teachers.map((t) =>
              t.uid === session?.uid || t.teacherId === session?.uid
                ? { ...t, fullName: cleanName }
                : t
            ),
          };
          if (session?.uid) {
            saveWorkspaceCache(session.uid, updated);
          }
          return updated;
        });

        await appendAudit(
          'UPDATE_TEACHER_PROFILE',
          'TEACHER',
          session?.uid || 'sim_owner_pak_doni',
          `Memperbarui nama tampilan guru menjadi "${cleanName}".`
        );
        notify('success', `Nama tampilan diperbarui menjadi "${cleanName}".`);
      },

      onUpdateFullTeacherProfile: async (profile, uploadedFile) => {
        const cleanName = profile.fullName.trim().slice(0, 120);
        if (!cleanName) return;

        const targetTeacherUid = session?.uid || 'sim_owner_pak_doni';

        if (session && !session.isSimulation) {
          const currentUser = auth.currentUser;
          if (currentUser) {
            try {
              await updateProfile(currentUser, { displayName: cleanName });
            } catch {
              // Non-fatal fallback
            }
          }
          if (uploadedFile) {
            await createFirestoreDoc('files', uploadedFile.fileId, { ...uploadedFile });
          }
          await updateTeacherFullProfileInFirestore(targetTeacherUid, {
            ...profile,
            fullName: cleanName,
          });
        }

        const nextPublicProfile: TeacherPublicProfileRecord = {
          teacherUid: targetTeacherUid,
          fullName: cleanName,
          ...(profile.gender ? { gender: profile.gender } : {}),
          photoFileId: profile.photoFileId ?? '',
          nip: profile.nip ?? '',
          jabatan: profile.jabatan ?? '',
          subjectName: profile.subjectName ?? '',
          schoolName: profile.schoolName ?? '',
          extraDuties: profile.extraDuties ?? '',
          contactPhone: profile.contactPhone ?? '',
        };

        setSession((prev) => (prev ? { ...prev, displayName: cleanName } : prev));
        setWorkspace((prev) => {
          const updatedTeachers = prev.teachers.map((t) =>
            t.uid === targetTeacherUid || t.teacherId === targetTeacherUid
              ? {
                  ...t,
                  fullName: cleanName,
                  gender: profile.gender ?? t.gender,
                  photoFileId: profile.photoFileId ?? t.photoFileId ?? '',
                  nip: profile.nip ?? t.nip ?? '',
                  jabatan: profile.jabatan ?? t.jabatan ?? '',
                  subjectName: profile.subjectName ?? t.subjectName ?? '',
                  schoolName: profile.schoolName ?? t.schoolName ?? '',
                  extraDuties: profile.extraDuties ?? t.extraDuties ?? '',
                  contactPhone: profile.contactPhone ?? t.contactPhone ?? '',
                }
              : t
          );
          const existingPubs = prev.teacherPublicProfiles || [];
          const hasPub = existingPubs.some((p) => p.teacherUid === targetTeacherUid);
          const updatedPublics = hasPub
            ? existingPubs.map((p) =>
                p.teacherUid === targetTeacherUid ? { ...p, ...nextPublicProfile } : p
              )
            : [nextPublicProfile, ...existingPubs];

          const updated: PaiWorkspaceData = {
            ...prev,
            teachers: updatedTeachers,
            teacherPublicProfiles: updatedPublics,
            files: uploadedFile ? [...prev.files, uploadedFile] : prev.files,
          };
          if (session?.uid) {
            saveWorkspaceCache(session.uid, updated);
          }
          return updated;
        });

        await appendAudit(
          'UPDATE_TEACHER_PROFILE',
          'TEACHER',
          targetTeacherUid,
          `Memperbarui profil lengkap Guru PAI (${cleanName}).`
        );
        if (!uploadedFile) {
          notify('success', 'Profil Guru berhasil disimpan.');
        }
      },

      onSyncGoogleProfileName: async () => {
        const currentUser = auth.currentUser;
        if (!currentUser || !session || session.isSimulation) {
          notify('info', 'Sinkronisasi akun Google hanya tersedia saat masuk dengan akun asli.');
          return null;
        }
        try {
          googleProvider.setCustomParameters({
            ...(currentUser.email ? { login_hint: currentUser.email } : {}),
            prompt: 'select_account',
          });
          const result = await reauthenticateWithPopup(currentUser, googleProvider);
          const additional = getAdditionalUserInfo(result);
          const profileObj = additional?.profile as Record<string, unknown> | undefined;
          const googleLiveName =
            (typeof profileObj?.name === 'string' ? profileObj.name.trim() : '') ||
            result.user.providerData
              .find((p) => p.providerId === 'google.com')
              ?.displayName?.trim() ||
            result.user.displayName?.trim() ||
            '';

          if (!googleLiveName) {
            notify('error', 'Nama pada akun Google tidak terbaca.');
            return null;
          }

          const cleanName = googleLiveName.slice(0, 120);
          try {
            await updateProfile(result.user, { displayName: cleanName });
          } catch {
            // Non-fatal
          }
          await updateTeacherProfileNameInFirestore(currentUser.uid, cleanName);

          setSession((prev) => (prev ? { ...prev, displayName: cleanName } : prev));
          setWorkspace((prev) => {
            const updated = {
              ...prev,
              teachers: prev.teachers.map((t) =>
                t.uid === currentUser.uid || t.teacherId === currentUser.uid
                  ? { ...t, fullName: cleanName }
                  : t
              ),
            };
            saveWorkspaceCache(currentUser.uid, updated);
            return updated;
          });

          await appendAudit(
            'SYNC_GOOGLE_PROFILE',
            'TEACHER',
            currentUser.uid,
            `Menyinkronkan nama profil dari Akun Google menjadi "${cleanName}".`
          );
          notify('success', `Nama berhasil disinkronkan dari Akun Google: "${cleanName}".`);
          return cleanName;
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          if (!msg.includes('auth/popup-closed-by-user')) {
            notify('error', 'Gagal menyinkronkan nama dari Akun Google. Pastikan pop-up diizinkan.');
          }
          return null;
        }
      },
    }),
    [isReadOnlySemester, session, workspace, notify, appendAudit, emitRealtimeNotification]
  );

  // Optimistic Class Access Toggle with Rollback on Error (BR-38, EC-26)
  const handleToggleClassAccess = async (cls: SchoolClassRecord) => {
    const prevValue = cls.accessOpened;
    const updated = { ...cls, accessOpened: !prevValue };
    const nextClasses = workspace.classes.map((c) =>
      c.classId === cls.classId ? updated : c
    );

    setWorkspace((prev) => ({ ...prev, classes: nextClasses }));
    try {
      await syncRosterWithBackend(workspace.students, nextClasses);
      if (session && !session.isSimulation) {
        await upsertFirestoreDoc('classes', cls.classId, { ...updated });
      }
      notify(
        'success',
        updated.accessOpened
          ? `Akses aktivasi siswa Kelas ${cls.className} dibuka.`
          : `Akses aktivasi Kelas ${cls.className} ditutup.`
      );
    } catch {
      // Rollback state on failure (EC-26)
      setWorkspace((prev) => ({
        ...prev,
        classes: prev.classes.map((c) =>
          c.classId === cls.classId ? { ...c, accessOpened: prevValue } : c
        ),
      }));
      notify('error', 'Gagal mengubah status akses kelas. Tampilan dikembalikan ke posisi semula.');
    }
  };

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f4efdf] text-[#14274e]">
        <div className="text-center">
          <p className="text-base font-extrabold">Menyiapkan Kelas PAI Digital...</p>
          <p className="mt-1 text-xs text-[#14274e]/70">
            Pendidikan Agama Islam &amp; Budi Pekerti
          </p>
        </div>
      </div>
    );
  }

  const activeStudentGroups = activeStudentRecord
    ? (workspace.taskGroups || []).filter(
        (g) =>
          g.memberStudentIds.includes(activeStudentRecord.studentId) ||
          Boolean(
            activeStudentRecord.studentUid &&
              g.memberStudentUids.includes(activeStudentRecord.studentUid)
          )
      )
    : [];
  const activeStudentGroupIds = new Set(activeStudentGroups.map((g) => g.groupId));

  return (
    <AppErrorBoundary>
      {/* Pita Penanda Mode Uji Tampilan Siswa (Hanya muncul saat Guru Admin membuka Pratinjau) */}
      {session?.isSimulation && (
        <div className="border-b border-[#14274e]/12 bg-[#e4d8b4]/90 px-3.5 py-2 text-xs text-[#14274e] backdrop-blur-md">
          <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-2">
            <span className="font-extrabold">
              MODE UJI TAMPILAN SISWA — Perubahan tidak memengaruhi data asli:
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  void handleStartAdminStudentPreview(
                    teacherPreviewBackup?.lastLiveConfig || {
                      mode: 'LIVE_SANDBOX',
                      gradeLevel: 'X',
                      includeDrafts: true,
                    }
                  )
                }
                className={`rounded-full px-3 py-1 font-bold transition-colors duration-100 active:scale-95 ${
                  session.teacherOwnerUid !== 'sim_owner_pak_doni'
                    ? 'bg-[#14274e] text-[#f4efdf]'
                    : 'border border-[#14274e]/15 bg-white/90 text-[#14274e]'
                }`}
              >
                Data Kelas Saya
              </button>
              {[
                { id: 'stu_1001' as const, label: 'Contoh: Ahmad (X-E-1)' },
                { id: 'stu_1002' as const, label: 'Contoh: Aisyah (Remedial)' },
                { id: 'stu_1101' as const, label: 'Contoh: Nabila (Lintas Tahun)' },
              ].map((p) => {
                const selected =
                  session.teacherOwnerUid === 'sim_owner_pak_doni' &&
                  session.studentId === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() =>
                      void handleStartAdminStudentPreview({
                        mode: 'SEED_SCENARIO',
                        seedPersona: p.id,
                      })
                    }
                    className={`rounded-full px-3 py-1 font-bold transition-colors duration-100 active:scale-95 ${
                      selected
                        ? 'bg-[#14274e] text-[#f4efdf]'
                        : 'border border-[#14274e]/15 bg-white/90 text-[#14274e]'
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={handleExitStudentPreviewToTeacher}
                className="rounded-full bg-[#059669] px-3.5 py-1 font-extrabold text-white shadow-sm transition-colors duration-100 hover:bg-[#047857] active:scale-95"
              >
                Kembali ke Ruang Kerja Guru
              </button>
            </div>
          </div>
        </div>
      )}

      {!session ? (
        <AuthScreen
          sampleStudents={workspace.students}
          pendingGoogleClaim={pendingGoogleClaim}
          authProgress={authProgress}
          onCancelPendingGoogleClaim={handleCancelPendingGoogleClaim}
          onStudentGoogleAuthenticated={handleStudentGoogleAuthenticated}
        />
      ) : session.role === 'SISWA' && activeStudentRecord ? (
        <StudentWorkspace
          session={session}
          student={activeStudentRecord}
          teacherPublicProfile={
            (workspace.teacherPublicProfiles || []).find(
              (tp) =>
                tp.teacherUid === activeStudentRecord.teacherUid ||
                tp.teacherUid === session.teacherOwnerUid
            ) || (workspace.teacherPublicProfiles || [])[0]
          }
          settings={workspace.settings}
          semesters={workspace.semesters}
          activeSemesterId={workspace.activeSemesterId}
          enrollments={workspace.enrollments}
          chapters={workspace.chapters}
          materials={workspace.materials}
          assessments={workspace.assessments}
          deadlines={workspace.deadlines}
          taskGroups={activeStudentGroups}
          uhQuestions={workspace.uhQuestions}
          uhAnswerKeys={session?.isSimulation ? workspace.uhAnswerKeys : []}
          remedialDays={workspace.settings.remedialDays}
          ownSubmissions={workspace.submissions.filter(
            (sb) =>
              sb.studentId === activeStudentRecord.studentId ||
              (sb.groupId && activeStudentGroupIds.has(sb.groupId)) ||
              (activeStudentRecord.studentUid &&
                sb.sharedStudentUids?.includes(activeStudentRecord.studentUid))
          )}
          ownScores={workspace.scores.filter(
            (sc) => sc.studentId === activeStudentRecord.studentId
          )}
          ownUhAttempts={workspace.uhAttempts.filter(
            (at) => at.studentId === activeStudentRecord.studentId
          )}
          ownPracticeAttempts={workspace.practiceAttempts.filter(
            (pr) => pr.studentId === activeStudentRecord.studentId
          )}
          ownReportGrades={workspace.reportGrades.filter(
            (rg) => rg.studentId === activeStudentRecord.studentId
          )}
          chatRooms={chatRooms}
          simulationMessagesByRoom={simulationMessagesByRoom}
          notifications={notifications}
          notificationReadState={notificationReadStateReady ? notificationReadState : undefined}
          seasonalPrograms={seasonalPrograms}
          seasonalJournals={seasonalJournals}
          seasonalReports={seasonalReports}
          attendanceEntries={attendanceEntries}
          tahfidzTargets={tahfidzTargets}
          tahfidzSubmissions={tahfidzSubmissions.filter(
            (s) => s.studentId === activeStudentRecord.studentId
          )}
          onSubmitTahfidzVideo={handleSubmitStudentTahfidzVideo}
          onSaveSeasonalJournal={handleSaveSeasonalJournal}
          onSubmitSeasonalReport={handleSubmitSeasonalReport}
          onSendChatMessage={handleSendChatMessage}
          onMarkChatRoomRead={handleMarkChatRoomRead}
          onMarkAllNotificationsRead={handleMarkAllNotificationsRead}
          onMarkSingleNotificationRead={handleMarkSingleNotificationRead}
          onSubmitTask={async (submission, uploadedFile) => {
            const safeStudentUid = submission.studentUid || auth.currentUser?.uid || '';
            const normalizedSubmission: SubmissionRecord = {
              ...submission,
              studentUid: safeStudentUid,
            };
            const existingSub = workspace.submissions.some(
              (s) => s.submissionId === normalizedSubmission.submissionId
            );
            const prevSubmissions = workspace.submissions;
            const prevFiles = workspace.files;
            setWorkspace((prev) => {
              const updated: PaiWorkspaceData = {
                ...prev,
                submissions: [
                  ...prev.submissions.filter(
                    (s) => s.submissionId !== normalizedSubmission.submissionId
                  ),
                  normalizedSubmission,
                ],
                files: uploadedFile ? [...prev.files, uploadedFile] : prev.files,
              };
              if (!session.isSimulation && session.uid) {
                saveWorkspaceCache(session.uid, updated);
              }
              return updated;
            });
            if (!session.isSimulation && auth.currentUser) {
              try {
                if (uploadedFile) {
                  try {
                    await createFirestoreDoc('files', uploadedFile.fileId, { ...uploadedFile });
                  } catch (fileMetaErr) {
                    console.warn(
                      'Catatan: metadata files tidak tersimpan, tetapi berkas fisik tetap tertaut di submissions:',
                      fileMetaErr
                    );
                  }
                }
                if (existingSub) {
                  await updateFirestoreDocFields('submissions', normalizedSubmission.submissionId, {
                    studentId: normalizedSubmission.studentId,
                    studentUid: normalizedSubmission.studentUid || '',
                    submittedByStudentId:
                      normalizedSubmission.submittedByStudentId || normalizedSubmission.studentId,
                    submittedByName: (normalizedSubmission.submittedByName || '').slice(0, 120),
                    fileId: normalizedSubmission.fileId || '',
                    fileName: normalizedSubmission.fileName || '',
                    submittedLink: normalizedSubmission.submittedLink || '',
                    studentNote: normalizedSubmission.studentNote || '',
                    submittedAtIso: normalizedSubmission.submittedAtIso,
                    isLate: normalizedSubmission.isLate,
                    daysLate: normalizedSubmission.daysLate,
                    penaltyPercent: normalizedSubmission.penaltyPercent,
                    reuploadCount: normalizedSubmission.reuploadCount,
                    revisionRequested: normalizedSubmission.revisionRequested,
                    lastRequestId: normalizedSubmission.lastRequestId,
                  });
                } else {
                  await createFirestoreDoc('submissions', normalizedSubmission.submissionId, {
                    ...normalizedSubmission,
                  });
                }
              } catch (err) {
                if (session.teacherOwnerUid !== 'sim_owner_pak_doni') {
                  setWorkspace((prev) => ({
                    ...prev,
                    submissions: prevSubmissions,
                    files: prevFiles,
                  }));
                  console.error('Gagal menyimpan pengumpulan tugas ke Firestore:', err);
                  throw err;
                }
              }
            }
            const taskAss = workspace.assessments.find(
              (a) => a.assessmentId === normalizedSubmission.assessmentId
            );
            emitRealtimeNotification({
              recipientScope: 'USER',
              recipientUid: session.teacherOwnerUid,
              classId: normalizedSubmission.classId,
              category: 'TUGAS',
              title: 'Pengumpulan Tugas Baru',
              body: `${activeStudentRecord.fullName} mengumpulkan ${taskAss?.title || 'tugas'}.`,
              targetTab: 'TUGAS_UH',
              targetRefId: `${normalizedSubmission.assessmentId}|${normalizedSubmission.studentId}`,
            });
            if (!session.isSimulation) {
              void emitRealtimeSyncSignal({
                teacherUid: session.teacherOwnerUid,
                scope: 'TEACHER',
                domains: ['submissions', 'notifications'],
              });
              const teammateUids = (normalizedSubmission.sharedStudentUids || []).filter(
                (u) => u && u !== session.uid
              );
              if (teammateUids.length > 0) {
                void emitRealtimeSyncSignal({
                  teacherUid: session.teacherOwnerUid,
                  scope: 'USER',
                  targetUids: teammateUids,
                  domains: ['submissions'],
                });
              }
            }
          }}
          onRecordUhAttempt={async (attempt, autoScoreRecord, skipFirestoreWrite = false) => {
            const safeStudentUid = attempt.studentUid || auth.currentUser?.uid || '';
            const normalizedAttempt: UhAttemptRecord = {
              ...attempt,
              studentUid: safeStudentUid,
            };
            const prevAttempts = workspace.uhAttempts;
            const prevScores = workspace.scores;
            setWorkspace((prev) => {
              const updated: PaiWorkspaceData = {
                ...prev,
                uhAttempts: [
                  ...prev.uhAttempts.filter((a) => a.attemptId !== normalizedAttempt.attemptId),
                  normalizedAttempt,
                ],
                scores: autoScoreRecord
                  ? [
                      ...prev.scores.filter((s) => s.scoreId !== autoScoreRecord.scoreId),
                      autoScoreRecord,
                    ]
                  : prev.scores,
              };
              if (!session.isSimulation && session.uid) {
                saveWorkspaceCache(session.uid, updated);
              }
              return updated;
            });
            if (!skipFirestoreWrite && !session.isSimulation && auth.currentUser) {
              try {
                if (normalizedAttempt.status === 'BERJALAN') {
                  await createFirestoreDoc('uhAttempts', normalizedAttempt.attemptId, {
                    ...normalizedAttempt,
                  });
                } else {
                  await updateFirestoreDocFields('uhAttempts', normalizedAttempt.attemptId, {
                    status: normalizedAttempt.status,
                    submittedAtIso: normalizedAttempt.submittedAtIso || new Date().toISOString(),
                    computedScore: normalizedAttempt.computedScore ?? 0,
                    submitRequestId: normalizedAttempt.submitRequestId || '',
                  });
                }
              } catch (err) {
                if (session.teacherOwnerUid !== 'sim_owner_pak_doni') {
                  setWorkspace((prev) => ({
                    ...prev,
                    uhAttempts: prevAttempts,
                    scores: prevScores,
                  }));
                  console.error('Gagal menyimpan sesi Ulangan Harian ke Firestore:', err);
                  throw err;
                }
              }
            }
            if (!session.isSimulation && auth.currentUser) {
              const isFinished =
                normalizedAttempt.status === 'TERKIRIM' ||
                normalizedAttempt.status === 'OTOMATIS_TERKIRIM';
              if (isFinished) {
                const uhAss = workspace.assessments.find(
                  (a) => a.assessmentId === normalizedAttempt.assessmentId
                );
                emitRealtimeNotification({
                  recipientScope: 'USER',
                  recipientUid: session.teacherOwnerUid,
                  classId: normalizedAttempt.classId,
                  category: 'TUGAS',
                  title: 'Ulangan Harian Selesai',
                  body: `${activeStudentRecord.fullName} menyelesaikan ${uhAss?.title || 'Ulangan Harian'}.`,
                  targetTab: 'TUGAS_UH',
                  targetRefId: normalizedAttempt.assessmentId,
                });
              }
              void emitRealtimeSyncSignal({
                teacherUid: session.teacherOwnerUid,
                scope: 'TEACHER',
                domains: isFinished ? ['uhAttempts', 'scores', 'notifications'] : ['uhAttempts'],
              });
            }
          }}
          onRecordPracticeAttempt={async (practice) => {
            const safeStudentUid = practice.studentUid || auth.currentUser?.uid || '';
            const normalizedPractice: PracticeAttemptRecord = {
              ...practice,
              studentUid: safeStudentUid,
            };
            const exists = workspace.practiceAttempts.some(
              (p) => p.practiceId === normalizedPractice.practiceId
            );
            setWorkspace((prev) => {
              const updated: PaiWorkspaceData = {
                ...prev,
                practiceAttempts: [
                  ...prev.practiceAttempts.filter(
                    (p) => p.practiceId !== normalizedPractice.practiceId
                  ),
                  normalizedPractice,
                ],
              };
              if (!session.isSimulation && session.uid) {
                saveWorkspaceCache(session.uid, updated);
              }
              return updated;
            });
            if (!session.isSimulation && auth.currentUser) {
              try {
                if (exists) {
                  await updateFirestoreDocFields('practiceAttempts', normalizedPractice.practiceId, {
                    attemptCount: normalizedPractice.attemptCount,
                    lastScore: normalizedPractice.lastScore,
                    bestScore: normalizedPractice.bestScore,
                  });
                } else {
                  await createFirestoreDoc('practiceAttempts', normalizedPractice.practiceId, {
                    ...normalizedPractice,
                  });
                }
              } catch (err) {
                if (session.teacherOwnerUid !== 'sim_owner_pak_doni') {
                  console.error('Gagal menyimpan riwayat latihan soal ke Firestore:', err);
                  notify(
                    'error',
                    'Latihan sudah dikoreksi, tetapi riwayatnya gagal tersimpan ke database. Periksa koneksi internet Anda.'
                  );
                }
              }
            }
          }}
          onUpdateStudentProfile={async (updates, uploadedFile) => {
            if (!session.isSimulation && auth.currentUser) {
              if (uploadedFile) {
                await createFirestoreDoc('files', uploadedFile.fileId, { ...uploadedFile });
              }
              await updateStudentOwnProfileInFirestore(activeStudentRecord.studentId, updates);
            }
            setWorkspace((prev) => {
              const updated: PaiWorkspaceData = {
                ...prev,
                students: prev.students.map((s) =>
                  s.studentId === activeStudentRecord.studentId
                    ? {
                        ...s,
                        ...(updates.photoFileId !== undefined
                          ? { photoFileId: updates.photoFileId }
                          : {}),
                        ...(updates.contactPhone !== undefined
                          ? { contactPhone: updates.contactPhone }
                          : {}),
                      }
                    : s
                ),
                files: uploadedFile ? [...prev.files, uploadedFile] : prev.files,
              };
              if (session.uid && !session.isSimulation) {
                saveWorkspaceCache(session.uid, updated);
              }
              return updated;
            });
            if (!uploadedFile) {
              notify('success', 'Data kontak profil Anda berhasil diperbarui.');
            }
          }}
          onChangeStudentPassword={async (oldPassword, newPassword) => {
            if (session.isSimulation) {
              notify('success', 'Simulasi ganti kata sandi siswa berhasil.');
              return;
            }
            const res = await fetch('/api/auth/change-student-password', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                nis: activeStudentRecord.nis,
                oldPassword,
                newPassword,
              }),
            });
            const body = (await res.json()) as { status: string; message?: string };
            if (!res.ok || body.status !== 'ok') {
              throw new Error(body.message || 'Gagal mengganti kata sandi siswa.');
            }
            notify('success', 'Kata sandi Anda berhasil diperbarui.');
          }}
          onNotify={notify}
          onTabActive={handleStudentTabActive}
          onRefreshNotifications={handleRefreshNotifications}
          onRefreshWorkspace={handleRefreshWorkspace}
          refreshingWorkspace={refreshingWorkspace}
          onLogout={async () => {
            if (teacherPreviewBackup) {
              handleExitStudentPreviewToTeacher();
            } else {
              await handleLogout();
            }
          }}
        />
      ) : (
        <TeacherWorkspace
          session={session}
          data={workspace}
          handlers={teacherHandlers}
          chatRooms={chatRooms}
          simulationMessagesByRoom={simulationMessagesByRoom}
          notifications={notifications}
          notificationReadState={notificationReadStateReady ? notificationReadState : undefined}
          seasonalPrograms={seasonalPrograms}
          seasonalJournals={seasonalJournals}
          seasonalReports={seasonalReports}
          attendanceSessions={attendanceSessions}
          attendanceEntries={attendanceEntries}
          tahfidzTargets={tahfidzTargets}
          tahfidzSubmissions={tahfidzSubmissions}
          onSaveTahfidzTarget={handleSaveTahfidzTarget}
          onDeleteTahfidzTarget={handleDeleteTahfidzTarget}
          onGradeTahfidzSubmission={handleGradeTahfidzSubmission}
          onSaveSeasonalProgram={handleSaveSeasonalProgram}
          onDeleteSeasonalProgram={handleDeleteSeasonalProgram}
          onReviewSeasonalReport={handleReviewSeasonalReport}
          onSaveAttendanceSession={handleSaveAttendanceSession}
          onDeleteAttendanceSession={handleDeleteAttendanceSession}
          onSendChatMessage={handleSendChatMessage}
          onMarkChatRoomRead={handleMarkChatRoomRead}
          onToggleChatRoomLock={handleToggleChatRoomLock}
          onMarkAllNotificationsRead={handleMarkAllNotificationsRead}
          onMarkSingleNotificationRead={handleMarkSingleNotificationRead}
          onSendAnnouncement={handleSendAnnouncement}
          onStartStudentPreview={handleStartAdminStudentPreview}
          onSeedPilotData={async () => {
            const seeded = await seedInitialPilotDataToFirestore(session.uid);
            setWorkspace(seeded);
            saveWorkspaceCache(session.uid, seeded);
            notify(
              'success',
              'Data awal Kelas X-E-1 & XI-F-M2-1 berhasil dimuat ke ruang kerja!'
            );
          }}
          onSaveClass={async (cls) => {
            const exists = workspace.classes.some((c) => c.classId === cls.classId);
            const nextClasses = sortSchoolClasses(
              exists
                ? workspace.classes.map((c) => (c.classId === cls.classId ? cls : c))
                : [...workspace.classes, cls]
            );
            setWorkspace((prev) => ({ ...prev, classes: nextClasses }));
            await syncRosterWithBackend(workspace.students, nextClasses);
            if (!session.isSimulation) {
              await upsertFirestoreDoc('classes', cls.classId, { ...cls });
              if (exists) {
                const classStudents = workspace.students.filter((s) => s.activeClassId === cls.classId);
                void syncStudentActivationRosterToFirestore(
                  classStudents,
                  nextClasses,
                  session.teacherOwnerUid
                );
              }
            }
            await appendAudit(
              exists ? 'RENAME_CLASS' : 'CREATE_CLASS',
              'CLASS',
              cls.classId,
              `Menyimpan kelas ${cls.className} (Jenjang ${cls.gradeLevel}).`
            );
            notify('success', `Kelas ${cls.className} berhasil disimpan.`);
          }}
          onToggleClassAccess={handleToggleClassAccess}
          onImportStudentsBatch={async (newStudents, newEnrollments) => {
            const nextStudents = sortStudentsAlphabetically([
              ...workspace.students,
              ...newStudents,
            ]);
            const nextEnrollments = [...workspace.enrollments, ...newEnrollments];
            const newSummaries = newStudents.map((stu) =>
              buildStudentGradeSummary({
                semesterId: workspace.activeSemesterId,
                classId: stu.activeClassId || '',
                gradeLevel: stu.activeGradeLevel,
                studentId: stu.studentId,
                teacherUid: session.teacherOwnerUid,
                settings: workspace.settings,
                publishedAssessments: workspace.assessments,
                studentScores: [],
              })
            );
            setWorkspace((prev) => ({
              ...prev,
              students: nextStudents,
              enrollments: nextEnrollments,
              gradeSummaries: [...prev.gradeSummaries, ...newSummaries],
            }));
            await syncRosterWithBackend(nextStudents, workspace.classes);
            if (!session.isSimulation) {
              for (const stu of newStudents) {
                await upsertFirestoreDoc('students', stu.studentId, { ...stu });
                await upsertFirestoreDoc('studentIdentityIndex', stu.nis, {
                  nis: stu.nis,
                  studentId: stu.studentId,
                  nisn: stu.nisn,
                  failedAttempts: 0,
                  lockedUntilMs: 0,
                });
              }
              await syncStudentActivationRosterToFirestore(
                newStudents,
                workspace.classes,
                session.teacherOwnerUid
              );
              for (const enr of newEnrollments) {
                await upsertFirestoreDoc('classEnrollments', enr.enrollmentId, { ...enr });
              }
            }
            await appendAudit(
              'IMPORT_STUDENTS',
              'STUDENT',
              workspace.activeSemesterId,
              `Mengimpor ${newStudents.length} siswa baru dengan normalisasi NISN 10 digit.`
            );
            notify('success', `${newStudents.length} siswa baru berhasil ditambahkan.`);
          }}
          onUpdateStudentStatusOrClass={async (updatedStu, newEnrollment, revokeMode) => {
            const nextStudents = sortStudentsAlphabetically(
              workspace.students.map((s) =>
                s.studentId === updatedStu.studentId ? updatedStu : s
              )
            );
            setWorkspace((prev) => ({
              ...prev,
              students: nextStudents,
              enrollments: newEnrollment
                ? [
                    ...prev.enrollments.filter(
                      (e) => e.enrollmentId !== newEnrollment.enrollmentId
                    ),
                    newEnrollment,
                  ]
                : prev.enrollments,
            }));

            if (revokeMode) {
              try {
                const token = auth.currentUser ? await auth.currentUser.getIdToken() : '';
                await fetch('/api/auth/revoke-or-reset-student', {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    ...(token ? { Authorization: `Bearer ${token}` } : {}),
                  },
                  body: JSON.stringify({
                    nis: updatedStu.nis,
                    studentId: updatedStu.studentId,
                    mode: revokeMode,
                  }),
                });
              } catch {
                // Non-fatal
              }
            }
            await syncRosterWithBackend(nextStudents, workspace.classes);

            if (!session.isSimulation) {
              await upsertFirestoreDoc('students', updatedStu.studentId, {
                ...updatedStu,
                studentUid: updatedStu.studentUid || '',
                googleEmail: updatedStu.googleEmail || '',
                activeClassId: updatedStu.activeClassId || '',
                activeClassName: updatedStu.activeClassName || '',
                ...(updatedStu.purgeAfterIso
                  ? { purgeAfterIso: updatedStu.purgeAfterIso }
                  : {}),
              });
              await syncStudentActivationRosterToFirestore(
                [updatedStu],
                workspace.classes,
                session.teacherOwnerUid
              );
              if (newEnrollment) {
                await upsertFirestoreDoc('classEnrollments', newEnrollment.enrollmentId, {
                  ...newEnrollment,
                });
              }
            }

            await appendAudit(
              revokeMode || 'UPDATE_STUDENT_CLASS',
              'STUDENT',
              updatedStu.studentId,
              `Memperbarui data/status siswa ${updatedStu.fullName} (NIS ${updatedStu.nis} -> ${updatedStu.status}).`
            );
            notify('success', `Data siswa ${updatedStu.fullName} berhasil diperbarui.`);
          }}
          onToggleEnrollmentVisibility={async (enr) => {
            const updated: ClassEnrollmentRecord = {
              ...enr,
              visibilityToStudent: !enr.visibilityToStudent,
            };
            setWorkspace((prev) => ({
              ...prev,
              enrollments: prev.enrollments.map((e) =>
                e.enrollmentId === enr.enrollmentId ? updated : e
              ),
            }));
            if (!session.isSimulation) {
              await upsertFirestoreDoc('classEnrollments', updated.enrollmentId, {
                ...updated,
              });
            }
            notify('info', 'Visibilitas riwayat kelas siswa telah diperbarui.');
          }}
          onChangeTeacherPassword={async (oldPassword, newPassword) => {
            if (session.isSimulation) {
              notify('success', 'Simulasi ganti kata sandi Guru berhasil.');
              return;
            }
            const current = auth.currentUser;
            if (!current || !current.email) {
              throw new Error(
                'Anda masuk melalui Google Sign-In. Pengaturan sandi akun Google dikelola langsung melalui keamanan akun Google Anda.'
              );
            }
            const hasPasswordProvider = current.providerData.some(
              (p) => p.providerId === 'password'
            );
            if (!hasPasswordProvider) {
              throw new Error(
                'Akun ini terhubung menggunakan Google Sign-In tanpa sandi terpisah.'
              );
            }
            const cred = EmailAuthProvider.credential(current.email, oldPassword);
            await reauthenticateWithCredential(current, cred);
            await updatePassword(current, newPassword);
            notify('success', 'Kata sandi Guru berhasil diperbarui.');
          }}
          onRestoreBackupWorkspace={async (result: BackupRestoreResult) => {
            setWorkspace(result.mergedWorkspace);
            if (!session.isSimulation) {
              saveWorkspaceCache(session.teacherOwnerUid, result.mergedWorkspace);
            }
            await appendAudit(
              'RESTORE_FIRESTORE_BACKUP',
              'BACKUP',
              result.mergedWorkspace.activeSemesterId || 'backup_restore',
              `Memulihkan cadangan ke database baru: ${result.writtenCount} data tersimpan (${result.skippedCount} dilewati), ${result.mergedWorkspace.classes.length} kelas, ${result.mergedWorkspace.students.length} siswa.`
            );
            notify(
              'success',
              `Pemulihan cadangan selesai: ${result.writtenCount} data tersimpan ke database baru.`
            );
          }}
          onMenuActive={handleTeacherMenuActive}
          onRefreshNotifications={handleRefreshNotifications}
          onRefreshWorkspace={handleRefreshWorkspace}
          refreshingWorkspace={refreshingWorkspace}
          onLogout={handleLogout}
        />
      )}

      <OfflineIndicator />
      <ToastHost toasts={toasts} onDismiss={dismissToast} />
    </AppErrorBoundary>
  );
}
