import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import crypto from 'node:crypto';
import { and, eq, gt, inArray, or, sql } from 'drizzle-orm';
import { computeUhEffectiveScore } from '../lib/gradingEngine';
import {
  db,
  hasNeonDatabaseUrl,
  hasReachableSqlSocket,
  isSqlConnectionUnavailableError,
  markSqlConnectionUnavailable,
  schema,
} from '../db/index.ts';

export interface VerifiedCaller {
  uid: string;
  email: string;
  emailVerified: boolean;
}

export interface SqlRealtimeEmitInput {
  teacherUid: string;
  scope: 'TEACHER' | 'USER' | 'CLASS' | 'GRADE' | 'ALL_STUDENTS';
  targetUid?: string;
  targetUids?: string[];
  classId?: string;
  gradeLevel?: 'X' | 'XI' | 'XII';
  domains: string[];
  label?: string;
  excludeUid?: string;
}

export interface SqlRouterDeps {
  verifyBearerToken: (req: Request) => Promise<VerifiedCaller | null>;
  isAuthorizedTeacher: (caller: VerifiedCaller) => Promise<boolean>;
  emitRealtime: (input: SqlRealtimeEmitInput) => void;
  invalidateUnclaimedCache: () => void;
  onMutateTeachers?: () => void;
  onMutateAnswerKeys?: (
    questionId: string,
    payload?: Record<string, unknown>,
    removed?: boolean
  ) => void;
}

const OWNER_EMAILS = new Set(['donimursyad90@gmail.com']);
const SHARED_CACHE_TTL_MS = 30_000;

interface TeacherSharedCache {
  savedAtMs: number;
  settings?: Record<string, unknown> | null;
  semesters?: Record<string, unknown>[];
  chapters?: Record<string, unknown>[];
  materials?: Record<string, unknown>[];
  assessments?: Record<string, unknown>[];
  deadlines?: Record<string, unknown>[];
  uhQuestions?: Record<string, unknown>[];
  teacherPublicProfiles?: Record<string, unknown>[];
  seasonalPrograms?: Record<string, unknown>[];
  tahfidzTargets?: Record<string, unknown>[];
}

const teacherSharedCache = new Map<string, TeacherSharedCache>();

export function invalidateTeacherSqlCache(teacherUid?: string): void {
  if (teacherUid) {
    teacherSharedCache.delete(teacherUid);
  } else {
    teacherSharedCache.clear();
  }
}

let cbtSchemaInitialized = false;
let cbtSchemaFailedAtMs = 0;
let cbtSchemaInitPromise: Promise<void> | null = null;
const CBT_SCHEMA_RETRY_COOLDOWN_MS = 30_000;

// KKM dan aturan publikasi nilai, sama seperti jalur kumpul biasa
async function getKkmAndPublishFlag(
  assessmentId: string,
  classId: string
): Promise<{ kkm: number; published: boolean; dueAtIso: string | null; remedialDays: number }> {
  const [kelas] = await db
    .select()
    .from(schema.classes)
    .where(eq(schema.classes.classId, classId))
    .limit(1);
  const [pengaturan] = await db
    .select()
    .from(schema.systemSettings)
    .where(eq(schema.systemSettings.settingKey, 'grading'))
    .limit(1);
  const grade = kelas?.gradeLevel ?? 'XI';
  let kkm = 75;
  if (pengaturan) {
    kkm =
      grade === 'X'
        ? Number(pengaturan.kkmX ?? 75)
        : grade === 'XI'
          ? Number(pengaturan.kkmXI ?? 76)
          : Number(pengaturan.kkmXII ?? 77);
  }
  const [dl] = await db
    .select()
    .from(schema.classDeadlines)
    .where(
      and(
        eq(schema.classDeadlines.assessmentId, assessmentId),
        eq(schema.classDeadlines.classId, classId)
      )
    )
    .limit(1);
  return {
    kkm,
    published: dl ? Boolean(dl.scoresPublished) : true,
    dueAtIso: dl?.dueAtIso ?? null,
    remedialDays: pengaturan ? Number(pengaturan.remedialDays ?? 7) : 7,
  };
}

// Upaya (ulangan utama atau remedial) yang melewati batas kumpul tanpa dikumpulkan siswa
// dinilai otomatis dari jawaban tersimpan. Upaya tanpa jawaban sama sekali dibatalkan.
let lastFinalizeScanMs = 0;
export async function finalizeExpiredAttempts(): Promise<void> {
  const nowMs = Date.now();
  // Pemindaian dibatasi sekali per 60 detik agar tidak membebani setiap muat ulang data
  if (nowMs - lastFinalizeScanMs < 60_000) return;
  lastFinalizeScanMs = nowMs;
  const berjalan = await db
    .select()
    .from(schema.uhAttempts)
    .where(eq(schema.uhAttempts.status, 'BERJALAN'));
  const kedaluwarsa = berjalan.filter((r) => new Date(r.mustSubmitByIso).getTime() < nowMs);
  for (const attempt of kedaluwarsa) {
    const paket = attempt.attemptKind === 'REMEDIAL' ? 'REMEDIAL' : 'UTAMA';
    const jawaban = (attempt.draftAnswers ?? {}) as Record<string, string>;
    const soal = await db
      .select({ questionId: schema.uhQuestions.questionId })
      .from(schema.uhQuestions)
      .where(
        and(
          eq(schema.uhQuestions.assessmentId, attempt.assessmentId),
          eq(schema.uhQuestions.packetType, paket)
        )
      );
    const terjawab = soal.filter((q) => Boolean(jawaban[q.questionId])).length;
    if (terjawab === 0) {
      await db
        .update(schema.uhAttempts)
        .set({ status: 'DIBATALKAN_GURU', updatedAt: new Date() })
        .where(eq(schema.uhAttempts.attemptId, attempt.attemptId));
      continue;
    }
    const kunci = await db
      .select()
      .from(schema.uhAnswerKeys)
      .where(eq(schema.uhAnswerKeys.assessmentId, attempt.assessmentId));
    const kunciMap = new Map(kunci.map((k) => [k.questionId, (k.correctOption || '').toUpperCase()]));
    const benar = soal.filter((q) => {
      const j = String(jawaban[q.questionId] || '').toUpperCase();
      return Boolean(j) && j === kunciMap.get(q.questionId);
    }).length;
    const total = soal.length;
    const nilai = total > 0 ? Math.round((benar / total) * 10000) / 100 : 0;
    const { kkm, published } = await getKkmAndPublishFlag(attempt.assessmentId, attempt.classId);

    await db
      .update(schema.uhAttempts)
      .set({
        status: 'OTOMATIS_TERKIRIM',
        submittedAtIso: attempt.mustSubmitByIso,
        submittedAnswers: jawaban,
        correctCount: benar,
        answeredCount: terjawab,
        scoreDenominator: total,
        officialQuestionCount: total,
        submittedQuestionCount: total,
        computedScore: nilai,
        updatedAt: new Date(),
      })
      .where(eq(schema.uhAttempts.attemptId, attempt.attemptId));

    const scoreId = `${attempt.assessmentId}_${attempt.studentId}`;
    if (paket === 'UTAMA') {
      await db
        .insert(schema.assessmentScores)
        .values({
          scoreId,
          assessmentId: attempt.assessmentId,
          assessmentType: 'UH',
          semesterId: attempt.semesterId,
          classId: attempt.classId,
          studentId: attempt.studentId,
          studentUid: attempt.studentUid,
          teacherUid: attempt.teacherUid,
          rawScore: nilai,
          penaltyAppliedPercent: 0,
          originalScore: nilai,
          effectiveScore: nilai,
          isPublishedToStudent: published,
          teacherComment: 'Dinilai otomatis: batas kumpul lewat tanpa dikumpulkan.',
        })
        .onConflictDoUpdate({
          target: schema.assessmentScores.scoreId,
          set: {
            rawScore: nilai,
            originalScore: nilai,
            effectiveScore: nilai,
            isPublishedToStudent: published,
            updatedAt: new Date(),
          },
        });
    } else {
      const [skor] = await db
        .select()
        .from(schema.assessmentScores)
        .where(eq(schema.assessmentScores.scoreId, scoreId))
        .limit(1);
      if (skor) {
        const efektif = computeUhEffectiveScore(
          Number(skor.originalScore ?? skor.rawScore ?? 0),
          nilai,
          kkm
        );
        await db
          .update(schema.assessmentScores)
          .set({ remedialScore: nilai, effectiveScore: efektif, updatedAt: new Date() })
          .where(eq(schema.assessmentScores.scoreId, scoreId));
      }
    }
  }
}

export async function ensureCbtSchemaInitialized(): Promise<void> {
  if (cbtSchemaInitialized) return;
  if (!hasReachableSqlSocket()) return;
  if (cbtSchemaFailedAtMs > 0 && Date.now() - cbtSchemaFailedAtMs < CBT_SCHEMA_RETRY_COOLDOWN_MS) {
    return;
  }
  if (!cbtSchemaInitPromise) {
    cbtSchemaInitPromise = (async () => {
      try {
        await db.execute(sql`
          CREATE TABLE IF NOT EXISTS question_banks (
            bank_id text PRIMARY KEY,
            teacher_uid text NOT NULL,
            title text NOT NULL,
            grade_level text NOT NULL,
            topic text,
            description text,
            source_type text NOT NULL DEFAULT 'MANUAL',
            question_count integer NOT NULL DEFAULT 0,
            created_at timestamptz NOT NULL DEFAULT now(),
            updated_at timestamptz NOT NULL DEFAULT now()
          )
        `);
        await db.execute(sql`
          CREATE INDEX IF NOT EXISTS question_banks_teacher_idx ON question_banks (teacher_uid)
        `);
        await db.execute(sql`
          CREATE TABLE IF NOT EXISTS question_bank_items (
            item_id text PRIMARY KEY,
            bank_id text NOT NULL,
            teacher_uid text NOT NULL,
            order_index integer NOT NULL DEFAULT 0,
            stem_text text NOT NULL,
            option_a text NOT NULL,
            option_b text NOT NULL,
            option_c text NOT NULL,
            option_d text NOT NULL,
            option_e text NOT NULL,
            correct_option text NOT NULL,
            explanation text,
            created_at timestamptz NOT NULL DEFAULT now(),
            updated_at timestamptz NOT NULL DEFAULT now()
          )
        `);
        await db.execute(sql`
          CREATE INDEX IF NOT EXISTS qbank_items_teacher_idx ON question_bank_items (teacher_uid)
        `);
        await db.execute(sql`
          CREATE INDEX IF NOT EXISTS qbank_items_bank_idx ON question_bank_items (bank_id)
        `);
        await db.execute(sql`
          ALTER TABLE assessments ADD COLUMN IF NOT EXISTS source_bank_id text
        `);
        await db.execute(sql`
          ALTER TABLE uh_attempts ADD COLUMN IF NOT EXISTS draft_answers jsonb
        `);
        await db.execute(sql`
          ALTER TABLE class_deadlines ADD COLUMN IF NOT EXISTS susulan_sejak_iso text
        `);
        await db.execute(sql`
          ALTER TABLE uh_attempts ADD COLUMN IF NOT EXISTS flagged_question_ids jsonb
        `);
        await db.execute(sql`
          ALTER TABLE uh_attempts ADD COLUMN IF NOT EXISTS submitted_answers jsonb
        `);
        await db.execute(sql`
          ALTER TABLE uh_attempts ADD COLUMN IF NOT EXISTS correct_count integer
        `);
        await db.execute(sql`
          ALTER TABLE uh_attempts ADD COLUMN IF NOT EXISTS answered_count integer
        `);
        await db.execute(sql`
          ALTER TABLE uh_attempts ADD COLUMN IF NOT EXISTS score_denominator integer
        `);
        await db.execute(sql`
          ALTER TABLE uh_attempts ADD COLUMN IF NOT EXISTS official_question_count integer
        `);
        await db.execute(sql`
          ALTER TABLE uh_attempts ADD COLUMN IF NOT EXISTS submitted_question_count integer
        `);
        cbtSchemaInitialized = true;
        cbtSchemaFailedAtMs = 0;
      } catch (err) {
        cbtSchemaInitPromise = null;
        cbtSchemaFailedAtMs = Date.now();
        if (isSqlConnectionUnavailableError(err)) {
          markSqlConnectionUnavailable(err);
          return;
        }
        console.warn('ensureCbtSchemaInitialized warning:', err instanceof Error ? err.message : String(err));
      }
    })();
  }
  await cbtSchemaInitPromise;
}

function getFreshTeacherCache(teacherUid: string): TeacherSharedCache | null {
  const entry = teacherSharedCache.get(teacherUid);
  if (!entry) return null;
  if (Date.now() - entry.savedAtMs > SHARED_CACHE_TTL_MS) {
    teacherSharedCache.delete(teacherUid);
    return null;
  }
  return entry;
}

function rowToDomain<T = Record<string, unknown>>(row: Record<string, unknown> | null | undefined): T {
  if (!row) return {} as T;
  const out: Record<string, unknown> = {};
  let createdAtIsoFromDate: string | undefined;
  let updatedAtIsoFromDate: string | undefined;

  for (const [k, v] of Object.entries(row)) {
    if (k === 'createdAt') {
      if (v instanceof Date) createdAtIsoFromDate = v.toISOString();
      else if (typeof v === 'string' && v) createdAtIsoFromDate = v;
      continue;
    }
    if (k === 'updatedAt') {
      if (v instanceof Date) updatedAtIsoFromDate = v.toISOString();
      else if (typeof v === 'string' && v) updatedAtIsoFromDate = v;
      continue;
    }
    if (v !== null && v !== undefined) {
      out[k] = v;
    }
  }
  if (typeof out.createdAtIso !== 'string' && createdAtIsoFromDate) {
    out.createdAtIso = createdAtIsoFromDate;
  }
  if (typeof out.updatedAtIso !== 'string' && updatedAtIsoFromDate) {
    out.updatedAtIso = updatedAtIsoFromDate;
  }
  return out as T;
}

function rowsToDomain<T = Record<string, unknown>>(rows: Record<string, unknown>[]): T[] {
  return rows.map((r) => rowToDomain<T>(r));
}

function pickTableValues(
  table: object,
  payload: Record<string, unknown>,
  omitKeys: string[] = ['createdAt', 'updatedAt']
): Record<string, unknown> {
  const omit = new Set(omitKeys);
  const out: Record<string, unknown> = {};
  for (const colKey of Object.keys(table)) {
    if (omit.has(colKey)) continue;
    if (!(colKey in payload)) continue;
    const val = payload[colKey];
    if (val === undefined) continue;
    out[colKey] = val;
  }
  return out;
}

const DEFAULT_SYSTEM_SETTINGS_DATA = {
  settingKey: 'grading',
  bobotUh: 35,
  bobotTugas: 35,
  bobotPas: 30,
  kkmX: 75,
  kkmXI: 76,
  kkmXII: 77,
  latePenaltyPerDay: 5,
  maxLatePenalty: 25,
  remedialDays: 7,
  retentionDays: 30,
  caraPenilaianTampil: false,
  predicateA: 90,
  predicateB: 80,
  predicateC: 70,
  predicateAutoFromKkm: true,
};

function getIndonesianCurrentSemesterServer(): { academicYearLabel: string; term: 'GANJIL' | 'GENAP' } {
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: 'numeric',
  }).formatToParts(now);
  const year = Number(parts.find((p) => p.type === 'year')?.value || now.getUTCFullYear());
  const month = Number(parts.find((p) => p.type === 'month')?.value || now.getUTCMonth() + 1);
  if (month >= 7) {
    return { academicYearLabel: `${year}/${year + 1}`, term: 'GANJIL' };
  }
  return { academicYearLabel: `${year - 1}/${year}`, term: 'GENAP' };
}

function pickPrimaryRunningSemesterServer(
  semesters: Array<Record<string, unknown>>,
  dataCountBySem?: Record<string, number>
): Record<string, unknown> | undefined {
  const running = semesters.filter((s) => s.status === 'BERJALAN');
  if (running.length === 0) return semesters[0];
  if (running.length === 1) return running[0];
  const indo = getIndonesianCurrentSemesterServer();
  const scored = [...running].sort((a, b) => {
    const aMatch =
      a.academicYearLabel === indo.academicYearLabel && a.term === indo.term ? 1 : 0;
    const bMatch =
      b.academicYearLabel === indo.academicYearLabel && b.term === indo.term ? 1 : 0;
    if (aMatch !== bMatch) return bMatch - aMatch;
    const aCount = dataCountBySem ? dataCountBySem[String(a.semesterId)] || 0 : 0;
    const bCount = dataCountBySem ? dataCountBySem[String(b.semesterId)] || 0 : 0;
    if (aCount !== bCount) return bCount - aCount;
    return String(b.academicYearLabel || '').localeCompare(String(a.academicYearLabel || ''));
  });
  return scored[0];
}

// Generic table registry for /api/db/doc/* operations
interface TableMeta {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  table: any;
  pkField: string;
  hasCreatedAt: boolean;
  hasUpdatedAt: boolean;
  teacherDomain?: string;
}

