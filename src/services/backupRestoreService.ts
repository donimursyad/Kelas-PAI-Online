import {
  normalizeNisn,
  pickPrimaryRunningSemester,
  sortSchoolClasses,
  sortSemestersIndonesian,
  sortStudentsAlphabetically,
} from '../lib/gradingEngine';
import {
  checkDocExistsInBackend,
  createFirestoreDoc,
  syncAnswerKeysWithBackend,
  syncRosterWithBackend,
  syncStudentActivationRosterToFirestore,
  upsertFirestoreDoc,
} from './firestoreService';
import {
  DEFAULT_SYSTEM_SETTINGS,
  type AcademicYearRecord,
  type ArchiveRecord,
  type AssessmentRecord,
  type AssessmentScoreRecord,
  type AttendanceEntryRecord,
  type AttendanceSessionRecord,
  type ChapterRecord,
  type ClassDeadlineRecord,
  type ClassEnrollmentRecord,
  type ClassScheduleRecord,
  type GradeLevel,
  type GradeSummaryRecord,
  type MaterialRecord,
  type PaiWorkspaceData,
  type PracticeAttemptRecord,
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
  type TrashItemRecord,
  type UhAnswerKeyRecord,
  type UhAttemptRecord,
  type UhQuestionRecord,
} from '../types/domain';

export interface ParsedBackupEnvelope {
  fileName: string;
  appName: string;
  backupKind: string;
  exportedAtIso: string;
  rawCollections: Record<string, unknown>;
  counts: {
    academicYears: number;
    semesters: number;
    classes: number;
    students: number;
    enrollments: number;
    chapters: number;
    materials: number;
    assessments: number;
    deadlines: number;
    taskGroups: number;
    submissions: number;
    scores: number;
    uhQuestions: number;
    uhAnswerKeys: number;
    gradeSummaries: number;
    reportGrades: number;
    schedules: number;
    seasonalPrograms: number;
    attendanceSessions: number;
    tahfidzTargets: number;
  };
}

export interface BackupRestorePlan {
  targetTeacherUid: string;
  resetStudentLinks: boolean;
  warnings: string[];
  settings: SystemSettingRecord | null;
  academicYears: AcademicYearRecord[];
  semesters: SemesterRecord[];
  classes: SchoolClassRecord[];
  students: StudentRecord[];
  enrollments: ClassEnrollmentRecord[];
  chapters: ChapterRecord[];
  materials: MaterialRecord[];
  assessments: AssessmentRecord[];
  deadlines: ClassDeadlineRecord[];
  taskGroups: TaskGroupRecord[];
  submissions: SubmissionRecord[];
  files: StoredFileRecord[];
  scores: AssessmentScoreRecord[];
  uhQuestions: UhQuestionRecord[];
  uhAnswerKeys: UhAnswerKeyRecord[];
  uhAttempts: UhAttemptRecord[];
  practiceAttempts: PracticeAttemptRecord[];
  gradeSummaries: GradeSummaryRecord[];
  reportGrades: ReportGradeRecord[];
  reportTeacherNotes: ReportTeacherNoteRecord[];
  schedules: ClassScheduleRecord[];
  trashItems: TrashItemRecord[];
  archives: ArchiveRecord[];
  seasonalPrograms: SeasonalProgramRecord[];
  seasonalJournals: SeasonalJournalEntryRecord[];
  seasonalReports: SeasonalReportSubmissionRecord[];
  attendanceSessions: AttendanceSessionRecord[];
  attendanceEntries: AttendanceEntryRecord[];
  tahfidzTargets: TahfidzTargetRecord[];
  tahfidzSubmissions: TahfidzSubmissionRecord[];
  mergedWorkspace: PaiWorkspaceData;
  totalOperations: number;
}

export interface BackupRestoreResult {
  writtenCount: number;
  skippedCount: number;
  warnings: string[];
  mergedWorkspace: PaiWorkspaceData;
}

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

function isValidId(val: unknown): val is string {
  return typeof val === 'string' && VALID_ID_REGEX.test(val);
}

function clampStr(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function optStr(val: unknown, maxLen: number): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim().slice(0, maxLen);
  return trimmed.length > 0 ? trimmed : undefined;
}

function clampScore(val: unknown, fallback = 0): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(0, Math.min(100, num));
}

function safeNum(val: unknown, fallback = 0): number {
  const num = Number(val);
  return Number.isFinite(num) ? num : fallback;
}

function toGradeLevel(val: unknown): GradeLevel {
  if (val === 'XI' || val === 'XII') return val;
  return 'X';
}

function asArray<T = Record<string, unknown>>(val: unknown): T[] {
  return Array.isArray(val) ? (val as T[]) : [];
}

function sanitizeIdList(val: unknown, maxItems: number): string[] {
  if (!Array.isArray(val)) return [];
  const out: string[] = [];
  for (const item of val) {
    if (typeof item === 'string' && item.trim()) {
      out.push(item.trim().slice(0, 128));
      if (out.length >= maxItems) break;
    }
  }
  return out;
}

function sanitizeNis(raw: unknown, fallbackId: string): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^0-9A-Za-z_-]/g, '')
    .slice(0, 32);
  if (cleaned.length >= 1) return cleaned;
  return fallbackId.replace(/[^0-9A-Za-z_-]/g, '').slice(0, 32) || '0000';
}

function sanitizeNisnStrict(raw: unknown): string {
  const norm = normalizeNisn(String(raw || ''));
  const digits = norm.replace(/\D/g, '');
  if (digits.length === 10) return digits;
  if (digits.length > 10) return digits.slice(-10);
  return digits.padStart(10, '0');
}

function sanitizeIso(val: unknown, fallback: string): string {
  const s = clampStr(val, 40);
  return s.length >= 10 ? s : fallback;
}

async function gunzipFileInBrowser(file: File): Promise<string | null> {
  if (typeof DecompressionStream === 'undefined') return null;
  try {
    const stream = file.stream().pipeThrough(new DecompressionStream('gzip'));
    const text = await new Response(stream).text();
    return text;
  } catch {
    return null;
  }
}

export async function parseBackupFile(
  file: File,
  idToken?: string
): Promise<ParsedBackupEnvelope> {
  const lowerName = file.name.toLowerCase();
  const isGz = lowerName.endsWith('.gz') || file.type === 'application/gzip' || file.type === 'application/x-gzip';

  let parsedJson: unknown = null;

  if (!isGz && (lowerName.endsWith('.json') || file.type === 'application/json')) {
    const text = await file.text();
    parsedJson = JSON.parse(text);
  } else {
    // 1. Try native browser DecompressionStream first (handles large files without serverless upload caps)
    const browserText = await gunzipFileInBrowser(file);
    if (browserText) {
      try {
        parsedJson = JSON.parse(browserText);
      } catch {
        parsedJson = null;
      }
    }

    // 2. Fallback to plain JSON text (in case user renamed file)
    if (!parsedJson && !isGz) {
      try {
        parsedJson = JSON.parse(await file.text());
      } catch {
        parsedJson = null;
      }
    }

    // 3. Fallback to backend zlib.gunzipSync parser
    if (!parsedJson) {
      const form = new FormData();
      form.append('file', file);
      const res = await fetch('/api/admin/backup-parse', {
        method: 'POST',
        headers: idToken ? { Authorization: `Bearer ${idToken}` } : undefined,
        body: form,
      });
      const body = (await res.json().catch(() => ({}))) as {
        status?: string;
        message?: string;
        data?: { parsed?: unknown };
      };
      if (!res.ok || body.status !== 'ok' || !body.data?.parsed) {
        throw new Error(
          body.message ||
            'Berkas cadangan tidak dapat dibaca. Pastikan berkas berasal dari unduhan .json.gz atau .json Kelas PAI Digital.'
        );
      }
      parsedJson = body.data.parsed;
    }
  }

  if (!parsedJson || typeof parsedJson !== 'object' || Array.isArray(parsedJson)) {
    throw new Error('Format berkas cadangan tidak valid (bukan objek JSON).');
  }

  const root = parsedJson as Record<string, unknown>;
  const collections =
    root.collections && typeof root.collections === 'object' && !Array.isArray(root.collections)
      ? (root.collections as Record<string, unknown>)
      : root;

  const getArrLen = (...keys: string[]): number => {
    for (const k of keys) {
      if (Array.isArray(collections[k])) return (collections[k] as unknown[]).length;
    }
    return 0;
  };

  const totalItems =
    getArrLen('academicYears') +
    getArrLen('semesters') +
    getArrLen('classes') +
    getArrLen('students') +
    getArrLen('chapters') +
    getArrLen('materials') +
    getArrLen('assessments') +
    getArrLen('submissions') +
    getArrLen('scores', 'assessmentScores') +
    getArrLen('reportGrades');

  if (totalItems === 0 && !collections.settings && !collections.systemSettings) {
    throw new Error(
      'Berkas cadangan tidak berisi koleksi data Kelas PAI Digital yang dikenali.'
    );
  }

  return {
    fileName: file.name,
    appName: typeof root.app === 'string' ? root.app : 'Kelas PAI Digital',
    backupKind: typeof root.backupKind === 'string' ? root.backupKind : 'BACKUP',
    exportedAtIso:
      typeof root.exportedAtIso === 'string' ? root.exportedAtIso : new Date().toISOString(),
    rawCollections: collections,
    counts: {
      academicYears: getArrLen('academicYears'),
      semesters: getArrLen('semesters'),
      classes: getArrLen('classes'),
      students: getArrLen('students'),
      enrollments: getArrLen('enrollments', 'classEnrollments'),
      chapters: getArrLen('chapters'),
      materials: getArrLen('materials'),
      assessments: getArrLen('assessments'),
      deadlines: getArrLen('deadlines', 'classDeadlines'),
      taskGroups: getArrLen('taskGroups'),
      submissions: getArrLen('submissions'),
      scores: getArrLen('scores', 'assessmentScores'),
      uhQuestions: getArrLen('uhQuestions'),
      uhAnswerKeys: getArrLen('uhAnswerKeys'),
      gradeSummaries: getArrLen('gradeSummaries'),
      reportGrades: getArrLen('reportGrades'),
      schedules: getArrLen('schedules', 'classSchedules'),
      seasonalPrograms: getArrLen('seasonalPrograms'),
      attendanceSessions: getArrLen('attendanceSessions'),
      tahfidzTargets: getArrLen('tahfidzTargets'),
    },
  };
}

