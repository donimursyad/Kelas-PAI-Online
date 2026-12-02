import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

// 1. Admins Registry
export const admins = pgTable('admins', {
  uid: text('uid').primaryKey(),
  email: text('email').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// 2. Unified Users Table
export const users = pgTable('users', {
  uid: text('uid').primaryKey(),
  role: text('role').notNull(), // OWNER | GURU | SISWA
  profileId: text('profile_id').notNull(),
  displayName: text('display_name').notNull(),
  status: text('status').notNull(), // ACTIVE | INACTIVE | LOCKED
  sessionVersion: integer('session_version').notNull().default(1),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 3. Teachers Collection
export const teachers = pgTable(
  'teachers',
  {
    teacherId: text('teacher_id').primaryKey(),
    uid: text('uid').notNull().unique(),
    email: text('email').notNull(),
    fullName: text('full_name').notNull(),
    gender: text('gender'), // 'L' | 'P'
    photoFileId: text('photo_file_id'),
    nip: text('nip'),
    jabatan: text('jabatan'),
    subjectName: text('subject_name'),
    schoolName: text('school_name'),
    extraDuties: text('extra_duties'),
    contactPhone: text('contact_phone'),
    isOwner: boolean('is_owner').notNull().default(false),
    status: text('status').notNull().default('ACTIVE'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('teachers_uid_idx').on(table.uid)]
);

// 3b. Teacher Public Profiles
export const teacherPublicProfiles = pgTable('teacher_public_profiles', {
  teacherUid: text('teacher_uid').primaryKey(),
  fullName: text('full_name').notNull(),
  gender: text('gender'),
  photoFileId: text('photo_file_id'),
  nip: text('nip'),
  jabatan: text('jabatan'),
  subjectName: text('subject_name'),
  schoolName: text('school_name'),
  extraDuties: text('extra_duties'),
  contactPhone: text('contact_phone'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 4. System Settings
export const systemSettings = pgTable('system_settings', {
  settingKey: text('setting_key').primaryKey(),
  teacherUid: text('teacher_uid').notNull(),
  bobotUh: doublePrecision('bobot_uh').notNull(),
  bobotTugas: doublePrecision('bobot_tugas').notNull(),
  bobotPas: doublePrecision('bobot_pas').notNull(),
  kkmX: doublePrecision('kkm_x').notNull(),
  kkmXI: doublePrecision('kkm_xi').notNull(),
  kkmXII: doublePrecision('kkm_xii').notNull(),
  latePenaltyPerDay: doublePrecision('late_penalty_per_day').notNull(),
  maxLatePenalty: doublePrecision('max_late_penalty').notNull(),
  remedialDays: integer('remedial_days').notNull(),
  retentionDays: integer('retention_days').notNull(),
  caraPenilaianTampil: boolean('cara_penilaian_tampil').notNull().default(false),
  predicateA: doublePrecision('predicate_a').notNull(),
  predicateB: doublePrecision('predicate_b').notNull(),
  predicateC: doublePrecision('predicate_c').notNull(),
  predicateAutoFromKkm: boolean('predicate_auto_from_kkm').default(true),
  predicateAX: doublePrecision('predicate_a_x'),
  predicateBX: doublePrecision('predicate_b_x'),
  predicateCX: doublePrecision('predicate_c_x'),
  predicateAXI: doublePrecision('predicate_a_xi'),
  predicateBXI: doublePrecision('predicate_b_xi'),
  predicateCXI: doublePrecision('predicate_c_xi'),
  predicateAXII: doublePrecision('predicate_a_xii'),
  predicateBXII: doublePrecision('predicate_b_xii'),
  predicateCXII: doublePrecision('predicate_c_xii'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 5. Academic Years
export const academicYears = pgTable(
  'academic_years',
  {
    academicYearId: text('academic_year_id').primaryKey(),
    teacherUid: text('teacher_uid').notNull(),
    label: text('label').notNull(),
    isCurrent: boolean('is_current').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('academic_years_teacher_idx').on(table.teacherUid)]
);

// 6. Semesters
export const semesters = pgTable(
  'semesters',
  {
    semesterId: text('semester_id').primaryKey(),
    academicYearId: text('academic_year_id').notNull(),
    academicYearLabel: text('academic_year_label').notNull(),
    teacherUid: text('teacher_uid').notNull(),
    term: text('term').notNull(), // GANJIL | GENAP
    status: text('status').notNull(), // BERJALAN | ARSIP
    closedAtIso: text('closed_at_iso'),
    filePurgeAfterIso: text('file_purge_after_iso'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('semesters_teacher_idx').on(table.teacherUid)]
);

// 7. Classes
export const classes = pgTable(
  'classes',
  {
    classId: text('class_id').primaryKey(),
    academicYearId: text('academic_year_id').notNull(),
    semesterId: text('semester_id').notNull(),
    teacherUid: text('teacher_uid').notNull(),
    gradeLevel: text('grade_level').notNull(), // X | XI | XII
    className: text('class_name').notNull(),
    isActive: boolean('is_active').notNull().default(true),
    accessOpened: boolean('access_opened').notNull().default(false),
    activeStudentCount: integer('active_student_count').notNull().default(0),
    deletedAtIso: text('deleted_at_iso'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('classes_teacher_idx').on(table.teacherUid),
    index('classes_access_opened_idx').on(table.accessOpened),
  ]
);

// 8. Students
export const students = pgTable(
  'students',
  {
    studentId: text('student_id').primaryKey(),
    studentUid: text('student_uid'),
    googleEmail: text('google_email'),
    teacherUid: text('teacher_uid').notNull(),
    nis: text('nis').notNull(),
    nisn: text('nisn').notNull(),
    fullName: text('full_name').notNull(),
    gender: text('gender').notNull(), // L | P
    status: text('status').notNull().default('AKTIF'), // AKTIF | PINDAH | LULUS
    isActivated: boolean('is_activated').notNull().default(false),
    activeClassId: text('active_class_id'),
    activeClassName: text('active_class_name'),
    activeGradeLevel: text('active_grade_level').notNull(),
    photoFileId: text('photo_file_id'),
    contactPhone: text('contact_phone'),
    purgeAfterIso: text('purge_after_iso'),
    deletedAtIso: text('deleted_at_iso'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('students_teacher_idx').on(table.teacherUid),
    index('students_uid_idx').on(table.studentUid),
    index('students_nis_idx').on(table.nis),
    index('students_email_idx').on(table.googleEmail),
  ]
);

// 9. Student Identity Index (NIS lockout & lookup)
export const studentIdentityIndex = pgTable('student_identity_index', {
  nis: text('nis').primaryKey(),
  studentId: text('student_id').notNull(),
  nisn: text('nisn').notNull(),
  passwordSalt: text('password_salt'),
  passwordHash: text('password_hash'),
  failedAttempts: integer('failed_attempts').notNull().default(0),
  lockedUntilMs: doublePrecision('locked_until_ms').notNull().default(0),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 10. Student Activation Roster (Zero-PII claiming directory)
export const studentActivationRoster = pgTable(
  'student_activation_roster',
  {
    studentId: text('student_id').primaryKey(),
    teacherUid: text('teacher_uid').notNull(),
    fullName: text('full_name').notNull(),
    classId: text('class_id').notNull(),
    className: text('class_name').notNull(),
    gradeLevel: text('grade_level').notNull(),
    status: text('status').notNull(),
    isClaimed: boolean('is_claimed').notNull().default(false),
    claimedByUid: text('claimed_by_uid'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('roster_teacher_idx').on(table.teacherUid),
    index('roster_unclaimed_idx').on(table.status, table.isClaimed),
  ]
);

// 11. Class Enrollments
export const classEnrollments = pgTable(
  'class_enrollments',
  {
    enrollmentId: text('enrollment_id').primaryKey(),
    studentId: text('student_id').notNull(),
    studentUid: text('student_uid'),
    teacherUid: text('teacher_uid').notNull(),
    classId: text('class_id').notNull(),
    className: text('class_name').notNull(),
    academicYearId: text('academic_year_id').notNull(),
    semesterId: text('semester_id').notNull(),
    gradeLevel: text('grade_level').notNull(),
    status: text('status').notNull(),
    startDateIso: text('start_date_iso').notNull(),
    endDateIso: text('end_date_iso'),
    visibilityToStudent: boolean('visibility_to_student').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('enrollments_teacher_idx').on(table.teacherUid),
    index('enrollments_student_uid_idx').on(table.studentUid),
    index('enrollments_student_id_idx').on(table.studentId),
  ]
);

// 12. Teacher Class Assignments
export const teacherClassAssignments = pgTable(
  'teacher_class_assignments',
  {
    assignmentMapId: text('assignment_map_id').primaryKey(),
    teacherId: text('teacher_id').notNull(),
    teacherUid: text('teacher_uid').notNull(),
    classId: text('class_id').notNull(),
    semesterId: text('semester_id').notNull(),
    active: boolean('active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('tca_teacher_idx').on(table.teacherUid)]
);

// 13. Chapters
export const chapters = pgTable(
  'chapters',
  {
    chapterId: text('chapter_id').primaryKey(),
    semesterId: text('semester_id').notNull(),
    teacherUid: text('teacher_uid').notNull(),
    gradeLevel: text('grade_level').notNull(),
    orderIndex: integer('order_index').notNull().default(0),
    title: text('title').notNull(),
    summary: text('summary'),
    deletedAtIso: text('deleted_at_iso'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('chapters_teacher_idx').on(table.teacherUid)]
);

// 14. Materials
export const materials = pgTable(
  'materials',
  {
    materialId: text('material_id').primaryKey(),
    semesterId: text('semester_id').notNull(),
    chapterId: text('chapter_id').notNull(),
    teacherUid: text('teacher_uid').notNull(),
    gradeLevel: text('grade_level').notNull(),
    contentMode: text('content_mode').notNull(),
    mediaType: text('media_type').notNull(),
    title: text('title').notNull(),
    externalUrl: text('external_url'),
    sanitizedArticleHtml: text('sanitized_article_html'),
    attachmentFileId: text('attachment_file_id'),
    attachmentFileName: text('attachment_file_name'),
    isPublished: boolean('is_published').notNull().default(false),
    orderIndex: integer('order_index').notNull().default(0),
    deletedAtIso: text('deleted_at_iso'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('materials_teacher_idx').on(table.teacherUid),
    index('materials_published_idx').on(table.isPublished),
  ]
);

// 15. Assessments
export const assessments = pgTable(
  'assessments',
  {
    assessmentId: text('assessment_id').primaryKey(),
    semesterId: text('semester_id').notNull(),
    teacherUid: text('teacher_uid').notNull(),
    gradeLevel: text('grade_level').notNull(),
    type: text('type').notNull(), // TUGAS | UH | PAS
    chapterId: text('chapter_id'),
    title: text('title').notNull(),
    instructions: text('instructions'),
    acceptsFile: boolean('accepts_file').notNull().default(true),
    acceptsLink: boolean('accepts_link').notNull().default(true),
    latePenaltyPerDay: doublePrecision('late_penalty_per_day').notNull().default(0),
    maxLatePenalty: doublePrecision('max_late_penalty').notNull().default(0),
    uhMethod: text('uh_method').notNull().default('NONE'),
    durationMinutes: integer('duration_minutes').notNull().default(0),
    shuffleQuestions: boolean('shuffle_questions').notNull().default(false),
    autoRemedialEnabled: boolean('auto_remedial_enabled').notNull().default(false),
    remedialWindowDays: integer('remedial_window_days').notNull().default(7),
    isGroupTask: boolean('is_group_task').default(false),
    sourceBankId: text('source_bank_id'),
    isPublished: boolean('is_published').notNull().default(false),
    deletedAtIso: text('deleted_at_iso'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('assessments_teacher_idx').on(table.teacherUid),
    index('assessments_published_idx').on(table.isPublished),
  ]
);

// 16. Class Deadlines
export const classDeadlines = pgTable(
  'class_deadlines',
  {
    deadlineId: text('deadline_id').primaryKey(),
    assessmentId: text('assessment_id').notNull(),
    classId: text('class_id').notNull(),
    semesterId: text('semester_id').notNull(),
    teacherUid: text('teacher_uid').notNull(),
    openAtIso: text('open_at_iso'),
    dueAtIso: text('due_at_iso').notNull(),
    susulanSejakIso: text('susulan_sejak_iso'),
    scoresPublished: boolean('scores_published').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('deadlines_teacher_idx').on(table.teacherUid),
    index('deadlines_assessment_idx').on(table.assessmentId),
  ]
);

// 17. Task Groups
export const taskGroups = pgTable(
  'task_groups',
  {
    groupId: text('group_id').primaryKey(),
    assessmentId: text('assessment_id').notNull(),
    semesterId: text('semester_id').notNull(),
    classId: text('class_id').notNull(),
    teacherUid: text('teacher_uid').notNull(),
    groupName: text('group_name').notNull(),
    memberStudentIds: jsonb('member_student_ids').$type<string[]>().notNull().default([]),
    memberStudentUids: jsonb('member_student_uids').$type<string[]>().notNull().default([]),
    memberLabels: jsonb('member_labels').$type<string[]>().notNull().default([]),
    leaderStudentId: text('leader_student_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('task_groups_teacher_idx').on(table.teacherUid)]
);

// 18. Submissions
export const submissions = pgTable(
  'submissions',
  {
    submissionId: text('submission_id').primaryKey(),
    assessmentId: text('assessment_id').notNull(),
    semesterId: text('semester_id').notNull(),
    classId: text('class_id').notNull(),
    studentId: text('student_id').notNull(),
    studentUid: text('student_uid'),
    teacherUid: text('teacher_uid').notNull(),
    fileId: text('file_id'),
    fileName: text('file_name'),
    submittedLink: text('submitted_link'),
    studentNote: text('student_note'),
    submittedAtIso: text('submitted_at_iso').notNull(),
    isLate: boolean('is_late').notNull().default(false),
    daysLate: integer('days_late').notNull().default(0),
    penaltyPercent: doublePrecision('penalty_percent').notNull().default(0),
    penaltyWaivedByTeacher: boolean('penalty_waived_by_teacher').notNull().default(false),
    reuploadCount: integer('reupload_count').notNull().default(0),
    revisionRequested: boolean('revision_requested').notNull().default(false),
    revisionNote: text('revision_note'),
    isPinnedPortfolio: boolean('is_pinned_portfolio').notNull().default(false),
    lastRequestId: text('last_request_id').notNull(),
    groupId: text('group_id'),
    submittedByStudentId: text('submitted_by_student_id'),
    submittedByName: text('submitted_by_name'),
    sharedStudentUids: jsonb('shared_student_uids').$type<string[]>(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('submissions_teacher_idx').on(table.teacherUid),
    index('submissions_student_uid_idx').on(table.studentUid),
    index('submissions_group_idx').on(table.groupId),
  ]
);

// 19. Stored Files
export const files = pgTable(
  'files',
  {
    fileId: text('file_id').primaryKey(),
    driveFileId: text('drive_file_id').notNull(),
    teacherUid: text('teacher_uid').notNull(),
    ownerStudentId: text('owner_student_id'),
    semesterId: text('semester_id'),
    category: text('category').notNull(),
    retentionPolicy: text('retention_policy').notNull(),
    isPinned: boolean('is_pinned').notNull().default(false),
    originalName: text('original_name').notNull(),
    mimeType: text('mime_type').notNull(),
    sizeBytes: doublePrecision('size_bytes').notNull().default(0),
    status: text('status').notNull().default('ACTIVE'),
    purgeEligibleAfterIso: text('purge_eligible_after_iso'),
    storageBackend: text('storage_backend'),
    localPath: text('local_path'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('files_teacher_idx').on(table.teacherUid)]
);

// 20. Assessment Scores
export const assessmentScores = pgTable(
  'assessment_scores',
  {
    scoreId: text('score_id').primaryKey(),
    assessmentId: text('assessment_id').notNull(),
    assessmentType: text('assessment_type').notNull(),
    semesterId: text('semester_id').notNull(),
    classId: text('class_id').notNull(),
    studentId: text('student_id').notNull(),
    studentUid: text('student_uid'),
    teacherUid: text('teacher_uid').notNull(),
    rawScore: doublePrecision('raw_score').notNull(),
    penaltyAppliedPercent: doublePrecision('penalty_applied_percent').notNull().default(0),
    originalScore: doublePrecision('original_score').notNull(),
    remedialScore: doublePrecision('remedial_score'),
    effectiveScore: doublePrecision('effective_score').notNull(),
    teacherComment: text('teacher_comment'),
    isPublishedToStudent: boolean('is_published_to_student').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('scores_teacher_idx').on(table.teacherUid),
    index('scores_student_uid_idx').on(table.studentUid),
  ]
);

// 21. UH Questions (No Answer Keys)
export const uhQuestions = pgTable(
  'uh_questions',
  {
    questionId: text('question_id').primaryKey(),
    assessmentId: text('assessment_id').notNull(),
    teacherUid: text('teacher_uid').notNull(),
    packetType: text('packet_type').notNull(), // UTAMA | REMEDIAL | LATIHAN
    orderIndex: integer('order_index').notNull().default(0),
    stemText: text('stem_text').notNull(),
    optionA: text('option_a').notNull(),
    optionB: text('option_b').notNull(),
    optionC: text('option_c'),
    optionD: text('option_d'),
    optionE: text('option_e'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('uh_questions_teacher_idx').on(table.teacherUid),
    index('uh_questions_assessment_idx').on(table.assessmentId),
  ]
);

// 22. UH Answer Keys (Isolated from students)
export const uhAnswerKeys = pgTable(
  'uh_answer_keys',
  {
    questionId: text('question_id').primaryKey(),
    assessmentId: text('assessment_id').notNull(),
    teacherUid: text('teacher_uid').notNull(),
    correctOption: text('correct_option').notNull(),
    explanation: text('explanation'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('uh_keys_teacher_idx').on(table.teacherUid),
    index('uh_keys_assessment_idx').on(table.assessmentId),
  ]
);

// 23. UH Attempts
export const uhAttempts = pgTable(
  'uh_attempts',
  {
    attemptId: text('attempt_id').primaryKey(),
    assessmentId: text('assessment_id').notNull(),
    semesterId: text('semester_id').notNull(),
    classId: text('class_id').notNull(),
    studentId: text('student_id').notNull(),
    studentUid: text('student_uid'),
    teacherUid: text('teacher_uid').notNull(),
    attemptKind: text('attempt_kind').notNull(),
    status: text('status').notNull(),
    startedAtIso: text('started_at_iso').notNull(),
    mustSubmitByIso: text('must_submit_by_iso').notNull(),
    submittedAtIso: text('submitted_at_iso'),
    computedScore: doublePrecision('computed_score'),
    submitRequestId: text('submit_request_id'),
    draftAnswers: jsonb('draft_answers').$type<Record<string, string>>(),
    flaggedQuestionIds: jsonb('flagged_question_ids').$type<string[]>(),
    submittedAnswers: jsonb('submitted_answers').$type<Record<string, string>>(),
    correctCount: integer('correct_count'),
    answeredCount: integer('answered_count'),
    scoreDenominator: integer('score_denominator'),
    officialQuestionCount: integer('official_question_count'),
    submittedQuestionCount: integer('submitted_question_count'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('uh_attempts_teacher_idx').on(table.teacherUid),
    index('uh_attempts_student_uid_idx').on(table.studentUid),
  ]
);

// 23b. Reusable Question Banks (Bank Soal)
export const questionBanks = pgTable(
  'question_banks',
  {
    bankId: text('bank_id').primaryKey(),
    teacherUid: text('teacher_uid').notNull(),
    title: text('title').notNull(),
    gradeLevel: text('grade_level').notNull(),
    topic: text('topic'),
    description: text('description'),
    sourceType: text('source_type').notNull().default('MANUAL'),
    questionCount: integer('question_count').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('question_banks_teacher_idx').on(table.teacherUid)]
);

// 23c. Reusable Question Bank Items (Pilihan A–E + Kunci + Pembahasan)
export const questionBankItems = pgTable(
  'question_bank_items',
  {
    itemId: text('item_id').primaryKey(),
    bankId: text('bank_id').notNull(),
    teacherUid: text('teacher_uid').notNull(),
    orderIndex: integer('order_index').notNull().default(0),
    stemText: text('stem_text').notNull(),
    optionA: text('option_a').notNull(),
    optionB: text('option_b').notNull(),
    optionC: text('option_c').notNull(),
    optionD: text('option_d').notNull(),
    optionE: text('option_e').notNull(),
    correctOption: text('correct_option').notNull(),
    explanation: text('explanation'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('qbank_items_teacher_idx').on(table.teacherUid),
    index('qbank_items_bank_idx').on(table.bankId),
  ]
);

// 24. Practice Attempts
export const practiceAttempts = pgTable(
  'practice_attempts',
  {
    practiceId: text('practice_id').primaryKey(),
    assessmentId: text('assessment_id').notNull(),
    studentId: text('student_id').notNull(),
    studentUid: text('student_uid'),
    teacherUid: text('teacher_uid').notNull(),
    attemptCount: integer('attempt_count').notNull().default(0),
    lastScore: doublePrecision('last_score').notNull().default(0),
    bestScore: doublePrecision('best_score').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('practice_teacher_idx').on(table.teacherUid),
    index('practice_student_uid_idx').on(table.studentUid),
  ]
);

// 25. Grade Summaries
export const gradeSummaries = pgTable(
  'grade_summaries',
  {
    summaryId: text('summary_id').primaryKey(),
    semesterId: text('semester_id').notNull(),
    classId: text('class_id').notNull(),
    gradeLevel: text('grade_level').notNull(),
    studentId: text('student_id').notNull(),
    studentUid: text('student_uid'),
    teacherUid: text('teacher_uid').notNull(),
    kkmApplied: doublePrecision('kkm_applied').notNull(),
    taskAverage: doublePrecision('task_average'),
    uhAverage: doublePrecision('uh_average'),
    pasScore: doublePrecision('pas_score'),
    temporaryScore: doublePrecision('temporary_score'),
    estimatedReportScore: doublePrecision('estimated_report_score'),
    isProvisional: boolean('is_provisional').notNull().default(true),
    predicateLetter: text('predicate_letter').notNull(),
    requiredPasScore: doublePrecision('required_pas_score'),
    pasGuidanceStatus: text('pas_guidance_status').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('grade_summaries_teacher_idx').on(table.teacherUid),
    index('grade_summaries_student_uid_idx').on(table.studentUid),
  ]
);

// 26. Report Grades
export const reportGrades = pgTable(
  'report_grades',
  {
    reportId: text('report_id').primaryKey(),
    semesterId: text('semester_id').notNull(),
    classId: text('class_id').notNull(),
    studentId: text('student_id').notNull(),
    studentUid: text('student_uid'),
    teacherUid: text('teacher_uid').notNull(),
    formulaScore: doublePrecision('formula_score').notNull(),
    adjustedFinalScore: doublePrecision('adjusted_final_score').notNull(),
    adjustmentCategory: text('adjustment_category'),
    isPublished: boolean('is_published').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('report_grades_teacher_idx').on(table.teacherUid),
    index('report_grades_student_uid_idx').on(table.studentUid),
  ]
);

// 27. Report Teacher Notes (Isolated from students)
export const reportTeacherNotes = pgTable(
  'report_teacher_notes',
  {
    reportId: text('report_id').primaryKey(),
    teacherUid: text('teacher_uid').notNull(),
    privateNote: text('private_note').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('report_notes_teacher_idx').on(table.teacherUid)]
);

// 28. Class Schedules
export const classSchedules = pgTable(
  'class_schedules',
  {
    scheduleId: text('schedule_id').primaryKey(),
    classId: text('class_id').notNull(),
    semesterId: text('semester_id').notNull(),
    teacherUid: text('teacher_uid').notNull(),
    dayOfWeek: integer('day_of_week').notNull(),
    startTime: text('start_time').notNull(),
    endTime: text('end_time').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('schedules_teacher_idx').on(table.teacherUid)]
);

// 29. Trash Items
export const trashItems = pgTable(
  'trash_items',
  {
    trashId: text('trash_id').primaryKey(),
    teacherUid: text('teacher_uid').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull(),
    titleSnapshot: text('title_snapshot').notNull(),
    purgeAfterIso: text('purge_after_iso').notNull(),
    restored: boolean('restored').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('trash_teacher_idx').on(table.teacherUid)]
);

// 30. Audit Logs
export const auditLogs = pgTable(
  'audit_logs',
  {
    logId: text('log_id').primaryKey(),
    teacherUid: text('teacher_uid').notNull(),
    actorUid: text('actor_uid').notNull(),
    actorName: text('actor_name').notNull(),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull(),
    summary: text('summary').notNull(),
    traceId: text('trace_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('audit_teacher_idx').on(table.teacherUid)]
);

// 31. Archives
export const archives = pgTable(
  'archives',
  {
    archiveId: text('archive_id').primaryKey(),
    semesterId: text('semester_id'),
    teacherUid: text('teacher_uid').notNull(),
    archiveKind: text('archive_kind').notNull(),
    fileId: text('file_id'),
    sha256Checksum: text('sha256_checksum'),
    recordCount: integer('record_count').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('archives_teacher_idx').on(table.teacherUid)]
);

// 32. Chat Rooms
export const chatRooms = pgTable(
  'chat_rooms',
  {
    roomId: text('room_id').primaryKey(),
    roomType: text('room_type').notNull(),
    semesterId: text('semester_id').notNull(),
    teacherUid: text('teacher_uid').notNull(),
    teacherName: text('teacher_name').notNull(),
    classId: text('class_id').notNull(),
    className: text('class_name').notNull(),
    studentId: text('student_id'),
    studentUid: text('student_uid'),
    studentName: text('student_name'),
    lastMessageText: text('last_message_text'),
    lastMessageSenderUid: text('last_message_sender_uid'),
    lastMessageSenderName: text('last_message_sender_name'),
    lastMessageAtIso: text('last_message_at_iso'),
    teacherUnreadCount: integer('teacher_unread_count').notNull().default(0),
    studentUnreadCount: integer('student_unread_count').notNull().default(0),
    isLocked: boolean('is_locked').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('chat_rooms_teacher_idx').on(table.teacherUid),
    index('chat_rooms_student_uid_idx').on(table.studentUid),
    index('chat_rooms_class_idx').on(table.classId),
  ]
);

// 33. Chat Messages
export const chatMessages = pgTable(
  'chat_messages',
  {
    messageId: text('message_id').primaryKey(),
    roomId: text('room_id').notNull(),
    roomType: text('room_type').notNull(),
    semesterId: text('semester_id').notNull(),
    teacherUid: text('teacher_uid').notNull(),
    classId: text('class_id').notNull(),
    targetStudentUid: text('target_student_uid'),
    senderUid: text('sender_uid').notNull(),
    senderRole: text('sender_role').notNull(),
    senderName: text('sender_name').notNull(),
    senderPhotoFileId: text('sender_photo_file_id'),
    body: text('body').notNull(),
    createdAtIso: text('created_at_iso').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('chat_messages_room_idx').on(table.roomId),
    index('chat_messages_teacher_idx').on(table.teacherUid),
  ]
);

// 34. Notifications
export const notifications = pgTable(
  'notifications',
  {
    notifId: text('notif_id').primaryKey(),
    teacherUid: text('teacher_uid').notNull(),
    recipientUid: text('recipient_uid'),
    recipientScope: text('recipient_scope').notNull(),
    classId: text('class_id'),
    gradeLevel: text('grade_level'),
    category: text('category').notNull(),
    title: text('title').notNull(),
    body: text('body').notNull(),
    senderUid: text('sender_uid').notNull(),
    senderName: text('sender_name').notNull(),
    targetTab: text('target_tab'),
    targetRefId: text('target_ref_id'),
    isRead: boolean('is_read').notNull().default(false),
    createdAtIso: text('created_at_iso').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('notifications_teacher_idx').on(table.teacherUid),
    index('notifications_recipient_idx').on(table.recipientUid),
    index('notifications_scope_idx').on(table.recipientScope),
  ]
);

// 35. Notification Read States
export const notificationReadStates = pgTable('notification_read_states', {
  uid: text('uid').primaryKey(),
  lastReadAtIso: text('last_read_at_iso'),
  readNotifIds: jsonb('read_notif_ids').$type<string[]>().notNull().default([]),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 36. Seasonal Programs
export const seasonalPrograms = pgTable(
  'seasonal_programs',
  {
    programId: text('program_id').primaryKey(),
    teacherUid: text('teacher_uid').notNull(),
    semesterId: text('semester_id').notNull(),
    presetType: text('preset_type').notNull(),
    title: text('title').notNull(),
    subtitle: text('subtitle'),
    startDate: text('start_date'),
    endDate: text('end_date'),
    targetGrades: jsonb('target_grades').$type<string[]>().notNull().default([]),
    isVisibleToStudents: boolean('is_visible_to_students').notNull().default(false),
    checklistItems: jsonb('checklist_items').$type<string[]>().notNull().default([]),
    reportPrompts: jsonb('report_prompts').$type<string[]>().notNull().default([]),
    deletedAtIso: text('deleted_at_iso'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('seasonal_programs_teacher_idx').on(table.teacherUid),
    index('seasonal_programs_visible_idx').on(table.isVisibleToStudents),
  ]
);

// 37. Seasonal Journals
export const seasonalJournals = pgTable(
  'seasonal_journals',
  {
    entryId: text('entry_id').primaryKey(),
    programId: text('program_id').notNull(),
    teacherUid: text('teacher_uid').notNull(),
    semesterId: text('semester_id').notNull(),
    classId: text('class_id').notNull(),
    className: text('class_name').notNull(),
    studentId: text('student_id').notNull(),
    studentUid: text('student_uid'),
    studentName: text('student_name').notNull(),
    dateKey: text('date_key').notNull(),
    completedChecks: jsonb('completed_checks').$type<string[]>().notNull().default([]),
    quranReadingNote: text('quran_reading_note'),
    reflectionNote: text('reflection_note'),
    submittedAtIso: text('submitted_at_iso').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('seasonal_journals_teacher_idx').on(table.teacherUid),
    index('seasonal_journals_student_uid_idx').on(table.studentUid),
  ]
);

// 38. Seasonal Reports
export const seasonalReports = pgTable(
  'seasonal_reports',
  {
    reportId: text('report_id').primaryKey(),
    programId: text('program_id').notNull(),
    promptTitle: text('prompt_title').notNull(),
    teacherUid: text('teacher_uid').notNull(),
    semesterId: text('semester_id').notNull(),
    classId: text('class_id').notNull(),
    className: text('class_name').notNull(),
    studentId: text('student_id').notNull(),
    studentUid: text('student_uid'),
    studentName: text('student_name').notNull(),
    summaryText: text('summary_text'),
    externalLink: text('external_link'),
    fileId: text('file_id'),
    fileName: text('file_name'),
    reviewStatus: text('review_status').notNull().default('MENUNGGU'),
    teacherNote: text('teacher_note'),
    submittedAtIso: text('submitted_at_iso').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('seasonal_reports_teacher_idx').on(table.teacherUid),
    index('seasonal_reports_student_uid_idx').on(table.studentUid),
  ]
);

// 39. Attendance Sessions
export const attendanceSessions = pgTable(
  'attendance_sessions',
  {
    sessionId: text('session_id').primaryKey(),
    teacherUid: text('teacher_uid').notNull(),
    semesterId: text('semester_id').notNull(),
    classId: text('class_id').notNull(),
    className: text('class_name').notNull(),
    dateKey: text('date_key').notNull(),
    meetingNumber: integer('meeting_number').notNull().default(1),
    topicTitle: text('topic_title').notNull(),
    teachingNote: text('teaching_note'),
    presentCount: integer('present_count').notNull().default(0),
    sickCount: integer('sick_count').notNull().default(0),
    excusedCount: integer('excused_count').notNull().default(0),
    absentCount: integer('absent_count').notNull().default(0),
    totalStudents: integer('total_students').notNull().default(0),
    recordedAtIso: text('recorded_at_iso').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('attendance_sessions_teacher_idx').on(table.teacherUid)]
);

// 40. Attendance Entries
export const attendanceEntries = pgTable(
  'attendance_entries',
  {
    entryId: text('entry_id').primaryKey(),
    sessionId: text('session_id').notNull(),
    teacherUid: text('teacher_uid').notNull(),
    semesterId: text('semester_id').notNull(),
    classId: text('class_id').notNull(),
    className: text('class_name').notNull(),
    studentId: text('student_id').notNull(),
    studentUid: text('student_uid'),
    studentName: text('student_name').notNull(),
    dateKey: text('date_key').notNull(),
    topicTitle: text('topic_title').notNull(),
    status: text('status').notNull(), // HADIR | SAKIT | IZIN | ALFA
    note: text('note'),
    recordedAtIso: text('recorded_at_iso').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('attendance_entries_teacher_idx').on(table.teacherUid),
    index('attendance_entries_student_uid_idx').on(table.studentUid),
    index('attendance_entries_session_idx').on(table.sessionId),
  ]
);

// 41. Tahfidz Targets
export const tahfidzTargets = pgTable(
  'tahfidz_targets',
  {
    targetId: text('target_id').primaryKey(),
    teacherUid: text('teacher_uid').notNull(),
    semesterId: text('semester_id').notNull(),
    menuTitle: text('menu_title').notNull(),
    surahTitle: text('surah_title').notNull(),
    ayatRange: text('ayat_range'),
    arabicExcerpt: text('arabic_excerpt'),
    instructions: text('instructions'),
    targetGrades: jsonb('target_grades').$type<string[]>().notNull().default([]),
    isVisibleToStudents: boolean('is_visible_to_students').notNull().default(false),
    allowFaceToFace: boolean('allow_face_to_face').notNull().default(true),
    allowVideoRecord: boolean('allow_video_record').notNull().default(true),
    maxDurationSec: integer('max_duration_sec').notNull().default(300),
    orderIndex: integer('order_index').notNull().default(0),
    deletedAtIso: text('deleted_at_iso'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('tahfidz_targets_teacher_idx').on(table.teacherUid),
    index('tahfidz_targets_visible_idx').on(table.isVisibleToStudents),
  ]
);

// 42. Tahfidz Submissions
export const tahfidzSubmissions = pgTable(
  'tahfidz_submissions',
  {
    submissionId: text('submission_id').primaryKey(),
    targetId: text('target_id').notNull(),
    surahTitle: text('surah_title').notNull(),
    teacherUid: text('teacher_uid').notNull(),
    semesterId: text('semester_id').notNull(),
    classId: text('class_id').notNull(),
    className: text('class_name').notNull(),
    gradeLevel: text('grade_level').notNull(),
    studentId: text('student_id').notNull(),
    studentUid: text('student_uid'),
    studentName: text('student_name').notNull(),
    method: text('method').notNull(), // TATAP_MUKA | VIDEO_REKAM
    videoFileId: text('video_file_id'),
    videoFileName: text('video_file_name'),
    videoDurationSec: integer('video_duration_sec'),
    studentNote: text('student_note'),
    status: text('status').notNull(),
    score: doublePrecision('score'),
    isScorePublished: boolean('is_score_published').notNull().default(false),
    teacherFeedback: text('teacher_feedback'),
    submittedAtIso: text('submitted_at_iso').notNull(),
    reviewedAtIso: text('reviewed_at_iso'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('tahfidz_sub_teacher_idx').on(table.teacherUid),
    index('tahfidz_sub_student_uid_idx').on(table.studentUid),
    index('tahfidz_sub_status_idx').on(table.status),
  ]
);

// 43. Push Subscriptions
export const pushSubscriptions = pgTable(
  'push_subscriptions',
  {
    subId: text('sub_id').primaryKey(),
    uid: text('uid').notNull(),
    role: text('role').notNull(),
    teacherUid: text('teacher_uid').notNull(),
    studentId: text('student_id'),
    classId: text('class_id'),
    gradeLevel: text('grade_level'),
    endpoint: text('endpoint').notNull(),
    p256dh: text('p256dh').notNull(),
    auth: text('auth').notNull(),
    updatedAtIso: text('updated_at_iso').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('push_sub_teacher_idx').on(table.teacherUid)]
);

// 44. System Secrets (e.g., Web Push VAPID keys)
export const systemSecrets = pgTable('system_secrets', {
  secretKey: text('secret_key').primaryKey(),
  payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 45. Idempotency Records
export const idempotencyRecords = pgTable('idempotency_records', {
  requestId: text('request_id').primaryKey(),
  actorUid: text('actor_uid').notNull(),
  operation: text('operation').notNull(),
  result: jsonb('result').$type<unknown>(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});
