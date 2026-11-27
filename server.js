var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// server.ts
import express2 from "express";
import multer from "multer";
import crypto2 from "node:crypto";
import fs2 from "node:fs";
import path2 from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { pathToFileURL } from "node:url";
import zlib from "node:zlib";
import * as webpush from "web-push";
import { and as and2, eq as eq2, inArray as inArray2, or as or2, sql as sql2 } from "drizzle-orm";

// src/lib/envLoader.ts
import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
var envLoaded = false;
function loadLocalEnv() {
  if (envLoaded) return;
  envLoaded = true;
  const cwd = process.cwd();
  const baseEnvPath = path.resolve(cwd, ".env");
  const localEnvPath = path.resolve(cwd, ".env.local");
  if (fs.existsSync(baseEnvPath)) {
    dotenv.config({ path: baseEnvPath });
  } else {
    dotenv.config();
  }
  if (fs.existsSync(localEnvPath)) {
    dotenv.config({ path: localEnvPath, override: true });
  }
}

// src/db/index.ts
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

// src/db/schema.ts
var schema_exports = {};
__export(schema_exports, {
  academicYears: () => academicYears,
  admins: () => admins,
  archives: () => archives,
  assessmentScores: () => assessmentScores,
  assessments: () => assessments,
  attendanceEntries: () => attendanceEntries,
  attendanceSessions: () => attendanceSessions,
  auditLogs: () => auditLogs,
  chapters: () => chapters,
  chatMessages: () => chatMessages,
  chatRooms: () => chatRooms,
  classDeadlines: () => classDeadlines,
  classEnrollments: () => classEnrollments,
  classSchedules: () => classSchedules,
  classes: () => classes,
  files: () => files,
  gradeSummaries: () => gradeSummaries,
  idempotencyRecords: () => idempotencyRecords,
  materials: () => materials,
  notificationReadStates: () => notificationReadStates,
  notifications: () => notifications,
  practiceAttempts: () => practiceAttempts,
  pushSubscriptions: () => pushSubscriptions,
  reportGrades: () => reportGrades,
  reportTeacherNotes: () => reportTeacherNotes,
  seasonalJournals: () => seasonalJournals,
  seasonalPrograms: () => seasonalPrograms,
  seasonalReports: () => seasonalReports,
  semesters: () => semesters,
  studentActivationRoster: () => studentActivationRoster,
  studentIdentityIndex: () => studentIdentityIndex,
  students: () => students,
  submissions: () => submissions,
  systemSecrets: () => systemSecrets,
  systemSettings: () => systemSettings,
  tahfidzSubmissions: () => tahfidzSubmissions,
  tahfidzTargets: () => tahfidzTargets,
  taskGroups: () => taskGroups,
  teacherClassAssignments: () => teacherClassAssignments,
  teacherPublicProfiles: () => teacherPublicProfiles,
  teachers: () => teachers,
  trashItems: () => trashItems,
  uhAnswerKeys: () => uhAnswerKeys,
  uhAttempts: () => uhAttempts,
  uhQuestions: () => uhQuestions,
  users: () => users
});
import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp
} from "drizzle-orm/pg-core";
var admins = pgTable("admins", {
  uid: text("uid").primaryKey(),
  email: text("email").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
});
var users = pgTable("users", {
  uid: text("uid").primaryKey(),
  role: text("role").notNull(),
  // OWNER | GURU | SISWA
  profileId: text("profile_id").notNull(),
  displayName: text("display_name").notNull(),
  status: text("status").notNull(),
  // ACTIVE | INACTIVE | LOCKED
  sessionVersion: integer("session_version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
});
var teachers = pgTable(
  "teachers",
  {
    teacherId: text("teacher_id").primaryKey(),
    uid: text("uid").notNull().unique(),
    email: text("email").notNull(),
    fullName: text("full_name").notNull(),
    gender: text("gender"),
    // 'L' | 'P'
    photoFileId: text("photo_file_id"),
    nip: text("nip"),
    jabatan: text("jabatan"),
    subjectName: text("subject_name"),
    schoolName: text("school_name"),
    extraDuties: text("extra_duties"),
    contactPhone: text("contact_phone"),
    isOwner: boolean("is_owner").notNull().default(false),
    status: text("status").notNull().default("ACTIVE"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [index("teachers_uid_idx").on(table.uid)]
);
var teacherPublicProfiles = pgTable("teacher_public_profiles", {
  teacherUid: text("teacher_uid").primaryKey(),
  fullName: text("full_name").notNull(),
  gender: text("gender"),
  photoFileId: text("photo_file_id"),
  nip: text("nip"),
  jabatan: text("jabatan"),
  subjectName: text("subject_name"),
  schoolName: text("school_name"),
  extraDuties: text("extra_duties"),
  contactPhone: text("contact_phone"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
});
var systemSettings = pgTable("system_settings", {
  settingKey: text("setting_key").primaryKey(),
  teacherUid: text("teacher_uid").notNull(),
  bobotUh: doublePrecision("bobot_uh").notNull(),
  bobotTugas: doublePrecision("bobot_tugas").notNull(),
  bobotPas: doublePrecision("bobot_pas").notNull(),
  kkmX: doublePrecision("kkm_x").notNull(),
  kkmXI: doublePrecision("kkm_xi").notNull(),
  kkmXII: doublePrecision("kkm_xii").notNull(),
  latePenaltyPerDay: doublePrecision("late_penalty_per_day").notNull(),
  maxLatePenalty: doublePrecision("max_late_penalty").notNull(),
  remedialDays: integer("remedial_days").notNull(),
  retentionDays: integer("retention_days").notNull(),
  caraPenilaianTampil: boolean("cara_penilaian_tampil").notNull().default(false),
  predicateA: doublePrecision("predicate_a").notNull(),
  predicateB: doublePrecision("predicate_b").notNull(),
  predicateC: doublePrecision("predicate_c").notNull(),
  predicateAutoFromKkm: boolean("predicate_auto_from_kkm").default(true),
  predicateAX: doublePrecision("predicate_a_x"),
  predicateBX: doublePrecision("predicate_b_x"),
  predicateCX: doublePrecision("predicate_c_x"),
  predicateAXI: doublePrecision("predicate_a_xi"),
  predicateBXI: doublePrecision("predicate_b_xi"),
  predicateCXI: doublePrecision("predicate_c_xi"),
  predicateAXII: doublePrecision("predicate_a_xii"),
  predicateBXII: doublePrecision("predicate_b_xii"),
  predicateCXII: doublePrecision("predicate_c_xii"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
});
var academicYears = pgTable(
  "academic_years",
  {
    academicYearId: text("academic_year_id").primaryKey(),
    teacherUid: text("teacher_uid").notNull(),
    label: text("label").notNull(),
    isCurrent: boolean("is_current").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [index("academic_years_teacher_idx").on(table.teacherUid)]
);
var semesters = pgTable(
  "semesters",
  {
    semesterId: text("semester_id").primaryKey(),
    academicYearId: text("academic_year_id").notNull(),
    academicYearLabel: text("academic_year_label").notNull(),
    teacherUid: text("teacher_uid").notNull(),
    term: text("term").notNull(),
    // GANJIL | GENAP
    status: text("status").notNull(),
    // BERJALAN | ARSIP
    closedAtIso: text("closed_at_iso"),
    filePurgeAfterIso: text("file_purge_after_iso"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [index("semesters_teacher_idx").on(table.teacherUid)]
);
var classes = pgTable(
  "classes",
  {
    classId: text("class_id").primaryKey(),
    academicYearId: text("academic_year_id").notNull(),
    semesterId: text("semester_id").notNull(),
    teacherUid: text("teacher_uid").notNull(),
    gradeLevel: text("grade_level").notNull(),
    // X | XI | XII
    className: text("class_name").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    accessOpened: boolean("access_opened").notNull().default(false),
    activeStudentCount: integer("active_student_count").notNull().default(0),
    deletedAtIso: text("deleted_at_iso"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [
    index("classes_teacher_idx").on(table.teacherUid),
    index("classes_access_opened_idx").on(table.accessOpened)
  ]
);
var students = pgTable(
  "students",
  {
    studentId: text("student_id").primaryKey(),
    studentUid: text("student_uid"),
    googleEmail: text("google_email"),
    teacherUid: text("teacher_uid").notNull(),
    nis: text("nis").notNull(),
    nisn: text("nisn").notNull(),
    fullName: text("full_name").notNull(),
    gender: text("gender").notNull(),
    // L | P
    status: text("status").notNull().default("AKTIF"),
    // AKTIF | PINDAH | LULUS
    isActivated: boolean("is_activated").notNull().default(false),
    activeClassId: text("active_class_id"),
    activeClassName: text("active_class_name"),
    activeGradeLevel: text("active_grade_level").notNull(),
    photoFileId: text("photo_file_id"),
    contactPhone: text("contact_phone"),
    purgeAfterIso: text("purge_after_iso"),
    deletedAtIso: text("deleted_at_iso"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [
    index("students_teacher_idx").on(table.teacherUid),
    index("students_uid_idx").on(table.studentUid),
    index("students_nis_idx").on(table.nis),
    index("students_email_idx").on(table.googleEmail)
  ]
);
var studentIdentityIndex = pgTable("student_identity_index", {
  nis: text("nis").primaryKey(),
  studentId: text("student_id").notNull(),
  nisn: text("nisn").notNull(),
  passwordSalt: text("password_salt"),
  passwordHash: text("password_hash"),
  failedAttempts: integer("failed_attempts").notNull().default(0),
  lockedUntilMs: doublePrecision("locked_until_ms").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
});
var studentActivationRoster = pgTable(
  "student_activation_roster",
  {
    studentId: text("student_id").primaryKey(),
    teacherUid: text("teacher_uid").notNull(),
    fullName: text("full_name").notNull(),
    classId: text("class_id").notNull(),
    className: text("class_name").notNull(),
    gradeLevel: text("grade_level").notNull(),
    status: text("status").notNull(),
    isClaimed: boolean("is_claimed").notNull().default(false),
    claimedByUid: text("claimed_by_uid"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [
    index("roster_teacher_idx").on(table.teacherUid),
    index("roster_unclaimed_idx").on(table.status, table.isClaimed)
  ]
);
var classEnrollments = pgTable(
  "class_enrollments",
  {
    enrollmentId: text("enrollment_id").primaryKey(),
    studentId: text("student_id").notNull(),
    studentUid: text("student_uid"),
    teacherUid: text("teacher_uid").notNull(),
    classId: text("class_id").notNull(),
    className: text("class_name").notNull(),
    academicYearId: text("academic_year_id").notNull(),
    semesterId: text("semester_id").notNull(),
    gradeLevel: text("grade_level").notNull(),
    status: text("status").notNull(),
    startDateIso: text("start_date_iso").notNull(),
    endDateIso: text("end_date_iso"),
    visibilityToStudent: boolean("visibility_to_student").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [
    index("enrollments_teacher_idx").on(table.teacherUid),
    index("enrollments_student_uid_idx").on(table.studentUid),
    index("enrollments_student_id_idx").on(table.studentId)
  ]
);
var teacherClassAssignments = pgTable(
  "teacher_class_assignments",
  {
    assignmentMapId: text("assignment_map_id").primaryKey(),
    teacherId: text("teacher_id").notNull(),
    teacherUid: text("teacher_uid").notNull(),
    classId: text("class_id").notNull(),
    semesterId: text("semester_id").notNull(),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [index("tca_teacher_idx").on(table.teacherUid)]
);
var chapters = pgTable(
  "chapters",
  {
    chapterId: text("chapter_id").primaryKey(),
    semesterId: text("semester_id").notNull(),
    teacherUid: text("teacher_uid").notNull(),
    gradeLevel: text("grade_level").notNull(),
    orderIndex: integer("order_index").notNull().default(0),
    title: text("title").notNull(),
    summary: text("summary"),
    deletedAtIso: text("deleted_at_iso"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [index("chapters_teacher_idx").on(table.teacherUid)]
);
var materials = pgTable(
  "materials",
  {
    materialId: text("material_id").primaryKey(),
    semesterId: text("semester_id").notNull(),
    chapterId: text("chapter_id").notNull(),
    teacherUid: text("teacher_uid").notNull(),
    gradeLevel: text("grade_level").notNull(),
    contentMode: text("content_mode").notNull(),
    mediaType: text("media_type").notNull(),
    title: text("title").notNull(),
    externalUrl: text("external_url"),
    sanitizedArticleHtml: text("sanitized_article_html"),
    attachmentFileId: text("attachment_file_id"),
    attachmentFileName: text("attachment_file_name"),
    isPublished: boolean("is_published").notNull().default(false),
    orderIndex: integer("order_index").notNull().default(0),
    deletedAtIso: text("deleted_at_iso"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [
    index("materials_teacher_idx").on(table.teacherUid),
    index("materials_published_idx").on(table.isPublished)
  ]
);
var assessments = pgTable(
  "assessments",
  {
    assessmentId: text("assessment_id").primaryKey(),
    semesterId: text("semester_id").notNull(),
    teacherUid: text("teacher_uid").notNull(),
    gradeLevel: text("grade_level").notNull(),
    type: text("type").notNull(),
    // TUGAS | UH | PAS
    chapterId: text("chapter_id"),
    title: text("title").notNull(),
    instructions: text("instructions"),
    acceptsFile: boolean("accepts_file").notNull().default(true),
    acceptsLink: boolean("accepts_link").notNull().default(true),
    latePenaltyPerDay: doublePrecision("late_penalty_per_day").notNull().default(0),
    maxLatePenalty: doublePrecision("max_late_penalty").notNull().default(0),
    uhMethod: text("uh_method").notNull().default("NONE"),
    durationMinutes: integer("duration_minutes").notNull().default(0),
    shuffleQuestions: boolean("shuffle_questions").notNull().default(false),
    autoRemedialEnabled: boolean("auto_remedial_enabled").notNull().default(false),
    remedialWindowDays: integer("remedial_window_days").notNull().default(7),
    isGroupTask: boolean("is_group_task").default(false),
    isPublished: boolean("is_published").notNull().default(false),
    deletedAtIso: text("deleted_at_iso"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [
    index("assessments_teacher_idx").on(table.teacherUid),
    index("assessments_published_idx").on(table.isPublished)
  ]
);
var classDeadlines = pgTable(
  "class_deadlines",
  {
    deadlineId: text("deadline_id").primaryKey(),
    assessmentId: text("assessment_id").notNull(),
    classId: text("class_id").notNull(),
    semesterId: text("semester_id").notNull(),
    teacherUid: text("teacher_uid").notNull(),
    openAtIso: text("open_at_iso"),
    dueAtIso: text("due_at_iso").notNull(),
    scoresPublished: boolean("scores_published").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [
    index("deadlines_teacher_idx").on(table.teacherUid),
    index("deadlines_assessment_idx").on(table.assessmentId)
  ]
);
var taskGroups = pgTable(
  "task_groups",
  {
    groupId: text("group_id").primaryKey(),
    assessmentId: text("assessment_id").notNull(),
    semesterId: text("semester_id").notNull(),
    classId: text("class_id").notNull(),
    teacherUid: text("teacher_uid").notNull(),
    groupName: text("group_name").notNull(),
    memberStudentIds: jsonb("member_student_ids").$type().notNull().default([]),
    memberStudentUids: jsonb("member_student_uids").$type().notNull().default([]),
    memberLabels: jsonb("member_labels").$type().notNull().default([]),
    leaderStudentId: text("leader_student_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [index("task_groups_teacher_idx").on(table.teacherUid)]
);
var submissions = pgTable(
  "submissions",
  {
    submissionId: text("submission_id").primaryKey(),
    assessmentId: text("assessment_id").notNull(),
    semesterId: text("semester_id").notNull(),
    classId: text("class_id").notNull(),
    studentId: text("student_id").notNull(),
    studentUid: text("student_uid"),
    teacherUid: text("teacher_uid").notNull(),
    fileId: text("file_id"),
    fileName: text("file_name"),
    submittedLink: text("submitted_link"),
    studentNote: text("student_note"),
    submittedAtIso: text("submitted_at_iso").notNull(),
    isLate: boolean("is_late").notNull().default(false),
    daysLate: integer("days_late").notNull().default(0),
    penaltyPercent: doublePrecision("penalty_percent").notNull().default(0),
    penaltyWaivedByTeacher: boolean("penalty_waived_by_teacher").notNull().default(false),
    reuploadCount: integer("reupload_count").notNull().default(0),
    revisionRequested: boolean("revision_requested").notNull().default(false),
    revisionNote: text("revision_note"),
    isPinnedPortfolio: boolean("is_pinned_portfolio").notNull().default(false),
    lastRequestId: text("last_request_id").notNull(),
    groupId: text("group_id"),
    submittedByStudentId: text("submitted_by_student_id"),
    submittedByName: text("submitted_by_name"),
    sharedStudentUids: jsonb("shared_student_uids").$type(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [
    index("submissions_teacher_idx").on(table.teacherUid),
    index("submissions_student_uid_idx").on(table.studentUid),
    index("submissions_group_idx").on(table.groupId)
  ]
);
var files = pgTable(
  "files",
  {
    fileId: text("file_id").primaryKey(),
    driveFileId: text("drive_file_id").notNull(),
    teacherUid: text("teacher_uid").notNull(),
    ownerStudentId: text("owner_student_id"),
    semesterId: text("semester_id"),
    category: text("category").notNull(),
    retentionPolicy: text("retention_policy").notNull(),
    isPinned: boolean("is_pinned").notNull().default(false),
    originalName: text("original_name").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: doublePrecision("size_bytes").notNull().default(0),
    status: text("status").notNull().default("ACTIVE"),
    purgeEligibleAfterIso: text("purge_eligible_after_iso"),
    storageBackend: text("storage_backend"),
    localPath: text("local_path"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [index("files_teacher_idx").on(table.teacherUid)]
);
var assessmentScores = pgTable(
  "assessment_scores",
  {
    scoreId: text("score_id").primaryKey(),
    assessmentId: text("assessment_id").notNull(),
    assessmentType: text("assessment_type").notNull(),
    semesterId: text("semester_id").notNull(),
    classId: text("class_id").notNull(),
    studentId: text("student_id").notNull(),
    studentUid: text("student_uid"),
    teacherUid: text("teacher_uid").notNull(),
    rawScore: doublePrecision("raw_score").notNull(),
    penaltyAppliedPercent: doublePrecision("penalty_applied_percent").notNull().default(0),
    originalScore: doublePrecision("original_score").notNull(),
    remedialScore: doublePrecision("remedial_score"),
    effectiveScore: doublePrecision("effective_score").notNull(),
    teacherComment: text("teacher_comment"),
    isPublishedToStudent: boolean("is_published_to_student").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [
    index("scores_teacher_idx").on(table.teacherUid),
    index("scores_student_uid_idx").on(table.studentUid)
  ]
);
var uhQuestions = pgTable(
  "uh_questions",
  {
    questionId: text("question_id").primaryKey(),
    assessmentId: text("assessment_id").notNull(),
    teacherUid: text("teacher_uid").notNull(),
    packetType: text("packet_type").notNull(),
    // UTAMA | REMEDIAL | LATIHAN
    orderIndex: integer("order_index").notNull().default(0),
    stemText: text("stem_text").notNull(),
    optionA: text("option_a").notNull(),
    optionB: text("option_b").notNull(),
    optionC: text("option_c"),
    optionD: text("option_d"),
    optionE: text("option_e"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [
    index("uh_questions_teacher_idx").on(table.teacherUid),
    index("uh_questions_assessment_idx").on(table.assessmentId)
  ]
);
var uhAnswerKeys = pgTable(
  "uh_answer_keys",
  {
    questionId: text("question_id").primaryKey(),
    assessmentId: text("assessment_id").notNull(),
    teacherUid: text("teacher_uid").notNull(),
    correctOption: text("correct_option").notNull(),
    explanation: text("explanation"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [
    index("uh_keys_teacher_idx").on(table.teacherUid),
    index("uh_keys_assessment_idx").on(table.assessmentId)
  ]
);
var uhAttempts = pgTable(
  "uh_attempts",
  {
    attemptId: text("attempt_id").primaryKey(),
    assessmentId: text("assessment_id").notNull(),
    semesterId: text("semester_id").notNull(),
    classId: text("class_id").notNull(),
    studentId: text("student_id").notNull(),
    studentUid: text("student_uid"),
    teacherUid: text("teacher_uid").notNull(),
    attemptKind: text("attempt_kind").notNull(),
    status: text("status").notNull(),
    startedAtIso: text("started_at_iso").notNull(),
    mustSubmitByIso: text("must_submit_by_iso").notNull(),
    submittedAtIso: text("submitted_at_iso"),
    computedScore: doublePrecision("computed_score"),
    submitRequestId: text("submit_request_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [
    index("uh_attempts_teacher_idx").on(table.teacherUid),
    index("uh_attempts_student_uid_idx").on(table.studentUid)
  ]
);
var practiceAttempts = pgTable(
  "practice_attempts",
  {
    practiceId: text("practice_id").primaryKey(),
    assessmentId: text("assessment_id").notNull(),
    studentId: text("student_id").notNull(),
    studentUid: text("student_uid"),
    teacherUid: text("teacher_uid").notNull(),
    attemptCount: integer("attempt_count").notNull().default(0),
    lastScore: doublePrecision("last_score").notNull().default(0),
    bestScore: doublePrecision("best_score").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [
    index("practice_teacher_idx").on(table.teacherUid),
    index("practice_student_uid_idx").on(table.studentUid)
  ]
);
var gradeSummaries = pgTable(
  "grade_summaries",
  {
    summaryId: text("summary_id").primaryKey(),
    semesterId: text("semester_id").notNull(),
    classId: text("class_id").notNull(),
    gradeLevel: text("grade_level").notNull(),
    studentId: text("student_id").notNull(),
    studentUid: text("student_uid"),
    teacherUid: text("teacher_uid").notNull(),
    kkmApplied: doublePrecision("kkm_applied").notNull(),
    taskAverage: doublePrecision("task_average"),
    uhAverage: doublePrecision("uh_average"),
    pasScore: doublePrecision("pas_score"),
    temporaryScore: doublePrecision("temporary_score"),
    estimatedReportScore: doublePrecision("estimated_report_score"),
    isProvisional: boolean("is_provisional").notNull().default(true),
    predicateLetter: text("predicate_letter").notNull(),
    requiredPasScore: doublePrecision("required_pas_score"),
    pasGuidanceStatus: text("pas_guidance_status").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [
    index("grade_summaries_teacher_idx").on(table.teacherUid),
    index("grade_summaries_student_uid_idx").on(table.studentUid)
  ]
);
var reportGrades = pgTable(
  "report_grades",
  {
    reportId: text("report_id").primaryKey(),
    semesterId: text("semester_id").notNull(),
    classId: text("class_id").notNull(),
    studentId: text("student_id").notNull(),
    studentUid: text("student_uid"),
    teacherUid: text("teacher_uid").notNull(),
    formulaScore: doublePrecision("formula_score").notNull(),
    adjustedFinalScore: doublePrecision("adjusted_final_score").notNull(),
    adjustmentCategory: text("adjustment_category"),
    isPublished: boolean("is_published").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [
    index("report_grades_teacher_idx").on(table.teacherUid),
    index("report_grades_student_uid_idx").on(table.studentUid)
  ]
);
var reportTeacherNotes = pgTable(
  "report_teacher_notes",
  {
    reportId: text("report_id").primaryKey(),
    teacherUid: text("teacher_uid").notNull(),
    privateNote: text("private_note").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [index("report_notes_teacher_idx").on(table.teacherUid)]
);
var classSchedules = pgTable(
  "class_schedules",
  {
    scheduleId: text("schedule_id").primaryKey(),
    classId: text("class_id").notNull(),
    semesterId: text("semester_id").notNull(),
    teacherUid: text("teacher_uid").notNull(),
    dayOfWeek: integer("day_of_week").notNull(),
    startTime: text("start_time").notNull(),
    endTime: text("end_time").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [index("schedules_teacher_idx").on(table.teacherUid)]
);
var trashItems = pgTable(
  "trash_items",
  {
    trashId: text("trash_id").primaryKey(),
    teacherUid: text("teacher_uid").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    titleSnapshot: text("title_snapshot").notNull(),
    purgeAfterIso: text("purge_after_iso").notNull(),
    restored: boolean("restored").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [index("trash_teacher_idx").on(table.teacherUid)]
);
var auditLogs = pgTable(
  "audit_logs",
  {
    logId: text("log_id").primaryKey(),
    teacherUid: text("teacher_uid").notNull(),
    actorUid: text("actor_uid").notNull(),
    actorName: text("actor_name").notNull(),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    summary: text("summary").notNull(),
    traceId: text("trace_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [index("audit_teacher_idx").on(table.teacherUid)]
);
var archives = pgTable(
  "archives",
  {
    archiveId: text("archive_id").primaryKey(),
    semesterId: text("semester_id"),
    teacherUid: text("teacher_uid").notNull(),
    archiveKind: text("archive_kind").notNull(),
    fileId: text("file_id"),
    sha256Checksum: text("sha256_checksum"),
    recordCount: integer("record_count").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [index("archives_teacher_idx").on(table.teacherUid)]
);
var chatRooms = pgTable(
  "chat_rooms",
  {
    roomId: text("room_id").primaryKey(),
    roomType: text("room_type").notNull(),
    semesterId: text("semester_id").notNull(),
    teacherUid: text("teacher_uid").notNull(),
    teacherName: text("teacher_name").notNull(),
    classId: text("class_id").notNull(),
    className: text("class_name").notNull(),
    studentId: text("student_id"),
    studentUid: text("student_uid"),
    studentName: text("student_name"),
    lastMessageText: text("last_message_text"),
    lastMessageSenderUid: text("last_message_sender_uid"),
    lastMessageSenderName: text("last_message_sender_name"),
    lastMessageAtIso: text("last_message_at_iso"),
    teacherUnreadCount: integer("teacher_unread_count").notNull().default(0),
    studentUnreadCount: integer("student_unread_count").notNull().default(0),
    isLocked: boolean("is_locked").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [
    index("chat_rooms_teacher_idx").on(table.teacherUid),
    index("chat_rooms_student_uid_idx").on(table.studentUid),
    index("chat_rooms_class_idx").on(table.classId)
  ]
);
var chatMessages = pgTable(
  "chat_messages",
  {
    messageId: text("message_id").primaryKey(),
    roomId: text("room_id").notNull(),
    roomType: text("room_type").notNull(),
    semesterId: text("semester_id").notNull(),
    teacherUid: text("teacher_uid").notNull(),
    classId: text("class_id").notNull(),
    targetStudentUid: text("target_student_uid"),
    senderUid: text("sender_uid").notNull(),
    senderRole: text("sender_role").notNull(),
    senderName: text("sender_name").notNull(),
    senderPhotoFileId: text("sender_photo_file_id"),
    body: text("body").notNull(),
    createdAtIso: text("created_at_iso").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [
    index("chat_messages_room_idx").on(table.roomId),
    index("chat_messages_teacher_idx").on(table.teacherUid)
  ]
);
var notifications = pgTable(
  "notifications",
  {
    notifId: text("notif_id").primaryKey(),
    teacherUid: text("teacher_uid").notNull(),
    recipientUid: text("recipient_uid"),
    recipientScope: text("recipient_scope").notNull(),
    classId: text("class_id"),
    gradeLevel: text("grade_level"),
    category: text("category").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    senderUid: text("sender_uid").notNull(),
    senderName: text("sender_name").notNull(),
    targetTab: text("target_tab"),
    targetRefId: text("target_ref_id"),
    isRead: boolean("is_read").notNull().default(false),
    createdAtIso: text("created_at_iso").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [
    index("notifications_teacher_idx").on(table.teacherUid),
    index("notifications_recipient_idx").on(table.recipientUid),
    index("notifications_scope_idx").on(table.recipientScope)
  ]
);
var notificationReadStates = pgTable("notification_read_states", {
  uid: text("uid").primaryKey(),
  lastReadAtIso: text("last_read_at_iso"),
  readNotifIds: jsonb("read_notif_ids").$type().notNull().default([]),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
});
var seasonalPrograms = pgTable(
  "seasonal_programs",
  {
    programId: text("program_id").primaryKey(),
    teacherUid: text("teacher_uid").notNull(),
    semesterId: text("semester_id").notNull(),
    presetType: text("preset_type").notNull(),
    title: text("title").notNull(),
    subtitle: text("subtitle"),
    startDate: text("start_date"),
    endDate: text("end_date"),
    targetGrades: jsonb("target_grades").$type().notNull().default([]),
    isVisibleToStudents: boolean("is_visible_to_students").notNull().default(false),
    checklistItems: jsonb("checklist_items").$type().notNull().default([]),
    reportPrompts: jsonb("report_prompts").$type().notNull().default([]),
    deletedAtIso: text("deleted_at_iso"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [
    index("seasonal_programs_teacher_idx").on(table.teacherUid),
    index("seasonal_programs_visible_idx").on(table.isVisibleToStudents)
  ]
);
var seasonalJournals = pgTable(
  "seasonal_journals",
  {
    entryId: text("entry_id").primaryKey(),
    programId: text("program_id").notNull(),
    teacherUid: text("teacher_uid").notNull(),
    semesterId: text("semester_id").notNull(),
    classId: text("class_id").notNull(),
    className: text("class_name").notNull(),
    studentId: text("student_id").notNull(),
    studentUid: text("student_uid"),
    studentName: text("student_name").notNull(),
    dateKey: text("date_key").notNull(),
    completedChecks: jsonb("completed_checks").$type().notNull().default([]),
    quranReadingNote: text("quran_reading_note"),
    reflectionNote: text("reflection_note"),
    submittedAtIso: text("submitted_at_iso").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [
    index("seasonal_journals_teacher_idx").on(table.teacherUid),
    index("seasonal_journals_student_uid_idx").on(table.studentUid)
  ]
);
var seasonalReports = pgTable(
  "seasonal_reports",
  {
    reportId: text("report_id").primaryKey(),
    programId: text("program_id").notNull(),
    promptTitle: text("prompt_title").notNull(),
    teacherUid: text("teacher_uid").notNull(),
    semesterId: text("semester_id").notNull(),
    classId: text("class_id").notNull(),
    className: text("class_name").notNull(),
    studentId: text("student_id").notNull(),
    studentUid: text("student_uid"),
    studentName: text("student_name").notNull(),
    summaryText: text("summary_text"),
    externalLink: text("external_link"),
    fileId: text("file_id"),
    fileName: text("file_name"),
    reviewStatus: text("review_status").notNull().default("MENUNGGU"),
    teacherNote: text("teacher_note"),
    submittedAtIso: text("submitted_at_iso").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [
    index("seasonal_reports_teacher_idx").on(table.teacherUid),
    index("seasonal_reports_student_uid_idx").on(table.studentUid)
  ]
);
var attendanceSessions = pgTable(
  "attendance_sessions",
  {
    sessionId: text("session_id").primaryKey(),
    teacherUid: text("teacher_uid").notNull(),
    semesterId: text("semester_id").notNull(),
    classId: text("class_id").notNull(),
    className: text("class_name").notNull(),
    dateKey: text("date_key").notNull(),
    meetingNumber: integer("meeting_number").notNull().default(1),
    topicTitle: text("topic_title").notNull(),
    teachingNote: text("teaching_note"),
    presentCount: integer("present_count").notNull().default(0),
    sickCount: integer("sick_count").notNull().default(0),
    excusedCount: integer("excused_count").notNull().default(0),
    absentCount: integer("absent_count").notNull().default(0),
    totalStudents: integer("total_students").notNull().default(0),
    recordedAtIso: text("recorded_at_iso").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [index("attendance_sessions_teacher_idx").on(table.teacherUid)]
);
var attendanceEntries = pgTable(
  "attendance_entries",
  {
    entryId: text("entry_id").primaryKey(),
    sessionId: text("session_id").notNull(),
    teacherUid: text("teacher_uid").notNull(),
    semesterId: text("semester_id").notNull(),
    classId: text("class_id").notNull(),
    className: text("class_name").notNull(),
    studentId: text("student_id").notNull(),
    studentUid: text("student_uid"),
    studentName: text("student_name").notNull(),
    dateKey: text("date_key").notNull(),
    topicTitle: text("topic_title").notNull(),
    status: text("status").notNull(),
    // HADIR | SAKIT | IZIN | ALFA
    note: text("note"),
    recordedAtIso: text("recorded_at_iso").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [
    index("attendance_entries_teacher_idx").on(table.teacherUid),
    index("attendance_entries_student_uid_idx").on(table.studentUid),
    index("attendance_entries_session_idx").on(table.sessionId)
  ]
);
var tahfidzTargets = pgTable(
  "tahfidz_targets",
  {
    targetId: text("target_id").primaryKey(),
    teacherUid: text("teacher_uid").notNull(),
    semesterId: text("semester_id").notNull(),
    menuTitle: text("menu_title").notNull(),
    surahTitle: text("surah_title").notNull(),
    ayatRange: text("ayat_range"),
    arabicExcerpt: text("arabic_excerpt"),
    instructions: text("instructions"),
    targetGrades: jsonb("target_grades").$type().notNull().default([]),
    isVisibleToStudents: boolean("is_visible_to_students").notNull().default(false),
    allowFaceToFace: boolean("allow_face_to_face").notNull().default(true),
    allowVideoRecord: boolean("allow_video_record").notNull().default(true),
    maxDurationSec: integer("max_duration_sec").notNull().default(300),
    orderIndex: integer("order_index").notNull().default(0),
    deletedAtIso: text("deleted_at_iso"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [
    index("tahfidz_targets_teacher_idx").on(table.teacherUid),
    index("tahfidz_targets_visible_idx").on(table.isVisibleToStudents)
  ]
);
var tahfidzSubmissions = pgTable(
  "tahfidz_submissions",
  {
    submissionId: text("submission_id").primaryKey(),
    targetId: text("target_id").notNull(),
    surahTitle: text("surah_title").notNull(),
    teacherUid: text("teacher_uid").notNull(),
    semesterId: text("semester_id").notNull(),
    classId: text("class_id").notNull(),
    className: text("class_name").notNull(),
    gradeLevel: text("grade_level").notNull(),
    studentId: text("student_id").notNull(),
    studentUid: text("student_uid"),
    studentName: text("student_name").notNull(),
    method: text("method").notNull(),
    // TATAP_MUKA | VIDEO_REKAM
    videoFileId: text("video_file_id"),
    videoFileName: text("video_file_name"),
    videoDurationSec: integer("video_duration_sec"),
    studentNote: text("student_note"),
    status: text("status").notNull(),
    score: doublePrecision("score"),
    isScorePublished: boolean("is_score_published").notNull().default(false),
    teacherFeedback: text("teacher_feedback"),
    submittedAtIso: text("submitted_at_iso").notNull(),
    reviewedAtIso: text("reviewed_at_iso"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [
    index("tahfidz_sub_teacher_idx").on(table.teacherUid),
    index("tahfidz_sub_student_uid_idx").on(table.studentUid),
    index("tahfidz_sub_status_idx").on(table.status)
  ]
);
var pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    subId: text("sub_id").primaryKey(),
    uid: text("uid").notNull(),
    role: text("role").notNull(),
    teacherUid: text("teacher_uid").notNull(),
    studentId: text("student_id"),
    classId: text("class_id"),
    gradeLevel: text("grade_level"),
    endpoint: text("endpoint").notNull(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    updatedAtIso: text("updated_at_iso").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [index("push_sub_teacher_idx").on(table.teacherUid)]
);
var systemSecrets = pgTable("system_secrets", {
  secretKey: text("secret_key").primaryKey(),
  payload: jsonb("payload").$type().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
});
var idempotencyRecords = pgTable("idempotency_records", {
  requestId: text("request_id").primaryKey(),
  actorUid: text("actor_uid").notNull(),
  operation: text("operation").notNull(),
  result: jsonb("result").$type(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
});

// src/db/index.ts
loadLocalEnv();
function isTransientConnectionDrop(err) {
  if (!err || typeof err !== "object") return false;
  const e = err;
  const code = String(e.code || "");
  const msg = String(e.message || "");
  return msg.includes("Connection terminated unexpectedly") || msg.includes("Connection terminated") || msg.includes("terminating connection due to administrator command") || msg.includes("Client has encountered a connection error") || msg.includes("socket hang up") || code === "ECONNRESET" || code === "EPIPE" || code === "ETIMEDOUT" || code === "57P01" || code === "57P02" || code === "57P03" || code === "08006" || code === "08003";
}
function isReadOnlySelectQuery(queryTextOrConfig) {
  const sqlText = typeof queryTextOrConfig === "string" ? queryTextOrConfig : queryTextOrConfig && typeof queryTextOrConfig === "object" && "text" in queryTextOrConfig ? String(queryTextOrConfig.text || "") : "";
  return /^\s*(select|with\b[\s\S]*\bselect)\b/i.test(sqlText);
}
function getNeonConnectionString() {
  const raw = (process.env.DATABASE_URL || "").trim();
  if (!raw) return "";
  return raw.replace("sslmode=require", "sslmode=verify-full");
}
var createPool = () => {
  if (!global._postgresPool) {
    const neonConnectionString = getNeonConnectionString();
    global._postgresPool = neonConnectionString ? new Pool({
      connectionString: neonConnectionString,
      max: 10,
      idleTimeoutMillis: 15e3,
      connectionTimeoutMillis: 15e3,
      keepAlive: true,
      keepAliveInitialDelayMillis: 1e4,
      allowExitOnIdle: true
    }) : new Pool({
      host: process.env.SQL_HOST,
      user: process.env.SQL_USER,
      password: process.env.SQL_PASSWORD,
      database: process.env.SQL_DB_NAME,
      max: 10,
      idleTimeoutMillis: 1e4,
      connectionTimeoutMillis: 15e3,
      keepAlive: true,
      keepAliveInitialDelayMillis: 1e4,
      allowExitOnIdle: true
    });
  }
  if (!global._postgresPoolHandlersAttached) {
    global._postgresPoolHandlersAttached = true;
    global._postgresPool.on("error", (err) => {
      if (isTransientConnectionDrop(err)) {
        console.warn(`SQL pool idle client closed (${err.message}); pool will reconnect on demand.`);
        return;
      }
      console.error("SQL pool error:", err instanceof Error ? err.message : String(err));
    });
    const originalQuery = global._postgresPool.query.bind(global._postgresPool);
    global._postgresPool.query = (...args) => {
      if (typeof args[args.length - 1] === "function") {
        return originalQuery(...args);
      }
      const result = originalQuery(...args);
      if (!result || typeof result.then !== "function") {
        return result;
      }
      return result.catch(async (err) => {
        if (isTransientConnectionDrop(err) && isReadOnlySelectQuery(args[0])) {
          await new Promise((resolve) => setTimeout(resolve, 150));
          return await originalQuery(...args);
        }
        throw err;
      });
    };
  }
  return global._postgresPool;
};
var pool = createPool();
var db = drizzle(pool, { schema: schema_exports });

// src/lib/neonStorage.ts
import { Files } from "files-sdk";
import { neon } from "files-sdk/neon";
var NEON_STORAGE_BUCKET = "uploads";
var cachedFilesClient = null;
function isNeonStorageConfigured() {
  return Boolean(
    (process.env.AWS_ACCESS_KEY_ID || "").trim() && (process.env.AWS_SECRET_ACCESS_KEY || "").trim() && (process.env.AWS_ENDPOINT_URL_S3 || "").trim()
  );
}
function getNeonFilesClient() {
  if (!cachedFilesClient) {
    cachedFilesClient = new Files({
      adapter: neon({
        bucket: NEON_STORAGE_BUCKET
      })
    });
  }
  return cachedFilesClient;
}
function buildNeonObjectKey(category, fileId, safeName) {
  const safeCategory = String(category || "general").trim().toLowerCase().replace(/[^a-z0-9_-]/g, "_");
  const cleanName = String(safeName || "file").trim().replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 140);
  return `kelas-pai/${safeCategory}/${fileId}_${cleanName}`;
}
async function uploadToNeonStorage(key, body, contentType, metadata) {
  const files2 = getNeonFilesClient();
  return files2.upload(key, body, {
    contentType,
    ...metadata && Object.keys(metadata).length > 0 ? { metadata } : {}
  });
}
async function downloadFromNeonStorage(key) {
  const files2 = getNeonFilesClient();
  return files2.download(key);
}
async function getNeonStoragePresignedUrl(key, options) {
  const files2 = getNeonFilesClient();
  return files2.url(key, {
    expiresIn: options?.expiresIn ?? 900,
    ...options?.responseContentDisposition ? { responseContentDisposition: options.responseContentDisposition } : {},
    ...options?.responseContentType ? { responseContentType: options.responseContentType } : {}
  });
}
async function deleteFromNeonStorage(key) {
  const files2 = getNeonFilesClient();
  await files2.delete(key);
}

// src/server/neonRealtime.ts
import { createRealtime, rawSql } from "@neon/realtime/server";
var cachedRealtimeServer = null;
function getNeonDatabaseName() {
  const dbUrl = (process.env.DATABASE_URL || "").trim();
  if (dbUrl) {
    try {
      const parsed = new URL(dbUrl);
      const dbName = parsed.pathname.replace(/^\/+/, "").trim();
      if (dbName) return dbName;
    } catch {
    }
  }
  return (process.env.SQL_DB_NAME || "").trim() || "neondb";
}
function isNeonRealtimeConfigured() {
  return Boolean(
    (process.env.NEON_REALTIME_URL || "").trim() && (process.env.NEON_REALTIME_SECRET || "").trim()
  );
}
function getNeonRealtimeServer() {
  const secret = (process.env.NEON_REALTIME_SECRET || "").trim();
  if (!secret) return null;
  if (!cachedRealtimeServer) {
    cachedRealtimeServer = createRealtime({
      secret,
      db: getNeonDatabaseName(),
      debugMode: process.env.NODE_ENV === "development"
    });
  }
  return cachedRealtimeServer;
}
var CHAT_MESSAGE_SELECT = `
  SELECT
    message_id AS "messageId",
    room_id AS "roomId",
    room_type AS "roomType",
    semester_id AS "semesterId",
    teacher_uid AS "teacherUid",
    class_id AS "classId",
    target_student_uid AS "targetStudentUid",
    sender_uid AS "senderUid",
    sender_role AS "senderRole",
    sender_name AS "senderName",
    sender_photo_file_id AS "senderPhotoFileId",
    body,
    created_at_iso AS "createdAtIso"
  FROM chat_messages
`;
function buildTeacherChatMessagesLiveQuery(roomId, teacherUid) {
  if (teacherUid) {
    return rawSql(
      `${CHAT_MESSAGE_SELECT}
       WHERE room_id = $1 AND teacher_uid = $2
       ORDER BY created_at_iso ASC, message_id ASC
       LIMIT 300`,
      [roomId, teacherUid]
    );
  }
  return rawSql(
    `${CHAT_MESSAGE_SELECT}
     WHERE room_id = $1
     ORDER BY created_at_iso ASC, message_id ASC
     LIMIT 300`,
    [roomId]
  );
}
function buildClassChatMessagesLiveQuery(roomId) {
  return rawSql(
    `${CHAT_MESSAGE_SELECT}
     WHERE room_id = $1 AND room_type = $2
     ORDER BY created_at_iso ASC, message_id ASC
     LIMIT 300`,
    [roomId, "CLASS_DISCUSSION"]
  );
}
function buildPrivateStudentChatMessagesLiveQuery(roomId, studentUid) {
  return rawSql(
    `${CHAT_MESSAGE_SELECT}
     WHERE room_id = $1 AND room_type = $2 AND target_student_uid = $3
     ORDER BY created_at_iso ASC, message_id ASC
     LIMIT 300`,
    [roomId, "PRIVATE_TEACHER_STUDENT", studentUid]
  );
}
var CHAT_ROOM_SELECT = `
  SELECT
    room_id AS "roomId",
    room_type AS "roomType",
    semester_id AS "semesterId",
    teacher_uid AS "teacherUid",
    teacher_name AS "teacherName",
    class_id AS "classId",
    class_name AS "className",
    student_id AS "studentId",
    student_uid AS "studentUid",
    student_name AS "studentName",
    last_message_text AS "lastMessageText",
    last_message_sender_uid AS "lastMessageSenderUid",
    last_message_sender_name AS "lastMessageSenderName",
    last_message_at_iso AS "lastMessageAtIso",
    teacher_unread_count AS "teacherUnreadCount",
    student_unread_count AS "studentUnreadCount",
    is_locked AS "isLocked"
  FROM chat_rooms
`;
function buildTeacherChatRoomsLiveQuery(teacherUid) {
  return rawSql(
    `${CHAT_ROOM_SELECT}
     WHERE teacher_uid = $1
     ORDER BY last_message_at_iso DESC NULLS LAST, room_id ASC`,
    [teacherUid]
  );
}
function buildStudentChatRoomsLiveQuery(studentUid, activeClassRoomId) {
  if (activeClassRoomId) {
    return rawSql(
      `${CHAT_ROOM_SELECT}
       WHERE student_uid = $1 OR room_id = $2
       ORDER BY last_message_at_iso DESC NULLS LAST, room_id ASC`,
      [studentUid, activeClassRoomId]
    );
  }
  return rawSql(
    `${CHAT_ROOM_SELECT}
     WHERE student_uid = $1
     ORDER BY last_message_at_iso DESC NULLS LAST, room_id ASC`,
    [studentUid]
  );
}
var NOTIFICATION_SELECT = `
  SELECT
    notif_id AS "notifId",
    teacher_uid AS "teacherUid",
    recipient_uid AS "recipientUid",
    recipient_scope AS "recipientScope",
    class_id AS "classId",
    grade_level AS "gradeLevel",
    category,
    title,
    body,
    sender_uid AS "senderUid",
    sender_name AS "senderName",
    target_tab AS "targetTab",
    target_ref_id AS "targetRefId",
    is_read AS "isRead",
    created_at_iso AS "createdAtIso"
  FROM notifications
`;
function buildTeacherNotificationsLiveQuery(teacherUid) {
  return rawSql(
    `${NOTIFICATION_SELECT}
     WHERE teacher_uid = $1 AND (sender_uid <> $1 OR recipient_uid = $1)
     ORDER BY created_at_iso DESC, notif_id DESC
     LIMIT 150`,
    [teacherUid]
  );
}
function buildStudentNotificationsLiveQuery(params) {
  return rawSql(
    `${NOTIFICATION_SELECT}
     WHERE sender_uid <> $1
       AND ($2 = '' OR teacher_uid = $2)
       AND (
         (recipient_scope = 'USER' AND recipient_uid = $1)
         OR (recipient_scope = 'CLASS' AND $3 <> '' AND class_id = $3)
         OR (recipient_scope = 'GRADE' AND $4 <> '' AND grade_level = $4)
         OR recipient_scope = 'ALL_STUDENTS'
       )
     ORDER BY created_at_iso DESC, notif_id DESC
     LIMIT 150`,
    [params.uid, params.teacherUid || "", params.classId || "", params.gradeLevel || ""]
  );
}

// src/server/sqlDataRouter.ts
import express from "express";
import crypto from "node:crypto";
import { and, eq, gt, inArray, or, sql } from "drizzle-orm";
var OWNER_EMAILS = /* @__PURE__ */ new Set(["donimursyad90@gmail.com", "selancarjaya90@gmail.com"]);
var SHARED_CACHE_TTL_MS = 3e4;
var teacherSharedCache = /* @__PURE__ */ new Map();
function invalidateTeacherSqlCache(teacherUid) {
  if (teacherUid) {
    teacherSharedCache.delete(teacherUid);
  } else {
    teacherSharedCache.clear();
  }
}
function getFreshTeacherCache(teacherUid) {
  const entry = teacherSharedCache.get(teacherUid);
  if (!entry) return null;
  if (Date.now() - entry.savedAtMs > SHARED_CACHE_TTL_MS) {
    teacherSharedCache.delete(teacherUid);
    return null;
  }
  return entry;
}
function rowToDomain(row) {
  if (!row) return {};
  const out = {};
  let createdAtIsoFromDate;
  let updatedAtIsoFromDate;
  for (const [k, v] of Object.entries(row)) {
    if (k === "createdAt") {
      if (v instanceof Date) createdAtIsoFromDate = v.toISOString();
      else if (typeof v === "string" && v) createdAtIsoFromDate = v;
      continue;
    }
    if (k === "updatedAt") {
      if (v instanceof Date) updatedAtIsoFromDate = v.toISOString();
      else if (typeof v === "string" && v) updatedAtIsoFromDate = v;
      continue;
    }
    if (v !== null && v !== void 0) {
      out[k] = v;
    }
  }
  if (typeof out.createdAtIso !== "string" && createdAtIsoFromDate) {
    out.createdAtIso = createdAtIsoFromDate;
  }
  if (typeof out.updatedAtIso !== "string" && updatedAtIsoFromDate) {
    out.updatedAtIso = updatedAtIsoFromDate;
  }
  return out;
}
function rowsToDomain(rows) {
  return rows.map((r) => rowToDomain(r));
}
function pickTableValues(table, payload, omitKeys = ["createdAt", "updatedAt"]) {
  const omit = new Set(omitKeys);
  const out = {};
  for (const colKey of Object.keys(table)) {
    if (omit.has(colKey)) continue;
    if (!(colKey in payload)) continue;
    const val = payload[colKey];
    if (val === void 0) continue;
    out[colKey] = val;
  }
  return out;
}
var DEFAULT_SYSTEM_SETTINGS_DATA = {
  settingKey: "grading",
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
  predicateAutoFromKkm: true
};
function getIndonesianCurrentSemesterServer() {
  const now = /* @__PURE__ */ new Date();
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "numeric"
  }).formatToParts(now);
  const year = Number(parts.find((p) => p.type === "year")?.value || now.getUTCFullYear());
  const month = Number(parts.find((p) => p.type === "month")?.value || now.getUTCMonth() + 1);
  if (month >= 7) {
    return { academicYearLabel: `${year}/${year + 1}`, term: "GANJIL" };
  }
  return { academicYearLabel: `${year - 1}/${year}`, term: "GENAP" };
}
function pickPrimaryRunningSemesterServer(semesters2, dataCountBySem) {
  const running = semesters2.filter((s) => s.status === "BERJALAN");
  if (running.length === 0) return semesters2[0];
  if (running.length === 1) return running[0];
  const indo = getIndonesianCurrentSemesterServer();
  const scored = [...running].sort((a, b) => {
    const aMatch = a.academicYearLabel === indo.academicYearLabel && a.term === indo.term ? 1 : 0;
    const bMatch = b.academicYearLabel === indo.academicYearLabel && b.term === indo.term ? 1 : 0;
    if (aMatch !== bMatch) return bMatch - aMatch;
    const aCount = dataCountBySem ? dataCountBySem[String(a.semesterId)] || 0 : 0;
    const bCount = dataCountBySem ? dataCountBySem[String(b.semesterId)] || 0 : 0;
    if (aCount !== bCount) return bCount - aCount;
    return String(b.academicYearLabel || "").localeCompare(String(a.academicYearLabel || ""));
  });
  return scored[0];
}
var TABLE_REGISTRY = {
  admins: { table: schema_exports.admins, pkField: "uid", hasCreatedAt: true, hasUpdatedAt: false },
  users: { table: schema_exports.users, pkField: "uid", hasCreatedAt: true, hasUpdatedAt: true },
  teachers: { table: schema_exports.teachers, pkField: "teacherId", hasCreatedAt: true, hasUpdatedAt: true },
  teacherPublicProfiles: {
    table: schema_exports.teacherPublicProfiles,
    pkField: "teacherUid",
    hasCreatedAt: true,
    hasUpdatedAt: true,
    teacherDomain: "teacherProfiles"
  },
  systemSettings: {
    table: schema_exports.systemSettings,
    pkField: "settingKey",
    hasCreatedAt: true,
    hasUpdatedAt: true,
    teacherDomain: "settings"
  },
  academicYears: {
    table: schema_exports.academicYears,
    pkField: "academicYearId",
    hasCreatedAt: true,
    hasUpdatedAt: true
  },
  semesters: {
    table: schema_exports.semesters,
    pkField: "semesterId",
    hasCreatedAt: true,
    hasUpdatedAt: true,
    teacherDomain: "semesters"
  },
  classes: { table: schema_exports.classes, pkField: "classId", hasCreatedAt: true, hasUpdatedAt: true },
  students: { table: schema_exports.students, pkField: "studentId", hasCreatedAt: true, hasUpdatedAt: true },
  studentIdentityIndex: {
    table: schema_exports.studentIdentityIndex,
    pkField: "nis",
    hasCreatedAt: false,
    hasUpdatedAt: true
  },
  studentActivationRoster: {
    table: schema_exports.studentActivationRoster,
    pkField: "studentId",
    hasCreatedAt: true,
    hasUpdatedAt: true
  },
  classEnrollments: {
    table: schema_exports.classEnrollments,
    pkField: "enrollmentId",
    hasCreatedAt: true,
    hasUpdatedAt: true
  },
  teacherClassAssignments: {
    table: schema_exports.teacherClassAssignments,
    pkField: "assignmentMapId",
    hasCreatedAt: true,
    hasUpdatedAt: true
  },
  chapters: {
    table: schema_exports.chapters,
    pkField: "chapterId",
    hasCreatedAt: true,
    hasUpdatedAt: true,
    teacherDomain: "chapters"
  },
  materials: {
    table: schema_exports.materials,
    pkField: "materialId",
    hasCreatedAt: true,
    hasUpdatedAt: true,
    teacherDomain: "materials"
  },
  assessments: {
    table: schema_exports.assessments,
    pkField: "assessmentId",
    hasCreatedAt: true,
    hasUpdatedAt: true,
    teacherDomain: "assessments"
  },
  classDeadlines: {
    table: schema_exports.classDeadlines,
    pkField: "deadlineId",
    hasCreatedAt: true,
    hasUpdatedAt: true,
    teacherDomain: "deadlines"
  },
  taskGroups: {
    table: schema_exports.taskGroups,
    pkField: "groupId",
    hasCreatedAt: true,
    hasUpdatedAt: true,
    teacherDomain: "taskGroups"
  },
  submissions: {
    table: schema_exports.submissions,
    pkField: "submissionId",
    hasCreatedAt: true,
    hasUpdatedAt: true,
    teacherDomain: "submissions"
  },
  files: { table: schema_exports.files, pkField: "fileId", hasCreatedAt: true, hasUpdatedAt: true },
  assessmentScores: {
    table: schema_exports.assessmentScores,
    pkField: "scoreId",
    hasCreatedAt: true,
    hasUpdatedAt: true,
    teacherDomain: "scores"
  },
  uhQuestions: {
    table: schema_exports.uhQuestions,
    pkField: "questionId",
    hasCreatedAt: true,
    hasUpdatedAt: true,
    teacherDomain: "uhQuestions"
  },
  uhAnswerKeys: {
    table: schema_exports.uhAnswerKeys,
    pkField: "questionId",
    hasCreatedAt: true,
    hasUpdatedAt: true
  },
  uhAttempts: {
    table: schema_exports.uhAttempts,
    pkField: "attemptId",
    hasCreatedAt: true,
    hasUpdatedAt: true,
    teacherDomain: "uhAttempts"
  },
  practiceAttempts: {
    table: schema_exports.practiceAttempts,
    pkField: "practiceId",
    hasCreatedAt: true,
    hasUpdatedAt: true
  },
  gradeSummaries: {
    table: schema_exports.gradeSummaries,
    pkField: "summaryId",
    hasCreatedAt: true,
    hasUpdatedAt: true
  },
  reportGrades: {
    table: schema_exports.reportGrades,
    pkField: "reportId",
    hasCreatedAt: true,
    hasUpdatedAt: true,
    teacherDomain: "reportGrades"
  },
  reportTeacherNotes: {
    table: schema_exports.reportTeacherNotes,
    pkField: "reportId",
    hasCreatedAt: true,
    hasUpdatedAt: true
  },
  classSchedules: {
    table: schema_exports.classSchedules,
    pkField: "scheduleId",
    hasCreatedAt: true,
    hasUpdatedAt: true
  },
  trashItems: {
    table: schema_exports.trashItems,
    pkField: "trashId",
    hasCreatedAt: true,
    hasUpdatedAt: true
  },
  auditLogs: {
    table: schema_exports.auditLogs,
    pkField: "logId",
    hasCreatedAt: true,
    hasUpdatedAt: false
  },
  archives: {
    table: schema_exports.archives,
    pkField: "archiveId",
    hasCreatedAt: true,
    hasUpdatedAt: true
  },
  chatRooms: {
    table: schema_exports.chatRooms,
    pkField: "roomId",
    hasCreatedAt: true,
    hasUpdatedAt: true,
    teacherDomain: "chatRooms"
  },
  chatMessages: {
    table: schema_exports.chatMessages,
    pkField: "messageId",
    hasCreatedAt: true,
    hasUpdatedAt: false,
    teacherDomain: "chatMessages"
  },
  notifications: {
    table: schema_exports.notifications,
    pkField: "notifId",
    hasCreatedAt: true,
    hasUpdatedAt: true,
    teacherDomain: "notifications"
  },
  notificationReadStates: {
    table: schema_exports.notificationReadStates,
    pkField: "uid",
    hasCreatedAt: false,
    hasUpdatedAt: true
  },
  seasonalPrograms: {
    table: schema_exports.seasonalPrograms,
    pkField: "programId",
    hasCreatedAt: true,
    hasUpdatedAt: true,
    teacherDomain: "seasonalPrograms"
  },
  seasonalJournals: {
    table: schema_exports.seasonalJournals,
    pkField: "entryId",
    hasCreatedAt: true,
    hasUpdatedAt: true,
    teacherDomain: "seasonalJournals"
  },
  seasonalReports: {
    table: schema_exports.seasonalReports,
    pkField: "reportId",
    hasCreatedAt: true,
    hasUpdatedAt: true,
    teacherDomain: "seasonalReports"
  },
  attendanceSessions: {
    table: schema_exports.attendanceSessions,
    pkField: "sessionId",
    hasCreatedAt: true,
    hasUpdatedAt: true,
    teacherDomain: "attendanceSessions"
  },
  attendanceEntries: {
    table: schema_exports.attendanceEntries,
    pkField: "entryId",
    hasCreatedAt: true,
    hasUpdatedAt: true,
    teacherDomain: "attendanceEntries"
  },
  tahfidzTargets: {
    table: schema_exports.tahfidzTargets,
    pkField: "targetId",
    hasCreatedAt: true,
    hasUpdatedAt: true,
    teacherDomain: "tahfidzTargets"
  },
  tahfidzSubmissions: {
    table: schema_exports.tahfidzSubmissions,
    pkField: "submissionId",
    hasCreatedAt: true,
    hasUpdatedAt: true,
    teacherDomain: "tahfidzSubmissions"
  },
  pushSubscriptions: {
    table: schema_exports.pushSubscriptions,
    pkField: "subId",
    hasCreatedAt: true,
    hasUpdatedAt: true
  }
};
var STUDENT_CREATABLE_TABLES = /* @__PURE__ */ new Set([
  "files",
  "submissions",
  "uhAttempts",
  "practiceAttempts",
  "seasonalJournals",
  "seasonalReports",
  "tahfidzSubmissions",
  "notificationReadStates"
]);
var STUDENT_UPDATABLE_TABLES = /* @__PURE__ */ new Set([
  "submissions",
  "uhAttempts",
  "practiceAttempts",
  "seasonalJournals",
  "seasonalReports",
  "tahfidzSubmissions",
  "notificationReadStates"
]);
async function getActiveStudentForUid(uid) {
  try {
    const rows = await db.select().from(schema_exports.students).where(and(eq(schema_exports.students.studentUid, uid), eq(schema_exports.students.status, "AKTIF"))).limit(5);
    return rows.find((r) => !r.deletedAtIso) || rows[0] || null;
  } catch (err) {
    throw new Error("Failed to load active student record", { cause: err });
  }
}
async function getOrCacheTeacherSharedData(teacherUid) {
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
      pubRows
    ] = await Promise.all([
      db.select().from(schema_exports.systemSettings).where(eq(schema_exports.systemSettings.settingKey, "grading")).limit(1),
      db.select().from(schema_exports.semesters).where(eq(schema_exports.semesters.teacherUid, teacherUid)),
      db.select().from(schema_exports.chapters).where(eq(schema_exports.chapters.teacherUid, teacherUid)),
      db.select().from(schema_exports.materials).where(eq(schema_exports.materials.teacherUid, teacherUid)),
      db.select().from(schema_exports.assessments).where(eq(schema_exports.assessments.teacherUid, teacherUid)),
      db.select().from(schema_exports.classDeadlines).where(eq(schema_exports.classDeadlines.teacherUid, teacherUid)),
      db.select().from(schema_exports.uhQuestions).where(eq(schema_exports.uhQuestions.teacherUid, teacherUid)),
      db.select().from(schema_exports.teacherPublicProfiles).where(eq(schema_exports.teacherPublicProfiles.teacherUid, teacherUid))
    ]);
    const entry = {
      savedAtMs: Date.now(),
      settings: settingsRows[0] ? rowToDomain(settingsRows[0]) : null,
      semesters: rowsToDomain(semRows),
      chapters: rowsToDomain(chapRows),
      materials: rowsToDomain(matRows),
      assessments: rowsToDomain(assRows),
      deadlines: rowsToDomain(dlRows),
      uhQuestions: rowsToDomain(qRows),
      teacherPublicProfiles: rowsToDomain(pubRows)
    };
    teacherSharedCache.set(teacherUid, entry);
    return entry;
  } catch (err) {
    throw new Error("Failed to hydrate teacher shared cache", { cause: err });
  }
}
function createSqlDataRouter(deps) {
  const router = express.Router();
  const sendError = (res, statusCode, code, message) => {
    res.status(statusCode).json({
      status: "error",
      code,
      message,
      trace_id: crypto.randomUUID()
    });
  };
  router.get("/check-active-teacher", async (req, res) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller) {
        sendError(res, 401, "ERR_UNAUTHORIZED", "Sesi tidak valid.");
        return;
      }
      const isTeacher = await deps.isAuthorizedTeacher(caller);
      res.json({ status: "ok", data: { isActiveTeacher: isTeacher }, trace_id: crypto.randomUUID() });
    } catch (err) {
      console.error("GET /api/db/check-active-teacher error:", err);
      sendError(res, 500, "ERR_INTERNAL", "Gagal memeriksa status akun guru.");
    }
  });
  router.post("/bootstrap-owner", async (req, res) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller) {
        sendError(res, 401, "ERR_UNAUTHORIZED", "Sesi Google tidak valid.");
        return;
      }
      const isOwnerEmail = OWNER_EMAILS.has(caller.email.toLowerCase()) && caller.emailVerified;
      const isTeacher = isOwnerEmail || await deps.isAuthorizedTeacher(caller);
      if (!isTeacher) {
        sendError(res, 403, "ERR_FORBIDDEN", "Akun ini tidak memiliki akses guru/pemilik.");
        return;
      }
      const { displayName } = req.body;
      const fallbackName = String(displayName || (isOwnerEmail ? "Pak Doni (Guru PAI)" : "Guru PAI")).trim().slice(0, 120);
      await db.insert(schema_exports.users).values({
        uid: caller.uid,
        role: isOwnerEmail ? "OWNER" : "GURU",
        profileId: isOwnerEmail ? "tch_owner" : caller.uid,
        displayName: fallbackName,
        status: "ACTIVE",
        sessionVersion: 1
      }).onConflictDoNothing({ target: schema_exports.users.uid });
      if (isOwnerEmail) {
        await db.insert(schema_exports.admins).values({
          uid: caller.uid,
          email: caller.email.slice(0, 160)
        }).onConflictDoNothing({ target: schema_exports.admins.uid });
      }
      const existingTeachers = await db.select().from(schema_exports.teachers).where(eq(schema_exports.teachers.uid, caller.uid)).limit(1);
      let resolvedTeacherName = fallbackName;
      if (existingTeachers.length === 0) {
        await db.insert(schema_exports.teachers).values({
          teacherId: caller.uid,
          uid: caller.uid,
          email: caller.email.slice(0, 160),
          fullName: fallbackName,
          jabatan: "Guru Pendidikan Agama Islam",
          subjectName: "Pendidikan Agama Islam & Budi Pekerti",
          isOwner: isOwnerEmail,
          status: "ACTIVE"
        }).onConflictDoNothing({ target: schema_exports.teachers.teacherId });
      } else if (existingTeachers[0].fullName?.trim()) {
        resolvedTeacherName = existingTeachers[0].fullName.trim().slice(0, 120);
      }
      await db.insert(schema_exports.teacherPublicProfiles).values({
        teacherUid: caller.uid,
        fullName: resolvedTeacherName,
        jabatan: "Guru Pendidikan Agama Islam",
        subjectName: "Pendidikan Agama Islam & Budi Pekerti"
      }).onConflictDoNothing({ target: schema_exports.teacherPublicProfiles.teacherUid });
      invalidateTeacherSqlCache(caller.uid);
      res.json({ status: "ok", data: { bootstrapped: true }, trace_id: crypto.randomUUID() });
    } catch (err) {
      console.error("POST /api/db/bootstrap-owner error:", err);
      sendError(res, 500, "ERR_INTERNAL", "Gagal menyiapkan profil guru/pemilik.");
    }
  });
  router.post("/teacher/update-name", async (req, res) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller || !await deps.isAuthorizedTeacher(caller)) {
        sendError(res, 403, "ERR_FORBIDDEN", "Akses ditolak.");
        return;
      }
      const { displayName } = req.body;
      const cleanName = String(displayName || "").trim().slice(0, 120);
      if (!cleanName) {
        res.json({ status: "ok", data: { updated: false }, trace_id: crypto.randomUUID() });
        return;
      }
      await db.update(schema_exports.users).set({ displayName: cleanName, updatedAt: /* @__PURE__ */ new Date() }).where(eq(schema_exports.users.uid, caller.uid));
      await db.update(schema_exports.teachers).set({ fullName: cleanName, updatedAt: /* @__PURE__ */ new Date() }).where(eq(schema_exports.teachers.uid, caller.uid));
      await db.insert(schema_exports.teacherPublicProfiles).values({ teacherUid: caller.uid, fullName: cleanName }).onConflictDoUpdate({
        target: schema_exports.teacherPublicProfiles.teacherUid,
        set: { fullName: cleanName, updatedAt: /* @__PURE__ */ new Date() }
      });
      invalidateTeacherSqlCache(caller.uid);
      deps.emitRealtime({
        teacherUid: caller.uid,
        scope: "ALL_STUDENTS",
        domains: ["teacherProfiles"],
        excludeUid: caller.uid
      });
      res.json({ status: "ok", data: { updated: true }, trace_id: crypto.randomUUID() });
    } catch (err) {
      console.error("POST /api/db/teacher/update-name error:", err);
      sendError(res, 500, "ERR_INTERNAL", "Gagal memperbarui nama guru.");
    }
  });
  router.post("/teacher/update-profile", async (req, res) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller || !await deps.isAuthorizedTeacher(caller)) {
        sendError(res, 403, "ERR_FORBIDDEN", "Akses ditolak.");
        return;
      }
      const body = req.body || {};
      const cleanName = String(body.fullName || "").trim().slice(0, 120);
      if (!cleanName) {
        sendError(res, 400, "ERR_VALIDATION", "Nama lengkap tidak boleh kosong.");
        return;
      }
      const genderVal = body.gender === "L" || body.gender === "P" ? body.gender : void 0;
      const profileFields = {
        fullName: cleanName,
        ...genderVal ? { gender: genderVal } : {},
        photoFileId: String(body.photoFileId || "").trim().slice(0, 128),
        nip: String(body.nip || "").trim().slice(0, 40),
        jabatan: String(body.jabatan || "").trim().slice(0, 100),
        subjectName: String(body.subjectName || "").trim().slice(0, 100),
        schoolName: String(body.schoolName || "").trim().slice(0, 120),
        extraDuties: String(body.extraDuties || "").trim().slice(0, 240),
        contactPhone: String(body.contactPhone || "").trim().slice(0, 32),
        updatedAt: /* @__PURE__ */ new Date()
      };
      await db.update(schema_exports.users).set({ displayName: cleanName, updatedAt: /* @__PURE__ */ new Date() }).where(eq(schema_exports.users.uid, caller.uid));
      await db.update(schema_exports.teachers).set(profileFields).where(eq(schema_exports.teachers.uid, caller.uid));
      await db.insert(schema_exports.teacherPublicProfiles).values({
        teacherUid: caller.uid,
        ...profileFields
      }).onConflictDoUpdate({
        target: schema_exports.teacherPublicProfiles.teacherUid,
        set: profileFields
      });
      invalidateTeacherSqlCache(caller.uid);
      deps.emitRealtime({
        teacherUid: caller.uid,
        scope: "ALL_STUDENTS",
        domains: ["teacherProfiles"],
        excludeUid: caller.uid
      });
      res.json({ status: "ok", data: { updated: true }, trace_id: crypto.randomUUID() });
    } catch (err) {
      console.error("POST /api/db/teacher/update-profile error:", err);
      sendError(res, 500, "ERR_INTERNAL", "Gagal menyimpan profil guru.");
    }
  });
  router.post("/student/update-own-profile", async (req, res) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller) {
        sendError(res, 401, "ERR_UNAUTHORIZED", "Sesi tidak valid.");
        return;
      }
      const { studentId, photoFileId, contactPhone } = req.body;
      const isTeacher = await deps.isAuthorizedTeacher(caller);
      const cleanStudentId = String(studentId || "").trim();
      if (!cleanStudentId) {
        sendError(res, 400, "ERR_VALIDATION", "studentId wajib diisi.");
        return;
      }
      if (!isTeacher) {
        const ownRows = await db.select().from(schema_exports.students).where(eq(schema_exports.students.studentId, cleanStudentId)).limit(1);
        if (!ownRows[0] || ownRows[0].studentUid !== caller.uid || ownRows[0].status !== "AKTIF") {
          sendError(res, 403, "ERR_FORBIDDEN", "Anda hanya dapat mengubah profil Anda sendiri.");
          return;
        }
      }
      await db.update(schema_exports.students).set({
        photoFileId: String(photoFileId || "").trim().slice(0, 128),
        contactPhone: String(contactPhone || "").trim().slice(0, 32),
        updatedAt: /* @__PURE__ */ new Date()
      }).where(eq(schema_exports.students.studentId, cleanStudentId));
      res.json({ status: "ok", data: { updated: true }, trace_id: crypto.randomUUID() });
    } catch (err) {
      console.error("POST /api/db/student/update-own-profile error:", err);
      sendError(res, 500, "ERR_INTERNAL", "Gagal memperbarui profil siswa.");
    }
  });
  router.get("/workspace/teacher", async (req, res) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller || !await deps.isAuthorizedTeacher(caller)) {
        sendError(res, 403, "ERR_FORBIDDEN", "Akses guru/pemilik diperlukan.");
        return;
      }
      const teacherUid = String(req.query.teacherUid || caller.uid).trim() || caller.uid;
      if (teacherUid !== caller.uid && !OWNER_EMAILS.has(caller.email.toLowerCase())) {
        sendError(res, 403, "ERR_FORBIDDEN", "Tidak diizinkan membaca ruang kerja guru lain.");
        return;
      }
      const includeSecondary = req.query.includeSecondary === "1" || req.query.includeSecondary === "true";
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
        uhAttemptsRows,
        practiceAttemptsRows,
        gradeSummariesRows,
        reportGradesRows,
        reportNotesRows,
        schedulesRows,
        teachersRows,
        trashRows,
        auditRows,
        archivesRows
      ] = await Promise.all([
        db.select().from(schema_exports.systemSettings).where(eq(schema_exports.systemSettings.settingKey, "grading")).limit(1),
        db.select().from(schema_exports.academicYears).where(eq(schema_exports.academicYears.teacherUid, teacherUid)),
        db.select().from(schema_exports.semesters).where(eq(schema_exports.semesters.teacherUid, teacherUid)),
        db.select().from(schema_exports.classes).where(eq(schema_exports.classes.teacherUid, teacherUid)),
        db.select().from(schema_exports.students).where(eq(schema_exports.students.teacherUid, teacherUid)),
        db.select().from(schema_exports.classEnrollments).where(eq(schema_exports.classEnrollments.teacherUid, teacherUid)),
        db.select().from(schema_exports.chapters).where(eq(schema_exports.chapters.teacherUid, teacherUid)),
        db.select().from(schema_exports.materials).where(eq(schema_exports.materials.teacherUid, teacherUid)),
        db.select().from(schema_exports.assessments).where(eq(schema_exports.assessments.teacherUid, teacherUid)),
        db.select().from(schema_exports.classDeadlines).where(eq(schema_exports.classDeadlines.teacherUid, teacherUid)),
        db.select().from(schema_exports.taskGroups).where(eq(schema_exports.taskGroups.teacherUid, teacherUid)),
        db.select().from(schema_exports.submissions).where(eq(schema_exports.submissions.teacherUid, teacherUid)),
        db.select().from(schema_exports.files).where(eq(schema_exports.files.teacherUid, teacherUid)),
        db.select().from(schema_exports.assessmentScores).where(eq(schema_exports.assessmentScores.teacherUid, teacherUid)),
        db.select().from(schema_exports.uhQuestions).where(eq(schema_exports.uhQuestions.teacherUid, teacherUid)),
        db.select().from(schema_exports.uhAnswerKeys).where(eq(schema_exports.uhAnswerKeys.teacherUid, teacherUid)),
        db.select().from(schema_exports.uhAttempts).where(eq(schema_exports.uhAttempts.teacherUid, teacherUid)),
        db.select().from(schema_exports.practiceAttempts).where(eq(schema_exports.practiceAttempts.teacherUid, teacherUid)),
        db.select().from(schema_exports.gradeSummaries).where(eq(schema_exports.gradeSummaries.teacherUid, teacherUid)),
        db.select().from(schema_exports.reportGrades).where(eq(schema_exports.reportGrades.teacherUid, teacherUid)),
        db.select().from(schema_exports.reportTeacherNotes).where(eq(schema_exports.reportTeacherNotes.teacherUid, teacherUid)),
        db.select().from(schema_exports.classSchedules).where(eq(schema_exports.classSchedules.teacherUid, teacherUid)),
        db.select().from(schema_exports.teachers),
        includeSecondary ? db.select().from(schema_exports.trashItems).where(eq(schema_exports.trashItems.teacherUid, teacherUid)) : Promise.resolve([]),
        includeSecondary ? db.select().from(schema_exports.auditLogs).where(eq(schema_exports.auditLogs.teacherUid, teacherUid)) : Promise.resolve([]),
        includeSecondary ? db.select().from(schema_exports.archives).where(eq(schema_exports.archives.teacherUid, teacherUid)) : Promise.resolve([])
      ]);
      const semestersDomain = rowsToDomain(
        semestersRows
      );
      const classesDomain = rowsToDomain(classesRows);
      const enrollmentsDomain = rowsToDomain(enrollmentsRows);
      const assessmentsDomain = rowsToDomain(assessmentsRows);
      const deadlinesDomain = rowsToDomain(deadlinesRows);
      const submissionsDomain = rowsToDomain(submissionsRows);
      const scoresDomain = rowsToDomain(scoresRows);
      const gradeSummariesDomain = rowsToDomain(gradeSummariesRows);
      const reportGradesDomain = rowsToDomain(reportGradesRows);
      const schedulesDomain = rowsToDomain(schedulesRows);
      const dataCountBySem = {};
      const bumpSem = (sid) => {
        if (typeof sid === "string" && sid) dataCountBySem[sid] = (dataCountBySem[sid] || 0) + 1;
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
        ...schedulesDomain
      ].forEach((r) => bumpSem(r.semesterId));
      const runningSemesters = semestersDomain.filter((s) => s.status === "BERJALAN");
      let reconciledSemesters = semestersDomain;
      if (runningSemesters.length > 1) {
        const primary = pickPrimaryRunningSemesterServer(runningSemesters, dataCountBySem);
        const indoNow = getIndonesianCurrentSemesterServer();
        const nowIso = (/* @__PURE__ */ new Date()).toISOString();
        const purgeIso = new Date(Date.now() + 30 * 24 * 60 * 60 * 1e3).toISOString();
        const nextList = [];
        for (const sem of semestersDomain) {
          const semId = String(sem.semesterId);
          if (sem.status !== "BERJALAN" || semId === String(primary?.semesterId || "")) {
            nextList.push(sem);
            continue;
          }
          const hasData = (dataCountBySem[semId] || 0) > 0;
          const matchesIndoNow = sem.academicYearLabel === indoNow.academicYearLabel && sem.term === indoNow.term;
          if (!hasData && !matchesIndoNow) {
            await db.delete(schema_exports.semesters).where(eq(schema_exports.semesters.semesterId, semId));
            continue;
          }
          const archived = {
            ...sem,
            status: "ARSIP",
            closedAtIso: String(sem.closedAtIso || nowIso),
            filePurgeAfterIso: String(sem.filePurgeAfterIso || purgeIso)
          };
          await db.update(schema_exports.semesters).set({
            status: "ARSIP",
            closedAtIso: archived.closedAtIso,
            filePurgeAfterIso: archived.filePurgeAfterIso,
            updatedAt: /* @__PURE__ */ new Date()
          }).where(eq(schema_exports.semesters.semesterId, semId));
          nextList.push(archived);
        }
        reconciledSemesters = nextList;
        invalidateTeacherSqlCache(teacherUid);
      }
      const teachersDomain = rowsToDomain(teachersRows);
      const teacherPublicProfiles2 = teachersDomain.map((t) => ({
        teacherUid: t.uid,
        fullName: t.fullName,
        ...t.gender ? { gender: t.gender } : {},
        ...t.photoFileId ? { photoFileId: t.photoFileId } : {},
        ...t.nip ? { nip: t.nip } : {},
        ...t.jabatan ? { jabatan: t.jabatan } : {},
        ...t.subjectName ? { subjectName: t.subjectName } : {},
        ...t.schoolName ? { schoolName: t.schoolName } : {},
        ...t.extraDuties ? { extraDuties: t.extraDuties } : {},
        ...t.contactPhone ? { contactPhone: t.contactPhone } : {}
      }));
      const settings = settingsRows[0] ? rowToDomain(settingsRows[0]) : { ...DEFAULT_SYSTEM_SETTINGS_DATA, teacherUid };
      res.json({
        status: "ok",
        data: {
          settings,
          academicYears: rowsToDomain(academicYearsRows),
          semesters: reconciledSemesters,
          classes: classesDomain,
          students: rowsToDomain(studentsRows),
          enrollments: enrollmentsDomain,
          teachers: teachersDomain,
          teacherPublicProfiles: teacherPublicProfiles2,
          chapters: rowsToDomain(chaptersRows),
          materials: rowsToDomain(materialsRows),
          assessments: assessmentsDomain,
          deadlines: deadlinesDomain,
          taskGroups: rowsToDomain(taskGroupsRows),
          submissions: submissionsDomain,
          files: rowsToDomain(filesRows),
          scores: scoresDomain,
          uhQuestions: rowsToDomain(uhQuestionsRows),
          uhAnswerKeys: rowsToDomain(uhAnswerKeysRows),
          uhAttempts: rowsToDomain(uhAttemptsRows),
          practiceAttempts: rowsToDomain(practiceAttemptsRows),
          gradeSummaries: gradeSummariesDomain,
          reportGrades: reportGradesDomain,
          reportTeacherNotes: rowsToDomain(reportNotesRows),
          schedules: schedulesDomain,
          trashItems: rowsToDomain(trashRows),
          auditLogs: rowsToDomain(auditRows),
          archives: rowsToDomain(archivesRows)
        },
        trace_id: crypto.randomUUID()
      });
    } catch (err) {
      console.error("GET /api/db/workspace/teacher error:", err);
      sendError(res, 500, "ERR_INTERNAL", "Gagal memuat ruang kerja guru.");
    }
  });
  router.get("/workspace/student", async (req, res) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller) {
        sendError(res, 401, "ERR_UNAUTHORIZED", "Sesi tidak valid.");
        return;
      }
      const hintStudentId = typeof req.query.studentId === "string" ? req.query.studentId.trim() : "";
      let studentRow = await getActiveStudentForUid(caller.uid);
      if (!studentRow && hintStudentId) {
        const byHint = await db.select().from(schema_exports.students).where(eq(schema_exports.students.studentId, hintStudentId)).limit(1);
        const candidate = byHint[0];
        if (candidate && !candidate.deletedAtIso && candidate.status === "AKTIF" && (candidate.studentUid === caller.uid || !candidate.studentUid && caller.emailVerified && candidate.googleEmail?.toLowerCase() === caller.email.toLowerCase())) {
          if (!candidate.studentUid) {
            await db.update(schema_exports.students).set({ studentUid: caller.uid, isActivated: true, updatedAt: /* @__PURE__ */ new Date() }).where(eq(schema_exports.students.studentId, candidate.studentId));
            candidate.studentUid = caller.uid;
            candidate.isActivated = true;
          }
          studentRow = candidate;
        }
      }
      if (!studentRow) {
        res.json({ status: "ok", data: null, trace_id: crypto.randomUUID() });
        return;
      }
      const student = rowToDomain(
        studentRow
      );
      const teacherUid = String(student.teacherUid || "");
      const studentId = String(student.studentId || "");
      const [
        shared,
        enrollmentsRows,
        submissionsRows,
        scoresRows,
        uhAttemptsRows,
        practiceRows,
        summariesRows,
        reportGradesRows,
        taskGroupsRows
      ] = await Promise.all([
        getOrCacheTeacherSharedData(teacherUid),
        db.select().from(schema_exports.classEnrollments).where(
          and(
            or(
              eq(schema_exports.classEnrollments.studentUid, caller.uid),
              eq(schema_exports.classEnrollments.studentId, studentId)
            ),
            eq(schema_exports.classEnrollments.visibilityToStudent, true)
          )
        ),
        db.select().from(schema_exports.submissions).where(
          or(
            eq(schema_exports.submissions.studentUid, caller.uid),
            eq(schema_exports.submissions.studentId, studentId),
            sql`${schema_exports.submissions.sharedStudentUids} @> ${JSON.stringify([caller.uid])}::jsonb`
          )
        ),
        db.select().from(schema_exports.assessmentScores).where(
          and(
            or(
              eq(schema_exports.assessmentScores.studentUid, caller.uid),
              eq(schema_exports.assessmentScores.studentId, studentId)
            ),
            eq(schema_exports.assessmentScores.isPublishedToStudent, true)
          )
        ),
        db.select().from(schema_exports.uhAttempts).where(eq(schema_exports.uhAttempts.studentUid, caller.uid)),
        db.select().from(schema_exports.practiceAttempts).where(eq(schema_exports.practiceAttempts.studentUid, caller.uid)),
        db.select().from(schema_exports.gradeSummaries).where(
          or(
            eq(schema_exports.gradeSummaries.studentUid, caller.uid),
            eq(schema_exports.gradeSummaries.studentId, studentId)
          )
        ),
        db.select().from(schema_exports.reportGrades).where(
          and(
            or(
              eq(schema_exports.reportGrades.studentUid, caller.uid),
              eq(schema_exports.reportGrades.studentId, studentId)
            ),
            eq(schema_exports.reportGrades.isPublished, true)
          )
        ),
        db.select().from(schema_exports.taskGroups).where(
          and(
            eq(schema_exports.taskGroups.teacherUid, teacherUid),
            or(
              sql`${schema_exports.taskGroups.memberStudentIds} @> ${JSON.stringify([studentId])}::jsonb`,
              sql`${schema_exports.taskGroups.memberStudentUids} @> ${JSON.stringify([caller.uid])}::jsonb`
            )
          )
        )
      ]);
      const claimUpdates = [];
      if (enrollmentsRows.some((e) => !e.studentUid)) {
        claimUpdates.push(
          db.update(schema_exports.classEnrollments).set({ studentUid: caller.uid, updatedAt: /* @__PURE__ */ new Date() }).where(
            and(
              eq(schema_exports.classEnrollments.studentId, studentId),
              or(sql`${schema_exports.classEnrollments.studentUid} IS NULL`, eq(schema_exports.classEnrollments.studentUid, ""))
            )
          )
        );
      }
      if (submissionsRows.some((s) => s.studentId === studentId && !s.studentUid)) {
        claimUpdates.push(
          db.update(schema_exports.submissions).set({ studentUid: caller.uid, updatedAt: /* @__PURE__ */ new Date() }).where(
            and(
              eq(schema_exports.submissions.studentId, studentId),
              or(sql`${schema_exports.submissions.studentUid} IS NULL`, eq(schema_exports.submissions.studentUid, ""))
            )
          )
        );
      }
      if (scoresRows.some((sc) => !sc.studentUid)) {
        claimUpdates.push(
          db.update(schema_exports.assessmentScores).set({ studentUid: caller.uid, updatedAt: /* @__PURE__ */ new Date() }).where(
            and(
              eq(schema_exports.assessmentScores.studentId, studentId),
              or(sql`${schema_exports.assessmentScores.studentUid} IS NULL`, eq(schema_exports.assessmentScores.studentUid, ""))
            )
          )
        );
      }
      if (summariesRows.some((g) => !g.studentUid)) {
        claimUpdates.push(
          db.update(schema_exports.gradeSummaries).set({ studentUid: caller.uid, updatedAt: /* @__PURE__ */ new Date() }).where(
            and(
              eq(schema_exports.gradeSummaries.studentId, studentId),
              or(sql`${schema_exports.gradeSummaries.studentUid} IS NULL`, eq(schema_exports.gradeSummaries.studentUid, ""))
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
        publishedAssessments.map((a) => String(a.assessmentId || ""))
      );
      const visibleUhQuestions = (shared.uhQuestions || []).filter(
        (q) => publishedAssessmentIds.has(String(q.assessmentId || ""))
      );
      res.json({
        status: "ok",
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
          enrollments: rowsToDomain(enrollmentsRows),
          submissions: rowsToDomain(submissionsRows),
          scores: rowsToDomain(scoresRows),
          uhAttempts: rowsToDomain(uhAttemptsRows),
          practiceAttempts: rowsToDomain(practiceRows),
          gradeSummaries: rowsToDomain(summariesRows),
          reportGrades: rowsToDomain(reportGradesRows),
          taskGroups: rowsToDomain(taskGroupsRows)
        },
        trace_id: crypto.randomUUID()
      });
    } catch (err) {
      console.error("GET /api/db/workspace/student error:", err);
      sendError(res, 500, "ERR_INTERNAL", "Gagal memuat ruang kerja siswa.");
    }
  });
  router.post("/roster/sync-activation", async (req, res) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller || !await deps.isAuthorizedTeacher(caller)) {
        sendError(res, 403, "ERR_FORBIDDEN", "Akses guru diperlukan.");
        return;
      }
      const { items = [] } = req.body;
      if (!Array.isArray(items) || items.length === 0) {
        res.json({ status: "ok", data: { synced: 0 }, trace_id: crypto.randomUUID() });
        return;
      }
      for (let i = 0; i < items.length; i += 200) {
        const chunk = items.slice(i, i + 200);
        await db.insert(schema_exports.studentActivationRoster).values(
          chunk.map((item) => ({
            studentId: item.studentId,
            teacherUid: item.teacherUid || caller.uid,
            fullName: item.fullName,
            classId: item.classId,
            className: item.className,
            gradeLevel: item.gradeLevel,
            status: item.status,
            isClaimed: Boolean(item.isClaimed),
            claimedByUid: item.claimedByUid || ""
          }))
        ).onConflictDoUpdate({
          target: schema_exports.studentActivationRoster.studentId,
          set: {
            fullName: sql`excluded.full_name`,
            classId: sql`excluded.class_id`,
            className: sql`excluded.class_name`,
            gradeLevel: sql`excluded.grade_level`,
            status: sql`excluded.status`,
            isClaimed: sql`excluded.is_claimed`,
            claimedByUid: sql`excluded.claimed_by_uid`,
            updatedAt: /* @__PURE__ */ new Date()
          }
        });
      }
      deps.invalidateUnclaimedCache();
      res.json({ status: "ok", data: { synced: items.length }, trace_id: crypto.randomUUID() });
    } catch (err) {
      console.error("POST /api/db/roster/sync-activation error:", err);
      sendError(res, 500, "ERR_INTERNAL", "Gagal menyinkronkan daftar aktivasi siswa.");
    }
  });
  router.post("/seed-pilot", async (req, res) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller || !await deps.isAuthorizedTeacher(caller)) {
        sendError(res, 403, "ERR_FORBIDDEN", "Akses guru/pemilik diperlukan.");
        return;
      }
      const { seed } = req.body;
      if (!seed || typeof seed !== "object") {
        sendError(res, 400, "ERR_VALIDATION", "Payload seed tidak valid.");
        return;
      }
      const upsertBatch = async (tableKey, rows) => {
        if (!Array.isArray(rows) || rows.length === 0) return;
        const meta = TABLE_REGISTRY[tableKey];
        if (!meta) return;
        const pkCol = meta.table[meta.pkField];
        for (const row of rows) {
          const clean = pickTableValues(meta.table, row);
          await db.insert(meta.table).values(clean).onConflictDoUpdate({
            target: pkCol,
            set: {
              ...clean,
              ...meta.hasUpdatedAt ? { updatedAt: /* @__PURE__ */ new Date() } : {}
            }
          });
        }
      };
      if (seed.settings && typeof seed.settings === "object") {
        await upsertBatch("systemSettings", [seed.settings]);
      }
      await upsertBatch("academicYears", seed.academicYears);
      await upsertBatch("semesters", seed.semesters);
      await upsertBatch("classes", seed.classes);
      const seedStudents = seed.students || [];
      await upsertBatch(
        "students",
        seedStudents.map((s) => ({
          ...s,
          studentUid: s.studentUid || "",
          activeClassId: s.activeClassId || "",
          activeClassName: s.activeClassName || ""
        }))
      );
      await upsertBatch(
        "studentIdentityIndex",
        seedStudents.map((s) => ({
          nis: s.nis,
          studentId: s.studentId,
          nisn: s.nisn,
          failedAttempts: 0,
          lockedUntilMs: 0
        }))
      );
      const classById = new Map(
        (seed.classes || []).map((c) => [String(c.classId), c])
      );
      const rosterItems = seedStudents.map((s) => {
        const cls = classById.get(String(s.activeClassId || ""));
        if (!s.studentId || !s.teacherUid || !s.fullName || !s.activeClassId) return null;
        return {
          studentId: s.studentId,
          teacherUid: s.teacherUid,
          fullName: s.fullName,
          classId: s.activeClassId,
          className: String(cls?.className || s.activeClassName || ""),
          gradeLevel: String(cls?.gradeLevel || s.activeGradeLevel || "X"),
          status: String(s.status || "AKTIF"),
          isClaimed: Boolean(s.isActivated || s.studentUid),
          claimedByUid: String(s.studentUid || "")
        };
      }).filter((x) => x !== null);
      await upsertBatch("studentActivationRoster", rosterItems);
      await upsertBatch("classEnrollments", seed.enrollments);
      await upsertBatch("chapters", seed.chapters);
      await upsertBatch("materials", seed.materials);
      await upsertBatch("assessments", seed.assessments);
      await upsertBatch("classDeadlines", seed.deadlines);
      await upsertBatch("uhQuestions", seed.uhQuestions);
      await upsertBatch("uhAnswerKeys", seed.uhAnswerKeys);
      await upsertBatch("submissions", seed.submissions);
      await upsertBatch("assessmentScores", seed.scores);
      await upsertBatch("gradeSummaries", seed.gradeSummaries);
      await upsertBatch("classSchedules", seed.schedules);
      invalidateTeacherSqlCache();
      deps.invalidateUnclaimedCache();
      res.json({ status: "ok", data: { seeded: true }, trace_id: crypto.randomUUID() });
    } catch (err) {
      console.error("POST /api/db/seed-pilot error:", err);
      sendError(res, 500, "ERR_INTERNAL", "Gagal mengisi data contoh awal ke Cloud SQL.");
    }
  });
  router.get("/doc/exists", async (req, res) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller || !await deps.isAuthorizedTeacher(caller)) {
        sendError(res, 403, "ERR_FORBIDDEN", "Akses ditolak.");
        return;
      }
      const colName = String(req.query.colName || "").trim();
      const docId = String(req.query.docId || "").trim();
      const meta = TABLE_REGISTRY[colName];
      if (!meta || !docId) {
        sendError(res, 400, "ERR_VALIDATION", "Parameter colName/docId tidak valid.");
        return;
      }
      const pkCol = meta.table[meta.pkField];
      const rows = await db.select().from(meta.table).where(eq(pkCol, docId)).limit(1);
      res.json({ status: "ok", data: { exists: rows.length > 0 }, trace_id: crypto.randomUUID() });
    } catch (err) {
      console.error("GET /api/db/doc/exists error:", err);
      sendError(res, 500, "ERR_INTERNAL", "Gagal memeriksa keberadaan dokumen.");
    }
  });
  const handleDocMutation = async (req, res, mode) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller) {
        sendError(res, 401, "ERR_UNAUTHORIZED", "Sesi tidak valid.");
        return;
      }
      const { colName, docId, payload } = req.body;
      const meta = colName ? TABLE_REGISTRY[colName] : void 0;
      if (!meta || !docId || !payload || typeof payload !== "object") {
        sendError(res, 400, "ERR_VALIDATION", "Parameter dokumen tidak valid.");
        return;
      }
      const isTeacher = await deps.isAuthorizedTeacher(caller);
      const pkCol = meta.table[meta.pkField];
      let resolvedStudent = null;
      if (!isTeacher) {
        const allowedSet = mode === "update" ? STUDENT_UPDATABLE_TABLES : STUDENT_CREATABLE_TABLES;
        if (!allowedSet.has(colName)) {
          sendError(res, 403, "ERR_FORBIDDEN", "Siswa tidak diizinkan mengubah koleksi ini.");
          return;
        }
        const stu = await getActiveStudentForUid(caller.uid);
        if (!stu) {
          sendError(res, 403, "ERR_FORBIDDEN", "Akun siswa aktif tidak ditemukan.");
          return;
        }
        resolvedStudent = stu;
        if (colName === "files") {
          if (payload.ownerStudentId && payload.ownerStudentId !== stu.studentId) {
            sendError(res, 403, "ERR_FORBIDDEN", "Kepemilikan berkas tidak sesuai.");
            return;
          }
        } else if (colName === "notificationReadStates") {
          if (docId !== caller.uid) {
            sendError(res, 403, "ERR_FORBIDDEN", "Hanya dapat mengubah status baca sendiri.");
            return;
          }
        } else if (mode === "update") {
          const existing = await db.select().from(meta.table).where(eq(pkCol, docId)).limit(1);
          const row = existing[0];
          if (!row) {
            sendError(res, 404, "ERR_NOT_FOUND", "Dokumen tidak ditemukan.");
            return;
          }
          const sharedUids = Array.isArray(row.sharedStudentUids) ? row.sharedStudentUids : [];
          const ownsRow = row.studentUid === caller.uid || row.studentId === stu.studentId || sharedUids.includes(caller.uid);
          if (!ownsRow) {
            sendError(res, 403, "ERR_FORBIDDEN", "Tidak diizinkan memperbarui data siswa lain.");
            return;
          }
        } else {
          if (payload.studentUid && payload.studentUid !== caller.uid) {
            sendError(res, 403, "ERR_FORBIDDEN", "Identitas siswa tidak cocok.");
            return;
          }
          if (payload.studentId && payload.studentId !== stu.studentId) {
            sendError(res, 403, "ERR_FORBIDDEN", "ID siswa tidak cocok.");
            return;
          }
        }
      }
      const rawPayload = { ...payload };
      if (mode !== "update") {
        rawPayload[meta.pkField] = rawPayload[meta.pkField] || docId;
      }
      const cleanValues = pickTableValues(meta.table, rawPayload);
      if (mode === "update") {
        if (Object.keys(cleanValues).length > 0 || meta.hasUpdatedAt) {
          await db.update(meta.table).set({
            ...cleanValues,
            ...meta.hasUpdatedAt ? { updatedAt: /* @__PURE__ */ new Date() } : {}
          }).where(eq(pkCol, docId));
        }
      } else {
        await db.insert(meta.table).values(cleanValues).onConflictDoUpdate({
          target: pkCol,
          set: {
            ...cleanValues,
            ...meta.hasUpdatedAt ? { updatedAt: /* @__PURE__ */ new Date() } : {}
          }
        });
      }
      const teacherUid = typeof rawPayload.teacherUid === "string" && rawPayload.teacherUid ? rawPayload.teacherUid : resolvedStudent?.teacherUid ? String(resolvedStudent.teacherUid) : isTeacher ? caller.uid : "";
      if (teacherUid) {
        invalidateTeacherSqlCache(teacherUid);
      } else {
        invalidateTeacherSqlCache();
      }
      if (colName === "classes" || colName === "students" || colName === "semesters") {
        deps.invalidateUnclaimedCache();
      }
      if (colName === "teachers") {
        deps.onMutateTeachers?.();
      }
      if (colName === "uhAnswerKeys") {
        deps.onMutateAnswerKeys?.(docId, rawPayload, false);
      }
      if (meta.teacherDomain && teacherUid) {
        deps.emitRealtime({
          teacherUid,
          scope: isTeacher ? "ALL_STUDENTS" : "TEACHER",
          domains: [meta.teacherDomain],
          excludeUid: caller.uid
        });
      }
      res.json({ status: "ok", data: { docId }, trace_id: crypto.randomUUID() });
    } catch (err) {
      console.error(`POST /api/db/doc/${mode} error:`, err);
      sendError(res, 500, "ERR_INTERNAL", "Gagal menyimpan perubahan ke Cloud SQL.");
    }
  };
  router.post("/doc/create", (req, res) => void handleDocMutation(req, res, "create"));
  router.post("/doc/update", (req, res) => void handleDocMutation(req, res, "update"));
  router.post("/doc/upsert", (req, res) => void handleDocMutation(req, res, "upsert"));
  router.post("/doc/remove", async (req, res) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller || !await deps.isAuthorizedTeacher(caller)) {
        sendError(res, 403, "ERR_FORBIDDEN", "Hanya Guru/Pemilik yang dapat menghapus dokumen.");
        return;
      }
      const { colName, docId } = req.body;
      const meta = colName ? TABLE_REGISTRY[colName] : void 0;
      if (!meta || !docId) {
        sendError(res, 400, "ERR_VALIDATION", "Parameter colName/docId tidak valid.");
        return;
      }
      const pkCol = meta.table[meta.pkField];
      await db.delete(meta.table).where(eq(pkCol, docId));
      invalidateTeacherSqlCache(caller.uid);
      if (colName === "classes" || colName === "students" || colName === "semesters") {
        deps.invalidateUnclaimedCache();
      }
      if (colName === "teachers") {
        deps.onMutateTeachers?.();
      }
      if (colName === "uhAnswerKeys") {
        deps.onMutateAnswerKeys?.(docId, void 0, true);
      }
      if (meta.teacherDomain) {
        deps.emitRealtime({
          teacherUid: caller.uid,
          scope: "ALL_STUDENTS",
          domains: [meta.teacherDomain],
          excludeUid: caller.uid
        });
      }
      res.json({ status: "ok", data: { removed: true }, trace_id: crypto.randomUUID() });
    } catch (err) {
      console.error("POST /api/db/doc/remove error:", err);
      sendError(res, 500, "ERR_INTERNAL", "Gagal menghapus dokumen.");
    }
  });
  router.post("/audit-log", async (req, res) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller || !await deps.isAuthorizedTeacher(caller)) {
        sendError(res, 403, "ERR_FORBIDDEN", "Akses ditolak.");
        return;
      }
      const entry = req.body || {};
      await db.insert(schema_exports.auditLogs).values({
        logId: String(entry.logId || `log_${Date.now()}`),
        teacherUid: String(entry.teacherUid || caller.uid),
        actorUid: String(entry.actorUid || caller.uid),
        actorName: String(entry.actorName || "Guru PAI").slice(0, 120),
        action: String(entry.action || "ACTION").slice(0, 80),
        entityType: String(entry.entityType || "ENTITY").slice(0, 60),
        entityId: String(entry.entityId || ""),
        summary: String(entry.summary || "").slice(0, 600),
        traceId: String(entry.traceId || crypto.randomUUID())
      }).onConflictDoNothing();
      res.json({ status: "ok", data: { logged: true }, trace_id: crypto.randomUUID() });
    } catch (err) {
      console.error("POST /api/db/audit-log error:", err);
      sendError(res, 500, "ERR_INTERNAL", "Gagal mencatat log audit.");
    }
  });
  router.get("/chat/rooms", async (req, res) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller) {
        sendError(res, 401, "ERR_UNAUTHORIZED", "Sesi tidak valid.");
        return;
      }
      const isTeacher = await deps.isAuthorizedTeacher(caller);
      if (isTeacher) {
        const teacherUid = String(req.query.teacherUid || caller.uid).trim() || caller.uid;
        const rows2 = await db.select().from(schema_exports.chatRooms).where(eq(schema_exports.chatRooms.teacherUid, teacherUid));
        res.json({
          status: "ok",
          data: { rooms: rowsToDomain(rows2) },
          trace_id: crypto.randomUUID()
        });
        return;
      }
      const stu = await getActiveStudentForUid(caller.uid);
      const effectiveClassId = String(stu?.activeClassId || "").trim();
      const conditions = [eq(schema_exports.chatRooms.studentUid, caller.uid)];
      if (effectiveClassId) {
        const sanitizedCls = effectiveClassId.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 48);
        conditions.push(eq(schema_exports.chatRooms.roomId, `room_cls_${sanitizedCls}`));
      }
      const rows = await db.select().from(schema_exports.chatRooms).where(conditions.length > 1 ? or(...conditions) : conditions[0]);
      res.json({
        status: "ok",
        data: { rooms: rowsToDomain(rows) },
        trace_id: crypto.randomUUID()
      });
    } catch (err) {
      console.error("GET /api/db/chat/rooms error:", err);
      sendError(res, 500, "ERR_INTERNAL", "Gagal memuat ruang percakapan.");
    }
  });
  router.get("/chat/messages", async (req, res) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller) {
        sendError(res, 401, "ERR_UNAUTHORIZED", "Sesi tidak valid.");
        return;
      }
      const roomId = String(req.query.roomId || "").trim();
      const roomType = String(req.query.roomType || "").trim();
      const teacherUid = String(req.query.teacherUid || "").trim();
      if (!roomId) {
        sendError(res, 400, "ERR_VALIDATION", "roomId wajib diisi.");
        return;
      }
      const isTeacher = await deps.isAuthorizedTeacher(caller);
      let rows;
      if (isTeacher) {
        rows = await db.select().from(schema_exports.chatMessages).where(
          teacherUid ? and(eq(schema_exports.chatMessages.roomId, roomId), eq(schema_exports.chatMessages.teacherUid, teacherUid)) : eq(schema_exports.chatMessages.roomId, roomId)
        );
      } else if (roomType === "CLASS_DISCUSSION") {
        const stu = await getActiveStudentForUid(caller.uid);
        if (!stu) {
          sendError(res, 403, "ERR_FORBIDDEN", "Akun siswa aktif tidak ditemukan.");
          return;
        }
        const stuSanitizedCls = String(stu.activeClassId || "").replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 48);
        let hasClassAccess = Boolean(stuSanitizedCls && roomId === `room_cls_${stuSanitizedCls}`);
        if (!hasClassAccess) {
          const enrs = await db.select({ classId: schema_exports.classEnrollments.classId }).from(schema_exports.classEnrollments).where(
            and(
              or(
                eq(schema_exports.classEnrollments.studentUid, caller.uid),
                eq(schema_exports.classEnrollments.studentId, stu.studentId)
              ),
              eq(schema_exports.classEnrollments.visibilityToStudent, true)
            )
          );
          hasClassAccess = enrs.some(
            (e) => roomId === `room_cls_${String(e.classId || "").replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 48)}`
          );
        }
        if (!hasClassAccess) {
          sendError(res, 403, "ERR_FORBIDDEN", "Anda tidak terdaftar di kelas diskusi ini.");
          return;
        }
        rows = await db.select().from(schema_exports.chatMessages).where(
          and(
            eq(schema_exports.chatMessages.roomId, roomId),
            eq(schema_exports.chatMessages.roomType, "CLASS_DISCUSSION")
          )
        );
      } else {
        rows = await db.select().from(schema_exports.chatMessages).where(
          and(
            eq(schema_exports.chatMessages.roomId, roomId),
            eq(schema_exports.chatMessages.roomType, "PRIVATE_TEACHER_STUDENT"),
            eq(schema_exports.chatMessages.targetStudentUid, caller.uid)
          )
        );
      }
      res.json({
        status: "ok",
        data: { messages: rowsToDomain(rows) },
        trace_id: crypto.randomUUID()
      });
    } catch (err) {
      console.error("GET /api/db/chat/messages error:", err);
      sendError(res, 500, "ERR_INTERNAL", "Gagal memuat pesan percakapan.");
    }
  });
  router.post("/chat/send", async (req, res) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller) {
        sendError(res, 401, "ERR_UNAUTHORIZED", "Sesi tidak valid.");
        return;
      }
      const { roomSeed, message } = req.body;
      if (!roomSeed || !message || !roomSeed.roomId || !message.messageId) {
        sendError(res, 400, "ERR_VALIDATION", "Data pesan tidak lengkap.");
        return;
      }
      const isTeacher = await deps.isAuthorizedTeacher(caller);
      const roomId = String(roomSeed.roomId);
      const isFromStudent = !isTeacher;
      let verifiedStudent = null;
      if (isFromStudent) {
        verifiedStudent = await getActiveStudentForUid(caller.uid);
        if (!verifiedStudent) {
          sendError(res, 403, "ERR_FORBIDDEN", "Akun siswa aktif tidak ditemukan.");
          return;
        }
        if (roomSeed.roomType === "CLASS_DISCUSSION") {
          const stuCls = String(verifiedStudent.activeClassId || "").replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 48);
          if (!stuCls || roomId !== `room_cls_${stuCls}`) {
            sendError(res, 403, "ERR_FORBIDDEN", "Anda hanya dapat mengirim pesan di diskusi kelas Anda sendiri.");
            return;
          }
        } else {
          const expectedPrivId = `room_priv_${String(verifiedStudent.studentId).replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 48)}_`;
          if (!roomId.startsWith(expectedPrivId) && roomSeed.studentUid !== caller.uid) {
            sendError(res, 403, "ERR_FORBIDDEN", "Ruang obrolan privat tidak sesuai akun siswa.");
            return;
          }
        }
      }
      const previewText = String(message.body || "").trim().slice(0, 300);
      const senderName = String(
        isFromStudent && verifiedStudent?.fullName ? verifiedStudent.fullName : message.senderName || "Pengguna"
      ).slice(0, 120);
      const createdAtIso = String(message.createdAtIso || (/* @__PURE__ */ new Date()).toISOString());
      const existingRooms = await db.select().from(schema_exports.chatRooms).where(eq(schema_exports.chatRooms.roomId, roomId)).limit(1);
      if (existingRooms.length === 0) {
        const cleanRoom = pickTableValues(schema_exports.chatRooms, {
          ...roomSeed,
          ...isFromStudent && verifiedStudent ? {
            teacherUid: verifiedStudent.teacherUid,
            ...roomSeed.roomType !== "CLASS_DISCUSSION" ? {
              studentId: verifiedStudent.studentId,
              studentUid: caller.uid,
              studentName: verifiedStudent.fullName
            } : {}
          } : {},
          lastMessageText: previewText,
          lastMessageSenderUid: caller.uid,
          lastMessageSenderName: senderName,
          lastMessageAtIso: createdAtIso,
          teacherUnreadCount: isFromStudent ? 1 : 0,
          studentUnreadCount: isFromStudent ? 0 : 1,
          isLocked: Boolean(roomSeed.isLocked)
        });
        await db.insert(schema_exports.chatRooms).values(cleanRoom);
      } else {
        const prev = existingRooms[0];
        if (prev.isLocked && isFromStudent) {
          sendError(res, 403, "ERR_FORBIDDEN", "Ruang diskusi kelas ini sedang dikunci oleh Guru.");
          return;
        }
        await db.update(schema_exports.chatRooms).set({
          lastMessageText: previewText,
          lastMessageSenderUid: caller.uid,
          lastMessageSenderName: senderName,
          lastMessageAtIso: createdAtIso,
          teacherUnreadCount: isFromStudent ? (prev.teacherUnreadCount || 0) + 1 : 0,
          studentUnreadCount: isFromStudent ? 0 : (prev.studentUnreadCount || 0) + 1,
          ...!isFromStudent && roomSeed.studentUid && !prev.studentUid ? { studentUid: String(roomSeed.studentUid) } : {},
          ...!isFromStudent && roomSeed.studentName && !prev.studentName ? { studentName: String(roomSeed.studentName).slice(0, 120) } : {},
          updatedAt: /* @__PURE__ */ new Date()
        }).where(eq(schema_exports.chatRooms.roomId, roomId));
      }
      const cleanMsg = pickTableValues(schema_exports.chatMessages, {
        ...message,
        senderUid: caller.uid,
        senderRole: isFromStudent ? "SISWA" : message.senderRole || "GURU",
        senderName,
        ...isFromStudent && verifiedStudent ? { teacherUid: verifiedStudent.teacherUid } : {},
        body: String(message.body || "").trim().slice(0, 1500),
        createdAtIso
      });
      await db.insert(schema_exports.chatMessages).values(cleanMsg).onConflictDoNothing();
      const tUid = String(
        isFromStudent && verifiedStudent?.teacherUid || roomSeed.teacherUid || message.teacherUid || ""
      );
      if (tUid) {
        if (roomSeed.roomType === "CLASS_DISCUSSION" && roomSeed.classId) {
          deps.emitRealtime({
            teacherUid: tUid,
            scope: "CLASS",
            classId: String(roomSeed.classId),
            domains: ["chatRooms", "chatMessages"],
            excludeUid: caller.uid
          });
          deps.emitRealtime({
            teacherUid: tUid,
            scope: "TEACHER",
            domains: ["chatRooms", "chatMessages"],
            excludeUid: caller.uid
          });
        } else {
          if (isFromStudent) {
            deps.emitRealtime({
              teacherUid: tUid,
              scope: "TEACHER",
              domains: ["chatRooms", "chatMessages"],
              excludeUid: caller.uid
            });
          } else if (roomSeed.studentUid || message.targetStudentUid) {
            deps.emitRealtime({
              teacherUid: tUid,
              scope: "USER",
              targetUid: String(roomSeed.studentUid || message.targetStudentUid),
              domains: ["chatRooms", "chatMessages"],
              excludeUid: caller.uid
            });
          }
        }
      }
      res.json({ status: "ok", data: { sent: true }, trace_id: crypto.randomUUID() });
    } catch (err) {
      console.error("POST /api/db/chat/send error:", err);
      sendError(res, 500, "ERR_INTERNAL", "Gagal mengirim pesan.");
    }
  });
  router.post("/chat/read", async (req, res) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller) {
        sendError(res, 401, "ERR_UNAUTHORIZED", "Sesi tidak valid.");
        return;
      }
      const { roomId } = req.body;
      const isTeacher = await deps.isAuthorizedTeacher(caller);
      if (roomId) {
        if (!isTeacher) {
          const stu = await getActiveStudentForUid(caller.uid);
          const [roomRow] = await db.select().from(schema_exports.chatRooms).where(eq(schema_exports.chatRooms.roomId, roomId)).limit(1);
          if (roomRow) {
            const stuSanitizedCls = String(stu?.activeClassId || "").replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 48);
            const ownsRoom = roomRow.studentUid === caller.uid || stuSanitizedCls && roomRow.roomId === `room_cls_${stuSanitizedCls}`;
            if (!ownsRoom) {
              sendError(res, 403, "ERR_FORBIDDEN", "Tidak dapat mengubah status baca ruang orang lain.");
              return;
            }
          }
        }
        await db.update(schema_exports.chatRooms).set({
          ...isTeacher ? { teacherUnreadCount: 0 } : { studentUnreadCount: 0 },
          updatedAt: /* @__PURE__ */ new Date()
        }).where(eq(schema_exports.chatRooms.roomId, roomId));
      }
      res.json({ status: "ok", data: { updated: true }, trace_id: crypto.randomUUID() });
    } catch (err) {
      console.error("POST /api/db/chat/read error:", err);
      sendError(res, 500, "ERR_INTERNAL", "Gagal memperbarui status baca.");
    }
  });
  router.post("/chat/lock", async (req, res) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller || !await deps.isAuthorizedTeacher(caller)) {
        sendError(res, 403, "ERR_FORBIDDEN", "Akses guru diperlukan.");
        return;
      }
      const { roomSeed, nextLocked } = req.body;
      if (!roomSeed?.roomId) {
        sendError(res, 400, "ERR_VALIDATION", "roomSeed wajib diisi.");
        return;
      }
      const roomId = String(roomSeed.roomId);
      const existing = await db.select().from(schema_exports.chatRooms).where(eq(schema_exports.chatRooms.roomId, roomId)).limit(1);
      if (existing.length === 0) {
        const cleanRoom = pickTableValues(schema_exports.chatRooms, {
          ...roomSeed,
          teacherUnreadCount: 0,
          studentUnreadCount: 0,
          isLocked: Boolean(nextLocked)
        });
        await db.insert(schema_exports.chatRooms).values(cleanRoom);
      } else {
        await db.update(schema_exports.chatRooms).set({ isLocked: Boolean(nextLocked), updatedAt: /* @__PURE__ */ new Date() }).where(eq(schema_exports.chatRooms.roomId, roomId));
      }
      if (roomSeed.teacherUid && roomSeed.classId) {
        deps.emitRealtime({
          teacherUid: String(roomSeed.teacherUid),
          scope: "CLASS",
          classId: String(roomSeed.classId),
          domains: ["chatRooms"],
          excludeUid: caller.uid
        });
      }
      res.json({ status: "ok", data: { locked: Boolean(nextLocked) }, trace_id: crypto.randomUUID() });
    } catch (err) {
      console.error("POST /api/db/chat/lock error:", err);
      sendError(res, 500, "ERR_INTERNAL", "Gagal mengubah kunci diskusi.");
    }
  });
  router.get("/notifications", async (req, res) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller) {
        sendError(res, 401, "ERR_UNAUTHORIZED", "Sesi tidak valid.");
        return;
      }
      const isTeacher = await deps.isAuthorizedTeacher(caller);
      const mode = String(req.query.mode || (isTeacher ? "teacher" : "student"));
      const teacherUid = String(req.query.teacherUid || "").trim();
      if (mode === "teacher" && isTeacher) {
        const tUid = teacherUid || caller.uid;
        const rows2 = await db.select().from(schema_exports.notifications).where(eq(schema_exports.notifications.teacherUid, tUid));
        const items2 = rowsToDomain(
          rows2
        ).filter((n) => n.senderUid !== tUid || n.recipientUid === tUid).sort((a, b) => String(b.createdAtIso || "").localeCompare(String(a.createdAtIso || "")));
        res.json({ status: "ok", data: { items: items2 }, trace_id: crypto.randomUUID() });
        return;
      }
      if (mode === "student-direct") {
        const rows2 = await db.select().from(schema_exports.notifications).where(eq(schema_exports.notifications.recipientUid, caller.uid));
        const items2 = rowsToDomain(
          rows2
        ).filter((n) => n.senderUid !== caller.uid && (!teacherUid || n.teacherUid === teacherUid)).sort((a, b) => String(b.createdAtIso || "").localeCompare(String(a.createdAtIso || "")));
        res.json({ status: "ok", data: { items: items2 }, trace_id: crypto.randomUUID() });
        return;
      }
      const classId = typeof req.query.classId === "string" ? req.query.classId.trim() : "";
      const gradeLevel = typeof req.query.gradeLevel === "string" ? req.query.gradeLevel.trim() : "";
      const rows = await db.select().from(schema_exports.notifications).where(
        or(
          eq(schema_exports.notifications.recipientUid, caller.uid),
          inArray(schema_exports.notifications.recipientScope, ["CLASS", "GRADE", "ALL_STUDENTS"])
        )
      );
      const items = rowsToDomain(rows).filter((n) => {
        if (n.senderUid === caller.uid) return false;
        if (teacherUid && n.teacherUid !== teacherUid) return false;
        if (n.recipientScope === "USER") return n.recipientUid === caller.uid;
        if (n.recipientScope === "CLASS") return Boolean(classId && n.classId === classId);
        if (n.recipientScope === "GRADE") return Boolean(gradeLevel && n.gradeLevel === gradeLevel);
        if (n.recipientScope === "ALL_STUDENTS") return true;
        return false;
      }).sort((a, b) => String(b.createdAtIso || "").localeCompare(String(a.createdAtIso || "")));
      res.json({ status: "ok", data: { items }, trace_id: crypto.randomUUID() });
    } catch (err) {
      console.error("GET /api/db/notifications error:", err);
      sendError(res, 500, "ERR_INTERNAL", "Gagal memuat notifikasi.");
    }
  });
  router.get("/notifications/read-state", async (req, res) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller) {
        sendError(res, 401, "ERR_UNAUTHORIZED", "Sesi tidak valid.");
        return;
      }
      const rows = await db.select().from(schema_exports.notificationReadStates).where(eq(schema_exports.notificationReadStates.uid, caller.uid)).limit(1);
      const state = rows[0] ? rowToDomain(rows[0]) : null;
      res.json({ status: "ok", data: { state }, trace_id: crypto.randomUUID() });
    } catch (err) {
      console.error("GET /api/db/notifications/read-state error:", err);
      sendError(res, 500, "ERR_INTERNAL", "Gagal memuat status baca notifikasi.");
    }
  });
  router.post("/notifications/create", async (req, res) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller) {
        sendError(res, 401, "ERR_UNAUTHORIZED", "Sesi tidak valid.");
        return;
      }
      const notif = req.body || {};
      if (!notif.notifId || !notif.teacherUid || !notif.title || !notif.body) {
        sendError(res, 400, "ERR_VALIDATION", "Data notifikasi tidak lengkap.");
        return;
      }
      const isTeacher = await deps.isAuthorizedTeacher(caller);
      const requestedScope = String(notif.recipientScope || "USER");
      let effectiveTeacherUid = String(notif.teacherUid);
      if (!isTeacher) {
        const stu = await getActiveStudentForUid(caller.uid);
        if (!stu) {
          sendError(res, 403, "ERR_FORBIDDEN", "Akun siswa aktif tidak ditemukan.");
          return;
        }
        effectiveTeacherUid = String(stu.teacherUid || notif.teacherUid);
        const isDirectToTeacher = requestedScope === "USER" && String(notif.recipientUid || "") === effectiveTeacherUid;
        const isOwnClassChatNotif = requestedScope === "CLASS" && notif.category === "CHAT_KELAS" && Boolean(stu.activeClassId && String(notif.classId || "") === stu.activeClassId);
        if (!isDirectToTeacher && !isOwnClassChatNotif) {
          sendError(res, 403, "ERR_FORBIDDEN", "Siswa tidak diizinkan mengirim siaran notifikasi ini.");
          return;
        }
      }
      const clean = pickTableValues(schema_exports.notifications, {
        ...notif,
        teacherUid: effectiveTeacherUid,
        senderUid: caller.uid,
        title: String(notif.title || "").trim().slice(0, 140),
        body: String(notif.body || "").trim().slice(0, 500),
        senderName: String(notif.senderName || "").trim().slice(0, 120),
        gradeLevel: requestedScope === "GRADE" ? notif.gradeLevel : null,
        createdAtIso: String(notif.createdAtIso || (/* @__PURE__ */ new Date()).toISOString())
      });
      await db.insert(schema_exports.notifications).values(clean).onConflictDoUpdate({
        target: schema_exports.notifications.notifId,
        set: { ...clean, updatedAt: /* @__PURE__ */ new Date() }
      });
      const tUid = effectiveTeacherUid;
      const scope = requestedScope;
      if (scope === "USER" && notif.recipientUid) {
        deps.emitRealtime({
          teacherUid: tUid,
          scope: notif.recipientUid === tUid ? "TEACHER" : "USER",
          targetUid: String(notif.recipientUid),
          domains: ["notifications"],
          excludeUid: caller.uid
        });
      } else if (scope === "CLASS" && notif.classId) {
        deps.emitRealtime({
          teacherUid: tUid,
          scope: "CLASS",
          classId: String(notif.classId),
          domains: ["notifications"],
          excludeUid: caller.uid
        });
      } else if (scope === "GRADE" && notif.gradeLevel) {
        deps.emitRealtime({
          teacherUid: tUid,
          scope: "GRADE",
          gradeLevel: notif.gradeLevel,
          domains: ["notifications"],
          excludeUid: caller.uid
        });
      } else {
        deps.emitRealtime({
          teacherUid: tUid,
          scope: "ALL_STUDENTS",
          domains: ["notifications"],
          excludeUid: caller.uid
        });
      }
      res.json({ status: "ok", data: { created: true }, trace_id: crypto.randomUUID() });
    } catch (err) {
      console.error("POST /api/db/notifications/create error:", err);
      sendError(res, 500, "ERR_INTERNAL", "Gagal membuat notifikasi.");
    }
  });
  router.post("/notifications/read-state", async (req, res) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller) {
        sendError(res, 401, "ERR_UNAUTHORIZED", "Sesi tidak valid.");
        return;
      }
      const { readNotifIds = [], directNotifIdsToMark = [] } = req.body;
      const boundedIds = Array.from(new Set(readNotifIds)).slice(-100);
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      await db.insert(schema_exports.notificationReadStates).values({
        uid: caller.uid,
        lastReadAtIso: nowIso,
        readNotifIds: boundedIds,
        updatedAt: /* @__PURE__ */ new Date()
      }).onConflictDoUpdate({
        target: schema_exports.notificationReadStates.uid,
        set: { lastReadAtIso: nowIso, readNotifIds: boundedIds, updatedAt: /* @__PURE__ */ new Date() }
      });
      if (Array.isArray(directNotifIdsToMark) && directNotifIdsToMark.length > 0) {
        await db.update(schema_exports.notifications).set({ isRead: true, updatedAt: /* @__PURE__ */ new Date() }).where(
          and(
            inArray(schema_exports.notifications.notifId, directNotifIdsToMark.slice(0, 25)),
            eq(schema_exports.notifications.recipientUid, caller.uid)
          )
        );
      }
      res.json({ status: "ok", data: { updated: true }, trace_id: crypto.randomUUID() });
    } catch (err) {
      console.error("POST /api/db/notifications/read-state error:", err);
      sendError(res, 500, "ERR_INTERNAL", "Gagal menyimpan status baca notifikasi.");
    }
  });
  router.get("/seasonal/data", async (req, res) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller) {
        sendError(res, 401, "ERR_UNAUTHORIZED", "Sesi tidak valid.");
        return;
      }
      const isTeacher = await deps.isAuthorizedTeacher(caller);
      const teacherUid = String(req.query.teacherUid || "").trim();
      if (isTeacher) {
        const tUid = teacherUid || caller.uid;
        const [progRows2, jrnRows2, repRows2] = await Promise.all([
          db.select().from(schema_exports.seasonalPrograms).where(eq(schema_exports.seasonalPrograms.teacherUid, tUid)),
          db.select().from(schema_exports.seasonalJournals).where(eq(schema_exports.seasonalJournals.teacherUid, tUid)),
          db.select().from(schema_exports.seasonalReports).where(eq(schema_exports.seasonalReports.teacherUid, tUid))
        ]);
        res.json({
          status: "ok",
          data: {
            programs: rowsToDomain(progRows2).filter((p) => !p.deletedAtIso).sort((a, b) => String(a.title || "").localeCompare(String(b.title || ""), "id")),
            journals: rowsToDomain(jrnRows2).sort((a, b) => String(b.dateKey || "").localeCompare(String(a.dateKey || ""))),
            reports: rowsToDomain(repRows2).sort((a, b) => String(b.submittedAtIso || "").localeCompare(String(a.submittedAtIso || "")))
          },
          trace_id: crypto.randomUUID()
        });
        return;
      }
      const stu = await getActiveStudentForUid(caller.uid);
      const [progRows, jrnRows, repRows] = await Promise.all([
        db.select().from(schema_exports.seasonalPrograms).where(eq(schema_exports.seasonalPrograms.isVisibleToStudents, true)),
        db.select().from(schema_exports.seasonalJournals).where(
          stu ? or(
            eq(schema_exports.seasonalJournals.studentUid, caller.uid),
            eq(schema_exports.seasonalJournals.studentId, stu.studentId)
          ) : eq(schema_exports.seasonalJournals.studentUid, caller.uid)
        ),
        db.select().from(schema_exports.seasonalReports).where(
          stu ? or(
            eq(schema_exports.seasonalReports.studentUid, caller.uid),
            eq(schema_exports.seasonalReports.studentId, stu.studentId)
          ) : eq(schema_exports.seasonalReports.studentUid, caller.uid)
        )
      ]);
      res.json({
        status: "ok",
        data: {
          programs: rowsToDomain(progRows).filter((p) => !p.deletedAtIso && (!teacherUid || p.teacherUid === teacherUid)).sort((a, b) => String(a.title || "").localeCompare(String(b.title || ""), "id")),
          journals: rowsToDomain(jrnRows).sort((a, b) => String(b.dateKey || "").localeCompare(String(a.dateKey || ""))),
          reports: rowsToDomain(repRows).sort((a, b) => String(b.submittedAtIso || "").localeCompare(String(a.submittedAtIso || "")))
        },
        trace_id: crypto.randomUUID()
      });
    } catch (err) {
      console.error("GET /api/db/seasonal/data error:", err);
      sendError(res, 500, "ERR_INTERNAL", "Gagal memuat data kegiatan situasional.");
    }
  });
  router.get("/attendance/data", async (req, res) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller) {
        sendError(res, 401, "ERR_UNAUTHORIZED", "Sesi tidak valid.");
        return;
      }
      const isTeacher = await deps.isAuthorizedTeacher(caller);
      if (isTeacher) {
        const tUid = String(req.query.teacherUid || caller.uid).trim() || caller.uid;
        const [sessRows, entRows2] = await Promise.all([
          db.select().from(schema_exports.attendanceSessions).where(eq(schema_exports.attendanceSessions.teacherUid, tUid)),
          db.select().from(schema_exports.attendanceEntries).where(eq(schema_exports.attendanceEntries.teacherUid, tUid))
        ]);
        res.json({
          status: "ok",
          data: {
            sessions: rowsToDomain(sessRows).sort((a, b) => {
              const byDate = String(b.dateKey || "").localeCompare(String(a.dateKey || ""));
              return byDate !== 0 ? byDate : Number(b.meetingNumber || 0) - Number(a.meetingNumber || 0);
            }),
            entries: rowsToDomain(entRows2).sort((a, b) => String(b.dateKey || "").localeCompare(String(a.dateKey || "")))
          },
          trace_id: crypto.randomUUID()
        });
        return;
      }
      const stu = await getActiveStudentForUid(caller.uid);
      const entRows = await db.select().from(schema_exports.attendanceEntries).where(
        stu ? or(
          eq(schema_exports.attendanceEntries.studentUid, caller.uid),
          eq(schema_exports.attendanceEntries.studentId, stu.studentId)
        ) : eq(schema_exports.attendanceEntries.studentUid, caller.uid)
      );
      res.json({
        status: "ok",
        data: {
          sessions: [],
          entries: rowsToDomain(entRows).sort((a, b) => String(b.dateKey || "").localeCompare(String(a.dateKey || "")))
        },
        trace_id: crypto.randomUUID()
      });
    } catch (err) {
      console.error("GET /api/db/attendance/data error:", err);
      sendError(res, 500, "ERR_INTERNAL", "Gagal memuat data presensi.");
    }
  });
  router.post("/attendance/batch", async (req, res) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller || !await deps.isAuthorizedTeacher(caller)) {
        sendError(res, 403, "ERR_FORBIDDEN", "Akses guru diperlukan.");
        return;
      }
      const { sessionRecord, entries = [] } = req.body;
      if (!sessionRecord?.sessionId) {
        sendError(res, 400, "ERR_VALIDATION", "Data sesi absensi tidak valid.");
        return;
      }
      const cleanSession = pickTableValues(schema_exports.attendanceSessions, {
        ...sessionRecord,
        className: String(sessionRecord.className || "").trim().slice(0, 64),
        dateKey: String(sessionRecord.dateKey || "").slice(0, 16),
        meetingNumber: Math.max(1, Math.min(200, Math.round(Number(sessionRecord.meetingNumber || 1)))),
        topicTitle: String(sessionRecord.topicTitle || "").trim().slice(0, 180),
        teachingNote: String(sessionRecord.teachingNote || "").trim().slice(0, 1e3),
        presentCount: Math.max(0, Number(sessionRecord.presentCount || 0)),
        sickCount: Math.max(0, Number(sessionRecord.sickCount || 0)),
        excusedCount: Math.max(0, Number(sessionRecord.excusedCount || 0)),
        absentCount: Math.max(0, Number(sessionRecord.absentCount || 0)),
        totalStudents: Math.max(0, Number(sessionRecord.totalStudents || 0)),
        recordedAtIso: String(sessionRecord.recordedAtIso || (/* @__PURE__ */ new Date()).toISOString()).slice(0, 40)
      });
      await db.insert(schema_exports.attendanceSessions).values(cleanSession).onConflictDoUpdate({
        target: schema_exports.attendanceSessions.sessionId,
        set: { ...cleanSession, updatedAt: /* @__PURE__ */ new Date() }
      });
      for (const item of entries) {
        const cleanEntry = pickTableValues(schema_exports.attendanceEntries, {
          ...item,
          className: String(item.className || "").trim().slice(0, 64),
          studentUid: String(item.studentUid || ""),
          studentName: String(item.studentName || "").trim().slice(0, 120),
          dateKey: String(item.dateKey || "").slice(0, 16),
          topicTitle: String(item.topicTitle || "").trim().slice(0, 180),
          note: String(item.note || "").trim().slice(0, 240),
          recordedAtIso: String(item.recordedAtIso || (/* @__PURE__ */ new Date()).toISOString()).slice(0, 40)
        });
        await db.insert(schema_exports.attendanceEntries).values(cleanEntry).onConflictDoUpdate({
          target: schema_exports.attendanceEntries.entryId,
          set: { ...cleanEntry, updatedAt: /* @__PURE__ */ new Date() }
        });
      }
      deps.emitRealtime({
        teacherUid: String(sessionRecord.teacherUid || caller.uid),
        scope: "CLASS",
        classId: String(sessionRecord.classId || ""),
        domains: ["attendanceEntries"],
        excludeUid: caller.uid
      });
      res.json({ status: "ok", data: { saved: true }, trace_id: crypto.randomUUID() });
    } catch (err) {
      console.error("POST /api/db/attendance/batch error:", err);
      sendError(res, 500, "ERR_INTERNAL", "Gagal menyimpan absensi pertemuan.");
    }
  });
  router.post("/attendance/delete", async (req, res) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller || !await deps.isAuthorizedTeacher(caller)) {
        sendError(res, 403, "ERR_FORBIDDEN", "Akses guru diperlukan.");
        return;
      }
      const { sessionId } = req.body;
      if (!sessionId) {
        sendError(res, 400, "ERR_VALIDATION", "sessionId wajib diisi.");
        return;
      }
      await db.delete(schema_exports.attendanceEntries).where(eq(schema_exports.attendanceEntries.sessionId, sessionId));
      await db.delete(schema_exports.attendanceSessions).where(eq(schema_exports.attendanceSessions.sessionId, sessionId));
      deps.emitRealtime({
        teacherUid: caller.uid,
        scope: "ALL_STUDENTS",
        domains: ["attendanceEntries"],
        excludeUid: caller.uid
      });
      res.json({ status: "ok", data: { deleted: true }, trace_id: crypto.randomUUID() });
    } catch (err) {
      console.error("POST /api/db/attendance/delete error:", err);
      sendError(res, 500, "ERR_INTERNAL", "Gagal menghapus sesi absensi.");
    }
  });
  router.get("/tahfidz/data", async (req, res) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller) {
        sendError(res, 401, "ERR_UNAUTHORIZED", "Sesi tidak valid.");
        return;
      }
      const isTeacher = await deps.isAuthorizedTeacher(caller);
      const teacherUid = String(req.query.teacherUid || "").trim();
      const pendingOnly = req.query.pendingOnly === "1" || req.query.pendingOnly === "true";
      if (isTeacher) {
        const tUid = teacherUid || caller.uid;
        if (pendingOnly) {
          const subRows3 = await db.select().from(schema_exports.tahfidzSubmissions).where(
            and(
              eq(schema_exports.tahfidzSubmissions.teacherUid, tUid),
              eq(schema_exports.tahfidzSubmissions.status, "MENUNGGU_PENILAIAN")
            )
          );
          res.json({
            status: "ok",
            data: {
              targets: [],
              submissions: rowsToDomain(
                subRows3
              ).sort(
                (a, b) => String(b.submittedAtIso || "").localeCompare(String(a.submittedAtIso || ""))
              )
            },
            trace_id: crypto.randomUUID()
          });
          return;
        }
        const [tgtRows2, subRows2] = await Promise.all([
          db.select().from(schema_exports.tahfidzTargets).where(eq(schema_exports.tahfidzTargets.teacherUid, tUid)),
          db.select().from(schema_exports.tahfidzSubmissions).where(eq(schema_exports.tahfidzSubmissions.teacherUid, tUid))
        ]);
        res.json({
          status: "ok",
          data: {
            targets: rowsToDomain(tgtRows2).filter((t) => !t.deletedAtIso).sort((a, b) => Number(a.orderIndex || 0) - Number(b.orderIndex || 0)),
            submissions: rowsToDomain(
              subRows2
            ).sort(
              (a, b) => String(b.submittedAtIso || "").localeCompare(String(a.submittedAtIso || ""))
            )
          },
          trace_id: crypto.randomUUID()
        });
        return;
      }
      const stu = await getActiveStudentForUid(caller.uid);
      const [tgtRows, subRows] = await Promise.all([
        db.select().from(schema_exports.tahfidzTargets).where(eq(schema_exports.tahfidzTargets.isVisibleToStudents, true)),
        db.select().from(schema_exports.tahfidzSubmissions).where(
          stu ? or(
            eq(schema_exports.tahfidzSubmissions.studentUid, caller.uid),
            eq(schema_exports.tahfidzSubmissions.studentId, stu.studentId)
          ) : eq(schema_exports.tahfidzSubmissions.studentUid, caller.uid)
        )
      ]);
      res.json({
        status: "ok",
        data: {
          targets: rowsToDomain(tgtRows).filter((t) => !t.deletedAtIso && (!teacherUid || t.teacherUid === teacherUid)).sort((a, b) => Number(a.orderIndex || 0) - Number(b.orderIndex || 0)),
          submissions: rowsToDomain(
            subRows
          ).sort(
            (a, b) => String(b.submittedAtIso || "").localeCompare(String(a.submittedAtIso || ""))
          )
        },
        trace_id: crypto.randomUUID()
      });
    } catch (err) {
      console.error("GET /api/db/tahfidz/data error:", err);
      sendError(res, 500, "ERR_INTERNAL", "Gagal memuat data hafalan.");
    }
  });
  router.get("/student/boot-extra", async (req, res) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller) {
        sendError(res, 401, "ERR_UNAUTHORIZED", "Sesi tidak valid.");
        return;
      }
      const teacherUid = String(req.query.teacherUid || "").trim();
      const stu = await getActiveStudentForUid(caller.uid);
      const [progRows, tgtRows, attRows, subRows] = await Promise.all([
        db.select().from(schema_exports.seasonalPrograms).where(eq(schema_exports.seasonalPrograms.isVisibleToStudents, true)),
        db.select().from(schema_exports.tahfidzTargets).where(eq(schema_exports.tahfidzTargets.isVisibleToStudents, true)),
        db.select().from(schema_exports.attendanceEntries).where(
          stu ? or(
            eq(schema_exports.attendanceEntries.studentUid, caller.uid),
            eq(schema_exports.attendanceEntries.studentId, stu.studentId)
          ) : eq(schema_exports.attendanceEntries.studentUid, caller.uid)
        ),
        db.select().from(schema_exports.tahfidzSubmissions).where(
          stu ? or(
            eq(schema_exports.tahfidzSubmissions.studentUid, caller.uid),
            eq(schema_exports.tahfidzSubmissions.studentId, stu.studentId)
          ) : eq(schema_exports.tahfidzSubmissions.studentUid, caller.uid)
        )
      ]);
      const seasonalPrograms2 = rowsToDomain(
        progRows
      ).filter((p) => !p.deletedAtIso && (!teacherUid || p.teacherUid === teacherUid)).sort((a, b) => String(a.title || "").localeCompare(String(b.title || ""), "id"));
      const tahfidzTargets2 = rowsToDomain(
        tgtRows
      ).filter((t) => !t.deletedAtIso && (!teacherUid || t.teacherUid === teacherUid)).sort((a, b) => Number(a.orderIndex || 0) - Number(b.orderIndex || 0));
      const attendanceEntries2 = rowsToDomain(
        attRows
      ).sort((a, b) => String(b.dateKey || "").localeCompare(String(a.dateKey || "")));
      const tahfidzSubmissions2 = tahfidzTargets2.length > 0 ? rowsToDomain(
        subRows
      ).sort(
        (a, b) => String(b.submittedAtIso || "").localeCompare(String(a.submittedAtIso || ""))
      ) : [];
      res.json({
        status: "ok",
        data: { seasonalPrograms: seasonalPrograms2, tahfidzTargets: tahfidzTargets2, tahfidzSubmissions: tahfidzSubmissions2, attendanceEntries: attendanceEntries2 },
        trace_id: crypto.randomUUID()
      });
    } catch (err) {
      console.error("GET /api/db/student/boot-extra error:", err);
      sendError(res, 500, "ERR_INTERNAL", "Gagal memuat modul tambahan siswa.");
    }
  });
  router.get("/teacher/maintenance", async (req, res) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller || !await deps.isAuthorizedTeacher(caller)) {
        sendError(res, 403, "ERR_FORBIDDEN", "Akses guru diperlukan.");
        return;
      }
      const kind = String(req.query.kind || "").trim();
      const tUid = String(req.query.teacherUid || caller.uid).trim() || caller.uid;
      if (kind === "trashItems") {
        const rows = await db.select().from(schema_exports.trashItems).where(eq(schema_exports.trashItems.teacherUid, tUid));
        res.json({
          status: "ok",
          data: { items: rowsToDomain(rows) },
          trace_id: crypto.randomUUID()
        });
        return;
      }
      if (kind === "auditLogs") {
        const rows = await db.select().from(schema_exports.auditLogs).where(eq(schema_exports.auditLogs.teacherUid, tUid));
        const items = rowsToDomain(
          rows
        ).sort((a, b) => String(b.createdAtIso || "").localeCompare(String(a.createdAtIso || "")));
        res.json({ status: "ok", data: { items }, trace_id: crypto.randomUUID() });
        return;
      }
      if (kind === "archives") {
        const rows = await db.select().from(schema_exports.archives).where(eq(schema_exports.archives.teacherUid, tUid));
        res.json({
          status: "ok",
          data: { items: rowsToDomain(rows) },
          trace_id: crypto.randomUUID()
        });
        return;
      }
      sendError(res, 400, "ERR_VALIDATION", "Parameter kind tidak valid.");
    } catch (err) {
      console.error("GET /api/db/teacher/maintenance error:", err);
      sendError(res, 500, "ERR_INTERNAL", "Gagal memuat data pemeliharaan.");
    }
  });
  router.get("/delta/:colName", async (req, res) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller || !await deps.isAuthorizedTeacher(caller)) {
        sendError(res, 403, "ERR_FORBIDDEN", "Akses guru diperlukan.");
        return;
      }
      const colName = req.params.colName;
      const meta = TABLE_REGISTRY[colName];
      if (!meta || !meta.hasUpdatedAt && colName !== "notifications") {
        sendError(res, 400, "ERR_VALIDATION", "Koleksi delta tidak didukung.");
        return;
      }
      const teacherUid = String(req.query.teacherUid || caller.uid).trim() || caller.uid;
      const sinceMs = Math.max(0, Number(req.query.sinceMs || 0));
      const sinceDate = new Date(sinceMs);
      const rows = await db.select().from(meta.table).where(
        and(
          eq(meta.table.teacherUid, teacherUid),
          gt(meta.table.updatedAt, sinceDate)
        )
      );
      let maxUpdatedAtMs = sinceMs;
      for (const r of rows) {
        if (r.updatedAt instanceof Date) {
          const ms = r.updatedAt.getTime();
          if (ms > maxUpdatedAtMs) maxUpdatedAtMs = ms;
        }
      }
      res.json({
        status: "ok",
        data: {
          items: rowsToDomain(rows),
          maxUpdatedAtMs
        },
        trace_id: crypto.randomUUID()
      });
    } catch (err) {
      console.error("GET /api/db/delta/:colName error:", err);
      sendError(res, 500, "ERR_INTERNAL", "Gagal memuat perubahan terbaru.");
    }
  });
  router.get("/domain/:domain", async (req, res) => {
    try {
      const caller = await deps.verifyBearerToken(req);
      if (!caller) {
        sendError(res, 401, "ERR_UNAUTHORIZED", "Sesi tidak valid.");
        return;
      }
      const domain = req.params.domain;
      const teacherUid = String(req.query.teacherUid || "").trim();
      const isTeacher = await deps.isAuthorizedTeacher(caller);
      if (isTeacher && req.query.scope === "teacher") {
        const tUid = teacherUid || caller.uid;
        if (domain === "submissions") {
          const rows = await db.select().from(schema_exports.submissions).where(eq(schema_exports.submissions.teacherUid, tUid));
          res.json({ status: "ok", data: rowsToDomain(rows), trace_id: crypto.randomUUID() });
          return;
        }
        if (domain === "uhAttempts") {
          const rows = await db.select().from(schema_exports.uhAttempts).where(eq(schema_exports.uhAttempts.teacherUid, tUid));
          res.json({ status: "ok", data: rowsToDomain(rows), trace_id: crypto.randomUUID() });
          return;
        }
        if (domain === "scores") {
          const rows = await db.select().from(schema_exports.assessmentScores).where(eq(schema_exports.assessmentScores.teacherUid, tUid));
          res.json({ status: "ok", data: rowsToDomain(rows), trace_id: crypto.randomUUID() });
          return;
        }
      }
      if (domain === "assessmentsAndDeadlines") {
        const shared = teacherUid ? await getOrCacheTeacherSharedData(teacherUid) : null;
        res.json({
          status: "ok",
          data: {
            assessments: (shared?.assessments || []).filter(
              (a) => a.isPublished === true && !a.deletedAtIso
            ),
            deadlines: shared?.deadlines || []
          },
          trace_id: crypto.randomUUID()
        });
        return;
      }
      if (domain === "uhQuestions") {
        const shared = teacherUid ? await getOrCacheTeacherSharedData(teacherUid) : null;
        const publishedIds = new Set(
          (shared?.assessments || []).filter((a) => a.isPublished === true && !a.deletedAtIso).map((a) => String(a.assessmentId || ""))
        );
        res.json({
          status: "ok",
          data: {
            items: (shared?.uhQuestions || []).filter(
              (q) => publishedIds.has(String(q.assessmentId || ""))
            )
          },
          trace_id: crypto.randomUUID()
        });
        return;
      }
      if (domain === "chaptersAndMaterials") {
        const shared = teacherUid ? await getOrCacheTeacherSharedData(teacherUid) : null;
        res.json({
          status: "ok",
          data: {
            chapters: (shared?.chapters || []).filter((c) => !c.deletedAtIso),
            materials: (shared?.materials || []).filter(
              (m) => m.isPublished === true && !m.deletedAtIso
            )
          },
          trace_id: crypto.randomUUID()
        });
        return;
      }
      if (domain === "ownSubmissionsAndGroups") {
        const stu = await getActiveStudentForUid(caller.uid);
        const [subRows, grpRows] = await Promise.all([
          db.select().from(schema_exports.submissions).where(
            or(
              eq(schema_exports.submissions.studentUid, caller.uid),
              ...stu ? [eq(schema_exports.submissions.studentId, stu.studentId)] : [],
              sql`${schema_exports.submissions.sharedStudentUids} @> ${JSON.stringify([caller.uid])}::jsonb`
            )
          ),
          db.select().from(schema_exports.taskGroups).where(
            stu ? or(
              sql`${schema_exports.taskGroups.memberStudentIds} @> ${JSON.stringify([stu.studentId])}::jsonb`,
              sql`${schema_exports.taskGroups.memberStudentUids} @> ${JSON.stringify([caller.uid])}::jsonb`
            ) : sql`${schema_exports.taskGroups.memberStudentUids} @> ${JSON.stringify([caller.uid])}::jsonb`
          )
        ]);
        res.json({
          status: "ok",
          data: {
            submissions: rowsToDomain(subRows),
            taskGroups: rowsToDomain(grpRows).filter(
              (g) => !teacherUid || g.teacherUid === teacherUid
            )
          },
          trace_id: crypto.randomUUID()
        });
        return;
      }
      if (domain === "ownScores") {
        const stu = await getActiveStudentForUid(caller.uid);
        const rows = await db.select().from(schema_exports.assessmentScores).where(
          and(
            stu ? or(
              eq(schema_exports.assessmentScores.studentUid, caller.uid),
              eq(schema_exports.assessmentScores.studentId, stu.studentId)
            ) : eq(schema_exports.assessmentScores.studentUid, caller.uid),
            eq(schema_exports.assessmentScores.isPublishedToStudent, true)
          )
        );
        res.json({ status: "ok", data: { items: rowsToDomain(rows) }, trace_id: crypto.randomUUID() });
        return;
      }
      if (domain === "ownUhAttempts") {
        const stu = await getActiveStudentForUid(caller.uid);
        const rows = await db.select().from(schema_exports.uhAttempts).where(
          stu ? or(
            eq(schema_exports.uhAttempts.studentUid, caller.uid),
            eq(schema_exports.uhAttempts.studentId, stu.studentId)
          ) : eq(schema_exports.uhAttempts.studentUid, caller.uid)
        );
        res.json({ status: "ok", data: { items: rowsToDomain(rows) }, trace_id: crypto.randomUUID() });
        return;
      }
      if (domain === "ownReportGrades") {
        const stu = await getActiveStudentForUid(caller.uid);
        const rows = await db.select().from(schema_exports.reportGrades).where(
          and(
            stu ? or(
              eq(schema_exports.reportGrades.studentUid, caller.uid),
              eq(schema_exports.reportGrades.studentId, stu.studentId)
            ) : eq(schema_exports.reportGrades.studentUid, caller.uid),
            eq(schema_exports.reportGrades.isPublished, true)
          )
        );
        res.json({ status: "ok", data: { items: rowsToDomain(rows) }, trace_id: crypto.randomUUID() });
        return;
      }
      if (domain === "settingsAndSemesters") {
        const shared = teacherUid ? await getOrCacheTeacherSharedData(teacherUid) : null;
        res.json({
          status: "ok",
          data: {
            settings: shared?.settings || null,
            semesters: shared?.semesters || []
          },
          trace_id: crypto.randomUUID()
        });
        return;
      }
      sendError(res, 400, "ERR_VALIDATION", `Domain tidak dikenal: ${domain}`);
    } catch (err) {
      console.error("GET /api/db/domain/:domain error:", err);
      sendError(res, 500, "ERR_INTERNAL", "Gagal memuat domain.");
    }
  });
  return router;
}

// firebase-applet-config.json
var firebase_applet_config_default = {
  projectId: "kelas-pai-online",
  appId: "1:878259690368:web:3910fd5e131956c7f67f65",
  apiKey: "AIzaSyD6cNBkT0xiuQ1OnEU7ne7ktGGPryaJQhU",
  authDomain: "kelas-pai-online.firebaseapp.com",
  firestoreDatabaseId: "ai-studio-dashboardpai-124b5edd-c6ba-4254-8099-49d7c56ad43f",
  storageBucket: "kelas-pai-online.firebasestorage.app",
  messagingSenderId: "878259690368",
  measurementId: "",
  oAuthClientId: "878259690368-8srfuj708hsv3hi292e2eq55dup9j6m0.apps.googleusercontent.com",
  recaptchaSiteKey: ""
};

// server.ts
loadLocalEnv();
var PORT = Number(process.env.PORT || 3e3);
var MAX_FILE_BYTES = 25 * 1024 * 1024;
var DRIVE_CHUNK_BYTES = 2 * 1024 * 1024;
var VAULT_DIR = path2.join("/tmp", "kelas-pai-digital-vault");
var VAULT_FILES_DIR = path2.join(VAULT_DIR, "files");
var VAULT_BACKUPS_DIR = path2.join(VAULT_DIR, "backups");
var VAULT_META_PATH = path2.join(VAULT_DIR, "vault-meta.json");
try {
  fs2.mkdirSync(VAULT_FILES_DIR, { recursive: true });
  fs2.mkdirSync(VAULT_BACKUPS_DIR, { recursive: true });
} catch (err) {
  console.warn("Folder Vault sementara tidak dapat dibuat:", err);
}
function parseServiceAccountEnv(rawEnv) {
  let text2 = String(rawEnv || "").trim();
  if (!text2) return null;
  if (text2.startsWith("'") && text2.endsWith("'") || text2.startsWith('"') && text2.endsWith('"')) {
    try {
      const unquoted = JSON.parse(text2);
      if (typeof unquoted === "string") {
        text2 = unquoted.trim();
      } else if (unquoted && typeof unquoted === "object") {
        return unquoted;
      }
    } catch {
      text2 = text2.slice(1, -1).trim();
    }
  }
  const tryParse = (candidate) => {
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed.private_key === "string") {
        parsed.private_key = parsed.private_key.replace(/\\n/g, "\n");
      }
      return parsed;
    } catch {
      return null;
    }
  };
  return tryParse(text2) || tryParse(text2.replace(/\r?\n/g, "\\n"));
}
var adminReady = false;
var hasAdminServiceAccount = false;
var adminInitPromise = null;
var adminAppInstance = null;
var getAdminAuthFn = null;
async function ensureAdminInitialized() {
  if (adminReady) return;
  if (!adminInitPromise) {
    adminInitPromise = (async () => {
      try {
        const serviceAccount = parseServiceAccountEnv(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
        const [appMod, authMod] = await Promise.all([
          import("firebase-admin/app"),
          import("firebase-admin/auth")
        ]);
        const existingApps = appMod.getApps();
        if (serviceAccount && typeof serviceAccount.client_email === "string") {
          hasAdminServiceAccount = true;
          adminAppInstance = existingApps.length > 0 ? existingApps[0] : appMod.initializeApp({
            credential: appMod.cert(serviceAccount),
            projectId: firebase_applet_config_default.projectId || (typeof serviceAccount.project_id === "string" ? serviceAccount.project_id : void 0)
          });
        } else {
          hasAdminServiceAccount = false;
          adminAppInstance = existingApps.length > 0 ? existingApps[0] : appMod.initializeApp({
            projectId: firebase_applet_config_default.projectId
          });
        }
        getAdminAuthFn = authMod.getAuth;
        adminReady = true;
      } catch (err) {
        console.warn("Firebase Admin Auth tidak tersedia, beralih ke verifikasi REST:", err);
        adminReady = false;
      }
    })();
  }
  await adminInitPromise;
}
function getAdminAuth() {
  if (!adminReady || !getAdminAuthFn || !adminAppInstance) {
    throw new Error("Firebase Admin Auth belum aktif.");
  }
  return getAdminAuthFn(adminAppInstance);
}
async function syncStudentUidIntoTaskGroupsAndSubmissions(studentId, uid) {
  if (!studentId || !uid) return;
  try {
    const groups = await db.select().from(schema_exports.taskGroups).where(sql2`${schema_exports.taskGroups.memberStudentIds} @> ${JSON.stringify([studentId])}::jsonb`);
    if (groups.length === 0) return;
    const touchedGroupIds = [];
    for (const grp of groups) {
      const existingUids = Array.isArray(grp.memberStudentUids) ? grp.memberStudentUids : [];
      if (!existingUids.includes(uid)) {
        await db.update(schema_exports.taskGroups).set({
          memberStudentUids: [...existingUids, uid],
          updatedAt: /* @__PURE__ */ new Date()
        }).where(eq2(schema_exports.taskGroups.groupId, grp.groupId));
      }
      touchedGroupIds.push(grp.groupId);
    }
    if (touchedGroupIds.length > 0) {
      const subs = await db.select().from(schema_exports.submissions).where(inArray2(schema_exports.submissions.groupId, touchedGroupIds));
      for (const sub of subs) {
        const existingShared = Array.isArray(sub.sharedStudentUids) ? sub.sharedStudentUids : [];
        if (!existingShared.includes(uid)) {
          await db.update(schema_exports.submissions).set({
            sharedStudentUids: [...existingShared, uid],
            updatedAt: /* @__PURE__ */ new Date()
          }).where(eq2(schema_exports.submissions.submissionId, sub.submissionId));
        }
      }
    }
  } catch (err) {
    console.warn("Sync student UID ke taskGroups/submissions warning:", err);
  }
}
function loadVaultState() {
  if (fs2.existsSync(VAULT_META_PATH)) {
    try {
      const loaded = JSON.parse(fs2.readFileSync(VAULT_META_PATH, "utf-8"));
      return {
        driveRefreshToken: (loaded.driveRefreshToken || process.env.GOOGLE_DRIVE_REFRESH_TOKEN || "").trim(),
        driveSessionAccessToken: (loaded.driveSessionAccessToken || "").trim(),
        driveSessionExpiresAtMs: Number(loaded.driveSessionExpiresAtMs || 0),
        driveAccountEmail: (loaded.driveAccountEmail || "").trim(),
        driveDisconnectedByAdmin: Boolean(loaded.driveDisconnectedByAdmin),
        driveFolders: loaded.driveFolders || {},
        idempotencyMap: loaded.idempotencyMap || {},
        studentAuthByNis: loaded.studentAuthByNis || {},
        classesById: loaded.classesById || {},
        uhKeysByQuestionId: loaded.uhKeysByQuestionId || {},
        filesById: loaded.filesById || {},
        lastBackupIso: loaded.lastBackupIso || "",
        teacherAuthByUid: loaded.teacherAuthByUid || {},
        vapidKeys: loaded.vapidKeys,
        pushSubscriptionsById: loaded.pushSubscriptionsById || {}
      };
    } catch {
    }
  }
  return {
    driveRefreshToken: (process.env.GOOGLE_DRIVE_REFRESH_TOKEN || "").trim(),
    driveSessionAccessToken: "",
    driveSessionExpiresAtMs: 0,
    driveAccountEmail: "",
    driveDisconnectedByAdmin: false,
    driveFolders: {},
    idempotencyMap: {},
    studentAuthByNis: {},
    classesById: {},
    uhKeysByQuestionId: {},
    filesById: {},
    lastBackupIso: "",
    teacherAuthByUid: {},
    pushSubscriptionsById: {}
  };
}
function saveVaultState(state) {
  try {
    fs2.mkdirSync(VAULT_DIR, { recursive: true });
    fs2.writeFileSync(VAULT_META_PATH, JSON.stringify(state, null, 2), "utf-8");
  } catch (err) {
    console.warn("Gagal menyimpan metadata Vault sementara:", err);
  }
}
var vaultState = loadVaultState();
function hashPasswordScrypt(password, saltHex) {
  const salt = saltHex || crypto2.randomBytes(16).toString("hex");
  const derived = crypto2.scryptSync(password, salt, 64).toString("hex");
  return { salt, hash: derived };
}
function verifyPasswordScrypt(password, salt, expectedHash) {
  const derived = crypto2.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHash, "hex");
  if (derived.length !== expectedBuf.length) return false;
  return crypto2.timingSafeEqual(derived, expectedBuf);
}
async function enforceUniformAuthTiming(startedAtMs, targetMs = 260) {
  const elapsed = Date.now() - startedAtMs;
  if (elapsed < targetMs) {
    await new Promise((resolve) => setTimeout(resolve, targetMs - elapsed));
  }
}
async function verifyFirebaseIdToken(idToken) {
  const cleanToken = String(idToken || "").trim();
  if (!cleanToken) return null;
  if (adminReady) {
    try {
      const decoded = await getAdminAuth().verifyIdToken(cleanToken);
      return {
        uid: decoded.uid,
        email: String(decoded.email || "").toLowerCase(),
        emailVerified: Boolean(decoded.email_verified)
      };
    } catch (err) {
      console.warn("Admin verifyIdToken gagal, beralih ke verifikasi REST:", err);
    }
  }
  if (!firebase_applet_config_default.apiKey) return null;
  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebase_applet_config_default.apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken: cleanToken })
      }
    );
    if (!resp.ok) return null;
    const payload = await resp.json();
    const u = payload.users?.[0];
    if (!u?.localId) return null;
    return {
      uid: u.localId,
      email: String(u.email || "").toLowerCase(),
      emailVerified: Boolean(u.emailVerified)
    };
  } catch {
    return null;
  }
}
var ALLOWED_MIME_TYPES = /* @__PURE__ */ new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "video/webm",
  "video/mp4",
  "video/quicktime",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/gzip"
]);
var EXTENSION_MIME_MAP = {
  ".pdf": "application/pdf",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".webm": "video/webm",
  ".mp4": "video/mp4",
  ".m4v": "video/mp4",
  ".mov": "video/quicktime",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".ppt": "application/vnd.ms-powerpoint",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".gz": "application/gzip"
};
function resolveCanonicalUploadMime(rawMime, originalName) {
  const lower = String(rawMime || "").split(";")[0].trim().toLowerCase();
  if (lower === "image/jpg" || lower === "image/pjpeg") return "image/jpeg";
  if (lower === "image/x-png") return "image/png";
  if (lower === "application/x-pdf" || lower === "application/acrobat") return "application/pdf";
  if (lower === "audio/webm") return "video/webm";
  if (ALLOWED_MIME_TYPES.has(lower)) return lower;
  const ext = path2.extname(originalName || "").toLowerCase();
  const byExt = EXTENSION_MIME_MAP[ext];
  if (byExt && (!lower || lower === "application/octet-stream" || lower === "binary/octet-stream" || lower === "application/zip" || lower === "application/x-zip-compressed")) {
    return byExt;
  }
  return lower;
}
function hasValidMagicBytes(buf, mimeType) {
  if (buf.length < 4) return false;
  if (mimeType === "application/pdf") {
    const headStr = buf.subarray(0, Math.min(buf.length, 1024)).toString("ascii");
    return headStr.includes("%PDF");
  }
  if (mimeType === "image/jpeg") {
    return buf[0] === 255 && buf[1] === 216 && buf[2] === 255;
  }
  if (mimeType === "image/png") {
    return buf[0] === 137 && buf[1] === 80 && buf[2] === 78 && buf[3] === 71;
  }
  if (mimeType === "image/webp") {
    return buf.length >= 12 && buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP";
  }
  if (mimeType === "video/webm") {
    return buf[0] === 26 && buf[1] === 69 && buf[2] === 223 && buf[3] === 163;
  }
  if (mimeType === "video/mp4" || mimeType === "video/quicktime") {
    return buf.length >= 8 && buf.subarray(4, 8).toString("ascii") === "ftyp";
  }
  if (mimeType.includes("openxmlformats") || mimeType === "application/zip") {
    return buf[0] === 80 && buf[1] === 75 && buf[2] === 3 && buf[3] === 4;
  }
  if (mimeType === "application/msword" || mimeType === "application/vnd.ms-powerpoint") {
    const isOle2 = buf[0] === 208 && buf[1] === 207 && buf[2] === 17 && buf[3] === 224;
    const isOoxml = buf[0] === 80 && buf[1] === 75 && buf[2] === 3 && buf[3] === 4;
    const isRtf = buf.subarray(0, 5).toString("ascii") === "{\\rtf";
    return isOle2 || isOoxml || isRtf;
  }
  if (mimeType === "application/gzip") {
    return buf[0] === 31 && buf[1] === 139;
  }
  return false;
}
var DRIVE_SECRET_KEY = "googleDriveOwner";
var driveSecretsHydrated = false;
var cachedOwnerAccessToken = null;
var verifiedDriveFolderTimestamps = /* @__PURE__ */ new Map();
var FOLDER_VERIFY_TTL_MS = 5 * 60 * 1e3;
async function persistDriveSecretsToSql() {
  try {
    const payload = {
      driveRefreshToken: vaultState.driveRefreshToken || "",
      driveSessionAccessToken: vaultState.driveSessionAccessToken || "",
      driveSessionExpiresAtMs: vaultState.driveSessionExpiresAtMs || 0,
      driveAccountEmail: vaultState.driveAccountEmail || "",
      driveDisconnectedByAdmin: Boolean(vaultState.driveDisconnectedByAdmin),
      driveFolders: vaultState.driveFolders || {},
      lastBackupIso: vaultState.lastBackupIso || ""
    };
    await db.insert(schema_exports.systemSecrets).values({
      secretKey: DRIVE_SECRET_KEY,
      payload,
      updatedAt: /* @__PURE__ */ new Date()
    }).onConflictDoUpdate({
      target: schema_exports.systemSecrets.secretKey,
      set: {
        payload,
        updatedAt: /* @__PURE__ */ new Date()
      }
    });
  } catch (err) {
    console.warn("Gagal menyimpan secret Google Drive ke Cloud SQL:", err);
  }
}
async function hydrateDriveSecretsFromSql() {
  try {
    const [row] = await db.select().from(schema_exports.systemSecrets).where(eq2(schema_exports.systemSecrets.secretKey, DRIVE_SECRET_KEY)).limit(1);
    driveSecretsHydrated = true;
    const remote = row?.payload || null;
    const remoteToken = typeof remote?.driveRefreshToken === "string" ? remote.driveRefreshToken.trim() : "";
    const remoteSessionToken = typeof remote?.driveSessionAccessToken === "string" ? remote.driveSessionAccessToken.trim() : "";
    const remoteSessionExp = Number(remote?.driveSessionExpiresAtMs || 0);
    const remoteEmail = typeof remote?.driveAccountEmail === "string" ? remote.driveAccountEmail.trim() : "";
    const remoteDisconnected = Boolean(remote?.driveDisconnectedByAdmin);
    const remoteFolders = remote?.driveFolders && typeof remote.driveFolders === "object" ? remote.driveFolders : {};
    const remoteBackup = typeof remote?.lastBackupIso === "string" ? remote.lastBackupIso : "";
    let localChanged = false;
    if (remote && "driveDisconnectedByAdmin" in remote && vaultState.driveDisconnectedByAdmin !== remoteDisconnected) {
      vaultState.driveDisconnectedByAdmin = remoteDisconnected;
      localChanged = true;
    }
    if (!vaultState.driveAccountEmail && remoteEmail) {
      vaultState.driveAccountEmail = remoteEmail;
      localChanged = true;
    }
    if (!vaultState.driveRefreshToken && remoteToken && !remoteDisconnected) {
      vaultState.driveRefreshToken = remoteToken;
      localChanged = true;
    }
    if (remoteSessionToken && !remoteDisconnected && !vaultState.driveSessionAccessToken) {
      vaultState.driveSessionAccessToken = remoteSessionToken;
      vaultState.driveSessionExpiresAtMs = remoteSessionExp;
      localChanged = true;
    }
    if (Object.keys(vaultState.driveFolders).length === 0 && Object.keys(remoteFolders).length > 0) {
      vaultState.driveFolders = remoteFolders;
      localChanged = true;
    }
    if (!vaultState.lastBackupIso && remoteBackup) {
      vaultState.lastBackupIso = remoteBackup;
      localChanged = true;
    }
    if (localChanged) {
      saveVaultState(vaultState);
    }
    const effectiveToken = (process.env.GOOGLE_DRIVE_REFRESH_TOKEN || vaultState.driveRefreshToken || "").trim();
    if (!vaultState.driveDisconnectedByAdmin && effectiveToken && remoteToken !== effectiveToken) {
      if (!vaultState.driveRefreshToken && effectiveToken) {
        vaultState.driveRefreshToken = effectiveToken;
        saveVaultState(vaultState);
      }
      await persistDriveSecretsToSql();
    }
  } catch (err) {
    driveSecretsHydrated = true;
    console.warn("Gagal memulihkan secret Google Drive dari Cloud SQL:", err);
  }
}
function invalidateDriveAuthCaches() {
  cachedOwnerAccessToken = null;
  verifiedDriveFolderTimestamps.clear();
}
function getValidSessionDriveToken() {
  if (vaultState.driveDisconnectedByAdmin) return null;
  const tok = String(vaultState.driveSessionAccessToken || "").trim();
  return tok || null;
}
async function getOwnerDriveAccessTokenWithMode(forceRefresh = false) {
  if (!vaultState.driveRefreshToken && !process.env.GOOGLE_DRIVE_REFRESH_TOKEN && !getValidSessionDriveToken() && !driveSecretsHydrated) {
    await hydrateDriveSecretsFromSql();
  }
  if (vaultState.driveDisconnectedByAdmin) {
    return { token: null, authMode: "NONE" };
  }
  const clientId = (process.env.GOOGLE_DRIVE_CLIENT_ID || "").trim();
  const clientSecret = (process.env.GOOGLE_DRIVE_CLIENT_SECRET || "").trim();
  const refreshToken = (process.env.GOOGLE_DRIVE_REFRESH_TOKEN || vaultState.driveRefreshToken || "").trim();
  if (clientId && clientSecret && refreshToken) {
    if (!forceRefresh && cachedOwnerAccessToken && cachedOwnerAccessToken.refreshTokenUsed === refreshToken && cachedOwnerAccessToken.expiresAtMs > Date.now() + 6e4) {
      return { token: cachedOwnerAccessToken.token, authMode: "REFRESH_TOKEN" };
    }
    try {
      const resp = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: clientId,
          client_secret: clientSecret,
          refresh_token: refreshToken,
          grant_type: "refresh_token"
        }),
        signal: AbortSignal.timeout(12e3)
      });
      if (resp.ok) {
        const data = await resp.json();
        if (data.access_token) {
          const ttlMs = Math.max(60, Math.min((data.expires_in || 3600) - 120, 3200)) * 1e3;
          cachedOwnerAccessToken = {
            token: data.access_token,
            expiresAtMs: Date.now() + ttlMs,
            refreshTokenUsed: refreshToken
          };
          return { token: data.access_token, authMode: "REFRESH_TOKEN" };
        }
      } else {
        const errTxt = await resp.text().catch(() => "");
        console.warn(`Refresh token Google Drive gagal (HTTP ${resp.status}):`, errTxt.slice(0, 200));
        cachedOwnerAccessToken = null;
      }
    } catch (err) {
      console.warn("Koneksi refresh token Google Drive bermasalah:", err);
    }
  }
  if (forceRefresh && !refreshToken) {
    vaultState.driveSessionAccessToken = "";
    vaultState.driveSessionExpiresAtMs = 0;
    vaultState.driveAccountEmail = "";
    saveVaultState(vaultState);
    void persistDriveSecretsToSql();
    return { token: null, authMode: "NONE" };
  }
  const sessionToken = getValidSessionDriveToken();
  if (sessionToken) {
    return { token: sessionToken, authMode: "SESSION_TOKEN" };
  }
  return { token: null, authMode: "NONE" };
}
async function getOwnerDriveAccessToken(forceRefresh = false) {
  const res = await getOwnerDriveAccessTokenWithMode(forceRefresh);
  return res.token;
}
async function ensureDriveFolder(accessToken, name, parentId) {
  const cacheKey = `${parentId || "root"}:${name}`;
  const cachedFolderId = vaultState.driveFolders[cacheKey];
  if (cachedFolderId) {
    const lastVerified = verifiedDriveFolderTimestamps.get(cacheKey) || 0;
    if (Date.now() - lastVerified < FOLDER_VERIFY_TTL_MS) {
      return cachedFolderId;
    }
    try {
      const checkRes = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(cachedFolderId)}?fields=id,trashed,parents`,
        { headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(1e4) }
      );
      if (checkRes.status === 401) {
        throw new Error("DRIVE_UNAUTHORIZED");
      }
      if (checkRes.ok) {
        const meta = await checkRes.json();
        const parentMatches = !parentId || Array.isArray(meta.parents) && meta.parents.includes(parentId);
        if (meta.id && !meta.trashed && parentMatches) {
          verifiedDriveFolderTimestamps.set(cacheKey, Date.now());
          return cachedFolderId;
        }
      }
    } catch (err) {
      if (err instanceof Error && err.message === "DRIVE_UNAUTHORIZED") throw err;
    }
    delete vaultState.driveFolders[cacheKey];
    verifiedDriveFolderTimestamps.delete(cacheKey);
    saveVaultState(vaultState);
  }
  const qParts = [
    `mimeType='application/vnd.google-apps.folder'`,
    `name='${name.replace(/'/g, "\\'")}'`,
    `trashed=false`
  ];
  if (parentId) qParts.push(`'${parentId}' in parents`);
  const searchRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(qParts.join(" and "))}&fields=files(id,name)`,
    { headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(1e4) }
  );
  if (searchRes.status === 401) throw new Error("DRIVE_UNAUTHORIZED");
  if (searchRes.ok) {
    const found = await searchRes.json();
    if (found.files && found.files.length > 0) {
      vaultState.driveFolders[cacheKey] = found.files[0].id;
      verifiedDriveFolderTimestamps.set(cacheKey, Date.now());
      saveVaultState(vaultState);
      void persistDriveSecretsToSql();
      return found.files[0].id;
    }
  }
  const createRes = await fetch("https://www.googleapis.com/drive/v3/files", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      name,
      mimeType: "application/vnd.google-apps.folder",
      ...parentId ? { parents: [parentId] } : {}
    }),
    signal: AbortSignal.timeout(1e4)
  });
  if (createRes.status === 401) throw new Error("DRIVE_UNAUTHORIZED");
  if (!createRes.ok) {
    throw new Error("Gagal menyiapkan folder di Google Drive pemilik.");
  }
  const created = await createRes.json();
  vaultState.driveFolders[cacheKey] = created.id;
  verifiedDriveFolderTimestamps.set(cacheKey, Date.now());
  saveVaultState(vaultState);
  void persistDriveSecretsToSql();
  return created.id;
}
async function ensureStructuredDriveHierarchy(accessToken) {
  const rootId = process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID || await ensureDriveFolder(accessToken, "Kelas_PAI_Digital_Data");
  const profilePhotoFolder = await ensureDriveFolder(accessToken, "00_Foto_Profil", rootId);
  const materialFolder = await ensureDriveFolder(accessToken, "01_Bahan_Ajar_dan_Artikel", rootId);
  const submissionFolder = await ensureDriveFolder(accessToken, "02_Pengumpulan_Tugas_Siswa", rootId);
  const portfolioFolder = await ensureDriveFolder(accessToken, "03_Portofolio_Tugas_Terpilih", rootId);
  const archiveFolder = await ensureDriveFolder(accessToken, "04_Arsip_Nilai_dan_Rapor_Semester", rootId);
  const backupFolder = await ensureDriveFolder(accessToken, "05_Backup_Database_Firestore", rootId);
  return {
    PROFILE_PHOTO: profilePhotoFolder,
    MATERIAL_ATTACHMENT: materialFolder,
    ARTICLE_INLINE_MEDIA: materialFolder,
    STUDENT_SUBMISSION: submissionFolder,
    PORTFOLIO: portfolioFolder,
    GRADE_EXPORT_ARCHIVE: archiveFolder,
    FIRESTORE_BACKUP: backupFolder
  };
}
async function uploadBufferToOwnerDrive(accessToken, folderId, fileName, mimeType, buffer) {
  const initRes = await fetch(
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json; charset=UTF-8",
        "X-Upload-Content-Type": mimeType,
        "X-Upload-Content-Length": String(buffer.length)
      },
      body: JSON.stringify({
        name: fileName,
        parents: [folderId]
      }),
      signal: AbortSignal.timeout(15e3)
    }
  );
  if (initRes.status === 401) {
    throw new Error("DRIVE_UNAUTHORIZED");
  }
  const uploadUrl = initRes.headers.get("location");
  if (!initRes.ok || !uploadUrl) {
    const errText = await initRes.text().catch(() => "");
    throw new Error(`Gagal memulai sesi unggah Google Drive (HTTP ${initRes.status}): ${errText.slice(0, 120)}`);
  }
  const putRes = await fetch(uploadUrl, {
    method: "PUT",
    headers: {
      "Content-Type": mimeType,
      "Content-Length": String(buffer.length)
    },
    body: new Uint8Array(buffer),
    signal: AbortSignal.timeout(45e3)
  });
  if (putRes.status === 401) {
    throw new Error("DRIVE_UNAUTHORIZED");
  }
  if (!putRes.ok) {
    const errText = await putRes.text().catch(() => "");
    throw new Error(`Gagal mengirim isi berkas ke Google Drive (HTTP ${putRes.status}): ${errText.slice(0, 120)}`);
  }
  const uploaded = await putRes.json();
  return uploaded.id;
}
var upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_BYTES }
});
function resolveSafeOAuthOrigin(rawOrigin, req) {
  const hostProto = req.get("x-forwarded-proto")?.split(",")[0]?.trim() || req.protocol || "https";
  const reqHost = req.get("x-forwarded-host")?.split(",")[0]?.trim() || req.get("host");
  const rawEnvAppUrl = (process.env.APP_URL || "").trim();
  const validEnvAppUrl = rawEnvAppUrl && !rawEnvAppUrl.includes("MY_APP_URL") && /^https?:\/\//i.test(rawEnvAppUrl) ? rawEnvAppUrl : "";
  const vercelAutoUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "";
  const fallbackOrigin = (validEnvAppUrl || (reqHost ? `${reqHost.startsWith("localhost") || reqHost.startsWith("127.0.0.1") ? "http" : hostProto}://${reqHost}` : "") || vercelAutoUrl || "http://localhost:3000").replace(/\/$/, "");
  if (!rawOrigin) return fallbackOrigin;
  try {
    const parsed = new URL(rawOrigin);
    const isLocal = parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
    const isCloudRun = parsed.protocol === "https:" && parsed.hostname.endsWith(".run.app");
    const isVercel = parsed.protocol === "https:" && parsed.hostname.endsWith(".vercel.app");
    const matchesRequestHost = Boolean(reqHost) && parsed.host === reqHost;
    const matchesAppUrl = Boolean(validEnvAppUrl) && parsed.origin === new URL(validEnvAppUrl).origin;
    if (isLocal || isCloudRun || isVercel || matchesRequestHost || matchesAppUrl) {
      return parsed.origin.replace(/\/$/, "");
    }
  } catch {
  }
  return fallbackOrigin;
}
async function exchangeDriveAuthCode(code, redirectUri) {
  const clientId = process.env.GOOGLE_DRIVE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_DRIVE_CLIENT_SECRET;
  if (!code || !clientId || !clientSecret) {
    throw new Error("Parameter otorisasi OAuth atau kredensial Drive server belum lengkap.");
  }
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code"
    }),
    signal: AbortSignal.timeout(15e3)
  });
  const tokenData = await tokenRes.json().catch(() => ({}));
  if (!tokenRes.ok || tokenData.error || !tokenData.access_token) {
    throw new Error(
      tokenData.error_description || tokenData.error || `Google menolak pertukaran kode OAuth (HTTP ${tokenRes.status}).`
    );
  }
  if (tokenData.refresh_token) {
    vaultState.driveRefreshToken = tokenData.refresh_token;
    saveVaultState(vaultState);
    await persistDriveSecretsToSql();
  }
  invalidateDriveAuthCaches();
  const activeRefresh = process.env.GOOGLE_DRIVE_REFRESH_TOKEN || vaultState.driveRefreshToken;
  if (activeRefresh) {
    const ttlMs = Math.max(60, Math.min((tokenData.expires_in || 3600) - 120, 3200)) * 1e3;
    cachedOwnerAccessToken = {
      token: tokenData.access_token,
      expiresAtMs: Date.now() + ttlMs,
      refreshTokenUsed: activeRefresh
    };
  }
  await ensureStructuredDriveHierarchy(tokenData.access_token);
}
function createExpressAppSync() {
  const app = express2();
  app.set("trust proxy", 1);
  app.use(express2.json({ limit: "15mb" }));
  let initialHydrationPromise = null;
  app.use((req, _res, next) => {
    if (driveSecretsHydrated || !req.path.startsWith("/api") && !req.path.startsWith("/auth/callback")) {
      next();
      return;
    }
    if (!initialHydrationPromise) {
      initialHydrationPromise = Promise.race([
        ensureAdminInitialized().then(() => hydrateDriveSecretsFromSql()).catch((err) => {
          driveSecretsHydrated = true;
          console.warn("Pemulihan secret Drive awal melewati fallback lokal:", err);
        }),
        new Promise((resolve) => setTimeout(resolve, 4e3))
      ]);
    }
    void initialHydrationPromise.finally(() => next());
  });
  const verifyBearerCaller = async (req) => {
    const authHeader = req.headers.authorization || "";
    const bearerToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    const bodyToken = typeof req.body?.idToken === "string" ? String(req.body.idToken) : "";
    const rawToken = bearerToken || bodyToken;
    if (!rawToken) return null;
    return verifyFirebaseIdToken(rawToken);
  };
  const isCallerAuthorizedTeacher = async (caller) => {
    if (!caller || !caller.emailVerified) return false;
    const emailLower = caller.email.toLowerCase();
    if (emailLower === "donimursyad90@gmail.com" || emailLower === "selancarjaya90@gmail.com") {
      return true;
    }
    try {
      const [adm] = await db.select({ uid: schema_exports.admins.uid }).from(schema_exports.admins).where(eq2(schema_exports.admins.uid, caller.uid)).limit(1);
      if (adm) return true;
      const [tchByUid] = await db.select({
        teacherId: schema_exports.teachers.teacherId,
        uid: schema_exports.teachers.uid,
        email: schema_exports.teachers.email,
        fullName: schema_exports.teachers.fullName,
        status: schema_exports.teachers.status
      }).from(schema_exports.teachers).where(and2(eq2(schema_exports.teachers.uid, caller.uid), eq2(schema_exports.teachers.status, "ACTIVE"))).limit(1);
      if (tchByUid) {
        vaultState.teacherAuthByUid = vaultState.teacherAuthByUid || {};
        vaultState.teacherAuthByUid[caller.uid] = {
          uid: tchByUid.uid,
          email: String(tchByUid.email || emailLower).toLowerCase(),
          status: tchByUid.status
        };
        return true;
      }
      const [tchByEmail] = await db.select({
        teacherId: schema_exports.teachers.teacherId,
        uid: schema_exports.teachers.uid,
        email: schema_exports.teachers.email,
        fullName: schema_exports.teachers.fullName,
        status: schema_exports.teachers.status
      }).from(schema_exports.teachers).where(
        and2(
          sql2`lower(${schema_exports.teachers.email}) = ${emailLower}`,
          eq2(schema_exports.teachers.status, "ACTIVE")
        )
      ).limit(1);
      if (tchByEmail) {
        if (tchByEmail.uid !== caller.uid) {
          await db.update(schema_exports.teachers).set({ uid: caller.uid, updatedAt: /* @__PURE__ */ new Date() }).where(eq2(schema_exports.teachers.teacherId, tchByEmail.teacherId));
          await db.insert(schema_exports.teacherPublicProfiles).values({
            teacherUid: caller.uid,
            fullName: tchByEmail.fullName || "Guru PAI"
          }).onConflictDoNothing({ target: schema_exports.teacherPublicProfiles.teacherUid });
        }
        vaultState.teacherAuthByUid = vaultState.teacherAuthByUid || {};
        vaultState.teacherAuthByUid[caller.uid] = {
          uid: caller.uid,
          email: String(tchByEmail.email || emailLower).toLowerCase(),
          status: tchByEmail.status
        };
        return true;
      }
      if (vaultState.teacherAuthByUid?.[caller.uid]) {
        delete vaultState.teacherAuthByUid[caller.uid];
      }
      return false;
    } catch (err) {
      console.warn("isCallerAuthorizedTeacher SQL fallback:", err);
      const cachedTeacher = vaultState.teacherAuthByUid?.[caller.uid];
      if (cachedTeacher && cachedTeacher.status === "ACTIVE" && cachedTeacher.email === emailLower) {
        return true;
      }
    }
    return false;
  };
  const verifyAuthorizedTeacher = async (req) => {
    const verified = await verifyBearerCaller(req);
    if (!verified || !verified.emailVerified) return null;
    const ok = await isCallerAuthorizedTeacher(verified);
    return ok ? { uid: verified.uid, email: verified.email.toLowerCase() } : null;
  };
  app.get("/api/system/status", async (req, res) => {
    const { token: driveToken, authMode: driveAuthMode } = await getOwnerDriveAccessTokenWithMode();
    const activeFiles = Object.values(vaultState.filesById).filter((f) => f.status === "ACTIVE");
    const totalVaultBytes = activeFiles.reduce((acc, item) => acc + item.sizeBytes, 0);
    const origin = resolveSafeOAuthOrigin(req.query.origin, req);
    let sqlReachable = false;
    let sqlErrorCode = null;
    try {
      await Promise.race([
        db.execute(sql2`SELECT 1`),
        new Promise((_, reject) => setTimeout(() => reject(new Error("TIMEOUT")), 2500))
      ]);
      sqlReachable = true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      sqlErrorCode = msg.slice(0, 80);
    }
    const databaseEngine = (process.env.DATABASE_URL || "").trim() ? "NEON_POSTGRESQL" : "CLOUD_SQL_POSTGRESQL";
    const neonObjectStorageActive = isNeonStorageConfigured();
    const neonRealtimeActive = isNeonRealtimeConfigured();
    res.json({
      status: "ok",
      data: {
        timezone: "Asia/Jakarta",
        serverTimeIso: (/* @__PURE__ */ new Date()).toISOString(),
        firebaseProjectId: firebase_applet_config_default.projectId,
        firebaseAdminConfigured: adminReady,
        databaseEngine,
        neonDatabaseName: getNeonDatabaseName(),
        sqlReachable,
        sqlErrorCode,
        firestoreAdminReachable: sqlReachable,
        firestoreAdminErrorCode: sqlErrorCode,
        driveConnected: Boolean(driveToken),
        driveAuthMode,
        driveAccountEmail: vaultState.driveAccountEmail || "",
        driveOauthClientConfigured: Boolean(
          (process.env.GOOGLE_DRIVE_CLIENT_ID || "").trim() && (process.env.GOOGLE_DRIVE_CLIENT_SECRET || "").trim()
        ),
        driveOauthRedirectUri: `${origin}/auth/callback`,
        storageMode: driveToken ? "GOOGLE_DRIVE_OWNER" : neonObjectStorageActive ? "NEON_OBJECT_STORAGE" : "SERVER_ENCRYPTED_VAULT",
        neonObjectStorageConfigured: neonObjectStorageActive,
        neonObjectStorageBucket: neonObjectStorageActive ? NEON_STORAGE_BUCKET : null,
        neonRealtimeConfigured: neonRealtimeActive,
        activeFileCount: activeFiles.length,
        totalStoredBytes: totalVaultBytes,
        lastBackupIso: vaultState.lastBackupIso || null
      },
      trace_id: crypto2.randomUUID()
    });
  });
  app.get("/api/drive/oauth-url", (req, res) => {
    const clientId = (process.env.GOOGLE_DRIVE_CLIENT_ID || "").trim();
    const origin = resolveSafeOAuthOrigin(req.query.origin, req);
    const redirectUri = `${origin}/auth/callback`;
    if (!clientId) {
      res.status(400).json({
        status: "error",
        code: "ERR_VALIDATION",
        message: "GOOGLE_DRIVE_CLIENT_ID belum diisi di Environment Variables. Silakan isi terlebih dahulu sesuai panduan di Pengaturan.",
        redirectUri,
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    const statePayload = Buffer.from(
      JSON.stringify({ origin, nonce: crypto2.randomBytes(8).toString("hex") }),
      "utf-8"
    ).toString("base64url");
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: "https://www.googleapis.com/auth/drive.file",
      access_type: "offline",
      include_granted_scopes: "true",
      prompt: "consent",
      state: statePayload
    });
    res.json({
      status: "ok",
      data: {
        url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
        redirectUri
      },
      trace_id: crypto2.randomUUID()
    });
  });
  const oauthCallbackHandler = async (req, res) => {
    const oauthError = req.query.error;
    const code = req.query.code;
    const stateParam = req.query.state;
    let originFromState;
    if (stateParam) {
      try {
        const decoded = JSON.parse(
          Buffer.from(stateParam, "base64url").toString("utf-8")
        );
        originFromState = decoded.origin;
      } catch {
      }
    }
    const resolvedOrigin = resolveSafeOAuthOrigin(originFromState, req);
    const redirectUri = `${resolvedOrigin}/auth/callback`;
    const renderPopupResultPage = (ok, title, detail) => {
      const safeTitle = title.replace(/</g, "&lt;").replace(/>/g, "&gt;");
      const safeDetail = detail.replace(/</g, "&lt;").replace(/>/g, "&gt;");
      const payload = ok ? JSON.stringify({ type: "OAUTH_AUTH_SUCCESS", provider: "google_drive" }) : JSON.stringify({ type: "OAUTH_AUTH_ERROR", provider: "google_drive", message: detail });
      res.status(ok ? 200 : 400).send(`<!doctype html>
<html lang="id">
  <body style="font-family:sans-serif;padding:24px;background:#f4efdf;color:#14274e;">
    <h3>${safeTitle}</h3>
    <p>${safeDetail}</p>
    <script>
      if (window.opener) {
        try { window.opener.postMessage(${payload}, '*'); } catch (e) {}
        setTimeout(function () { window.close(); }, ${ok ? 450 : 1800});
      }
    </script>
  </body>
</html>`);
    };
    if (oauthError) {
      renderPopupResultPage(
        false,
        "Otorisasi Google Drive Dibatalkan",
        `Google mengembalikan status: ${oauthError}`
      );
      return;
    }
    if (!code) {
      renderPopupResultPage(
        false,
        "Parameter Otorisasi Tidak Lengkap",
        "Kode otorisasi Google Drive tidak diterima."
      );
      return;
    }
    try {
      await exchangeDriveAuthCode(code, redirectUri);
      renderPopupResultPage(
        true,
        "Google Drive Pemilik Berhasil Terhubung",
        "Folder struktur Kelas PAI Digital telah disiapkan. Jendela ini akan tertutup otomatis."
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gagal menukar kode OAuth Google Drive.";
      console.error("OAuth callback Google Drive gagal:", msg);
      renderPopupResultPage(false, "Gagal Menghubungkan Google Drive", msg);
    }
  };
  app.get(["/auth/callback", "/auth/callback/"], oauthCallbackHandler);
  app.post("/api/drive/exchange-code", async (req, res) => {
    const { code, origin, state } = req.body;
    let originFromState;
    if (state) {
      try {
        const decoded = JSON.parse(Buffer.from(state, "base64url").toString("utf-8"));
        originFromState = decoded.origin;
      } catch {
      }
    }
    const resolvedOrigin = resolveSafeOAuthOrigin(originFromState || origin, req);
    const redirectUri = `${resolvedOrigin}/auth/callback`;
    if (!code) {
      res.status(400).json({
        status: "error",
        code: "ERR_VALIDATION",
        message: "Kode otorisasi Google Drive wajib dikirim.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    try {
      await exchangeDriveAuthCode(code, redirectUri);
      res.json({
        status: "ok",
        data: { connected: true },
        trace_id: crypto2.randomUUID()
      });
    } catch (err) {
      res.status(400).json({
        status: "error",
        code: "ERR_OAUTH_EXCHANGE",
        message: err instanceof Error ? err.message : "Gagal menukar kode otorisasi Google Drive.",
        trace_id: crypto2.randomUUID()
      });
    }
  });
  app.post("/api/drive/connect-session-token", async (req, res) => {
    const teacher = await verifyAuthorizedTeacher(req);
    if (!teacher) {
      res.status(401).json({
        status: "error",
        code: "ERR_UNAUTHORIZED",
        message: "Hanya Guru PAI / Pemilik aktif yang dapat menghubungkan Google Drive.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    const { accessToken, expiresInSeconds } = req.body;
    const cleanToken = String(accessToken || "").trim();
    if (!cleanToken) {
      res.status(400).json({
        status: "error",
        code: "ERR_VALIDATION",
        message: "Token akses Google Drive tidak ditemukan.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    try {
      const aboutRes = await fetch(
        "https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)",
        {
          headers: { Authorization: `Bearer ${cleanToken}` },
          signal: AbortSignal.timeout(1e4)
        }
      );
      if (!aboutRes.ok) {
        const errText = await aboutRes.text().catch(() => "");
        res.status(400).json({
          status: "error",
          code: "ERR_DRIVE_TOKEN_INVALID",
          message: `Google Drive menolak izin akses (HTTP ${aboutRes.status}): ${errText.slice(0, 120)}`,
          trace_id: crypto2.randomUUID()
        });
        return;
      }
      const aboutJson = await aboutRes.json();
      invalidateDriveAuthCaches();
      await ensureStructuredDriveHierarchy(cleanToken);
      const resolvedEmail = aboutJson.user?.emailAddress || teacher.email || "";
      vaultState.driveDisconnectedByAdmin = false;
      vaultState.driveSessionAccessToken = cleanToken;
      vaultState.driveSessionExpiresAtMs = 0;
      vaultState.driveAccountEmail = resolvedEmail;
      saveVaultState(vaultState);
      await persistDriveSecretsToSql();
      res.json({
        status: "ok",
        data: {
          connected: true,
          authMode: "SESSION_TOKEN",
          driveEmail: resolvedEmail
        },
        trace_id: crypto2.randomUUID()
      });
    } catch (err) {
      res.status(500).json({
        status: "error",
        code: "ERR_DRIVE_SETUP",
        message: err instanceof Error ? err.message : "Gagal menyiapkan folder Google Drive.",
        trace_id: crypto2.randomUUID()
      });
    }
  });
  app.post("/api/drive/connect", async (req, res) => {
    const teacher = await verifyAuthorizedTeacher(req);
    if (!teacher) {
      res.status(401).json({
        status: "error",
        code: "ERR_UNAUTHORIZED",
        message: "Hanya Guru PAI / Pemilik aktif yang dapat menghubungkan Google Drive.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    const clientId = (process.env.GOOGLE_DRIVE_CLIENT_ID || "").trim();
    const clientSecret = (process.env.GOOGLE_DRIVE_CLIENT_SECRET || "").trim();
    const refreshToken = (process.env.GOOGLE_DRIVE_REFRESH_TOKEN || vaultState.driveRefreshToken || "").trim();
    if (clientId && clientSecret && refreshToken) {
      vaultState.driveDisconnectedByAdmin = false;
      invalidateDriveAuthCaches();
      const { token, authMode } = await getOwnerDriveAccessTokenWithMode(true);
      if (token) {
        try {
          await ensureStructuredDriveHierarchy(token);
        } catch {
        }
        saveVaultState(vaultState);
        await persistDriveSecretsToSql();
        res.json({
          status: "ok",
          data: {
            connected: true,
            needsPopup: false,
            authMode,
            driveEmail: vaultState.driveAccountEmail || teacher.email || ""
          },
          trace_id: crypto2.randomUUID()
        });
        return;
      }
    }
    res.json({
      status: "ok",
      data: {
        connected: false,
        needsPopup: true
      },
      trace_id: crypto2.randomUUID()
    });
  });
  app.post("/api/drive/disconnect", async (req, res) => {
    const teacher = await verifyAuthorizedTeacher(req);
    if (!teacher) {
      res.status(401).json({
        status: "error",
        code: "ERR_UNAUTHORIZED",
        message: "Hanya Guru PAI / Pemilik aktif yang dapat memutuskan sambungan Google Drive.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    invalidateDriveAuthCaches();
    vaultState.driveDisconnectedByAdmin = true;
    vaultState.driveSessionAccessToken = "";
    vaultState.driveSessionExpiresAtMs = 0;
    vaultState.driveAccountEmail = "";
    saveVaultState(vaultState);
    await persistDriveSecretsToSql();
    res.json({
      status: "ok",
      data: { connected: false },
      trace_id: crypto2.randomUUID()
    });
  });
  app.post("/api/docs/import-public", async (req, res) => {
    const { docUrlOrId } = req.body;
    const raw = String(docUrlOrId || "").trim();
    const match = raw.match(/docs\.google\.com\/document\/d\/([a-zA-Z0-9_-]+)/);
    const docId = match?.[1] || (/^[a-zA-Z0-9_-]{20,120}$/.test(raw) ? raw : "");
    if (!docId || !/^[a-zA-Z0-9_-]{15,120}$/.test(docId)) {
      res.status(400).json({
        status: "error",
        code: "ERR_VALIDATION",
        message: "Tautan atau ID Google Docs tidak valid.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    const exportUrl = `https://docs.google.com/document/d/${encodeURIComponent(docId)}/export?format=html`;
    try {
      const docRes = await fetch(exportUrl, {
        method: "GET",
        redirect: "follow",
        headers: { Accept: "text/html" },
        signal: AbortSignal.timeout(15e3)
      });
      const htmlText = await docRes.text();
      if (docRes.status === 401 || docRes.status === 403 || docRes.url.includes("accounts.google.com") || htmlText.includes("ServiceLogin")) {
        res.status(403).json({
          status: "error",
          code: "ERR_DOC_PRIVATE",
          message: 'Dokumen Google Docs ini masih bersifat Pribadi ("Dibatasi"). Klik "Hubungkan Google Docs" untuk membukanya, ATAU ubah setelan Bagikan dokumen di Google Docs menjadi "Siapa saja yang memiliki link (Pelihat)".',
          trace_id: crypto2.randomUUID()
        });
        return;
      }
      if (!docRes.ok) {
        res.status(docRes.status).json({
          status: "error",
          code: "ERR_DOC_FETCH",
          message: `Gagal memuat dokumen Google Docs (HTTP ${docRes.status}).`,
          trace_id: crypto2.randomUUID()
        });
        return;
      }
      const titleMatch = htmlText.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      const rawTitle = (titleMatch?.[1] || "Materi Google Docs").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s*-\s*Google\s+(Docs|Dokumen)\s*$/i, "").trim();
      const bodyMatch = htmlText.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
      const bodyHtml = (bodyMatch?.[1] || htmlText).replace(/<script[\s\S]*?<\/script>/gi, "").replace(/<style[\s\S]*?<\/style>/gi, "");
      res.json({
        status: "ok",
        data: {
          documentId: docId,
          title: rawTitle || "Materi Google Docs",
          editUrl: `https://docs.google.com/document/d/${encodeURIComponent(docId)}/edit`,
          viewUrl: `https://docs.google.com/document/d/${encodeURIComponent(docId)}/preview`,
          html: bodyHtml
        },
        trace_id: crypto2.randomUUID()
      });
    } catch (err) {
      res.status(502).json({
        status: "error",
        code: "ERR_DOC_NETWORK",
        message: err instanceof Error ? err.message : "Gagal menghubungi server Google Docs.",
        trace_id: crypto2.randomUUID()
      });
    }
  });
  app.post("/api/auth/sync-roster", async (req, res) => {
    const teacher = await verifyAuthorizedTeacher(req);
    if (!teacher) {
      res.status(401).json({
        status: "error",
        code: "ERR_UNAUTHORIZED",
        message: "Autentikasi Guru / Pemilik diperlukan untuk menyinkronkan data kelas & siswa.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    const { students: students2, classes: classes2, teachers: teachers2, isSeedFallback } = req.body;
    if (!Array.isArray(students2)) {
      res.status(400).json({
        status: "error",
        code: "ERR_VALIDATION",
        message: "Daftar siswa tidak valid.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    if (Array.isArray(teachers2)) {
      const nextTeachers = {};
      for (const t of teachers2) {
        if (t?.uid && t?.email) {
          nextTeachers[t.uid] = {
            uid: t.uid,
            email: t.email.trim().toLowerCase(),
            status: t.status || "ACTIVE"
          };
        }
      }
      vaultState.teacherAuthByUid = {
        ...vaultState.teacherAuthByUid || {},
        ...nextTeachers
      };
    }
    const isSeedClassId = (id) => id === "cls_xe1" || id === "cls_xifm21" || id === "cls_xiif1";
    const isSeedStudentId = (id) => /^stu_1[01]0\d$/.test(id);
    const hasRealExistingClasses = Object.keys(vaultState.classesById || {}).some(
      (id) => !isSeedClassId(id)
    );
    const hasRealExistingStudents = Object.values(vaultState.studentAuthByNis || {}).some(
      (rec) => !isSeedStudentId(rec.studentId)
    );
    if (isSeedFallback && (hasRealExistingClasses || hasRealExistingStudents)) {
      res.json({
        status: "ok",
        data: { syncedCount: 0, skippedSeedBecauseRealDataExists: true },
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    const incomingHasRealClasses = (classes2 || []).some(
      (cls) => cls?.classId && !isSeedClassId(cls.classId) && !cls.deletedAtIso
    );
    const incomingHasRealStudents = students2.some(
      (s) => s?.studentId && !isSeedStudentId(s.studentId)
    );
    const classAccessMap = /* @__PURE__ */ new Map();
    const nextClassesById = {
      ...vaultState.classesById || {}
    };
    if (!isSeedFallback && incomingHasRealClasses) {
      for (const existingCid of Object.keys(nextClassesById)) {
        if (isSeedClassId(existingCid)) {
          delete nextClassesById[existingCid];
        }
      }
    }
    (classes2 || []).forEach((cls) => {
      if (!cls?.classId) return;
      classAccessMap.set(cls.classId, Boolean(cls.accessOpened));
      if (cls.deletedAtIso) {
        delete nextClassesById[cls.classId];
        return;
      }
      if (isSeedFallback && nextClassesById[cls.classId]) {
        return;
      }
      if (cls.className) {
        nextClassesById[cls.classId] = {
          classId: cls.classId,
          className: String(cls.className),
          gradeLevel: cls.gradeLevel || "X",
          accessOpened: Boolean(cls.accessOpened)
        };
      }
    });
    vaultState.classesById = nextClassesById;
    if (!isSeedFallback && incomingHasRealStudents) {
      for (const [nisKey, rec] of Object.entries(vaultState.studentAuthByNis)) {
        if (isSeedStudentId(rec.studentId)) {
          delete vaultState.studentAuthByNis[nisKey];
        }
      }
    }
    for (const s of students2) {
      const existing = vaultState.studentAuthByNis[s.nis];
      if (isSeedFallback && existing) {
        continue;
      }
      const linkedUid = s.isActivated ? s.studentUid || existing?.studentUid : void 0;
      const rawEmail = (s.googleEmail || (s.isActivated ? existing?.googleEmail : void 0) || "").trim().toLowerCase();
      const linkedEmail = rawEmail || void 0;
      const hasActivation = Boolean(
        s.isActivated && (linkedUid || existing?.passwordHash)
      );
      vaultState.studentAuthByNis[s.nis] = {
        nis: s.nis,
        nisn: String(s.nisn).padStart(10, "0"),
        studentId: s.studentId,
        studentUid: linkedUid,
        googleEmail: linkedEmail,
        fullName: s.fullName,
        classId: s.activeClassId || "",
        className: s.activeClassName || "",
        gradeLevel: s.activeGradeLevel || "X",
        accessOpened: s.activeClassId ? classAccessMap.get(s.activeClassId) ?? true : true,
        status: s.status,
        isActivated: hasActivation,
        passwordSalt: hasActivation ? existing?.passwordSalt : void 0,
        passwordHash: hasActivation ? existing?.passwordHash : void 0,
        failedAttempts: existing?.failedAttempts || 0,
        lockedUntilMs: existing?.lockedUntilMs || 0,
        sessionVersion: s.status !== "AKTIF" ? (existing?.sessionVersion || 1) + 1 : existing?.sessionVersion || 1
      };
    }
    saveVaultState(vaultState);
    cachedAdminUnclaimedOptions = null;
    res.json({
      status: "ok",
      data: { syncedCount: students2.length },
      trace_id: crypto2.randomUUID()
    });
  });
  app.post("/api/auth/activate", async (req, res) => {
    const startedAt = Date.now();
    const { nis, nisn, newPassword } = req.body;
    const cleanNis = String(nis || "").trim();
    const cleanNisn = String(nisn || "").trim().padStart(10, "0");
    const cleanPass = String(newPassword || "");
    if (!cleanNis || !cleanNisn || cleanPass.length < 6) {
      await enforceUniformAuthTiming(startedAt);
      res.status(400).json({
        status: "error",
        code: "ERR_VALIDATION",
        message: "NIS, NISN (10 digit), dan kata sandi baru (minimal 6 karakter) wajib diisi.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    const record = vaultState.studentAuthByNis[cleanNis];
    if (!record) {
      await enforceUniformAuthTiming(startedAt);
      res.status(400).json({
        status: "error",
        code: "ERR_ACTIVATION_MISMATCH",
        message: "Kombinasi NIS dan NISN tidak cocok atau belum terdaftar pada kelas aktif.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    if (record.lockedUntilMs > Date.now()) {
      const mins = Math.ceil((record.lockedUntilMs - Date.now()) / 6e4);
      await enforceUniformAuthTiming(startedAt);
      res.status(429).json({
        status: "error",
        code: "ERR_ACCOUNT_LOCKED",
        message: `Terlalu banyak percobaan gagal. Silakan coba kembali dalam ${mins} menit.`,
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    if (record.status !== "AKTIF") {
      await enforceUniformAuthTiming(startedAt);
      res.status(403).json({
        status: "error",
        code: "ERR_ACCOUNT_INACTIVE",
        message: "Akun siswa berstatus tidak aktif (pindah atau lulus).",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    if (!record.accessOpened) {
      await enforceUniformAuthTiming(startedAt);
      res.status(403).json({
        status: "error",
        code: "ERR_CLASS_CLOSED",
        message: "Akses aktivasi untuk kelas Anda belum dibuka oleh Guru PAI.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    if (record.isActivated && record.passwordHash) {
      await enforceUniformAuthTiming(startedAt);
      res.status(409).json({
        status: "error",
        code: "ERR_ALREADY_ACTIVATED",
        message: "Akun ini sudah aktif. Silakan masuk, atau minta Guru mereset akun bila lupa kata sandi.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    if (record.nisn !== cleanNisn) {
      record.failedAttempts += 1;
      if (record.failedAttempts >= 5) {
        record.lockedUntilMs = Date.now() + 15 * 60 * 1e3;
      }
      saveVaultState(vaultState);
      await enforceUniformAuthTiming(startedAt);
      res.status(400).json({
        status: "error",
        code: "ERR_ACTIVATION_MISMATCH",
        message: "Kombinasi NIS dan NISN tidak cocok atau belum terdaftar pada kelas aktif.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    const { salt, hash } = hashPasswordScrypt(cleanPass);
    record.passwordSalt = salt;
    record.passwordHash = hash;
    record.isActivated = true;
    record.failedAttempts = 0;
    record.lockedUntilMs = 0;
    saveVaultState(vaultState);
    let customToken = null;
    const internalEmail = `${record.studentId}@siswa.kelaspai.local`;
    if (adminReady && hasAdminServiceAccount) {
      try {
        const adminAuth = getAdminAuth();
        try {
          await adminAuth.updateUser(record.studentId, {
            email: internalEmail,
            password: cleanPass,
            displayName: record.fullName,
            emailVerified: true,
            disabled: false
          });
        } catch {
          await adminAuth.createUser({
            uid: record.studentId,
            email: internalEmail,
            password: cleanPass,
            displayName: record.fullName,
            emailVerified: true
          });
        }
        customToken = await adminAuth.createCustomToken(record.studentId, {
          role: "SISWA",
          studentId: record.studentId
        });
      } catch (e) {
        console.warn("Admin Auth createUser fallback:", e);
      }
    }
    await enforceUniformAuthTiming(startedAt);
    res.json({
      status: "ok",
      data: {
        studentId: record.studentId,
        nis: record.nis,
        fullName: record.fullName,
        classId: record.classId,
        className: record.className,
        gradeLevel: record.gradeLevel,
        customToken
      },
      trace_id: crypto2.randomUUID()
    });
  });
  app.post("/api/auth/google-student-lookup", async (req, res) => {
    const { idToken } = req.body;
    const verified = await verifyFirebaseIdToken(String(idToken || ""));
    if (!verified) {
      res.status(401).json({
        status: "error",
        code: "ERR_UNAUTHORIZED",
        message: "Sesi Google tidak valid. Silakan masuk ulang menggunakan akun Google.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    const isSeedStudentId = (id) => /^stu_1[01]0\d$/.test(id);
    const emailLower = verified.email.toLowerCase();
    let matched = Object.values(vaultState.studentAuthByNis).find((rec) => {
      if (isSeedStudentId(rec.studentId)) return false;
      if (rec.isActivated) {
        return rec.studentUid === verified.uid || Boolean(emailLower) && rec.googleEmail?.toLowerCase() === emailLower;
      }
      return verified.emailVerified && Boolean(emailLower) && !rec.studentUid && rec.googleEmail?.toLowerCase() === emailLower;
    });
    if (!matched) {
      try {
        const byUidRows = await db.select().from(schema_exports.students).where(eq2(schema_exports.students.studentUid, verified.uid)).limit(5);
        let matchedRow = byUidRows.find((r) => !r.deletedAtIso);
        if (!matchedRow && emailLower && verified.emailVerified) {
          const byEmailRows = await db.select().from(schema_exports.students).where(sql2`lower(${schema_exports.students.googleEmail}) = ${emailLower}`).limit(5);
          matchedRow = byEmailRows.find(
            (r) => !r.deletedAtIso && (Boolean(r.isActivated) || !String(r.studentUid || "").trim())
          );
        }
        if (matchedRow) {
          let accessOpened = true;
          if (matchedRow.activeClassId) {
            const [clsRow] = await db.select({ accessOpened: schema_exports.classes.accessOpened }).from(schema_exports.classes).where(eq2(schema_exports.classes.classId, matchedRow.activeClassId)).limit(1);
            if (clsRow) {
              accessOpened = Boolean(clsRow.accessOpened ?? true);
            }
          }
          matched = {
            nis: String(matchedRow.nis || ""),
            nisn: String(matchedRow.nisn || ""),
            studentId: String(matchedRow.studentId),
            studentUid: matchedRow.studentUid ? String(matchedRow.studentUid) : void 0,
            googleEmail: String(matchedRow.googleEmail || emailLower),
            fullName: String(matchedRow.fullName || ""),
            classId: String(matchedRow.activeClassId || ""),
            className: String(matchedRow.activeClassName || ""),
            gradeLevel: matchedRow.activeGradeLevel || "X",
            accessOpened,
            status: matchedRow.status || "AKTIF",
            isActivated: Boolean(matchedRow.isActivated),
            failedAttempts: 0,
            lockedUntilMs: 0,
            sessionVersion: 1
          };
          if (matched.nis) {
            vaultState.studentAuthByNis[matched.nis] = matched;
            saveVaultState(vaultState);
          }
        }
      } catch (err) {
        console.warn("SQL google-student-lookup fallback warning:", err);
      }
    }
    if (!matched) {
      res.json({
        status: "ok",
        data: { linked: false, uid: verified.uid, email: emailLower },
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    if (matched.status !== "AKTIF") {
      res.status(403).json({
        status: "error",
        code: "ERR_ACCOUNT_INACTIVE",
        message: "Akun siswa ini sudah dinonaktifkan (status pindah atau lulus).",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    if (!matched.isActivated && !matched.accessOpened) {
      res.status(403).json({
        status: "error",
        code: "ERR_CLASS_CLOSED",
        message: "Akses masuk untuk kelas Anda belum dibuka oleh Guru PAI.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    const needsClaimInFirestore = !matched.isActivated || !matched.studentUid;
    if (needsClaimInFirestore) {
      try {
        await db.update(schema_exports.students).set({
          studentUid: verified.uid,
          googleEmail: emailLower || matched.googleEmail || "",
          isActivated: true,
          updatedAt: /* @__PURE__ */ new Date()
        }).where(eq2(schema_exports.students.studentId, matched.studentId));
        await db.update(schema_exports.classEnrollments).set({ studentUid: verified.uid, updatedAt: /* @__PURE__ */ new Date() }).where(eq2(schema_exports.classEnrollments.studentId, matched.studentId));
        await db.update(schema_exports.studentActivationRoster).set({ isClaimed: true, claimedByUid: verified.uid, updatedAt: /* @__PURE__ */ new Date() }).where(eq2(schema_exports.studentActivationRoster.studentId, matched.studentId));
        await syncStudentUidIntoTaskGroupsAndSubmissions(matched.studentId, verified.uid);
        matched.isActivated = true;
        matched.studentUid = verified.uid;
        matched.googleEmail = emailLower || matched.googleEmail;
        if (matched.nis) {
          vaultState.studentAuthByNis[matched.nis] = matched;
          saveVaultState(vaultState);
        }
        cachedAdminUnclaimedOptions = null;
      } catch (err) {
        console.warn("Pre-linked student claim SQL warning:", err);
      }
    }
    res.json({
      status: "ok",
      data: {
        linked: true,
        needsClaimInFirestore,
        student: {
          studentId: matched.studentId,
          studentUid: verified.uid,
          googleEmail: emailLower || matched.googleEmail,
          nis: matched.nis,
          fullName: matched.fullName,
          classId: matched.classId,
          className: matched.className,
          gradeLevel: matched.gradeLevel
        }
      },
      trace_id: crypto2.randomUUID()
    });
  });
  app.post("/api/auth/verify-student-identity", async (req, res) => {
    const startedAt = Date.now();
    const { nis, nisn } = req.body;
    const cleanNis = String(nis || "").trim();
    const cleanNisn = String(nisn || "").trim().padStart(10, "0");
    if (!cleanNis || cleanNisn.replace(/\D/g, "").length !== 10) {
      await enforceUniformAuthTiming(startedAt);
      res.status(400).json({
        status: "error",
        code: "ERR_VALIDATION",
        message: "NIS dan 10 digit NISN wajib diisi.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    let record = vaultState.studentAuthByNis[cleanNis];
    if (!record) {
      try {
        const [stuRow] = await db.select().from(schema_exports.students).where(and2(eq2(schema_exports.students.nis, cleanNis), sql2`${schema_exports.students.deletedAtIso} IS NULL`)).limit(1);
        if (stuRow) {
          let accessOpened = true;
          if (stuRow.activeClassId) {
            const [clsRow] = await db.select({ accessOpened: schema_exports.classes.accessOpened }).from(schema_exports.classes).where(eq2(schema_exports.classes.classId, stuRow.activeClassId)).limit(1);
            if (clsRow) accessOpened = Boolean(clsRow.accessOpened);
          }
          const [idxRow] = await db.select().from(schema_exports.studentIdentityIndex).where(eq2(schema_exports.studentIdentityIndex.nis, cleanNis)).limit(1);
          record = {
            nis: String(stuRow.nis || cleanNis),
            nisn: String(stuRow.nisn || "").padStart(10, "0"),
            studentId: String(stuRow.studentId),
            studentUid: stuRow.studentUid ? String(stuRow.studentUid) : void 0,
            googleEmail: stuRow.googleEmail ? String(stuRow.googleEmail) : void 0,
            fullName: String(stuRow.fullName || ""),
            classId: String(stuRow.activeClassId || ""),
            className: String(stuRow.activeClassName || ""),
            gradeLevel: stuRow.activeGradeLevel || "X",
            accessOpened,
            status: stuRow.status || "AKTIF",
            isActivated: Boolean(stuRow.isActivated),
            failedAttempts: Number(idxRow?.failedAttempts || 0),
            lockedUntilMs: Number(idxRow?.lockedUntilMs || 0),
            sessionVersion: 1
          };
          vaultState.studentAuthByNis[cleanNis] = record;
        }
      } catch (err) {
        console.warn("SQL verify-student-identity lookup warning:", err);
      }
    }
    if (!record) {
      await enforceUniformAuthTiming(startedAt);
      res.status(400).json({
        status: "error",
        code: "ERR_ACTIVATION_MISMATCH",
        message: "NIS atau NISN tidak cocok.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    if (record.lockedUntilMs > Date.now()) {
      const mins = Math.ceil((record.lockedUntilMs - Date.now()) / 6e4);
      await enforceUniformAuthTiming(startedAt);
      res.status(429).json({
        status: "error",
        code: "ERR_ACCOUNT_LOCKED",
        message: `Terlalu banyak percobaan. Coba lagi dalam ${mins} menit.`,
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    if (record.status !== "AKTIF") {
      await enforceUniformAuthTiming(startedAt);
      res.status(403).json({
        status: "error",
        code: "ERR_ACCOUNT_INACTIVE",
        message: "Akun siswa tidak aktif.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    if (!record.accessOpened) {
      await enforceUniformAuthTiming(startedAt);
      res.status(403).json({
        status: "error",
        code: "ERR_CLASS_CLOSED",
        message: "Akses kelas belum dibuka Guru.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    if (record.nisn !== cleanNisn) {
      record.failedAttempts += 1;
      if (record.failedAttempts >= 5) {
        record.lockedUntilMs = Date.now() + 15 * 60 * 1e3;
      }
      saveVaultState(vaultState);
      try {
        await db.update(schema_exports.studentIdentityIndex).set({
          failedAttempts: record.failedAttempts,
          lockedUntilMs: record.lockedUntilMs,
          updatedAt: /* @__PURE__ */ new Date()
        }).where(eq2(schema_exports.studentIdentityIndex.nis, cleanNis));
      } catch (err) {
        console.warn("SQL studentIdentityIndex lockout update warning:", err);
      }
      await enforceUniformAuthTiming(startedAt);
      res.status(400).json({
        status: "error",
        code: "ERR_ACTIVATION_MISMATCH",
        message: "NIS atau NISN tidak cocok.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    if (record.isActivated && (record.studentUid || record.googleEmail)) {
      await enforceUniformAuthTiming(startedAt);
      res.status(409).json({
        status: "error",
        code: "ERR_ALREADY_ACTIVATED",
        message: "Akun sudah aktif. Silakan masuk dengan Google.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    record.failedAttempts = 0;
    record.lockedUntilMs = 0;
    saveVaultState(vaultState);
    try {
      await db.update(schema_exports.studentIdentityIndex).set({
        failedAttempts: 0,
        lockedUntilMs: 0,
        updatedAt: /* @__PURE__ */ new Date()
      }).where(eq2(schema_exports.studentIdentityIndex.nis, cleanNis));
    } catch (err) {
      console.warn("SQL studentIdentityIndex reset warning:", err);
    }
    await enforceUniformAuthTiming(startedAt);
    res.json({
      status: "ok",
      data: {
        verified: true,
        studentId: record.studentId,
        fullName: record.fullName,
        className: record.className
      },
      trace_id: crypto2.randomUUID()
    });
  });
  app.post("/api/auth/activate-google", async (req, res) => {
    const startedAt = Date.now();
    const { idToken, nis, nisn } = req.body;
    const verified = await verifyFirebaseIdToken(String(idToken || ""));
    if (!verified || !verified.email || !verified.emailVerified) {
      await enforceUniformAuthTiming(startedAt);
      res.status(401).json({
        status: "error",
        code: "ERR_UNAUTHORIZED",
        message: "Login Google belum terverifikasi. Silakan pilih akun Google Anda terlebih dahulu.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    const cleanNis = String(nis || "").trim();
    const cleanNisn = String(nisn || "").trim().padStart(10, "0");
    if (!cleanNis || cleanNisn.replace(/\D/g, "").length !== 10) {
      await enforceUniformAuthTiming(startedAt);
      res.status(400).json({
        status: "error",
        code: "ERR_VALIDATION",
        message: "NIS dan NISN (10 digit) wajib diisi dengan benar.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    const emailLower = verified.email.toLowerCase();
    const alreadyBoundToOther = Object.values(vaultState.studentAuthByNis).find(
      (rec) => rec.isActivated && rec.nis !== cleanNis && (rec.studentUid === verified.uid || rec.googleEmail?.toLowerCase() === emailLower)
    );
    if (alreadyBoundToOther) {
      await enforceUniformAuthTiming(startedAt);
      res.status(409).json({
        status: "error",
        code: "ERR_DUPLICATE",
        message: "Akun Google ini sudah tertaut ke siswa lain. Gunakan akun Google milik Anda sendiri.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    let record = vaultState.studentAuthByNis[cleanNis];
    if (!record) {
      try {
        const [stuRow] = await db.select().from(schema_exports.students).where(and2(eq2(schema_exports.students.nis, cleanNis), sql2`${schema_exports.students.deletedAtIso} IS NULL`)).limit(1);
        if (stuRow) {
          let accessOpened = true;
          if (stuRow.activeClassId) {
            const [clsRow] = await db.select({ accessOpened: schema_exports.classes.accessOpened }).from(schema_exports.classes).where(eq2(schema_exports.classes.classId, stuRow.activeClassId)).limit(1);
            if (clsRow) accessOpened = Boolean(clsRow.accessOpened);
          }
          const [idxRow] = await db.select().from(schema_exports.studentIdentityIndex).where(eq2(schema_exports.studentIdentityIndex.nis, cleanNis)).limit(1);
          record = {
            nis: String(stuRow.nis || cleanNis),
            nisn: String(stuRow.nisn || "").padStart(10, "0"),
            studentId: String(stuRow.studentId),
            studentUid: stuRow.studentUid ? String(stuRow.studentUid) : void 0,
            googleEmail: stuRow.googleEmail ? String(stuRow.googleEmail) : void 0,
            fullName: String(stuRow.fullName || ""),
            classId: String(stuRow.activeClassId || ""),
            className: String(stuRow.activeClassName || ""),
            gradeLevel: stuRow.activeGradeLevel || "X",
            accessOpened,
            status: stuRow.status || "AKTIF",
            isActivated: Boolean(stuRow.isActivated),
            failedAttempts: Number(idxRow?.failedAttempts || 0),
            lockedUntilMs: Number(idxRow?.lockedUntilMs || 0),
            sessionVersion: 1
          };
          vaultState.studentAuthByNis[cleanNis] = record;
        }
      } catch (err) {
        console.warn("SQL activate-google lookup warning:", err);
      }
    }
    if (!record) {
      await enforceUniformAuthTiming(startedAt);
      res.status(400).json({
        status: "error",
        code: "ERR_ACTIVATION_MISMATCH",
        message: "Kombinasi NIS dan NISN tidak cocok atau belum terdaftar pada kelas aktif.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    if (record.lockedUntilMs > Date.now()) {
      const mins = Math.ceil((record.lockedUntilMs - Date.now()) / 6e4);
      await enforceUniformAuthTiming(startedAt);
      res.status(429).json({
        status: "error",
        code: "ERR_ACCOUNT_LOCKED",
        message: `Terlalu banyak percobaan gagal. Silakan coba kembali dalam ${mins} menit.`,
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    if (record.status !== "AKTIF") {
      await enforceUniformAuthTiming(startedAt);
      res.status(403).json({
        status: "error",
        code: "ERR_ACCOUNT_INACTIVE",
        message: "Akun siswa berstatus tidak aktif (pindah atau lulus).",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    if (!record.accessOpened) {
      await enforceUniformAuthTiming(startedAt);
      res.status(403).json({
        status: "error",
        code: "ERR_CLASS_CLOSED",
        message: "Akses aktivasi untuk kelas Anda belum dibuka oleh Guru PAI.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    if (record.isActivated && record.studentUid && record.studentUid !== verified.uid) {
      await enforceUniformAuthTiming(startedAt);
      res.status(409).json({
        status: "error",
        code: "ERR_ALREADY_ACTIVATED",
        message: "NIS ini sudah tertaut ke akun Google lain. Minta Guru PAI menekan Reset Aktivasi bila ingin mengganti akun Google.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    if (record.nisn !== cleanNisn) {
      record.failedAttempts += 1;
      if (record.failedAttempts >= 5) {
        record.lockedUntilMs = Date.now() + 15 * 60 * 1e3;
      }
      saveVaultState(vaultState);
      try {
        await db.update(schema_exports.studentIdentityIndex).set({
          failedAttempts: record.failedAttempts,
          lockedUntilMs: record.lockedUntilMs,
          updatedAt: /* @__PURE__ */ new Date()
        }).where(eq2(schema_exports.studentIdentityIndex.nis, cleanNis));
      } catch (err) {
        console.warn("SQL studentIdentityIndex activate lockout warning:", err);
      }
      await enforceUniformAuthTiming(startedAt);
      res.status(400).json({
        status: "error",
        code: "ERR_ACTIVATION_MISMATCH",
        message: "Kombinasi NIS dan NISN tidak cocok atau belum terdaftar pada kelas aktif.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    record.isActivated = true;
    record.studentUid = verified.uid;
    record.googleEmail = emailLower;
    record.failedAttempts = 0;
    record.lockedUntilMs = 0;
    saveVaultState(vaultState);
    try {
      await db.update(schema_exports.studentIdentityIndex).set({
        failedAttempts: 0,
        lockedUntilMs: 0,
        updatedAt: /* @__PURE__ */ new Date()
      }).where(eq2(schema_exports.studentIdentityIndex.nis, cleanNis));
    } catch (err) {
      console.warn("SQL studentIdentityIndex activate reset warning:", err);
    }
    let firestoreUpdatedByServer = false;
    try {
      await db.update(schema_exports.students).set({
        studentUid: verified.uid,
        googleEmail: emailLower,
        isActivated: true,
        updatedAt: /* @__PURE__ */ new Date()
      }).where(eq2(schema_exports.students.studentId, record.studentId));
      await db.update(schema_exports.classEnrollments).set({
        studentUid: verified.uid,
        updatedAt: /* @__PURE__ */ new Date()
      }).where(eq2(schema_exports.classEnrollments.studentId, record.studentId));
      await db.update(schema_exports.studentActivationRoster).set({
        isClaimed: true,
        claimedByUid: verified.uid,
        updatedAt: /* @__PURE__ */ new Date()
      }).where(eq2(schema_exports.studentActivationRoster.studentId, record.studentId));
      await syncStudentUidIntoTaskGroupsAndSubmissions(record.studentId, verified.uid);
      firestoreUpdatedByServer = true;
    } catch (err) {
      console.warn("SQL student Google link warning:", err);
    }
    cachedAdminUnclaimedOptions = null;
    await enforceUniformAuthTiming(startedAt);
    res.json({
      status: "ok",
      data: {
        studentId: record.studentId,
        studentUid: verified.uid,
        googleEmail: emailLower,
        nis: record.nis,
        nisn: record.nisn,
        fullName: record.fullName,
        classId: record.classId,
        className: record.className,
        gradeLevel: record.gradeLevel,
        firestoreUpdatedByServer
      },
      trace_id: crypto2.randomUUID()
    });
  });
  const GRADE_SORT_ORDER = { X: 1, XI: 2, XII: 3 };
  const compareClassNatural = (a, b) => {
    const gDiff = (GRADE_SORT_ORDER[a.gradeLevel] ?? 9) - (GRADE_SORT_ORDER[b.gradeLevel] ?? 9);
    if (gDiff !== 0) return gDiff;
    return String(a.className || "").localeCompare(String(b.className || ""), "id", {
      numeric: true,
      sensitivity: "base"
    });
  };
  let cachedAdminUnclaimedOptions = null;
  const UNCLAIMED_SERVER_CACHE_TTL_MS = 60 * 1e3;
  app.post("/api/auth/unclaimed-student-options", async (req, res) => {
    const { idToken } = req.body;
    const verified = await verifyFirebaseIdToken(String(idToken || ""));
    if (!verified || !verified.email) {
      res.status(401).json({
        status: "error",
        code: "ERR_UNAUTHORIZED",
        message: "Masuk dengan akun Google terlebih dahulu untuk memilih kelas dan nama Anda.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    const emailLower = verified.email.toLowerCase();
    const isSeedClassId = (id) => id === "cls_xe1" || id === "cls_xifm21" || id === "cls_xiif1";
    const isSeedStudentId = (id) => /^stu_1[01]0\d$/.test(id);
    const boundVault = Object.values(vaultState.studentAuthByNis).find(
      (rec) => !isSeedStudentId(rec.studentId) && rec.isActivated && !rec.studentUid?.startsWith("sim_") && (rec.studentUid === verified.uid || Boolean(emailLower) && rec.googleEmail?.toLowerCase() === emailLower)
    );
    if (boundVault) {
      res.status(409).json({
        status: "error",
        code: "ERR_ALREADY_ACTIVATED",
        message: "Akun Google ini sudah terhubung ke data siswa. Silakan muat ulang atau masuk ulang.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    try {
      const [byUidRows, byEmailRows] = await Promise.all([
        db.select().from(schema_exports.students).where(eq2(schema_exports.students.studentUid, verified.uid)).limit(5),
        verified.emailVerified ? db.select().from(schema_exports.students).where(sql2`lower(${schema_exports.students.googleEmail}) = ${emailLower}`).limit(5) : Promise.resolve([])
      ]);
      const isActiveBound = (rows) => rows.some((r) => !r.deletedAtIso && r.status === "AKTIF" && Boolean(r.isActivated));
      if (isActiveBound(byUidRows) || isActiveBound(byEmailRows)) {
        res.status(409).json({
          status: "error",
          code: "ERR_ALREADY_ACTIVATED",
          message: "Akun Google ini sudah terhubung ke data siswa. Silakan masuk ulang.",
          trace_id: crypto2.randomUUID()
        });
        return;
      }
    } catch (err) {
      console.warn("Cek duplikat akun Google pada unclaimed-student-options warning:", err);
    }
    const classMap = /* @__PURE__ */ new Map();
    const studentList = [];
    if (cachedAdminUnclaimedOptions && Date.now() - cachedAdminUnclaimedOptions.savedAtMs < UNCLAIMED_SERVER_CACHE_TTL_MS) {
      cachedAdminUnclaimedOptions.classes.forEach((c) => classMap.set(c.classId, { ...c }));
      studentList.push(...cachedAdminUnclaimedOptions.students.map((s) => ({ ...s })));
    } else {
      try {
        const [semRows, clsRows, stuRows] = await Promise.all([
          db.select().from(schema_exports.semesters),
          db.select().from(schema_exports.classes),
          db.select().from(schema_exports.students).where(eq2(schema_exports.students.status, "AKTIF"))
        ]);
        const runningSemesterIds = /* @__PURE__ */ new Set();
        semRows.forEach((s) => {
          if (s.status === "BERJALAN") {
            runningSemesterIds.add(String(s.semesterId));
          }
        });
        const allOpenClasses = [];
        clsRows.forEach((c) => {
          if (c.deletedAtIso) return;
          if (c.isActive === false) return;
          if (c.accessOpened === false) return;
          allOpenClasses.push({
            classId: String(c.classId),
            className: String(c.className || c.classId).trim(),
            gradeLevel: c.gradeLevel || "X",
            semesterId: String(c.semesterId || "")
          });
        });
        const preferredOpenClasses = runningSemesterIds.size > 0 ? allOpenClasses.filter((c) => !c.semesterId || runningSemesterIds.has(c.semesterId)) : allOpenClasses;
        const activeOpenClasses = preferredOpenClasses.length > 0 ? preferredOpenClasses : allOpenClasses;
        activeOpenClasses.forEach((c) => {
          classMap.set(c.classId, {
            classId: c.classId,
            className: c.className,
            gradeLevel: c.gradeLevel,
            unclaimedCount: 0
          });
        });
        const classIdByName = /* @__PURE__ */ new Map();
        classMap.forEach((c) => {
          classIdByName.set(c.className.trim().toLowerCase(), c);
        });
        stuRows.forEach((d) => {
          if (d.deletedAtIso) return;
          if (d.isActivated) return;
          if (String(d.studentUid || "").trim()) return;
          const studentId = String(d.studentId);
          const fullName = String(d.fullName || "").trim();
          if (!fullName) return;
          const rawClassId = String(d.activeClassId || "").trim();
          const rawClassName = String(d.activeClassName || "").trim();
          const matchedClass = (rawClassId ? classMap.get(rawClassId) : void 0) || (rawClassName ? classIdByName.get(rawClassName.toLowerCase()) : void 0);
          if (!matchedClass) return;
          matchedClass.unclaimedCount += 1;
          studentList.push({
            studentId,
            fullName,
            classId: matchedClass.classId,
            className: matchedClass.className,
            gradeLevel: matchedClass.gradeLevel
          });
        });
        if (classMap.size > 0 || studentList.length > 0) {
          cachedAdminUnclaimedOptions = {
            savedAtMs: Date.now(),
            classes: Array.from(classMap.values()).map((c) => ({ ...c })),
            students: studentList.map((s) => ({ ...s }))
          };
        }
      } catch (err) {
        console.warn("SQL unclaimed-student-options query warning:", err);
      }
    }
    if (classMap.size === 0 && studentList.length === 0) {
      Object.values(vaultState.classesById || {}).forEach((cls) => {
        if (!cls.accessOpened || isSeedClassId(cls.classId)) return;
        classMap.set(cls.classId, {
          classId: cls.classId,
          className: cls.className,
          gradeLevel: cls.gradeLevel || "X",
          unclaimedCount: 0
        });
      });
      Object.values(vaultState.studentAuthByNis).forEach((rec) => {
        if (isSeedStudentId(rec.studentId) || isSeedClassId(rec.classId)) return;
        if (rec.status !== "AKTIF" || rec.isActivated || rec.studentUid || rec.googleEmail) return;
        if (!rec.accessOpened) return;
        const cid = rec.classId || rec.className;
        if (!cid || !rec.fullName) return;
        let clsOpt = classMap.get(cid);
        if (!clsOpt) {
          clsOpt = {
            classId: cid,
            className: rec.className || cid,
            gradeLevel: rec.gradeLevel || "X",
            unclaimedCount: 0
          };
          classMap.set(cid, clsOpt);
        }
        clsOpt.unclaimedCount += 1;
        studentList.push({
          studentId: rec.studentId,
          fullName: rec.fullName,
          classId: clsOpt.classId,
          className: clsOpt.className,
          gradeLevel: clsOpt.gradeLevel
        });
      });
    }
    const sortedClasses = Array.from(classMap.values()).sort(compareClassNatural);
    const sortedStudents = [...studentList].sort(
      (a, b) => a.fullName.localeCompare(b.fullName, "id", { sensitivity: "base" })
    );
    res.json({
      status: "ok",
      data: {
        classes: sortedClasses,
        students: sortedStudents
      },
      trace_id: crypto2.randomUUID()
    });
  });
  app.post("/api/auth/claim-google-by-name", async (req, res) => {
    const startedAt = Date.now();
    const { idToken, studentId, confirmedByStudent } = req.body;
    const verified = await verifyFirebaseIdToken(String(idToken || ""));
    if (!verified || !verified.email || !verified.emailVerified) {
      await enforceUniformAuthTiming(startedAt);
      res.status(401).json({
        status: "error",
        code: "ERR_UNAUTHORIZED",
        message: "Login Google belum terverifikasi. Silakan pilih akun Google Anda terlebih dahulu.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    const cleanStudentId = String(studentId || "").trim();
    if (!cleanStudentId || confirmedByStudent !== true) {
      await enforceUniformAuthTiming(startedAt);
      res.status(400).json({
        status: "error",
        code: "ERR_VALIDATION",
        message: "Pilih kelas, nama Anda, dan centang pernyataan konfirmasi sebelum melanjutkan.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    const isSeedStudentId = (id) => /^stu_1[01]0\d$/.test(id);
    const emailLower = verified.email.toLowerCase();
    const alreadyBoundInVault = Object.values(vaultState.studentAuthByNis).find(
      (rec) => !isSeedStudentId(rec.studentId) && rec.isActivated && rec.studentId !== cleanStudentId && (rec.studentUid === verified.uid || rec.googleEmail?.toLowerCase() === emailLower)
    );
    if (alreadyBoundInVault) {
      await enforceUniformAuthTiming(startedAt);
      res.status(409).json({
        status: "error",
        code: "ERR_DUPLICATE",
        message: "Akun Google ini sudah tertaut ke siswa lain. Gunakan akun Google milik Anda sendiri.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    try {
      const [byUidRows, byEmailRows] = await Promise.all([
        db.select().from(schema_exports.students).where(eq2(schema_exports.students.studentUid, verified.uid)).limit(2),
        db.select().from(schema_exports.students).where(sql2`lower(${schema_exports.students.googleEmail}) = ${emailLower}`).limit(2)
      ]);
      const conflictRow = [...byUidRows, ...byEmailRows].find(
        (r) => r.studentId !== cleanStudentId && !r.deletedAtIso && Boolean(r.isActivated)
      );
      if (conflictRow) {
        await enforceUniformAuthTiming(startedAt);
        res.status(409).json({
          status: "error",
          code: "ERR_DUPLICATE",
          message: "Akun Google ini sudah tertaut ke siswa lain. Gunakan akun Google milik Anda sendiri.",
          trace_id: crypto2.randomUUID()
        });
        return;
      }
    } catch (err) {
      console.warn("Cek konflik Google di SQL saat claim-google-by-name:", err);
    }
    let claimedData = null;
    let firestoreUpdatedByServer = false;
    try {
      claimedData = await db.transaction(async (tx) => {
        const [d] = await tx.select().from(schema_exports.students).where(eq2(schema_exports.students.studentId, cleanStudentId)).limit(1);
        if (!d) {
          throw new Error("ERR_NOT_FOUND");
        }
        if (d.deletedAtIso || d.status !== "AKTIF") {
          throw new Error("ERR_ACCOUNT_INACTIVE");
        }
        const existingUid = String(d.studentUid || "").trim();
        if (existingUid && existingUid !== verified.uid) {
          throw new Error("ERR_ALREADY_ACTIVATED");
        }
        if (d.isActivated && !existingUid) {
          throw new Error("ERR_ALREADY_ACTIVATED");
        }
        const classId = String(d.activeClassId || "").trim();
        let className = String(d.activeClassName || "").trim();
        let gradeLevel = d.activeGradeLevel || "X";
        if (classId) {
          const [clsData] = await tx.select().from(schema_exports.classes).where(eq2(schema_exports.classes.classId, classId)).limit(1);
          if (clsData) {
            if (clsData.deletedAtIso || clsData.accessOpened === false) {
              throw new Error("ERR_CLASS_CLOSED");
            }
            if (clsData.className) className = String(clsData.className);
            if (clsData.gradeLevel) gradeLevel = clsData.gradeLevel;
          }
        }
        await tx.update(schema_exports.students).set({
          studentUid: verified.uid,
          googleEmail: emailLower,
          isActivated: true,
          updatedAt: /* @__PURE__ */ new Date()
        }).where(eq2(schema_exports.students.studentId, cleanStudentId));
        await tx.update(schema_exports.studentActivationRoster).set({
          isClaimed: true,
          claimedByUid: verified.uid,
          updatedAt: /* @__PURE__ */ new Date()
        }).where(eq2(schema_exports.studentActivationRoster.studentId, cleanStudentId));
        return {
          studentId: String(d.studentId),
          nis: String(d.nis || ""),
          fullName: String(d.fullName || ""),
          classId,
          className,
          gradeLevel
        };
      });
      firestoreUpdatedByServer = true;
    } catch (err) {
      const errCode = err instanceof Error ? err.message : "";
      if (errCode === "ERR_NOT_FOUND") {
        await enforceUniformAuthTiming(startedAt);
        res.status(404).json({
          status: "error",
          code: "ERR_NOT_FOUND",
          message: "Data siswa tidak ditemukan. Silakan muat ulang daftar kelas dan nama.",
          trace_id: crypto2.randomUUID()
        });
        return;
      }
      if (errCode === "ERR_ACCOUNT_INACTIVE") {
        await enforceUniformAuthTiming(startedAt);
        res.status(403).json({
          status: "error",
          code: "ERR_ACCOUNT_INACTIVE",
          message: "Data siswa ini sudah tidak aktif (pindah atau lulus).",
          trace_id: crypto2.randomUUID()
        });
        return;
      }
      if (errCode === "ERR_CLASS_CLOSED") {
        await enforceUniformAuthTiming(startedAt);
        res.status(403).json({
          status: "error",
          code: "ERR_CLASS_CLOSED",
          message: "Akses aktivasi untuk kelas ini sedang ditutup oleh Guru PAI.",
          trace_id: crypto2.randomUUID()
        });
        return;
      }
      if (errCode === "ERR_ALREADY_ACTIVATED") {
        await enforceUniformAuthTiming(startedAt);
        res.status(409).json({
          status: "error",
          code: "ERR_ALREADY_ACTIVATED",
          message: "Nama siswa ini sudah ditautkan oleh akun Google lain. Jika keliru, minta Guru PAI menekan Reset Aktivasi.",
          trace_id: crypto2.randomUUID()
        });
        return;
      }
      console.warn("SQL claim-google-by-name transaction fallback:", err);
    }
    const vaultMatch = Object.values(vaultState.studentAuthByNis).find(
      (rec) => !isSeedStudentId(rec.studentId) && rec.studentId === cleanStudentId
    );
    if (!claimedData) {
      if (!vaultMatch) {
        await enforceUniformAuthTiming(startedAt);
        res.status(404).json({
          status: "error",
          code: "ERR_NOT_FOUND",
          message: "Data siswa belum tersinkronisasi. Minta Guru PAI membuka halaman Kelola Siswa.",
          trace_id: crypto2.randomUUID()
        });
        return;
      }
      if (vaultMatch.status !== "AKTIF") {
        await enforceUniformAuthTiming(startedAt);
        res.status(403).json({
          status: "error",
          code: "ERR_ACCOUNT_INACTIVE",
          message: "Akun siswa berstatus tidak aktif.",
          trace_id: crypto2.randomUUID()
        });
        return;
      }
      if (!vaultMatch.accessOpened) {
        await enforceUniformAuthTiming(startedAt);
        res.status(403).json({
          status: "error",
          code: "ERR_CLASS_CLOSED",
          message: "Akses kelas ini sedang ditutup oleh Guru PAI.",
          trace_id: crypto2.randomUUID()
        });
        return;
      }
      if (vaultMatch.isActivated && (vaultMatch.studentUid && vaultMatch.studentUid !== verified.uid || vaultMatch.googleEmail && vaultMatch.googleEmail.toLowerCase() !== emailLower)) {
        await enforceUniformAuthTiming(startedAt);
        res.status(409).json({
          status: "error",
          code: "ERR_ALREADY_ACTIVATED",
          message: "Nama siswa ini sudah ditautkan ke akun Google lain. Minta Guru PAI menekan Reset Aktivasi jika keliru.",
          trace_id: crypto2.randomUUID()
        });
        return;
      }
      claimedData = {
        studentId: vaultMatch.studentId,
        nis: vaultMatch.nis,
        fullName: vaultMatch.fullName,
        classId: vaultMatch.classId,
        className: vaultMatch.className,
        gradeLevel: vaultMatch.gradeLevel
      };
    }
    if (vaultMatch) {
      vaultMatch.isActivated = true;
      vaultMatch.studentUid = verified.uid;
      vaultMatch.googleEmail = emailLower;
      vaultMatch.failedAttempts = 0;
      vaultMatch.lockedUntilMs = 0;
      saveVaultState(vaultState);
    }
    if (firestoreUpdatedByServer) {
      try {
        await db.update(schema_exports.classEnrollments).set({
          studentUid: verified.uid,
          updatedAt: /* @__PURE__ */ new Date()
        }).where(eq2(schema_exports.classEnrollments.studentId, claimedData.studentId));
        await syncStudentUidIntoTaskGroupsAndSubmissions(claimedData.studentId, verified.uid);
      } catch (err) {
        console.warn("Sync enrollments/taskGroups setelah claim-google-by-name warning:", err);
      }
    }
    cachedAdminUnclaimedOptions = null;
    await enforceUniformAuthTiming(startedAt);
    res.json({
      status: "ok",
      data: {
        studentId: claimedData.studentId,
        studentUid: verified.uid,
        googleEmail: emailLower,
        nis: claimedData.nis,
        fullName: claimedData.fullName,
        classId: claimedData.classId,
        className: claimedData.className,
        gradeLevel: claimedData.gradeLevel,
        firestoreUpdatedByServer
      },
      trace_id: crypto2.randomUUID()
    });
  });
  app.post("/api/auth/login-nis", async (req, res) => {
    const startedAt = Date.now();
    const { nis, password } = req.body;
    const cleanNis = String(nis || "").trim();
    const cleanPass = String(password || "");
    const record = vaultState.studentAuthByNis[cleanNis];
    if (!record) {
      hashPasswordScrypt(cleanPass || "dummy", "0123456789abcdef0123456789abcdef");
      await enforceUniformAuthTiming(startedAt);
      res.status(401).json({
        status: "error",
        code: "ERR_INVALID_CREDENTIALS",
        message: "Identitas atau kata sandi belum sesuai.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    if (record.lockedUntilMs > Date.now()) {
      const mins = Math.ceil((record.lockedUntilMs - Date.now()) / 6e4);
      await enforceUniformAuthTiming(startedAt);
      res.status(429).json({
        status: "error",
        code: "ERR_ACCOUNT_LOCKED",
        message: `Akun dikunci sementara selama ${mins} menit karena 5 kali gagal masuk.`,
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    if (!record.isActivated || !record.passwordHash || !record.passwordSalt) {
      await enforceUniformAuthTiming(startedAt);
      res.status(401).json({
        status: "error",
        code: "ERR_INVALID_CREDENTIALS",
        message: "Identitas atau kata sandi belum sesuai (pastikan akun sudah diaktivasi).",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    const valid = verifyPasswordScrypt(cleanPass, record.passwordSalt, record.passwordHash);
    if (!valid) {
      record.failedAttempts += 1;
      if (record.failedAttempts >= 5) {
        record.lockedUntilMs = Date.now() + 15 * 60 * 1e3;
      }
      saveVaultState(vaultState);
      await enforceUniformAuthTiming(startedAt);
      res.status(401).json({
        status: "error",
        code: "ERR_INVALID_CREDENTIALS",
        message: "Identitas atau kata sandi belum sesuai.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    if (record.status !== "AKTIF") {
      await enforceUniformAuthTiming(startedAt);
      res.status(403).json({
        status: "error",
        code: "ERR_ACCOUNT_INACTIVE",
        message: "Akun siswa sudah dinonaktifkan (status pindah atau lulus).",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    record.failedAttempts = 0;
    record.lockedUntilMs = 0;
    saveVaultState(vaultState);
    let customToken = null;
    if (adminReady) {
      try {
        customToken = await getAdminAuth().createCustomToken(record.studentId, {
          role: "SISWA",
          studentId: record.studentId
        });
      } catch {
      }
    }
    await enforceUniformAuthTiming(startedAt);
    res.json({
      status: "ok",
      data: {
        studentId: record.studentId,
        nis: record.nis,
        fullName: record.fullName,
        classId: record.classId,
        className: record.className,
        gradeLevel: record.gradeLevel,
        customToken
      },
      trace_id: crypto2.randomUUID()
    });
  });
  app.post("/api/auth/change-student-password", async (req, res) => {
    const { nis, oldPassword, newPassword } = req.body;
    const cleanNis = String(nis || "").trim();
    const record = vaultState.studentAuthByNis[cleanNis];
    if (!record || !record.passwordSalt || !record.passwordHash) {
      res.status(400).json({
        status: "error",
        code: "ERR_INVALID_CREDENTIALS",
        message: "Kata sandi lama tidak sesuai.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    if (!newPassword || newPassword.length < 6) {
      res.status(400).json({
        status: "error",
        code: "ERR_VALIDATION",
        message: "Kata sandi baru siswa minimal 6 karakter.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    if (!verifyPasswordScrypt(String(oldPassword || ""), record.passwordSalt, record.passwordHash)) {
      res.status(400).json({
        status: "error",
        code: "ERR_INVALID_CREDENTIALS",
        message: "Kata sandi lama tidak sesuai.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    const { salt, hash } = hashPasswordScrypt(newPassword);
    record.passwordSalt = salt;
    record.passwordHash = hash;
    saveVaultState(vaultState);
    if (adminReady) {
      try {
        await getAdminAuth().updateUser(record.studentId, { password: newPassword });
      } catch {
      }
    }
    res.json({
      status: "ok",
      data: { updated: true },
      trace_id: crypto2.randomUUID()
    });
  });
  app.post("/api/auth/revoke-or-reset-student", async (req, res) => {
    const teacher = await verifyAuthorizedTeacher(req);
    if (!teacher) {
      res.status(401).json({
        status: "error",
        code: "ERR_UNAUTHORIZED",
        message: "Autentikasi Guru / Pemilik diperlukan untuk mengubah status akun siswa.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    const { nis, studentId, mode } = req.body;
    const cleanNis = String(nis || "").trim();
    const cleanStudentId = String(studentId || "").trim();
    let record = cleanNis ? vaultState.studentAuthByNis[cleanNis] : void 0;
    let resolvedStudentId = cleanStudentId || record?.studentId || "";
    let resolvedNis = cleanNis || record?.nis || "";
    let linkedGoogleUid = record?.studentUid;
    try {
      const stuLookup = resolvedStudentId ? await db.select().from(schema_exports.students).where(eq2(schema_exports.students.studentId, resolvedStudentId)).limit(1) : resolvedNis ? await db.select().from(schema_exports.students).where(eq2(schema_exports.students.nis, resolvedNis)).limit(1) : [];
      const stuRow = stuLookup[0];
      if (stuRow) {
        resolvedStudentId = String(stuRow.studentId);
        resolvedNis = String(stuRow.nis || resolvedNis);
        const uidVal = String(stuRow.studentUid || "").trim();
        if (uidVal) linkedGoogleUid = uidVal;
        if (!record && resolvedNis) {
          record = vaultState.studentAuthByNis[resolvedNis];
        }
      }
      if (resolvedStudentId || resolvedNis) {
        if (mode === "RESET_ACTIVATION") {
          if (resolvedStudentId) {
            await db.update(schema_exports.students).set({
              isActivated: false,
              studentUid: "",
              googleEmail: "",
              updatedAt: /* @__PURE__ */ new Date()
            }).where(eq2(schema_exports.students.studentId, resolvedStudentId));
            await db.update(schema_exports.classEnrollments).set({
              studentUid: "",
              updatedAt: /* @__PURE__ */ new Date()
            }).where(eq2(schema_exports.classEnrollments.studentId, resolvedStudentId));
            await db.update(schema_exports.studentActivationRoster).set({
              isClaimed: false,
              claimedByUid: "",
              updatedAt: /* @__PURE__ */ new Date()
            }).where(eq2(schema_exports.studentActivationRoster.studentId, resolvedStudentId));
          }
          if (resolvedNis) {
            await db.update(schema_exports.studentIdentityIndex).set({
              failedAttempts: 0,
              lockedUntilMs: 0,
              updatedAt: /* @__PURE__ */ new Date()
            }).where(eq2(schema_exports.studentIdentityIndex.nis, resolvedNis));
          }
        } else if (mode === "DEACTIVATE_PINDAH_LULUS") {
          if (resolvedStudentId) {
            await db.update(schema_exports.students).set({
              status: "PINDAH",
              updatedAt: /* @__PURE__ */ new Date()
            }).where(eq2(schema_exports.students.studentId, resolvedStudentId));
            await db.update(schema_exports.studentActivationRoster).set({
              status: "PINDAH",
              updatedAt: /* @__PURE__ */ new Date()
            }).where(eq2(schema_exports.studentActivationRoster.studentId, resolvedStudentId));
          }
        } else if (mode === "REACTIVATE") {
          if (resolvedStudentId) {
            await db.update(schema_exports.students).set({
              status: "AKTIF",
              updatedAt: /* @__PURE__ */ new Date()
            }).where(eq2(schema_exports.students.studentId, resolvedStudentId));
            await db.update(schema_exports.studentActivationRoster).set({
              status: "AKTIF",
              updatedAt: /* @__PURE__ */ new Date()
            }).where(eq2(schema_exports.studentActivationRoster.studentId, resolvedStudentId));
          }
        }
      }
    } catch (sqlErr) {
      console.warn("SQL revoke-or-reset-student persistence warning:", sqlErr);
    }
    if (record) {
      if (mode === "RESET_ACTIVATION") {
        record.isActivated = false;
        record.studentUid = void 0;
        record.googleEmail = void 0;
        record.passwordHash = void 0;
        record.passwordSalt = void 0;
        record.failedAttempts = 0;
        record.lockedUntilMs = 0;
      } else if (mode === "DEACTIVATE_PINDAH_LULUS") {
        record.status = "PINDAH";
        record.sessionVersion += 1;
      } else if (mode === "REACTIVATE") {
        record.status = "AKTIF";
      }
      saveVaultState(vaultState);
    }
    cachedAdminUnclaimedOptions = null;
    invalidateTeacherSqlCache();
    if (adminReady && hasAdminServiceAccount && (resolvedStudentId || linkedGoogleUid)) {
      try {
        const adminAuth = getAdminAuth();
        const targetUid = linkedGoogleUid || resolvedStudentId || "";
        if (targetUid) {
          await adminAuth.revokeRefreshTokens(targetUid);
        }
        if (resolvedStudentId && !linkedGoogleUid) {
          if (mode === "DEACTIVATE_PINDAH_LULUS") {
            await adminAuth.updateUser(resolvedStudentId, { disabled: true });
          } else if (mode === "REACTIVATE") {
            await adminAuth.updateUser(resolvedStudentId, { disabled: false });
          }
        }
      } catch {
      }
    }
    res.json({
      status: "ok",
      data: { revoked: true },
      trace_id: crypto2.randomUUID()
    });
  });
  const realtimeClients = /* @__PURE__ */ new Map();
  const domainVersionsByTeacher = /* @__PURE__ */ new Map();
  const VALID_REALTIME_DOMAINS = /* @__PURE__ */ new Set([
    "assessments",
    "deadlines",
    "uhQuestions",
    "materials",
    "chapters",
    "submissions",
    "uhAttempts",
    "scores",
    "reportGrades",
    "taskGroups",
    "tahfidzTargets",
    "tahfidzSubmissions",
    "seasonalPrograms",
    "seasonalReports",
    "seasonalJournals",
    "attendanceSessions",
    "attendanceEntries",
    "notifications",
    "semesters",
    "settings",
    "teacherProfiles",
    "chatRooms",
    "chatMessages"
  ]);
  const sendSseFrame = (res, eventName, data) => {
    try {
      res.write(`event: ${eventName}
data: ${JSON.stringify(data)}

`);
    } catch {
    }
  };
  setInterval(() => {
    for (const [cid, client] of realtimeClients.entries()) {
      try {
        client.res.write(": keepalive\n\n");
      } catch {
        realtimeClients.delete(cid);
      }
    }
  }, 25e3).unref();
  const emitRealtimeSignal = (input) => {
    const domains = Array.isArray(input.domains) ? Array.from(new Set(input.domains.filter((d) => VALID_REALTIME_DOMAINS.has(d)))) : [];
    const atMs = Date.now();
    if (!input.teacherUid || domains.length === 0) {
      return { deliveredCount: 0, atMs };
    }
    const scope = input.scope;
    const versionMap = domainVersionsByTeacher.get(input.teacherUid) || {};
    if (scope === "CLASS" || scope === "GRADE" || scope === "ALL_STUDENTS") {
      for (const dom of domains) {
        versionMap[dom] = atMs;
      }
      domainVersionsByTeacher.set(input.teacherUid, versionMap);
    }
    const targetUidSet = /* @__PURE__ */ new Set();
    if (input.targetUid) targetUidSet.add(String(input.targetUid));
    if (Array.isArray(input.targetUids)) {
      input.targetUids.slice(0, 30).forEach((u) => {
        if (u) targetUidSet.add(String(u));
      });
    }
    const payload = {
      eventId: crypto2.randomUUID(),
      atMs,
      scope,
      ...input.classId ? { classId: String(input.classId) } : {},
      ...input.gradeLevel ? { gradeLevel: input.gradeLevel } : {},
      domains,
      ...input.label ? { label: String(input.label).slice(0, 140) } : {}
    };
    let deliveredCount = 0;
    for (const client of realtimeClients.values()) {
      if (input.excludeUid && client.uid === input.excludeUid) continue;
      if (client.teacherUid && client.teacherUid !== input.teacherUid) continue;
      let matched = false;
      if (scope === "TEACHER") {
        matched = client.role === "OWNER" || client.role === "GURU";
      } else if (scope === "USER") {
        matched = targetUidSet.has(client.uid);
      } else if (scope === "CLASS") {
        matched = client.role === "SISWA" && Boolean(input.classId && client.classId === input.classId);
      } else if (scope === "GRADE") {
        matched = client.role === "SISWA" && Boolean(input.gradeLevel && client.gradeLevel === input.gradeLevel);
      } else if (scope === "ALL_STUDENTS") {
        matched = client.role === "SISWA";
      }
      if (matched) {
        sendSseFrame(client.res, "sync", payload);
        deliveredCount += 1;
      }
    }
    return { deliveredCount, atMs };
  };
  app.post("/api/uh/sync-keys", async (req, res) => {
    const teacher = await verifyAuthorizedTeacher(req);
    if (!teacher) {
      res.status(401).json({
        status: "error",
        code: "ERR_UNAUTHORIZED",
        message: "Autentikasi Guru / Pemilik diperlukan untuk menyinkronkan kunci jawaban.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    const { answerKeys } = req.body;
    if (!Array.isArray(answerKeys)) {
      res.status(400).json({
        status: "error",
        code: "ERR_VALIDATION",
        message: "Format kunci jawaban tidak valid.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    for (const k of answerKeys) {
      if (k.questionId && k.assessmentId && k.correctOption) {
        vaultState.uhKeysByQuestionId[k.questionId] = {
          questionId: k.questionId,
          assessmentId: k.assessmentId,
          correctOption: k.correctOption,
          explanation: k.explanation || ""
        };
        try {
          await db.insert(schema_exports.uhAnswerKeys).values({
            questionId: k.questionId,
            assessmentId: k.assessmentId,
            teacherUid: teacher.uid,
            correctOption: k.correctOption,
            explanation: k.explanation || "",
            createdAt: /* @__PURE__ */ new Date(),
            updatedAt: /* @__PURE__ */ new Date()
          }).onConflictDoUpdate({
            target: schema_exports.uhAnswerKeys.questionId,
            set: {
              assessmentId: k.assessmentId,
              correctOption: k.correctOption,
              explanation: k.explanation || "",
              updatedAt: /* @__PURE__ */ new Date()
            }
          });
        } catch (err) {
          console.warn("SQL uhAnswerKeys upsert warning:", err);
        }
      }
    }
    saveVaultState(vaultState);
    res.json({
      status: "ok",
      data: { syncedKeys: answerKeys.length },
      trace_id: crypto2.randomUUID()
    });
  });
  async function hydrateUhAnswerKeysFromSql(assessmentId, questionIds, preferSql = false) {
    const missingIds = questionIds.filter((qId) => !vaultState.uhKeysByQuestionId[qId]);
    if (!preferSql && missingIds.length === 0) return;
    try {
      const byAssRows = await db.select().from(schema_exports.uhAnswerKeys).where(eq2(schema_exports.uhAnswerKeys.assessmentId, assessmentId));
      let updated = false;
      byAssRows.forEach((d) => {
        const qId = String(d.questionId);
        const correctOption = String(d.correctOption || "");
        if (qId && ["A", "B", "C", "D", "E"].includes(correctOption)) {
          const prev = vaultState.uhKeysByQuestionId[qId];
          const nextExplanation = String(d.explanation || "");
          const nextAssessmentId = String(d.assessmentId || assessmentId);
          if (!prev || prev.correctOption !== correctOption || prev.explanation !== nextExplanation || prev.assessmentId !== nextAssessmentId) {
            vaultState.uhKeysByQuestionId[qId] = {
              questionId: qId,
              assessmentId: nextAssessmentId,
              correctOption,
              explanation: nextExplanation
            };
            updated = true;
          }
        }
      });
      const targetIds = preferSql ? questionIds : missingIds;
      const stillMissing = targetIds.filter(
        (qId) => preferSql || !vaultState.uhKeysByQuestionId[qId]
      );
      if (stillMissing.length > 0) {
        const directRows = await db.select().from(schema_exports.uhAnswerKeys).where(inArray2(schema_exports.uhAnswerKeys.questionId, stillMissing));
        directRows.forEach((d) => {
          const qId = String(d.questionId);
          const correctOption = String(d.correctOption || "");
          if (qId && ["A", "B", "C", "D", "E"].includes(correctOption)) {
            const prev = vaultState.uhKeysByQuestionId[qId];
            const nextExplanation = String(d.explanation || "");
            const nextAssessmentId = String(d.assessmentId || assessmentId);
            if (!prev || prev.correctOption !== correctOption || prev.explanation !== nextExplanation || prev.assessmentId !== nextAssessmentId) {
              vaultState.uhKeysByQuestionId[qId] = {
                questionId: qId,
                assessmentId: nextAssessmentId,
                correctOption,
                explanation: nextExplanation
              };
              updated = true;
            }
          }
        });
      }
      if (updated) {
        saveVaultState(vaultState);
      }
    } catch (err) {
      console.warn("SQL uhAnswerKeys fallback error:", err);
    }
  }
  app.post("/api/uh/submit-attempt", async (req, res) => {
    const {
      requestId,
      assessmentId,
      questionIds = [],
      answers = {},
      mode = "UH",
      mustSubmitByIso,
      autoSubmitted = false,
      idToken,
      isSimulation = false,
      attemptId,
      attemptKind = "UTAMA",
      studentId,
      classId,
      semesterId
    } = req.body;
    const isLiveOfficialUh = mode === "UH" && !isSimulation;
    let verifiedCaller = null;
    if (isLiveOfficialUh) {
      verifiedCaller = await verifyBearerCaller(req);
      if (!verifiedCaller && idToken) {
        verifiedCaller = await verifyFirebaseIdToken(String(idToken));
      }
      if (!verifiedCaller) {
        res.status(401).json({
          status: "error",
          code: "ERR_UNAUTHORIZED",
          message: "Sesi login Anda tidak valid untuk mengirim jawaban ujian.",
          trace_id: crypto2.randomUUID()
        });
        return;
      }
    } else if (idToken || req.headers.authorization) {
      verifiedCaller = await verifyBearerCaller(req);
    }
    if (requestId && vaultState.idempotencyMap[requestId]) {
      res.json({
        status: "ok",
        data: vaultState.idempotencyMap[requestId].result,
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    if (requestId) {
      try {
        const [idemRow] = await db.select().from(schema_exports.idempotencyRecords).where(eq2(schema_exports.idempotencyRecords.requestId, requestId)).limit(1);
        if (idemRow?.result && (!isLiveOfficialUh || idemRow.actorUid === verifiedCaller?.uid)) {
          res.json({
            status: "ok",
            data: idemRow.result,
            trace_id: crypto2.randomUUID()
          });
          return;
        }
      } catch {
      }
    }
    if (!assessmentId || !Array.isArray(questionIds) || questionIds.length === 0) {
      res.status(400).json({
        status: "error",
        code: "ERR_VALIDATION",
        message: "Daftar soal ujian tidak ditemukan.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    let authoritativeAttemptRow;
    if (isLiveOfficialUh && attemptId && verifiedCaller) {
      try {
        const [attRow] = await db.select().from(schema_exports.uhAttempts).where(eq2(schema_exports.uhAttempts.attemptId, String(attemptId))).limit(1);
        if (attRow) {
          if (attRow.studentUid !== verifiedCaller.uid) {
            res.status(403).json({
              status: "error",
              code: "ERR_FORBIDDEN",
              message: "Anda tidak memiliki izin mengirim attempt ujian ini.",
              trace_id: crypto2.randomUUID()
            });
            return;
          }
          if (attRow.status === "TERKIRIM" || attRow.status === "OTOMATIS_TERKIRIM") {
            res.status(409).json({
              status: "error",
              code: "ERR_ALREADY_SUBMITTED",
              message: "Jawaban ujian untuk sesi ini sudah pernah dikirim dan dinilai.",
              trace_id: crypto2.randomUUID()
            });
            return;
          }
          authoritativeAttemptRow = attRow;
        }
      } catch (err) {
        console.warn("UH attempt pre-check SQL warning:", err);
      }
    }
    await hydrateUhAnswerKeysFromSql(assessmentId, questionIds, !isSimulation);
    const effectiveDeadlineIso = authoritativeAttemptRow?.mustSubmitByIso || mustSubmitByIso;
    const serverNowMs = Date.now();
    const deadlineMs = effectiveDeadlineIso ? new Date(effectiveDeadlineIso).getTime() : serverNowMs + 6e4;
    const isPastWindow = !Number.isNaN(deadlineMs) && serverNowMs > deadlineMs + 15e3;
    let correctCount = 0;
    const practiceFeedback = [];
    for (const qId of questionIds) {
      const key = vaultState.uhKeysByQuestionId[qId];
      const chosen = String(answers[qId] || "").toUpperCase();
      const isCorrect = Boolean(key && chosen && chosen === key.correctOption);
      if (isCorrect) correctCount += 1;
      if (mode === "LATIHAN" && key) {
        practiceFeedback.push({
          questionId: qId,
          isCorrect,
          correctOption: key.correctOption,
          explanation: key.explanation || ""
        });
      }
    }
    const computedScore = Math.round(correctCount / questionIds.length * 1e4) / 100;
    const submittedAtIso = new Date(serverNowMs).toISOString();
    const finalStatus = autoSubmitted || isPastWindow ? "OTOMATIS_TERKIRIM" : "TERKIRIM";
    let scorePersistedToFirestore = false;
    let attemptPersistedToFirestore = false;
    let persistedEffectiveScore = computedScore;
    let persistedPublished = true;
    let shouldCacheIdempotency = true;
    let verifiedActorUid = verifiedCaller?.uid || "anonymous";
    if (isLiveOfficialUh && verifiedCaller) {
      const verified = verifiedCaller;
      verifiedActorUid = verified.uid;
      try {
        let stuRow = studentId ? (await db.select().from(schema_exports.students).where(eq2(schema_exports.students.studentId, String(studentId))).limit(1))[0] : void 0;
        if (!stuRow || stuRow.studentUid !== verified.uid) {
          const [byUidRow] = await db.select().from(schema_exports.students).where(and2(eq2(schema_exports.students.studentUid, verified.uid), eq2(schema_exports.students.status, "AKTIF"))).limit(1);
          stuRow = byUidRow;
        }
        const [assRow] = await db.select().from(schema_exports.assessments).where(eq2(schema_exports.assessments.assessmentId, assessmentId)).limit(1);
        if (stuRow && assRow) {
          if (stuRow.studentUid === verified.uid && stuRow.status === "AKTIF" && assRow.type === "UH" && assRow.uhMethod === "DARING") {
            const trustedStudentId = String(stuRow.studentId);
            const trustedTeacherUid = String(assRow.teacherUid || stuRow.teacherUid || "");
            const trustedSemesterId = String(assRow.semesterId || semesterId || "");
            const trustedClassId = String(stuRow.activeClassId || classId || "");
            const gradeLevel = stuRow.activeGradeLevel || assRow.gradeLevel || "X";
            if (trustedTeacherUid && trustedSemesterId && trustedClassId) {
              const [dlRow] = await db.select().from(schema_exports.classDeadlines).where(
                and2(
                  eq2(schema_exports.classDeadlines.assessmentId, assessmentId),
                  eq2(schema_exports.classDeadlines.classId, trustedClassId)
                )
              ).limit(1);
              if (dlRow) {
                persistedPublished = Boolean(dlRow.scoresPublished);
              }
              let kkm = 75;
              const [settingRow] = await db.select().from(schema_exports.systemSettings).where(eq2(schema_exports.systemSettings.settingKey, "grading")).limit(1);
              if (settingRow) {
                kkm = gradeLevel === "X" ? Number(settingRow.kkmX ?? 75) : gradeLevel === "XI" ? Number(settingRow.kkmXI ?? 76) : Number(settingRow.kkmXII ?? 77);
              }
              const scoreId = `${assessmentId}_${trustedStudentId}`;
              const [existingScore] = await db.select().from(schema_exports.assessmentScores).where(eq2(schema_exports.assessmentScores.scoreId, scoreId)).limit(1);
              if (attemptKind === "REMEDIAL" && existingScore) {
                const orig = Number(existingScore.originalScore ?? existingScore.rawScore ?? computedScore);
                const capped = Math.min(computedScore, kkm);
                persistedEffectiveScore = Math.round(Math.max(orig, capped) * 100) / 100;
                persistedPublished = existingScore.isPublishedToStudent !== void 0 ? Boolean(existingScore.isPublishedToStudent) : persistedPublished;
                await db.update(schema_exports.assessmentScores).set({
                  remedialScore: computedScore,
                  effectiveScore: persistedEffectiveScore,
                  studentUid: verified.uid,
                  updatedAt: /* @__PURE__ */ new Date()
                }).where(eq2(schema_exports.assessmentScores.scoreId, scoreId));
              } else {
                await db.insert(schema_exports.assessmentScores).values({
                  scoreId,
                  assessmentId,
                  assessmentType: "UH",
                  semesterId: trustedSemesterId,
                  classId: trustedClassId,
                  studentId: trustedStudentId,
                  studentUid: verified.uid,
                  teacherUid: trustedTeacherUid,
                  rawScore: computedScore,
                  penaltyAppliedPercent: 0,
                  originalScore: computedScore,
                  effectiveScore: computedScore,
                  teacherComment: "Dinilai otomatis oleh sistem ujian daring.",
                  isPublishedToStudent: persistedPublished,
                  createdAt: existingScore?.createdAt || /* @__PURE__ */ new Date(),
                  updatedAt: /* @__PURE__ */ new Date()
                }).onConflictDoUpdate({
                  target: schema_exports.assessmentScores.scoreId,
                  set: {
                    rawScore: computedScore,
                    penaltyAppliedPercent: 0,
                    originalScore: computedScore,
                    effectiveScore: computedScore,
                    studentUid: verified.uid,
                    teacherComment: "Dinilai otomatis oleh sistem ujian daring.",
                    isPublishedToStudent: persistedPublished,
                    updatedAt: /* @__PURE__ */ new Date()
                  }
                });
              }
              if (attemptId && authoritativeAttemptRow) {
                await db.update(schema_exports.uhAttempts).set({
                  status: finalStatus,
                  submittedAtIso,
                  computedScore,
                  submitRequestId: requestId || "",
                  updatedAt: /* @__PURE__ */ new Date()
                }).where(eq2(schema_exports.uhAttempts.attemptId, String(attemptId)));
                attemptPersistedToFirestore = true;
              } else if (attemptId) {
                const [attRow] = await db.select().from(schema_exports.uhAttempts).where(eq2(schema_exports.uhAttempts.attemptId, String(attemptId))).limit(1);
                if (attRow && attRow.studentUid === verified.uid) {
                  await db.update(schema_exports.uhAttempts).set({
                    status: finalStatus,
                    submittedAtIso,
                    computedScore,
                    submitRequestId: requestId || "",
                    updatedAt: /* @__PURE__ */ new Date()
                  }).where(eq2(schema_exports.uhAttempts.attemptId, String(attemptId)));
                  attemptPersistedToFirestore = true;
                }
              }
              scorePersistedToFirestore = true;
              invalidateTeacherSqlCache(trustedTeacherUid);
              emitRealtimeSignal({
                teacherUid: trustedTeacherUid,
                scope: "TEACHER",
                domains: ["scores", "uhAttempts", "reportGrades"],
                label: "Nilai UH Daring masuk",
                excludeUid: verified.uid
              });
            }
          }
        }
      } catch (persistErr) {
        console.error("Gagal menyimpan nilai UH otomatis ke Cloud SQL:", persistErr);
        shouldCacheIdempotency = false;
      }
      if (!scorePersistedToFirestore) {
        shouldCacheIdempotency = false;
      }
    }
    const resultPayload = {
      computedScore,
      effectiveScore: persistedEffectiveScore,
      isPublishedToStudent: persistedPublished,
      scorePersistedToFirestore,
      attemptPersistedToFirestore,
      correctCount,
      totalQuestions: questionIds.length,
      submittedAtIso,
      status: finalStatus,
      ...mode === "LATIHAN" ? { practiceFeedback } : {}
    };
    if (requestId && shouldCacheIdempotency) {
      vaultState.idempotencyMap[requestId] = { createdAtMs: serverNowMs, result: resultPayload };
      saveVaultState(vaultState);
      try {
        await db.insert(schema_exports.idempotencyRecords).values({
          requestId,
          actorUid: verifiedActorUid,
          operation: mode === "UH" ? "UH_SUBMIT" : "PRACTICE_SUBMIT",
          result: resultPayload,
          createdAt: /* @__PURE__ */ new Date()
        }).onConflictDoNothing();
      } catch {
      }
    }
    res.json({
      status: "ok",
      data: resultPayload,
      trace_id: crypto2.randomUUID()
    });
  });
  const getUploadSessionSecretKey = () => {
    const raw = process.env.UPLOAD_SESSION_SECRET || process.env.GOOGLE_DRIVE_CLIENT_SECRET || process.env.FIREBASE_SERVICE_ACCOUNT_JSON || firebase_applet_config_default.apiKey || "kelas-pai-digital-upload-session-key";
    return crypto2.createHash("sha256").update(raw).digest();
  };
  const sealDriveUploadSession = (payload) => {
    const iv = crypto2.randomBytes(12);
    const cipher = crypto2.createCipheriv("aes-256-gcm", getUploadSessionSecretKey(), iv);
    const plaintext = Buffer.from(JSON.stringify(payload), "utf-8");
    const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    const tag = cipher.getAuthTag();
    return Buffer.concat([iv, tag, ciphertext]).toString("base64url");
  };
  const openDriveUploadSession = (token) => {
    try {
      const raw = Buffer.from(token, "base64url");
      if (raw.length <= 28) return null;
      const iv = raw.subarray(0, 12);
      const tag = raw.subarray(12, 28);
      const ciphertext = raw.subarray(28);
      const decipher = crypto2.createDecipheriv("aes-256-gcm", getUploadSessionSecretKey(), iv);
      decipher.setAuthTag(tag);
      const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf-8");
      const parsed = JSON.parse(decrypted);
      if (!parsed.uploadUrl || !parsed.fileId || parsed.expMs < Date.now()) {
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  };
  const signBackupDownloadToken = (fileName) => {
    const exp = Date.now() + 15 * 60 * 1e3;
    const payload = `${fileName}:${exp}`;
    const sig = crypto2.createHmac("sha256", getUploadSessionSecretKey()).update(payload).digest("base64url");
    return `${exp}.${sig}`;
  };
  const verifyBackupDownloadToken = (fileName, token) => {
    try {
      const [expStr, sig] = String(token || "").split(".");
      const exp = Number(expStr);
      if (!sig || !Number.isFinite(exp) || exp < Date.now()) return false;
      const expectedSig = crypto2.createHmac("sha256", getUploadSessionSecretKey()).update(`${fileName}:${exp}`).digest("base64url");
      const a = Buffer.from(sig);
      const b = Buffer.from(expectedSig);
      return a.length === b.length && crypto2.timingSafeEqual(a, b);
    } catch {
      return false;
    }
  };
  const sanitizeDriveFolderLabel = (raw, maxLen = 60) => raw.trim().replace(/[^a-zA-Z0-9\s._-]/g, " ").replace(/\s+/g, " ").trim().slice(0, maxLen);
  const sanitizeDriveFileSegment = (raw, maxLen = 40) => raw.trim().replace(/[^a-zA-Z0-9\s_-]/g, "").replace(/\s+/g, "_").replace(/_+/g, "_").replace(/^_+|_+$/g, "").slice(0, maxLen);
  const resolveUploadContextMetadata = async (params) => {
    const isPermanentCategory = params.category === "PROFILE_PHOTO" || params.category === "MATERIAL_ATTACHMENT" || params.category === "ARTICLE_INLINE_MEDIA" || params.category === "GRADE_EXPORT_ARCHIVE" || params.category === "FIRESTORE_BACKUP" || params.isPinned;
    const retentionPolicy = isPermanentCategory ? "PERMANENT" : "PURGE_30D_AFTER_CLOSE";
    const fileId = `fil_${Date.now()}_${crypto2.randomBytes(4).toString("hex")}`;
    const safeName = params.originalName.replace(/[^a-zA-Z0-9._\-\s]/g, "_").slice(0, 160);
    const shortToken = fileId.split("_").pop() || crypto2.randomBytes(4).toString("hex");
    let resolvedStudentName = params.studentName.trim();
    let resolvedClassName = params.className.trim();
    if ((!resolvedStudentName || !resolvedClassName) && params.ownerStudentId) {
      const cachedStudent = Object.values(vaultState.studentAuthByNis).find(
        (st) => st.studentId === params.ownerStudentId
      );
      if (cachedStudent) {
        if (!resolvedStudentName) resolvedStudentName = cachedStudent.fullName || "";
        if (!resolvedClassName) resolvedClassName = cachedStudent.className || "";
      }
      if (!resolvedStudentName || !resolvedClassName) {
        try {
          const [sRow] = await db.select({ fullName: schema_exports.students.fullName, activeClassName: schema_exports.students.activeClassName }).from(schema_exports.students).where(eq2(schema_exports.students.studentId, params.ownerStudentId)).limit(1);
          if (sRow) {
            if (!resolvedStudentName) resolvedStudentName = String(sRow.fullName || "");
            if (!resolvedClassName) resolvedClassName = String(sRow.activeClassName || "");
          }
        } catch {
        }
      }
    }
    const studentSeg = sanitizeDriveFileSegment(resolvedStudentName, 40);
    const taskSeg = sanitizeDriveFileSegment(params.assessmentTitle, 36);
    const isStudentSubmissionFile = params.category === "STUDENT_SUBMISSION" || params.category === "PORTFOLIO";
    const driveUploadFileName = isStudentSubmissionFile && studentSeg ? [studentSeg, taskSeg, shortToken, safeName].filter(Boolean).join("_") : `${fileId}_${safeName}`;
    return {
      retentionPolicy,
      fileId,
      safeName,
      resolvedClassName,
      driveUploadFileName
    };
  };
  const resolveDriveTargetFolder = async (accessToken, category, isPinned, resolvedClassName) => {
    const folders = await ensureStructuredDriveHierarchy(accessToken);
    let targetFolder = category === "PORTFOLIO" || category === "STUDENT_SUBMISSION" && isPinned ? folders.PORTFOLIO : folders[category] || folders.STUDENT_SUBMISSION;
    if (category === "STUDENT_SUBMISSION" && !isPinned) {
      const safeClassFolder = sanitizeDriveFolderLabel(resolvedClassName, 60);
      if (safeClassFolder) {
        targetFolder = await ensureDriveFolder(
          accessToken,
          safeClassFolder,
          folders.STUDENT_SUBMISSION
        );
      }
    }
    return targetFolder;
  };
  app.post("/api/files/drive-upload-session", async (req, res) => {
    try {
      const caller = await verifyBearerCaller(req);
      if (!caller) {
        res.status(401).json({
          status: "error",
          code: "ERR_UNAUTHORIZED",
          message: "Silakan masuk terlebih dahulu sebelum mengunggah berkas.",
          trace_id: crypto2.randomUUID()
        });
        return;
      }
      const {
        requestId = "",
        fileName = "",
        mimeType = "",
        sizeBytes = 0,
        headBase64 = "",
        category = "STUDENT_SUBMISSION",
        semesterId = "",
        ownerStudentId = "",
        studentName = "",
        className = "",
        assessmentTitle = "",
        isPinned = false
      } = req.body;
      const isTeacher = await isCallerAuthorizedTeacher(caller);
      let effectiveOwnerStudentId = String(ownerStudentId || "").trim();
      if (!isTeacher) {
        const studentAllowedCategories = /* @__PURE__ */ new Set(["PROFILE_PHOTO", "STUDENT_SUBMISSION", "PORTFOLIO"]);
        if (!studentAllowedCategories.has(category)) {
          res.status(403).json({
            status: "error",
            code: "ERR_FORBIDDEN",
            message: "Siswa tidak memiliki izin mengunggah kategori berkas ini.",
            trace_id: crypto2.randomUUID()
          });
          return;
        }
        const [stuRow] = await db.select({ studentId: schema_exports.students.studentId }).from(schema_exports.students).where(and2(eq2(schema_exports.students.studentUid, caller.uid), eq2(schema_exports.students.status, "AKTIF"))).limit(1);
        if (!stuRow) {
          res.status(403).json({
            status: "error",
            code: "ERR_FORBIDDEN",
            message: "Akun siswa aktif diperlukan untuk mengunggah berkas.",
            trace_id: crypto2.randomUUID()
          });
          return;
        }
        if (effectiveOwnerStudentId && effectiveOwnerStudentId !== stuRow.studentId) {
          res.status(403).json({
            status: "error",
            code: "ERR_FORBIDDEN",
            message: "Anda hanya dapat mengunggah berkas untuk akun siswa Anda sendiri.",
            trace_id: crypto2.randomUUID()
          });
          return;
        }
        if (category === "STUDENT_SUBMISSION" || category === "PORTFOLIO") {
          effectiveOwnerStudentId = stuRow.studentId;
        }
      }
      const trustedUploadedByUid = caller.uid;
      if (requestId && vaultState.idempotencyMap[requestId]) {
        res.json({
          status: "ok",
          data: {
            mode: "ALREADY_COMPLETED",
            entry: vaultState.idempotencyMap[requestId].result
          },
          trace_id: crypto2.randomUUID()
        });
        return;
      }
      const numSize = Number(sizeBytes);
      if (!fileName || !Number.isFinite(numSize) || numSize <= 0) {
        res.status(400).json({
          status: "error",
          code: "ERR_VALIDATION",
          message: "Informasi berkas tidak valid.",
          trace_id: crypto2.randomUUID()
        });
        return;
      }
      if (numSize > MAX_FILE_BYTES) {
        res.status(413).json({
          status: "error",
          code: "ERR_FILE_TOO_LARGE",
          message: "Ukuran berkas melebihi batas maksimal 25 MB.",
          trace_id: crypto2.randomUUID()
        });
        return;
      }
      const canonicalMime = resolveCanonicalUploadMime(mimeType, fileName);
      const headBuf = Buffer.from(String(headBase64 || ""), "base64");
      if (!ALLOWED_MIME_TYPES.has(canonicalMime) || !hasValidMagicBytes(headBuf, canonicalMime)) {
        res.status(415).json({
          status: "error",
          code: "ERR_FILE_TYPE",
          message: "Jenis berkas tidak diizinkan atau struktur biner berkas tidak sesuai (gunakan PDF, JPG, PNG, WEBP, DOC/DOCX, PPT/PPTX, atau XLSX asli).",
          trace_id: crypto2.randomUUID()
        });
        return;
      }
      if (category === "PROFILE_PHOTO") {
        const profileImageMimes = /* @__PURE__ */ new Set(["image/jpeg", "image/png", "image/webp"]);
        if (!profileImageMimes.has(canonicalMime)) {
          res.status(415).json({
            status: "error",
            code: "ERR_FILE_TYPE",
            message: "Foto profil harus berupa gambar JPG, PNG, atau WEBP.",
            trace_id: crypto2.randomUUID()
          });
          return;
        }
        if (numSize > 5 * 1024 * 1024) {
          res.status(413).json({
            status: "error",
            code: "ERR_FILE_TOO_LARGE",
            message: "Ukuran foto profil maksimal 5 MB.",
            trace_id: crypto2.randomUUID()
          });
          return;
        }
      }
      const pinnedBool = Boolean(isPinned);
      const ctx = await resolveUploadContextMetadata({
        originalName: fileName,
        category,
        ownerStudentId: effectiveOwnerStudentId,
        studentName,
        className,
        assessmentTitle,
        isPinned: pinnedBool
      });
      const initiateDriveSession = async (tokenToUse) => {
        const targetFolder = await resolveDriveTargetFolder(
          tokenToUse,
          category,
          pinnedBool,
          ctx.resolvedClassName
        );
        const initRes = await fetch(
          "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable",
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${tokenToUse}`,
              "Content-Type": "application/json; charset=UTF-8",
              "X-Upload-Content-Type": canonicalMime,
              "X-Upload-Content-Length": String(numSize)
            },
            body: JSON.stringify({
              name: ctx.driveUploadFileName,
              parents: [targetFolder]
            }),
            signal: AbortSignal.timeout(15e3)
          }
        );
        if (initRes.status === 401) throw new Error("DRIVE_UNAUTHORIZED");
        const location = initRes.headers.get("location");
        if (!initRes.ok || !location) {
          const errText = await initRes.text().catch(() => "");
          throw new Error(
            `Gagal memulai sesi unggah Google Drive (HTTP ${initRes.status}): ${errText.slice(0, 120)}`
          );
        }
        return location;
      };
      let driveToken = await getOwnerDriveAccessToken();
      let uploadUrl = null;
      if (driveToken) {
        try {
          uploadUrl = await initiateDriveSession(driveToken);
        } catch (err) {
          console.warn("Sesi Drive ke-1 gagal, menyegarkan token:", err);
          invalidateDriveAuthCaches();
          driveToken = await getOwnerDriveAccessToken(true);
          if (driveToken) {
            try {
              uploadUrl = await initiateDriveSession(driveToken);
            } catch (retryErr) {
              console.warn("Sesi resumable Drive gagal setelah refresh:", retryErr);
            }
          }
        }
      }
      if (!uploadUrl) {
        res.json({
          status: "ok",
          data: {
            mode: "SERVER_PROXY",
            chunkSizeBytes: DRIVE_CHUNK_BYTES
          },
          trace_id: crypto2.randomUUID()
        });
        return;
      }
      const sessionToken = sealDriveUploadSession({
        uploadUrl,
        fileId: ctx.fileId,
        safeName: ctx.safeName,
        canonicalMime,
        sizeBytes: numSize,
        category,
        retentionPolicy: ctx.retentionPolicy,
        isPinned: pinnedBool,
        semesterId,
        ownerStudentId: effectiveOwnerStudentId,
        uploadedByUid: trustedUploadedByUid,
        requestId,
        expMs: Date.now() + 30 * 60 * 1e3
      });
      res.json({
        status: "ok",
        data: {
          mode: "CHUNKED_DRIVE",
          sessionToken,
          fileId: ctx.fileId,
          chunkSizeBytes: DRIVE_CHUNK_BYTES
        },
        trace_id: crypto2.randomUUID()
      });
    } catch (err) {
      res.status(500).json({
        status: "error",
        code: "ERR_INTERNAL",
        message: err instanceof Error ? err.message : "Gagal menyiapkan sesi unggah Google Drive.",
        trace_id: crypto2.randomUUID()
      });
    }
  });
  app.post(
    "/api/files/drive-upload-chunk",
    express2.raw({ type: "application/octet-stream", limit: "4mb" }),
    async (req, res) => {
      try {
        const sessionToken = String(req.headers["x-upload-session"] || "");
        const startByte = Number(req.headers["x-chunk-start"]);
        const endByte = Number(req.headers["x-chunk-end"]);
        const session = openDriveUploadSession(sessionToken);
        if (!session) {
          res.status(401).json({
            status: "error",
            code: "ERR_SESSION_EXPIRED",
            message: "Sesi unggah berakhir atau tidak valid. Silakan pilih berkas dan kirim ulang.",
            trace_id: crypto2.randomUUID()
          });
          return;
        }
        const chunkBuf = Buffer.isBuffer(req.body) ? req.body : Buffer.from(req.body || "");
        if (!Number.isInteger(startByte) || !Number.isInteger(endByte) || startByte < 0 || endByte < startByte || endByte >= session.sizeBytes || endByte - startByte + 1 !== chunkBuf.length || chunkBuf.length === 0) {
          res.status(400).json({
            status: "error",
            code: "ERR_VALIDATION",
            message: "Potongan data berkas tidak valid.",
            trace_id: crypto2.randomUUID()
          });
          return;
        }
        const drivePutRes = await fetch(session.uploadUrl, {
          method: "PUT",
          headers: {
            "Content-Type": session.canonicalMime,
            "Content-Length": String(chunkBuf.length),
            "Content-Range": `bytes ${startByte}-${endByte}/${session.sizeBytes}`
          },
          body: new Uint8Array(chunkBuf),
          signal: AbortSignal.timeout(45e3)
        });
        if (drivePutRes.status === 308) {
          res.json({
            status: "ok",
            data: {
              completed: false,
              nextOffset: endByte + 1
            },
            trace_id: crypto2.randomUUID()
          });
          return;
        }
        if (!drivePutRes.ok) {
          const errText = await drivePutRes.text().catch(() => "");
          res.status(drivePutRes.status >= 400 && drivePutRes.status < 600 ? drivePutRes.status : 502).json({
            status: "error",
            code: "ERR_DRIVE_UPLOAD",
            message: `Google Drive menolak potongan berkas (HTTP ${drivePutRes.status}): ${errText.slice(0, 120)}`,
            trace_id: crypto2.randomUUID()
          });
          return;
        }
        const uploaded = await drivePutRes.json();
        if (!uploaded.id) {
          res.status(502).json({
            status: "error",
            code: "ERR_DRIVE_UPLOAD",
            message: "Google Drive tidak mengembalikan ID berkas setelah unggahan selesai.",
            trace_id: crypto2.randomUUID()
          });
          return;
        }
        const entry = {
          fileId: session.fileId,
          driveFileId: uploaded.id,
          storageBackend: "GOOGLE_DRIVE",
          originalName: session.safeName,
          mimeType: session.canonicalMime,
          sizeBytes: session.sizeBytes,
          category: session.category,
          retentionPolicy: session.retentionPolicy,
          isPinned: session.isPinned,
          semesterId: session.semesterId,
          ownerStudentId: session.ownerStudentId,
          uploadedByUid: session.uploadedByUid,
          status: "ACTIVE",
          purgeEligibleAfterIso: "",
          createdAtIso: (/* @__PURE__ */ new Date()).toISOString()
        };
        try {
          await db.insert(schema_exports.files).values({
            fileId: session.fileId,
            driveFileId: uploaded.id,
            teacherUid: session.uploadedByUid || "system",
            ownerStudentId: session.ownerStudentId || null,
            semesterId: session.semesterId || null,
            category: session.category,
            retentionPolicy: session.retentionPolicy,
            isPinned: Boolean(session.isPinned),
            originalName: session.safeName,
            mimeType: session.canonicalMime,
            sizeBytes: session.sizeBytes,
            status: "ACTIVE",
            purgeEligibleAfterIso: "",
            storageBackend: "GOOGLE_DRIVE",
            createdAt: /* @__PURE__ */ new Date(),
            updatedAt: /* @__PURE__ */ new Date()
          }).onConflictDoUpdate({
            target: schema_exports.files.fileId,
            set: {
              driveFileId: uploaded.id,
              status: "ACTIVE",
              updatedAt: /* @__PURE__ */ new Date()
            }
          });
        } catch (sqlErr) {
          console.warn("Non-fatal Cloud SQL file metadata save:", sqlErr);
        }
        vaultState.filesById[session.fileId] = entry;
        if (session.requestId) {
          vaultState.idempotencyMap[session.requestId] = { createdAtMs: Date.now(), result: entry };
        }
        saveVaultState(vaultState);
        res.json({
          status: "ok",
          data: {
            completed: true,
            entry
          },
          trace_id: crypto2.randomUUID()
        });
      } catch (err) {
        res.status(500).json({
          status: "error",
          code: "ERR_INTERNAL",
          message: err instanceof Error ? err.message : "Gagal mengirim potongan berkas ke Google Drive.",
          trace_id: crypto2.randomUUID()
        });
      }
    }
  );
  app.post("/api/files/upload", upload.single("file"), async (req, res) => {
    try {
      const caller = await verifyBearerCaller(req);
      if (!caller) {
        res.status(401).json({
          status: "error",
          code: "ERR_UNAUTHORIZED",
          message: "Silakan masuk terlebih dahulu sebelum mengunggah berkas.",
          trace_id: crypto2.randomUUID()
        });
        return;
      }
      const file = req.file;
      const {
        requestId,
        category = "STUDENT_SUBMISSION",
        semesterId = "",
        ownerStudentId = "",
        studentName = "",
        className = "",
        assessmentTitle = "",
        isPinned = "false"
      } = req.body;
      const isTeacher = await isCallerAuthorizedTeacher(caller);
      let effectiveOwnerStudentId = String(ownerStudentId || "").trim();
      if (!isTeacher) {
        const studentAllowedCategories = /* @__PURE__ */ new Set(["PROFILE_PHOTO", "STUDENT_SUBMISSION", "PORTFOLIO"]);
        if (!studentAllowedCategories.has(category)) {
          res.status(403).json({
            status: "error",
            code: "ERR_FORBIDDEN",
            message: "Siswa tidak memiliki izin mengunggah kategori berkas ini.",
            trace_id: crypto2.randomUUID()
          });
          return;
        }
        const [stuRow] = await db.select({ studentId: schema_exports.students.studentId }).from(schema_exports.students).where(and2(eq2(schema_exports.students.studentUid, caller.uid), eq2(schema_exports.students.status, "AKTIF"))).limit(1);
        if (!stuRow) {
          res.status(403).json({
            status: "error",
            code: "ERR_FORBIDDEN",
            message: "Akun siswa aktif diperlukan untuk mengunggah berkas.",
            trace_id: crypto2.randomUUID()
          });
          return;
        }
        if (effectiveOwnerStudentId && effectiveOwnerStudentId !== stuRow.studentId) {
          res.status(403).json({
            status: "error",
            code: "ERR_FORBIDDEN",
            message: "Anda hanya dapat mengunggah berkas untuk akun siswa Anda sendiri.",
            trace_id: crypto2.randomUUID()
          });
          return;
        }
        if (category === "STUDENT_SUBMISSION" || category === "PORTFOLIO") {
          effectiveOwnerStudentId = stuRow.studentId;
        }
      }
      const trustedUploadedByUid = caller.uid;
      if (requestId && vaultState.idempotencyMap[requestId]) {
        res.json({
          status: "ok",
          data: vaultState.idempotencyMap[requestId].result,
          trace_id: crypto2.randomUUID()
        });
        return;
      }
      if (!file) {
        res.status(400).json({
          status: "error",
          code: "ERR_VALIDATION",
          message: "Berkas tidak ditemukan pada permintaan unggah.",
          trace_id: crypto2.randomUUID()
        });
        return;
      }
      if (file.size > MAX_FILE_BYTES) {
        res.status(413).json({
          status: "error",
          code: "ERR_FILE_TOO_LARGE",
          message: "Ukuran berkas melebihi batas maksimal 25 MB.",
          trace_id: crypto2.randomUUID()
        });
        return;
      }
      const canonicalMime = resolveCanonicalUploadMime(file.mimetype, file.originalname);
      if (!ALLOWED_MIME_TYPES.has(canonicalMime) || !hasValidMagicBytes(file.buffer, canonicalMime)) {
        res.status(415).json({
          status: "error",
          code: "ERR_FILE_TYPE",
          message: "Jenis berkas tidak diizinkan atau struktur biner berkas tidak sesuai (gunakan PDF, JPG, PNG, WEBP, DOC/DOCX, PPT/PPTX, atau XLSX asli).",
          trace_id: crypto2.randomUUID()
        });
        return;
      }
      if (category === "PROFILE_PHOTO") {
        const profileImageMimes = /* @__PURE__ */ new Set(["image/jpeg", "image/png", "image/webp"]);
        if (!profileImageMimes.has(canonicalMime)) {
          res.status(415).json({
            status: "error",
            code: "ERR_FILE_TYPE",
            message: "Foto profil harus berupa gambar JPG, PNG, atau WEBP.",
            trace_id: crypto2.randomUUID()
          });
          return;
        }
        if (file.size > 5 * 1024 * 1024) {
          res.status(413).json({
            status: "error",
            code: "ERR_FILE_TOO_LARGE",
            message: "Ukuran foto profil maksimal 5 MB.",
            trace_id: crypto2.randomUUID()
          });
          return;
        }
      }
      const pinnedBool = isPinned === "true";
      const isPermanentCategory = category === "PROFILE_PHOTO" || category === "MATERIAL_ATTACHMENT" || category === "ARTICLE_INLINE_MEDIA" || category === "GRADE_EXPORT_ARCHIVE" || category === "FIRESTORE_BACKUP" || pinnedBool;
      const retentionPolicy = isPermanentCategory ? "PERMANENT" : "PURGE_30D_AFTER_CLOSE";
      const fileId = `fil_${Date.now()}_${crypto2.randomBytes(4).toString("hex")}`;
      const safeName = file.originalname.replace(/[^a-zA-Z0-9._\-\s]/g, "_").slice(0, 160);
      const shortToken = fileId.split("_").pop() || crypto2.randomBytes(4).toString("hex");
      const sanitizeDriveFolderLabel2 = (raw, maxLen = 60) => raw.trim().replace(/[^a-zA-Z0-9\s._-]/g, " ").replace(/\s+/g, " ").trim().slice(0, maxLen);
      const sanitizeDriveFileSegment2 = (raw, maxLen = 40) => raw.trim().replace(/[^a-zA-Z0-9\s_-]/g, "").replace(/\s+/g, "_").replace(/_+/g, "_").replace(/^_+|_+$/g, "").slice(0, maxLen);
      let resolvedStudentName = studentName.trim();
      let resolvedClassName = className.trim();
      if ((!resolvedStudentName || !resolvedClassName) && effectiveOwnerStudentId) {
        const cachedStudent = Object.values(vaultState.studentAuthByNis).find(
          (st) => st.studentId === effectiveOwnerStudentId
        );
        if (cachedStudent) {
          if (!resolvedStudentName) resolvedStudentName = cachedStudent.fullName || "";
          if (!resolvedClassName) resolvedClassName = cachedStudent.className || "";
        }
        if (!resolvedStudentName || !resolvedClassName) {
          try {
            const [sRow] = await db.select({ fullName: schema_exports.students.fullName, activeClassName: schema_exports.students.activeClassName }).from(schema_exports.students).where(eq2(schema_exports.students.studentId, effectiveOwnerStudentId)).limit(1);
            if (sRow) {
              if (!resolvedStudentName) resolvedStudentName = String(sRow.fullName || "");
              if (!resolvedClassName) resolvedClassName = String(sRow.activeClassName || "");
            }
          } catch {
          }
        }
      }
      const studentSeg = sanitizeDriveFileSegment2(resolvedStudentName, 40);
      const taskSeg = sanitizeDriveFileSegment2(assessmentTitle, 36);
      const isStudentSubmissionFile = category === "STUDENT_SUBMISSION" || category === "PORTFOLIO";
      const driveUploadFileName = isStudentSubmissionFile && studentSeg ? [studentSeg, taskSeg, shortToken, safeName].filter(Boolean).join("_") : `${fileId}_${safeName}`;
      let driveFileId = `vault_${fileId}`;
      let storageBackend = "SERVER_VAULT";
      let localPath;
      const attemptOwnerDriveUpload = async (tokenToUse) => {
        const folders = await ensureStructuredDriveHierarchy(tokenToUse);
        let targetFolder = category === "PORTFOLIO" || category === "STUDENT_SUBMISSION" && pinnedBool ? folders.PORTFOLIO : folders[category] || folders.STUDENT_SUBMISSION;
        if (category === "STUDENT_SUBMISSION" && !pinnedBool) {
          const safeClassFolder = sanitizeDriveFolderLabel2(resolvedClassName, 60);
          if (safeClassFolder) {
            targetFolder = await ensureDriveFolder(
              tokenToUse,
              safeClassFolder,
              folders.STUDENT_SUBMISSION
            );
          }
        }
        return uploadBufferToOwnerDrive(
          tokenToUse,
          targetFolder,
          driveUploadFileName,
          canonicalMime,
          file.buffer
        );
      };
      let driveToken = await getOwnerDriveAccessToken();
      if (driveToken) {
        try {
          driveFileId = await attemptOwnerDriveUpload(driveToken);
          storageBackend = "GOOGLE_DRIVE";
        } catch (driveErr) {
          console.warn("Percobaan unggah Drive ke-1 gagal, menyegarkan token/folder:", driveErr);
          invalidateDriveAuthCaches();
          driveToken = await getOwnerDriveAccessToken(true);
          if (driveToken) {
            try {
              driveFileId = await attemptOwnerDriveUpload(driveToken);
              storageBackend = "GOOGLE_DRIVE";
            } catch (retryErr) {
              console.warn("Drive upload fallback ke Neon Object Storage / Vault:", retryErr);
            }
          }
        }
      }
      if (storageBackend !== "GOOGLE_DRIVE" && isNeonStorageConfigured()) {
        const objectKey = buildNeonObjectKey(category, fileId, safeName);
        try {
          await uploadToNeonStorage(objectKey, file.buffer, canonicalMime, {
            fileId,
            category,
            teacherUid: trustedUploadedByUid || "system"
          });
          storageBackend = "NEON_OBJECT_STORAGE";
          driveFileId = `neon_obj_${fileId}`;
          localPath = objectKey;
        } catch (neonStorageErr) {
          console.warn("Neon Object Storage upload fallback ke Server Vault:", neonStorageErr);
        }
      }
      if (storageBackend === "SERVER_VAULT") {
        localPath = path2.join(VAULT_FILES_DIR, `${fileId}_${safeName}`);
        fs2.writeFileSync(localPath, file.buffer);
      }
      const entry = {
        fileId,
        driveFileId,
        storageBackend,
        localPath,
        originalName: safeName,
        mimeType: canonicalMime,
        sizeBytes: file.size,
        category,
        retentionPolicy,
        isPinned: pinnedBool,
        semesterId,
        ownerStudentId: effectiveOwnerStudentId,
        uploadedByUid: trustedUploadedByUid,
        status: "ACTIVE",
        purgeEligibleAfterIso: "",
        createdAtIso: (/* @__PURE__ */ new Date()).toISOString()
      };
      try {
        await db.insert(schema_exports.files).values({
          fileId,
          driveFileId,
          teacherUid: trustedUploadedByUid || "system",
          ownerStudentId: effectiveOwnerStudentId || null,
          semesterId: semesterId || null,
          category,
          retentionPolicy,
          isPinned: pinnedBool,
          originalName: safeName,
          mimeType: canonicalMime,
          sizeBytes: file.size,
          status: "ACTIVE",
          purgeEligibleAfterIso: "",
          storageBackend,
          localPath: localPath || null,
          createdAt: /* @__PURE__ */ new Date(),
          updatedAt: /* @__PURE__ */ new Date()
        }).onConflictDoUpdate({
          target: schema_exports.files.fileId,
          set: {
            driveFileId,
            status: "ACTIVE",
            storageBackend,
            localPath: localPath || null,
            updatedAt: /* @__PURE__ */ new Date()
          }
        });
      } catch (sqlErr) {
        console.warn("Non-fatal Cloud SQL file metadata save:", sqlErr);
      }
      vaultState.filesById[fileId] = entry;
      if (requestId) {
        vaultState.idempotencyMap[requestId] = { createdAtMs: Date.now(), result: entry };
      }
      saveVaultState(vaultState);
      res.json({
        status: "ok",
        data: entry,
        trace_id: crypto2.randomUUID()
      });
    } catch (err) {
      res.status(500).json({
        status: "error",
        code: "ERR_INTERNAL",
        message: err instanceof Error ? err.message : "Gagal memproses unggahan berkas.",
        trace_id: crypto2.randomUUID()
      });
    }
  });
  function mapSqlFileRowToVaultEntry(fileId, d) {
    const driveFileId = String(d.driveFileId || `vault_${fileId}`);
    const storageBackend = d.storageBackend === "NEON_OBJECT_STORAGE" || driveFileId.startsWith("neon_obj_") ? "NEON_OBJECT_STORAGE" : d.storageBackend === "SERVER_VAULT" || driveFileId.startsWith("vault_") ? "SERVER_VAULT" : "GOOGLE_DRIVE";
    const originalName = String(d.originalName || "berkas");
    const createdAtIso = d.createdAt instanceof Date ? d.createdAt.toISOString() : (/* @__PURE__ */ new Date()).toISOString();
    return {
      fileId: String(d.fileId || fileId),
      driveFileId,
      storageBackend,
      localPath: storageBackend === "NEON_OBJECT_STORAGE" ? d.localPath || buildNeonObjectKey(String(d.category || "STUDENT_SUBMISSION"), fileId, originalName) : storageBackend === "SERVER_VAULT" ? d.localPath || path2.join(VAULT_FILES_DIR, `${fileId}_${originalName}`) : void 0,
      originalName,
      mimeType: String(d.mimeType || "application/octet-stream"),
      sizeBytes: Number(d.sizeBytes || 0),
      category: String(d.category || "STUDENT_SUBMISSION"),
      retentionPolicy: String(d.retentionPolicy || "PURGE_30D_AFTER_CLOSE"),
      isPinned: Boolean(d.isPinned),
      semesterId: String(d.semesterId || ""),
      ownerStudentId: String(d.ownerStudentId || ""),
      uploadedByUid: String(d.teacherUid || "system"),
      status: d.status || "ACTIVE",
      purgeEligibleAfterIso: String(d.purgeEligibleAfterIso || ""),
      createdAtIso
    };
  }
  async function resolveFileEntryWithSqlFallback(fileId) {
    const cached = vaultState.filesById[fileId];
    if (cached) return cached;
    try {
      const [row] = await db.select().from(schema_exports.files).where(eq2(schema_exports.files.fileId, fileId)).limit(1);
      if (!row) return void 0;
      const hydrated = mapSqlFileRowToVaultEntry(fileId, row);
      vaultState.filesById[fileId] = hydrated;
      saveVaultState(vaultState);
      return hydrated;
    } catch (err) {
      console.warn("Cloud SQL files fallback error:", err);
      return void 0;
    }
  }
  app.get("/api/files/:fileId/download", async (req, res) => {
    const fileId = req.params.fileId;
    const meta = await resolveFileEntryWithSqlFallback(fileId);
    if (!meta || meta.status === "PURGED") {
      res.status(404).json({
        status: "error",
        code: "ERR_NOT_FOUND",
        message: "Berkas tidak ditemukan atau sudah dibersihkan sesuai kebijakan retensi 30 hari.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    const requiresStrictAuth = meta.category === "PROFILE_PHOTO" || meta.category === "STUDENT_SUBMISSION" || meta.category === "GRADE_EXPORT_ARCHIVE" || meta.category === "FIRESTORE_BACKUP" || meta.mimeType.startsWith("video/");
    if (requiresStrictAuth) {
      const authHeader = String(req.headers.authorization || "");
      const bearerToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
      const caller = await verifyFirebaseIdToken(bearerToken);
      if (!caller) {
        res.status(401).json({
          status: "error",
          code: "ERR_UNAUTHORIZED",
          message: meta.mimeType.startsWith("video/") ? "Autentikasi diperlukan untuk memutar video setoran." : "Autentikasi diperlukan untuk mengakses berkas terlindungi ini.",
          trace_id: crypto2.randomUUID()
        });
        return;
      }
      const isBootstrappedOwner = (caller.email === "donimursyad90@gmail.com" || caller.email === "selancarjaya90@gmail.com") && caller.emailVerified;
      let isTeacherOrAdmin = isBootstrappedOwner;
      if (!isTeacherOrAdmin && vaultState.teacherAuthByUid?.[caller.uid]?.status === "ACTIVE") {
        isTeacherOrAdmin = true;
      }
      if (meta.category === "GRADE_EXPORT_ARCHIVE" || meta.category === "FIRESTORE_BACKUP") {
        if (!isTeacherOrAdmin) {
          isTeacherOrAdmin = await isCallerAuthorizedTeacher(caller);
        }
        if (!isTeacherOrAdmin) {
          res.status(403).json({
            status: "error",
            code: "ERR_FORBIDDEN",
            message: "Arsip nilai dan cadangan database hanya dapat diakses oleh Guru PAI atau Pemilik.",
            trace_id: crypto2.randomUUID()
          });
          return;
        }
      } else if (meta.ownerStudentId) {
        let isAuthorized = isTeacherOrAdmin;
        if (!isAuthorized && meta.uploadedByUid && caller.uid === meta.uploadedByUid) {
          isAuthorized = true;
        }
        if (!isAuthorized) {
          const cachedStudentMatch = Object.values(vaultState.studentAuthByNis || {}).find(
            (st) => st.studentId === meta.ownerStudentId
          );
          if (cachedStudentMatch?.studentUid && cachedStudentMatch.studentUid === caller.uid) {
            isAuthorized = true;
          }
        }
        if (!isAuthorized) {
          try {
            if (await isCallerAuthorizedTeacher(caller)) {
              isAuthorized = true;
            } else {
              const [stuRow] = await db.select({
                studentUid: schema_exports.students.studentUid,
                status: schema_exports.students.status
              }).from(schema_exports.students).where(eq2(schema_exports.students.studentId, meta.ownerStudentId)).limit(1);
              if (stuRow && stuRow.studentUid === caller.uid && stuRow.status === "AKTIF") {
                isAuthorized = true;
              } else if (meta.category === "STUDENT_SUBMISSION") {
                const sharedSubs = await db.select({ submissionId: schema_exports.submissions.submissionId }).from(schema_exports.submissions).where(
                  and2(
                    eq2(schema_exports.submissions.fileId, meta.fileId),
                    sql2`${schema_exports.submissions.sharedStudentUids} @> ${JSON.stringify([caller.uid])}::jsonb`
                  )
                ).limit(1);
                if (sharedSubs.length > 0) {
                  isAuthorized = true;
                }
              }
            }
          } catch {
          }
        }
        if (!isAuthorized) {
          res.status(403).json({
            status: "error",
            code: "ERR_FORBIDDEN",
            message: meta.mimeType.startsWith("video/") ? "Video setoran siswa hanya dapat dilihat oleh pemilik akun, Guru PAI, dan Pemilik aplikasi." : "Berkas siswa ini hanya dapat diakses oleh pemilik akun, anggota kelompok terkait, Guru PAI, dan Pemilik aplikasi.",
            trace_id: crypto2.randomUUID()
          });
          return;
        }
      }
      res.setHeader("Cache-Control", "private, max-age=300");
    }
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Type", meta.mimeType);
    const disposition = meta.mimeType === "application/pdf" || meta.mimeType.startsWith("image/") || meta.mimeType.startsWith("video/") ? "inline" : "attachment";
    res.setHeader(
      "Content-Disposition",
      `${disposition}; filename="${encodeURIComponent(meta.originalName)}"`
    );
    if (meta.storageBackend === "GOOGLE_DRIVE") {
      let driveToken = await getOwnerDriveAccessToken();
      if (driveToken) {
        let driveResp = await fetch(
          `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(meta.driveFileId)}?alt=media`,
          { headers: { Authorization: `Bearer ${driveToken}` }, signal: AbortSignal.timeout(2e4) }
        );
        if (driveResp.status === 401) {
          invalidateDriveAuthCaches();
          driveToken = await getOwnerDriveAccessToken(true);
          if (driveToken) {
            driveResp = await fetch(
              `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(meta.driveFileId)}?alt=media`,
              { headers: { Authorization: `Bearer ${driveToken}` }, signal: AbortSignal.timeout(2e4) }
            );
          }
        }
        if (driveResp.ok && driveResp.body) {
          const contentLen = driveResp.headers.get("content-length");
          if (contentLen) {
            res.setHeader("Content-Length", contentLen);
          }
          const nodeStream = Readable.fromWeb(driveResp.body);
          await pipeline(nodeStream, res);
          return;
        }
      }
    }
    if (meta.storageBackend === "NEON_OBJECT_STORAGE" && meta.localPath && isNeonStorageConfigured()) {
      try {
        const stored = await downloadFromNeonStorage(meta.localPath);
        if (Number.isFinite(stored.size) && stored.size >= 0) {
          res.setHeader("Content-Length", String(stored.size));
        }
        const nodeStream = Readable.fromWeb(stored.stream());
        await pipeline(nodeStream, res);
        return;
      } catch (neonErr) {
        console.warn("Neon Object Storage download fallback:", neonErr);
      }
    }
    if (meta.localPath && fs2.existsSync(meta.localPath)) {
      res.sendFile(meta.localPath);
      return;
    }
    res.status(404).json({
      status: "error",
      code: "ERR_NOT_FOUND",
      message: "Konten fisik berkas tidak tersedia.",
      trace_id: crypto2.randomUUID()
    });
  });
  app.get("/api/files/:fileId/presigned", async (req, res) => {
    const fileId = req.params.fileId;
    const meta = await resolveFileEntryWithSqlFallback(fileId);
    if (!meta || meta.status === "PURGED") {
      res.status(404).json({
        status: "error",
        code: "ERR_NOT_FOUND",
        message: "Berkas tidak ditemukan atau sudah dibersihkan.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    const caller = await verifyBearerCaller(req);
    if (!caller) {
      res.status(401).json({
        status: "error",
        code: "ERR_UNAUTHORIZED",
        message: "Autentikasi diperlukan untuk membuat tautan unduh.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    const isTeacher = await isCallerAuthorizedTeacher(caller);
    if (!isTeacher && meta.ownerStudentId) {
      let authorized = meta.uploadedByUid === caller.uid;
      if (!authorized) {
        const [stuRow] = await db.select({ studentId: schema_exports.students.studentId, studentUid: schema_exports.students.studentUid }).from(schema_exports.students).where(eq2(schema_exports.students.studentId, meta.ownerStudentId)).limit(1);
        if (stuRow?.studentUid === caller.uid) authorized = true;
      }
      if (!authorized) {
        res.status(403).json({
          status: "error",
          code: "ERR_FORBIDDEN",
          message: "Anda tidak memiliki izin mengakses berkas ini.",
          trace_id: crypto2.randomUUID()
        });
        return;
      }
    } else if (!isTeacher && (meta.category === "GRADE_EXPORT_ARCHIVE" || meta.category === "FIRESTORE_BACKUP")) {
      res.status(403).json({
        status: "error",
        code: "ERR_FORBIDDEN",
        message: "Hanya Guru PAI atau Pemilik yang dapat mengakses arsip ini.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    if (meta.storageBackend !== "NEON_OBJECT_STORAGE" || !meta.localPath || !isNeonStorageConfigured()) {
      res.json({
        status: "ok",
        data: {
          storageBackend: meta.storageBackend,
          url: `/api/files/${encodeURIComponent(fileId)}/download`,
          presigned: false
        },
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    try {
      const signedUrl = await getNeonStoragePresignedUrl(meta.localPath, {
        expiresIn: 900,
        responseContentDisposition: `inline; filename="${encodeURIComponent(meta.originalName)}"`,
        responseContentType: meta.mimeType
      });
      res.json({
        status: "ok",
        data: {
          storageBackend: "NEON_OBJECT_STORAGE",
          url: signedUrl,
          presigned: true,
          expiresInSeconds: 900
        },
        trace_id: crypto2.randomUUID()
      });
    } catch (err) {
      res.status(500).json({
        status: "error",
        code: "ERR_INTERNAL",
        message: err instanceof Error ? err.message : "Gagal membuat tautan pratinjau objek.",
        trace_id: crypto2.randomUUID()
      });
    }
  });
  app.post("/api/files/:fileId/pin", async (req, res) => {
    const teacher = await verifyAuthorizedTeacher(req);
    if (!teacher) {
      res.status(401).json({
        status: "error",
        code: "ERR_UNAUTHORIZED",
        message: "Autentikasi Guru / Pemilik diperlukan untuk menyematkan portofolio.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    const fileId = req.params.fileId;
    const { isPinned } = req.body;
    const pinnedBool = Boolean(isPinned);
    const nextPolicy = pinnedBool ? "PERMANENT" : "PURGE_30D_AFTER_CLOSE";
    const meta = await resolveFileEntryWithSqlFallback(fileId);
    if (meta) {
      meta.isPinned = pinnedBool;
      meta.retentionPolicy = nextPolicy;
      saveVaultState(vaultState);
    }
    try {
      await db.update(schema_exports.files).set({
        isPinned: pinnedBool,
        retentionPolicy: nextPolicy,
        updatedAt: /* @__PURE__ */ new Date()
      }).where(eq2(schema_exports.files.fileId, fileId));
    } catch {
    }
    res.json({
      status: "ok",
      data: {
        fileId,
        isPinned: pinnedBool,
        retentionPolicy: nextPolicy
      },
      trace_id: crypto2.randomUUID()
    });
  });
  app.post("/api/admin/backup-export", async (req, res) => {
    try {
      const teacher = await verifyAuthorizedTeacher(req);
      if (!teacher) {
        res.status(401).json({
          status: "error",
          code: "ERR_UNAUTHORIZED",
          message: "Autentikasi Guru / Pemilik diperlukan untuk mengekspor cadangan data kelas.",
          trace_id: crypto2.randomUUID()
        });
        return;
      }
      const { snapshotPayload, backupKind = "MANUAL_EXPORT" } = req.body;
      let exportData = snapshotPayload || {};
      if (Object.keys(exportData).length === 0) {
        const exportTables = [
          ["academicYears", schema_exports.academicYears],
          ["semesters", schema_exports.semesters],
          ["classes", schema_exports.classes],
          ["students", schema_exports.students],
          ["classEnrollments", schema_exports.classEnrollments],
          ["teachers", schema_exports.teachers],
          ["teacherPublicProfiles", schema_exports.teacherPublicProfiles],
          ["chapters", schema_exports.chapters],
          ["materials", schema_exports.materials],
          ["assessments", schema_exports.assessments],
          ["classDeadlines", schema_exports.classDeadlines],
          ["taskGroups", schema_exports.taskGroups],
          ["submissions", schema_exports.submissions],
          ["files", schema_exports.files],
          ["uhQuestions", schema_exports.uhQuestions],
          ["uhAnswerKeys", schema_exports.uhAnswerKeys],
          ["uhAttempts", schema_exports.uhAttempts],
          ["practiceAttempts", schema_exports.practiceAttempts],
          ["assessmentScores", schema_exports.assessmentScores],
          ["gradeSummaries", schema_exports.gradeSummaries],
          ["reportGrades", schema_exports.reportGrades],
          ["reportTeacherNotes", schema_exports.reportTeacherNotes],
          ["classSchedules", schema_exports.classSchedules],
          ["trashItems", schema_exports.trashItems],
          ["archives", schema_exports.archives],
          ["systemSettings", schema_exports.systemSettings],
          ["seasonalPrograms", schema_exports.seasonalPrograms],
          ["seasonalJournals", schema_exports.seasonalJournals],
          ["seasonalReports", schema_exports.seasonalReports],
          ["attendanceSessions", schema_exports.attendanceSessions],
          ["attendanceEntries", schema_exports.attendanceEntries],
          ["tahfidzTargets", schema_exports.tahfidzTargets],
          ["tahfidzSubmissions", schema_exports.tahfidzSubmissions]
        ];
        const fetched = {};
        for (const [colName, tbl] of exportTables) {
          fetched[colName] = await db.select().from(tbl);
        }
        exportData = fetched;
      }
      const envelope = {
        app: "Kelas PAI Digital",
        backupKind,
        exportedAtIso: (/* @__PURE__ */ new Date()).toISOString(),
        timezone: "Asia/Jakarta",
        collections: exportData
      };
      const jsonBuffer = Buffer.from(JSON.stringify(envelope, null, 2), "utf-8");
      const gzipped = zlib.gzipSync(jsonBuffer);
      const sha256Checksum = crypto2.createHash("sha256").update(gzipped).digest("hex");
      const stamp = (/* @__PURE__ */ new Date()).toISOString().replace(/[:.]/g, "-");
      const backupFileName = `backup_kelaspai_${backupKind.toLowerCase()}_${stamp}.json.gz`;
      const localBackupPath = path2.join(VAULT_BACKUPS_DIR, backupFileName);
      fs2.writeFileSync(localBackupPath, gzipped);
      let driveFileId = "";
      const driveToken = await getOwnerDriveAccessToken();
      if (driveToken) {
        try {
          const folders = await ensureStructuredDriveHierarchy(driveToken);
          driveFileId = await uploadBufferToOwnerDrive(
            driveToken,
            folders.FIRESTORE_BACKUP,
            backupFileName,
            "application/gzip",
            gzipped
          );
        } catch (e) {
          console.warn("Backup Drive upload fallback:", e);
        }
      }
      vaultState.lastBackupIso = envelope.exportedAtIso;
      saveVaultState(vaultState);
      void persistDriveSecretsToSql();
      const downloadToken = signBackupDownloadToken(backupFileName);
      res.json({
        status: "ok",
        data: {
          backupFileName,
          sizeBytes: gzipped.length,
          sha256Checksum,
          driveFileId: driveFileId || null,
          exportedAtIso: envelope.exportedAtIso,
          downloadUrl: `/api/admin/backup-download/${encodeURIComponent(backupFileName)}?token=${encodeURIComponent(downloadToken)}`
        },
        trace_id: crypto2.randomUUID()
      });
    } catch (err) {
      res.status(500).json({
        status: "error",
        code: "ERR_INTERNAL",
        message: err instanceof Error ? err.message : "Gagal membuat paket cadangan database.",
        trace_id: crypto2.randomUUID()
      });
    }
  });
  app.get("/api/admin/backup-download/:fileName", async (req, res) => {
    const safeFile = path2.basename(req.params.fileName);
    const tokenParam = typeof req.query.token === "string" ? req.query.token : "";
    const hasValidSignedToken = tokenParam ? verifyBackupDownloadToken(safeFile, tokenParam) : false;
    const teacher = hasValidSignedToken ? null : await verifyAuthorizedTeacher(req);
    if (!hasValidSignedToken && !teacher) {
      res.status(401).json({
        status: "error",
        code: "ERR_UNAUTHORIZED",
        message: "Autentikasi Guru / Pemilik diperlukan untuk mengunduh berkas cadangan.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    const fullPath = path2.join(VAULT_BACKUPS_DIR, safeFile);
    if (!fs2.existsSync(fullPath)) {
      res.status(404).send("Berkas cadangan tidak ditemukan.");
      return;
    }
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("Content-Type", "application/gzip");
    res.setHeader("Content-Disposition", `attachment; filename="${safeFile}"`);
    res.sendFile(fullPath);
  });
  app.post("/api/admin/backup-parse", upload.single("file"), async (req, res) => {
    try {
      const teacher = await verifyAuthorizedTeacher(req);
      if (!teacher) {
        res.status(401).json({
          status: "error",
          code: "ERR_UNAUTHORIZED",
          message: "Autentikasi Guru / Pemilik diperlukan untuk mengurai berkas cadangan.",
          trace_id: crypto2.randomUUID()
        });
        return;
      }
      if (!req.file || !req.file.buffer) {
        res.status(400).json({
          status: "error",
          code: "ERR_VALIDATION",
          message: "Berkas cadangan (.json.gz atau .json) belum dipilih.",
          trace_id: crypto2.randomUUID()
        });
        return;
      }
      const buf = req.file.buffer;
      const isGzipMagic = buf.length >= 2 && buf[0] === 31 && buf[1] === 139;
      const jsonText = isGzipMagic ? zlib.gunzipSync(buf).toString("utf-8") : buf.toString("utf-8");
      const parsed = JSON.parse(jsonText);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        res.status(400).json({
          status: "error",
          code: "ERR_VALIDATION",
          message: "Isi berkas cadangan tidak berbentuk objek JSON Kelas PAI Digital.",
          trace_id: crypto2.randomUUID()
        });
        return;
      }
      res.json({
        status: "ok",
        data: { parsed },
        trace_id: crypto2.randomUUID()
      });
    } catch (err) {
      res.status(400).json({
        status: "error",
        code: "ERR_VALIDATION",
        message: err instanceof Error ? `Gagal membaca berkas cadangan: ${err.message}` : "Berkas cadangan tidak valid atau rusak.",
        trace_id: crypto2.randomUUID()
      });
    }
  });
  const executeRetentionCleanup = async (closedSemesterIds) => {
    const nowMs = Date.now();
    const closedSet = new Set(closedSemesterIds);
    const driveToken = await getOwnerDriveAccessToken();
    try {
      const activeRows = await db.select().from(schema_exports.files).where(eq2(schema_exports.files.status, "ACTIVE"));
      activeRows.forEach((row) => {
        if (!vaultState.filesById[row.fileId]) {
          vaultState.filesById[row.fileId] = mapSqlFileRowToVaultEntry(row.fileId, row);
        }
      });
    } catch (err) {
      console.warn("Cloud SQL retention hydration fallback:", err);
    }
    let purgedCount = 0;
    let skippedPermanentCount = 0;
    let freedBytes = 0;
    for (const entry of Object.values(vaultState.filesById)) {
      if (entry.status !== "ACTIVE") continue;
      if (entry.retentionPolicy === "PERMANENT" || entry.isPinned || entry.category === "MATERIAL_ATTACHMENT" || entry.category === "ARTICLE_INLINE_MEDIA" || entry.category === "GRADE_EXPORT_ARCHIVE" || entry.category === "FIRESTORE_BACKUP") {
        skippedPermanentCount += 1;
        continue;
      }
      const eligibleByDate = entry.purgeEligibleAfterIso && new Date(entry.purgeEligibleAfterIso).getTime() <= nowMs;
      const eligibleByClosedSet = entry.semesterId && closedSet.has(entry.semesterId);
      if (eligibleByDate || eligibleByClosedSet) {
        if (entry.storageBackend === "GOOGLE_DRIVE" && driveToken && entry.driveFileId) {
          try {
            await fetch(`https://www.googleapis.com/drive/v3/files/${entry.driveFileId}`, {
              method: "DELETE",
              headers: { Authorization: `Bearer ${driveToken}` }
            });
          } catch {
          }
        }
        if (entry.storageBackend === "NEON_OBJECT_STORAGE" && entry.localPath && isNeonStorageConfigured()) {
          try {
            await deleteFromNeonStorage(entry.localPath);
          } catch {
          }
        } else if (entry.localPath && fs2.existsSync(entry.localPath)) {
          try {
            fs2.unlinkSync(entry.localPath);
          } catch {
          }
        }
        entry.status = "PURGED";
        try {
          await db.update(schema_exports.files).set({ status: "PURGED", updatedAt: /* @__PURE__ */ new Date() }).where(eq2(schema_exports.files.fileId, entry.fileId));
        } catch {
        }
        purgedCount += 1;
        freedBytes += entry.sizeBytes;
      }
    }
    saveVaultState(vaultState);
    return { purgedCount, skippedPermanentCount, freedBytes };
  };
  app.post("/api/admin/retention-cleanup", async (req, res) => {
    const teacher = await verifyAuthorizedTeacher(req);
    if (!teacher) {
      res.status(401).json({
        status: "error",
        code: "ERR_UNAUTHORIZED",
        message: "Autentikasi Guru / Pemilik diperlukan untuk menjalankan pembersihan retensi.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    const { closedSemesterIds = [] } = req.body;
    const result = await executeRetentionCleanup(closedSemesterIds);
    res.json({
      status: "ok",
      data: result,
      trace_id: crypto2.randomUUID()
    });
  });
  app.post("/api/cron/scheduled-maintenance", async (req, res) => {
    const expectedSecret = process.env.CRON_SECRET;
    const authHeader = req.headers.authorization || "";
    if (expectedSecret && authHeader !== `Bearer ${expectedSecret}`) {
      res.status(401).json({
        status: "error",
        code: "ERR_UNAUTHORIZED",
        message: "CRON_SECRET tidak cocok.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    const retentionSummary = await executeRetentionCleanup([]);
    res.json({
      status: "ok",
      data: {
        executedAtIso: (/* @__PURE__ */ new Date()).toISOString(),
        retentionSummary
      },
      trace_id: crypto2.randomUUID()
    });
  });
  let vapidHydrated = false;
  const ensureWebPushVapidKeys = async () => {
    const envPub = String(process.env.VAPID_PUBLIC_KEY || "").trim();
    const envPriv = String(process.env.VAPID_PRIVATE_KEY || "").trim();
    if (envPub && envPriv) {
      webpush.setVapidDetails("mailto:donimursyad90@gmail.com", envPub, envPriv);
      return { publicKey: envPub, privateKey: envPriv };
    }
    if (vaultState.vapidKeys?.publicKey && vaultState.vapidKeys?.privateKey) {
      webpush.setVapidDetails(
        "mailto:donimursyad90@gmail.com",
        vaultState.vapidKeys.publicKey,
        vaultState.vapidKeys.privateKey
      );
      return vaultState.vapidKeys;
    }
    if (!vapidHydrated) {
      vapidHydrated = true;
      try {
        const [row] = await db.select().from(schema_exports.systemSecrets).where(eq2(schema_exports.systemSecrets.secretKey, "webPushVapid")).limit(1);
        const data = row?.payload || null;
        if (data?.publicKey && data?.privateKey) {
          vaultState.vapidKeys = { publicKey: data.publicKey, privateKey: data.privateKey };
          saveVaultState(vaultState);
          webpush.setVapidDetails("mailto:donimursyad90@gmail.com", data.publicKey, data.privateKey);
          return vaultState.vapidKeys;
        }
      } catch (err) {
        console.warn("Gagal memulihkan VAPID keys dari Cloud SQL:", err);
      }
    }
    const generated = webpush.generateVAPIDKeys();
    vaultState.vapidKeys = {
      publicKey: generated.publicKey,
      privateKey: generated.privateKey
    };
    saveVaultState(vaultState);
    try {
      await db.insert(schema_exports.systemSecrets).values({
        secretKey: "webPushVapid",
        payload: {
          publicKey: generated.publicKey,
          privateKey: generated.privateKey
        },
        updatedAt: /* @__PURE__ */ new Date()
      }).onConflictDoUpdate({
        target: schema_exports.systemSecrets.secretKey,
        set: {
          payload: {
            publicKey: generated.publicKey,
            privateKey: generated.privateKey
          },
          updatedAt: /* @__PURE__ */ new Date()
        }
      });
    } catch (err) {
      console.warn("Gagal menyimpan VAPID keys ke Cloud SQL:", err);
    }
    webpush.setVapidDetails("mailto:donimursyad90@gmail.com", generated.publicKey, generated.privateKey);
    return vaultState.vapidKeys;
  };
  const extractBearerOrBodyToken = (req) => {
    const authHeader = req.headers.authorization || "";
    const bearerToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    const bodyToken = typeof req.body?.idToken === "string" ? String(req.body.idToken) : "";
    return bearerToken || bodyToken;
  };
  const listAllPushSubscriptions = async () => {
    const map = /* @__PURE__ */ new Map();
    for (const sub of Object.values(vaultState.pushSubscriptionsById || {})) {
      map.set(sub.subId, sub);
    }
    try {
      const rows = await db.select().from(schema_exports.pushSubscriptions);
      rows.forEach((v) => {
        if (v.subId && v.endpoint && v.p256dh && v.auth && v.uid) {
          map.set(v.subId, {
            subId: String(v.subId),
            uid: String(v.uid),
            role: v.role || "SISWA",
            teacherUid: String(v.teacherUid || ""),
            studentId: v.studentId ? String(v.studentId) : void 0,
            classId: v.classId ? String(v.classId) : void 0,
            gradeLevel: v.gradeLevel || void 0,
            endpoint: String(v.endpoint),
            p256dh: String(v.p256dh),
            auth: String(v.auth),
            updatedAtIso: String(v.updatedAtIso || (/* @__PURE__ */ new Date()).toISOString())
          });
        }
      });
    } catch (err) {
      console.warn("Gagal membaca pushSubscriptions dari Cloud SQL:", err);
    }
    return Array.from(map.values());
  };
  const removePushSubscriptionById = async (subId) => {
    if (vaultState.pushSubscriptionsById?.[subId]) {
      delete vaultState.pushSubscriptionsById[subId];
      saveVaultState(vaultState);
    }
    try {
      await db.delete(schema_exports.pushSubscriptions).where(eq2(schema_exports.pushSubscriptions.subId, subId));
    } catch {
    }
  };
  app.get("/api/push/vapid-public-key", async (_req, res) => {
    try {
      const keys = await ensureWebPushVapidKeys();
      res.json({
        status: "ok",
        data: { publicKey: keys.publicKey },
        trace_id: crypto2.randomUUID()
      });
    } catch (err) {
      res.status(500).json({
        status: "error",
        code: "ERR_INTERNAL",
        message: err instanceof Error ? err.message : "Gagal menyiapkan kunci Web Push.",
        trace_id: crypto2.randomUUID()
      });
    }
  });
  app.post("/api/push/subscribe", async (req, res) => {
    const rawToken = extractBearerOrBodyToken(req);
    const verified = await verifyFirebaseIdToken(rawToken);
    if (!verified) {
      res.status(401).json({
        status: "error",
        code: "ERR_UNAUTHORIZED",
        message: "Token autentikasi tidak valid untuk pendaftaran notifikasi push.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    const { subscription, role, teacherUid, studentId, classId, gradeLevel } = req.body;
    const endpoint = String(subscription?.endpoint || "").trim();
    const p256dh = String(subscription?.keys?.p256dh || "").trim();
    const authKey = String(subscription?.keys?.auth || "").trim();
    if (!endpoint || !p256dh || !authKey) {
      res.status(400).json({
        status: "error",
        code: "ERR_VALIDATION",
        message: "Data subscription browser tidak lengkap.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    const subId = `sub_${crypto2.createHash("sha256").update(endpoint).digest("hex").slice(0, 32)}`;
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const entry = {
      subId,
      uid: verified.uid,
      role: role === "OWNER" || role === "GURU" ? role : "SISWA",
      teacherUid: String(teacherUid || verified.uid).slice(0, 128),
      ...studentId ? { studentId: String(studentId).slice(0, 128) } : {},
      ...classId ? { classId: String(classId).slice(0, 128) } : {},
      ...gradeLevel ? { gradeLevel } : {},
      endpoint: endpoint.slice(0, 1e3),
      p256dh: p256dh.slice(0, 300),
      auth: authKey.slice(0, 200),
      updatedAtIso: nowIso
    };
    vaultState.pushSubscriptionsById = vaultState.pushSubscriptionsById || {};
    vaultState.pushSubscriptionsById[subId] = entry;
    saveVaultState(vaultState);
    try {
      await db.insert(schema_exports.pushSubscriptions).values({
        subId: entry.subId,
        uid: entry.uid,
        role: entry.role,
        teacherUid: entry.teacherUid,
        studentId: entry.studentId || null,
        classId: entry.classId || null,
        gradeLevel: entry.gradeLevel || null,
        endpoint: entry.endpoint,
        p256dh: entry.p256dh,
        auth: entry.auth,
        updatedAtIso: entry.updatedAtIso,
        createdAt: /* @__PURE__ */ new Date(),
        updatedAt: /* @__PURE__ */ new Date()
      }).onConflictDoUpdate({
        target: schema_exports.pushSubscriptions.subId,
        set: {
          uid: entry.uid,
          role: entry.role,
          teacherUid: entry.teacherUid,
          studentId: entry.studentId || null,
          classId: entry.classId || null,
          gradeLevel: entry.gradeLevel || null,
          endpoint: entry.endpoint,
          p256dh: entry.p256dh,
          auth: entry.auth,
          updatedAtIso: entry.updatedAtIso,
          updatedAt: /* @__PURE__ */ new Date()
        }
      });
    } catch (err) {
      console.warn("Gagal menyimpan pushSubscription ke Cloud SQL:", err);
    }
    res.json({
      status: "ok",
      data: { subId },
      trace_id: crypto2.randomUUID()
    });
  });
  app.post("/api/push/unsubscribe", async (req, res) => {
    const rawToken = extractBearerOrBodyToken(req);
    const verified = await verifyFirebaseIdToken(rawToken);
    if (!verified) {
      res.status(401).json({
        status: "error",
        code: "ERR_UNAUTHORIZED",
        message: "Sesi tidak valid.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    const { endpoint } = req.body;
    const cleanEndpoint = String(endpoint || "").trim();
    if (cleanEndpoint) {
      const subId = `sub_${crypto2.createHash("sha256").update(cleanEndpoint).digest("hex").slice(0, 32)}`;
      await removePushSubscriptionById(subId);
    }
    res.json({
      status: "ok",
      data: { removed: true },
      trace_id: crypto2.randomUUID()
    });
  });
  app.post("/api/push/dispatch", async (req, res) => {
    const rawToken = extractBearerOrBodyToken(req);
    const verified = await verifyFirebaseIdToken(rawToken);
    if (!verified) {
      res.status(401).json({
        status: "error",
        code: "ERR_UNAUTHORIZED",
        message: "Autentikasi diperlukan untuk mengirim notifikasi push.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    const {
      recipientScope,
      recipientUid,
      classId,
      gradeLevel,
      includeTeacherUid,
      title,
      body,
      url,
      tag
    } = req.body;
    const cleanTitle = String(title || "Kelas PAI Digital").trim().slice(0, 140);
    const cleanBody = String(body || "").trim().slice(0, 400);
    if (!cleanBody) {
      res.status(400).json({
        status: "error",
        code: "ERR_VALIDATION",
        message: "Isi notifikasi tidak boleh kosong.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    const isTeacher = await isCallerAuthorizedTeacher(verified);
    let effectiveClassId = classId;
    let effectiveIncludeTeacherUid = includeTeacherUid;
    if (!isTeacher) {
      const [stuRow] = await db.select({
        activeClassId: schema_exports.students.activeClassId,
        teacherUid: schema_exports.students.teacherUid
      }).from(schema_exports.students).where(and2(eq2(schema_exports.students.studentUid, verified.uid), eq2(schema_exports.students.status, "AKTIF"))).limit(1);
      if (!stuRow) {
        res.status(403).json({
          status: "error",
          code: "ERR_FORBIDDEN",
          message: "Hanya Guru PAI atau siswa aktif yang dapat mengirim notifikasi push.",
          trace_id: crypto2.randomUUID()
        });
        return;
      }
      if (recipientScope === "USER") {
        if (!recipientUid || recipientUid !== stuRow.teacherUid) {
          res.status(403).json({
            status: "error",
            code: "ERR_FORBIDDEN",
            message: "Siswa hanya dapat mengirim notifikasi langsung kepada Guru pembimbingnya.",
            trace_id: crypto2.randomUUID()
          });
          return;
        }
      } else if (recipientScope === "CLASS") {
        if (!classId || classId !== stuRow.activeClassId) {
          res.status(403).json({
            status: "error",
            code: "ERR_FORBIDDEN",
            message: "Siswa hanya dapat mengirim notifikasi ke kelas aktifnya sendiri.",
            trace_id: crypto2.randomUUID()
          });
          return;
        }
        effectiveClassId = stuRow.activeClassId;
        effectiveIncludeTeacherUid = stuRow.teacherUid || void 0;
      } else {
        res.status(403).json({
          status: "error",
          code: "ERR_FORBIDDEN",
          message: "Siswa tidak memiliki izin menyiarkan notifikasi tingkat atau seluruh siswa.",
          trace_id: crypto2.randomUUID()
        });
        return;
      }
    }
    await ensureWebPushVapidKeys();
    const allSubs = await listAllPushSubscriptions();
    const targets = allSubs.filter((sub) => {
      if (sub.uid === verified.uid) return false;
      if (recipientScope === "USER") {
        return Boolean(recipientUid && sub.uid === recipientUid);
      }
      if (recipientScope === "CLASS") {
        return Boolean(
          effectiveClassId && sub.classId === effectiveClassId || effectiveIncludeTeacherUid && sub.uid === effectiveIncludeTeacherUid
        );
      }
      if (recipientScope === "GRADE") {
        return Boolean(gradeLevel && sub.gradeLevel === gradeLevel && sub.role === "SISWA");
      }
      if (recipientScope === "ALL_STUDENTS") {
        return sub.role === "SISWA";
      }
      return false;
    });
    const payloadJson = JSON.stringify({
      title: cleanTitle,
      body: cleanBody,
      url: url || "/",
      tag: tag || `pai-${Date.now()}`
    });
    let sentCount = 0;
    await Promise.all(
      targets.map(async (sub) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth }
            },
            payloadJson
          );
          sentCount += 1;
        } catch (err) {
          const statusCode = err?.statusCode;
          if (statusCode === 404 || statusCode === 410) {
            await removePushSubscriptionById(sub.subId);
          }
        }
      })
    );
    res.json({
      status: "ok",
      data: { targeted: targets.length, sent: sentCount },
      trace_id: crypto2.randomUUID()
    });
  });
  app.post("/api/push/test", async (req, res) => {
    const rawToken = extractBearerOrBodyToken(req);
    const verified = await verifyFirebaseIdToken(rawToken);
    if (!verified) {
      res.status(401).json({
        status: "error",
        code: "ERR_UNAUTHORIZED",
        message: "Masuk terlebih dahulu untuk menguji notifikasi push.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    await ensureWebPushVapidKeys();
    const allSubs = await listAllPushSubscriptions();
    const ownSubs = allSubs.filter((s) => s.uid === verified.uid);
    const payloadJson = JSON.stringify({
      title: "Kelas PAI Digital",
      body: "Notifikasi Push berhasil diaktifkan di perangkat Anda.",
      url: "/",
      tag: "pai-push-test"
    });
    let sentCount = 0;
    await Promise.all(
      ownSubs.map(async (sub) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth }
            },
            payloadJson
          );
          sentCount += 1;
        } catch (err) {
          const statusCode = err?.statusCode;
          if (statusCode === 404 || statusCode === 410) {
            await removePushSubscriptionById(sub.subId);
          }
        }
      })
    );
    res.json({
      status: "ok",
      data: { sent: sentCount },
      trace_id: crypto2.randomUUID()
    });
  });
  app.get("/api/realtime/stream", async (req, res) => {
    const authHeader = req.headers.authorization || "";
    const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    const queryToken = typeof req.query.token === "string" ? req.query.token.trim() : "";
    const rawToken = bearer || queryToken;
    const verified = await verifyFirebaseIdToken(rawToken);
    if (!verified) {
      res.status(401).json({
        status: "error",
        code: "ERR_UNAUTHORIZED",
        message: "Token autentikasi tidak valid untuk stream pembaruan real-time.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    const reqRoleRaw = typeof req.query.role === "string" ? req.query.role.trim() : "SISWA";
    let resolvedRole = "SISWA";
    if (reqRoleRaw === "OWNER" || reqRoleRaw === "GURU") {
      const emailLower = verified.email.toLowerCase();
      const isOwner = emailLower === "donimursyad90@gmail.com" || emailLower === "selancarjaya90@gmail.com";
      const isAdminOrTeacher = await isCallerAuthorizedTeacher(verified);
      if (isAdminOrTeacher && verified.emailVerified) {
        resolvedRole = isOwner ? "OWNER" : "GURU";
      }
    }
    const teacherUid = (typeof req.query.teacherUid === "string" ? req.query.teacherUid.trim() : "") || (resolvedRole === "SISWA" ? "" : verified.uid);
    const classId = typeof req.query.classId === "string" ? req.query.classId.trim() : "";
    const gradeRaw = typeof req.query.gradeLevel === "string" ? req.query.gradeLevel.trim() : "";
    const gradeLevel = gradeRaw === "X" || gradeRaw === "XI" || gradeRaw === "XII" ? gradeRaw : void 0;
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();
    const clientId = crypto2.randomUUID();
    const client = {
      clientId,
      uid: verified.uid,
      role: resolvedRole,
      teacherUid: teacherUid.slice(0, 128),
      ...classId ? { classId: classId.slice(0, 128) } : {},
      ...gradeLevel ? { gradeLevel } : {},
      res
    };
    realtimeClients.set(clientId, client);
    const versions = domainVersionsByTeacher.get(client.teacherUid) || {};
    sendSseFrame(res, "hello", {
      serverTimeMs: Date.now(),
      domainVersions: versions
    });
    req.on("close", () => {
      realtimeClients.delete(clientId);
    });
  });
  app.post("/api/realtime/emit", async (req, res) => {
    const rawToken = extractBearerOrBodyToken(req);
    const verified = await verifyFirebaseIdToken(rawToken);
    if (!verified) {
      res.status(401).json({
        status: "error",
        code: "ERR_UNAUTHORIZED",
        message: "Autentikasi diperlukan untuk mengirim sinyal sinkronisasi.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    const body = req.body;
    const scope = body.scope === "TEACHER" || body.scope === "USER" || body.scope === "CLASS" || body.scope === "GRADE" || body.scope === "ALL_STUDENTS" ? body.scope : "TEACHER";
    const domains = Array.isArray(body.domains) ? Array.from(new Set(body.domains.filter((d) => VALID_REALTIME_DOMAINS.has(d)))) : [];
    if (domains.length === 0) {
      res.status(400).json({
        status: "error",
        code: "ERR_VALIDATION",
        message: "Minimal satu domain sinkronisasi diperlukan.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    const teacherUid = String(body.teacherUid || "").trim().slice(0, 128);
    if (!teacherUid) {
      res.status(400).json({
        status: "error",
        code: "ERR_VALIDATION",
        message: "teacherUid wajib diisi.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    if (scope !== "TEACHER") {
      const authorizedTeacher = await verifyAuthorizedTeacher(req);
      const isStudentGroupSubmission = scope === "USER" && domains.length === 1 && domains[0] === "submissions" && Array.isArray(body.targetUids);
      if (!authorizedTeacher && !isStudentGroupSubmission) {
        res.status(403).json({
          status: "error",
          code: "ERR_FORBIDDEN",
          message: "Hanya Guru PAI aktif yang dapat menyiarkan pembaruan ke kelas atau siswa.",
          trace_id: crypto2.randomUUID()
        });
        return;
      }
    }
    const { deliveredCount, atMs } = emitRealtimeSignal({
      teacherUid,
      scope,
      targetUid: body.targetUid,
      targetUids: body.targetUids,
      classId: body.classId,
      gradeLevel: body.gradeLevel,
      domains,
      label: body.label,
      excludeUid: verified.uid
    });
    res.json({
      status: "ok",
      data: { deliveredCount, atMs },
      trace_id: crypto2.randomUUID()
    });
  });
  app.post("/api/neon-realtime/live/chat-messages", async (req, res) => {
    try {
      const caller = await verifyBearerCaller(req);
      if (!caller) {
        res.status(401).json({
          status: "error",
          code: "ERR_UNAUTHORIZED",
          message: "Sesi tidak valid untuk membuka live query pesan.",
          trace_id: crypto2.randomUUID()
        });
        return;
      }
      const realtimeServer = getNeonRealtimeServer();
      if (!realtimeServer) {
        res.status(503).json({
          status: "error",
          code: "ERR_UNAVAILABLE",
          message: "Neon Realtime belum dikonfigurasi.",
          trace_id: crypto2.randomUUID()
        });
        return;
      }
      const body = req.body || {};
      const roomId = String(body.roomId || "").trim();
      const roomType = String(body.roomType || "").trim();
      const teacherUid = String(body.teacherUid || "").trim();
      if (!roomId) {
        res.status(400).json({
          status: "error",
          code: "ERR_VALIDATION",
          message: "roomId wajib diisi.",
          trace_id: crypto2.randomUUID()
        });
        return;
      }
      const isTeacher = await isCallerAuthorizedTeacher(caller);
      let query;
      if (isTeacher) {
        query = buildTeacherChatMessagesLiveQuery(roomId, teacherUid || void 0);
      } else if (roomType === "CLASS_DISCUSSION") {
        const [stu] = await db.select({
          studentId: schema_exports.students.studentId,
          activeClassId: schema_exports.students.activeClassId
        }).from(schema_exports.students).where(and2(eq2(schema_exports.students.studentUid, caller.uid), eq2(schema_exports.students.status, "AKTIF"))).limit(1);
        if (!stu) {
          res.status(403).json({
            status: "error",
            code: "ERR_FORBIDDEN",
            message: "Akun siswa aktif tidak ditemukan.",
            trace_id: crypto2.randomUUID()
          });
          return;
        }
        const stuSanitizedCls = String(stu.activeClassId || "").replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 48);
        let hasClassAccess = Boolean(stuSanitizedCls && roomId === `room_cls_${stuSanitizedCls}`);
        if (!hasClassAccess) {
          const enrs = await db.select({ classId: schema_exports.classEnrollments.classId }).from(schema_exports.classEnrollments).where(
            and2(
              or2(
                eq2(schema_exports.classEnrollments.studentUid, caller.uid),
                eq2(schema_exports.classEnrollments.studentId, stu.studentId)
              ),
              eq2(schema_exports.classEnrollments.visibilityToStudent, true)
            )
          );
          hasClassAccess = enrs.some(
            (e) => roomId === `room_cls_${String(e.classId || "").replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 48)}`
          );
        }
        if (!hasClassAccess) {
          res.status(403).json({
            status: "error",
            code: "ERR_FORBIDDEN",
            message: "Anda tidak terdaftar di kelas diskusi ini.",
            trace_id: crypto2.randomUUID()
          });
          return;
        }
        query = buildClassChatMessagesLiveQuery(roomId);
      } else {
        query = buildPrivateStudentChatMessagesLiveQuery(roomId, caller.uid);
      }
      const sealed = await realtimeServer.seal({ query });
      res.json({ status: "ok", data: sealed, trace_id: crypto2.randomUUID() });
    } catch (err) {
      console.error("POST /api/neon-realtime/live/chat-messages error:", err);
      res.status(500).json({
        status: "error",
        code: "ERR_INTERNAL",
        message: "Gagal menyegel live query pesan percakapan.",
        trace_id: crypto2.randomUUID()
      });
    }
  });
  app.post("/api/neon-realtime/live/chat-rooms", async (req, res) => {
    try {
      const caller = await verifyBearerCaller(req);
      if (!caller) {
        res.status(401).json({
          status: "error",
          code: "ERR_UNAUTHORIZED",
          message: "Sesi tidak valid untuk membuka live query ruang percakapan.",
          trace_id: crypto2.randomUUID()
        });
        return;
      }
      const realtimeServer = getNeonRealtimeServer();
      if (!realtimeServer) {
        res.status(503).json({
          status: "error",
          code: "ERR_UNAVAILABLE",
          message: "Neon Realtime belum dikonfigurasi.",
          trace_id: crypto2.randomUUID()
        });
        return;
      }
      const body = req.body || {};
      const isTeacher = await isCallerAuthorizedTeacher(caller);
      let query;
      if (isTeacher) {
        const teacherUid = String(body.teacherUid || caller.uid).trim() || caller.uid;
        query = buildTeacherChatRoomsLiveQuery(teacherUid);
      } else {
        const [stu] = await db.select({ activeClassId: schema_exports.students.activeClassId }).from(schema_exports.students).where(and2(eq2(schema_exports.students.studentUid, caller.uid), eq2(schema_exports.students.status, "AKTIF"))).limit(1);
        const effectiveClassId = String(stu?.activeClassId || "").trim();
        const activeClassRoomId = effectiveClassId ? `room_cls_${effectiveClassId.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 48)}` : void 0;
        query = buildStudentChatRoomsLiveQuery(caller.uid, activeClassRoomId);
      }
      const sealed = await realtimeServer.seal({ query });
      res.json({ status: "ok", data: sealed, trace_id: crypto2.randomUUID() });
    } catch (err) {
      console.error("POST /api/neon-realtime/live/chat-rooms error:", err);
      res.status(500).json({
        status: "error",
        code: "ERR_INTERNAL",
        message: "Gagal menyegel live query ruang percakapan.",
        trace_id: crypto2.randomUUID()
      });
    }
  });
  app.post("/api/neon-realtime/live/notifications", async (req, res) => {
    try {
      const caller = await verifyBearerCaller(req);
      if (!caller) {
        res.status(401).json({
          status: "error",
          code: "ERR_UNAUTHORIZED",
          message: "Sesi tidak valid untuk membuka live query notifikasi.",
          trace_id: crypto2.randomUUID()
        });
        return;
      }
      const realtimeServer = getNeonRealtimeServer();
      if (!realtimeServer) {
        res.status(503).json({
          status: "error",
          code: "ERR_UNAVAILABLE",
          message: "Neon Realtime belum dikonfigurasi.",
          trace_id: crypto2.randomUUID()
        });
        return;
      }
      const body = req.body || {};
      const isTeacher = await isCallerAuthorizedTeacher(caller);
      const mode = String(body.mode || (isTeacher ? "teacher" : "student"));
      let query;
      if (mode === "teacher" && isTeacher) {
        const teacherUid = String(body.teacherUid || caller.uid).trim() || caller.uid;
        query = buildTeacherNotificationsLiveQuery(teacherUid);
      } else {
        const [stu] = await db.select({
          teacherUid: schema_exports.students.teacherUid,
          activeClassId: schema_exports.students.activeClassId,
          activeGradeLevel: schema_exports.students.activeGradeLevel
        }).from(schema_exports.students).where(and2(eq2(schema_exports.students.studentUid, caller.uid), eq2(schema_exports.students.status, "AKTIF"))).limit(1);
        query = buildStudentNotificationsLiveQuery({
          uid: caller.uid,
          teacherUid: String(stu?.teacherUid || body.teacherUid || "").trim(),
          classId: String(stu?.activeClassId || body.classId || "").trim(),
          gradeLevel: String(stu?.activeGradeLevel || body.gradeLevel || "").trim()
        });
      }
      const sealed = await realtimeServer.seal({ query });
      res.json({ status: "ok", data: sealed, trace_id: crypto2.randomUUID() });
    } catch (err) {
      console.error("POST /api/neon-realtime/live/notifications error:", err);
      res.status(500).json({
        status: "error",
        code: "ERR_INTERNAL",
        message: "Gagal menyegel live query notifikasi.",
        trace_id: crypto2.randomUUID()
      });
    }
  });
  app.use(
    "/api/db",
    createSqlDataRouter({
      verifyBearerToken: verifyBearerCaller,
      isAuthorizedTeacher: isCallerAuthorizedTeacher,
      emitRealtime: emitRealtimeSignal,
      invalidateUnclaimedCache: () => {
        cachedAdminUnclaimedOptions = null;
      },
      onMutateTeachers: () => {
        vaultState.teacherAuthByUid = {};
        saveVaultState(vaultState);
      },
      onMutateAnswerKeys: (questionId, payload, removed) => {
        if (!questionId) return;
        if (removed) {
          delete vaultState.uhKeysByQuestionId[questionId];
          saveVaultState(vaultState);
          return;
        }
        if (payload) {
          const correctOption = String(payload.correctOption || "");
          if (["A", "B", "C", "D", "E"].includes(correctOption)) {
            vaultState.uhKeysByQuestionId[questionId] = {
              questionId,
              assessmentId: String(payload.assessmentId || ""),
              correctOption,
              explanation: String(payload.explanation || "")
            };
            saveVaultState(vaultState);
          }
        }
      }
    })
  );
  app.use("/api", (_req, res) => {
    res.status(404).json({
      status: "error",
      code: "ERR_NOT_FOUND",
      message: "Endpoint API tidak ditemukan.",
      trace_id: crypto2.randomUUID()
    });
  });
  app.use((err, req, res, next) => {
    if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
      res.status(413).json({
        status: "error",
        code: "ERR_FILE_TOO_LARGE",
        message: "Ukuran berkas melebihi batas maksimal 25 MB.",
        trace_id: crypto2.randomUUID()
      });
      return;
    }
    if (req.path.startsWith("/api") || req.path.startsWith("/auth/callback")) {
      console.error("Unhandled API error:", err);
      if (!res.headersSent) {
        res.status(500).json({
          status: "error",
          code: "ERR_INTERNAL",
          message: err instanceof Error ? err.message : "Terjadi kesalahan internal pada server API.",
          trace_id: crypto2.randomUUID()
        });
      }
      return;
    }
    next(err);
  });
  return app;
}
var cachedSyncApp = null;
function getExpressAppSync() {
  if (!cachedSyncApp) {
    cachedSyncApp = createExpressAppSync();
  }
  return cachedSyncApp;
}
async function createExpressApp() {
  return getExpressAppSync();
}
async function attachStandaloneFrontendAndListen() {
  void ensureAdminInitialized().catch((err) => {
    console.warn("Inisialisasi latar Firebase Admin gagal:", err);
  });
  const app = getExpressAppSync();
  if (!process.env.VERCEL && process.env.NODE_ENV !== "production") {
    const vitePkgName = ["vi", "te"].join("");
    const vitePromise = import(
      /* @vite-ignore */
      vitePkgName
    ).then(
      ({ createServer: createViteServer }) => createViteServer({
        server: { middlewareMode: true, hmr: false, ws: false },
        appType: "spa"
      })
    );
    vitePromise.catch((err) => {
      console.error("Gagal menginisialisasi Vite middleware:", err);
    });
    app.use((req, res, next) => {
      vitePromise.then((vite) => vite.middlewares(req, res, next)).catch(next);
    });
  } else if (!process.env.VERCEL) {
    const distPath = path2.join(process.cwd(), "dist");
    app.use(express2.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path2.join(distPath, "index.html"));
    });
  }
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Kelas PAI Digital server running on http://0.0.0.0:${PORT}`);
  });
}
var isDirectExecution = !process.env.VERCEL && typeof import.meta?.url === "string" && Boolean(process.argv[1]) && import.meta.url === pathToFileURL(path2.resolve(process.argv[1])).href;
if (isDirectExecution) {
  void attachStandaloneFrontendAndListen();
}
export {
  createExpressApp,
  createExpressAppSync,
  getExpressAppSync
};