function mergeRecordsById<T>(existing: T[], incoming: T[], getId: (item: T) => string): T[] {
  const map = new Map<string, T>();
  for (const item of existing) {
    map.set(getId(item), item);
  }
  for (const item of incoming) {
    map.set(getId(item), item);
  }
  return Array.from(map.values());
}

export function buildBackupRestorePlan(
  envelope: ParsedBackupEnvelope,
  currentWorkspace: PaiWorkspaceData,
  options: {
    targetTeacherUid: string;
    resetStudentLinks: boolean;
  }
): BackupRestorePlan {
  const { targetTeacherUid, resetStudentLinks } = options;
  const col = envelope.rawCollections;
  const warnings: string[] = [];
  const nowIso = new Date().toISOString();

  // 1. Settings (handle single object or array of systemSettings)
  let rawSettings: Record<string, unknown> | null = null;
  if (col.settings && typeof col.settings === 'object' && !Array.isArray(col.settings)) {
    rawSettings = col.settings as Record<string, unknown>;
  } else if (Array.isArray(col.systemSettings)) {
    const arr = col.systemSettings as Record<string, unknown>[];
    rawSettings =
      arr.find((s) => s.settingKey === 'grading' || s.id === 'grading') || arr[0] || null;
  }

  let settings: SystemSettingRecord | null = null;
  if (rawSettings) {
    settings = {
      settingKey: 'grading',
      teacherUid: targetTeacherUid,
      bobotUh: safeNum(rawSettings.bobotUh, DEFAULT_SYSTEM_SETTINGS.bobotUh),
      bobotTugas: safeNum(rawSettings.bobotTugas, DEFAULT_SYSTEM_SETTINGS.bobotTugas),
      bobotPas: safeNum(rawSettings.bobotPas, DEFAULT_SYSTEM_SETTINGS.bobotPas),
      kkmX: safeNum(rawSettings.kkmX, DEFAULT_SYSTEM_SETTINGS.kkmX),
      kkmXI: safeNum(rawSettings.kkmXI, DEFAULT_SYSTEM_SETTINGS.kkmXI),
      kkmXII: safeNum(rawSettings.kkmXII, DEFAULT_SYSTEM_SETTINGS.kkmXII),
      latePenaltyPerDay: safeNum(
        rawSettings.latePenaltyPerDay,
        DEFAULT_SYSTEM_SETTINGS.latePenaltyPerDay
      ),
      maxLatePenalty: safeNum(rawSettings.maxLatePenalty, DEFAULT_SYSTEM_SETTINGS.maxLatePenalty),
      remedialDays: safeNum(rawSettings.remedialDays, DEFAULT_SYSTEM_SETTINGS.remedialDays),
      retentionDays: safeNum(rawSettings.retentionDays, DEFAULT_SYSTEM_SETTINGS.retentionDays),
      caraPenilaianTampil: Boolean(
        rawSettings.caraPenilaianTampil ?? DEFAULT_SYSTEM_SETTINGS.caraPenilaianTampil
      ),
      predicateA: safeNum(rawSettings.predicateA, DEFAULT_SYSTEM_SETTINGS.predicateA),
      predicateB: safeNum(rawSettings.predicateB, DEFAULT_SYSTEM_SETTINGS.predicateB),
      predicateC: safeNum(rawSettings.predicateC, DEFAULT_SYSTEM_SETTINGS.predicateC),
      predicateAutoFromKkm:
        typeof rawSettings.predicateAutoFromKkm === 'boolean'
          ? rawSettings.predicateAutoFromKkm
          : DEFAULT_SYSTEM_SETTINGS.predicateAutoFromKkm,
      ...(typeof rawSettings.predicateAX === 'number' ? { predicateAX: rawSettings.predicateAX } : {}),
      ...(typeof rawSettings.predicateBX === 'number' ? { predicateBX: rawSettings.predicateBX } : {}),
      ...(typeof rawSettings.predicateCX === 'number' ? { predicateCX: rawSettings.predicateCX } : {}),
      ...(typeof rawSettings.predicateAXI === 'number'
        ? { predicateAXI: rawSettings.predicateAXI }
        : {}),
      ...(typeof rawSettings.predicateBXI === 'number'
        ? { predicateBXI: rawSettings.predicateBXI }
        : {}),
      ...(typeof rawSettings.predicateCXI === 'number'
        ? { predicateCXI: rawSettings.predicateCXI }
        : {}),
      ...(typeof rawSettings.predicateAXII === 'number'
        ? { predicateAXII: rawSettings.predicateAXII }
        : {}),
      ...(typeof rawSettings.predicateBXII === 'number'
        ? { predicateBXII: rawSettings.predicateBXII }
        : {}),
      ...(typeof rawSettings.predicateCXII === 'number'
        ? { predicateCXII: rawSettings.predicateCXII }
        : {}),
    };
  }

  // 2. Academic Years
  const academicYears: AcademicYearRecord[] = [];
  for (const r of asArray<Record<string, unknown>>(col.academicYears)) {
    const id = r.academicYearId ?? r.id;
    if (!isValidId(id)) continue;
    const label = clampStr(r.label, 32);
    if (label.length < 4) continue;
    academicYears.push({
      academicYearId: id,
      teacherUid: targetTeacherUid,
      label,
      isCurrent: Boolean(r.isCurrent),
    });
  }

  // 3. Semesters
  const rawSemesters: SemesterRecord[] = [];
  for (const r of asArray<Record<string, unknown>>(col.semesters)) {
    const id = r.semesterId ?? r.id;
    const ayId = r.academicYearId;
    if (!isValidId(id) || !isValidId(ayId)) continue;
    const academicYearLabel = clampStr(r.academicYearLabel, 32);
    if (academicYearLabel.length < 4) continue;
    rawSemesters.push({
      semesterId: id,
      academicYearId: ayId,
      academicYearLabel,
      teacherUid: targetTeacherUid,
      term: r.term === 'GENAP' ? 'GENAP' : 'GANJIL',
      status: r.status === 'ARSIP' ? 'ARSIP' : 'BERJALAN',
      ...(optStr(r.closedAtIso, 40) ? { closedAtIso: optStr(r.closedAtIso, 40) } : {}),
      ...(optStr(r.filePurgeAfterIso, 40)
        ? { filePurgeAfterIso: optStr(r.filePurgeAfterIso, 40) }
        : {}),
    });
  }
  const semesters = sortSemestersIndonesian(rawSemesters);

  // 4. Classes
  const classes: SchoolClassRecord[] = [];
  for (const r of asArray<Record<string, unknown>>(col.classes)) {
    const id = r.classId ?? r.id;
    const ayId = r.academicYearId;
    const semId = r.semesterId;
    if (!isValidId(id) || !isValidId(ayId) || !isValidId(semId)) continue;
    const className = clampStr(r.className, 64);
    if (!className) continue;
    classes.push({
      classId: id,
      academicYearId: ayId,
      semesterId: semId,
      teacherUid: targetTeacherUid,
      gradeLevel: toGradeLevel(r.gradeLevel),
      className,
      isActive: r.isActive !== false,
      accessOpened: Boolean(r.accessOpened),
      activeStudentCount: Math.max(0, safeNum(r.activeStudentCount, 0)),
      ...(optStr(r.deletedAtIso, 40) ? { deletedAtIso: optStr(r.deletedAtIso, 40) } : {}),
    });
  }

  // 5. Students
  const students: StudentRecord[] = [];
  for (const r of asArray<Record<string, unknown>>(col.students)) {
    const id = r.studentId ?? r.id;
    if (!isValidId(id)) continue;
    const fullName = clampStr(r.fullName, 120);
    if (!fullName) continue;
    const nis = sanitizeNis(r.nis, id);
    const nisn = sanitizeNisnStrict(r.nisn);
    const rawStatus = r.status;
    const status =
      rawStatus === 'PINDAH' || rawStatus === 'LULUS' ? rawStatus : ('AKTIF' as const);

    const existingStudentUid = !resetStudentLinks ? optStr(r.studentUid, 128) : undefined;
    const existingGoogleEmail = !resetStudentLinks ? optStr(r.googleEmail, 160) : undefined;
    const activeClassId = optStr(r.activeClassId, 128);
    const activeClassName = optStr(r.activeClassName, 64);
    const photoFileId = optStr(r.photoFileId, 128);
    const contactPhone = optStr(r.contactPhone, 32);
    const purgeAfterIso = optStr(r.purgeAfterIso, 40);
    const deletedAtIso = optStr(r.deletedAtIso, 40);

    students.push({
      studentId: id,
      ...(existingStudentUid ? { studentUid: existingStudentUid } : {}),
      ...(existingGoogleEmail ? { googleEmail: existingGoogleEmail } : {}),
      teacherUid: targetTeacherUid,
      nis,
      nisn,
      fullName,
      gender: r.gender === 'P' ? 'P' : 'L',
      status,
      isActivated: resetStudentLinks ? false : Boolean(r.isActivated),
      ...(activeClassId ? { activeClassId } : {}),
      ...(activeClassName ? { activeClassName } : {}),
      activeGradeLevel: toGradeLevel(r.activeGradeLevel),
      ...(photoFileId ? { photoFileId } : {}),
      ...(contactPhone ? { contactPhone } : {}),
      ...(purgeAfterIso ? { purgeAfterIso } : {}),
      ...(deletedAtIso ? { deletedAtIso } : {}),
    });
  }

  // 6. Enrollments (support both `enrollments` and `classEnrollments`)
  const rawEnrollments = Array.isArray(col.enrollments)
    ? asArray<Record<string, unknown>>(col.enrollments)
    : asArray<Record<string, unknown>>(col.classEnrollments);
  const enrollments: ClassEnrollmentRecord[] = [];
  for (const r of rawEnrollments) {
    const id = r.enrollmentId ?? r.id;
    const stuId = r.studentId;
    const clsId = r.classId;
    const ayId = r.academicYearId;
    const semId = r.semesterId;
    if (
      !isValidId(id) ||
      !isValidId(stuId) ||
      !isValidId(clsId) ||
      !isValidId(ayId) ||
      !isValidId(semId)
    ) {
      continue;
    }
    const className = clampStr(r.className, 64) || 'Kelas';
    const rawStatus = r.status;
    const status =
      rawStatus === 'COMPLETED' ||
      rawStatus === 'TRANSFERRED_CLASS' ||
      rawStatus === 'WITHDRAWN'
        ? rawStatus
        : ('ACTIVE' as const);
    const stUid = !resetStudentLinks ? optStr(r.studentUid, 128) : undefined;
    const endDateIso = optStr(r.endDateIso, 40);

    enrollments.push({
      enrollmentId: id,
      studentId: stuId,
      ...(stUid ? { studentUid: stUid } : {}),
      teacherUid: targetTeacherUid,
      classId: clsId,
      className,
      academicYearId: ayId,
      semesterId: semId,
      gradeLevel: toGradeLevel(r.gradeLevel),
      status,
      startDateIso: sanitizeIso(r.startDateIso, nowIso),
      ...(endDateIso ? { endDateIso } : {}),
      visibilityToStudent: r.visibilityToStudent !== false,
    });
  }

  // 7. Chapters
  const chapters: ChapterRecord[] = [];
  for (const r of asArray<Record<string, unknown>>(col.chapters)) {
    const id = r.chapterId ?? r.id;
    const semId = r.semesterId;
    if (!isValidId(id) || !isValidId(semId)) continue;
    const title = clampStr(r.title, 160);
    if (!title) continue;
    const summary = optStr(r.summary, 500);
    const deletedAtIso = optStr(r.deletedAtIso, 40);
    chapters.push({
      chapterId: id,
      semesterId: semId,
      teacherUid: targetTeacherUid,
      gradeLevel: toGradeLevel(r.gradeLevel),
      orderIndex: safeNum(r.orderIndex, chapters.length + 1),
      title,
      ...(summary ? { summary } : {}),
      ...(deletedAtIso ? { deletedAtIso } : {}),
    });
  }

  // 8. Materials
  const materials: MaterialRecord[] = [];
  for (const r of asArray<Record<string, unknown>>(col.materials)) {
    const id = r.materialId ?? r.id;
    const semId = r.semesterId;
    const chapId = r.chapterId;
    if (!isValidId(id) || !isValidId(semId) || !isValidId(chapId)) continue;
    const title = clampStr(r.title, 180);
    if (!title) continue;
    const contentMode =
      r.contentMode === 'EMBED_LINK' || r.contentMode === 'DRIVE_FILE'
        ? r.contentMode
        : ('ARTICLE' as const);
    const mediaType =
      r.mediaType === 'VIDEO' ||
      r.mediaType === 'PDF' ||
      r.mediaType === 'PPT' ||
      r.mediaType === 'SLIDES' ||
      r.mediaType === 'LINK'
        ? r.mediaType
        : ('ARTIKEL' as const);
    const externalUrl = optStr(r.externalUrl, 1000);
    const sanitizedArticleHtml = optStr(r.sanitizedArticleHtml, 120000);
    const attachmentFileId = optStr(r.attachmentFileId, 128);
    const attachmentFileName = optStr(r.attachmentFileName, 200);
    const deletedAtIso = optStr(r.deletedAtIso, 40);

    materials.push({
      materialId: id,
      semesterId: semId,
      chapterId: chapId,
      teacherUid: targetTeacherUid,
      gradeLevel: toGradeLevel(r.gradeLevel),
      contentMode,
      mediaType,
      title,
      ...(externalUrl ? { externalUrl } : {}),
      ...(sanitizedArticleHtml ? { sanitizedArticleHtml } : {}),
      ...(attachmentFileId ? { attachmentFileId } : {}),
      ...(attachmentFileName ? { attachmentFileName } : {}),
      isPublished: Boolean(r.isPublished),
      orderIndex: safeNum(r.orderIndex, materials.length + 1),
      ...(deletedAtIso ? { deletedAtIso } : {}),
    });
  }

  // 9. Assessments
  const assessments: AssessmentRecord[] = [];
  for (const r of asArray<Record<string, unknown>>(col.assessments)) {
    const id = r.assessmentId ?? r.id;
    const semId = r.semesterId;
    if (!isValidId(id) || !isValidId(semId)) continue;
    const title = clampStr(r.title, 180);
    if (!title) continue;
    const type =
      r.type === 'UH' || r.type === 'PAS' ? r.type : ('TUGAS' as const);
    const uhMethod =
      r.uhMethod === 'DARING' || r.uhMethod === 'LURING' ? r.uhMethod : ('NONE' as const);
    const chapterId = optStr(r.chapterId, 128);
    const instructions = optStr(r.instructions, 5000);
    const deletedAtIso = optStr(r.deletedAtIso, 40);

    assessments.push({
      assessmentId: id,
      semesterId: semId,
      teacherUid: targetTeacherUid,
      gradeLevel: toGradeLevel(r.gradeLevel),
      type,
      ...(chapterId ? { chapterId } : {}),
      title,
      ...(instructions ? { instructions } : {}),
      acceptsFile: Boolean(r.acceptsFile ?? true),
      acceptsLink: Boolean(r.acceptsLink ?? true),
      latePenaltyPerDay: safeNum(r.latePenaltyPerDay, 10),
      maxLatePenalty: safeNum(r.maxLatePenalty, 50),
      uhMethod,
      durationMinutes: safeNum(r.durationMinutes, 45),
      shuffleQuestions: Boolean(r.shuffleQuestions),
      autoRemedialEnabled: Boolean(r.autoRemedialEnabled),
      remedialWindowDays: safeNum(r.remedialWindowDays, 7),
      ...(typeof r.isGroupTask === 'boolean' ? { isGroupTask: r.isGroupTask } : {}),
      isPublished: Boolean(r.isPublished),
      ...(deletedAtIso ? { deletedAtIso } : {}),
    });
  }

  // 10. Class Deadlines
  const rawDeadlines = Array.isArray(col.deadlines)
    ? asArray<Record<string, unknown>>(col.deadlines)
    : asArray<Record<string, unknown>>(col.classDeadlines);
  const deadlines: ClassDeadlineRecord[] = [];
  for (const r of rawDeadlines) {
    const id = r.deadlineId ?? r.id;
    const assId = r.assessmentId;
    const clsId = r.classId;
    const semId = r.semesterId;
    if (!isValidId(id) || !isValidId(assId) || !isValidId(clsId) || !isValidId(semId)) continue;
    const openAtIso = optStr(r.openAtIso, 40);
    deadlines.push({
      deadlineId: id,
      assessmentId: assId,
      classId: clsId,
      semesterId: semId,
      teacherUid: targetTeacherUid,
      ...(openAtIso ? { openAtIso } : {}),
      dueAtIso: sanitizeIso(r.dueAtIso, nowIso),
      scoresPublished: Boolean(r.scoresPublished),
    });
  }

  const validAssessmentIds = new Set([
    ...currentWorkspace.assessments.map((a) => a.assessmentId),
    ...assessments.map((a) => a.assessmentId),
  ]);
  const validClassIds = new Set([
    ...currentWorkspace.classes.map((c) => c.classId),
    ...classes.map((c) => c.classId),
  ]);

  // 11. Task Groups (only keep those referencing valid assessment & class)
  const taskGroups: TaskGroupRecord[] = [];
  for (const r of asArray<Record<string, unknown>>(col.taskGroups)) {
    const id = r.groupId ?? r.id;
    const assId = r.assessmentId;
    const semId = r.semesterId;
    const clsId = r.classId;
    if (
      !isValidId(id) ||
      !isValidId(assId) ||
      !isValidId(semId) ||
      !isValidId(clsId) ||
      !validAssessmentIds.has(assId) ||
      !validClassIds.has(clsId)
    ) {
      continue;
    }
    const leaderStudentId = optStr(r.leaderStudentId, 128);
    taskGroups.push({
      groupId: id,
      assessmentId: assId,
      semesterId: semId,
      classId: clsId,
      teacherUid: targetTeacherUid,
      groupName: clampStr(r.groupName, 80) || 'Kelompok',
      memberStudentIds: sanitizeIdList(r.memberStudentIds, 25),
      memberStudentUids: resetStudentLinks ? [] : sanitizeIdList(r.memberStudentUids, 25),
      memberLabels: sanitizeIdList(r.memberLabels, 25),
      ...(leaderStudentId ? { leaderStudentId } : {}),
    });
  }

  // 12. Submissions
  const submissions: SubmissionRecord[] = [];
  for (const r of asArray<Record<string, unknown>>(col.submissions)) {
    const id = r.submissionId ?? r.id;
    const assId = r.assessmentId;
    const semId = r.semesterId;
    const clsId = r.classId;
    const stuId = r.studentId;
    if (
      !isValidId(id) ||
      !isValidId(assId) ||
      !isValidId(semId) ||
      !isValidId(clsId) ||
      !isValidId(stuId)
    ) {
      continue;
    }
    const lastRequestId = isValidId(r.lastRequestId)
      ? r.lastRequestId
      : `req_bkp_${id}`.slice(0, 128);
    const stUid = !resetStudentLinks ? optStr(r.studentUid, 128) : undefined;
    const fileId = optStr(r.fileId, 128);
    const fileName = optStr(r.fileName, 200);
    const submittedLink = optStr(r.submittedLink, 1000);
    const studentNote = optStr(r.studentNote, 500);
    const revisionNote = optStr(r.revisionNote, 400);
    const groupId = optStr(r.groupId, 128);
    const submittedByStudentId = optStr(r.submittedByStudentId, 128);
    const submittedByName = optStr(r.submittedByName, 120);

    submissions.push({
      submissionId: id,
      assessmentId: assId,
      semesterId: semId,
      classId: clsId,
      studentId: stuId,
      ...(stUid ? { studentUid: stUid } : {}),
      teacherUid: targetTeacherUid,
      ...(fileId ? { fileId } : {}),
      ...(fileName ? { fileName } : {}),
      ...(submittedLink ? { submittedLink } : {}),
      ...(studentNote ? { studentNote } : {}),
      submittedAtIso: sanitizeIso(r.submittedAtIso, nowIso),
      isLate: Boolean(r.isLate),
      daysLate: Math.max(0, safeNum(r.daysLate, 0)),
      penaltyPercent: Math.max(0, safeNum(r.penaltyPercent, 0)),
      penaltyWaivedByTeacher: Boolean(r.penaltyWaivedByTeacher),
      reuploadCount: Math.max(0, safeNum(r.reuploadCount, 0)),
      revisionRequested: Boolean(r.revisionRequested),
      ...(revisionNote ? { revisionNote } : {}),
      isPinnedPortfolio: Boolean(r.isPinnedPortfolio),
      lastRequestId,
      ...(groupId ? { groupId } : {}),
      ...(submittedByStudentId ? { submittedByStudentId } : {}),
      ...(submittedByName ? { submittedByName } : {}),
      sharedStudentUids: resetStudentLinks ? [] : sanitizeIdList(r.sharedStudentUids, 25),
    });
  }

  // 13. Files metadata
  const files: StoredFileRecord[] = [];
  for (const r of asArray<Record<string, unknown>>(col.files)) {
    const id = r.fileId ?? r.id;
    const driveFileId = clampStr(r.driveFileId, 200);
    const originalName = clampStr(r.originalName, 200);
    const mimeType = clampStr(r.mimeType, 120);
    if (!isValidId(id) || !driveFileId || !originalName || mimeType.length < 3) continue;
    const sizeBytes = Math.max(0, Math.min(26214400, safeNum(r.sizeBytes, 0)));
    const category =
      r.category === 'PROFILE_PHOTO' ||
      r.category === 'MATERIAL_ATTACHMENT' ||
      r.category === 'ARTICLE_INLINE_MEDIA' ||
      r.category === 'STUDENT_SUBMISSION' ||
      r.category === 'GRADE_EXPORT_ARCHIVE' ||
      r.category === 'FIRESTORE_BACKUP'
        ? r.category
        : ('MATERIAL_ATTACHMENT' as const);
    const retentionPolicy =
      r.retentionPolicy === 'PURGE_30D_AFTER_CLOSE' ||
      r.retentionPolicy === 'PURGE_30D_TRASH_OR_INACTIVE'
        ? r.retentionPolicy
        : ('PERMANENT' as const);
    const status =
      r.status === 'TRASHED' || r.status === 'PURGED' ? r.status : ('ACTIVE' as const);
    const ownerStudentId = optStr(r.ownerStudentId, 128);
    const semesterId = optStr(r.semesterId, 128);
    const purgeEligibleAfterIso = optStr(r.purgeEligibleAfterIso, 40);

    files.push({
      fileId: id,
      driveFileId,
      teacherUid: targetTeacherUid,
      ...(ownerStudentId ? { ownerStudentId } : {}),
      ...(semesterId ? { semesterId } : {}),
      category,
      retentionPolicy,
      isPinned: Boolean(r.isPinned),
      originalName,
      mimeType,
      sizeBytes,
      status,
      ...(purgeEligibleAfterIso ? { purgeEligibleAfterIso } : {}),
    });
  }

  // 14. Scores (support `scores` and `assessmentScores`)
  const rawScores = Array.isArray(col.scores)
    ? asArray<Record<string, unknown>>(col.scores)
    : asArray<Record<string, unknown>>(col.assessmentScores);
  const scores: AssessmentScoreRecord[] = [];
  for (const r of rawScores) {
    const id = r.scoreId ?? r.id;
    const assId = r.assessmentId;
    const semId = r.semesterId;
    const clsId = r.classId;
    const stuId = r.studentId;
    if (
      !isValidId(id) ||
      !isValidId(assId) ||
      !isValidId(semId) ||
      !isValidId(clsId) ||
      !isValidId(stuId)
    ) {
      continue;
    }
    const assessmentType =
      r.assessmentType === 'UH' || r.assessmentType === 'PAS'
        ? r.assessmentType
        : ('TUGAS' as const);
    const stUid = !resetStudentLinks ? optStr(r.studentUid, 128) : undefined;
    const teacherComment = optStr(r.teacherComment, 300);

    scores.push({
      scoreId: id,
      assessmentId: assId,
      assessmentType,
      semesterId: semId,
      classId: clsId,
      studentId: stuId,
      ...(stUid ? { studentUid: stUid } : {}),
      teacherUid: targetTeacherUid,
      rawScore: clampScore(r.rawScore),
      penaltyAppliedPercent: clampScore(r.penaltyAppliedPercent),
      originalScore: clampScore(r.originalScore),
      ...(typeof r.remedialScore === 'number' && Number.isFinite(r.remedialScore)
        ? { remedialScore: clampScore(r.remedialScore) }
        : {}),
      effectiveScore: clampScore(r.effectiveScore),
      ...(teacherComment ? { teacherComment } : {}),
      isPublishedToStudent: Boolean(r.isPublishedToStudent),
    });
  }

  // 15. UH Questions & Answer Keys
  const uhQuestions: UhQuestionRecord[] = [];
  for (const r of asArray<Record<string, unknown>>(col.uhQuestions)) {
    const id = r.questionId ?? r.id;
    const assId = r.assessmentId;
    if (!isValidId(id) || !isValidId(assId)) continue;
    const stemText = clampStr(r.stemText, 3000);
    const optionA = clampStr(r.optionA, 1000);
    const optionB = clampStr(r.optionB, 1000);
    if (!stemText || !optionA || !optionB) continue;
    const packetType =
      r.packetType === 'REMEDIAL' || r.packetType === 'LATIHAN'
        ? r.packetType
        : ('UTAMA' as const);
    const optionC = optStr(r.optionC, 1000);
    const optionD = optStr(r.optionD, 1000);
    const optionE = optStr(r.optionE, 1000);

    uhQuestions.push({
      questionId: id,
      assessmentId: assId,
      teacherUid: targetTeacherUid,
      packetType,
      orderIndex: safeNum(r.orderIndex, uhQuestions.length + 1),
      stemText,
      optionA,
      optionB,
      ...(optionC ? { optionC } : {}),
      ...(optionD ? { optionD } : {}),
      ...(optionE ? { optionE } : {}),
    });
  }

  const uhAnswerKeys: UhAnswerKeyRecord[] = [];
  for (const r of asArray<Record<string, unknown>>(col.uhAnswerKeys)) {
    const id = r.questionId ?? r.id;
    const assId = r.assessmentId;
    if (!isValidId(id) || !isValidId(assId)) continue;
    const opt = r.correctOption;
    const correctOption =
      opt === 'B' || opt === 'C' || opt === 'D' || opt === 'E' ? opt : ('A' as const);
    const explanation = optStr(r.explanation, 2000);
    uhAnswerKeys.push({
      questionId: id,
      assessmentId: assId,
      teacherUid: targetTeacherUid,
      correctOption,
      ...(explanation ? { explanation } : {}),
    });
  }

  // 16. UH Attempts & Practice Attempts
  const uhAttempts: UhAttemptRecord[] = [];
  for (const r of asArray<Record<string, unknown>>(col.uhAttempts)) {
    const id = r.attemptId ?? r.id;
    const assId = r.assessmentId;
    const semId = r.semesterId;
    const clsId = r.classId;
    const stuId = r.studentId;
    if (
      !isValidId(id) ||
      !isValidId(assId) ||
      !isValidId(semId) ||
      !isValidId(clsId) ||
      !isValidId(stuId)
    ) {
      continue;
    }
    const stUid = !resetStudentLinks ? optStr(r.studentUid, 128) : undefined;
    const status =
      r.status === 'BERJALAN' ||
      r.status === 'OTOMATIS_TERKIRIM' ||
      r.status === 'DIBATALKAN_GURU'
        ? r.status
        : ('TERKIRIM' as const);
    const submittedAtIso = optStr(r.submittedAtIso, 40);
    const submitRequestId = optStr(r.submitRequestId, 128);

    uhAttempts.push({
      attemptId: id,
      assessmentId: assId,
      semesterId: semId,
      classId: clsId,
      studentId: stuId,
      ...(stUid ? { studentUid: stUid } : {}),
      teacherUid: targetTeacherUid,
      attemptKind: r.attemptKind === 'REMEDIAL' ? 'REMEDIAL' : 'UTAMA',
      status,
      startedAtIso: sanitizeIso(r.startedAtIso, nowIso),
      mustSubmitByIso: sanitizeIso(r.mustSubmitByIso, nowIso),
      ...(submittedAtIso ? { submittedAtIso } : {}),
      ...(typeof r.computedScore === 'number' && Number.isFinite(r.computedScore)
        ? { computedScore: r.computedScore }
        : {}),
      ...(submitRequestId ? { submitRequestId } : {}),
    });
  }

  const practiceAttempts: PracticeAttemptRecord[] = [];
  for (const r of asArray<Record<string, unknown>>(col.practiceAttempts)) {
    const id = r.practiceId ?? r.id;
    const assId = r.assessmentId;
    const stuId = r.studentId;
    if (!isValidId(id) || !isValidId(assId) || !isValidId(stuId)) continue;
    const stUid = !resetStudentLinks ? optStr(r.studentUid, 128) : undefined;
    practiceAttempts.push({
      practiceId: id,
      assessmentId: assId,
      studentId: stuId,
      ...(stUid ? { studentUid: stUid } : {}),
      teacherUid: targetTeacherUid,
      attemptCount: Math.max(0, safeNum(r.attemptCount, 0)),
      lastScore: safeNum(r.lastScore, 0),
      bestScore: safeNum(r.bestScore, 0),
    });
  }

  // 17. Grade Summaries
  const gradeSummaries: GradeSummaryRecord[] = [];
  for (const r of asArray<Record<string, unknown>>(col.gradeSummaries)) {
    const id = r.summaryId ?? r.id;
    const semId = r.semesterId;
    const clsId = r.classId;
    const stuId = r.studentId;
    if (!isValidId(id) || !isValidId(semId) || !isValidId(clsId) || !isValidId(stuId)) continue;
    const stUid = !resetStudentLinks ? optStr(r.studentUid, 128) : undefined;
    const pasGuidanceStatus =
      r.pasGuidanceStatus === 'SAFE' ||
      r.pasGuidanceStatus === 'NEEDS_IMPROVEMENT' ||
      r.pasGuidanceStatus === 'COMPLETE'
        ? r.pasGuidanceStatus
        : ('TARGET_NEEDED' as const);
    gradeSummaries.push({
      summaryId: id,
      semesterId: semId,
      classId: clsId,
      gradeLevel: toGradeLevel(r.gradeLevel),
      studentId: stuId,
      ...(stUid ? { studentUid: stUid } : {}),
      teacherUid: targetTeacherUid,
      kkmApplied: safeNum(r.kkmApplied, 75),
      ...(typeof r.taskAverage === 'number' && Number.isFinite(r.taskAverage)
        ? { taskAverage: r.taskAverage }
        : {}),
      ...(typeof r.uhAverage === 'number' && Number.isFinite(r.uhAverage)
        ? { uhAverage: r.uhAverage }
        : {}),
      ...(typeof r.pasScore === 'number' && Number.isFinite(r.pasScore)
        ? { pasScore: r.pasScore }
        : {}),
      ...(typeof r.temporaryScore === 'number' && Number.isFinite(r.temporaryScore)
        ? { temporaryScore: r.temporaryScore }
        : {}),
      ...(typeof r.estimatedReportScore === 'number' && Number.isFinite(r.estimatedReportScore)
        ? { estimatedReportScore: r.estimatedReportScore }
        : {}),
      isProvisional: Boolean(r.isProvisional ?? true),
      predicateLetter: clampStr(r.predicateLetter, 8) || '-',
      ...(typeof r.requiredPasScore === 'number' && Number.isFinite(r.requiredPasScore)
        ? { requiredPasScore: r.requiredPasScore }
        : {}),
      pasGuidanceStatus,
    });
  }

  // 18. Report Grades & Notes
  const reportGrades: ReportGradeRecord[] = [];
  for (const r of asArray<Record<string, unknown>>(col.reportGrades)) {
    const id = r.reportId ?? r.id;
    const semId = r.semesterId;
    const clsId = r.classId;
    const stuId = r.studentId;
    if (!isValidId(id) || !isValidId(semId) || !isValidId(clsId) || !isValidId(stuId)) continue;
    const stUid = !resetStudentLinks ? optStr(r.studentUid, 128) : undefined;
    const adjustmentCategory = optStr(r.adjustmentCategory, 80);
    reportGrades.push({
      reportId: id,
      semesterId: semId,
      classId: clsId,
      studentId: stuId,
      ...(stUid ? { studentUid: stUid } : {}),
      teacherUid: targetTeacherUid,
      formulaScore: safeNum(r.formulaScore, 0),
      adjustedFinalScore: safeNum(r.adjustedFinalScore, 0),
      ...(adjustmentCategory ? { adjustmentCategory } : {}),
      isPublished: Boolean(r.isPublished),
    });
  }

  const reportTeacherNotes: ReportTeacherNoteRecord[] = [];
  for (const r of asArray<Record<string, unknown>>(col.reportTeacherNotes)) {
    const id = r.reportId ?? r.id;
    if (!isValidId(id)) continue;
    reportTeacherNotes.push({
      reportId: id,
      teacherUid: targetTeacherUid,
      privateNote: clampStr(r.privateNote, 1000),
    });
  }

  // 19. Schedules, Trash, Archives
  const rawSchedules = Array.isArray(col.schedules)
    ? asArray<Record<string, unknown>>(col.schedules)
    : asArray<Record<string, unknown>>(col.classSchedules);
  const schedules: ClassScheduleRecord[] = [];
  for (const r of rawSchedules) {
    const id = r.scheduleId ?? r.id;
    const clsId = r.classId;
    const semId = r.semesterId;
    if (!isValidId(id) || !isValidId(clsId) || !isValidId(semId)) continue;
    const startTime = clampStr(r.startTime, 8);
    const endTime = clampStr(r.endTime, 8);
    if (startTime.length < 4 || endTime.length < 4) continue;
    schedules.push({
      scheduleId: id,
      classId: clsId,
      semesterId: semId,
      teacherUid: targetTeacherUid,
      dayOfWeek: Math.max(1, Math.min(7, Math.round(safeNum(r.dayOfWeek, 1)))),
      startTime,
      endTime,
    });
  }

  const trashItems: TrashItemRecord[] = [];
  for (const r of asArray<Record<string, unknown>>(col.trashItems)) {
    const id = r.trashId ?? r.id;
    const entityId = r.entityId;
    if (!isValidId(id) || !isValidId(entityId)) continue;
    const titleSnapshot = clampStr(r.titleSnapshot, 200);
    if (!titleSnapshot) continue;
    const entityType =
      r.entityType === 'CLASS' ||
      r.entityType === 'CHAPTER' ||
      r.entityType === 'MATERIAL'
        ? r.entityType
        : ('ASSESSMENT' as const);
    trashItems.push({
      trashId: id,
      teacherUid: targetTeacherUid,
      entityType,
      entityId,
      titleSnapshot,
      purgeAfterIso: sanitizeIso(r.purgeAfterIso, nowIso),
      restored: Boolean(r.restored),
    });
  }

  const archives: ArchiveRecord[] = [];
  for (const r of asArray<Record<string, unknown>>(col.archives)) {
    const id = r.archiveId ?? r.id;
    if (!isValidId(id)) continue;
    const archiveKind =
      r.archiveKind === 'SEMESTER_CLOSE' ||
      r.archiveKind === 'INCREMENTAL_BACKUP' ||
      r.archiveKind === 'WEEKLY_SNAPSHOT'
        ? r.archiveKind
        : ('MANUAL_EXPORT' as const);
    const semesterId = optStr(r.semesterId, 128);
    const fileId = optStr(r.fileId, 128);
    const sha256Checksum = optStr(r.sha256Checksum, 128);
    archives.push({
      archiveId: id,
      ...(semesterId ? { semesterId } : {}),
      teacherUid: targetTeacherUid,
      archiveKind,
      ...(fileId ? { fileId } : {}),
      ...(sha256Checksum ? { sha256Checksum } : {}),
      recordCount: Math.max(0, safeNum(r.recordCount, 0)),
    });
  }

  // 20. Optional Situational / Attendance / Tahfidz collections (if present in backup)
  const seasonalPrograms: SeasonalProgramRecord[] = [];
  for (const r of asArray<Record<string, unknown>>(col.seasonalPrograms)) {
    const id = r.programId ?? r.id;
    const semId = r.semesterId;
    if (!isValidId(id) || !isValidId(semId)) continue;
    const title = clampStr(r.title, 120);
    if (!title) continue;
    const targetGrades = sanitizeIdList(r.targetGrades, 3).filter(
      (g): g is GradeLevel => g === 'X' || g === 'XI' || g === 'XII'
    );
    seasonalPrograms.push({
      programId: id,
      teacherUid: targetTeacherUid,
      semesterId: semId,
      presetType:
        r.presetType === 'RAMADHAN' ||
        r.presetType === 'PESANTREN_KILAT' ||
        r.presetType === 'PHBI'
          ? r.presetType
          : 'CUSTOM',
      title,
      ...(optStr(r.subtitle, 240) ? { subtitle: optStr(r.subtitle, 240) } : {}),
      ...(optStr(r.startDate, 16) ? { startDate: optStr(r.startDate, 16) } : {}),
      ...(optStr(r.endDate, 16) ? { endDate: optStr(r.endDate, 16) } : {}),
      targetGrades: targetGrades.length > 0 ? targetGrades : ['X'],
      isVisibleToStudents: Boolean(r.isVisibleToStudents),
      checklistItems: sanitizeIdList(r.checklistItems, 20),
      reportPrompts: sanitizeIdList(r.reportPrompts, 10),
      ...(optStr(r.deletedAtIso, 40) ? { deletedAtIso: optStr(r.deletedAtIso, 40) } : {}),
    });
  }
  const programIds = new Set(seasonalPrograms.map((p) => p.programId));

  const seasonalJournals: SeasonalJournalEntryRecord[] = [];
  for (const r of asArray<Record<string, unknown>>(col.seasonalJournals)) {
    const id = r.entryId ?? r.id;
    const progId = r.programId;
    const semId = r.semesterId;
    const clsId = r.classId;
    const stuId = r.studentId;
    if (
      !isValidId(id) ||
      !isValidId(progId) ||
      !programIds.has(progId) ||
      !isValidId(semId) ||
      !isValidId(clsId) ||
      !isValidId(stuId)
    ) {
      continue;
    }
    const stUid = !resetStudentLinks ? optStr(r.studentUid, 128) : undefined;
    seasonalJournals.push({
      entryId: id,
      programId: progId,
      teacherUid: targetTeacherUid,
      semesterId: semId,
      classId: clsId,
      className: clampStr(r.className, 64) || 'Kelas',
      studentId: stuId,
      ...(stUid ? { studentUid: stUid } : {}),
      studentName: clampStr(r.studentName, 120) || 'Siswa',
      dateKey: clampStr(r.dateKey, 16) || nowIso.slice(0, 10),
      completedChecks: sanitizeIdList(r.completedChecks, 20),
      ...(optStr(r.quranReadingNote, 200)
        ? { quranReadingNote: optStr(r.quranReadingNote, 200) }
        : {}),
      ...(optStr(r.reflectionNote, 600)
        ? { reflectionNote: optStr(r.reflectionNote, 600) }
        : {}),
      submittedAtIso: sanitizeIso(r.submittedAtIso, nowIso),
    });
  }

  const seasonalReports: SeasonalReportSubmissionRecord[] = [];
  for (const r of asArray<Record<string, unknown>>(col.seasonalReports)) {
    const id = r.reportId ?? r.id;
    const progId = r.programId;
    const semId = r.semesterId;
    const clsId = r.classId;
    const stuId = r.studentId;
    if (
      !isValidId(id) ||
      !isValidId(progId) ||
      !programIds.has(progId) ||
      !isValidId(semId) ||
      !isValidId(clsId) ||
      !isValidId(stuId)
    ) {
      continue;
    }
    const stUid = !resetStudentLinks ? optStr(r.studentUid, 128) : undefined;
    seasonalReports.push({
      reportId: id,
      programId: progId,
      promptTitle: clampStr(r.promptTitle, 120) || 'Laporan Kegiatan',
      teacherUid: targetTeacherUid,
      semesterId: semId,
      classId: clsId,
      className: clampStr(r.className, 64) || 'Kelas',
      studentId: stuId,
      ...(stUid ? { studentUid: stUid } : {}),
      studentName: clampStr(r.studentName, 120) || 'Siswa',
      ...(optStr(r.summaryText, 1200) ? { summaryText: optStr(r.summaryText, 1200) } : {}),
      ...(optStr(r.externalLink, 500) ? { externalLink: optStr(r.externalLink, 500) } : {}),
      ...(optStr(r.fileId, 128) ? { fileId: optStr(r.fileId, 128) } : {}),
      ...(optStr(r.fileName, 200) ? { fileName: optStr(r.fileName, 200) } : {}),
      reviewStatus:
        r.reviewStatus === 'DITERIMA' || r.reviewStatus === 'PERLU_LENGKAPI'
          ? r.reviewStatus
          : 'MENUNGGU',
      ...(optStr(r.teacherNote, 300) ? { teacherNote: optStr(r.teacherNote, 300) } : {}),
      submittedAtIso: sanitizeIso(r.submittedAtIso, nowIso),
    });
  }

  const attendanceSessions: AttendanceSessionRecord[] = [];
  for (const r of asArray<Record<string, unknown>>(col.attendanceSessions)) {
    const id = r.sessionId ?? r.id;
    const semId = r.semesterId;
    const clsId = r.classId;
    if (!isValidId(id) || !isValidId(semId) || !isValidId(clsId)) continue;
    attendanceSessions.push({
      sessionId: id,
      teacherUid: targetTeacherUid,
      semesterId: semId,
      classId: clsId,
      className: clampStr(r.className, 64) || 'Kelas',
      dateKey: clampStr(r.dateKey, 16) || nowIso.slice(0, 10),
      meetingNumber: Math.max(1, Math.min(200, Math.round(safeNum(r.meetingNumber, 1)))),
      topicTitle: clampStr(r.topicTitle, 180) || 'Pertemuan PAI',
      ...(optStr(r.teachingNote, 1000) ? { teachingNote: optStr(r.teachingNote, 1000) } : {}),
      presentCount: Math.max(0, Math.min(500, safeNum(r.presentCount, 0))),
      sickCount: Math.max(0, Math.min(500, safeNum(r.sickCount, 0))),
      excusedCount: Math.max(0, Math.min(500, safeNum(r.excusedCount, 0))),
      absentCount: Math.max(0, Math.min(500, safeNum(r.absentCount, 0))),
      totalStudents: Math.max(0, Math.min(500, safeNum(r.totalStudents, 0))),
      recordedAtIso: sanitizeIso(r.recordedAtIso, nowIso),
    });
  }
  const sessionIds = new Set(attendanceSessions.map((s) => s.sessionId));

  const attendanceEntries: AttendanceEntryRecord[] = [];
  for (const r of asArray<Record<string, unknown>>(col.attendanceEntries)) {
    const id = r.entryId ?? r.id;
    const sessId = r.sessionId;
    const semId = r.semesterId;
    const clsId = r.classId;
    const stuId = r.studentId;
    if (
      !isValidId(id) ||
      !isValidId(sessId) ||
      !sessionIds.has(sessId) ||
      !isValidId(semId) ||
      !isValidId(clsId) ||
      !isValidId(stuId)
    ) {
      continue;
    }
    const stUid = !resetStudentLinks ? optStr(r.studentUid, 128) : undefined;
    attendanceEntries.push({
      entryId: id,
      sessionId: sessId,
      teacherUid: targetTeacherUid,
      semesterId: semId,
      classId: clsId,
      className: clampStr(r.className, 64) || 'Kelas',
      studentId: stuId,
      ...(stUid ? { studentUid: stUid } : {}),
      studentName: clampStr(r.studentName, 120) || 'Siswa',
      dateKey: clampStr(r.dateKey, 16) || nowIso.slice(0, 10),
      topicTitle: clampStr(r.topicTitle, 180) || 'Pertemuan PAI',
      status:
        r.status === 'SAKIT' || r.status === 'IZIN' || r.status === 'ALFA'
          ? r.status
          : 'HADIR',
      ...(optStr(r.note, 240) ? { note: optStr(r.note, 240) } : {}),
      recordedAtIso: sanitizeIso(r.recordedAtIso, nowIso),
    });
  }

  const tahfidzTargets: TahfidzTargetRecord[] = [];
  for (const r of asArray<Record<string, unknown>>(col.tahfidzTargets)) {
    const id = r.targetId ?? r.id;
    const semId = r.semesterId;
    if (!isValidId(id) || !isValidId(semId)) continue;
    const targetGrades = sanitizeIdList(r.targetGrades, 3).filter(
      (g): g is GradeLevel => g === 'X' || g === 'XI' || g === 'XII'
    );
    tahfidzTargets.push({
      targetId: id,
      teacherUid: targetTeacherUid,
      semesterId: semId,
      menuTitle: clampStr(r.menuTitle, 80) || 'Setoran Tahfidz',
      surahTitle: clampStr(r.surahTitle, 140) || 'Surah Pilihan',
      ...(optStr(r.ayatRange, 60) ? { ayatRange: optStr(r.ayatRange, 60) } : {}),
      ...(optStr(r.arabicExcerpt, 2500) ? { arabicExcerpt: optStr(r.arabicExcerpt, 2500) } : {}),
      ...(optStr(r.instructions, 1200) ? { instructions: optStr(r.instructions, 1200) } : {}),
      targetGrades: targetGrades.length > 0 ? targetGrades : ['X'],
      isVisibleToStudents: Boolean(r.isVisibleToStudents),
      allowFaceToFace: Boolean(r.allowFaceToFace ?? true),
      allowVideoRecord: Boolean(r.allowVideoRecord ?? true),
      maxDurationSec: Math.max(30, Math.min(300, safeNum(r.maxDurationSec, 120))),
      orderIndex: Math.max(0, Math.min(500, safeNum(r.orderIndex, 0))),
      ...(optStr(r.deletedAtIso, 40) ? { deletedAtIso: optStr(r.deletedAtIso, 40) } : {}),
    });
  }
  const tahfidzTargetIds = new Set(tahfidzTargets.map((t) => t.targetId));

  const tahfidzSubmissions: TahfidzSubmissionRecord[] = [];
  for (const r of asArray<Record<string, unknown>>(col.tahfidzSubmissions)) {
    const id = r.submissionId ?? r.id;
    const targetId = r.targetId;
    const semId = r.semesterId;
    const clsId = r.classId;
    const stuId = r.studentId;
    if (
      !isValidId(id) ||
      !isValidId(targetId) ||
      !tahfidzTargetIds.has(targetId) ||
      !isValidId(semId) ||
      !isValidId(clsId) ||
      !isValidId(stuId)
    ) {
      continue;
    }
    const stUid = !resetStudentLinks ? optStr(r.studentUid, 128) : undefined;
    tahfidzSubmissions.push({
      submissionId: id,
      targetId,
      surahTitle: clampStr(r.surahTitle, 140) || 'Surah Pilihan',
      teacherUid: targetTeacherUid,
      semesterId: semId,
      classId: clsId,
      className: clampStr(r.className, 64) || 'Kelas',
      gradeLevel: toGradeLevel(r.gradeLevel),
      studentId: stuId,
      ...(stUid ? { studentUid: stUid } : {}),
      studentName: clampStr(r.studentName, 120) || 'Siswa',
      method: r.method === 'VIDEO_REKAM' ? 'VIDEO_REKAM' : 'TATAP_MUKA',
      ...(optStr(r.videoFileId, 128) ? { videoFileId: optStr(r.videoFileId, 128) } : {}),
      ...(optStr(r.videoFileName, 200) ? { videoFileName: optStr(r.videoFileName, 200) } : {}),
      ...(typeof r.videoDurationSec === 'number' && Number.isFinite(r.videoDurationSec)
        ? { videoDurationSec: Math.max(0, Math.min(300, r.videoDurationSec)) }
        : {}),
      ...(optStr(r.studentNote, 500) ? { studentNote: optStr(r.studentNote, 500) } : {}),
      status:
        r.status === 'MENUNGGU_PENILAIAN' ||
        r.status === 'PERLU_MUROJAAH' ||
        r.status === 'LANCAR'
          ? r.status
          : 'BELUM_SETOR',
      ...(typeof r.score === 'number' && Number.isFinite(r.score)
        ? { score: clampScore(r.score) }
        : {}),
      isScorePublished: Boolean(r.isScorePublished),
      ...(optStr(r.teacherFeedback, 400)
        ? { teacherFeedback: optStr(r.teacherFeedback, 400) }
        : {}),
      submittedAtIso: sanitizeIso(r.submittedAtIso, nowIso),
      ...(optStr(r.reviewedAtIso, 40) ? { reviewedAtIso: optStr(r.reviewedAtIso, 40) } : {}),
    });
  }

  // Merge into current workspace (keeping current teachers/profile intact)
  const mergedSemesters = sortSemestersIndonesian(
    mergeRecordsById(currentWorkspace.semesters, semesters, (s) => s.semesterId)
  );
  const mergedClasses = sortSchoolClasses(
    mergeRecordsById(currentWorkspace.classes, classes, (c) => c.classId)
  );
  const mergedStudents = sortStudentsAlphabetically(
    mergeRecordsById(currentWorkspace.students, students, (s) => s.studentId)
  );

  // Pick primary running semester cleanly
  const semCounts: Record<string, number> = {};
  mergedClasses.forEach((c) => {
    semCounts[c.semesterId] = (semCounts[c.semesterId] || 0) + 1;
  });
  const runningSems = mergedSemesters.filter((s) => s.status === 'BERJALAN');
  const primaryRunning =
    pickPrimaryRunningSemester(runningSems, semCounts) ||
    mergedSemesters[0] ||
    null;

  // Ensure only 1 semester stays BERJALAN when restoring across backups
  const normalizedMergedSemesters = mergedSemesters.map((sem) => {
    if (sem.status === 'BERJALAN' && primaryRunning && sem.semesterId !== primaryRunning.semesterId) {
      return {
        ...sem,
        status: 'ARSIP' as const,
        closedAtIso: sem.closedAtIso || nowIso,
      };
    }
    return sem;
  });
  const normalizedRestoredSemesters = semesters.map((sem) => {
    if (sem.status === 'BERJALAN' && primaryRunning && sem.semesterId !== primaryRunning.semesterId) {
      return {
        ...sem,
        status: 'ARSIP' as const,
        closedAtIso: sem.closedAtIso || nowIso,
      };
    }
    return sem;
  });

  const mergedWorkspace: PaiWorkspaceData = {
    settings: settings || currentWorkspace.settings,
    academicYears: mergeRecordsById(
      currentWorkspace.academicYears,
      academicYears,
      (y) => y.academicYearId
    ),
    semesters: normalizedMergedSemesters,
    activeSemesterId: primaryRunning?.semesterId || currentWorkspace.activeSemesterId,
    classes: mergedClasses,
    students: mergedStudents,
    enrollments: mergeRecordsById(
      currentWorkspace.enrollments,
      enrollments,
      (e) => e.enrollmentId
    ),
    teachers: currentWorkspace.teachers,
    teacherPublicProfiles: currentWorkspace.teacherPublicProfiles,
    chapters: mergeRecordsById(currentWorkspace.chapters, chapters, (c) => c.chapterId).sort(
      (a, b) => a.orderIndex - b.orderIndex
    ),
    materials: mergeRecordsById(currentWorkspace.materials, materials, (m) => m.materialId).sort(
      (a, b) => a.orderIndex - b.orderIndex
    ),
    assessments: mergeRecordsById(
      currentWorkspace.assessments,
      assessments,
      (a) => a.assessmentId
    ),
    deadlines: mergeRecordsById(currentWorkspace.deadlines, deadlines, (d) => d.deadlineId),
    taskGroups: mergeRecordsById(currentWorkspace.taskGroups || [], taskGroups, (g) => g.groupId),
    submissions: mergeRecordsById(
      currentWorkspace.submissions,
      submissions,
      (s) => s.submissionId
    ),
    files: mergeRecordsById(currentWorkspace.files, files, (f) => f.fileId),
    scores: mergeRecordsById(currentWorkspace.scores, scores, (sc) => sc.scoreId),
    uhQuestions: mergeRecordsById(
      currentWorkspace.uhQuestions,
      uhQuestions,
      (q) => q.questionId
    ).sort((a, b) => a.orderIndex - b.orderIndex),
    uhAnswerKeys: mergeRecordsById(
      currentWorkspace.uhAnswerKeys,
      uhAnswerKeys,
      (k) => k.questionId
    ),
    questionBanks: currentWorkspace.questionBanks || [],
    questionBankItems: currentWorkspace.questionBankItems || [],
    uhAttempts: mergeRecordsById(currentWorkspace.uhAttempts, uhAttempts, (a) => a.attemptId),
    practiceAttempts: mergeRecordsById(
      currentWorkspace.practiceAttempts,
      practiceAttempts,
      (p) => p.practiceId
    ),
    gradeSummaries: mergeRecordsById(
      currentWorkspace.gradeSummaries,
      gradeSummaries,
      (g) => g.summaryId
    ),
    reportGrades: mergeRecordsById(
      currentWorkspace.reportGrades,
      reportGrades,
      (r) => r.reportId
    ),
    reportTeacherNotes: mergeRecordsById(
      currentWorkspace.reportTeacherNotes,
      reportTeacherNotes,
      (n) => n.reportId
    ),
    schedules: mergeRecordsById(currentWorkspace.schedules, schedules, (s) => s.scheduleId),
    trashItems: mergeRecordsById(currentWorkspace.trashItems, trashItems, (t) => t.trashId),
    auditLogs: currentWorkspace.auditLogs,
    archives: mergeRecordsById(currentWorkspace.archives, archives, (a) => a.archiveId),
  };

  if (files.length > 0) {
    warnings.push(
      `Terdapat ${files.length} metadata berkas lampiran/tugas di cadangan. Berkas fisik di Google Drive akun lama perlu dibagikan ke akun baru Anda agar dapat dibuka langsung.`
    );
  }
  if (resetStudentLinks && students.some((s) => s.status === 'AKTIF')) {
    warnings.push(
      'Tautan akun Google siswa lama direset agar siswa dapat menautkan akun Google mereka sekali di proyek baru (NIS, NISN, dan riwayat nilai tetap aman).'
    );
  }

  const totalOperations =
    (settings ? 1 : 0) +
    academicYears.length +
    normalizedRestoredSemesters.length +
    classes.length +
    students.length +
    enrollments.length +
    chapters.length +
    materials.length +
    assessments.length +
    deadlines.length +
    taskGroups.length +
    submissions.length +
    files.length +
    scores.length +
    uhQuestions.length +
    uhAnswerKeys.length +
    uhAttempts.length +
    practiceAttempts.length +
    gradeSummaries.length +
    reportGrades.length +
    reportTeacherNotes.length +
    schedules.length +
    trashItems.length +
    archives.length +
    seasonalPrograms.length +
    seasonalJournals.length +
    seasonalReports.length +
    attendanceSessions.length +
    attendanceEntries.length +
    tahfidzTargets.length +
    tahfidzSubmissions.length;

  return {
    targetTeacherUid,
    resetStudentLinks,
    warnings,
    settings,
    academicYears,
    semesters: normalizedRestoredSemesters,
    classes,
    students,
    enrollments,
    chapters,
    materials,
    assessments,
    deadlines,
    taskGroups,
    submissions,
    files,
    scores,
    uhQuestions,
    uhAnswerKeys,
    uhAttempts,
    practiceAttempts,
    gradeSummaries,
    reportGrades,
    reportTeacherNotes,
    schedules,
    trashItems,
    archives,
    seasonalPrograms,
    seasonalJournals,
    seasonalReports,
    attendanceSessions,
    attendanceEntries,
    tahfidzTargets,
    tahfidzSubmissions,
    mergedWorkspace,
    totalOperations,
  };
}

