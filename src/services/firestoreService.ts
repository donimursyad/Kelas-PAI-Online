import { auth } from '../lib/firebase';
import type { SealedLiveQuery } from '@neon/realtime/client';
import {
  isNeonRealtimeClientConfigured,
  subscribeSealedLiveQuery,
} from '../lib/neonRealtimeClient';
import {
  notifyLocalRealtimeDomains,
  subscribeRealtimeSignals,
  type RealtimeDomain,
} from '../lib/realtimeClient';
import {
  DEFAULT_SYSTEM_SETTINGS,
  type AcademicYearRecord,
  type ArchiveRecord,
  type AssessmentRecord,
  type AssessmentScoreRecord,
  type AttendanceEntryRecord,
  type AttendanceSessionRecord,
  type AuditLogRecord,
  type ChapterRecord,
  type ChatMessageRecord,
  type ChatRoomRecord,
  type ClassDeadlineRecord,
  type ClassEnrollmentRecord,
  type ClassScheduleRecord,
  type GradeLevel,
  type GradeSummaryRecord,
  type MaterialRecord,
  type NotificationReadStateRecord,
  type NotificationRecord,
  type PaiWorkspaceData,
  type PracticeAttemptRecord,
  type QuestionBankItemRecord,
  type QuestionBankRecord,
  type ReportGradeRecord,
  type ReportTeacherNoteRecord,
  type SchoolClassRecord,
  type SeasonalJournalEntryRecord,
  type SeasonalProgramRecord,
  type SeasonalReportSubmissionRecord,
  type SemesterRecord,
  type StoredFileRecord,
  type StudentRecord,
  type SubmissionRecord,
  type SystemSettingRecord,
  type TahfidzSubmissionRecord,
  type TahfidzTargetRecord,
  type TaskGroupRecord,
  type TeacherPublicProfileRecord,
  type TeacherRecord,
  type TrashItemRecord,
  type UhAnswerKeyRecord,
  type UhAttemptRecord,
  type UhQuestionRecord,
  type UserRole,
} from '../types/domain';
import { createInitialSeedWorkspace } from '../lib/seedData';
import {
  pickPrimaryRunningSemester,
  sortSchoolClasses,
  sortSemestersIndonesian,
  sortStudentsAlphabetically,
} from '../lib/gradingEngine';

export type Unsubscribe = () => void;

function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined && v !== null) {
      out[k] = v;
    }
  }
  return out;
}

export const WORKSPACE_CACHE_TTL_MS = 5 * 60 * 1000;

export interface ExtraWorkspaceCachePayload {
  seasonalPrograms?: SeasonalProgramRecord[];
  seasonalJournals?: SeasonalJournalEntryRecord[];
  seasonalReports?: SeasonalReportSubmissionRecord[];
  attendanceSessions?: AttendanceSessionRecord[];
  attendanceEntries?: AttendanceEntryRecord[];
  tahfidzTargets?: TahfidzTargetRecord[];
  tahfidzSubmissions?: TahfidzSubmissionRecord[];
  notifications?: NotificationRecord[];
}

export function saveWorkspaceCache(uid: string, data: PaiWorkspaceData): void {
  try {
    localStorage.setItem(
      `pai_cache_${uid}`,
      JSON.stringify({ savedAtMs: Date.now(), data })
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function loadWorkspaceCacheWithMeta(uid: string): {
  data: PaiWorkspaceData;
  savedAtMs: number;
} | null {
  try {
    const raw = localStorage.getItem(`pai_cache_${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { savedAtMs: number; data: PaiWorkspaceData };
    if (!parsed.data) return null;
    return {
      savedAtMs: Number(parsed.savedAtMs || 0),
      data: {
        ...parsed.data,
        taskGroups: Array.isArray(parsed.data.taskGroups) ? parsed.data.taskGroups : [],
        questionBanks: Array.isArray(parsed.data.questionBanks) ? parsed.data.questionBanks : [],
        questionBankItems: Array.isArray(parsed.data.questionBankItems)
          ? parsed.data.questionBankItems
          : [],
      },
    };
  } catch {
    return null;
  }
}

export function loadWorkspaceCache(uid: string): PaiWorkspaceData | null {
  return loadWorkspaceCacheWithMeta(uid)?.data ?? null;
}

export function saveExtraWorkspaceCache(uid: string, extra: ExtraWorkspaceCachePayload): void {
  try {
    const prev = loadExtraWorkspaceCache(uid)?.data || {};
    localStorage.setItem(
      `pai_extra_cache_${uid}`,
      JSON.stringify({ savedAtMs: Date.now(), data: { ...prev, ...extra } })
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function loadExtraWorkspaceCache(uid: string): {
  data: ExtraWorkspaceCachePayload;
  savedAtMs: number;
} | null {
  try {
    const raw = localStorage.getItem(`pai_extra_cache_${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      savedAtMs: number;
      data: ExtraWorkspaceCachePayload;
    };
    if (!parsed.data) return null;
    return {
      savedAtMs: Number(parsed.savedAtMs || 0),
      data: parsed.data,
    };
  } catch {
    return null;
  }
}

export function clearWorkspaceCache(uid?: string): void {
  try {
    if (uid) {
      localStorage.removeItem(`pai_cache_${uid}`);
      localStorage.removeItem(`pai_extra_cache_${uid}`);
      localStorage.removeItem(`pai_roster_sync_fp_${uid}`);
    }
  } catch {
    // Ignore
  }
}

async function buildOptionalAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  try {
    if (auth.currentUser) {
      const token = await auth.currentUser.getIdToken();
      if (token) headers.Authorization = `Bearer ${token}`;
    }
  } catch {
    // Non-fatal fallback
  }
  return headers;
}

export class SqlApiError extends Error {
  status: number;
  code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = 'SqlApiError';
    this.status = status;
    this.code = code;
  }
}

function isPreviewHostEnv(): boolean {
  if (import.meta.env.DEV) return true;
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname || '';
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host.endsWith('.run.app') ||
    host.startsWith('ais-')
  );
}

export function isSqlUnavailableError(err: unknown): boolean {
  return (
    err instanceof SqlApiError &&
    (err.status === 503 ||
      err.code === 'ERR_DB_UNAVAILABLE' ||
      err.code === 'ERR_DB_NOT_CONFIGURED' ||
      (err.code === 'ERR_NON_JSON_RESPONSE' && isPreviewHostEnv()))
  );
}

export function isDbNotConfiguredError(err: unknown): boolean {
  return (
    err instanceof SqlApiError &&
    (err.code === 'ERR_DB_NOT_CONFIGURED' ||
      (err.code === 'ERR_NON_JSON_RESPONSE' && isPreviewHostEnv()))
  );
}

async function sqlApiJson<T>(
  path: string,
  options?: {
    method?: 'GET' | 'POST' | 'DELETE';
    body?: unknown;
  }
): Promise<T> {
  const user = auth.currentUser;
  if (!user) {
    throw new SqlApiError('Sesi autentikasi Google belum aktif.', 401, 'ERR_UNAUTHORIZED');
  }
  const token = await user.getIdToken();
  const method = options?.method || 'GET';
  const res = await fetch(path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    ...(method !== 'GET' && options?.body !== undefined
      ? { body: JSON.stringify(options.body) }
      : {}),
  });
  const rawText = await res.text().catch(() => '');
  let json: {
    status?: string;
    code?: string;
    message?: string;
    data?: T;
  } = {};
  let parsedAsJson = false;
  if (rawText) {
    try {
      const parsed = JSON.parse(rawText);
      if (parsed && typeof parsed === 'object') {
        json = parsed as typeof json;
        parsedAsJson = true;
      }
    } catch {
      parsedAsJson = false;
    }
  }
  if (!parsedAsJson) {
    throw new SqlApiError(
      `Respons server tidak berformat JSON (${res.status}).`,
      res.status,
      'ERR_NON_JSON_RESPONSE'
    );
  }
  if (!res.ok || json.status !== 'ok') {
    throw new SqlApiError(
      json.message || `Gagal memproses permintaan (${res.status}).`,
      res.status,
      json.code || 'ERR_HTTP'
    );
  }
  return json.data as T;
}

function createRealtimeSubscription(params: {
  domains: RealtimeDomain[];
  pollIntervalMs?: number;
  fetchFn: () => Promise<void>;
}): Unsubscribe {
  let disposed = false;
  let inFlight = false;

  const triggerFetch = async () => {
    if (disposed || inFlight || !auth.currentUser) return;
    inFlight = true;
    try {
      await params.fetchFn();
    } catch {
      // Non-fatal background sync guard
    } finally {
      inFlight = false;
    }
  };

  void triggerFetch();

  // Sinyal perubahan digabung: beberapa perubahan yang datang berdekatan hanya memicu satu muat ulang
  let pendingFetchTimer: ReturnType<typeof setTimeout> | null = null;
  const scheduleFetch = () => {
    if (pendingFetchTimer) return;
    pendingFetchTimer = setTimeout(() => {
      pendingFetchTimer = null;
      void triggerFetch();
    }, 2500);
  };

  const unsubSignal = subscribeRealtimeSignals(params.domains, () => {
    scheduleFetch();
  });

  const intervalMs = params.pollIntervalMs ?? 300_000;
  const timer =
    intervalMs > 0
      ? setInterval(() => {
          if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
          void triggerFetch();
        }, intervalMs)
      : null;

  const handleVisibility = () => {
    if (!disposed && document.visibilityState === 'visible') {
      void triggerFetch();
    }
  };
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibility);
  }

  return () => {
    disposed = true;
    if (pendingFetchTimer) clearTimeout(pendingFetchTimer);
    unsubSignal();
    if (timer) clearInterval(timer);
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleVisibility);
    }
  };
}

const TABLE_TO_REALTIME_DOMAIN: Record<string, RealtimeDomain> = {
  assessments: 'assessments',
  classDeadlines: 'deadlines',
  uhQuestions: 'uhQuestions',
  materials: 'materials',
  chapters: 'chapters',
  submissions: 'submissions',
  uhAttempts: 'uhAttempts',
  assessmentScores: 'scores',
  reportGrades: 'reportGrades',
  taskGroups: 'taskGroups',
  tahfidzTargets: 'tahfidzTargets',
  tahfidzSubmissions: 'tahfidzSubmissions',
  seasonalPrograms: 'seasonalPrograms',
  seasonalReports: 'seasonalReports',
  seasonalJournals: 'seasonalJournals',
  attendanceSessions: 'attendanceSessions',
  attendanceEntries: 'attendanceEntries',
  notifications: 'notifications',
  semesters: 'semesters',
  systemSettings: 'settings',
  teacherPublicProfiles: 'teacherProfiles',
  chatRooms: 'chatRooms',
  chatMessages: 'chatMessages',
};

