export type UserRole = 'OWNER' | 'GURU' | 'SISWA';
export type AccountStatus = 'ACTIVE' | 'INACTIVE' | 'LOCKED';
export type GradeLevel = 'X' | 'XI' | 'XII';
export type StudentStatus = 'AKTIF' | 'PINDAH' | 'LULUS';
export type SemesterTerm = 'GANJIL' | 'GENAP';
export type SemesterStatus = 'BERJALAN' | 'ARSIP';
export type ContentMode = 'ARTICLE' | 'EMBED_LINK' | 'DRIVE_FILE';
export type MediaType = 'ARTIKEL' | 'VIDEO' | 'PDF' | 'PPT' | 'SLIDES' | 'LINK';
export type AssessmentType = 'TUGAS' | 'UH' | 'PAS';
export type UhMethod = 'DARING' | 'LURING' | 'NONE';
export type QuestionPacketType = 'UTAMA' | 'REMEDIAL' | 'LATIHAN';
export type UhAttemptStatus = 'BERJALAN' | 'TERKIRIM' | 'OTOMATIS_TERKIRIM' | 'DIBATALKAN_GURU';
export type FileCategory =
  | 'PROFILE_PHOTO'
  | 'MATERIAL_ATTACHMENT'
  | 'ARTICLE_INLINE_MEDIA'
  | 'STUDENT_SUBMISSION'
  | 'GRADE_EXPORT_ARCHIVE'
  | 'FIRESTORE_BACKUP';
export type RetentionPolicy =
  | 'PERMANENT'
  | 'PURGE_30D_AFTER_CLOSE'
  | 'PURGE_30D_TRASH_OR_INACTIVE';

export type PasGuidanceStatus = 'SAFE' | 'TARGET_NEEDED' | 'NEEDS_IMPROVEMENT' | 'COMPLETE';

export type ApiErrorCode =
  | 'ERR_VALIDATION'
  | 'ERR_INVALID_CREDENTIALS'
  | 'ERR_ACTIVATION_MISMATCH'
  | 'ERR_ALREADY_ACTIVATED'
  | 'ERR_ACCOUNT_LOCKED'
  | 'ERR_ACCOUNT_INACTIVE'
  | 'ERR_SESSION_EXPIRED'
  | 'ERR_UNAUTHORIZED'
  | 'ERR_FORBIDDEN'
  | 'ERR_NOT_FOUND'
  | 'ERR_DUPLICATE'
  | 'ERR_FILE_TOO_LARGE'
  | 'ERR_FILE_TYPE'
  | 'ERR_NO_DEADLINE'
  | 'ERR_SEMESTER_ARCHIVED'
  | 'ERR_CLASS_CLOSED'
  | 'ERR_LOCK_TIMEOUT'
  | 'ERR_UH_NOT_OPEN'
  | 'ERR_UH_ALREADY_ATTEMPTED'
  | 'ERR_NO_REMEDIAL'
  | 'ERR_INTERNAL';

export interface SystemSettingRecord {
  settingKey: string;
  teacherUid: string;
  bobotUh: number;
  bobotTugas: number;
  bobotPas: number;
  kkmX: number;
  kkmXI: number;
  kkmXII: number;
  latePenaltyPerDay: number;
  maxLatePenalty: number;
  remedialDays: number;
  retentionDays: number;
  caraPenilaianTampil: boolean;
  predicateA: number;
  predicateB: number;
  predicateC: number;
  predicateAutoFromKkm?: boolean;
  predicateAX?: number;
  predicateBX?: number;
  predicateCX?: number;
  predicateAXI?: number;
  predicateBXI?: number;
  predicateCXI?: number;
  predicateAXII?: number;
  predicateBXII?: number;
  predicateCXII?: number;
  updatedAtIso?: string;
}

export interface AcademicYearRecord {
  academicYearId: string;
  teacherUid: string;
  label: string;
  isCurrent: boolean;
}

export interface SemesterRecord {
  semesterId: string;
  academicYearId: string;
  academicYearLabel: string;
  teacherUid: string;
  term: SemesterTerm;
  status: SemesterStatus;
  closedAtIso?: string;
  filePurgeAfterIso?: string;
}

export interface SchoolClassRecord {
  classId: string;
  academicYearId: string;
  semesterId: string;
  teacherUid: string;
  gradeLevel: GradeLevel;
  className: string;
  isActive: boolean;
  accessOpened: boolean;
  activeStudentCount: number;
  deletedAtIso?: string;
}