const TABLE_REGISTRY: Record<string, TableMeta> = {
  admins: { table: schema.admins, pkField: 'uid', hasCreatedAt: true, hasUpdatedAt: false },
  users: { table: schema.users, pkField: 'uid', hasCreatedAt: true, hasUpdatedAt: true },
  teachers: { table: schema.teachers, pkField: 'teacherId', hasCreatedAt: true, hasUpdatedAt: true },
  teacherPublicProfiles: {
    table: schema.teacherPublicProfiles,
    pkField: 'teacherUid',
    hasCreatedAt: true,
    hasUpdatedAt: true,
    teacherDomain: 'teacherProfiles',
  },
  systemSettings: {
    table: schema.systemSettings,
    pkField: 'settingKey',
    hasCreatedAt: true,
    hasUpdatedAt: true,
    teacherDomain: 'settings',
  },
  academicYears: {
    table: schema.academicYears,
    pkField: 'academicYearId',
    hasCreatedAt: true,
    hasUpdatedAt: true,
  },
  semesters: {
    table: schema.semesters,
    pkField: 'semesterId',
    hasCreatedAt: true,
    hasUpdatedAt: true,
    teacherDomain: 'semesters',
  },
  classes: { table: schema.classes, pkField: 'classId', hasCreatedAt: true, hasUpdatedAt: true },
  students: { table: schema.students, pkField: 'studentId', hasCreatedAt: true, hasUpdatedAt: true },
  studentIdentityIndex: {
    table: schema.studentIdentityIndex,
    pkField: 'nis',
    hasCreatedAt: false,
    hasUpdatedAt: true,
  },
  studentActivationRoster: {
    table: schema.studentActivationRoster,
    pkField: 'studentId',
    hasCreatedAt: true,
    hasUpdatedAt: true,
  },
  classEnrollments: {
    table: schema.classEnrollments,
    pkField: 'enrollmentId',
    hasCreatedAt: true,
    hasUpdatedAt: true,
  },
  teacherClassAssignments: {
    table: schema.teacherClassAssignments,
    pkField: 'assignmentMapId',
    hasCreatedAt: true,
    hasUpdatedAt: true,
  },
  chapters: {
    table: schema.chapters,
    pkField: 'chapterId',
    hasCreatedAt: true,
    hasUpdatedAt: true,
    teacherDomain: 'chapters',
  },
  materials: {
    table: schema.materials,
    pkField: 'materialId',
    hasCreatedAt: true,
    hasUpdatedAt: true,
    teacherDomain: 'materials',
  },
  assessments: {
    table: schema.assessments,
    pkField: 'assessmentId',
    hasCreatedAt: true,
    hasUpdatedAt: true,
    teacherDomain: 'assessments',
  },
  classDeadlines: {
    table: schema.classDeadlines,
    pkField: 'deadlineId',
    hasCreatedAt: true,
    hasUpdatedAt: true,
    teacherDomain: 'deadlines',
  },
  taskGroups: {
    table: schema.taskGroups,
    pkField: 'groupId',
    hasCreatedAt: true,
    hasUpdatedAt: true,
    teacherDomain: 'taskGroups',
  },
  submissions: {
    table: schema.submissions,
    pkField: 'submissionId',
    hasCreatedAt: true,
    hasUpdatedAt: true,
    teacherDomain: 'submissions',
  },
  files: { table: schema.files, pkField: 'fileId', hasCreatedAt: true, hasUpdatedAt: true },
  assessmentScores: {
    table: schema.assessmentScores,
    pkField: 'scoreId',
    hasCreatedAt: true,
    hasUpdatedAt: true,
    teacherDomain: 'scores',
  },
  uhQuestions: {
    table: schema.uhQuestions,
    pkField: 'questionId',
    hasCreatedAt: true,
    hasUpdatedAt: true,
    teacherDomain: 'uhQuestions',
  },
  uhAnswerKeys: {
    table: schema.uhAnswerKeys,
    pkField: 'questionId',
    hasCreatedAt: true,
    hasUpdatedAt: true,
  },
  uhAttempts: {
    table: schema.uhAttempts,
    pkField: 'attemptId',
    hasCreatedAt: true,
    hasUpdatedAt: true,
    teacherDomain: 'uhAttempts',
  },
  questionBanks: {
    table: schema.questionBanks,
    pkField: 'bankId',
    hasCreatedAt: true,
    hasUpdatedAt: true,
  },
  questionBankItems: {
    table: schema.questionBankItems,
    pkField: 'itemId',
    hasCreatedAt: true,
    hasUpdatedAt: true,
  },
  practiceAttempts: {
    table: schema.practiceAttempts,
    pkField: 'practiceId',
    hasCreatedAt: true,
    hasUpdatedAt: true,
  },
  gradeSummaries: {
    table: schema.gradeSummaries,
    pkField: 'summaryId',
    hasCreatedAt: true,
    hasUpdatedAt: true,
  },
  reportGrades: {
    table: schema.reportGrades,
    pkField: 'reportId',
    hasCreatedAt: true,
    hasUpdatedAt: true,
    teacherDomain: 'reportGrades',
  },
  reportTeacherNotes: {
    table: schema.reportTeacherNotes,
    pkField: 'reportId',
    hasCreatedAt: true,
    hasUpdatedAt: true,
  },
  classSchedules: {
    table: schema.classSchedules,
    pkField: 'scheduleId',
    hasCreatedAt: true,
    hasUpdatedAt: true,
  },
  trashItems: {
    table: schema.trashItems,
    pkField: 'trashId',
    hasCreatedAt: true,
    hasUpdatedAt: true,
  },
  auditLogs: {
    table: schema.auditLogs,
    pkField: 'logId',
    hasCreatedAt: true,
    hasUpdatedAt: false,
  },
  archives: {
    table: schema.archives,
    pkField: 'archiveId',
    hasCreatedAt: true,
    hasUpdatedAt: true,
  },
  chatRooms: {
    table: schema.chatRooms,
    pkField: 'roomId',
    hasCreatedAt: true,
    hasUpdatedAt: true,
    teacherDomain: 'chatRooms',
  },
  chatMessages: {
    table: schema.chatMessages,
    pkField: 'messageId',
    hasCreatedAt: true,
    hasUpdatedAt: false,
    teacherDomain: 'chatMessages',
  },
  notifications: {
    table: schema.notifications,
    pkField: 'notifId',
    hasCreatedAt: true,
    hasUpdatedAt: true,
    teacherDomain: 'notifications',
  },
  notificationReadStates: {
    table: schema.notificationReadStates,
    pkField: 'uid',
    hasCreatedAt: false,
    hasUpdatedAt: true,
  },
  seasonalPrograms: {
    table: schema.seasonalPrograms,
    pkField: 'programId',
    hasCreatedAt: true,
    hasUpdatedAt: true,
    teacherDomain: 'seasonalPrograms',
  },
  seasonalJournals: {
    table: schema.seasonalJournals,
    pkField: 'entryId',
    hasCreatedAt: true,
    hasUpdatedAt: true,
    teacherDomain: 'seasonalJournals',
  },
  seasonalReports: {
    table: schema.seasonalReports,
    pkField: 'reportId',
    hasCreatedAt: true,
    hasUpdatedAt: true,
    teacherDomain: 'seasonalReports',
  },
  attendanceSessions: {
    table: schema.attendanceSessions,
    pkField: 'sessionId',
    hasCreatedAt: true,
    hasUpdatedAt: true,
    teacherDomain: 'attendanceSessions',
  },
  attendanceEntries: {
    table: schema.attendanceEntries,
    pkField: 'entryId',
    hasCreatedAt: true,
    hasUpdatedAt: true,
    teacherDomain: 'attendanceEntries',
  },
  tahfidzTargets: {
    table: schema.tahfidzTargets,
    pkField: 'targetId',
    hasCreatedAt: true,
    hasUpdatedAt: true,
    teacherDomain: 'tahfidzTargets',
  },
  tahfidzSubmissions: {
    table: schema.tahfidzSubmissions,
    pkField: 'submissionId',
    hasCreatedAt: true,
    hasUpdatedAt: true,
    teacherDomain: 'tahfidzSubmissions',
  },
  pushSubscriptions: {
    table: schema.pushSubscriptions,
    pkField: 'subId',
    hasCreatedAt: true,
    hasUpdatedAt: true,
  },
};

const STUDENT_CREATABLE_TABLES = new Set([
  'files',
  'submissions',
  'uhAttempts',
  'practiceAttempts',
  'seasonalJournals',
  'seasonalReports',
  'tahfidzSubmissions',
  'notificationReadStates',
]);

const STUDENT_UPDATABLE_TABLES = new Set([
  'submissions',
  'uhAttempts',
  'practiceAttempts',
  'seasonalJournals',
  'seasonalReports',
  'tahfidzSubmissions',
  'notificationReadStates',
]);

async function getActiveStudentForUid(
  uid: string
): Promise<typeof schema.students.$inferSelect | null> {
  try {
    const rows = await db
      .select()
      .from(schema.students)
      .where(and(eq(schema.students.studentUid, uid), eq(schema.students.status, 'AKTIF')))
      .limit(5);
    return rows.find((r) => !r.deletedAtIso) || rows[0] || null;
  } catch (err) {
    throw new Error('Failed to load active student record', { cause: err });
  }
}

async function getOrCacheTeacherSharedData(teacherUid: string): Promise<TeacherSharedCache> {
  const cached = getFreshTeacherCache(teacherUid);
  if (cached) return cached;

  try {
    const [
      settingsRows,
      semRows,
      chapRows,
      matRows,
      assRows,
      dlRows,
      qRows,
      pubRows,
    ] = await Promise.all([
      db.select().from(schema.systemSettings).where(eq(schema.systemSettings.settingKey, 'grading')).limit(1),
      db.select().from(schema.semesters).where(eq(schema.semesters.teacherUid, teacherUid)),
      db.select().from(schema.chapters).where(eq(schema.chapters.teacherUid, teacherUid)),
      db.select().from(schema.materials).where(eq(schema.materials.teacherUid, teacherUid)),
      db.select().from(schema.assessments).where(eq(schema.assessments.teacherUid, teacherUid)),
      db.select().from(schema.classDeadlines).where(eq(schema.classDeadlines.teacherUid, teacherUid)),
      db.select().from(schema.uhQuestions).where(eq(schema.uhQuestions.teacherUid, teacherUid)),
      db
        .select()
        .from(schema.teacherPublicProfiles)
        .where(eq(schema.teacherPublicProfiles.teacherUid, teacherUid)),
    ]);

    const entry: TeacherSharedCache = {
      savedAtMs: Date.now(),
      settings: settingsRows[0] ? rowToDomain(settingsRows[0] as unknown as Record<string, unknown>) : null,
      semesters: rowsToDomain(semRows as unknown as Record<string, unknown>[]),
      chapters: rowsToDomain(chapRows as unknown as Record<string, unknown>[]),
      materials: rowsToDomain(matRows as unknown as Record<string, unknown>[]),
      assessments: rowsToDomain(assRows as unknown as Record<string, unknown>[]),
      deadlines: rowsToDomain(dlRows as unknown as Record<string, unknown>[]),
      uhQuestions: rowsToDomain(qRows as unknown as Record<string, unknown>[]),
      teacherPublicProfiles: rowsToDomain(pubRows as unknown as Record<string, unknown>[]),
    };
    teacherSharedCache.set(teacherUid, entry);
    return entry;
  } catch (err) {
    throw new Error('Failed to hydrate teacher shared cache', { cause: err });
  }
}