function notifyTableMutationLocally(colName: string): void {
  const dom = TABLE_TO_REALTIME_DOMAIN[colName];
  if (dom) {
    notifyLocalRealtimeDomains([dom]);
  }
}

export async function syncRosterWithBackend(
  students: StudentRecord[],
  classes: SchoolClassRecord[],
  isSeedFallback = false,
  teachers?: TeacherRecord[]
): Promise<void> {
  try {
    const headers = await buildOptionalAuthHeaders();
    await fetch('/api/auth/sync-roster', {
      method: 'POST',
      headers,
      body: JSON.stringify({ students, classes, teachers, isSeedFallback }),
    });
  } catch {
    // Non-fatal in offline preview
  }
}

let lastSyncedAnswerKeysSignature = '';

export async function syncAnswerKeysWithBackend(
  answerKeys: UhAnswerKeyRecord[]
): Promise<void> {
  // Lewati jika kunci jawaban tidak berubah sejak sinkronisasi terakhir
  const signature = JSON.stringify(
    answerKeys
      .map((k) => [k.questionId, k.assessmentId, k.correctOption, k.explanation || ''])
      .sort((a, b) => String(a[0]).localeCompare(String(b[0])))
  );
  if (signature === lastSyncedAnswerKeysSignature) return;
  try {
    const headers = await buildOptionalAuthHeaders();
    const res = await fetch('/api/uh/sync-keys', {
      method: 'POST',
      headers,
      body: JSON.stringify({ answerKeys }),
    });
    if (res.ok) lastSyncedAnswerKeysSignature = signature;
  } catch {
    // Non-fatal in offline preview
  }
}

/**
 * Bootstrap Owner Account & Profile in Cloud SQL on first Google Login.
 */
export async function ensureOwnerBootstrapped(
  _uid: string,
  _email: string,
  displayName: string
): Promise<void> {
  await sqlApiJson('/api/db/bootstrap-owner', {
    method: 'POST',
    body: { displayName },
  });
}

export async function updateTeacherProfileNameInFirestore(
  _uid: string,
  newDisplayName: string
): Promise<void> {
  const cleanName = newDisplayName.trim().slice(0, 120);
  if (!cleanName) return;
  await sqlApiJson('/api/db/teacher/update-name', {
    method: 'POST',
    body: { displayName: cleanName },
  });
  notifyLocalRealtimeDomains(['teacherProfiles']);
}

export interface TeacherProfileUpdateInput {
  fullName: string;
  gender?: 'L' | 'P';
  photoFileId?: string;
  nip?: string;
  jabatan?: string;
  subjectName?: string;
  schoolName?: string;
  extraDuties?: string;
  contactPhone?: string;
}

export async function updateTeacherFullProfileInFirestore(
  _uid: string,
  profile: TeacherProfileUpdateInput
): Promise<void> {
  const cleanName = profile.fullName.trim().slice(0, 120);
  if (!cleanName) {
    throw new Error('Nama lengkap tidak boleh kosong.');
  }
  await sqlApiJson('/api/db/teacher/update-profile', {
    method: 'POST',
    body: {
      ...profile,
      fullName: cleanName,
    },
  });
  notifyLocalRealtimeDomains(['teacherProfiles']);
}

export async function updateStudentOwnProfileInFirestore(
  studentId: string,
  fields: { photoFileId?: string; contactPhone?: string }
): Promise<void> {
  await sqlApiJson('/api/db/student/update-own-profile', {
    method: 'POST',
    body: {
      studentId,
      photoFileId: (fields.photoFileId || '').trim().slice(0, 128),
      contactPhone: (fields.contactPhone || '').trim().slice(0, 32),
    },
  });
}

export async function checkIsActiveTeacherByUid(_uid: string): Promise<boolean> {
  try {
    const data = await sqlApiJson<{ isActiveTeacher?: boolean }>('/api/db/check-active-teacher');
    return Boolean(data?.isActiveTeacher);
  } catch {
    return false;
  }
}

export interface UnclaimedClassOptionDto {
  classId: string;
  className: string;
  gradeLevel: 'X' | 'XI' | 'XII';
  unclaimedCount: number;
}

export interface UnclaimedStudentOptionDto {
  studentId: string;
  fullName: string;
  classId: string;
  className: string;
  gradeLevel: 'X' | 'XI' | 'XII';
}

export function buildActivationRosterPayload(
  stu: StudentRecord,
  classById?: Map<string, SchoolClassRecord>,
  classByName?: Map<string, SchoolClassRecord>
): {
  studentId: string;
  teacherUid: string;
  fullName: string;
  classId: string;
  className: string;
  gradeLevel: 'X' | 'XI' | 'XII';
  status: 'AKTIF' | 'PINDAH' | 'LULUS';
  isClaimed: boolean;
  claimedByUid: string;
} | null {
  const clsById = stu.activeClassId ? classById?.get(stu.activeClassId) : undefined;
  const normalizedClassName = (stu.activeClassName || '').trim().toLowerCase();
  const clsByName = !clsById && normalizedClassName ? classByName?.get(normalizedClassName) : undefined;
  const cls = clsById || clsByName;
  const classId = (cls?.classId || stu.activeClassId || '').trim().slice(0, 128);
  const className = (cls?.className || stu.activeClassName || '').trim().slice(0, 64);
  const fullName = (stu.fullName || '').trim().slice(0, 120);
  if (!stu.studentId || !stu.teacherUid || !fullName || !classId || !className) {
    return null;
  }
  const claimedByUid = (stu.studentUid || '').trim().slice(0, 128);
  const isClaimed = Boolean(stu.isActivated || claimedByUid);
  return {
    studentId: stu.studentId,
    teacherUid: stu.teacherUid,
    fullName,
    classId,
    className,
    gradeLevel: cls?.gradeLevel || stu.activeGradeLevel || 'X',
    status: stu.deletedAtIso ? 'PINDAH' : stu.status || 'AKTIF',
    isClaimed,
    claimedByUid: isClaimed ? claimedByUid : '',
  };
}

export async function syncStudentActivationRosterToFirestore(
  students: StudentRecord[],
  classes: SchoolClassRecord[],
  _teacherUidFilter?: string
): Promise<void> {
  if (students.length === 0) return;
  const classById = new Map<string, SchoolClassRecord>();
  const classByName = new Map<string, SchoolClassRecord>();
  classes.forEach((c) => {
    if (!c.deletedAtIso) {
      classById.set(c.classId, c);
      if (c.className) {
        classByName.set(c.className.trim().toLowerCase(), c);
      }
    }
  });

  const items = students
    .filter((s) => !s.deletedAtIso)
    .map((stu) => buildActivationRosterPayload(stu, classById, classByName))
    .filter((x): x is NonNullable<typeof x> => x !== null);

  if (items.length === 0) return;

  try {
    await sqlApiJson('/api/db/roster/sync-activation', {
      method: 'POST',
      body: { items },
    });
  } catch (err) {
    console.warn('Sync studentActivationRoster warning:', err);
  }
}

const UNCLAIMED_OPTIONS_CACHE_KEY = 'pai_unclaimed_student_options_v1';
const UNCLAIMED_OPTIONS_TTL_MS = 90 * 1000;

export function invalidateUnclaimedStudentOptionsCache(): void {
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem(UNCLAIMED_OPTIONS_CACHE_KEY);
    }
  } catch {
    // Ignore
  }
}

export async function fetchUnclaimedStudentOptionsFromFirestore(
  forceRefresh = false
): Promise<{
  classes: UnclaimedClassOptionDto[];
  students: UnclaimedStudentOptionDto[];
}> {
  if (!forceRefresh && typeof sessionStorage !== 'undefined') {
    try {
      const raw = sessionStorage.getItem(UNCLAIMED_OPTIONS_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as {
          savedAtMs: number;
          data: { classes: UnclaimedClassOptionDto[]; students: UnclaimedStudentOptionDto[] };
        };
        if (
          parsed?.data &&
          Array.isArray(parsed.data.classes) &&
          Array.isArray(parsed.data.students) &&
          Date.now() - Number(parsed.savedAtMs || 0) < UNCLAIMED_OPTIONS_TTL_MS
        ) {
          return parsed.data;
        }
      }
    } catch {
      // Ignore cache read error
    }
  }

  const user = auth.currentUser;
  if (!user) {
    return { classes: [], students: [] };
  }
  const idToken = await user.getIdToken();
  const res = await fetch('/api/auth/unclaimed-student-options', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken }),
  });
  const body = (await res.json().catch(() => ({}))) as {
    status?: string;
    message?: string;
    data?: {
      classes?: UnclaimedClassOptionDto[];
      students?: UnclaimedStudentOptionDto[];
    };
  };
  if (!res.ok || body.status !== 'ok' || !body.data) {
    throw new Error(body.message || 'Gagal memuat daftar siswa aktif.');
  }

  const result = {
    classes: body.data.classes || [],
    students: body.data.students || [],
  };
  try {
    if (typeof sessionStorage !== 'undefined' && result.classes.length > 0) {
      sessionStorage.setItem(
        UNCLAIMED_OPTIONS_CACHE_KEY,
        JSON.stringify({ savedAtMs: Date.now(), data: result })
      );
    }
  } catch {
    // Ignore storage quota errors
  }
  return result;
}

export async function claimStudentGoogleLinkInFirestore(
  studentId: string,
  _uid: string,
  _googleEmail: string
): Promise<boolean> {
  const user = auth.currentUser;
  if (!user) return false;
  const idToken = await user.getIdToken();
  const res = await fetch('/api/auth/claim-google-by-name', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      idToken,
      studentId,
      confirmedByStudent: true,
    }),
  });
  if (res.ok) {
    invalidateUnclaimedStudentOptionsCache();
    return true;
  }
  return false;
}