async function runChunked<T>(
  items: T[],
  chunkSize: number,
  worker: (item: T) => Promise<void>
): Promise<{ written: number; skipped: number; firstError?: string }> {
  let written = 0;
  let skipped = 0;
  let firstError: string | undefined;

  for (let i = 0; i < items.length; i += chunkSize) {
    const slice = items.slice(i, i + chunkSize);
    const results = await Promise.allSettled(slice.map((item) => worker(item)));
    for (const r of results) {
      if (r.status === 'fulfilled') {
        written += 1;
      } else {
        skipped += 1;
        if (!firstError) {
          firstError = r.reason instanceof Error ? r.reason.message : String(r.reason);
        }
      }
    }
  }
  return { written, skipped, firstError };
}

export async function commitBackupRestoreToFirestore(
  plan: BackupRestorePlan,
  isSimulation: boolean,
  onProgress?: (label: string, done: number, total: number) => void
): Promise<BackupRestoreResult> {
  const total = Math.max(1, plan.totalOperations);
  let done = 0;
  let writtenCount = 0;
  let skippedCount = 0;
  const warnings = [...plan.warnings];

  const report = (label: string) => {
    onProgress?.(label, Math.min(done, total), total);
  };

  const trackBatch = async <T>(
    label: string,
    items: T[],
    worker: (item: T) => Promise<void>
  ) => {
    if (items.length === 0) return;
    report(label);
    const res = await runChunked(items, 10, worker);
    done += items.length;
    writtenCount += res.written;
    skippedCount += res.skipped;
    if (res.skipped > 0 && res.firstError) {
      warnings.push(`${label}: ${res.skipped} item dilewati (${res.firstError.slice(0, 140)})`);
    }
    report(label);
  };

  if (!isSimulation) {
    if (plan.settings) {
      report('Menyimpan pengaturan KKM & bobot...');
      try {
        await upsertFirestoreDoc('systemSettings', 'grading', { ...plan.settings });
        writtenCount += 1;
      } catch (err) {
        skippedCount += 1;
        warnings.push(
          `Pengaturan gagal disimpan: ${err instanceof Error ? err.message : String(err)}`
        );
      }
      done += 1;
    }

    await trackBatch('Menyimpan tahun ajaran...', plan.academicYears, (ay) =>
      upsertFirestoreDoc('academicYears', ay.academicYearId, { ...ay })
    );
    await trackBatch('Menyimpan daftar semester...', plan.semesters, (sem) =>
      upsertFirestoreDoc('semesters', sem.semesterId, { ...sem })
    );
    await trackBatch('Menyimpan daftar kelas...', plan.classes, (cls) =>
      upsertFirestoreDoc('classes', cls.classId, { ...cls })
    );
    await trackBatch('Menyimpan data siswa & indeks NIS...', plan.students, async (stu) => {
      await upsertFirestoreDoc('students', stu.studentId, { ...stu });
      await upsertFirestoreDoc('studentIdentityIndex', stu.nis, {
        nis: stu.nis,
        studentId: stu.studentId,
        nisn: stu.nisn,
        failedAttempts: 0,
        lockedUntilMs: 0,
      });
    });

    if (plan.students.length > 0) {
      report('Menyinkronkan daftar aktivasi siswa...');
      await syncStudentActivationRosterToFirestore(
        plan.mergedWorkspace.students,
        plan.mergedWorkspace.classes,
        plan.targetTeacherUid
      );
    }

    await trackBatch('Menyimpan riwayat kelas siswa...', plan.enrollments, (enr) =>
      upsertFirestoreDoc('classEnrollments', enr.enrollmentId, { ...enr })
    );
    await trackBatch('Menyimpan bab kurikulum...', plan.chapters, (ch) =>
      upsertFirestoreDoc('chapters', ch.chapterId, { ...ch })
    );
    await trackBatch('Menyimpan bahan ajar & materi...', plan.materials, (mat) =>
      upsertFirestoreDoc('materials', mat.materialId, { ...mat })
    );
    await trackBatch('Menyimpan daftar tugas, UH & PAS...', plan.assessments, (ass) =>
      upsertFirestoreDoc('assessments', ass.assessmentId, { ...ass })
    );
    await trackBatch('Menyimpan tenggat kelas...', plan.deadlines, (dl) =>
      upsertFirestoreDoc('classDeadlines', dl.deadlineId, { ...dl })
    );
    await trackBatch('Menyimpan kelompok tugas...', plan.taskGroups, (grp) =>
      upsertFirestoreDoc('taskGroups', grp.groupId, { ...grp })
    );
    await trackBatch('Menyimpan kiriman tugas siswa...', plan.submissions, (sub) =>
      upsertFirestoreDoc('submissions', sub.submissionId, { ...sub })
    );
    await trackBatch('Menyimpan metadata berkas...', plan.files, (f) =>
      upsertFirestoreDoc('files', f.fileId, { ...f })
    );
    await trackBatch('Menyimpan bank soal UH...', plan.uhQuestions, (q) =>
      upsertFirestoreDoc('uhQuestions', q.questionId, { ...q })
    );
    await trackBatch('Menyimpan kunci jawaban UH...', plan.uhAnswerKeys, (k) =>
      upsertFirestoreDoc('uhAnswerKeys', k.questionId, { ...k })
    );
    await trackBatch('Menyimpan nilai siswa...', plan.scores, (sc) =>
      upsertFirestoreDoc('assessmentScores', sc.scoreId, { ...sc })
    );
    await trackBatch('Menyimpan riwayat pengerjaan UH...', plan.uhAttempts, (att) =>
      upsertFirestoreDoc('uhAttempts', att.attemptId, { ...att })
    );
    await trackBatch('Menyimpan riwayat latihan UH...', plan.practiceAttempts, (pr) =>
      upsertFirestoreDoc('practiceAttempts', pr.practiceId, { ...pr })
    );
    await trackBatch('Menyimpan ringkasan nilai...', plan.gradeSummaries, (gs) =>
      upsertFirestoreDoc('gradeSummaries', gs.summaryId, { ...gs })
    );
    await trackBatch('Menyimpan nilai rapor...', plan.reportGrades, (rg) =>
      upsertFirestoreDoc('reportGrades', rg.reportId, { ...rg })
    );
    await trackBatch('Menyimpan catatan privat guru...', plan.reportTeacherNotes, (rn) =>
      upsertFirestoreDoc('reportTeacherNotes', rn.reportId, { ...rn })
    );
    await trackBatch('Menyimpan jadwal mengajar...', plan.schedules, (sch) =>
      upsertFirestoreDoc('classSchedules', sch.scheduleId, { ...sch })
    );
    await trackBatch('Menyimpan data sampah sementara...', plan.trashItems, (tr) =>
      upsertFirestoreDoc('trashItems', tr.trashId, { ...tr })
    );
    await trackBatch('Menyimpan arsip backup...', plan.archives, async (arc) => {
      const exists = await checkDocExistsInBackend('archives', arc.archiveId);
      if (!exists) {
        await createFirestoreDoc('archives', arc.archiveId, { ...arc });
      }
    });
    await trackBatch('Menyimpan kegiatan situasional...', plan.seasonalPrograms, (p) =>
      upsertFirestoreDoc('seasonalPrograms', p.programId, { ...p })
    );
    await trackBatch('Menyimpan jurnal kegiatan...', plan.seasonalJournals, (j) =>
      upsertFirestoreDoc('seasonalJournals', j.entryId, { ...j })
    );
    await trackBatch('Menyimpan laporan kegiatan...', plan.seasonalReports, (rep) =>
      upsertFirestoreDoc('seasonalReports', rep.reportId, { ...rep })
    );
    await trackBatch('Menyimpan sesi absensi...', plan.attendanceSessions, (sess) =>
      upsertFirestoreDoc('attendanceSessions', sess.sessionId, { ...sess })
    );
    await trackBatch('Menyimpan entri kehadiran...', plan.attendanceEntries, (ent) =>
      upsertFirestoreDoc('attendanceEntries', ent.entryId, { ...ent })
    );
    await trackBatch('Menyimpan target tahfidz...', plan.tahfidzTargets, (t) =>
      upsertFirestoreDoc('tahfidzTargets', t.targetId, { ...t })
    );
    await trackBatch('Menyimpan setoran tahfidz...', plan.tahfidzSubmissions, (sub) =>
      upsertFirestoreDoc('tahfidzSubmissions', sub.submissionId, { ...sub })
    );
  } else {
    writtenCount = plan.totalOperations;
  }

  report('Menyinkronkan cache server...');
  await Promise.all([
    syncRosterWithBackend(
      plan.mergedWorkspace.students,
      plan.mergedWorkspace.classes,
      false,
      plan.mergedWorkspace.teachers
    ),
    syncAnswerKeysWithBackend(plan.mergedWorkspace.uhAnswerKeys),
  ]);

  report('Selesai');
  return {
    writtenCount,
    skippedCount,
    warnings,
    mergedWorkspace: plan.mergedWorkspace,
  };
}