export function createSqlDataRouter(deps: SqlRouterDeps): express.Router {
  const router = express.Router();

  const sendError = (res: Response, statusCode: number, code: string, message: string) => {
    res.status(statusCode).json({
      status: 'error',
      code,
      message,
      trace_id: crypto.randomUUID(),
    });
  };

  const handleRouteError = (
    res: Response,
    label: string,
    err: unknown,
    fallbackMessage: string
  ) => {
    if (isSqlConnectionUnavailableError(err)) {
      markSqlConnectionUnavailable(err);
      const hasNeon = hasNeonDatabaseUrl();
      const code = hasNeon ? 'ERR_DB_UNAVAILABLE' : 'ERR_DB_NOT_CONFIGURED';
      const statusCode = hasNeon ? 503 : 200;
      console.warn(
        `${label} dilewati (${code}): ${err instanceof Error ? err.message : String(err)}`
      );
      sendError(res, statusCode, code, 'Koneksi database SQL belum tersedia pada lingkungan ini.');
      return;
    }
    console.error(`${label} error:`, err);
    sendError(res, 500, 'ERR_INTERNAL', fallbackMessage);
  };

  router.use((_req: Request, res: Response, next: NextFunction) => {
    if (!hasReachableSqlSocket()) {
      const hasNeon = hasNeonDatabaseUrl();
      const code = hasNeon ? 'ERR_DB_UNAVAILABLE' : 'ERR_DB_NOT_CONFIGURED';
      const statusCode = hasNeon ? 503 : 200;
      sendError(res, statusCode, code, 'Koneksi database SQL belum tersedia pada lingkungan ini.');
      return;
    }
    next();
  });

  // 1. Check active teacher status (used in AuthScreen & App)
  router.get('/check-active-teacher', async (req: Request, res: Response) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller) {
        sendError(res, 401, 'ERR_UNAUTHORIZED', 'Sesi tidak valid.');
        return;
      }
      const isTeacher = await deps.isAuthorizedTeacher(caller);
      res.json({ status: 'ok', data: { isActiveTeacher: isTeacher }, trace_id: crypto.randomUUID() });
    } catch (err) {
      handleRouteError(res, 'GET /api/db/check-active-teacher', err, 'Gagal memeriksa status akun guru.');
    }
  });

  // 2. Bootstrap Owner / Admin / Teacher profile
  router.post('/bootstrap-owner', async (req: Request, res: Response) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller) {
        sendError(res, 401, 'ERR_UNAUTHORIZED', 'Sesi Google tidak valid.');
        return;
      }
      const isOwnerEmail = OWNER_EMAILS.has(caller.email.toLowerCase()) && caller.emailVerified;
      const isTeacher = isOwnerEmail || (await deps.isAuthorizedTeacher(caller));
      if (!isTeacher) {
        sendError(res, 403, 'ERR_FORBIDDEN', 'Akun ini tidak memiliki akses guru/pemilik.');
        return;
      }

      const { displayName } = req.body as { displayName?: string };
      const fallbackName = String(displayName || (isOwnerEmail ? 'Pak Doni (Guru PAI)' : 'Guru PAI'))
        .trim()
        .slice(0, 120);

      await db
        .insert(schema.users)
        .values({
          uid: caller.uid,
          role: isOwnerEmail ? 'OWNER' : 'GURU',
          profileId: isOwnerEmail ? 'tch_owner' : caller.uid,
          displayName: fallbackName,
          status: 'ACTIVE',
          sessionVersion: 1,
        })
        .onConflictDoNothing({ target: schema.users.uid });

      if (isOwnerEmail) {
        await db
          .insert(schema.admins)
          .values({
            uid: caller.uid,
            email: caller.email.slice(0, 160),
          })
          .onConflictDoNothing({ target: schema.admins.uid });
      }

      const existingTeachers = await db
        .select()
        .from(schema.teachers)
        .where(eq(schema.teachers.uid, caller.uid))
        .limit(1);

      let resolvedTeacherName = fallbackName;
      if (existingTeachers.length === 0) {
        await db
          .insert(schema.teachers)
          .values({
            teacherId: caller.uid,
            uid: caller.uid,
            email: caller.email.slice(0, 160),
            fullName: fallbackName,
            jabatan: 'Guru Pendidikan Agama Islam',
            subjectName: 'Pendidikan Agama Islam & Budi Pekerti',
            isOwner: isOwnerEmail,
            status: 'ACTIVE',
          })
          .onConflictDoNothing({ target: schema.teachers.teacherId });
      } else if (existingTeachers[0].fullName?.trim()) {
        resolvedTeacherName = existingTeachers[0].fullName.trim().slice(0, 120);
      }

      await db
        .insert(schema.teacherPublicProfiles)
        .values({
          teacherUid: caller.uid,
          fullName: resolvedTeacherName,
          jabatan: 'Guru Pendidikan Agama Islam',
          subjectName: 'Pendidikan Agama Islam & Budi Pekerti',
        })
        .onConflictDoNothing({ target: schema.teacherPublicProfiles.teacherUid });

      invalidateTeacherSqlCache(caller.uid);
      res.json({ status: 'ok', data: { bootstrapped: true }, trace_id: crypto.randomUUID() });
    } catch (err) {
      handleRouteError(res, 'POST /api/db/bootstrap-owner', err, 'Gagal menyiapkan profil guru/pemilik.');
    }
  });

  // 3. Update teacher profile name
  router.post('/teacher/update-name', async (req: Request, res: Response) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller || !(await deps.isAuthorizedTeacher(caller))) {
        sendError(res, 403, 'ERR_FORBIDDEN', 'Akses ditolak.');
        return;
      }
      const { displayName } = req.body as { displayName?: string };
      const cleanName = String(displayName || '').trim().slice(0, 120);
      if (!cleanName) {
        res.json({ status: 'ok', data: { updated: false }, trace_id: crypto.randomUUID() });
        return;
      }

      await db
        .update(schema.users)
        .set({ displayName: cleanName, updatedAt: new Date() })
        .where(eq(schema.users.uid, caller.uid));
      await db
        .update(schema.teachers)
        .set({ fullName: cleanName, updatedAt: new Date() })
        .where(eq(schema.teachers.uid, caller.uid));
      await db
        .insert(schema.teacherPublicProfiles)
        .values({ teacherUid: caller.uid, fullName: cleanName })
        .onConflictDoUpdate({
          target: schema.teacherPublicProfiles.teacherUid,
          set: { fullName: cleanName, updatedAt: new Date() },
        });

      invalidateTeacherSqlCache(caller.uid);
      deps.emitRealtime({
        teacherUid: caller.uid,
        scope: 'ALL_STUDENTS',
        domains: ['teacherProfiles'],
        excludeUid: caller.uid,
      });
      res.json({ status: 'ok', data: { updated: true }, trace_id: crypto.randomUUID() });
    } catch (err) {
      handleRouteError(res, 'POST /api/db/teacher/update-name', err, 'Gagal memperbarui nama guru.');
    }
  });

  // 4. Update teacher full profile
  router.post('/teacher/update-profile', async (req: Request, res: Response) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller || !(await deps.isAuthorizedTeacher(caller))) {
        sendError(res, 403, 'ERR_FORBIDDEN', 'Akses ditolak.');
        return;
      }
      const body = (req.body || {}) as Record<string, unknown>;
      const cleanName = String(body.fullName || '').trim().slice(0, 120);
      if (!cleanName) {
        sendError(res, 400, 'ERR_VALIDATION', 'Nama lengkap tidak boleh kosong.');
        return;
      }

      const genderVal = body.gender === 'L' || body.gender === 'P' ? body.gender : undefined;
      const profileFields = {
        fullName: cleanName,
        ...(genderVal ? { gender: genderVal } : {}),
        photoFileId: String(body.photoFileId || '').trim().slice(0, 128),
        nip: String(body.nip || '').trim().slice(0, 40),
        jabatan: String(body.jabatan || '').trim().slice(0, 100),
        subjectName: String(body.subjectName || '').trim().slice(0, 100),
        schoolName: String(body.schoolName || '').trim().slice(0, 120),
        extraDuties: String(body.extraDuties || '').trim().slice(0, 240),
        contactPhone: String(body.contactPhone || '').trim().slice(0, 32),
        updatedAt: new Date(),
      };

      await db
        .update(schema.users)
        .set({ displayName: cleanName, updatedAt: new Date() })
        .where(eq(schema.users.uid, caller.uid));

      await db
        .update(schema.teachers)
        .set(profileFields)
        .where(eq(schema.teachers.uid, caller.uid));

      await db
        .insert(schema.teacherPublicProfiles)
        .values({
          teacherUid: caller.uid,
          ...profileFields,
        })
        .onConflictDoUpdate({
          target: schema.teacherPublicProfiles.teacherUid,
          set: profileFields,
        });

      invalidateTeacherSqlCache(caller.uid);
      deps.emitRealtime({
        teacherUid: caller.uid,
        scope: 'ALL_STUDENTS',
        domains: ['teacherProfiles'],
        excludeUid: caller.uid,
      });
      res.json({ status: 'ok', data: { updated: true }, trace_id: crypto.randomUUID() });
    } catch (err) {
      handleRouteError(res, 'POST /api/db/teacher/update-profile', err, 'Gagal menyimpan profil guru.');
    }
  });

  // 5. Update student own profile (photoFileId + contactPhone)
  router.post('/student/update-own-profile', async (req: Request, res: Response) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller) {
        sendError(res, 401, 'ERR_UNAUTHORIZED', 'Sesi tidak valid.');
        return;
      }
      const { studentId, photoFileId, contactPhone } = req.body as {
        studentId?: string;
        photoFileId?: string;
        contactPhone?: string;
      };
      const isTeacher = await deps.isAuthorizedTeacher(caller);
      const cleanStudentId = String(studentId || '').trim();
      if (!cleanStudentId) {
        sendError(res, 400, 'ERR_VALIDATION', 'studentId wajib diisi.');
        return;
      }

      if (!isTeacher) {
        const ownRows = await db
          .select()
          .from(schema.students)
          .where(eq(schema.students.studentId, cleanStudentId))
          .limit(1);
        if (!ownRows[0] || ownRows[0].studentUid !== caller.uid || ownRows[0].status !== 'AKTIF') {
          sendError(res, 403, 'ERR_FORBIDDEN', 'Anda hanya dapat mengubah profil Anda sendiri.');
          return;
        }
      }

      await db
        .update(schema.students)
        .set({
          photoFileId: String(photoFileId || '').trim().slice(0, 128),
          contactPhone: String(contactPhone || '').trim().slice(0, 32),
          updatedAt: new Date(),
        })
        .where(eq(schema.students.studentId, cleanStudentId));

      res.json({ status: 'ok', data: { updated: true }, trace_id: crypto.randomUUID() });
    } catch (err) {
      handleRouteError(res, 'POST /api/db/student/update-own-profile', err, 'Gagal memperbarui profil siswa.');
    }
  });

  // 6. Teacher workspace loader (replaces fetchTeacherWorkspaceFromFirestore)
  router.get('/workspace/teacher', async (req: Request, res: Response) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller || !(await deps.isAuthorizedTeacher(caller))) {
        sendError(res, 403, 'ERR_FORBIDDEN', 'Akses guru/pemilik diperlukan.');
        return;
      }

      const teacherUid = String(req.query.teacherUid || caller.uid).trim() || caller.uid;
      if (teacherUid !== caller.uid && !OWNER_EMAILS.has(caller.email.toLowerCase())) {
        sendError(res, 403, 'ERR_FORBIDDEN', 'Tidak diizinkan membaca ruang kerja guru lain.');
        return;
      }
      const includeSecondary = req.query.includeSecondary === '1' || req.query.includeSecondary === 'true';

      await ensureCbtSchemaInitialized();
      await finalizeExpiredAttempts();
      const [
        settingsRows,
        academicYearsRows,
        semestersRows,
        classesRows,
        studentsRows,
        enrollmentsRows,
        chaptersRows,
        materialsRows,
        assessmentsRows,
        deadlinesRows,
        taskGroupsRows,
        submissionsRows,
        filesRows,
        scoresRows,
        uhQuestionsRows,
        uhAnswerKeysRows,
        questionBanksRows,
        questionBankItemsRows,
        uhAttemptsRows,
        practiceAttemptsRows,
        gradeSummariesRows,
        reportGradesRows,
        reportNotesRows,
        schedulesRows,
        teachersRows,
        trashRows,
        auditRows,
        archivesRows,
      ] = await Promise.all([
        db.select().from(schema.systemSettings).where(eq(schema.systemSettings.settingKey, 'grading')).limit(1),
        db.select().from(schema.academicYears).where(eq(schema.academicYears.teacherUid, teacherUid)),
        db.select().from(schema.semesters).where(eq(schema.semesters.teacherUid, teacherUid)),
        db.select().from(schema.classes).where(eq(schema.classes.teacherUid, teacherUid)),
        db.select().from(schema.students).where(eq(schema.students.teacherUid, teacherUid)),
        db.select().from(schema.classEnrollments).where(eq(schema.classEnrollments.teacherUid, teacherUid)),
        db.select().from(schema.chapters).where(eq(schema.chapters.teacherUid, teacherUid)),
        db.select().from(schema.materials).where(eq(schema.materials.teacherUid, teacherUid)),
        db.select().from(schema.assessments).where(eq(schema.assessments.teacherUid, teacherUid)),
        db.select().from(schema.classDeadlines).where(eq(schema.classDeadlines.teacherUid, teacherUid)),
        db.select().from(schema.taskGroups).where(eq(schema.taskGroups.teacherUid, teacherUid)),
        db.select().from(schema.submissions).where(eq(schema.submissions.teacherUid, teacherUid)),
        db.select().from(schema.files).where(eq(schema.files.teacherUid, teacherUid)),
        db.select().from(schema.assessmentScores).where(eq(schema.assessmentScores.teacherUid, teacherUid)),
        db.select().from(schema.uhQuestions).where(eq(schema.uhQuestions.teacherUid, teacherUid)),
        db.select().from(schema.uhAnswerKeys).where(eq(schema.uhAnswerKeys.teacherUid, teacherUid)),
        db.select().from(schema.questionBanks).where(eq(schema.questionBanks.teacherUid, teacherUid)),
        db.select().from(schema.questionBankItems).where(eq(schema.questionBankItems.teacherUid, teacherUid)),
        db.select().from(schema.uhAttempts).where(eq(schema.uhAttempts.teacherUid, teacherUid)),
        db.select().from(schema.practiceAttempts).where(eq(schema.practiceAttempts.teacherUid, teacherUid)),
        db.select().from(schema.gradeSummaries).where(eq(schema.gradeSummaries.teacherUid, teacherUid)),
        db.select().from(schema.reportGrades).where(eq(schema.reportGrades.teacherUid, teacherUid)),
        db.select().from(schema.reportTeacherNotes).where(eq(schema.reportTeacherNotes.teacherUid, teacherUid)),
        db.select().from(schema.classSchedules).where(eq(schema.classSchedules.teacherUid, teacherUid)),
        db.select().from(schema.teachers),
        includeSecondary
          ? db.select().from(schema.trashItems).where(eq(schema.trashItems.teacherUid, teacherUid))
          : Promise.resolve([]),
        includeSecondary
          ? db.select().from(schema.auditLogs).where(eq(schema.auditLogs.teacherUid, teacherUid))
          : Promise.resolve([]),
        includeSecondary
          ? db.select().from(schema.archives).where(eq(schema.archives.teacherUid, teacherUid))
          : Promise.resolve([]),
      ]);

      // Auto-reconcile >1 BERJALAN semester
      const semestersDomain = rowsToDomain<Record<string, unknown>>(
        semestersRows as unknown as Record<string, unknown>[]
      );
      const classesDomain = rowsToDomain(classesRows as unknown as Record<string, unknown>[]);
      const enrollmentsDomain = rowsToDomain(enrollmentsRows as unknown as Record<string, unknown>[]);
      const assessmentsDomain = rowsToDomain(assessmentsRows as unknown as Record<string, unknown>[]);
      const deadlinesDomain = rowsToDomain(deadlinesRows as unknown as Record<string, unknown>[]);
      const submissionsDomain = rowsToDomain(submissionsRows as unknown as Record<string, unknown>[]);
      const scoresDomain = rowsToDomain(scoresRows as unknown as Record<string, unknown>[]);
      const gradeSummariesDomain = rowsToDomain(gradeSummariesRows as unknown as Record<string, unknown>[]);
      const reportGradesDomain = rowsToDomain(reportGradesRows as unknown as Record<string, unknown>[]);
      const schedulesDomain = rowsToDomain(schedulesRows as unknown as Record<string, unknown>[]);

      const dataCountBySem: Record<string, number> = {};
      const bumpSem = (sid?: unknown) => {
        if (typeof sid === 'string' && sid) dataCountBySem[sid] = (dataCountBySem[sid] || 0) + 1;
      };
      [
        ...classesDomain,
        ...enrollmentsDomain,
        ...assessmentsDomain,
        ...deadlinesDomain,
        ...submissionsDomain,
        ...scoresDomain,
        ...gradeSummariesDomain,
        ...reportGradesDomain,
        ...schedulesDomain,
      ].forEach((r) => bumpSem(r.semesterId));

      const runningSemesters = semestersDomain.filter((s) => s.status === 'BERJALAN');
      let reconciledSemesters = semestersDomain;
      if (runningSemesters.length > 1) {
        const primary = pickPrimaryRunningSemesterServer(runningSemesters, dataCountBySem);
        const indoNow = getIndonesianCurrentSemesterServer();
        const nowIso = new Date().toISOString();
        const purgeIso = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
        const nextList: Record<string, unknown>[] = [];
        for (const sem of semestersDomain) {
          const semId = String(sem.semesterId);
          if (sem.status !== 'BERJALAN' || semId === String(primary?.semesterId || '')) {
            nextList.push(sem);
            continue;
          }
          const hasData = (dataCountBySem[semId] || 0) > 0;
          const matchesIndoNow =
            sem.academicYearLabel === indoNow.academicYearLabel && sem.term === indoNow.term;
          if (!hasData && !matchesIndoNow) {
            await db.delete(schema.semesters).where(eq(schema.semesters.semesterId, semId));
            continue;
          }
          const archived = {
            ...sem,
            status: 'ARSIP',
            closedAtIso: String(sem.closedAtIso || nowIso),
            filePurgeAfterIso: String(sem.filePurgeAfterIso || purgeIso),
          };
          await db
            .update(schema.semesters)
            .set({
              status: 'ARSIP',
              closedAtIso: archived.closedAtIso,
              filePurgeAfterIso: archived.filePurgeAfterIso,
              updatedAt: new Date(),
            })
            .where(eq(schema.semesters.semesterId, semId));
          nextList.push(archived);
        }
        reconciledSemesters = nextList;
        invalidateTeacherSqlCache(teacherUid);
      }

      const teachersDomain = rowsToDomain(teachersRows as unknown as Record<string, unknown>[]);
      const teacherPublicProfiles = teachersDomain.map((t) => ({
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

      const settings = settingsRows[0]
        ? rowToDomain(settingsRows[0] as unknown as Record<string, unknown>)
        : { ...DEFAULT_SYSTEM_SETTINGS_DATA, teacherUid };

      res.json({
        status: 'ok',
        data: {
          settings,
          academicYears: rowsToDomain(academicYearsRows as unknown as Record<string, unknown>[]),
          semesters: reconciledSemesters,
          classes: classesDomain,
          students: rowsToDomain(studentsRows as unknown as Record<string, unknown>[]),
          enrollments: enrollmentsDomain,
          teachers: teachersDomain,
          teacherPublicProfiles,
          chapters: rowsToDomain(chaptersRows as unknown as Record<string, unknown>[]),
          materials: rowsToDomain(materialsRows as unknown as Record<string, unknown>[]),
          assessments: assessmentsDomain,
          deadlines: deadlinesDomain,
          taskGroups: rowsToDomain(taskGroupsRows as unknown as Record<string, unknown>[]),
          submissions: submissionsDomain,
          files: rowsToDomain(filesRows as unknown as Record<string, unknown>[]),
          scores: scoresDomain,
          uhQuestions: rowsToDomain(uhQuestionsRows as unknown as Record<string, unknown>[]),
          uhAnswerKeys: rowsToDomain(uhAnswerKeysRows as unknown as Record<string, unknown>[]),
          questionBanks: rowsToDomain(questionBanksRows as unknown as Record<string, unknown>[]),
          questionBankItems: rowsToDomain(questionBankItemsRows as unknown as Record<string, unknown>[]),
          uhAttempts: rowsToDomain(uhAttemptsRows as unknown as Record<string, unknown>[]),
          practiceAttempts: rowsToDomain(practiceAttemptsRows as unknown as Record<string, unknown>[]),
          gradeSummaries: gradeSummariesDomain,
          reportGrades: reportGradesDomain,
          reportTeacherNotes: rowsToDomain(reportNotesRows as unknown as Record<string, unknown>[]),
          schedules: schedulesDomain,
          trashItems: rowsToDomain(trashRows as unknown as Record<string, unknown>[]),
          auditLogs: rowsToDomain(auditRows as unknown as Record<string, unknown>[]),
          archives: rowsToDomain(archivesRows as unknown as Record<string, unknown>[]),
        },
        trace_id: crypto.randomUUID(),
      });
    } catch (err) {
      handleRouteError(res, 'GET /api/db/workspace/teacher', err, 'Gagal memuat ruang kerja guru.');
    }
  });

  // 7. Student workspace loader (uses shared teacher cache + student-scoped queries; excludes answer keys & teacher notes)
  router.get('/workspace/student', async (req: Request, res: Response) => {
    try {
      await ensureCbtSchemaInitialized();
      const caller = await deps.verifyBearerToken(req);
      if (!caller) {
        sendError(res, 401, 'ERR_UNAUTHORIZED', 'Sesi tidak valid.');
        return;
      }

      const hintStudentId = typeof req.query.studentId === 'string' ? req.query.studentId.trim() : '';
      let studentRow = await getActiveStudentForUid(caller.uid);

      if (!studentRow && hintStudentId) {
        const byHint = await db
          .select()
          .from(schema.students)
          .where(eq(schema.students.studentId, hintStudentId))
          .limit(1);
        const candidate = byHint[0];
        if (
          candidate &&
          !candidate.deletedAtIso &&
          candidate.status === 'AKTIF' &&
          (candidate.studentUid === caller.uid ||
            (!candidate.studentUid &&
              caller.emailVerified &&
              candidate.googleEmail?.toLowerCase() === caller.email.toLowerCase()))
        ) {
          if (!candidate.studentUid) {
            await db
              .update(schema.students)
              .set({ studentUid: caller.uid, isActivated: true, updatedAt: new Date() })
              .where(eq(schema.students.studentId, candidate.studentId));
            candidate.studentUid = caller.uid;
            candidate.isActivated = true;
          }
          studentRow = candidate;
        }
      }

      if (!studentRow) {
        res.json({ status: 'ok', data: null, trace_id: crypto.randomUUID() });
        return;
      }

      const student = rowToDomain<Record<string, unknown>>(
        studentRow as unknown as Record<string, unknown>
      );
      const teacherUid = String(student.teacherUid || '');
      const studentId = String(student.studentId || '');

      await finalizeExpiredAttempts();
      const [
        shared,
        enrollmentsRows,
        submissionsRows,
        scoresRows,
        uhAttemptsRows,
        practiceRows,
        summariesRows,
        reportGradesRows,
        taskGroupsRows,
      ] = await Promise.all([
        getOrCacheTeacherSharedData(teacherUid),
        db
          .select()
          .from(schema.classEnrollments)
          .where(
            and(
              or(
                eq(schema.classEnrollments.studentUid, caller.uid),
                eq(schema.classEnrollments.studentId, studentId)
              ),
              eq(schema.classEnrollments.visibilityToStudent, true)
            )
          ),
        db
          .select()
          .from(schema.submissions)
          .where(
            or(
              eq(schema.submissions.studentUid, caller.uid),
              eq(schema.submissions.studentId, studentId),
              sql`${schema.submissions.sharedStudentUids} @> ${JSON.stringify([caller.uid])}::jsonb`
            )
          ),
        db
          .select()
          .from(schema.assessmentScores)
          .where(
            and(
              or(
                eq(schema.assessmentScores.studentUid, caller.uid),
                eq(schema.assessmentScores.studentId, studentId)
              ),
              eq(schema.assessmentScores.isPublishedToStudent, true)
            )
          ),
        db.select().from(schema.uhAttempts).where(eq(schema.uhAttempts.studentUid, caller.uid)),
        db.select().from(schema.practiceAttempts).where(eq(schema.practiceAttempts.studentUid, caller.uid)),
        db
          .select()
          .from(schema.gradeSummaries)
          .where(
            or(
              eq(schema.gradeSummaries.studentUid, caller.uid),
              eq(schema.gradeSummaries.studentId, studentId)
            )
          ),
        db
          .select()
          .from(schema.reportGrades)
          .where(
            and(
              or(
                eq(schema.reportGrades.studentUid, caller.uid),
                eq(schema.reportGrades.studentId, studentId)
              ),
              eq(schema.reportGrades.isPublished, true)
            )
          ),
        db
          .select()
          .from(schema.taskGroups)
          .where(
            and(
              eq(schema.taskGroups.teacherUid, teacherUid),
              or(
                sql`${schema.taskGroups.memberStudentIds} @> ${JSON.stringify([studentId])}::jsonb`,
                sql`${schema.taskGroups.memberStudentUids} @> ${JSON.stringify([caller.uid])}::jsonb`
              )
            )
          ),
      ]);

      // Automatically claim any pre-imported records missing studentUid in PostgreSQL
      const claimUpdates: Array<Promise<unknown>> = [];
      if (enrollmentsRows.some((e) => !e.studentUid)) {
        claimUpdates.push(
          db
            .update(schema.classEnrollments)
            .set({ studentUid: caller.uid, updatedAt: new Date() })
            .where(
              and(
                eq(schema.classEnrollments.studentId, studentId),
                or(sql`${schema.classEnrollments.studentUid} IS NULL`, eq(schema.classEnrollments.studentUid, ''))
              )
            )
        );
      }
      if (submissionsRows.some((s) => s.studentId === studentId && !s.studentUid)) {
        claimUpdates.push(
          db
            .update(schema.submissions)
            .set({ studentUid: caller.uid, updatedAt: new Date() })
            .where(
              and(
                eq(schema.submissions.studentId, studentId),
                or(sql`${schema.submissions.studentUid} IS NULL`, eq(schema.submissions.studentUid, ''))
              )
            )
        );
      }
      if (scoresRows.some((sc) => !sc.studentUid)) {
        claimUpdates.push(
          db
            .update(schema.assessmentScores)
            .set({ studentUid: caller.uid, updatedAt: new Date() })
            .where(
              and(
                eq(schema.assessmentScores.studentId, studentId),
                or(sql`${schema.assessmentScores.studentUid} IS NULL`, eq(schema.assessmentScores.studentUid, ''))
              )
            )
        );
      }
      if (summariesRows.some((g) => !g.studentUid)) {
        claimUpdates.push(
          db
            .update(schema.gradeSummaries)
            .set({ studentUid: caller.uid, updatedAt: new Date() })
            .where(
              and(
                eq(schema.gradeSummaries.studentId, studentId),
                or(sql`${schema.gradeSummaries.studentUid} IS NULL`, eq(schema.gradeSummaries.studentUid, ''))
              )
            )
        );
      }
      if (claimUpdates.length > 0) {
        void Promise.allSettled(claimUpdates);
      }

      const activeChapters = (shared.chapters || []).filter((c) => !c.deletedAtIso);
      const publishedMaterials = (shared.materials || []).filter(
        (m) => m.isPublished === true && !m.deletedAtIso
      );
      const publishedAssessments = (shared.assessments || []).filter(
        (a) => a.isPublished === true && !a.deletedAtIso
      );
      const publishedAssessmentIds = new Set(
        publishedAssessments.map((a) => String(a.assessmentId || ''))
      );
      const visibleUhQuestions = (shared.uhQuestions || []).filter((q) =>
        publishedAssessmentIds.has(String(q.assessmentId || ''))
      );

      res.json({
        status: 'ok',
        data: {
          student,
          settings: shared.settings || { ...DEFAULT_SYSTEM_SETTINGS_DATA, teacherUid },
          semesters: shared.semesters || [],
          chapters: activeChapters,
          materials: publishedMaterials,
          assessments: publishedAssessments,
          deadlines: shared.deadlines || [],
          uhQuestions: visibleUhQuestions,
          teacherPublicProfiles: shared.teacherPublicProfiles || [],
          enrollments: rowsToDomain(enrollmentsRows as unknown as Record<string, unknown>[]),
          submissions: rowsToDomain(submissionsRows as unknown as Record<string, unknown>[]),
          scores: rowsToDomain(scoresRows as unknown as Record<string, unknown>[]),
          uhAttempts: rowsToDomain(uhAttemptsRows as unknown as Record<string, unknown>[]),
          practiceAttempts: rowsToDomain(practiceRows as unknown as Record<string, unknown>[]),
          gradeSummaries: rowsToDomain(summariesRows as unknown as Record<string, unknown>[]),
          reportGrades: rowsToDomain(reportGradesRows as unknown as Record<string, unknown>[]),
          taskGroups: rowsToDomain(taskGroupsRows as unknown as Record<string, unknown>[]),
        },
        trace_id: crypto.randomUUID(),
      });
    } catch (err) {
      handleRouteError(res, 'GET /api/db/workspace/student', err, 'Gagal memuat ruang kerja siswa.');
    }
  });

  // 8. Sync Student Activation Roster (Teacher/Owner)
  router.post('/roster/sync-activation', async (req: Request, res: Response) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller || !(await deps.isAuthorizedTeacher(caller))) {
        sendError(res, 403, 'ERR_FORBIDDEN', 'Akses guru diperlukan.');
        return;
      }
      const { items = [] } = req.body as {
        items?: Array<{
          studentId: string;
          teacherUid: string;
          fullName: string;
          classId: string;
          className: string;
          gradeLevel: string;
          status: string;
          isClaimed: boolean;
          claimedByUid: string;
        }>;
      };
      if (!Array.isArray(items) || items.length === 0) {
        res.json({ status: 'ok', data: { synced: 0 }, trace_id: crypto.randomUUID() });
        return;
      }

      for (let i = 0; i < items.length; i += 200) {
        const chunk = items.slice(i, i + 200);
        await db
          .insert(schema.studentActivationRoster)
          .values(
            chunk.map((item) => ({
              studentId: item.studentId,
              teacherUid: item.teacherUid || caller.uid,
              fullName: item.fullName,
              classId: item.classId,
              className: item.className,
              gradeLevel: item.gradeLevel,
              status: item.status,
              isClaimed: Boolean(item.isClaimed),
              claimedByUid: item.claimedByUid || '',
            }))
          )
          .onConflictDoUpdate({
            target: schema.studentActivationRoster.studentId,
            set: {
              fullName: sql`excluded.full_name`,
              classId: sql`excluded.class_id`,
              className: sql`excluded.class_name`,
              gradeLevel: sql`excluded.grade_level`,
              status: sql`excluded.status`,
              isClaimed: sql`excluded.is_claimed`,
              claimedByUid: sql`excluded.claimed_by_uid`,
              updatedAt: new Date(),
            },
          });
      }

      deps.invalidateUnclaimedCache();
      res.json({ status: 'ok', data: { synced: items.length }, trace_id: crypto.randomUUID() });
    } catch (err) {
      handleRouteError(res, 'POST /api/db/roster/sync-activation', err, 'Gagal menyinkronkan daftar aktivasi siswa.');
    }
  });

  // 9. Seed Pilot Data batch insert (Teacher/Owner)
  router.post('/seed-pilot', async (req: Request, res: Response) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller || !(await deps.isAuthorizedTeacher(caller))) {
        sendError(res, 403, 'ERR_FORBIDDEN', 'Akses guru/pemilik diperlukan.');
        return;
      }
      const { seed } = req.body as { seed?: Record<string, unknown> };
      if (!seed || typeof seed !== 'object') {
        sendError(res, 400, 'ERR_VALIDATION', 'Payload seed tidak valid.');
        return;
      }

      const upsertBatch = async (
        tableKey: string,
        rows: Array<Record<string, unknown>> | undefined
      ) => {
        if (!Array.isArray(rows) || rows.length === 0) return;
        const meta = TABLE_REGISTRY[tableKey];
        if (!meta) return;
        const pkCol = meta.table[meta.pkField];
        for (const row of rows) {
          const clean = pickTableValues(meta.table, row);
          await db
            .insert(meta.table)
            .values(clean)
            .onConflictDoUpdate({
              target: pkCol,
              set: {
                ...clean,
                ...(meta.hasUpdatedAt ? { updatedAt: new Date() } : {}),
              },
            });
        }
      };

      if (seed.settings && typeof seed.settings === 'object') {
        await upsertBatch('systemSettings', [seed.settings as Record<string, unknown>]);
      }
      await upsertBatch('academicYears', seed.academicYears as Record<string, unknown>[]);
      await upsertBatch('semesters', seed.semesters as Record<string, unknown>[]);
      await upsertBatch('classes', seed.classes as Record<string, unknown>[]);

      const seedStudents = (seed.students as Record<string, unknown>[]) || [];
      await upsertBatch(
        'students',
        seedStudents.map((s) => ({
          ...s,
          studentUid: s.studentUid || '',
          activeClassId: s.activeClassId || '',
          activeClassName: s.activeClassName || '',
        }))
      );
      await upsertBatch(
        'studentIdentityIndex',
        seedStudents.map((s) => ({
          nis: s.nis,
          studentId: s.studentId,
          nisn: s.nisn,
          failedAttempts: 0,
          lockedUntilMs: 0,
        }))
      );
      const classById = new Map<string, Record<string, unknown>>(
        ((seed.classes as Record<string, unknown>[]) || []).map((c) => [String(c.classId), c])
      );
      const rosterItems = seedStudents
        .map((s) => {
          const cls = classById.get(String(s.activeClassId || ''));
          if (!s.studentId || !s.teacherUid || !s.fullName || !s.activeClassId) return null;
          return {
            studentId: s.studentId,
            teacherUid: s.teacherUid,
            fullName: s.fullName,
            classId: s.activeClassId,
            className: String(cls?.className || s.activeClassName || ''),
            gradeLevel: String(cls?.gradeLevel || s.activeGradeLevel || 'X'),
            status: String(s.status || 'AKTIF'),
            isClaimed: Boolean(s.isActivated || s.studentUid),
            claimedByUid: String(s.studentUid || ''),
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);
      await upsertBatch('studentActivationRoster', rosterItems);

      await upsertBatch('classEnrollments', seed.enrollments as Record<string, unknown>[]);
      await upsertBatch('chapters', seed.chapters as Record<string, unknown>[]);
      await upsertBatch('materials', seed.materials as Record<string, unknown>[]);
      await upsertBatch('assessments', seed.assessments as Record<string, unknown>[]);
      await upsertBatch('classDeadlines', seed.deadlines as Record<string, unknown>[]);
      await upsertBatch('uhQuestions', seed.uhQuestions as Record<string, unknown>[]);
      await upsertBatch('uhAnswerKeys', seed.uhAnswerKeys as Record<string, unknown>[]);
      await upsertBatch('submissions', seed.submissions as Record<string, unknown>[]);
      await upsertBatch('assessmentScores', seed.scores as Record<string, unknown>[]);
      await upsertBatch('gradeSummaries', seed.gradeSummaries as Record<string, unknown>[]);
      await upsertBatch('classSchedules', seed.schedules as Record<string, unknown>[]);

      invalidateTeacherSqlCache();
      deps.invalidateUnclaimedCache();
      res.json({ status: 'ok', data: { seeded: true }, trace_id: crypto.randomUUID() });
    } catch (err) {
      handleRouteError(res, 'POST /api/db/seed-pilot', err, 'Gagal mengisi data contoh awal ke database.');
    }
  });

  // 10. Generic doc create / update / upsert / remove / exists with strict RBAC
  router.get('/doc/exists', async (req: Request, res: Response) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller || !(await deps.isAuthorizedTeacher(caller))) {
        sendError(res, 403, 'ERR_FORBIDDEN', 'Akses ditolak.');
        return;
      }
      const colName = String(req.query.colName || '').trim();
      const docId = String(req.query.docId || '').trim();
      const meta = TABLE_REGISTRY[colName];
      if (!meta || !docId) {
        sendError(res, 400, 'ERR_VALIDATION', 'Parameter colName/docId tidak valid.');
        return;
      }
      const pkCol = meta.table[meta.pkField];
      const rows = await db.select().from(meta.table).where(eq(pkCol, docId)).limit(1);
      res.json({ status: 'ok', data: { exists: rows.length > 0 }, trace_id: crypto.randomUUID() });
    } catch (err) {
      handleRouteError(res, 'GET /api/db/doc/exists', err, 'Gagal memeriksa keberadaan dokumen.');
    }
  });

  const handleDocMutation = async (
    req: Request,
    res: Response,
    mode: 'create' | 'update' | 'upsert'
  ) => {
    try {
      await ensureCbtSchemaInitialized();
      const caller = await deps.verifyBearerToken(req);
      if (!caller) {
        sendError(res, 401, 'ERR_UNAUTHORIZED', 'Sesi tidak valid.');
        return;
      }
      const { colName, docId, payload } = req.body as {
        colName?: string;
        docId?: string;
        payload?: Record<string, unknown>;
      };
      const meta = colName ? TABLE_REGISTRY[colName] : undefined;
      if (!meta || !docId || !payload || typeof payload !== 'object') {
        sendError(res, 400, 'ERR_VALIDATION', 'Parameter dokumen tidak valid.');
        return;
      }

      const isTeacher = await deps.isAuthorizedTeacher(caller);
      const pkCol = meta.table[meta.pkField];
      let resolvedStudent: typeof schema.students.$inferSelect | null = null;

      // Aturan ulangan (ditegakkan di server):
      // 1. Siswa yang sudah pernah mengerjakan ulangan utama tidak boleh memulai ulang.
      // 2. Ulangan utama yang sudah ada upaya tidak bisa dibuka ulang oleh guru.
      // 3. Remedial hanya boleh dimulai setelah ada upaya ulangan utama.
      if (colName === 'assessmentScores') {
        const [asesmen] = await db
          .select({ type: schema.assessments.type })
          .from(schema.assessments)
          .where(eq(schema.assessments.assessmentId, String(payload.assessmentId ?? '')))
          .limit(1);
        if (asesmen?.type === 'UH') {
          const [nilaiLama] = await db
            .select()
            .from(schema.assessmentScores)
            .where(eq(schema.assessmentScores.scoreId, docId))
            .limit(1);
          const rawBerubah =
            payload.rawScore !== undefined &&
            (!nilaiLama || Number(payload.rawScore) !== Number(nilaiLama.rawScore));
          const remedialBerubah =
            payload.remedialScore !== undefined &&
            (!nilaiLama || Number(payload.remedialScore) !== Number(nilaiLama.remedialScore ?? NaN));
          if (rawBerubah || remedialBerubah) {
            sendError(
              res,
              409,
              'ERR_RULE_MANUAL_SCORE',
              'Nilai ulangan harian dihitung otomatis oleh sistem dan tidak bisa diubah manual.'
            );
            return;
          }
        }
      }
      if (colName === 'uhAttempts') {
        const incomingKind = String(payload.attemptKind ?? 'UTAMA');
        const incomingStatus = String(payload.status ?? '');
        const incomingAssessment = String(payload.assessmentId ?? '');
        const incomingStudent = String(payload.studentId ?? '');
        if (incomingAssessment && incomingStudent) {
          const riwayat = await db
            .select()
            .from(schema.uhAttempts)
            .where(
              and(
                eq(schema.uhAttempts.assessmentId, incomingAssessment),
                eq(schema.uhAttempts.studentId, incomingStudent)
              )
            );
          const upayaUtama = riwayat.filter(
            (r) =>
              r.attemptKind === 'UTAMA' &&
              (r.status === 'TERKIRIM' ||
                r.status === 'OTOMATIS_TERKIRIM' ||
                r.status === 'BERJALAN')
          );
          const sudahAdaUpaya = upayaUtama.length > 0;
          const isBaru = !riwayat.some((r) => r.attemptId === docId);
          if (isBaru && (incomingKind === 'UTAMA' || incomingKind === 'REMEDIAL')) {
            const infoTenggat = await getKkmAndPublishFlag(
              incomingAssessment,
              String(payload.classId ?? '')
            );
            if (infoTenggat.dueAtIso) {
              const batasMs =
                Date.parse(infoTenggat.dueAtIso) +
                (incomingKind === 'REMEDIAL' ? infoTenggat.remedialDays * 86400000 : 0);
              if (Date.now() > batasMs + 15000) {
                sendError(
                  res,
                  409,
                  'ERR_RULE_DEADLINE',
                  incomingKind === 'REMEDIAL'
                    ? 'Batas remedial sudah lewat.'
                    : 'Tenggat ulangan sudah lewat.'
                );
                return;
              }
            }
          }

          if (incomingKind === 'UTAMA' && incomingStatus === 'DIBATALKAN_GURU') {
            const current = riwayat.find((r) => r.attemptId === docId);
            // Percobaan yang masih berjalan (belum dikumpulkan) boleh dibuka ulang untuk kendala teknis
            if (current && current.status !== 'BERJALAN') {
              const soalUtama = await db
                .select({ questionId: schema.uhQuestions.questionId })
                .from(schema.uhQuestions)
                .where(
                  and(
                    eq(schema.uhQuestions.assessmentId, incomingAssessment),
                    eq(schema.uhQuestions.packetType, 'UTAMA')
                  )
                );
              const jawabanKirim = current.submittedAnswers as Record<string, string> | null;
              const terjawab = jawabanKirim
                ? Object.values(jawabanKirim).filter((v) => Boolean(v)).length
                : 0;
              // Tidak dibuka ulang jika sudah dijawab lengkap, atau jika data jawaban tidak lengkap (aman)
              const sudahLengkap =
                !jawabanKirim || (soalUtama.length > 0 && terjawab >= soalUtama.length);
              if (sudahLengkap) {
                sendError(
                  res,
                  409,
                  'ERR_RULE_REOPEN',
                  'Ulangan yang sudah dijawab lengkap tidak bisa dibuka ulang. Siswa yang belum tuntas akan mendapat remedial.'
                );
                return;
              }
            }
          }
          if (incomingKind === 'UTAMA' && isBaru && sudahAdaUpaya) {
            sendError(
              res,
              409,
              'ERR_RULE_RETAKE',
              'Siswa sudah pernah mengerjakan ulangan ini, sehingga tidak bisa memulai ulang.'
            );
            return;
          }
          if (incomingKind === 'REMEDIAL' && isBaru) {
            const adaUtamaSelesai = riwayat.some(
              (r) =>
                r.attemptKind === 'UTAMA' &&
                (r.status === 'TERKIRIM' || r.status === 'OTOMATIS_TERKIRIM')
            );
            if (!adaUtamaSelesai) {
              sendError(
                res,
                409,
                'ERR_RULE_REMEDIAL',
                'Remedial hanya tersedia setelah siswa mengerjakan ulangan utama.'
              );
              return;
            }
            const [skorUtama] = await db
              .select()
              .from(schema.assessmentScores)
              .where(eq(schema.assessmentScores.scoreId, `${incomingAssessment}_${incomingStudent}`))
              .limit(1);
            const { kkm: kkmRemedial } = await getKkmAndPublishFlag(
              incomingAssessment,
              String(payload.classId ?? '')
            );
            const nilaiUtama = skorUtama
              ? Number(skorUtama.originalScore ?? skorUtama.rawScore ?? 0)
              : null;
            if (nilaiUtama === null || nilaiUtama >= kkmRemedial) {
              sendError(
                res,
                409,
                'ERR_RULE_REMEDIAL',
                'Remedial hanya untuk siswa yang nilai ulangan utamanya di bawah KKM.'
              );
              return;
            }
          }
        }
      }

      if (!isTeacher) {
        const allowedSet =
          mode === 'update' ? STUDENT_UPDATABLE_TABLES : STUDENT_CREATABLE_TABLES;
        if (!allowedSet.has(colName!)) {
          sendError(res, 403, 'ERR_FORBIDDEN', 'Siswa tidak diizinkan mengubah koleksi ini.');
          return;
        }
        const stu = await getActiveStudentForUid(caller.uid);
        if (!stu) {
          sendError(res, 403, 'ERR_FORBIDDEN', 'Akun siswa aktif tidak ditemukan.');
          return;
        }
        resolvedStudent = stu;

        if (colName === 'files') {
          if (payload.ownerStudentId && payload.ownerStudentId !== stu.studentId) {
            sendError(res, 403, 'ERR_FORBIDDEN', 'Kepemilikan berkas tidak sesuai.');
            return;
          }
        } else if (colName === 'notificationReadStates') {
          if (docId !== caller.uid) {
            sendError(res, 403, 'ERR_FORBIDDEN', 'Hanya dapat mengubah status baca sendiri.');
            return;
          }
        } else if (mode === 'update') {
          const existing = await db.select().from(meta.table).where(eq(pkCol, docId)).limit(1);
          const row = existing[0] as Record<string, unknown> | undefined;
          if (!row) {
            sendError(res, 404, 'ERR_NOT_FOUND', 'Dokumen tidak ditemukan.');
            return;
          }
          const sharedUids = Array.isArray(row.sharedStudentUids)
            ? (row.sharedStudentUids as string[])
            : [];
          const ownsRow =
            row.studentUid === caller.uid ||
            row.studentId === stu.studentId ||
            sharedUids.includes(caller.uid);
          if (!ownsRow) {
            sendError(res, 403, 'ERR_FORBIDDEN', 'Tidak diizinkan memperbarui data siswa lain.');
            return;
          }
        } else {
          // create/upsert by student
          if (payload.studentUid && payload.studentUid !== caller.uid) {
            sendError(res, 403, 'ERR_FORBIDDEN', 'Identitas siswa tidak cocok.');
            return;
          }
          if (payload.studentId && payload.studentId !== stu.studentId) {
            sendError(res, 403, 'ERR_FORBIDDEN', 'ID siswa tidak cocok.');
            return;
          }
        }
      }

      const rawPayload: Record<string, unknown> = { ...payload };
      if (mode !== 'update') {
        rawPayload[meta.pkField] = rawPayload[meta.pkField] || docId;
      }

      // Waktu pengumpulan tugas dan waktu pesan siswa dicatat dengan jam server, bukan jam perangkat siswa.
      // Hanya untuk pemanggil siswa, sehingga pemulihan backup oleh guru tetap memakai waktu aslinya.
      if (!isTeacher) {
        const nowIsoServer = new Date().toISOString();
        if (colName === 'submissions' && 'submittedAtIso' in payload) {
          rawPayload.submittedAtIso = nowIsoServer;
        }
        if (colName === 'chatMessages' && mode !== 'update') {
          rawPayload.createdAtIso = nowIsoServer;
        }
      }

      // Preserve createdAtIso/updatedAtIso only on tables that actually define them; otherwise pickTableValues ignores them.
      const cleanValues = pickTableValues(meta.table, rawPayload);
      if (mode === 'update') {
        if (Object.keys(cleanValues).length > 0 || meta.hasUpdatedAt) {
          await db
            .update(meta.table)
            .set({
              ...cleanValues,
              ...(meta.hasUpdatedAt ? { updatedAt: new Date() } : {}),
            })
            .where(eq(pkCol, docId));
        }
      } else {
        await db
          .insert(meta.table)
          .values(cleanValues)
          .onConflictDoUpdate({
            target: pkCol,
            set: {
              ...cleanValues,
              ...(meta.hasUpdatedAt ? { updatedAt: new Date() } : {}),
            },
          });
      }

      const teacherUid =
        typeof rawPayload.teacherUid === 'string' && rawPayload.teacherUid
          ? rawPayload.teacherUid
          : resolvedStudent?.teacherUid
            ? String(resolvedStudent.teacherUid)
            : isTeacher
              ? caller.uid
              : '';
      if (teacherUid) {
        invalidateTeacherSqlCache(teacherUid);
      } else {
        invalidateTeacherSqlCache();
      }

      if (colName === 'classes' || colName === 'students' || colName === 'semesters') {
        deps.invalidateUnclaimedCache();
      }
      if (colName === 'teachers') {
        deps.onMutateTeachers?.();
      }
      if (colName === 'uhAnswerKeys') {
        deps.onMutateAnswerKeys?.(docId, rawPayload, false);
      }

      // Broadcast real-time update to connected teachers/students
      if (meta.teacherDomain && teacherUid) {
        deps.emitRealtime({
          teacherUid,
          scope: isTeacher ? 'ALL_STUDENTS' : 'TEACHER',
          domains: [meta.teacherDomain],
          excludeUid: caller.uid,
        });
      }

      res.json({ status: 'ok', data: { docId }, trace_id: crypto.randomUUID() });
    } catch (err) {
      handleRouteError(res, `POST /api/db/doc/${mode}`, err, 'Gagal menyimpan perubahan ke database.');
    }
  };

  router.post('/doc/create', (req, res) => void handleDocMutation(req, res, 'create'));
  router.post('/doc/update', (req, res) => void handleDocMutation(req, res, 'update'));
  router.post('/doc/upsert', (req, res) => void handleDocMutation(req, res, 'upsert'));

  router.post('/doc/remove', async (req: Request, res: Response) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller || !(await deps.isAuthorizedTeacher(caller))) {
        sendError(res, 403, 'ERR_FORBIDDEN', 'Hanya Guru/Pemilik yang dapat menghapus dokumen.');
        return;
      }
      const { colName, docId } = req.body as { colName?: string; docId?: string };
      const meta = colName ? TABLE_REGISTRY[colName] : undefined;
      if (!meta || !docId) {
        sendError(res, 400, 'ERR_VALIDATION', 'Parameter colName/docId tidak valid.');
        return;
      }
      const pkCol = meta.table[meta.pkField];
      await db.delete(meta.table).where(eq(pkCol, docId));
      invalidateTeacherSqlCache(caller.uid);
      if (colName === 'classes' || colName === 'students' || colName === 'semesters') {
        deps.invalidateUnclaimedCache();
      }
      if (colName === 'teachers') {
        deps.onMutateTeachers?.();
      }
      if (colName === 'uhAnswerKeys') {
        deps.onMutateAnswerKeys?.(docId, undefined, true);
      }
      if (meta.teacherDomain) {
        deps.emitRealtime({
          teacherUid: caller.uid,
          scope: 'ALL_STUDENTS',
          domains: [meta.teacherDomain],
          excludeUid: caller.uid,
        });
      }
      res.json({ status: 'ok', data: { removed: true }, trace_id: crypto.randomUUID() });
    } catch (err) {
      handleRouteError(res, 'POST /api/db/doc/remove', err, 'Gagal menghapus dokumen.');
    }
  });

  // 11. Audit Log append
  router.post('/audit-log', async (req: Request, res: Response) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller || !(await deps.isAuthorizedTeacher(caller))) {
        sendError(res, 403, 'ERR_FORBIDDEN', 'Akses ditolak.');
        return;
      }
      const entry = (req.body || {}) as Record<string, unknown>;
      await db
        .insert(schema.auditLogs)
        .values({
          logId: String(entry.logId || `log_${Date.now()}`),
          teacherUid: String(entry.teacherUid || caller.uid),
          actorUid: String(entry.actorUid || caller.uid),
          actorName: String(entry.actorName || 'Guru PAI').slice(0, 120),
          action: String(entry.action || 'ACTION').slice(0, 80),
          entityType: String(entry.entityType || 'ENTITY').slice(0, 60),
          entityId: String(entry.entityId || ''),
          summary: String(entry.summary || '').slice(0, 600),
          traceId: String(entry.traceId || crypto.randomUUID()),
        })
        .onConflictDoNothing();
      res.json({ status: 'ok', data: { logged: true }, trace_id: crypto.randomUUID() });
    } catch (err) {
      handleRouteError(res, 'POST /api/db/audit-log', err, 'Gagal mencatat log audit.');
    }
  });

  // 12. Chat endpoints
  router.get('/chat/rooms', async (req: Request, res: Response) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller) {
        sendError(res, 401, 'ERR_UNAUTHORIZED', 'Sesi tidak valid.');
        return;
      }
      const isTeacher = await deps.isAuthorizedTeacher(caller);
      if (isTeacher) {
        const teacherUid = String(req.query.teacherUid || caller.uid).trim() || caller.uid;
        const rows = await db
          .select()
          .from(schema.chatRooms)
          .where(eq(schema.chatRooms.teacherUid, teacherUid));
        res.json({
          status: 'ok',
          data: { rooms: rowsToDomain(rows as unknown as Record<string, unknown>[]) },
          trace_id: crypto.randomUUID(),
        });
        return;
      }

      const stu = await getActiveStudentForUid(caller.uid);
      const effectiveClassId = String(stu?.activeClassId || '').trim();
      const conditions = [eq(schema.chatRooms.studentUid, caller.uid)];
      if (effectiveClassId) {
        const sanitizedCls = effectiveClassId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48);
        conditions.push(eq(schema.chatRooms.roomId, `room_cls_${sanitizedCls}`));
      }
      const rows = await db
        .select()
        .from(schema.chatRooms)
        .where(conditions.length > 1 ? or(...conditions) : conditions[0]);
      res.json({
        status: 'ok',
        data: { rooms: rowsToDomain(rows as unknown as Record<string, unknown>[]) },
        trace_id: crypto.randomUUID(),
      });
    } catch (err) {
      handleRouteError(res, 'GET /api/db/chat/rooms', err, 'Gagal memuat ruang percakapan.');
    }
  });

  router.get('/chat/messages', async (req: Request, res: Response) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller) {
        sendError(res, 401, 'ERR_UNAUTHORIZED', 'Sesi tidak valid.');
        return;
      }
      const roomId = String(req.query.roomId || '').trim();
      const roomType = String(req.query.roomType || '').trim();
      const teacherUid = String(req.query.teacherUid || '').trim();
      if (!roomId) {
        sendError(res, 400, 'ERR_VALIDATION', 'roomId wajib diisi.');
        return;
      }

      const isTeacher = await deps.isAuthorizedTeacher(caller);
      let rows;
      if (isTeacher) {
        rows = await db
          .select()
          .from(schema.chatMessages)
          .where(
            teacherUid
              ? and(eq(schema.chatMessages.roomId, roomId), eq(schema.chatMessages.teacherUid, teacherUid))
              : eq(schema.chatMessages.roomId, roomId)
          );
      } else if (roomType === 'CLASS_DISCUSSION') {
        const stu = await getActiveStudentForUid(caller.uid);
        if (!stu) {
          sendError(res, 403, 'ERR_FORBIDDEN', 'Akun siswa aktif tidak ditemukan.');
          return;
        }
        const stuSanitizedCls = String(stu.activeClassId || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48);
        let hasClassAccess = Boolean(stuSanitizedCls && roomId === `room_cls_${stuSanitizedCls}`);
        if (!hasClassAccess) {
          const enrs = await db
            .select({ classId: schema.classEnrollments.classId })
            .from(schema.classEnrollments)
            .where(
              and(
                or(
                  eq(schema.classEnrollments.studentUid, caller.uid),
                  eq(schema.classEnrollments.studentId, stu.studentId)
                ),
                eq(schema.classEnrollments.visibilityToStudent, true)
              )
            );
          hasClassAccess = enrs.some(
            (e) => roomId === `room_cls_${String(e.classId || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48)}`
          );
        }
        if (!hasClassAccess) {
          sendError(res, 403, 'ERR_FORBIDDEN', 'Anda tidak terdaftar di kelas diskusi ini.');
          return;
        }
        rows = await db
          .select()
          .from(schema.chatMessages)
          .where(
            and(
              eq(schema.chatMessages.roomId, roomId),
              eq(schema.chatMessages.roomType, 'CLASS_DISCUSSION')
            )
          );
      } else {
        rows = await db
          .select()
          .from(schema.chatMessages)
          .where(
            and(
              eq(schema.chatMessages.roomId, roomId),
              eq(schema.chatMessages.roomType, 'PRIVATE_TEACHER_STUDENT'),
              eq(schema.chatMessages.targetStudentUid, caller.uid)
            )
          );
      }

      res.json({
        status: 'ok',
        data: { messages: rowsToDomain(rows as unknown as Record<string, unknown>[]) },
        trace_id: crypto.randomUUID(),
      });
    } catch (err) {
      handleRouteError(res, 'GET /api/db/chat/messages', err, 'Gagal memuat pesan percakapan.');
    }
  });

  router.post('/chat/send', async (req: Request, res: Response) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller) {
        sendError(res, 401, 'ERR_UNAUTHORIZED', 'Sesi tidak valid.');
        return;
      }
      const { roomSeed, message } = req.body as {
        roomSeed?: Record<string, unknown>;
        message?: Record<string, unknown>;
      };
      if (!roomSeed || !message || !roomSeed.roomId || !message.messageId) {
        sendError(res, 400, 'ERR_VALIDATION', 'Data pesan tidak lengkap.');
        return;
      }

      const isTeacher = await deps.isAuthorizedTeacher(caller);
      const roomId = String(roomSeed.roomId);
      const isFromStudent = !isTeacher;
      let verifiedStudent: typeof schema.students.$inferSelect | null = null;
      if (isFromStudent) {
        verifiedStudent = await getActiveStudentForUid(caller.uid);
        if (!verifiedStudent) {
          sendError(res, 403, 'ERR_FORBIDDEN', 'Akun siswa aktif tidak ditemukan.');
          return;
        }
        if (roomSeed.roomType === 'CLASS_DISCUSSION') {
          const stuCls = String(verifiedStudent.activeClassId || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48);
          if (!stuCls || roomId !== `room_cls_${stuCls}`) {
            sendError(res, 403, 'ERR_FORBIDDEN', 'Anda hanya dapat mengirim pesan di diskusi kelas Anda sendiri.');
            return;
          }
        } else {
          const expectedPrivId = `room_priv_${String(verifiedStudent.studentId).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48)}_`;
          if (!roomId.startsWith(expectedPrivId) && roomSeed.studentUid !== caller.uid) {
            sendError(res, 403, 'ERR_FORBIDDEN', 'Ruang obrolan privat tidak sesuai akun siswa.');
            return;
          }
        }
      }

      const previewText = String(message.body || '').trim().slice(0, 300);
      const senderName = String(
        isFromStudent && verifiedStudent?.fullName
          ? verifiedStudent.fullName
          : message.senderName || 'Pengguna'
      ).slice(0, 120);
      const createdAtIso = String(message.createdAtIso || new Date().toISOString());

      const existingRooms = await db
        .select()
        .from(schema.chatRooms)
        .where(eq(schema.chatRooms.roomId, roomId))
        .limit(1);

      if (existingRooms.length === 0) {
        const cleanRoom = pickTableValues(schema.chatRooms, {
          ...roomSeed,
          ...(isFromStudent && verifiedStudent
            ? {
                teacherUid: verifiedStudent.teacherUid,
                ...(roomSeed.roomType !== 'CLASS_DISCUSSION'
                  ? {
                      studentId: verifiedStudent.studentId,
                      studentUid: caller.uid,
                      studentName: verifiedStudent.fullName,
                    }
                  : {}),
              }
            : {}),
          lastMessageText: previewText,
          lastMessageSenderUid: caller.uid,
          lastMessageSenderName: senderName,
          lastMessageAtIso: createdAtIso,
          teacherUnreadCount: isFromStudent ? 1 : 0,
          studentUnreadCount: isFromStudent ? 0 : 1,
          isLocked: Boolean(roomSeed.isLocked),
        });
        await db.insert(schema.chatRooms).values(cleanRoom as typeof schema.chatRooms.$inferInsert);
      } else {
        const prev = existingRooms[0];
        if (prev.isLocked && isFromStudent) {
          sendError(res, 403, 'ERR_FORBIDDEN', 'Ruang diskusi kelas ini sedang dikunci oleh Guru.');
          return;
        }
        await db
          .update(schema.chatRooms)
          .set({
            lastMessageText: previewText,
            lastMessageSenderUid: caller.uid,
            lastMessageSenderName: senderName,
            lastMessageAtIso: createdAtIso,
            teacherUnreadCount: isFromStudent ? (prev.teacherUnreadCount || 0) + 1 : 0,
            studentUnreadCount: isFromStudent ? 0 : (prev.studentUnreadCount || 0) + 1,
            ...(!isFromStudent && roomSeed.studentUid && !prev.studentUid
              ? { studentUid: String(roomSeed.studentUid) }
              : {}),
            ...(!isFromStudent && roomSeed.studentName && !prev.studentName
              ? { studentName: String(roomSeed.studentName).slice(0, 120) }
              : {}),
            updatedAt: new Date(),
          })
          .where(eq(schema.chatRooms.roomId, roomId));
      }

      const cleanMsg = pickTableValues(schema.chatMessages, {
        ...message,
        senderUid: caller.uid,
        senderRole: isFromStudent ? 'SISWA' : message.senderRole || 'GURU',
        senderName,
        ...(isFromStudent && verifiedStudent ? { teacherUid: verifiedStudent.teacherUid } : {}),
        body: String(message.body || '').trim().slice(0, 1500),
        createdAtIso,
      });
      await db
        .insert(schema.chatMessages)
        .values(cleanMsg as typeof schema.chatMessages.$inferInsert)
        .onConflictDoNothing();

      const tUid = String(
        (isFromStudent && verifiedStudent?.teacherUid) || roomSeed.teacherUid || message.teacherUid || ''
      );
      if (tUid) {
        if (roomSeed.roomType === 'CLASS_DISCUSSION' && roomSeed.classId) {
          deps.emitRealtime({
            teacherUid: tUid,
            scope: 'CLASS',
            classId: String(roomSeed.classId),
            domains: ['chatRooms', 'chatMessages'],
            excludeUid: caller.uid,
          });
          deps.emitRealtime({
            teacherUid: tUid,
            scope: 'TEACHER',
            domains: ['chatRooms', 'chatMessages'],
            excludeUid: caller.uid,
          });
        } else {
          if (isFromStudent) {
            deps.emitRealtime({
              teacherUid: tUid,
              scope: 'TEACHER',
              domains: ['chatRooms', 'chatMessages'],
              excludeUid: caller.uid,
            });
          } else if (roomSeed.studentUid || message.targetStudentUid) {
            deps.emitRealtime({
              teacherUid: tUid,
              scope: 'USER',
              targetUid: String(roomSeed.studentUid || message.targetStudentUid),
              domains: ['chatRooms', 'chatMessages'],
              excludeUid: caller.uid,
            });
          }
        }
      }

      res.json({ status: 'ok', data: { sent: true }, trace_id: crypto.randomUUID() });
    } catch (err) {
      handleRouteError(res, 'POST /api/db/chat/send', err, 'Gagal mengirim pesan.');
    }
  });

  router.post('/chat/read', async (req: Request, res: Response) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller) {
        sendError(res, 401, 'ERR_UNAUTHORIZED', 'Sesi tidak valid.');
        return;
      }
      const { roomId } = req.body as { roomId?: string };
      const isTeacher = await deps.isAuthorizedTeacher(caller);
      if (roomId) {
        if (!isTeacher) {
          const stu = await getActiveStudentForUid(caller.uid);
          const [roomRow] = await db
            .select()
            .from(schema.chatRooms)
            .where(eq(schema.chatRooms.roomId, roomId))
            .limit(1);
          if (roomRow) {
            const stuSanitizedCls = String(stu?.activeClassId || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48);
            const ownsRoom =
              roomRow.studentUid === caller.uid ||
              (stuSanitizedCls && roomRow.roomId === `room_cls_${stuSanitizedCls}`);
            if (!ownsRoom) {
              sendError(res, 403, 'ERR_FORBIDDEN', 'Tidak dapat mengubah status baca ruang orang lain.');
              return;
            }
          }
        }
        await db
          .update(schema.chatRooms)
          .set({
            ...(isTeacher ? { teacherUnreadCount: 0 } : { studentUnreadCount: 0 }),
            updatedAt: new Date(),
          })
          .where(eq(schema.chatRooms.roomId, roomId));
      }
      res.json({ status: 'ok', data: { updated: true }, trace_id: crypto.randomUUID() });
    } catch (err) {
      handleRouteError(res, 'POST /api/db/chat/read', err, 'Gagal memperbarui status baca.');
    }
  });

  router.post('/chat/lock', async (req: Request, res: Response) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller || !(await deps.isAuthorizedTeacher(caller))) {
        sendError(res, 403, 'ERR_FORBIDDEN', 'Akses guru diperlukan.');
        return;
      }
      const { roomSeed, nextLocked } = req.body as {
        roomSeed?: Record<string, unknown>;
        nextLocked?: boolean;
      };
      if (!roomSeed?.roomId) {
        sendError(res, 400, 'ERR_VALIDATION', 'roomSeed wajib diisi.');
        return;
      }
      const roomId = String(roomSeed.roomId);
      const existing = await db
        .select()
        .from(schema.chatRooms)
        .where(eq(schema.chatRooms.roomId, roomId))
        .limit(1);
      if (existing.length === 0) {
        const cleanRoom = pickTableValues(schema.chatRooms, {
          ...roomSeed,
          teacherUnreadCount: 0,
          studentUnreadCount: 0,
          isLocked: Boolean(nextLocked),
        });
        await db.insert(schema.chatRooms).values(cleanRoom as typeof schema.chatRooms.$inferInsert);
      } else {
        await db
          .update(schema.chatRooms)
          .set({ isLocked: Boolean(nextLocked), updatedAt: new Date() })
          .where(eq(schema.chatRooms.roomId, roomId));
      }

      if (roomSeed.teacherUid && roomSeed.classId) {
        deps.emitRealtime({
          teacherUid: String(roomSeed.teacherUid),
          scope: 'CLASS',
          classId: String(roomSeed.classId),
          domains: ['chatRooms'],
          excludeUid: caller.uid,
        });
      }
      res.json({ status: 'ok', data: { locked: Boolean(nextLocked) }, trace_id: crypto.randomUUID() });
    } catch (err) {
      handleRouteError(res, 'POST /api/db/chat/lock', err, 'Gagal mengubah kunci diskusi.');
    }
  });

  // 13. Notification endpoints
  router.get('/notifications', async (req: Request, res: Response) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller) {
        sendError(res, 401, 'ERR_UNAUTHORIZED', 'Sesi tidak valid.');
        return;
      }
      const isTeacher = await deps.isAuthorizedTeacher(caller);
      const mode = String(req.query.mode || (isTeacher ? 'teacher' : 'student'));
      const teacherUid = String(req.query.teacherUid || '').trim();

      if (mode === 'teacher' && isTeacher) {
        const tUid = teacherUid || caller.uid;
        const rows = await db
          .select()
          .from(schema.notifications)
          .where(eq(schema.notifications.teacherUid, tUid));
        const items = rowsToDomain<Record<string, unknown>>(
          rows as unknown as Record<string, unknown>[]
        )
          .filter((n) => n.senderUid !== tUid || n.recipientUid === tUid)
          .sort((a, b) => String(b.createdAtIso || '').localeCompare(String(a.createdAtIso || '')));
        res.json({ status: 'ok', data: { items }, trace_id: crypto.randomUUID() });
        return;
      }

      if (mode === 'student-direct') {
        const rows = await db
          .select()
          .from(schema.notifications)
          .where(eq(schema.notifications.recipientUid, caller.uid));
        const items = rowsToDomain<Record<string, unknown>>(
          rows as unknown as Record<string, unknown>[]
        )
          .filter((n) => n.senderUid !== caller.uid && (!teacherUid || n.teacherUid === teacherUid))
          .sort((a, b) => String(b.createdAtIso || '').localeCompare(String(a.createdAtIso || '')));
        res.json({ status: 'ok', data: { items }, trace_id: crypto.randomUUID() });
        return;
      }

      const classId = typeof req.query.classId === 'string' ? req.query.classId.trim() : '';
      const gradeLevel = typeof req.query.gradeLevel === 'string' ? req.query.gradeLevel.trim() : '';

      const rows = await db
        .select()
        .from(schema.notifications)
        .where(
          or(
            eq(schema.notifications.recipientUid, caller.uid),
            inArray(schema.notifications.recipientScope, ['CLASS', 'GRADE', 'ALL_STUDENTS'])
          )
        );
      const items = rowsToDomain<Record<string, unknown>>(rows as unknown as Record<string, unknown>[])
        .filter((n) => {
          if (n.senderUid === caller.uid) return false;
          if (teacherUid && n.teacherUid !== teacherUid) return false;
          if (n.recipientScope === 'USER') return n.recipientUid === caller.uid;
          if (n.recipientScope === 'CLASS') return Boolean(classId && n.classId === classId);
          if (n.recipientScope === 'GRADE') return Boolean(gradeLevel && n.gradeLevel === gradeLevel);
          if (n.recipientScope === 'ALL_STUDENTS') return true;
          return false;
        })
        .sort((a, b) => String(b.createdAtIso || '').localeCompare(String(a.createdAtIso || '')));
      res.json({ status: 'ok', data: { items }, trace_id: crypto.randomUUID() });
    } catch (err) {
      handleRouteError(res, 'GET /api/db/notifications', err, 'Gagal memuat notifikasi.');
    }
  });

  router.get('/notifications/read-state', async (req: Request, res: Response) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller) {
        sendError(res, 401, 'ERR_UNAUTHORIZED', 'Sesi tidak valid.');
        return;
      }
      const rows = await db
        .select()
        .from(schema.notificationReadStates)
        .where(eq(schema.notificationReadStates.uid, caller.uid))
        .limit(1);
      const state = rows[0] ? rowToDomain(rows[0] as unknown as Record<string, unknown>) : null;
      res.json({ status: 'ok', data: { state }, trace_id: crypto.randomUUID() });
    } catch (err) {
      handleRouteError(res, 'GET /api/db/notifications/read-state', err, 'Gagal memuat status baca notifikasi.');
    }
  });

  router.post('/notifications/create', async (req: Request, res: Response) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller) {
        sendError(res, 401, 'ERR_UNAUTHORIZED', 'Sesi tidak valid.');
        return;
      }
      const notif = (req.body || {}) as Record<string, unknown>;
      if (!notif.notifId || !notif.teacherUid || !notif.title || !notif.body) {
        sendError(res, 400, 'ERR_VALIDATION', 'Data notifikasi tidak lengkap.');
        return;
      }

      const isTeacher = await deps.isAuthorizedTeacher(caller);
      const requestedScope = String(notif.recipientScope || 'USER');
      let effectiveTeacherUid = String(notif.teacherUid);

      if (!isTeacher) {
        const stu = await getActiveStudentForUid(caller.uid);
        if (!stu) {
          sendError(res, 403, 'ERR_FORBIDDEN', 'Akun siswa aktif tidak ditemukan.');
          return;
        }
        effectiveTeacherUid = String(stu.teacherUid || notif.teacherUid);
        const isDirectToTeacher =
          requestedScope === 'USER' && String(notif.recipientUid || '') === effectiveTeacherUid;
        const isOwnClassChatNotif =
          requestedScope === 'CLASS' &&
          notif.category === 'CHAT_KELAS' &&
          Boolean(stu.activeClassId && String(notif.classId || '') === stu.activeClassId);
        if (!isDirectToTeacher && !isOwnClassChatNotif) {
          sendError(res, 403, 'ERR_FORBIDDEN', 'Siswa tidak diizinkan mengirim siaran notifikasi ini.');
          return;
        }
      }

      const clean = pickTableValues(schema.notifications, {
        ...notif,
        teacherUid: effectiveTeacherUid,
        senderUid: caller.uid,
        title: String(notif.title || '').trim().slice(0, 140),
        body: String(notif.body || '').trim().slice(0, 500),
        senderName: String(notif.senderName || '').trim().slice(0, 120),
        gradeLevel: requestedScope === 'GRADE' ? notif.gradeLevel : null,
        createdAtIso: new Date().toISOString(), // waktu dari jam server, bukan jam perangkat
      });
      await db
        .insert(schema.notifications)
        .values(clean as typeof schema.notifications.$inferInsert)
        .onConflictDoUpdate({
          target: schema.notifications.notifId,
          set: { ...clean, updatedAt: new Date() },
        });

      const tUid = effectiveTeacherUid;
      const scope = requestedScope;
      if (scope === 'USER' && notif.recipientUid) {
        deps.emitRealtime({
          teacherUid: tUid,
          scope: notif.recipientUid === tUid ? 'TEACHER' : 'USER',
          targetUid: String(notif.recipientUid),
          domains: ['notifications'],
          excludeUid: caller.uid,
        });
      } else if (scope === 'CLASS' && notif.classId) {
        deps.emitRealtime({
          teacherUid: tUid,
          scope: 'CLASS',
          classId: String(notif.classId),
          domains: ['notifications'],
          excludeUid: caller.uid,
        });
      } else if (scope === 'GRADE' && notif.gradeLevel) {
        deps.emitRealtime({
          teacherUid: tUid,
          scope: 'GRADE',
          gradeLevel: notif.gradeLevel as 'X' | 'XI' | 'XII',
          domains: ['notifications'],
          excludeUid: caller.uid,
        });
      } else {
        deps.emitRealtime({
          teacherUid: tUid,
          scope: 'ALL_STUDENTS',
          domains: ['notifications'],
          excludeUid: caller.uid,
        });
      }

      res.json({ status: 'ok', data: { created: true }, trace_id: crypto.randomUUID() });
    } catch (err) {
      handleRouteError(res, 'POST /api/db/notifications/create', err, 'Gagal membuat notifikasi.');
    }
  });

  router.post('/notifications/read-state', async (req: Request, res: Response) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller) {
        sendError(res, 401, 'ERR_UNAUTHORIZED', 'Sesi tidak valid.');
        return;
      }
      const { readNotifIds = [], directNotifIdsToMark = [], markAll = false } = req.body as {
        readNotifIds?: string[];
        directNotifIdsToMark?: string[];
        markAll?: boolean;
      };
      const boundedIds = Array.from(new Set(readNotifIds)).slice(-100);
      const nowIso = new Date().toISOString();

      await db
          .insert(schema.notificationReadStates)
          .values({
            uid: caller.uid,
            lastReadAtIso: markAll ? nowIso : null,
            readNotifIds: boundedIds,
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: schema.notificationReadStates.uid,
            set: markAll
              ? { lastReadAtIso: nowIso, readNotifIds: boundedIds, updatedAt: new Date() }
              : { readNotifIds: boundedIds, updatedAt: new Date() },
          });

      if (Array.isArray(directNotifIdsToMark) && directNotifIdsToMark.length > 0) {
        await db
          .update(schema.notifications)
          .set({ isRead: true, updatedAt: new Date() })
          .where(
            and(
              inArray(schema.notifications.notifId, directNotifIdsToMark.slice(0, 25)),
              eq(schema.notifications.recipientUid, caller.uid)
            )
          );
      }

      res.json({ status: 'ok', data: { updated: true }, trace_id: crypto.randomUUID() });
    } catch (err) {
      handleRouteError(res, 'POST /api/db/notifications/read-state', err, 'Gagal menyimpan status baca notifikasi.');
    }
  });

  // 14. Seasonal endpoints
  router.get('/seasonal/data', async (req: Request, res: Response) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller) {
        sendError(res, 401, 'ERR_UNAUTHORIZED', 'Sesi tidak valid.');
        return;
      }
      const isTeacher = await deps.isAuthorizedTeacher(caller);
      const teacherUid = String(req.query.teacherUid || '').trim();
      if (isTeacher) {
        const tUid = teacherUid || caller.uid;
        const [progRows, jrnRows, repRows] = await Promise.all([
          db.select().from(schema.seasonalPrograms).where(eq(schema.seasonalPrograms.teacherUid, tUid)),
          db.select().from(schema.seasonalJournals).where(eq(schema.seasonalJournals.teacherUid, tUid)),
          db.select().from(schema.seasonalReports).where(eq(schema.seasonalReports.teacherUid, tUid)),
        ]);
        res.json({
          status: 'ok',
          data: {
            programs: rowsToDomain<Record<string, unknown>>(progRows as unknown as Record<string, unknown>[])
              .filter((p) => !p.deletedAtIso)
              .sort((a, b) => String(a.title || '').localeCompare(String(b.title || ''), 'id')),
            journals: rowsToDomain<Record<string, unknown>>(jrnRows as unknown as Record<string, unknown>[])
              .sort((a, b) => String(b.dateKey || '').localeCompare(String(a.dateKey || ''))),
            reports: rowsToDomain<Record<string, unknown>>(repRows as unknown as Record<string, unknown>[])
              .sort((a, b) => String(b.submittedAtIso || '').localeCompare(String(a.submittedAtIso || ''))),
          },
          trace_id: crypto.randomUUID(),
        });
        return;
      }

      const stu = await getActiveStudentForUid(caller.uid);
      const [progRows, jrnRows, repRows] = await Promise.all([
        db
          .select()
          .from(schema.seasonalPrograms)
          .where(eq(schema.seasonalPrograms.isVisibleToStudents, true)),
        db
          .select()
          .from(schema.seasonalJournals)
          .where(
            stu
              ? or(
                  eq(schema.seasonalJournals.studentUid, caller.uid),
                  eq(schema.seasonalJournals.studentId, stu.studentId)
                )
              : eq(schema.seasonalJournals.studentUid, caller.uid)
          ),
        db
          .select()
          .from(schema.seasonalReports)
          .where(
            stu
              ? or(
                  eq(schema.seasonalReports.studentUid, caller.uid),
                  eq(schema.seasonalReports.studentId, stu.studentId)
                )
              : eq(schema.seasonalReports.studentUid, caller.uid)
          ),
      ]);
      res.json({
        status: 'ok',
        data: {
          programs: rowsToDomain<Record<string, unknown>>(progRows as unknown as Record<string, unknown>[])
            .filter((p) => !p.deletedAtIso && (!teacherUid || p.teacherUid === teacherUid))
            .sort((a, b) => String(a.title || '').localeCompare(String(b.title || ''), 'id')),
          journals: rowsToDomain<Record<string, unknown>>(jrnRows as unknown as Record<string, unknown>[])
            .sort((a, b) => String(b.dateKey || '').localeCompare(String(a.dateKey || ''))),
          reports: rowsToDomain<Record<string, unknown>>(repRows as unknown as Record<string, unknown>[])
            .sort((a, b) => String(b.submittedAtIso || '').localeCompare(String(a.submittedAtIso || ''))),
        },
        trace_id: crypto.randomUUID(),
      });
    } catch (err) {
      handleRouteError(res, 'GET /api/db/seasonal/data', err, 'Gagal memuat data kegiatan situasional.');
    }
  });

  // 15. Attendance endpoints
  router.get('/attendance/data', async (req: Request, res: Response) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller) {
        sendError(res, 401, 'ERR_UNAUTHORIZED', 'Sesi tidak valid.');
        return;
      }
      const isTeacher = await deps.isAuthorizedTeacher(caller);
      if (isTeacher) {
        const tUid = String(req.query.teacherUid || caller.uid).trim() || caller.uid;
        const [sessRows, entRows] = await Promise.all([
          db.select().from(schema.attendanceSessions).where(eq(schema.attendanceSessions.teacherUid, tUid)),
          db.select().from(schema.attendanceEntries).where(eq(schema.attendanceEntries.teacherUid, tUid)),
        ]);
        res.json({
          status: 'ok',
          data: {
            sessions: rowsToDomain<Record<string, unknown>>(sessRows as unknown as Record<string, unknown>[])
              .sort((a, b) => {
                const byDate = String(b.dateKey || '').localeCompare(String(a.dateKey || ''));
                return byDate !== 0 ? byDate : Number(b.meetingNumber || 0) - Number(a.meetingNumber || 0);
              }),
            entries: rowsToDomain<Record<string, unknown>>(entRows as unknown as Record<string, unknown>[])
              .sort((a, b) => String(b.dateKey || '').localeCompare(String(a.dateKey || ''))),
          },
          trace_id: crypto.randomUUID(),
        });
        return;
      }

      const stu = await getActiveStudentForUid(caller.uid);
      const entRows = await db
        .select()
        .from(schema.attendanceEntries)
        .where(
          stu
            ? or(
                eq(schema.attendanceEntries.studentUid, caller.uid),
                eq(schema.attendanceEntries.studentId, stu.studentId)
              )
            : eq(schema.attendanceEntries.studentUid, caller.uid)
        );
      res.json({
        status: 'ok',
        data: {
          sessions: [],
          entries: rowsToDomain<Record<string, unknown>>(entRows as unknown as Record<string, unknown>[])
            .sort((a, b) => String(b.dateKey || '').localeCompare(String(a.dateKey || ''))),
        },
        trace_id: crypto.randomUUID(),
      });
    } catch (err) {
      handleRouteError(res, 'GET /api/db/attendance/data', err, 'Gagal memuat data presensi.');
    }
  });

  router.post('/attendance/batch', async (req: Request, res: Response) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller || !(await deps.isAuthorizedTeacher(caller))) {
        sendError(res, 403, 'ERR_FORBIDDEN', 'Akses guru diperlukan.');
        return;
      }
      const { sessionRecord, entries = [] } = req.body as {
        sessionRecord?: Record<string, unknown>;
        entries?: Record<string, unknown>[];
      };
      if (!sessionRecord?.sessionId) {
        sendError(res, 400, 'ERR_VALIDATION', 'Data sesi absensi tidak valid.');
        return;
      }

      const cleanSession = pickTableValues(schema.attendanceSessions, {
        ...sessionRecord,
        className: String(sessionRecord.className || '').trim().slice(0, 64),
        dateKey: String(sessionRecord.dateKey || '').slice(0, 16),
        meetingNumber: Math.max(1, Math.min(200, Math.round(Number(sessionRecord.meetingNumber || 1)))),
        topicTitle: String(sessionRecord.topicTitle || '').trim().slice(0, 180),
        teachingNote: String(sessionRecord.teachingNote || '').trim().slice(0, 1000),
        presentCount: Math.max(0, Number(sessionRecord.presentCount || 0)),
        sickCount: Math.max(0, Number(sessionRecord.sickCount || 0)),
        excusedCount: Math.max(0, Number(sessionRecord.excusedCount || 0)),
        absentCount: Math.max(0, Number(sessionRecord.absentCount || 0)),
        totalStudents: Math.max(0, Number(sessionRecord.totalStudents || 0)),
        recordedAtIso: String(sessionRecord.recordedAtIso || new Date().toISOString()).slice(0, 40),
      });

      await db
        .insert(schema.attendanceSessions)
        .values(cleanSession as typeof schema.attendanceSessions.$inferInsert)
        .onConflictDoUpdate({
          target: schema.attendanceSessions.sessionId,
          set: { ...cleanSession, updatedAt: new Date() },
        });

      for (const item of entries) {
        const cleanEntry = pickTableValues(schema.attendanceEntries, {
          ...item,
          className: String(item.className || '').trim().slice(0, 64),
          studentUid: String(item.studentUid || ''),
          studentName: String(item.studentName || '').trim().slice(0, 120),
          dateKey: String(item.dateKey || '').slice(0, 16),
          topicTitle: String(item.topicTitle || '').trim().slice(0, 180),
          note: String(item.note || '').trim().slice(0, 240),
          recordedAtIso: String(item.recordedAtIso || new Date().toISOString()).slice(0, 40),
        });
        await db
          .insert(schema.attendanceEntries)
          .values(cleanEntry as typeof schema.attendanceEntries.$inferInsert)
          .onConflictDoUpdate({
            target: schema.attendanceEntries.entryId,
            set: { ...cleanEntry, updatedAt: new Date() },
          });
      }

      deps.emitRealtime({
        teacherUid: String(sessionRecord.teacherUid || caller.uid),
        scope: 'CLASS',
        classId: String(sessionRecord.classId || ''),
        domains: ['attendanceEntries'],
        excludeUid: caller.uid,
      });

      res.json({ status: 'ok', data: { saved: true }, trace_id: crypto.randomUUID() });
    } catch (err) {
      handleRouteError(res, 'POST /api/db/attendance/batch', err, 'Gagal menyimpan absensi pertemuan.');
    }
  });

  router.post('/attendance/delete', async (req: Request, res: Response) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller || !(await deps.isAuthorizedTeacher(caller))) {
        sendError(res, 403, 'ERR_FORBIDDEN', 'Akses guru diperlukan.');
        return;
      }
      const { sessionId } = req.body as { sessionId?: string };
      if (!sessionId) {
        sendError(res, 400, 'ERR_VALIDATION', 'sessionId wajib diisi.');
        return;
      }
      await db.delete(schema.attendanceEntries).where(eq(schema.attendanceEntries.sessionId, sessionId));
      await db.delete(schema.attendanceSessions).where(eq(schema.attendanceSessions.sessionId, sessionId));
      deps.emitRealtime({
        teacherUid: caller.uid,
        scope: 'ALL_STUDENTS',
        domains: ['attendanceEntries'],
        excludeUid: caller.uid,
      });
      res.json({ status: 'ok', data: { deleted: true }, trace_id: crypto.randomUUID() });
    } catch (err) {
      handleRouteError(res, 'POST /api/db/attendance/delete', err, 'Gagal menghapus sesi absensi.');
    }
  });

  // 16. Tahfidz endpoints
  router.get('/tahfidz/data', async (req: Request, res: Response) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller) {
        sendError(res, 401, 'ERR_UNAUTHORIZED', 'Sesi tidak valid.');
        return;
      }
      const isTeacher = await deps.isAuthorizedTeacher(caller);
      const teacherUid = String(req.query.teacherUid || '').trim();
      const pendingOnly = req.query.pendingOnly === '1' || req.query.pendingOnly === 'true';

      if (isTeacher) {
        const tUid = teacherUid || caller.uid;
        if (pendingOnly) {
          const subRows = await db
            .select()
            .from(schema.tahfidzSubmissions)
            .where(
              and(
                eq(schema.tahfidzSubmissions.teacherUid, tUid),
                eq(schema.tahfidzSubmissions.status, 'MENUNGGU_PENILAIAN')
              )
            );
          res.json({
            status: 'ok',
            data: {
              targets: [],
              submissions: rowsToDomain<Record<string, unknown>>(
                subRows as unknown as Record<string, unknown>[]
              ).sort((a, b) =>
                String(b.submittedAtIso || '').localeCompare(String(a.submittedAtIso || ''))
              ),
            },
            trace_id: crypto.randomUUID(),
          });
          return;
        }

        const [tgtRows, subRows] = await Promise.all([
          db.select().from(schema.tahfidzTargets).where(eq(schema.tahfidzTargets.teacherUid, tUid)),
          db.select().from(schema.tahfidzSubmissions).where(eq(schema.tahfidzSubmissions.teacherUid, tUid)),
        ]);
        res.json({
          status: 'ok',
          data: {
            targets: rowsToDomain<Record<string, unknown>>(tgtRows as unknown as Record<string, unknown>[])
              .filter((t) => !t.deletedAtIso)
              .sort((a, b) => Number(a.orderIndex || 0) - Number(b.orderIndex || 0)),
            submissions: rowsToDomain<Record<string, unknown>>(
              subRows as unknown as Record<string, unknown>[]
            ).sort((a, b) =>
              String(b.submittedAtIso || '').localeCompare(String(a.submittedAtIso || ''))
            ),
          },
          trace_id: crypto.randomUUID(),
        });
        return;
      }

      const stu = await getActiveStudentForUid(caller.uid);
      const [tgtRows, subRows] = await Promise.all([
        db
          .select()
          .from(schema.tahfidzTargets)
          .where(eq(schema.tahfidzTargets.isVisibleToStudents, true)),
        db
          .select()
          .from(schema.tahfidzSubmissions)
          .where(
            stu
              ? or(
                  eq(schema.tahfidzSubmissions.studentUid, caller.uid),
                  eq(schema.tahfidzSubmissions.studentId, stu.studentId)
                )
              : eq(schema.tahfidzSubmissions.studentUid, caller.uid)
          ),
      ]);
      res.json({
        status: 'ok',
        data: {
          targets: rowsToDomain<Record<string, unknown>>(tgtRows as unknown as Record<string, unknown>[])
            .filter((t) => !t.deletedAtIso && (!teacherUid || t.teacherUid === teacherUid))
            .sort((a, b) => Number(a.orderIndex || 0) - Number(b.orderIndex || 0)),
          submissions: rowsToDomain<Record<string, unknown>>(
            subRows as unknown as Record<string, unknown>[]
          ).sort((a, b) =>
            String(b.submittedAtIso || '').localeCompare(String(a.submittedAtIso || ''))
          ),
        },
        trace_id: crypto.randomUUID(),
      });
    } catch (err) {
      handleRouteError(res, 'GET /api/db/tahfidz/data', err, 'Gagal memuat data hafalan.');
    }
  });

  // 17. Student Boot Extra Data (seasonalPrograms, tahfidzTargets, tahfidzSubmissions, attendanceEntries)
  router.get('/student/boot-extra', async (req: Request, res: Response) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller) {
        sendError(res, 401, 'ERR_UNAUTHORIZED', 'Sesi tidak valid.');
        return;
      }
      const teacherUid = String(req.query.teacherUid || '').trim();
      const stu = await getActiveStudentForUid(caller.uid);
      const [progRows, tgtRows, attRows, subRows] = await Promise.all([
        db
          .select()
          .from(schema.seasonalPrograms)
          .where(eq(schema.seasonalPrograms.isVisibleToStudents, true)),
        db
          .select()
          .from(schema.tahfidzTargets)
          .where(eq(schema.tahfidzTargets.isVisibleToStudents, true)),
        db
          .select()
          .from(schema.attendanceEntries)
          .where(
            stu
              ? or(
                  eq(schema.attendanceEntries.studentUid, caller.uid),
                  eq(schema.attendanceEntries.studentId, stu.studentId)
                )
              : eq(schema.attendanceEntries.studentUid, caller.uid)
          ),
        db
          .select()
          .from(schema.tahfidzSubmissions)
          .where(
            stu
              ? or(
                  eq(schema.tahfidzSubmissions.studentUid, caller.uid),
                  eq(schema.tahfidzSubmissions.studentId, stu.studentId)
                )
              : eq(schema.tahfidzSubmissions.studentUid, caller.uid)
          ),
      ]);

      const seasonalPrograms = rowsToDomain<Record<string, unknown>>(
        progRows as unknown as Record<string, unknown>[]
      )
        .filter((p) => !p.deletedAtIso && (!teacherUid || p.teacherUid === teacherUid))
        .sort((a, b) => String(a.title || '').localeCompare(String(b.title || ''), 'id'));

      const tahfidzTargets = rowsToDomain<Record<string, unknown>>(
        tgtRows as unknown as Record<string, unknown>[]
      )
        .filter((t) => !t.deletedAtIso && (!teacherUid || t.teacherUid === teacherUid))
        .sort((a, b) => Number(a.orderIndex || 0) - Number(b.orderIndex || 0));

      const attendanceEntries = rowsToDomain<Record<string, unknown>>(
        attRows as unknown as Record<string, unknown>[]
      ).sort((a, b) => String(b.dateKey || '').localeCompare(String(a.dateKey || '')));

      const tahfidzSubmissions =
        tahfidzTargets.length > 0
          ? rowsToDomain<Record<string, unknown>>(
              subRows as unknown as Record<string, unknown>[]
            ).sort((a, b) =>
              String(b.submittedAtIso || '').localeCompare(String(a.submittedAtIso || ''))
            )
          : [];

      res.json({
        status: 'ok',
        data: { seasonalPrograms, tahfidzTargets, tahfidzSubmissions, attendanceEntries },
        trace_id: crypto.randomUUID(),
      });
    } catch (err) {
      handleRouteError(res, 'GET /api/db/student/boot-extra', err, 'Gagal memuat modul tambahan siswa.');
    }
  });

  // 18. Teacher Lazy Maintenance Tabs (trashItems, auditLogs, archives)
  router.get('/teacher/maintenance', async (req: Request, res: Response) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller || !(await deps.isAuthorizedTeacher(caller))) {
        sendError(res, 403, 'ERR_FORBIDDEN', 'Akses guru diperlukan.');
        return;
      }
      const kind = String(req.query.kind || '').trim();
      const tUid = String(req.query.teacherUid || caller.uid).trim() || caller.uid;

      if (kind === 'trashItems') {
        const rows = await db
          .select()
          .from(schema.trashItems)
          .where(eq(schema.trashItems.teacherUid, tUid));
        res.json({
          status: 'ok',
          data: { items: rowsToDomain(rows as unknown as Record<string, unknown>[]) },
          trace_id: crypto.randomUUID(),
        });
        return;
      }
      if (kind === 'auditLogs') {
        const rows = await db
          .select()
          .from(schema.auditLogs)
          .where(eq(schema.auditLogs.teacherUid, tUid));
        const items = rowsToDomain<Record<string, unknown>>(
          rows as unknown as Record<string, unknown>[]
        ).sort((a, b) => String(b.createdAtIso || '').localeCompare(String(a.createdAtIso || '')));
        res.json({ status: 'ok', data: { items }, trace_id: crypto.randomUUID() });
        return;
      }
      if (kind === 'archives') {
        const rows = await db
          .select()
          .from(schema.archives)
          .where(eq(schema.archives.teacherUid, tUid));
        res.json({
          status: 'ok',
          data: { items: rowsToDomain(rows as unknown as Record<string, unknown>[]) },
          trace_id: crypto.randomUUID(),
        });
        return;
      }
      sendError(res, 400, 'ERR_VALIDATION', 'Parameter kind tidak valid.');
    } catch (err) {
      handleRouteError(res, 'GET /api/db/teacher/maintenance', err, 'Gagal memuat data pemeliharaan.');
    }
  });

  // 19. Teacher collection delta endpoint (replaces Firestore onSnapshot delta listener)
  router.get('/delta/:colName', async (req: Request, res: Response) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller || !(await deps.isAuthorizedTeacher(caller))) {
        sendError(res, 403, 'ERR_FORBIDDEN', 'Akses guru diperlukan.');
        return;
      }
      const colName = req.params.colName;
      const meta = TABLE_REGISTRY[colName];
      if (!meta || !meta.hasUpdatedAt && colName !== 'notifications') {
        sendError(res, 400, 'ERR_VALIDATION', 'Koleksi delta tidak didukung.');
        return;
      }
      const teacherUid = String(req.query.teacherUid || caller.uid).trim() || caller.uid;
      const sinceMs = Math.max(0, Number(req.query.sinceMs || 0));
      const sinceDate = new Date(sinceMs);

      const rows = await db
        .select()
        .from(meta.table)
        .where(
          and(
            eq(meta.table.teacherUid, teacherUid),
            gt(meta.table.updatedAt, sinceDate)
          )
        );

      let maxUpdatedAtMs = sinceMs;
      for (const r of rows as Array<{ updatedAt?: Date }>) {
        if (r.updatedAt instanceof Date) {
          const ms = r.updatedAt.getTime();
          if (ms > maxUpdatedAtMs) maxUpdatedAtMs = ms;
        }
      }

      res.json({
        status: 'ok',
        data: {
          items: rowsToDomain(rows as unknown as Record<string, unknown>[]),
          maxUpdatedAtMs,
        },
        trace_id: crypto.randomUUID(),
      });
    } catch (err) {
      handleRouteError(res, 'GET /api/db/delta/:colName', err, 'Gagal memuat perubahan terbaru.');
    }
  });

  // 20. Targeted Single-Domain Fetchers for SSE & Student/Teacher Sync
  router.get('/domain/:domain', async (req: Request, res: Response) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller) {
        sendError(res, 401, 'ERR_UNAUTHORIZED', 'Sesi tidak valid.');
        return;
      }
      const domain = req.params.domain;
      const teacherUid = String(req.query.teacherUid || '').trim();
      const isTeacher = await deps.isAuthorizedTeacher(caller);

      if (isTeacher && req.query.scope === 'teacher') {
        const tUid = teacherUid || caller.uid;
        if (domain === 'submissions') {
          const rows = await db
            .select()
            .from(schema.submissions)
            .where(eq(schema.submissions.teacherUid, tUid));
          res.json({ status: 'ok', data: rowsToDomain(rows as unknown as Record<string, unknown>[]), trace_id: crypto.randomUUID() });
          return;
        }
        if (domain === 'uhAttempts') {
          const rows = await db
            .select()
            .from(schema.uhAttempts)
            .where(eq(schema.uhAttempts.teacherUid, tUid));
          res.json({ status: 'ok', data: rowsToDomain(rows as unknown as Record<string, unknown>[]), trace_id: crypto.randomUUID() });
          return;
        }
        if (domain === 'scores') {
          const rows = await db
            .select()
            .from(schema.assessmentScores)
            .where(eq(schema.assessmentScores.teacherUid, tUid));
          res.json({ status: 'ok', data: rowsToDomain(rows as unknown as Record<string, unknown>[]), trace_id: crypto.randomUUID() });
          return;
        }
      }

      // Student-scoped single-domain queries (use shared cache when applicable)
      if (domain === 'assessmentsAndDeadlines') {
        const shared = teacherUid ? await getOrCacheTeacherSharedData(teacherUid) : null;
        res.json({
          status: 'ok',
          data: {
            assessments: (shared?.assessments || []).filter(
              (a) => a.isPublished === true && !a.deletedAtIso
            ),
            deadlines: shared?.deadlines || [],
          },
          trace_id: crypto.randomUUID(),
        });
        return;
      }
      if (domain === 'uhQuestions') {
        const shared = teacherUid ? await getOrCacheTeacherSharedData(teacherUid) : null;
        const publishedIds = new Set(
          (shared?.assessments || [])
            .filter((a) => a.isPublished === true && !a.deletedAtIso)
            .map((a) => String(a.assessmentId || ''))
        );
        res.json({
          status: 'ok',
          data: {
            items: (shared?.uhQuestions || []).filter((q) =>
              publishedIds.has(String(q.assessmentId || ''))
            ),
          },
          trace_id: crypto.randomUUID(),
        });
        return;
      }
      if (domain === 'chaptersAndMaterials') {
        const shared = teacherUid ? await getOrCacheTeacherSharedData(teacherUid) : null;
        res.json({
          status: 'ok',
          data: {
            chapters: (shared?.chapters || []).filter((c) => !c.deletedAtIso),
            materials: (shared?.materials || []).filter(
              (m) => m.isPublished === true && !m.deletedAtIso
            ),
          },
          trace_id: crypto.randomUUID(),
        });
        return;
      }
      if (domain === 'ownSubmissionsAndGroups') {
        const stu = await getActiveStudentForUid(caller.uid);
        const [subRows, grpRows] = await Promise.all([
          db
            .select()
            .from(schema.submissions)
            .where(
              or(
                eq(schema.submissions.studentUid, caller.uid),
                ...(stu ? [eq(schema.submissions.studentId, stu.studentId)] : []),
                sql`${schema.submissions.sharedStudentUids} @> ${JSON.stringify([caller.uid])}::jsonb`
              )
            ),
          db
            .select()
            .from(schema.taskGroups)
            .where(
              stu
                ? or(
                    sql`${schema.taskGroups.memberStudentIds} @> ${JSON.stringify([stu.studentId])}::jsonb`,
                    sql`${schema.taskGroups.memberStudentUids} @> ${JSON.stringify([caller.uid])}::jsonb`
                  )
                : sql`${schema.taskGroups.memberStudentUids} @> ${JSON.stringify([caller.uid])}::jsonb`
            ),
        ]);
        res.json({
          status: 'ok',
          data: {
            submissions: rowsToDomain(subRows as unknown as Record<string, unknown>[]),
            taskGroups: rowsToDomain(grpRows as unknown as Record<string, unknown>[]).filter(
              (g) => !teacherUid || g.teacherUid === teacherUid
            ),
          },
          trace_id: crypto.randomUUID(),
        });
        return;
      }
      if (domain === 'ownScores') {
        const stu = await getActiveStudentForUid(caller.uid);
        const rows = await db
          .select()
          .from(schema.assessmentScores)
          .where(
            and(
              stu
                ? or(
                    eq(schema.assessmentScores.studentUid, caller.uid),
                    eq(schema.assessmentScores.studentId, stu.studentId)
                  )
                : eq(schema.assessmentScores.studentUid, caller.uid),
              eq(schema.assessmentScores.isPublishedToStudent, true)
            )
          );
        res.json({ status: 'ok', data: { items: rowsToDomain(rows as unknown as Record<string, unknown>[]) }, trace_id: crypto.randomUUID() });
        return;
      }
      if (domain === 'ownUhAttempts') {
        const stu = await getActiveStudentForUid(caller.uid);
        const rows = await db
          .select()
          .from(schema.uhAttempts)
          .where(
            stu
              ? or(
                  eq(schema.uhAttempts.studentUid, caller.uid),
                  eq(schema.uhAttempts.studentId, stu.studentId)
                )
              : eq(schema.uhAttempts.studentUid, caller.uid)
          );
        res.json({ status: 'ok', data: { items: rowsToDomain(rows as unknown as Record<string, unknown>[]) }, trace_id: crypto.randomUUID() });
        return;
      }
      if (domain === 'ownReportGrades') {
        const stu = await getActiveStudentForUid(caller.uid);
        const rows = await db
          .select()
          .from(schema.reportGrades)
          .where(
            and(
              stu
                ? or(
                    eq(schema.reportGrades.studentUid, caller.uid),
                    eq(schema.reportGrades.studentId, stu.studentId)
                  )
                : eq(schema.reportGrades.studentUid, caller.uid),
              eq(schema.reportGrades.isPublished, true)
            )
          );
        res.json({ status: 'ok', data: { items: rowsToDomain(rows as unknown as Record<string, unknown>[]) }, trace_id: crypto.randomUUID() });
        return;
      }
      if (domain === 'settingsAndSemesters') {
        const shared = teacherUid ? await getOrCacheTeacherSharedData(teacherUid) : null;
        res.json({
          status: 'ok',
          data: {
            settings: shared?.settings || null,
            semesters: shared?.semesters || [],
          },
          trace_id: crypto.randomUUID(),
        });
        return;
      }

      sendError(res, 400, 'ERR_VALIDATION', `Domain tidak dikenal: ${domain}`);
    } catch (err) {
      handleRouteError(res, 'GET /api/db/domain/:domain', err, 'Gagal memuat domain.');
    }
  });

  // 21. Batch upsert UH Questions + Answer Keys (for Bank Soal & Excel/JSON import)
  router.post('/questions/batch-upsert', async (req: Request, res: Response) => {
    try {
      await ensureCbtSchemaInitialized();
      const caller = await deps.verifyBearerToken(req);
      if (!caller || !(await deps.isAuthorizedTeacher(caller))) {
        sendError(res, 403, 'ERR_FORBIDDEN', 'Hanya Guru/Pemilik yang dapat menyimpan batch soal.');
        return;
      }
      const { questions = [], answerKeys = [] } = req.body as {
        questions?: Array<Record<string, unknown>>;
        answerKeys?: Array<Record<string, unknown>>;
      };
      if (!Array.isArray(questions) || !Array.isArray(answerKeys)) {
        sendError(res, 400, 'ERR_VALIDATION', 'Format daftar soal/kunci jawaban tidak valid.');
        return;
      }

      const resolvedTeacherUid =
        typeof questions[0]?.teacherUid === 'string' && questions[0].teacherUid
          ? String(questions[0].teacherUid)
          : caller.uid;

      for (const q of questions) {
        const cleanQ = pickTableValues(schema.uhQuestions, {
          ...q,
          teacherUid: typeof q.teacherUid === 'string' && q.teacherUid ? q.teacherUid : resolvedTeacherUid,
        });
        if (!cleanQ.questionId || !cleanQ.assessmentId) continue;
        await db
          .insert(schema.uhQuestions)
          .values(cleanQ as typeof schema.uhQuestions.$inferInsert)
          .onConflictDoUpdate({
            target: schema.uhQuestions.questionId,
            set: {
              ...cleanQ,
              updatedAt: new Date(),
            },
          });
      }

      for (const k of answerKeys) {
        const keyPayload = {
          ...k,
          teacherUid: typeof k.teacherUid === 'string' && k.teacherUid ? k.teacherUid : resolvedTeacherUid,
        };
        const cleanK = pickTableValues(schema.uhAnswerKeys, keyPayload);
        if (!cleanK.questionId || !cleanK.assessmentId) continue;
        await db
          .insert(schema.uhAnswerKeys)
          .values(cleanK as typeof schema.uhAnswerKeys.$inferInsert)
          .onConflictDoUpdate({
            target: schema.uhAnswerKeys.questionId,
            set: {
              ...cleanK,
              updatedAt: new Date(),
            },
          });
        deps.onMutateAnswerKeys?.(String(cleanK.questionId), keyPayload, false);
      }

      invalidateTeacherSqlCache(resolvedTeacherUid);
      deps.emitRealtime({
        teacherUid: resolvedTeacherUid,
        scope: 'ALL_STUDENTS',
        domains: ['uhQuestions'],
        excludeUid: caller.uid,
      });

      res.json({
        status: 'ok',
        data: { savedQuestions: questions.length, savedKeys: answerKeys.length },
        trace_id: crypto.randomUUID(),
      });
    } catch (err) {
      handleRouteError(res, 'POST /api/db/questions/batch-upsert', err, 'Gagal menyimpan batch butir soal.');
    }
  });

  // 22. Save Question Bank + Items
  router.post('/question-bank/save', async (req: Request, res: Response) => {
    try {
      await ensureCbtSchemaInitialized();
      const caller = await deps.verifyBearerToken(req);
      if (!caller || !(await deps.isAuthorizedTeacher(caller))) {
        sendError(res, 403, 'ERR_FORBIDDEN', 'Hanya Guru/Pemilik yang dapat menyimpan Bank Soal.');
        return;
      }
      const { bank, items = [], replaceItems = true } = req.body as {
        bank?: Record<string, unknown>;
        items?: Array<Record<string, unknown>>;
        replaceItems?: boolean;
      };
      if (!bank || !bank.bankId || !bank.title) {
        sendError(res, 400, 'ERR_VALIDATION', 'Data Bank Soal tidak lengkap.');
        return;
      }
      const teacherUid =
        typeof bank.teacherUid === 'string' && bank.teacherUid ? String(bank.teacherUid) : caller.uid;
      const bankValues = pickTableValues(schema.questionBanks, {
        ...bank,
        teacherUid,
        questionCount: Array.isArray(items) ? items.length : Number(bank.questionCount || 0),
      });
      await db
        .insert(schema.questionBanks)
        .values(bankValues as typeof schema.questionBanks.$inferInsert)
        .onConflictDoUpdate({
          target: schema.questionBanks.bankId,
          set: {
            ...bankValues,
            updatedAt: new Date(),
          },
        });

      if (replaceItems) {
        await db
          .delete(schema.questionBankItems)
          .where(eq(schema.questionBankItems.bankId, String(bank.bankId)));
      }
      for (const item of items) {
        const cleanItem = pickTableValues(schema.questionBankItems, {
          ...item,
          bankId: String(bank.bankId),
          teacherUid,
        });
        if (!cleanItem.itemId) continue;
        await db
          .insert(schema.questionBankItems)
          .values(cleanItem as typeof schema.questionBankItems.$inferInsert)
          .onConflictDoUpdate({
            target: schema.questionBankItems.itemId,
            set: {
              ...cleanItem,
              updatedAt: new Date(),
            },
          });
      }

      res.json({
        status: 'ok',
        data: { bankId: String(bank.bankId), itemCount: items.length },
        trace_id: crypto.randomUUID(),
      });
    } catch (err) {
      handleRouteError(res, 'POST /api/db/question-bank/save', err, 'Gagal menyimpan Bank Soal ke database.');
    }
  });

  // 23. Delete Question Bank + its Items
  router.delete('/question-bank/:bankId', async (req: Request, res: Response) => {
    try {
      await ensureCbtSchemaInitialized();
      const caller = await deps.verifyBearerToken(req);
      if (!caller || !(await deps.isAuthorizedTeacher(caller))) {
        sendError(res, 403, 'ERR_FORBIDDEN', 'Hanya Guru/Pemilik yang dapat menghapus Bank Soal.');
        return;
      }
      const bankId = String(req.params.bankId || '').trim();
      if (!bankId) {
        sendError(res, 400, 'ERR_VALIDATION', 'ID Bank Soal tidak valid.');
        return;
      }
      await db.delete(schema.questionBankItems).where(eq(schema.questionBankItems.bankId, bankId));
      await db.delete(schema.questionBanks).where(eq(schema.questionBanks.bankId, bankId));
      res.json({ status: 'ok', data: { removed: true }, trace_id: crypto.randomUUID() });
    } catch (err) {
      handleRouteError(res, 'DELETE /api/db/question-bank/:bankId', err, 'Gagal menghapus Bank Soal.');
    }
  });

  // 24. Student sparse UH draft & flag autosave (keeps attempt state recoverable across devices)
  router.post('/uh/attempt-draft', async (req: Request, res: Response) => {
    try {
      await ensureCbtSchemaInitialized();
      const caller = await deps.verifyBearerToken(req);
      if (!caller) {
        sendError(res, 401, 'ERR_UNAUTHORIZED', 'Sesi tidak valid.');
        return;
      }
      const { attemptId, draftAnswers, flaggedQuestionIds } = req.body as {
        attemptId?: string;
        draftAnswers?: Record<string, string>;
        flaggedQuestionIds?: string[];
      };
      if (!attemptId) {
        sendError(res, 400, 'ERR_VALIDATION', 'attemptId diperlukan.');
        return;
      }
      const [att] = await db
        .select()
        .from(schema.uhAttempts)
        .where(eq(schema.uhAttempts.attemptId, attemptId))
        .limit(1);
      if (!att) {
        sendError(res, 404, 'ERR_NOT_FOUND', 'Sesi ujian tidak ditemukan.');
        return;
      }
      if (att.studentUid !== caller.uid) {
        sendError(res, 403, 'ERR_FORBIDDEN', 'Tidak diizinkan memperbarui sesi siswa lain.');
        return;
      }
      if (att.status !== 'BERJALAN') {
        res.json({ status: 'ok', data: { skipped: true }, trace_id: crypto.randomUUID() });
        return;
      }
      await db
        .update(schema.uhAttempts)
        .set({
          ...(draftAnswers && typeof draftAnswers === 'object' ? { draftAnswers } : {}),
          ...(Array.isArray(flaggedQuestionIds) ? { flaggedQuestionIds } : {}),
          updatedAt: new Date(),
        })
        .where(eq(schema.uhAttempts.attemptId, attemptId));
      res.json({ status: 'ok', data: { saved: true }, trace_id: crypto.randomUUID() });
    } catch (err) {
      handleRouteError(res, 'POST /api/db/uh/attempt-draft', err, 'Gagal menyimpan draf jawaban.');
    }
  });

  return router;
}