export async function claimStudentActivationDirectlyInFirestore(
  studentId: string,
  uid: string,
  googleEmail: string
): Promise<{
  studentId: string;
  studentUid: string;
  googleEmail: string;
  nis: string;
  fullName: string;
  classId: string;
  className: string;
  gradeLevel: 'X' | 'XI' | 'XII';
}> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Sesi Google Anda berakhir. Silakan masuk ulang.');
  }
  const idToken = await user.getIdToken();
  const res = await fetch('/api/auth/claim-google-by-name', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      idToken,
      studentId,
      confirmedByStudent: true,
    }),
  });
  const body = (await res.json().catch(() => ({}))) as {
    status?: string;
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
    };
  };
  if (!res.ok || body.status !== 'ok' || !body.data) {
    throw new Error(body.message || 'Gagal menautkan akun Google ke data siswa.');
  }
  invalidateUnclaimedStudentOptionsCache();
  return {
    studentId: body.data.studentId,
    studentUid: body.data.studentUid || uid,
    googleEmail: body.data.googleEmail || googleEmail.toLowerCase(),
    nis: body.data.nis || '',
    fullName: body.data.fullName || '',
    classId: body.data.classId || '',
    className: body.data.className || '',
    gradeLevel: body.data.gradeLevel || 'X',
  };
}

function computeRosterFingerprint(
  students: StudentRecord[],
  classes: SchoolClassRecord[]
): string {
  const clsSig = classes
    .map(
      (c) =>
        `${c.classId}:${c.className}:${c.gradeLevel}:${c.accessOpened ? 1 : 0}:${c.deletedAtIso ? 1 : 0}`
    )
    .sort()
    .join('|');
  const stuSig = students
    .map(
      (s) =>
        `${s.studentId}:${s.fullName}:${s.activeClassId || ''}:${s.activeGradeLevel}:${s.status}:${s.isActivated ? 1 : 0}:${s.studentUid || ''}:${s.deletedAtIso ? 1 : 0}`
    )
    .sort()
    .join('|');
  const raw = `${clsSig}##${stuSig}`;
  let hash = 2166136261;
  for (let i = 0; i < raw.length; i += 1) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `${raw.length}_${(hash >>> 0).toString(16)}`;
}

/**
 * Load entire Teacher/Owner workspace from Cloud SQL PostgreSQL.
 * Maintenance collections (trashItems, auditLogs, archives) are lazy-loaded on demand.
 */
export async function fetchTeacherWorkspaceFromFirestore(
  teacherUid: string,
  options?: { includeSecondaryMaintenance?: boolean }
): Promise<PaiWorkspaceData> {
  const includeSecondary = options?.includeSecondaryMaintenance ? '1' : '0';
  const qs = new URLSearchParams({
    teacherUid,
    includeSecondary,
  });

  const raw = await sqlApiJson<{
    settings?: SystemSettingRecord;
    academicYears?: AcademicYearRecord[];
    semesters?: SemesterRecord[];
    classes?: SchoolClassRecord[];
    students?: StudentRecord[];
    enrollments?: ClassEnrollmentRecord[];
    teachers?: TeacherRecord[];
    teacherPublicProfiles?: TeacherPublicProfileRecord[];
    chapters?: ChapterRecord[];
    materials?: MaterialRecord[];
    assessments?: AssessmentRecord[];
    deadlines?: ClassDeadlineRecord[];
    taskGroups?: TaskGroupRecord[];
    submissions?: SubmissionRecord[];
    files?: StoredFileRecord[];
    scores?: AssessmentScoreRecord[];
    uhQuestions?: UhQuestionRecord[];
    uhAnswerKeys?: UhAnswerKeyRecord[];
    questionBanks?: QuestionBankRecord[];
    questionBankItems?: QuestionBankItemRecord[];
    uhAttempts?: UhAttemptRecord[];
    practiceAttempts?: PracticeAttemptRecord[];
    gradeSummaries?: GradeSummaryRecord[];
    reportGrades?: ReportGradeRecord[];
    reportTeacherNotes?: ReportTeacherNoteRecord[];
    schedules?: ClassScheduleRecord[];
    trashItems?: TrashItemRecord[];
    auditLogs?: AuditLogRecord[];
    archives?: ArchiveRecord[];
  }>(`/api/db/workspace/teacher?${qs.toString()}`);

  const settings: SystemSettingRecord = raw.settings
    ? {
        ...DEFAULT_SYSTEM_SETTINGS,
        ...raw.settings,
        predicateAutoFromKkm: raw.settings.predicateAutoFromKkm ?? true,
      }
    : { ...DEFAULT_SYSTEM_SETTINGS, teacherUid };

  const academicYears = raw.academicYears || [];
  const semesters = sortSemestersIndonesian(raw.semesters || []);
  const classes = sortSchoolClasses(raw.classes || []);
  const students = sortStudentsAlphabetically(raw.students || []);
  const enrollments = raw.enrollments || [];
  const assessments = raw.assessments || [];
  const deadlines = raw.deadlines || [];
  const submissions = raw.submissions || [];
  const scores = raw.scores || [];
  const gradeSummaries = raw.gradeSummaries || [];
  const reportGrades = raw.reportGrades || [];
  const schedules = raw.schedules || [];
  const teachers = raw.teachers || [];
  const teacherPublicProfiles =
    raw.teacherPublicProfiles ||
    teachers.map((t) => ({
      teacherUid: t.uid,
      fullName: t.fullName,
      ...(t.gender ? { gender: t.gender } : {}),
      ...(t.photoFileId ? { photoFileId: t.photoFileId } : {}),
      ...(t.nip ? { nip: t.nip } : {}),
      ...(t.jabatan ? { jabatan: t.jabatan } : {}),
      ...(t.subjectName ? { subjectName: t.subjectName } : {}),
      ...(t.schoolName ? { schoolName: t.schoolName } : {}),
      ...(t.extraDuties ? { extraDuties: t.extraDuties } : {}),
      ...(t.contactPhone ? { contactPhone: t.contactPhone } : {}),
    }));

  const dataCountBySem: Record<string, number> = {};
  const bumpSemCount = (semId?: string) => {
    if (!semId) return;
    dataCountBySem[semId] = (dataCountBySem[semId] || 0) + 1;
  };
  classes.forEach((c) => bumpSemCount(c.semesterId));
  enrollments.forEach((e) => bumpSemCount(e.semesterId));
  assessments.forEach((a) => bumpSemCount(a.semesterId));
  deadlines.forEach((d) => bumpSemCount(d.semesterId));
  submissions.forEach((s) => bumpSemCount(s.semesterId));
  scores.forEach((sc) => bumpSemCount(sc.semesterId));
  gradeSummaries.forEach((g) => bumpSemCount(g.semesterId));
  reportGrades.forEach((r) => bumpSemCount(r.semesterId));
  schedules.forEach((sch) => bumpSemCount(sch.semesterId));

  const runningSem = pickPrimaryRunningSemester(semesters, dataCountBySem);
  const activeSemesterId = runningSem?.semesterId || '';

  const workspace: PaiWorkspaceData = {
    settings,
    academicYears,
    semesters,
    activeSemesterId,
    classes,
    students,
    enrollments,
    teachers,
    teacherPublicProfiles,
    chapters: (raw.chapters || []).sort((a, b) => a.orderIndex - b.orderIndex),
    materials: (raw.materials || []).sort((a, b) => a.orderIndex - b.orderIndex),
    assessments,
    deadlines,
    taskGroups: raw.taskGroups || [],
    submissions,
    files: raw.files || [],
    scores,
    uhQuestions: (raw.uhQuestions || []).sort((a, b) => a.orderIndex - b.orderIndex),
    uhAnswerKeys: raw.uhAnswerKeys || [],
    questionBanks: raw.questionBanks || [],
    questionBankItems: (raw.questionBankItems || []).sort((a, b) => a.orderIndex - b.orderIndex),
    uhAttempts: raw.uhAttempts || [],
    practiceAttempts: raw.practiceAttempts || [],
    gradeSummaries,
    reportGrades,
    reportTeacherNotes: raw.reportTeacherNotes || [],
    schedules,
    trashItems: raw.trashItems || [],
    auditLogs: (raw.auditLogs || []).sort((a, b) =>
      String(b.createdAtIso || '').localeCompare(String(a.createdAtIso || ''))
    ),
    archives: raw.archives || [],
  };

  await Promise.all([
    syncRosterWithBackend(students, classes, false, teachers),
    syncAnswerKeysWithBackend(workspace.uhAnswerKeys),
  ]);

  try {
    const fpKey = `pai_roster_sync_fp_${teacherUid}`;
    const nextFp = computeRosterFingerprint(students, classes);
    const prevRaw = localStorage.getItem(fpKey);
    let shouldSyncRoster = true;
    if (prevRaw) {
      const parsed = JSON.parse(prevRaw) as { fp?: string; syncedAtMs?: number };
      if (
        parsed.fp === nextFp &&
        Date.now() - Number(parsed.syncedAtMs || 0) < 24 * 60 * 60 * 1000
      ) {
        shouldSyncRoster = false;
      }
    }
    if (shouldSyncRoster) {
      void syncStudentActivationRosterToFirestore(students, classes, teacherUid).then(() => {
        try {
          localStorage.setItem(fpKey, JSON.stringify({ fp: nextFp, syncedAtMs: Date.now() }));
        } catch {
          // Ignore storage errors
        }
      });
    }
  } catch {
    void syncStudentActivationRosterToFirestore(students, classes, teacherUid);
  }

  saveWorkspaceCache(teacherUid, workspace);
  return workspace;
}

/**
 * Load student-scoped workspace from Cloud SQL PostgreSQL (excludes answer keys & private teacher notes).
 */