export interface StudentRecord {
  studentId: string;
  studentUid?: string;
  googleEmail?: string;
  teacherUid: string;
  nis: string;
  nisn: string;
  fullName: string;
  gender: 'L' | 'P';
  status: StudentStatus;
  isActivated: boolean;
  activeClassId?: string;
  activeClassName?: string;
  activeGradeLevel: GradeLevel;
  photoFileId?: string;
  contactPhone?: string;
  purgeAfterIso?: string;
  deletedAtIso?: string;
}

export interface ClassEnrollmentRecord {
  enrollmentId: string;
  studentId: string;
  studentUid?: string;
  teacherUid: string;
  classId: string;
  className: string;
  academicYearId: string;
  semesterId: string;
  gradeLevel: GradeLevel;
  status: 'ACTIVE' | 'COMPLETED' | 'TRANSFERRED_CLASS' | 'WITHDRAWN';
  startDateIso: string;
  endDateIso?: string;
  visibilityToStudent: boolean;
}

export interface TeacherRecord {
  teacherId: string;
  uid: string;
  email: string;
  fullName: string;
  gender?: 'L' | 'P';
  photoFileId?: string;
  nip?: string;
  jabatan?: string;
  subjectName?: string;
  schoolName?: string;
  extraDuties?: string;
  contactPhone?: string;
  isOwner: boolean;
  status: 'ACTIVE' | 'INACTIVE';
}

export interface TeacherPublicProfileRecord {
  teacherUid: string;
  fullName: string;
  gender?: 'L' | 'P';
  photoFileId?: string;
  nip?: string;
  jabatan?: string;
  subjectName?: string;
  schoolName?: string;
  extraDuties?: string;
  contactPhone?: string;
  updatedAtIso?: string;
}

export interface ChapterRecord {
  chapterId: string;
  semesterId: string;
  teacherUid: string;
  gradeLevel: GradeLevel;
  orderIndex: number;
  title: string;
  summary?: string;
  deletedAtIso?: string;
}

export interface MaterialRecord {
  materialId: string;
  semesterId: string;
  chapterId: string;
  teacherUid: string;
  gradeLevel: GradeLevel;
  contentMode: ContentMode;
  mediaType: MediaType;
  title: string;
  externalUrl?: string;
  sanitizedArticleHtml?: string;
  attachmentFileId?: string;
  attachmentFileName?: string;
  isPublished: boolean;
  orderIndex: number;
  deletedAtIso?: string;
}

export interface AssessmentRecord {
  assessmentId: string;
  semesterId: string;
  teacherUid: string;
  gradeLevel: GradeLevel;
  type: AssessmentType;
  chapterId?: string;
  title: string;
  instructions?: string;
  acceptsFile: boolean;
  acceptsLink: boolean;
  latePenaltyPerDay: number;
  maxLatePenalty: number;
  uhMethod: UhMethod;
  durationMinutes: number;
  shuffleQuestions: boolean;
  autoRemedialEnabled: boolean;
  remedialWindowDays: number;
  isGroupTask?: boolean;
  sourceBankId?: string;
  isPublished: boolean;
  deletedAtIso?: string;
}

export interface TaskGroupRecord {
  groupId: string;
  assessmentId: string;
  semesterId: string;
  classId: string;
  teacherUid: string;
  groupName: string;
  memberStudentIds: string[];
  memberStudentUids: string[];
  memberLabels: string[];
  leaderStudentId?: string;
}

export interface ClassDeadlineRecord {
  deadlineId: string;
  assessmentId: string;
  classId: string;
  semesterId: string;
  teacherUid: string;
  openAtIso?: string;
  dueAtIso: string;
  scoresPublished: boolean;
  // Diisi saat guru memperpanjang tenggat setelah lewat: siswa yang belum pernah ikut menjadi ulangan susulan
  susulanSejakIso?: string;
}

export interface SubmissionRecord {
  submissionId: string;
  assessmentId: string;
  semesterId: string;
  classId: string;
  studentId: string;
  studentUid?: string;
  teacherUid: string;
  fileId?: string;
  fileName?: string;
  submittedLink?: string;
  studentNote?: string;
  submittedAtIso: string;
  isLate: boolean;
  daysLate: number;
  penaltyPercent: number;
  penaltyWaivedByTeacher: boolean;
  reuploadCount: number;
  revisionRequested: boolean;
  revisionNote?: string;
  isPinnedPortfolio: boolean;
  lastRequestId: string;
  groupId?: string;
  submittedByStudentId?: string;
  submittedByName?: string;
  sharedStudentUids?: string[];
}