export async function fetchStudentWorkspaceFromFirestore(
  uid: string,
  lookupHint?: {
    studentId: string;
    nis: string;
    fullName: string;
    googleEmail?: string;
    classId?: string;
    className?: string;
    gradeLevel?: 'X' | 'XI' | 'XII';
  },
  _options?: { forceClaimCheck?: boolean }
): Promise<{ student: StudentRecord; workspace: PaiWorkspaceData } | null> {
  const qs = new URLSearchParams();
  if (lookupHint?.studentId) {
    qs.set('studentId', lookupHint.studentId);
  }
  const suffix = qs.toString() ? `?${qs.toString()}` : '';

  const payload = await sqlApiJson<{
    student: StudentRecord;
    settings?: SystemSettingRecord;
    semesters?: SemesterRecord[];
    chapters?: ChapterRecord[];
    materials?: MaterialRecord[];
    assessments?: AssessmentRecord[];
    deadlines?: ClassDeadlineRecord[];
    uhQuestions?: UhQuestionRecord[];
    teacherPublicProfiles?: TeacherPublicProfileRecord[];
    enrollments?: ClassEnrollmentRecord[];
    submissions?: SubmissionRecord[];
    scores?: AssessmentScoreRecord[];
    uhAttempts?: UhAttemptRecord[];
    practiceAttempts?: PracticeAttemptRecord[];
    gradeSummaries?: GradeSummaryRecord[];
    reportGrades?: ReportGradeRecord[];
    taskGroups?: TaskGroupRecord[];
  } | null>(`/api/db/workspace/student${suffix}`);

  if (!payload || !payload.student) return null;

  const student = payload.student;
  const teacherUid = student.teacherUid;
  const settings: SystemSettingRecord = payload.settings
    ? {
        ...DEFAULT_SYSTEM_SETTINGS,
        ...payload.settings,
        predicateAutoFromKkm: payload.settings.predicateAutoFromKkm ?? true,
      }
    : { ...DEFAULT_SYSTEM_SETTINGS, teacherUid };

  const semesters = sortSemestersIndonesian(payload.semesters || []);
  const runningSem = pickPrimaryRunningSemester(semesters);
  const activeSemesterId = runningSem?.semesterId || '';

  const enrollments = payload.enrollments || [];
  const effectiveEnrollments =
    enrollments.length > 0
      ? enrollments
      : student.activeClassId && activeSemesterId
        ? [
            {
              enrollmentId: `enr_fallback_${student.studentId}`,
              studentId: student.studentId,
              studentUid: uid,
              teacherUid,
              classId: student.activeClassId,
              className: student.activeClassName || '',
              academicYearId: runningSem?.academicYearId || '',
              semesterId: activeSemesterId,
              gradeLevel: student.activeGradeLevel,
              status: 'ACTIVE' as const,
              startDateIso: new Date().toISOString(),
              visibilityToStudent: true,
            },
          ]
        : [];

  const workspace: PaiWorkspaceData = {
    settings,
    academicYears: [],
    semesters,
    activeSemesterId,
    classes: [],
    students: [student],
    enrollments: effectiveEnrollments,
    teachers: [],
    teacherPublicProfiles: payload.teacherPublicProfiles || [],
    chapters: (payload.chapters || []).sort((a, b) => a.orderIndex - b.orderIndex),
    materials: (payload.materials || []).sort((a, b) => a.orderIndex - b.orderIndex),
    assessments: payload.assessments || [],
    deadlines: payload.deadlines || [],
    taskGroups: payload.taskGroups || [],
    submissions: payload.submissions || [],
    files: [],
    scores: payload.scores || [],
    uhQuestions: (payload.uhQuestions || []).sort((a, b) => a.orderIndex - b.orderIndex),
    uhAnswerKeys: [],
    questionBanks: [],
    questionBankItems: [],
    uhAttempts: payload.uhAttempts || [],
    practiceAttempts: payload.practiceAttempts || [],
    gradeSummaries: payload.gradeSummaries || [],
    reportGrades: payload.reportGrades || [],
    reportTeacherNotes: [],
    schedules: [],
    trashItems: [],
    auditLogs: [],
    archives: [],
  };

  saveWorkspaceCache(uid, workspace);
  return { student, workspace };
}

/**
 * Seed initial pilot curriculum & sample classes into live Cloud SQL for Owner testing.
 */
export async function seedInitialPilotDataToFirestore(
  teacherUid: string
): Promise<PaiWorkspaceData> {
  const seed = createInitialSeedWorkspace(teacherUid);
  await sqlApiJson('/api/db/seed-pilot', {
    method: 'POST',
    body: { seed },
  });
  return fetchTeacherWorkspaceFromFirestore(teacherUid);
}

/**
 * Append immutable audit log entry (FT-22, BR-30).
 */
export async function writeAuditLogToFirestore(
  entry: Omit<AuditLogRecord, 'createdAtIso'>
): Promise<void> {
  await sqlApiJson('/api/db/audit-log', {
    method: 'POST',
    body: entry,
  });
}

export async function checkDocExistsInBackend(
  colName: string,
  docId: string
): Promise<boolean> {
  const qs = new URLSearchParams({ colName, docId });
  const data = await sqlApiJson<{ exists?: boolean }>(`/api/db/doc/exists?${qs.toString()}`);
  return Boolean(data?.exists);
}

export async function createFirestoreDoc(
  colName: string,
  docId: string,
  payload: Record<string, unknown>
): Promise<void> {
  const cleaned = stripUndefined(payload);
  await sqlApiJson('/api/db/doc/create', {
    method: 'POST',
    body: { colName, docId, payload: cleaned },
  });
  notifyTableMutationLocally(colName);
}

export async function updateFirestoreDocFields(
  colName: string,
  docId: string,
  fields: Record<string, unknown>
): Promise<void> {
  const cleaned = stripUndefined(fields);
  await sqlApiJson('/api/db/doc/update', {
    method: 'POST',
    body: { colName, docId, payload: cleaned },
  });
  notifyTableMutationLocally(colName);
}

export async function upsertFirestoreDoc(
  colName: string,
  docId: string,
  payload: Record<string, unknown>
): Promise<void> {
  const cleaned = stripUndefined(payload);
  await sqlApiJson('/api/db/doc/upsert', {
    method: 'POST',
    body: { colName, docId, payload: cleaned },
  });
  notifyTableMutationLocally(colName);
}

export async function removeFirestoreDoc(colName: string, docId: string): Promise<void> {
  await sqlApiJson('/api/db/doc/remove', {
    method: 'POST',
    body: { colName, docId },
  });
  notifyTableMutationLocally(colName);
}

// =====================================================================
// GELOMBANG B: LIVE CHAT & REAL-TIME NOTIFICATIONS
// =====================================================================

function sanitizeIdSegment(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 48);
}

export function buildClassDiscussionRoomId(classId: string): string {
  return `room_cls_${sanitizeIdSegment(classId)}`;
}

export function buildPrivateChatRoomId(studentId: string, teacherUid: string): string {
  return `room_priv_${sanitizeIdSegment(studentId)}_${sanitizeIdSegment(teacherUid)}`;
}

function sortChatRoomsDesc(rooms: ChatRoomRecord[]): ChatRoomRecord[] {
  return [...rooms].sort((a, b) => {
    const cmp = String(b.lastMessageAtIso || '').localeCompare(String(a.lastMessageAtIso || ''));
    if (cmp !== 0) return cmp;
    if (a.roomType !== b.roomType) {
      return a.roomType === 'CLASS_DISCUSSION' ? -1 : 1;
    }
    return (a.className || '').localeCompare(b.className || '', 'id');
  });
}

function stripNullRowFields<T extends object>(row: T): T {
  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(row as Record<string, unknown>)) {
    if (val !== null && val !== undefined) {
      out[key] = val;
    }
  }
  return out as T;
}

function createNeonLiveOrFallbackSubscription<Row extends object>(params: {
  enabled?: boolean;
  fetchSealedQuery: () => Promise<SealedLiveQuery<Row>>;
  domains: RealtimeDomain[];
  pollIntervalMs?: number;
  fetchFallback: () => Promise<void>;
  onLiveRows: (rows: Row[]) => void;
}): Unsubscribe {
  if (!isNeonRealtimeClientConfigured || params.enabled === false) {
    return createRealtimeSubscription({
      domains: params.domains,
      pollIntervalMs: params.pollIntervalMs,
      fetchFn: params.fetchFallback,
    });
  }

  let disposed = false;
  let fallbackUnsub: Unsubscribe | null = null;
  let liveUnsub: Unsubscribe | null = null;

  const activateFallback = () => {
    if (disposed || fallbackUnsub) return;
    fallbackUnsub = createRealtimeSubscription({
      domains: params.domains,
      pollIntervalMs: params.pollIntervalMs,
      fetchFn: params.fetchFallback,
    });
  };

  liveUnsub = subscribeSealedLiveQuery<Row>({
    fetchSealedQuery: params.fetchSealedQuery,
    onRows: (rows) => {
      if (disposed) return;
      params.onLiveRows(rows.map((r) => stripNullRowFields(r)));
    },
    onFallbackError: () => {
      activateFallback();
    },
  });

  return () => {
    disposed = true;
    liveUnsub?.();
    liveUnsub = null;
    fallbackUnsub?.();
    fallbackUnsub = null;
  };
}

export function subscribeTeacherChatRooms(
  teacherUid: string,
  onData: (rooms: ChatRoomRecord[]) => void
): Unsubscribe {
  if (!teacherUid) return () => {};
  const qs = new URLSearchParams({ teacherUid });
  return createNeonLiveOrFallbackSubscription<ChatRoomRecord>({
    domains: ['chatRooms', 'chatMessages'],
    pollIntervalMs: 300_000,
    fetchSealedQuery: () =>
      sqlApiJson<SealedLiveQuery<ChatRoomRecord>>('/api/neon-realtime/live/chat-rooms', {
        method: 'POST',
        body: { teacherUid },
      }),
    onLiveRows: (rooms) => onData(sortChatRoomsDesc(rooms)),
    fetchFallback: async () => {
      const data = await sqlApiJson<{ rooms?: ChatRoomRecord[] }>(
        `/api/db/chat/rooms?${qs.toString()}`
      );
      onData(sortChatRoomsDesc(data?.rooms || []));
    },
  });
}

export function subscribeStudentChatRooms(
  studentUid: string,
  activeClassId: string | undefined,
  onData: (rooms: ChatRoomRecord[]) => void
): Unsubscribe {
  if (!studentUid && !activeClassId) return () => {};
  const qs = new URLSearchParams();
  if (activeClassId) qs.set('activeClassId', activeClassId);
  const suffix = qs.toString() ? `?${qs.toString()}` : '';

  return createNeonLiveOrFallbackSubscription<ChatRoomRecord>({
    domains: ['chatRooms', 'chatMessages'],
    pollIntervalMs: 300_000,
    fetchSealedQuery: () =>
      sqlApiJson<SealedLiveQuery<ChatRoomRecord>>('/api/neon-realtime/live/chat-rooms', {
        method: 'POST',
        body: { activeClassId },
      }),
    onLiveRows: (rooms) => onData(sortChatRoomsDesc(rooms)),
    fetchFallback: async () => {
      const data = await sqlApiJson<{ rooms?: ChatRoomRecord[] }>(
        `/api/db/chat/rooms${suffix}`
      );
      onData(sortChatRoomsDesc(data?.rooms || []));
    },
  });
}

export function subscribeRoomMessages(
  params: {
    roomId: string;
    roomType: ChatRoomRecord['roomType'];
    teacherUid: string;
    viewerRole: UserRole;
    viewerUid: string;
  },
  onData: (messages: ChatMessageRecord[]) => void
): Unsubscribe {
  if (!params.roomId) return () => {};
  const qs = new URLSearchParams({
    roomId: params.roomId,
    roomType: params.roomType,
    teacherUid: params.teacherUid,
  });

  return createNeonLiveOrFallbackSubscription<ChatMessageRecord>({
    domains: ['chatMessages', 'chatRooms'],
    pollIntervalMs: 90_000,
    fetchSealedQuery: () =>
      sqlApiJson<SealedLiveQuery<ChatMessageRecord>>('/api/neon-realtime/live/chat-messages', {
        method: 'POST',
        body: {
          roomId: params.roomId,
          roomType: params.roomType,
          teacherUid: params.teacherUid,
        },
      }),
    onLiveRows: (messages) => {
      const sorted = [...messages].sort((a, b) =>
        String(a.createdAtIso || '').localeCompare(String(b.createdAtIso || ''))
      );
      onData(sorted);
    },
    fetchFallback: async () => {
      const data = await sqlApiJson<{ messages?: ChatMessageRecord[] }>(
        `/api/db/chat/messages?${qs.toString()}`
      );
      const sorted = [...(data?.messages || [])].sort((a, b) =>
        String(a.createdAtIso || '').localeCompare(String(b.createdAtIso || ''))
      );
      onData(sorted);
    },
  });
}

export async function sendChatMessageToFirestore(params: {
  roomSeed: ChatRoomRecord;
  message: ChatMessageRecord;
}): Promise<void> {
  await sqlApiJson('/api/db/chat/send', {
    method: 'POST',
    body: params,
  });
  notifyLocalRealtimeDomains(['chatRooms', 'chatMessages']);
}

export async function markChatRoomAsReadInFirestore(
  roomId: string,
  viewerRole: UserRole
): Promise<void> {
  try {
    await sqlApiJson('/api/db/chat/read', {
      method: 'POST',
      body: { roomId, viewerRole },
    });
    notifyLocalRealtimeDomains(['chatRooms']);
  } catch {
    // Non-fatal if room doesn't exist yet
  }
}

export async function toggleChatRoomLockInFirestore(
  roomSeed: ChatRoomRecord,
  nextLocked: boolean
): Promise<void> {
  await sqlApiJson('/api/db/chat/lock', {
    method: 'POST',
    body: { roomSeed, nextLocked },
  });
  notifyLocalRealtimeDomains(['chatRooms']);
}

export function subscribeTeacherNotifications(
  teacherUid: string,
  onData: (items: NotificationRecord[]) => void
): Unsubscribe {
  if (!teacherUid) return () => {};
  const qs = new URLSearchParams({ mode: 'teacher', teacherUid });
  return createNeonLiveOrFallbackSubscription<NotificationRecord>({
    domains: ['notifications'],
    pollIntervalMs: 300_000,
    fetchSealedQuery: () =>
      sqlApiJson<SealedLiveQuery<NotificationRecord>>('/api/neon-realtime/live/notifications', {
        method: 'POST',
        body: { mode: 'teacher', teacherUid },
      }),
    onLiveRows: (items) => {
      const sorted = [...items].sort((a, b) =>
        String(b.createdAtIso || '').localeCompare(String(a.createdAtIso || ''))
      );
      onData(sorted);
    },
    fetchFallback: async () => {
      const data = await sqlApiJson<{ items?: NotificationRecord[] }>(
        `/api/db/notifications?${qs.toString()}`
      );
      onData(data?.items || []);
    },
  });
}

export function subscribeStudentNotifications(
  params: {
    uid: string;
    teacherUid: string;
    classId?: string;
    gradeLevel?: GradeLevel;
  },
  onData: (items: NotificationRecord[]) => void
): Unsubscribe {
  if (!params.uid) return () => {};
  const qs = new URLSearchParams({
    mode: 'student',
    teacherUid: params.teacherUid,
  });
  if (params.classId) qs.set('classId', params.classId);
  if (params.gradeLevel) qs.set('gradeLevel', params.gradeLevel);

  return createNeonLiveOrFallbackSubscription<NotificationRecord>({
    domains: ['notifications'],
    pollIntervalMs: 300_000,
    fetchSealedQuery: () =>
      sqlApiJson<SealedLiveQuery<NotificationRecord>>('/api/neon-realtime/live/notifications', {
        method: 'POST',
        body: {
          mode: 'student',
          teacherUid: params.teacherUid,
          classId: params.classId,
          gradeLevel: params.gradeLevel,
        },
      }),
    onLiveRows: (items) => {
      const sorted = [...items].sort((a, b) =>
        String(b.createdAtIso || '').localeCompare(String(a.createdAtIso || ''))
      );
      onData(sorted);
    },
    fetchFallback: async () => {
      const data = await sqlApiJson<{ items?: NotificationRecord[] }>(
        `/api/db/notifications?${qs.toString()}`
      );
      onData(data?.items || []);
    },
  });
}

export function subscribeNotificationReadState(
  uid: string,
  onData: (state: NotificationReadStateRecord | null) => void
): Unsubscribe {
  if (!uid) return () => {};
  return createRealtimeSubscription({
    domains: ['notifications'],
    pollIntervalMs: 300_000,
    fetchFn: async () => {
      const data = await sqlApiJson<{ state?: NotificationReadStateRecord | null }>(
        '/api/db/notifications/read-state'
      );
      onData(data?.state ?? null);
    },
  });
}

export async function createNotificationInFirestore(notif: NotificationRecord): Promise<void> {
  try {
    await sqlApiJson('/api/db/notifications/create', {
      method: 'POST',
      body: notif,
    });
    notifyLocalRealtimeDomains(['notifications']);
  } catch (err) {
    console.warn('createNotificationInFirestore warning:', err);
  }
}

export async function upsertNotificationReadStateInFirestore(
  uid: string,
  readNotifIds: string[],
  directNotifIdsToMark?: string[],
  markAll?: boolean
): Promise<void> {
  if (!uid) return;
  try {
    await sqlApiJson('/api/db/notifications/read-state', {
      method: 'POST',
      body: { readNotifIds, directNotifIdsToMark, markAll: Boolean(markAll) },
    });
  } catch (err) {
    console.warn('upsertNotificationReadStateInFirestore warning:', err);
  }
}

// ============================================================================
// Gelombang C: Menu Situasional (Kegiatan Ramadhan & Program Non-Rapor)
// ============================================================================

export function subscribeTeacherSeasonalPrograms(
  teacherUid: string,
  onData: (programs: SeasonalProgramRecord[]) => void
): Unsubscribe {
  if (!teacherUid) return () => {};
  const qs = new URLSearchParams({ teacherUid });
  return createRealtimeSubscription({
    domains: ['seasonalPrograms'],
    pollIntervalMs: 300_000,
    fetchFn: async () => {
      const data = await sqlApiJson<{ programs?: SeasonalProgramRecord[] }>(
        `/api/db/seasonal/data?${qs.toString()}`
      );
      onData(data?.programs || []);
    },
  });
}

export function subscribeStudentSeasonalPrograms(
  teacherUid: string,
  onData: (programs: SeasonalProgramRecord[]) => void
): Unsubscribe {
  const qs = new URLSearchParams();
  if (teacherUid) qs.set('teacherUid', teacherUid);
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return createRealtimeSubscription({
    domains: ['seasonalPrograms'],
    pollIntervalMs: 300_000,
    fetchFn: async () => {
      const data = await sqlApiJson<{ programs?: SeasonalProgramRecord[] }>(
        `/api/db/seasonal/data${suffix}`
      );
      onData(data?.programs || []);
    },
  });
}

export function subscribeTeacherSeasonalJournals(
  teacherUid: string,
  onData: (entries: SeasonalJournalEntryRecord[]) => void
): Unsubscribe {
  if (!teacherUid) return () => {};
  const qs = new URLSearchParams({ teacherUid });
  return createRealtimeSubscription({
    domains: ['seasonalJournals'],
    pollIntervalMs: 300_000,
    fetchFn: async () => {
      const data = await sqlApiJson<{ journals?: SeasonalJournalEntryRecord[] }>(
        `/api/db/seasonal/data?${qs.toString()}`
      );
      onData(data?.journals || []);
    },
  });
}

export function subscribeStudentSeasonalJournals(
  studentUid: string,
  onData: (entries: SeasonalJournalEntryRecord[]) => void
): Unsubscribe {
  if (!studentUid) return () => {};
  return createRealtimeSubscription({
    domains: ['seasonalJournals'],
    pollIntervalMs: 300_000,
    fetchFn: async () => {
      const data = await sqlApiJson<{ journals?: SeasonalJournalEntryRecord[] }>(
        '/api/db/seasonal/data'
      );
      onData(data?.journals || []);
    },
  });
}

export function subscribeTeacherSeasonalReports(
  teacherUid: string,
  onData: (reports: SeasonalReportSubmissionRecord[]) => void
): Unsubscribe {
  if (!teacherUid) return () => {};
  const qs = new URLSearchParams({ teacherUid });
  return createRealtimeSubscription({
    domains: ['seasonalReports'],
    pollIntervalMs: 300_000,
    fetchFn: async () => {
      const data = await sqlApiJson<{ reports?: SeasonalReportSubmissionRecord[] }>(
        `/api/db/seasonal/data?${qs.toString()}`
      );
      onData(data?.reports || []);
    },
  });
}