export interface StoredFileRecord {
  fileId: string;
  driveFileId: string;
  teacherUid: string;
  ownerStudentId?: string;
  semesterId?: string;
  category: FileCategory;
  retentionPolicy: RetentionPolicy;
  isPinned: boolean;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  status: 'ACTIVE' | 'TRASHED' | 'PURGED';
  purgeEligibleAfterIso?: string;
}

export interface AssessmentScoreRecord {
  scoreId: string;
  assessmentId: string;
  assessmentType: AssessmentType;
  semesterId: string;
  classId: string;
  studentId: string;
  studentUid?: string;
  teacherUid: string;
  rawScore: number;
  penaltyAppliedPercent: number;
  originalScore: number;
  remedialScore?: number;
  effectiveScore: number;
  teacherComment?: string;
  isPublishedToStudent: boolean;
}

export interface UhQuestionRecord {
  questionId: string;
  assessmentId: string;
  teacherUid: string;
  packetType: QuestionPacketType;
  orderIndex: number;
  stemText: string;
  optionA: string;
  optionB: string;
  optionC?: string;
  optionD?: string;
  optionE?: string;
}

export interface UhAnswerKeyRecord {
  questionId: string;
  assessmentId: string;
  teacherUid: string;
  correctOption: 'A' | 'B' | 'C' | 'D' | 'E';
  explanation?: string;
}

export interface UhAttemptRecord {
  attemptId: string;
  assessmentId: string;
  semesterId: string;
  classId: string;
  studentId: string;
  studentUid?: string;
  teacherUid: string;
  attemptKind: 'UTAMA' | 'REMEDIAL';
  status: UhAttemptStatus;
  startedAtIso: string;
  mustSubmitByIso: string;
  submittedAtIso?: string;
  computedScore?: number;
  submitRequestId?: string;
  draftAnswers?: Record<string, string>;
  flaggedQuestionIds?: string[];
  submittedAnswers?: Record<string, string>;
  correctCount?: number;
  answeredCount?: number;
  scoreDenominator?: number;
  officialQuestionCount?: number;
  submittedQuestionCount?: number;
}

export interface QuestionBankRecord {
  bankId: string;
  teacherUid: string;
  title: string;
  gradeLevel: GradeLevel;
  topic?: string;
  description?: string;
  sourceType: 'MANUAL' | 'TEMPLATE_IMPORT' | 'EXTERNAL_FILE';
  questionCount: number;
  createdAtIso?: string;
  updatedAtIso?: string;
}

export interface QuestionBankItemRecord {
  itemId: string;
  bankId: string;
  teacherUid: string;
  orderIndex: number;
  stemText: string;
  optionA: string;
  optionB: string;
  optionC: string;
  optionD: string;
  optionE: string;
  correctOption: 'A' | 'B' | 'C' | 'D' | 'E';
  explanation?: string;
}

export interface PracticeAttemptRecord {
  practiceId: string;
  assessmentId: string;
  studentId: string;
  studentUid?: string;
  teacherUid: string;
  attemptCount: number;
  lastScore: number;
  bestScore: number;
}

export interface GradeSummaryRecord {
  summaryId: string;
  semesterId: string;
  classId: string;
  gradeLevel: GradeLevel;
  studentId: string;
  studentUid?: string;
  teacherUid: string;
  kkmApplied: number;
  taskAverage?: number;
  uhAverage?: number;
  pasScore?: number;
  temporaryScore?: number;
  estimatedReportScore?: number;
  isProvisional: boolean;
  predicateLetter: string;
  requiredPasScore?: number;
  pasGuidanceStatus: PasGuidanceStatus;
}

export interface ReportGradeRecord {
  reportId: string;
  semesterId: string;
  classId: string;
  studentId: string;
  studentUid?: string;
  teacherUid: string;
  formulaScore: number;
  adjustedFinalScore: number;
  adjustmentCategory?: string;
  isPublished: boolean;
}

export interface ReportTeacherNoteRecord {
  reportId: string;
  teacherUid: string;
  privateNote: string;
}

export interface ClassScheduleRecord {
  scheduleId: string;
  classId: string;
  semesterId: string;
  teacherUid: string;
  dayOfWeek: number; // 1 = Senin .. 7 = Minggu
  startTime: string;
  endTime: string;
}

export interface TrashItemRecord {
  trashId: string;
  teacherUid: string;
  entityType: 'CLASS' | 'CHAPTER' | 'MATERIAL' | 'ASSESSMENT';
  entityId: string;
  titleSnapshot: string;
  purgeAfterIso: string;
  restored: boolean;
  createdAtIso?: string;
}