export function subscribeStudentSeasonalReports(
  studentUid: string,
  onData: (reports: SeasonalReportSubmissionRecord[]) => void
): Unsubscribe {
  if (!studentUid) return () => {};
  return createRealtimeSubscription({
    domains: ['seasonalReports'],
    pollIntervalMs: 300_000,
    fetchFn: async () => {
      const data = await sqlApiJson<{ reports?: SeasonalReportSubmissionRecord[] }>(
        '/api/db/seasonal/data'
      );
      onData(data?.reports || []);
    },
  });
}

export async function saveSeasonalProgramToFirestore(
  program: SeasonalProgramRecord
): Promise<void> {
  const cleanChecklist = program.checklistItems
    .map((c) => c.trim().slice(0, 120))
    .filter(Boolean)
    .slice(0, 20);
  const cleanPrompts = program.reportPrompts
    .map((p) => p.trim().slice(0, 120))
    .filter(Boolean)
    .slice(0, 10);
  const payload = stripUndefined({
    ...program,
    title: program.title.trim().slice(0, 120),
    ...(program.subtitle ? { subtitle: program.subtitle.trim().slice(0, 240) } : {}),
    ...(program.startDate ? { startDate: program.startDate.slice(0, 16) } : {}),
    ...(program.endDate ? { endDate: program.endDate.slice(0, 16) } : {}),
    targetGrades: (program.targetGrades.length > 0 ? program.targetGrades : ['X']).slice(0, 3),
    checklistItems: cleanChecklist,
    reportPrompts: cleanPrompts,
  });
  await upsertFirestoreDoc('seasonalPrograms', program.programId, payload);
}

export async function saveSeasonalJournalToFirestore(
  entry: SeasonalJournalEntryRecord
): Promise<void> {
  const payload = stripUndefined({
    ...entry,
    className: entry.className.trim().slice(0, 64),
    studentName: entry.studentName.trim().slice(0, 120),
    completedChecks: entry.completedChecks
      .map((c) => c.trim().slice(0, 120))
      .filter(Boolean)
      .slice(0, 20),
    ...(entry.quranReadingNote !== undefined
      ? { quranReadingNote: entry.quranReadingNote.trim().slice(0, 200) }
      : {}),
    ...(entry.reflectionNote !== undefined
      ? { reflectionNote: entry.reflectionNote.trim().slice(0, 600) }
      : {}),
  });
  await upsertFirestoreDoc('seasonalJournals', entry.entryId, payload);
}

export async function saveSeasonalReportToFirestore(
  report: SeasonalReportSubmissionRecord,
  isNew: boolean
): Promise<void> {
  if (isNew) {
    const clean = stripUndefined({
      ...report,
      promptTitle: report.promptTitle.trim().slice(0, 120),
      className: report.className.trim().slice(0, 64),
      studentName: report.studentName.trim().slice(0, 120),
      ...(report.summaryText !== undefined
        ? { summaryText: report.summaryText.trim().slice(0, 1200) }
        : {}),
      ...(report.externalLink !== undefined
        ? { externalLink: report.externalLink.trim().slice(0, 500) }
        : {}),
      ...(report.fileId !== undefined ? { fileId: report.fileId } : {}),
      ...(report.fileName !== undefined
        ? { fileName: report.fileName.trim().slice(0, 200) }
        : {}),
      reviewStatus: 'MENUNGGU' as const,
    });
    await createFirestoreDoc('seasonalReports', report.reportId, clean);
    return;
  }

  await updateFirestoreDocFields('seasonalReports', report.reportId, {
    promptTitle: report.promptTitle.trim().slice(0, 120),
    summaryText: (report.summaryText || '').trim().slice(0, 1200),
    externalLink: (report.externalLink || '').trim().slice(0, 500),
    fileId: report.fileId || '',
    fileName: (report.fileName || '').trim().slice(0, 200),
    reviewStatus: 'MENUNGGU',
    submittedAtIso: report.submittedAtIso,
    studentName: report.studentName.trim().slice(0, 120),
    classId: report.classId,
    className: report.className.trim().slice(0, 64),
  });
}

export async function reviewSeasonalReportInFirestore(
  reportId: string,
  reviewStatus: SeasonalReportSubmissionRecord['reviewStatus'],
  teacherNote: string
): Promise<void> {
  await updateFirestoreDocFields('seasonalReports', reportId, {
    reviewStatus,
    teacherNote: teacherNote.trim().slice(0, 300),
  });
}

// ============================================================================
// Gelombang D: Presensi Pertemuan & Jurnal Mengajar KBM PAI
// ============================================================================

export function subscribeTeacherAttendanceSessions(
  teacherUid: string,
  onData: (sessions: AttendanceSessionRecord[]) => void
): Unsubscribe {
  if (!teacherUid) return () => {};
  const qs = new URLSearchParams({ teacherUid });
  return createRealtimeSubscription({
    domains: ['attendanceSessions', 'attendanceEntries'],
    pollIntervalMs: 300_000,
    fetchFn: async () => {
      const data = await sqlApiJson<{ sessions?: AttendanceSessionRecord[] }>(
        `/api/db/attendance/data?${qs.toString()}`
      );
      onData(data?.sessions || []);
    },
  });
}

export function subscribeTeacherAttendanceEntries(
  teacherUid: string,
  onData: (entries: AttendanceEntryRecord[]) => void
): Unsubscribe {
  if (!teacherUid) return () => {};
  const qs = new URLSearchParams({ teacherUid });
  return createRealtimeSubscription({
    domains: ['attendanceEntries', 'attendanceSessions'],
    pollIntervalMs: 300_000,
    fetchFn: async () => {
      const data = await sqlApiJson<{ entries?: AttendanceEntryRecord[] }>(
        `/api/db/attendance/data?${qs.toString()}`
      );
      onData(data?.entries || []);
    },
  });
}

export function subscribeStudentAttendanceEntries(
  studentUid: string,
  onData: (entries: AttendanceEntryRecord[]) => void
): Unsubscribe {
  if (!studentUid) return () => {};
  return createRealtimeSubscription({
    domains: ['attendanceEntries'],
    pollIntervalMs: 300_000,
    fetchFn: async () => {
      const data = await sqlApiJson<{ entries?: AttendanceEntryRecord[] }>(
        '/api/db/attendance/data'
      );
      onData(data?.entries || []);
    },
  });
}

export async function saveAttendanceBatchToFirestore(
  sessionRecord: AttendanceSessionRecord,
  entries: AttendanceEntryRecord[],
  _existingEntryIdSet: Set<string>
): Promise<void> {
  await sqlApiJson('/api/db/attendance/batch', {
    method: 'POST',
    body: { sessionRecord, entries },
  });
  notifyLocalRealtimeDomains(['attendanceSessions', 'attendanceEntries']);
}

export async function deleteAttendanceSessionFromFirestore(
  sessionId: string,
  _entryIds: string[]
): Promise<void> {
  await sqlApiJson('/api/db/attendance/delete', {
    method: 'POST',
    body: { sessionId },
  });
  notifyLocalRealtimeDomains(['attendanceSessions', 'attendanceEntries']);
}

// ============================================================================
// Gelombang E: Setoran Hafalan Al-Qur'an per Jenjang (Tugas Praktik)
// ============================================================================

export function subscribeTeacherTahfidzTargets(
  teacherUid: string,
  onData: (targets: TahfidzTargetRecord[]) => void
): Unsubscribe {
  if (!teacherUid) return () => {};
  const qs = new URLSearchParams({ teacherUid });
  return createRealtimeSubscription({
    domains: ['tahfidzTargets'],
    pollIntervalMs: 300_000,
    fetchFn: async () => {
      const data = await sqlApiJson<{ targets?: TahfidzTargetRecord[] }>(
        `/api/db/tahfidz/data?${qs.toString()}`
      );
      onData(data?.targets || []);
    },
  });
}

export function subscribeStudentTahfidzTargets(
  teacherUid: string,
  onData: (targets: TahfidzTargetRecord[]) => void
): Unsubscribe {
  const qs = new URLSearchParams();
  if (teacherUid) qs.set('teacherUid', teacherUid);
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return createRealtimeSubscription({
    domains: ['tahfidzTargets'],
    pollIntervalMs: 300_000,
    fetchFn: async () => {
      const data = await sqlApiJson<{ targets?: TahfidzTargetRecord[] }>(
        `/api/db/tahfidz/data${suffix}`
      );
      onData(data?.targets || []);
    },
  });
}

export function subscribeTeacherTahfidzSubmissions(
  teacherUid: string,
  onData: (submissions: TahfidzSubmissionRecord[]) => void
): Unsubscribe {
  if (!teacherUid) return () => {};
  const qs = new URLSearchParams({ teacherUid });
  return createRealtimeSubscription({
    domains: ['tahfidzSubmissions'],
    pollIntervalMs: 300_000,
    fetchFn: async () => {
      const data = await sqlApiJson<{ submissions?: TahfidzSubmissionRecord[] }>(
        `/api/db/tahfidz/data?${qs.toString()}`
      );
      onData(data?.submissions || []);
    },
  });
}

export function subscribeStudentTahfidzSubmissions(
  studentUid: string,
  onData: (submissions: TahfidzSubmissionRecord[]) => void
): Unsubscribe {
  if (!studentUid) return () => {};
  return createRealtimeSubscription({
    domains: ['tahfidzSubmissions'],
    pollIntervalMs: 300_000,
    fetchFn: async () => {
      const data = await sqlApiJson<{ submissions?: TahfidzSubmissionRecord[] }>(
        '/api/db/tahfidz/data'
      );
      onData(data?.submissions || []);
    },
  });
}

export async function saveTahfidzTargetToFirestore(target: TahfidzTargetRecord): Promise<void> {
  const cleanGrades = Array.from(new Set(target.targetGrades)).slice(0, 3);
  const safeMaxDuration = Math.max(30, Math.min(300, Math.round(target.maxDurationSec || 300)));
  const safeOrder = Math.max(0, Math.min(500, Math.round(target.orderIndex || 0)));

  const clean = stripUndefined({
    targetId: target.targetId,
    teacherUid: target.teacherUid,
    semesterId: target.semesterId,
    menuTitle: (target.menuTitle || "Setoran Hafalan Qur'an").trim().slice(0, 80),
    surahTitle: target.surahTitle.trim().slice(0, 140),
    ayatRange: (target.ayatRange || '').trim().slice(0, 60),
    arabicExcerpt: (target.arabicExcerpt || '').trim().slice(0, 2500),
    instructions: (target.instructions || '').trim().slice(0, 1200),
    targetGrades: cleanGrades.length > 0 ? cleanGrades : (['X'] as GradeLevel[]),
    isVisibleToStudents: Boolean(target.isVisibleToStudents),
    allowFaceToFace: target.allowFaceToFace !== false,
    allowVideoRecord: target.allowVideoRecord !== false,
    maxDurationSec: safeMaxDuration,
    orderIndex: safeOrder,
    deletedAtIso: target.deletedAtIso ? target.deletedAtIso.slice(0, 40) : '',
  });
  await upsertFirestoreDoc('tahfidzTargets', target.targetId, clean);
}

export async function deleteTahfidzTargetFromFirestore(targetId: string): Promise<void> {
  await updateFirestoreDocFields('tahfidzTargets', targetId, {
    isVisibleToStudents: false,
    deletedAtIso: new Date().toISOString(),
  });
}

export async function saveStudentTahfidzVideoToFirestore(
  submission: TahfidzSubmissionRecord
): Promise<void> {
  const safeDuration = Math.max(0, Math.min(300, Math.round(submission.videoDurationSec || 0)));
  const clean = stripUndefined({
    submissionId: submission.submissionId,
    targetId: submission.targetId,
    surahTitle: submission.surahTitle.trim().slice(0, 140),
    teacherUid: submission.teacherUid,
    semesterId: submission.semesterId,
    classId: submission.classId,
    className: submission.className.trim().slice(0, 64),
    gradeLevel: submission.gradeLevel,
    studentId: submission.studentId,
    studentUid: submission.studentUid || '',
    studentName: submission.studentName.trim().slice(0, 120),
    method: 'VIDEO_REKAM',
    videoFileId: (submission.videoFileId || '').slice(0, 128),
    videoFileName: (submission.videoFileName || '').slice(0, 200),
    videoDurationSec: safeDuration,
    studentNote: (submission.studentNote || '').trim().slice(0, 500),
    status: 'MENUNGGU_PENILAIAN',
    isScorePublished: Boolean(submission.isScorePublished),
    submittedAtIso: submission.submittedAtIso.slice(0, 40),
  });
  await upsertFirestoreDoc('tahfidzSubmissions', submission.submissionId, clean);
}

export async function gradeTahfidzSubmissionInFirestore(
  submission: TahfidzSubmissionRecord
): Promise<void> {
  const hasNumericScore = typeof submission.score === 'number' && !Number.isNaN(submission.score);
  const boundedScore = hasNumericScore
    ? Math.max(0, Math.min(100, Math.round(submission.score! * 100) / 100))
    : undefined;

  const clean = stripUndefined({
    submissionId: submission.submissionId,
    targetId: submission.targetId,
    surahTitle: submission.surahTitle.trim().slice(0, 140),
    teacherUid: submission.teacherUid,
    semesterId: submission.semesterId,
    classId: submission.classId,
    className: submission.className.trim().slice(0, 64),
    gradeLevel: submission.gradeLevel,
    studentId: submission.studentId,
    studentUid: submission.studentUid || '',
    studentName: submission.studentName.trim().slice(0, 120),
    method: submission.method,
    status: submission.status,
    ...(boundedScore !== undefined ? { score: boundedScore } : {}),
    isScorePublished: Boolean(submission.isScorePublished),
    teacherFeedback: (submission.teacherFeedback || '').trim().slice(0, 400),
    submittedAtIso: submission.submittedAtIso.slice(0, 40),
    reviewedAtIso: (submission.reviewedAtIso || new Date().toISOString()).slice(0, 40),
  });
  await upsertFirestoreDoc('tahfidzSubmissions', submission.submissionId, clean);
}

// ============================================================================
// On-Demand Loaders (Lazy Tabs & Cached Fetches)
// ============================================================================

export async function fetchTeacherTrashItemsOnce(teacherUid: string): Promise<TrashItemRecord[]> {
  if (!teacherUid) return [];
  const qs = new URLSearchParams({ kind: 'trashItems', teacherUid });
  const data = await sqlApiJson<{ items?: TrashItemRecord[] }>(
    `/api/db/teacher/maintenance?${qs.toString()}`
  );
  return data?.items || [];
}

export async function fetchTeacherAuditLogsOnce(teacherUid: string): Promise<AuditLogRecord[]> {
  if (!teacherUid) return [];
  const qs = new URLSearchParams({ kind: 'auditLogs', teacherUid });
  const data = await sqlApiJson<{ items?: AuditLogRecord[] }>(
    `/api/db/teacher/maintenance?${qs.toString()}`
  );
  return data?.items || [];
}

export async function fetchTeacherArchivesOnce(teacherUid: string): Promise<ArchiveRecord[]> {
  if (!teacherUid) return [];
  const qs = new URLSearchParams({ kind: 'archives', teacherUid });
  const data = await sqlApiJson<{ items?: ArchiveRecord[] }>(
    `/api/db/teacher/maintenance?${qs.toString()}`
  );
  return data?.items || [];
}

export async function fetchTeacherNotificationsOnce(
  teacherUid: string
): Promise<NotificationRecord[]> {
  if (!teacherUid) return [];
  try {
    const qs = new URLSearchParams({ mode: 'teacher', teacherUid });
    const data = await sqlApiJson<{ items?: NotificationRecord[] }>(
      `/api/db/notifications?${qs.toString()}`
    );
    return data?.items || [];
  } catch (err) {
    console.warn('fetchTeacherNotificationsOnce warning:', err);
    return [];
  }
}

export function subscribeStudentDirectNotifications(
  uid: string,
  teacherUid: string,
  onData: (items: NotificationRecord[]) => void
): Unsubscribe {
  if (!uid) return () => {};
  const qs = new URLSearchParams({
    mode: 'student-direct',
    teacherUid,
  });
  return createRealtimeSubscription({
    domains: ['notifications'],
    pollIntervalMs: 300_000,
    fetchFn: async () => {
      const data = await sqlApiJson<{ items?: NotificationRecord[] }>(
        `/api/db/notifications?${qs.toString()}`
      );
      onData(data?.items || []);
    },
  });
}

export async function fetchStudentBroadcastNotificationsOnce(params: {
  uid: string;
  teacherUid: string;
  classId?: string;
  gradeLevel?: GradeLevel;
}): Promise<NotificationRecord[]> {
  try {
    const qs = new URLSearchParams({
      mode: 'student',
      teacherUid: params.teacherUid,
    });
    if (params.classId) qs.set('classId', params.classId);
    if (params.gradeLevel) qs.set('gradeLevel', params.gradeLevel);
    const data = await sqlApiJson<{ items?: NotificationRecord[] }>(
      `/api/db/notifications?${qs.toString()}`
    );
    return data?.items || [];
  } catch (err) {
    console.warn('fetchStudentBroadcastNotificationsOnce warning:', err);
    return [];
  }
}

export async function fetchTeacherSeasonalDataOnce(teacherUid: string): Promise<{
  programs: SeasonalProgramRecord[];
  journals: SeasonalJournalEntryRecord[];
  reports: SeasonalReportSubmissionRecord[];
}> {
  if (!teacherUid) return { programs: [], journals: [], reports: [] };
  const qs = new URLSearchParams({ teacherUid });
  const data = await sqlApiJson<{
    programs?: SeasonalProgramRecord[];
    journals?: SeasonalJournalEntryRecord[];
    reports?: SeasonalReportSubmissionRecord[];
  }>(`/api/db/seasonal/data?${qs.toString()}`);
  return {
    programs: data?.programs || [],
    journals: data?.journals || [],
    reports: data?.reports || [],
  };
}

export async function fetchTeacherAttendanceDataOnce(teacherUid: string): Promise<{
  sessions: AttendanceSessionRecord[];
  entries: AttendanceEntryRecord[];
}> {
  if (!teacherUid) return { sessions: [], entries: [] };
  const qs = new URLSearchParams({ teacherUid });
  const data = await sqlApiJson<{
    sessions?: AttendanceSessionRecord[];
    entries?: AttendanceEntryRecord[];
  }>(`/api/db/attendance/data?${qs.toString()}`);
  return {
    sessions: data?.sessions || [],
    entries: data?.entries || [],
  };
}

export async function fetchTeacherPendingTahfidzSubmissionsOnce(
  teacherUid: string
): Promise<TahfidzSubmissionRecord[]> {
  if (!teacherUid) return [];
  try {
    const qs = new URLSearchParams({ teacherUid, pendingOnly: '1' });
    const data = await sqlApiJson<{ submissions?: TahfidzSubmissionRecord[] }>(
      `/api/db/tahfidz/data?${qs.toString()}`
    );
    return data?.submissions || [];
  } catch {
    return [];
  }
}

export async function fetchTeacherTahfidzDataOnce(teacherUid: string): Promise<{
  targets: TahfidzTargetRecord[];
  submissions: TahfidzSubmissionRecord[];
}> {
  if (!teacherUid) return { targets: [], submissions: [] };
  const qs = new URLSearchParams({ teacherUid });
  const data = await sqlApiJson<{
    targets?: TahfidzTargetRecord[];
    submissions?: TahfidzSubmissionRecord[];
  }>(`/api/db/tahfidz/data?${qs.toString()}`);
  return {
    targets: data?.targets || [],
    submissions: data?.submissions || [],
  };
}

export async function fetchStudentBootExtraDataOnce(params: {
  uid: string;
  teacherUid: string;
}): Promise<{
  seasonalPrograms: SeasonalProgramRecord[];
  tahfidzTargets: TahfidzTargetRecord[];
  tahfidzSubmissions: TahfidzSubmissionRecord[];
  attendanceEntries: AttendanceEntryRecord[];
}> {
  const qs = new URLSearchParams();
  if (params.teacherUid) qs.set('teacherUid', params.teacherUid);
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  const data = await sqlApiJson<{
    seasonalPrograms?: SeasonalProgramRecord[];
    tahfidzTargets?: TahfidzTargetRecord[];
    tahfidzSubmissions?: TahfidzSubmissionRecord[];
    attendanceEntries?: AttendanceEntryRecord[];
  }>(`/api/db/student/boot-extra${suffix}`);
  return {
    seasonalPrograms: data?.seasonalPrograms || [],
    tahfidzTargets: data?.tahfidzTargets || [],
    tahfidzSubmissions: data?.tahfidzSubmissions || [],
    attendanceEntries: data?.attendanceEntries || [],
  };
}