export interface AuditLogRecord {
  logId: string;
  teacherUid: string;
  actorUid: string;
  actorName: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  traceId: string;
  createdAtIso?: string;
}

export interface ArchiveRecord {
  archiveId: string;
  semesterId?: string;
  teacherUid: string;
  archiveKind: 'SEMESTER_CLOSE' | 'INCREMENTAL_BACKUP' | 'WEEKLY_SNAPSHOT' | 'MANUAL_EXPORT';
  fileId?: string;
  sha256Checksum?: string;
  recordCount: number;
  createdAtIso?: string;
}

export type ChatRoomType = 'CLASS_DISCUSSION' | 'PRIVATE_TEACHER_STUDENT';

export interface ChatRoomRecord {
  roomId: string;
  roomType: ChatRoomType;
  semesterId: string;
  teacherUid: string;
  teacherName: string;
  classId: string;
  className: string;
  studentId?: string;
  studentUid?: string;
  studentName?: string;
  lastMessageText?: string;
  lastMessageSenderUid?: string;
  lastMessageSenderName?: string;
  lastMessageAtIso?: string;
  teacherUnreadCount: number;
  studentUnreadCount: number;
  isLocked?: boolean;
}

export interface ChatMessageRecord {
  messageId: string;
  roomId: string;
  roomType: ChatRoomType;
  semesterId: string;
  teacherUid: string;
  classId: string;
  targetStudentUid?: string;
  senderUid: string;
  senderRole: UserRole;
  senderName: string;
  senderPhotoFileId?: string;
  body: string;
  createdAtIso: string;
}

export type NotificationScope = 'USER' | 'CLASS' | 'GRADE' | 'ALL_STUDENTS';
export type NotificationCategory =
  | 'CHAT_PRIVAT'
  | 'CHAT_KELAS'
  | 'TUGAS'
  | 'NILAI'
  | 'MATERI'
  | 'UH'
  | 'PENGUMUMAN';

export interface NotificationRecord {
  notifId: string;
  teacherUid: string;
  recipientUid?: string;
  recipientScope: NotificationScope;
  classId?: string;
  gradeLevel?: GradeLevel;
  category: NotificationCategory;
  title: string;
  body: string;
  senderUid: string;
  senderName: string;
  targetTab?: string;
  targetRefId?: string;
  isRead: boolean;
  createdAtIso: string;
}

export interface NotificationReadStateRecord {
  uid: string;
  lastReadAtIso?: string;
  readNotifIds: string[];
}

export type SeasonalPresetType = 'RAMADHAN' | 'PESANTREN_KILAT' | 'PHBI' | 'CUSTOM';
export type SeasonalReportReviewStatus = 'MENUNGGU' | 'DITERIMA' | 'PERLU_LENGKAPI';

export interface SeasonalProgramRecord {
  programId: string;
  teacherUid: string;
  semesterId: string;
  presetType: SeasonalPresetType;
  title: string;
  subtitle?: string;
  startDate?: string;
  endDate?: string;
  targetGrades: GradeLevel[];
  isVisibleToStudents: boolean;
  checklistItems: string[];
  reportPrompts: string[];
  deletedAtIso?: string;
}

export interface SeasonalJournalEntryRecord {
  entryId: string;
  programId: string;
  teacherUid: string;
  semesterId: string;
  classId: string;
  className: string;
  studentId: string;
  studentUid?: string;
  studentName: string;
  dateKey: string;
  completedChecks: string[];
  quranReadingNote?: string;
  reflectionNote?: string;
  submittedAtIso: string;
}

export interface SeasonalReportSubmissionRecord {
  reportId: string;
  programId: string;
  promptTitle: string;
  teacherUid: string;
  semesterId: string;
  classId: string;
  className: string;
  studentId: string;
  studentUid?: string;
  studentName: string;
  summaryText?: string;
  externalLink?: string;
  fileId?: string;
  fileName?: string;
  reviewStatus: SeasonalReportReviewStatus;
  teacherNote?: string;
  submittedAtIso: string;
}

export type AttendanceStatus = 'HADIR' | 'SAKIT' | 'IZIN' | 'ALFA';

export interface AttendanceSessionRecord {
  sessionId: string;
  teacherUid: string;
  semesterId: string;
  classId: string;
  className: string;
  dateKey: string;
  meetingNumber: number;
  topicTitle: string;
  teachingNote?: string;
  presentCount: number;
  sickCount: number;
  excusedCount: number;
  absentCount: number;
  totalStudents: number;
  recordedAtIso: string;
}