export async function fetchStudentSeasonalEntriesOnce(studentUid: string): Promise<{
  journals: SeasonalJournalEntryRecord[];
  reports: SeasonalReportSubmissionRecord[];
}> {
  if (!studentUid) return { journals: [], reports: [] };
  const data = await sqlApiJson<{
    journals?: SeasonalJournalEntryRecord[];
    reports?: SeasonalReportSubmissionRecord[];
  }>('/api/db/seasonal/data');
  return {
    journals: data?.journals || [],
    reports: data?.reports || [],
  };
}

// ============================================================================
// Real-Time SSE + Delta Listeners & Targeted Single-Domain Fetchers
// ============================================================================

export function subscribeTeacherCollectionDelta<T>(params: {
  colName: string;
  teacherUid: string;
  isOwner: boolean;
  sinceMs: number;
  onDelta: (items: T[], maxUpdatedAtMs: number, isInitialSnapshot: boolean) => void;
}): Unsubscribe {
  if (!params.teacherUid) return () => {};
  const mappedDomain = TABLE_TO_REALTIME_DOMAIN[params.colName] || 'submissions';
  let cursorMs = Math.max(0, params.sinceMs);
  let isInitial = true;

  return createRealtimeSubscription({
    domains: [mappedDomain],
    pollIntervalMs: 300_000,
    fetchFn: async () => {
      const qs = new URLSearchParams({
        teacherUid: params.teacherUid,
        sinceMs: String(cursorMs),
      });
      const data = await sqlApiJson<{
        items?: T[];
        maxUpdatedAtMs?: number;
      }>(`/api/db/delta/${encodeURIComponent(params.colName)}?${qs.toString()}`);
      const wasInitial = isInitial;
      isInitial = false;
      const items = data?.items || [];
      const nextMs = Math.max(cursorMs, Number(data?.maxUpdatedAtMs || cursorMs));
      cursorMs = nextMs;
      if (items.length > 0) {
        params.onDelta(items, nextMs, wasInitial);
      }
    },
  });
}

export async function fetchTeacherSubmissionsOnce(
  teacherUid: string
): Promise<SubmissionRecord[]> {
  if (!teacherUid) return [];
  const qs = new URLSearchParams({ teacherUid, scope: 'teacher' });
  return sqlApiJson<SubmissionRecord[]>(`/api/db/domain/submissions?${qs.toString()}`);
}

export async function fetchTeacherUhAttemptsOnce(
  teacherUid: string
): Promise<UhAttemptRecord[]> {
  if (!teacherUid) return [];
  const qs = new URLSearchParams({ teacherUid, scope: 'teacher' });
  return sqlApiJson<UhAttemptRecord[]>(`/api/db/domain/uhAttempts?${qs.toString()}`);
}

export async function fetchTeacherScoresOnce(
  teacherUid: string
): Promise<AssessmentScoreRecord[]> {
  if (!teacherUid) return [];
  const qs = new URLSearchParams({ teacherUid, scope: 'teacher' });
  return sqlApiJson<AssessmentScoreRecord[]>(`/api/db/domain/scores?${qs.toString()}`);
}

export async function fetchStudentAssessmentsAndDeadlinesOnce(teacherUid: string): Promise<{
  assessments: AssessmentRecord[];
  deadlines: ClassDeadlineRecord[];
}> {
  const qs = new URLSearchParams({ teacherUid });
  const data = await sqlApiJson<{
    assessments?: AssessmentRecord[];
    deadlines?: ClassDeadlineRecord[];
  }>(`/api/db/domain/assessmentsAndDeadlines?${qs.toString()}`);
  return {
    assessments: data?.assessments || [],
    deadlines: data?.deadlines || [],
  };
}

export async function fetchStudentUhQuestionsOnce(
  teacherUid: string
): Promise<UhQuestionRecord[]> {
  const qs = new URLSearchParams({ teacherUid });
  const data = await sqlApiJson<{ items?: UhQuestionRecord[] }>(
    `/api/db/domain/uhQuestions?${qs.toString()}`
  );
  return (data?.items || []).sort((a, b) => a.orderIndex - b.orderIndex);
}

export async function fetchStudentChaptersAndMaterialsOnce(teacherUid: string): Promise<{
  chapters: ChapterRecord[];
  materials: MaterialRecord[];
}> {
  const qs = new URLSearchParams({ teacherUid });
  const data = await sqlApiJson<{
    chapters?: ChapterRecord[];
    materials?: MaterialRecord[];
  }>(`/api/db/domain/chaptersAndMaterials?${qs.toString()}`);
  return {
    chapters: (data?.chapters || []).sort((a, b) => a.orderIndex - b.orderIndex),
    materials: (data?.materials || []).sort((a, b) => a.orderIndex - b.orderIndex),
  };
}

export async function fetchStudentOwnSubmissionsAndGroupsOnce(
  uid: string,
  teacherUid: string
): Promise<{
  submissions: SubmissionRecord[];
  taskGroups: TaskGroupRecord[];
}> {
  if (!uid) return { submissions: [], taskGroups: [] };
  const qs = new URLSearchParams({ teacherUid });
  const data = await sqlApiJson<{
    submissions?: SubmissionRecord[];
    taskGroups?: TaskGroupRecord[];
  }>(`/api/db/domain/ownSubmissionsAndGroups?${qs.toString()}`);
  return {
    submissions: data?.submissions || [],
    taskGroups: data?.taskGroups || [],
  };
}

export async function fetchStudentOwnScoresOnce(
  uid: string
): Promise<AssessmentScoreRecord[]> {
  if (!uid) return [];
  const data = await sqlApiJson<{ items?: AssessmentScoreRecord[] }>(
    '/api/db/domain/ownScores'
  );
  return data?.items || [];
}

export async function fetchStudentOwnUhAttemptsOnce(
  uid: string
): Promise<UhAttemptRecord[]> {
  if (!uid) return [];
  const data = await sqlApiJson<{ items?: UhAttemptRecord[] }>(
    '/api/db/domain/ownUhAttempts'
  );
  return data?.items || [];
}

export async function fetchStudentOwnReportGradesOnce(
  uid: string
): Promise<ReportGradeRecord[]> {
  if (!uid) return [];
  const data = await sqlApiJson<{ items?: ReportGradeRecord[] }>(
    '/api/db/domain/ownReportGrades'
  );
  return data?.items || [];
}

export async function fetchStudentTahfidzTargetsOnce(
  teacherUid: string
): Promise<TahfidzTargetRecord[]> {
  try {
    const qs = new URLSearchParams();
    if (teacherUid) qs.set('teacherUid', teacherUid);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    const data = await sqlApiJson<{ targets?: TahfidzTargetRecord[] }>(
      `/api/db/tahfidz/data${suffix}`
    );
    return data?.targets || [];
  } catch {
    return [];
  }
}

export async function fetchStudentTahfidzSubmissionsOnce(
  uid: string
): Promise<TahfidzSubmissionRecord[]> {
  if (!uid) return [];
  try {
    const data = await sqlApiJson<{ submissions?: TahfidzSubmissionRecord[] }>(
      '/api/db/tahfidz/data'
    );
    return data?.submissions || [];
  } catch {
    return [];
  }
}

export async function fetchStudentSeasonalProgramsOnce(
  teacherUid: string
): Promise<SeasonalProgramRecord[]> {
  try {
    const qs = new URLSearchParams();
    if (teacherUid) qs.set('teacherUid', teacherUid);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    const data = await sqlApiJson<{ programs?: SeasonalProgramRecord[] }>(
      `/api/db/seasonal/data${suffix}`
    );
    return data?.programs || [];
  } catch {
    return [];
  }
}

export async function fetchStudentAttendanceEntriesOnce(
  uid: string
): Promise<AttendanceEntryRecord[]> {
  if (!uid) return [];
  try {
    const data = await sqlApiJson<{ entries?: AttendanceEntryRecord[] }>(
      '/api/db/attendance/data'
    );
    return data?.entries || [];
  } catch {
    return [];
  }
}

export async function fetchStudentSettingsAndSemestersOnce(teacherUid: string): Promise<{
  settings: SystemSettingRecord | null;
  semesters: SemesterRecord[];
}> {
  const qs = new URLSearchParams({ teacherUid });
  const data = await sqlApiJson<{
    settings?: SystemSettingRecord | null;
    semesters?: SemesterRecord[];
  }>(`/api/db/domain/settingsAndSemesters?${qs.toString()}`);
  return {
    settings: data?.settings ?? null,
    semesters: sortSemestersIndonesian(data?.semesters || []),
  };
}

export async function saveQuestionBatchToSql(
  questions: UhQuestionRecord[],
  answerKeys: UhAnswerKeyRecord[]
): Promise<void> {
  await sqlApiJson('/api/db/questions/batch-upsert', {
    method: 'POST',
    body: { questions, answerKeys },
  });
  notifyTableMutationLocally('uhQuestions');
}

export async function saveQuestionBankToSql(
  bank: QuestionBankRecord,
  items: QuestionBankItemRecord[],
  replaceItems = true
): Promise<void> {
  await sqlApiJson('/api/db/question-bank/save', {
    method: 'POST',
    body: { bank, items, replaceItems },
  });
}

export async function deleteQuestionBankFromSql(bankId: string): Promise<void> {
  await sqlApiJson(`/api/db/question-bank/${encodeURIComponent(bankId)}`, {
    method: 'DELETE',
  });
}

export async function saveUhAttemptDraftToSql(
  attemptId: string,
  draftAnswers: Record<string, string>,
  flaggedQuestionIds: string[]
): Promise<void> {
  await sqlApiJson('/api/db/uh/attempt-draft', {
    method: 'POST',
    body: { attemptId, draftAnswers, flaggedQuestionIds },
  });
}