export interface AttendanceEntryRecord {
  entryId: string;
  sessionId: string;
  teacherUid: string;
  semesterId: string;
  classId: string;
  className: string;
  studentId: string;
  studentUid?: string;
  studentName: string;
  dateKey: string;
  topicTitle: string;
  status: AttendanceStatus;
  note?: string;
  recordedAtIso: string;
}

export type TahfidzMethod = 'TATAP_MUKA' | 'VIDEO_REKAM';
export type TahfidzStatus =
  | 'BELUM_SETOR'
  | 'MENUNGGU_PENILAIAN'
  | 'PERLU_MUROJAAH'
  | 'LANCAR';

export interface TahfidzTargetRecord {
  targetId: string;
  teacherUid: string;
  semesterId: string;
  menuTitle: string;
  surahTitle: string;
  ayatRange?: string;
  arabicExcerpt?: string;
  instructions?: string;
  targetGrades: GradeLevel[];
  isVisibleToStudents: boolean;
  allowFaceToFace: boolean;
  allowVideoRecord: boolean;
  maxDurationSec: number;
  orderIndex: number;
  deletedAtIso?: string;
}

export interface TahfidzSubmissionRecord {
  submissionId: string;
  targetId: string;
  surahTitle: string;
  teacherUid: string;
  semesterId: string;
  classId: string;
  className: string;
  gradeLevel: GradeLevel;
  studentId: string;
  studentUid?: string;
  studentName: string;
  method: TahfidzMethod;
  videoFileId?: string;
  videoFileName?: string;
  videoDurationSec?: number;
  studentNote?: string;
  status: TahfidzStatus;
  score?: number;
  isScorePublished: boolean;
  teacherFeedback?: string;
  submittedAtIso: string;
  reviewedAtIso?: string;
}

export interface PaiWorkspaceData {
  settings: SystemSettingRecord;
  academicYears: AcademicYearRecord[];
  semesters: SemesterRecord[];
  activeSemesterId: string;
  classes: SchoolClassRecord[];
  students: StudentRecord[];
  enrollments: ClassEnrollmentRecord[];
  teachers: TeacherRecord[];
  teacherPublicProfiles?: TeacherPublicProfileRecord[];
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
  questionBanks?: QuestionBankRecord[];
  questionBankItems?: QuestionBankItemRecord[];
  uhAttempts: UhAttemptRecord[];
  practiceAttempts: PracticeAttemptRecord[];
  gradeSummaries: GradeSummaryRecord[];
  reportGrades: ReportGradeRecord[];
  reportTeacherNotes: ReportTeacherNoteRecord[];
  schedules: ClassScheduleRecord[];
  trashItems: TrashItemRecord[];
  auditLogs: AuditLogRecord[];
  archives: ArchiveRecord[];
  chatRooms?: ChatRoomRecord[];
  notifications?: NotificationRecord[];
  seasonalPrograms?: SeasonalProgramRecord[];
  seasonalJournals?: SeasonalJournalEntryRecord[];
  seasonalReports?: SeasonalReportSubmissionRecord[];
  attendanceSessions?: AttendanceSessionRecord[];
  attendanceEntries?: AttendanceEntryRecord[];
  tahfidzTargets?: TahfidzTargetRecord[];
  tahfidzSubmissions?: TahfidzSubmissionRecord[];
}

export interface ActiveSession {
  uid: string;
  role: UserRole;
  displayName: string;
  email?: string;
  studentId?: string;
  nis?: string;
  isSimulation: boolean;
  teacherOwnerUid: string;
}

export const DEFAULT_SYSTEM_SETTINGS: Omit<SystemSettingRecord, 'teacherUid'> = {
  settingKey: 'grading',
  bobotUh: 20,
  bobotTugas: 10,
  bobotPas: 70,
  kkmX: 75,
  kkmXI: 76,
  kkmXII: 77,
  latePenaltyPerDay: 10,
  maxLatePenalty: 50,
  remedialDays: 7,
  retentionDays: 30,
  caraPenilaianTampil: false,
  predicateA: 92,
  predicateB: 84,
  predicateC: 75,
  predicateAutoFromKkm: true,
  predicateAX: 92,
  predicateBX: 84,
  predicateCX: 75,
  predicateAXI: 92,
  predicateBXI: 84,
  predicateCXI: 76,
  predicateAXII: 93,
  predicateBXII: 85,
  predicateCXII: 77,
};
