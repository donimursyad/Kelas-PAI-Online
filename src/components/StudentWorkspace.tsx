import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import { CheckCircle2, FileText, Image as ImageIcon, RefreshCw, UploadCloud, X } from 'lucide-react';
import { auth } from '../lib/firebase';
import {
  buildStudentGradeSummary,
  compressImageIfNeeded,
  computeLateSubmissionPenalty,
  computePredicateLetter,
  computeUhEffectiveScore,
  formatWibDateTime,
  getKkmForGrade,
  getPredicateThresholdsForGrade,
  isPracticeOnlyAssessment,
  sanitizePaiArticleHtml,
} from '../lib/gradingEngine';
import { openProtectedFile, uploadFileToBackendOrDrive } from '../lib/driveUploadClient';
import type {
  ActiveSession,
  AssessmentRecord,
  AssessmentScoreRecord,
  AttendanceEntryRecord,
  ChapterRecord,
  ChatMessageRecord,
  ChatRoomRecord,
  ClassDeadlineRecord,
  ClassEnrollmentRecord,
  MaterialRecord,
  NotificationReadStateRecord,
  NotificationRecord,
  PracticeAttemptRecord,
  ReportGradeRecord,
  SeasonalJournalEntryRecord,
  SeasonalProgramRecord,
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
  UhAttemptRecord,
  UhQuestionRecord,
} from '../types/domain';
import {
  ArabicAwareText,
  BrandBookLogo,
  ChangePasswordModal,
  ConfirmDialog,
  HeaderAccountMenu,
  IosMobileTabBar,
  MaterialEmbedViewer,
  NavIcon,
  PageHeader,
  ProtectedAvatar,
  PWAInstallButton,
  ThemedModal,
} from './SharedUI';
import { StudentProfileView } from './ProfileView';
import { ChatWorkspace } from './ChatWorkspace';
import { NotificationBell } from './NotificationBell';
import { SeasonalWorkspace } from './SeasonalWorkspace';
import { StudentAttendanceCard } from './AttendanceWorkspace';
import {
  StudentTahfidzBanner,
  StudentTahfidzWorkspace,
} from './TahfidzWorkspace';
import {
  ClayCharacterTipCard,
  ClayDonutChart,
  ClayGradeIcon,
  ClayKpiCard,
  ClaySubmissionsIcon,
  ClayTargetIcon,
  ClayTasksIcon,
  WorkspaceDesktopHeader,
} from './ClayDashboardWidgets';

export type StudentTabId =
  | 'BERANDA'
  | 'TUGAS'
  | 'UH'
  | 'MATERI'
  | 'HAFALAN'
  | 'KEGIATAN_SITUASIONAL'
  | 'CHAT'
  | 'PROFIL';

interface StudentWorkspaceProps {
  session: ActiveSession;
  student: StudentRecord;
  teacherPublicProfile?: TeacherPublicProfileRecord;
  settings: SystemSettingRecord;
  semesters: SemesterRecord[];
  activeSemesterId: string;
  enrollments: ClassEnrollmentRecord[];
  chapters: ChapterRecord[];
  materials: MaterialRecord[];
  assessments: AssessmentRecord[];
  deadlines: ClassDeadlineRecord[];
  taskGroups?: TaskGroupRecord[];
  uhQuestions: UhQuestionRecord[]; // Strictly NO uhAnswerKeys passed here (BR-23)!
  ownSubmissions: SubmissionRecord[];
  ownScores: AssessmentScoreRecord[];
  ownUhAttempts: UhAttemptRecord[];
  ownPracticeAttempts: PracticeAttemptRecord[];
  ownReportGrades: ReportGradeRecord[];
  chatRooms?: ChatRoomRecord[];
  simulationMessagesByRoom?: Record<string, ChatMessageRecord[]>;
  notifications?: NotificationRecord[];
  notificationReadState?: NotificationReadStateRecord | null;
  seasonalPrograms?: SeasonalProgramRecord[];
  seasonalJournals?: SeasonalJournalEntryRecord[];
  seasonalReports?: SeasonalReportSubmissionRecord[];
  attendanceEntries?: AttendanceEntryRecord[];
  tahfidzTargets?: TahfidzTargetRecord[];
  tahfidzSubmissions?: TahfidzSubmissionRecord[];
  onSubmitTahfidzVideo?: (
    submission: TahfidzSubmissionRecord,
    uploadedFile: StoredFileRecord
  ) => Promise<void>;
  onSaveSeasonalJournal?: (entry: SeasonalJournalEntryRecord) => Promise<void>;
  onSubmitSeasonalReport?: (
    report: SeasonalReportSubmissionRecord,
    isNew: boolean,
    uploadedFile?: StoredFileRecord
  ) => Promise<void>;
  onSendChatMessage?: (room: ChatRoomRecord, body: string) => Promise<void>;
  onMarkChatRoomRead?: (roomId: string) => Promise<void>;
  onMarkAllNotificationsRead?: (notifIds: string[], directUserNotifIds: string[]) => Promise<void>;
  onMarkSingleNotificationRead?: (notif: NotificationRecord) => Promise<void>;
  onSubmitTask: (
    submission: SubmissionRecord,
    uploadedFile?: StoredFileRecord
  ) => Promise<void>;
  onRecordUhAttempt: (
    attempt: UhAttemptRecord,
    autoScoreRecord?: AssessmentScoreRecord,
    skipFirestoreWrite?: boolean
  ) => Promise<void>;
  onRecordPracticeAttempt: (practice: PracticeAttemptRecord) => Promise<void>;
  onUpdateStudentProfile?: (
    updates: { photoFileId?: string; contactPhone?: string },
    uploadedFile?: StoredFileRecord
  ) => Promise<void>;
  onChangeStudentPassword: (oldPass: string, newPass: string) => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
  onTabActive?: (tab: StudentTabId) => void;
  onRefreshNotifications?: () => void;
  onRefreshWorkspace?: () => Promise<void>;
  refreshingWorkspace?: boolean;
  onLogout: () => Promise<void>;
}

export function StudentWorkspace({
  session,
  student,
  teacherPublicProfile,
  settings,
  semesters,
  activeSemesterId,
  enrollments,
  chapters,
  materials,
  assessments,
  deadlines,
  taskGroups = [],
  uhQuestions,
  ownSubmissions,
  ownScores,
  ownUhAttempts,
  ownPracticeAttempts,
  ownReportGrades,
  chatRooms = [],
  simulationMessagesByRoom = {},
  notifications = [],
  notificationReadState = null,
  seasonalPrograms = [],
  seasonalJournals = [],
  seasonalReports = [],
  attendanceEntries = [],
  tahfidzTargets = [],
  tahfidzSubmissions = [],
  onSubmitTahfidzVideo,
  onSaveSeasonalJournal,
  onSubmitSeasonalReport,
  onSendChatMessage,
  onMarkChatRoomRead,
  onMarkAllNotificationsRead,
  onMarkSingleNotificationRead,
  onSubmitTask,
  onRecordUhAttempt,
  onRecordPracticeAttempt,
  onUpdateStudentProfile,
  onChangeStudentPassword,
  onNotify,
  onTabActive,
  onRefreshNotifications,
  onRefreshWorkspace,
  refreshingWorkspace = false,
  onLogout,
}: StudentWorkspaceProps) {
  const [activeTab, setActiveTab] = useState<StudentTabId>('BERANDA');

  useEffect(() => {
    onTabActive?.(activeTab);
  }, [activeTab, onTabActive]);
  const [selectedSemesterId, setSelectedSemesterId] = useState(activeSemesterId);
  const [berandaDonutMode, setBerandaDonutMode] = useState<'CAPAIAN' | 'BOBOT'>('CAPAIAN');
  const [caraPenilaianOpen, setCaraPenilaianOpen] = useState(false);
  const [changePassOpen, setChangePassOpen] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);

  // Task Submission Modal
  const [submitModalAss, setSubmitModalAss] = useState<AssessmentRecord | null>(null);
  const [linkInput, setLinkInput] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [selectedTaskFile, setSelectedTaskFile] = useState<File | null>(null);
  const [submittingBusy, setSubmittingBusy] = useState(false);

  // Unscored Practice Quiz Modal (BR-29)
  const [practiceModalAss, setPracticeModalAss] = useState<AssessmentRecord | null>(null);
  const [practiceAnswers, setPracticeAnswers] = useState<Record<string, string>>({});
  const [practiceResult, setPracticeResult] = useState<{
    computedScore: number;
    feedback: Array<{
      questionId: string;
      isCorrect: boolean;
      correctOption: string;
      explanation: string;
    }>;
  } | null>(null);

  // Live UH / Remedial Exam Runner State (BR-20..BR-26)
  const [runningAttempt, setRunningAttempt] = useState<{
    attempt: UhAttemptRecord;
    assessment: AssessmentRecord;
    questions: UhQuestionRecord[];
  } | null>(null);
  const [uhAnswers, setUhAnswers] = useState<Record<string, string>>({});
  const [remainingSeconds, setRemainingSeconds] = useState<number>(0);
  const [uhSubmitting, setUhSubmitting] = useState(false);
  const [practiceSubmitting, setPracticeSubmitting] = useState(false);
  const autoSubmitTriggeredRef = useRef(false);
  const latestFinishUhRef = useRef<(autoSubmitted?: boolean) => Promise<void>>(async () => {});

  const visibleEnrollments = useMemo(
    () => enrollments.filter((e) => e.studentId === student.studentId && e.visibilityToStudent),
    [enrollments, student.studentId]
  );

  const currentEnrollment = useMemo(
    () =>
      visibleEnrollments.find((e) => e.semesterId === selectedSemesterId) ||
      visibleEnrollments[0],
    [visibleEnrollments, selectedSemesterId]
  );

  const currentSemester = semesters.find((s) => s.semesterId === selectedSemesterId);
  const isReadOnlyArchive =
    !currentSemester ||
    currentSemester.status === 'ARSIP' ||
    selectedSemesterId !== activeSemesterId;

  const activeClassId = currentEnrollment?.classId || student.activeClassId || '';
  const activeGradeLevel = currentEnrollment?.gradeLevel || student.activeGradeLevel;
  const kkm = getKkmForGrade(activeGradeLevel, settings);

  // Published scores for selected semester (BR-13: Only published scores visible to student!)
  const semesterScores = useMemo(
    () =>
      ownScores.filter(
        (sc) => sc.semesterId === selectedSemesterId && sc.isPublishedToStudent
      ),
    [ownScores, selectedSemesterId]
  );

  const personalSummary = useMemo(
    () =>
      buildStudentGradeSummary({
        semesterId: selectedSemesterId,
        classId: activeClassId,
        gradeLevel: activeGradeLevel,
        studentId: student.studentId,
        studentUid: student.studentUid,
        teacherUid: session.teacherOwnerUid,
        settings,
        publishedAssessments: assessments.filter((a) => a.semesterId === selectedSemesterId),
        studentScores: semesterScores,
        forStudentView: true,
      }),
    [
      selectedSemesterId,
      activeClassId,
      activeGradeLevel,
      student.studentId,
      student.studentUid,
      session.teacherOwnerUid,
      settings,
      assessments,
      semesterScores,
    ]
  );

  const publishedReportGrade = useMemo(
    () =>
      ownReportGrades.find(
        (r) => r.semesterId === selectedSemesterId && r.isPublished
      ),
    [ownReportGrades, selectedSemesterId]
  );

  const gradeChapters = useMemo(
    () =>
      chapters
        .filter(
          (c) =>
            c.semesterId === selectedSemesterId &&
            c.gradeLevel === activeGradeLevel &&
            !c.deletedAtIso
        )
        .sort((a, b) => a.orderIndex - b.orderIndex),
    [chapters, selectedSemesterId, activeGradeLevel]
  );

  const gradeTasks = useMemo(
    () =>
      assessments.filter(
        (a) =>
          a.semesterId === selectedSemesterId &&
          a.gradeLevel === activeGradeLevel &&
          a.type === 'TUGAS' &&
          a.isPublished &&
          !a.deletedAtIso
      ),
    [assessments, selectedSemesterId, activeGradeLevel]
  );

  const gradePractices = useMemo(
    () =>
      assessments.filter(
        (a) =>
          a.semesterId === selectedSemesterId &&
          a.gradeLevel === activeGradeLevel &&
          isPracticeOnlyAssessment(a) &&
          a.isPublished &&
          !a.deletedAtIso
      ),
    [assessments, selectedSemesterId, activeGradeLevel]
  );

  const gradeUhs = useMemo(
    () =>
      assessments.filter(
        (a) =>
          a.semesterId === selectedSemesterId &&
          a.gradeLevel === activeGradeLevel &&
          a.type === 'UH' &&
          !isPracticeOnlyAssessment(a) &&
          a.isPublished &&
          !a.deletedAtIso
      ),
    [assessments, selectedSemesterId, activeGradeLevel]
  );

  const findGroupForTask = (assessmentId: string): TaskGroupRecord | undefined =>
    taskGroups.find(
      (g) =>
        g.assessmentId === assessmentId &&
        (g.memberStudentIds.includes(student.studentId) ||
          Boolean(student.studentUid && g.memberStudentUids.includes(student.studentUid)))
    );

  const findSubmissionForTask = (assessmentId: string): SubmissionRecord | undefined => {
    const grp = findGroupForTask(assessmentId);
    if (grp) {
      return ownSubmissions.find(
        (s) =>
          s.assessmentId === assessmentId &&
          (s.groupId === grp.groupId || grp.memberStudentIds.includes(s.studentId))
      );
    }
    return ownSubmissions.find((s) => s.assessmentId === assessmentId);
  };

  // Perlu Dikerjakan Items (FT-40)
  const pendingActionItems = useMemo(() => {
    if (isReadOnlyArchive) return [];
    const items: Array<{ id: string; title: string; badge: string; targetTab: StudentTabId }> = [];

    for (const t of gradeTasks) {
      if (t.assessmentId.startsWith('ass_thf_')) continue;
      const grp = t.isGroupTask ? findGroupForTask(t.assessmentId) : undefined;
      const sub = grp
        ? ownSubmissions.find(
            (s) =>
              s.assessmentId === t.assessmentId &&
              (s.groupId === grp.groupId || grp.memberStudentIds.includes(s.studentId))
          )
        : ownSubmissions.find((s) => s.assessmentId === t.assessmentId);
      if (!sub) {
        items.push({
          id: `todo_${t.assessmentId}`,
          title: t.title,
          badge: grp ? `Tugas Kelompok (${grp.groupName}) Belum Dikumpulkan` : 'Tugas Belum Dikumpulkan',
          targetTab: 'TUGAS',
        });
      } else if (sub.revisionRequested) {
        items.push({
          id: `rev_${t.assessmentId}`,
          title: t.title,
          badge: 'Guru Meminta Revisi',
          targetTab: 'TUGAS',
        });
      }
    }

    for (const u of gradeUhs) {
      const sc = semesterScores.find((s) => s.assessmentId === u.assessmentId);
      const activeAt = ownUhAttempts.find(
        (at) =>
          at.assessmentId === u.assessmentId &&
          at.attemptKind === 'UTAMA' &&
          at.status !== 'DIBATALKAN_GURU'
      );
      if (u.uhMethod === 'DARING' && !activeAt && !sc) {
        items.push({
          id: `uh_${u.assessmentId}`,
          title: u.title,
          badge: 'Ulangan Harian Daring Tersedia',
          targetTab: 'UH',
        });
      } else if (
        u.uhMethod === 'DARING' &&
        u.autoRemedialEnabled &&
        sc &&
        sc.effectiveScore < kkm &&
        sc.remedialScore === undefined
      ) {
        items.push({
          id: `rem_${u.assessmentId}`,
          title: `Remedial: ${u.title}`,
          badge: `Nilai ${sc.originalScore} (Di bawah batas tuntas ${kkm})`,
          targetTab: 'UH',
        });
      }
    }
    return items;
  }, [
    isReadOnlyArchive,
    gradeTasks,
    gradeUhs,
    ownSubmissions,
    taskGroups,
    student.studentId,
    student.studentUid,
    semesterScores,
    ownUhAttempts,
    kkm,
  ]);

  // Countdown & Jittered Auto-Submit for Active UH Attempt (BR-24)
  useEffect(() => {
    if (!runningAttempt) return;
    const tick = () => {
      const diffSec = Math.max(
        0,
        Math.floor(
          (new Date(runningAttempt.attempt.mustSubmitByIso).getTime() - Date.now()) / 1000
        )
      );
      setRemainingSeconds(diffSec);
      if (diffSec <= 0 && !autoSubmitTriggeredRef.current) {
        autoSubmitTriggeredRef.current = true;
        // BR-24: Random jitter 0-5s to prevent thundering herd when 42 students finish simultaneously
        const jitterMs = Math.floor(Math.random() * 4500);
        setTimeout(() => {
          void latestFinishUhRef.current(true);
        }, jitterMs);
      }
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [runningAttempt]);

  const handleStartUhOrRemedial = async (
    ass: AssessmentRecord,
    kind: 'UTAMA' | 'REMEDIAL'
  ) => {
    const packetQs = uhQuestions.filter(
      (q) =>
        q.assessmentId === ass.assessmentId &&
        (q.packetType === kind || (kind === 'REMEDIAL' && q.packetType === 'UTAMA'))
    );
    // Prefer REMEDIAL packet if teacher created dedicated remedial questions, else fallback cleanly
    const dedicatedRemedial = uhQuestions.filter(
      (q) => q.assessmentId === ass.assessmentId && q.packetType === 'REMEDIAL'
    );
    const chosenQs =
      kind === 'REMEDIAL' && dedicatedRemedial.length > 0 ? dedicatedRemedial : packetQs;

    if (chosenQs.length === 0) {
      onNotify('error', 'Butir soal untuk ujian ini belum tersedia.');
      return;
    }

    const orderedQs = ass.shuffleQuestions
      ? [...chosenQs].sort((a, b) => a.questionId.localeCompare(b.questionId))
      : chosenQs;

    const existingRunning = ownUhAttempts.find(
      (at) =>
        at.assessmentId === ass.assessmentId &&
        at.attemptKind === kind &&
        at.status === 'BERJALAN'
    );

    const nowMs = Date.now();
    const attempt: UhAttemptRecord =
      existingRunning || {
        attemptId: `att_${ass.assessmentId}_${student.studentId}_${kind}_${nowMs}`,
        assessmentId: ass.assessmentId,
        semesterId: selectedSemesterId,
        classId: activeClassId,
        studentId: student.studentId,
        studentUid: student.studentUid || auth.currentUser?.uid || '',
        teacherUid: session.teacherOwnerUid,
        attemptKind: kind,
        status: 'BERJALAN',
        startedAtIso: new Date(nowMs).toISOString(),
        mustSubmitByIso: new Date(
          nowMs + (ass.durationMinutes || 30) * 60 * 1000
        ).toISOString(),
      };

    if (!existingRunning) {
      try {
        await onRecordUhAttempt(attempt);
      } catch {
        onNotify(
          'error',
          'Gagal memulai sesi Ulangan Harian di server. Periksa koneksi internet Anda lalu coba lagi.'
        );
        return;
      }
    }

    const savedDraft = localStorage.getItem(`pai_uh_ans_${attempt.attemptId}`);
    if (savedDraft) {
      try {
        setUhAnswers(JSON.parse(savedDraft) as Record<string, string>);
      } catch {
        setUhAnswers({});
      }
    } else {
      setUhAnswers({});
    }

    autoSubmitTriggeredRef.current = false;
    setRunningAttempt({ attempt, assessment: ass, questions: orderedQs });
  };

  const handleSelectUhOption = (questionId: string, opt: string) => {
    setUhAnswers((prev) => {
      const next = { ...prev, [questionId]: opt };
      if (runningAttempt) {
        try {
          localStorage.setItem(
            `pai_uh_ans_${runningAttempt.attempt.attemptId}`,
            JSON.stringify(next)
          );
        } catch {
          // Ignore storage quota
        }
      }
      return next;
    });
  };

  const handleFinishUhAttempt = async (autoSubmitted = false) => {
    if (!runningAttempt || uhSubmitting) return;
    setUhSubmitting(true);
    try {
      const requestId = `req_uh_${runningAttempt.attempt.attemptId}`;
      const idToken =
        !session.isSimulation && auth.currentUser
          ? await auth.currentUser.getIdToken()
          : undefined;
      const res = await fetch('/api/uh/submit-attempt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requestId,
          assessmentId: runningAttempt.assessment.assessmentId,
          questionIds: runningAttempt.questions.map((q) => q.questionId),
          answers: uhAnswers,
          mode: 'UH',
          mustSubmitByIso: runningAttempt.attempt.mustSubmitByIso,
          autoSubmitted,
          idToken,
          isSimulation: session.isSimulation,
          attemptId: runningAttempt.attempt.attemptId,
          attemptKind: runningAttempt.attempt.attemptKind,
          studentId: student.studentId,
          classId: activeClassId,
          semesterId: selectedSemesterId,
        }),
      });
      const body = (await res.json()) as {
        status: string;
        message?: string;
        data?: {
          computedScore: number;
          effectiveScore?: number;
          isPublishedToStudent?: boolean;
          scorePersistedToFirestore?: boolean;
          attemptPersistedToFirestore?: boolean;
          submittedAtIso: string;
          status: 'TERKIRIM' | 'OTOMATIS_TERKIRIM';
        };
      };

      if (!res.ok || body.status !== 'ok' || !body.data) {
        onNotify('error', body.message || 'Gagal mengirim jawaban ujian. Jawaban tetap aman tersimpan di perangkat.');
        return;
      }

      const completedAttempt: UhAttemptRecord = {
        ...runningAttempt.attempt,
        studentUid: runningAttempt.attempt.studentUid || student.studentUid || auth.currentUser?.uid || '',
        status: body.data.status,
        submittedAtIso: body.data.submittedAtIso,
        computedScore: body.data.computedScore,
        submitRequestId: requestId,
      };

      const dl = deadlines.find(
        (d) =>
          d.assessmentId === runningAttempt.assessment.assessmentId &&
          d.classId === activeClassId
      );
      const prevScore = ownScores.find(
        (s) => s.assessmentId === runningAttempt.assessment.assessmentId
      );
      const resolvedPublished =
        body.data.isPublishedToStudent ?? dl?.scoresPublished ?? true;

      let scoreRecord: AssessmentScoreRecord;
      if (runningAttempt.attempt.attemptKind === 'REMEDIAL' && prevScore) {
        const eff =
          body.data.effectiveScore ??
          computeUhEffectiveScore(
            prevScore.originalScore,
            body.data.computedScore,
            kkm
          );
        scoreRecord = {
          ...prevScore,
          remedialScore: body.data.computedScore,
          effectiveScore: eff,
          isPublishedToStudent: resolvedPublished,
        };
      } else {
        scoreRecord = {
          scoreId: `${runningAttempt.assessment.assessmentId}_${student.studentId}`,
          assessmentId: runningAttempt.assessment.assessmentId,
          assessmentType: 'UH',
          semesterId: selectedSemesterId,
          classId: activeClassId,
          studentId: student.studentId,
          studentUid: student.studentUid || auth.currentUser?.uid || '',
          teacherUid: session.teacherOwnerUid,
          rawScore: body.data.computedScore,
          penaltyAppliedPercent: 0,
          originalScore: body.data.computedScore,
          effectiveScore: body.data.effectiveScore ?? body.data.computedScore,
          teacherComment: 'Dinilai otomatis oleh sistem ujian daring.',
          isPublishedToStudent: resolvedPublished,
        };
      }

      await onRecordUhAttempt(
        completedAttempt,
        scoreRecord,
        Boolean(body.data.attemptPersistedToFirestore)
      );
      localStorage.removeItem(`pai_uh_ans_${runningAttempt.attempt.attemptId}`);
      setRunningAttempt(null);
      onNotify(
        'success',
        autoSubmitted
          ? 'Waktu habis — jawaban Anda telah dikirim otomatis ke server.'
          : 'Alhamdulillah, jawaban Ulangan Harian berhasil dikirim!'
      );
    } catch {
      onNotify(
        'error',
        'Koneksi terputus saat mengirim. Jangan tutup halaman, jawaban Anda tersimpan lokal dan siap dikirim ulang.'
      );
    } finally {
      setUhSubmitting(false);
    }
  };

  latestFinishUhRef.current = handleFinishUhAttempt;

  const handleTaskSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!submitModalAss) return;
    if (!selectedTaskFile && !linkInput.trim()) {
      onNotify('error', 'Unggah berkas tugas atau sertakan tautan dokumen terlebih dahulu.');
      return;
    }

    const dl = deadlines.find(
      (d) => d.assessmentId === submitModalAss.assessmentId && d.classId === activeClassId
    );
    if (!dl?.dueAtIso) {
      onNotify('error', 'Tenggat kelas belum diatur oleh Guru PAI.');
      return;
    }

    setSubmittingBusy(true);
    try {
      const requestId = `req_sub_${submitModalAss.assessmentId}_${student.studentId}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      let uploadedStored: StoredFileRecord | undefined;

      if (selectedTaskFile) {
        const readyFile = await compressImageIfNeeded(selectedTaskFile);
        if (readyFile.size > 25 * 1024 * 1024) {
          onNotify('error', 'Ukuran berkas melebihi batas maksimal 25 MB.');
          return;
        }
        try {
          const uploaded = await uploadFileToBackendOrDrive({
            file: readyFile,
            category: 'STUDENT_SUBMISSION',
            semesterId: selectedSemesterId,
            ownerStudentId: student.studentId,
            studentName: student.fullName || '',
            className: currentEnrollment?.className || student.activeClassName || '',
            assessmentTitle: submitModalAss.title || '',
            uploadedByUid: session.uid,
            isPinned: false,
            requestId,
          });
          uploadedStored = {
            fileId: uploaded.fileId,
            driveFileId: uploaded.driveFileId,
            teacherUid: session.teacherOwnerUid,
            ownerStudentId: student.studentId,
            semesterId: selectedSemesterId,
            category: 'STUDENT_SUBMISSION',
            retentionPolicy: 'PURGE_30D_AFTER_CLOSE',
            isPinned: false,
            originalName: uploaded.originalName,
            mimeType: uploaded.mimeType,
            sizeBytes: uploaded.sizeBytes,
            status: 'ACTIVE',
          };
        } catch (uploadErr) {
          onNotify(
            'error',
            uploadErr instanceof Error
              ? uploadErr.message
              : 'Gagal mengunggah berkas tugas. Coba kompres atau pilih berkas ulang.'
          );
          return;
        }
      }

      const nowIso = new Date().toISOString();
      const lateCalc = computeLateSubmissionPenalty(
        nowIso,
        dl.dueAtIso,
        submitModalAss.latePenaltyPerDay,
        submitModalAss.maxLatePenalty
      );

      const myGroup = submitModalAss.isGroupTask
        ? findGroupForTask(submitModalAss.assessmentId)
        : undefined;
      const prevSub = findSubmissionForTask(submitModalAss.assessmentId);

      const submission: SubmissionRecord = {
        submissionId:
          prevSub?.submissionId ||
          (myGroup
            ? `grp_${submitModalAss.assessmentId}_${myGroup.groupId}`
            : `${submitModalAss.assessmentId}_${student.studentId}`),
        assessmentId: submitModalAss.assessmentId,
        semesterId: selectedSemesterId,
        classId: activeClassId,
        studentId: student.studentId,
        studentUid: student.studentUid || auth.currentUser?.uid || '',
        teacherUid: session.teacherOwnerUid,
        fileId: uploadedStored?.fileId || prevSub?.fileId || '',
        fileName: uploadedStored?.originalName || prevSub?.fileName || '',
        submittedLink: linkInput.trim(),
        studentNote: noteInput.trim().slice(0, 300),
        submittedAtIso: nowIso,
        isLate: lateCalc.isLate,
        daysLate: lateCalc.daysLate,
        penaltyPercent: lateCalc.penaltyPercent,
        penaltyWaivedByTeacher: prevSub?.penaltyWaivedByTeacher || false,
        reuploadCount: prevSub ? prevSub.reuploadCount + 1 : 0,
        revisionRequested: false,
        revisionNote: '',
        isPinnedPortfolio: prevSub?.isPinnedPortfolio || false,
        lastRequestId: requestId,
        ...(myGroup
          ? {
              groupId: prevSub?.groupId || myGroup.groupId,
              submittedByStudentId: student.studentId,
              submittedByName: student.fullName.slice(0, 120),
              sharedStudentUids:
                prevSub?.sharedStudentUids && prevSub.sharedStudentUids.length > 0
                  ? prevSub.sharedStudentUids
                  : myGroup.memberStudentUids,
            }
          : {}),
      };

      await onSubmitTask(submission, uploadedStored);
      setSubmitModalAss(null);
      setSelectedTaskFile(null);
      setLinkInput('');
      setNoteInput('');
      onNotify(
        'success',
        prevSub
          ? 'Unggahan ulang tugas berhasil menggantikan pengiriman sebelumnya.'
          : myGroup
            ? `Alhamdulillah, tugas ${myGroup.groupName} berhasil dikumpulkan!`
            : 'Alhamdulillah, tugas berhasil dikumpulkan!'
      );
    } catch (err) {
      console.error('Gagal mengumpulkan tugas:', err);
      onNotify(
        'error',
        'Gagal menyimpan pengumpulan tugas ke database. Periksa koneksi internet Anda lalu coba kirim lagi.'
      );
    } finally {
      setSubmittingBusy(false);
    }
  };

  const handleSubmitPracticeQuiz = async () => {
    if (!practiceModalAss || practiceSubmitting) return;
    const qs = uhQuestions.filter(
      (q) => q.assessmentId === practiceModalAss.assessmentId && q.packetType === 'LATIHAN'
    );
    if (qs.length === 0) return;

    setPracticeSubmitting(true);
    try {
      const idToken =
        !session.isSimulation && auth.currentUser
          ? await auth.currentUser.getIdToken().catch(() => undefined)
          : undefined;
      const res = await fetch('/api/uh/submit-attempt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requestId: `req_lat_${practiceModalAss.assessmentId}_${Date.now()}`,
          assessmentId: practiceModalAss.assessmentId,
          questionIds: qs.map((q) => q.questionId),
          answers: practiceAnswers,
          mode: 'LATIHAN',
          idToken,
          isSimulation: session.isSimulation,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        status?: string;
        message?: string;
        data?: {
          computedScore: number;
          practiceFeedback?: Array<{
            questionId: string;
            isCorrect: boolean;
            correctOption: string;
            explanation: string;
          }>;
        };
      };
      if (!res.ok || body.status !== 'ok' || !body.data) {
        onNotify('error', body.message || 'Gagal memeriksa jawaban latihan. Periksa koneksi Anda lalu coba lagi.');
        return;
      }
      setPracticeResult({
        computedScore: body.data.computedScore,
        feedback: body.data.practiceFeedback || [],
      });
      const prev = ownPracticeAttempts.find(
        (p) => p.assessmentId === practiceModalAss.assessmentId
      );
      await onRecordPracticeAttempt({
        practiceId: `${practiceModalAss.assessmentId}_${student.studentId}`,
        assessmentId: practiceModalAss.assessmentId,
        studentId: student.studentId,
        studentUid: student.studentUid || auth.currentUser?.uid || '',
        teacherUid: session.teacherOwnerUid,
        attemptCount: (prev?.attemptCount || 0) + 1,
        lastScore: body.data.computedScore,
        bestScore: Math.max(prev?.bestScore || 0, body.data.computedScore),
      });
    } catch {
      onNotify('error', 'Koneksi terputus saat memeriksa jawaban latihan. Silakan coba lagi.');
    } finally {
      setPracticeSubmitting(false);
    }
  };

  const handleSelectTab = (tab: StudentTabId) => {
    setActiveTab(tab);
    if (typeof window !== 'undefined' && window.scrollY > 40) {
      window.scrollTo(0, 0);
    }
  };

  const chatUnreadTotal = useMemo(
    () => chatRooms.reduce((sum, r) => sum + (r.studentUnreadCount || 0), 0),
    [chatRooms]
  );

  const visibleSeasonalPrograms = useMemo(
    () =>
      seasonalPrograms.filter(
        (p) =>
          !p.deletedAtIso &&
          p.isVisibleToStudents &&
          (p.targetGrades.length === 0 || p.targetGrades.includes(activeGradeLevel))
      ),
    [seasonalPrograms, activeGradeLevel]
  );

  const visibleTahfidzTargets = useMemo(
    () =>
      tahfidzTargets
        .filter(
          (t) =>
            !t.deletedAtIso &&
            t.isVisibleToStudents &&
            t.semesterId === (selectedSemesterId || activeSemesterId) &&
            t.targetGrades.includes(activeGradeLevel)
        )
        .sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0)),
    [tahfidzTargets, selectedSemesterId, activeSemesterId, activeGradeLevel]
  );

  useEffect(() => {
    if (activeTab === 'HAFALAN' && visibleTahfidzTargets.length === 0) {
      setActiveTab('BERANDA');
    }
  }, [activeTab, visibleTahfidzTargets.length]);

  const handleNotificationTargetNavigate = (notif: NotificationRecord) => {
    if (notif.targetTab === 'HAFALAN' && visibleTahfidzTargets.length > 0) {
      handleSelectTab('HAFALAN');
      return;
    }
    if (notif.targetTab === 'KEGIATAN_SITUASIONAL') {
      handleSelectTab('KEGIATAN_SITUASIONAL');
      return;
    }
    if (notif.targetTab === 'CHAT' || notif.category === 'CHAT_PRIVAT' || notif.category === 'CHAT_KELAS') {
      handleSelectTab('CHAT');
      return;
    }
    if (notif.targetTab === 'TUGAS' || notif.category === 'TUGAS') {
      handleSelectTab('TUGAS');
      return;
    }
    if (notif.targetTab === 'UH' || notif.category === 'UH') {
      handleSelectTab('UH');
      return;
    }
    if (notif.targetTab === 'MATERI' || notif.category === 'MATERI') {
      handleSelectTab('MATERI');
      return;
    }
    handleSelectTab('BERANDA');
  };

  const studentNavItems: Array<{
    id: StudentTabId;
    label: string;
    shortLabel: string;
    icon: string;
    badgeCount?: number;
  }> = [
    { id: 'BERANDA', label: 'Beranda & Nilai', shortLabel: 'Beranda', icon: 'dasbor' },
    {
      id: 'TUGAS',
      label: 'Tugas',
      shortLabel: 'Tugas',
      icon: 'tugas',
      badgeCount: pendingActionItems.filter((i) => i.targetTab === 'TUGAS').length,
    },
    {
      id: 'UH',
      label: 'Latihan & Ulangan',
      shortLabel: 'Ulangan',
      icon: 'ulangan',
      badgeCount: pendingActionItems.filter((i) => i.targetTab === 'UH').length,
    },
    { id: 'MATERI', label: 'Materi Belajar', shortLabel: 'Materi', icon: 'materi' },
    ...(visibleTahfidzTargets.length > 0
      ? [
          {
            id: 'HAFALAN' as const,
            label: visibleTahfidzTargets[0].menuTitle || "Setoran Hafalan Qur'an",
            shortLabel: 'Hafalan',
            icon: 'hafalan',
          },
        ]
      : []),
    ...(visibleSeasonalPrograms.length > 0
      ? [
          {
            id: 'KEGIATAN_SITUASIONAL' as const,
            label:
              visibleSeasonalPrograms.length === 1
                ? visibleSeasonalPrograms[0].title
                : 'Kegiatan PAI',
            shortLabel: 'Kegiatan',
            icon: 'kegiatan',
          },
        ]
      : []),
    {
      id: 'CHAT',
      label: 'Diskusi & Chat',
      shortLabel: 'Chat',
      icon: 'chat',
      badgeCount: chatUnreadTotal,
    },
    { id: 'PROFIL', label: 'Profil Saya', shortLabel: 'Profil', icon: 'profil' },
  ];

  const studentDonutSegments = useMemo(() => {
    if (berandaDonutMode === 'BOBOT') {
      return [
        {
          id: 'tugas',
          label: 'Bobot Tugas',
          value: settings.bobotTugas,
          displayValue: `${settings.bobotTugas}%`,
          color: '#059669',
          percentLabel: `${settings.bobotTugas}%`,
        },
        {
          id: 'uh',
          label: 'Bobot Ulangan Harian',
          value: settings.bobotUh,
          displayValue: `${settings.bobotUh}%`,
          color: '#14274e',
          percentLabel: `${settings.bobotUh}%`,
        },
        {
          id: 'pas',
          label: 'Bobot Penilaian Akhir Semester',
          value: settings.bobotPas,
          displayValue: `${settings.bobotPas}%`,
          color: '#d97706',
          percentLabel: `${settings.bobotPas}%`,
        },
      ];
    }
    const taskScore = personalSummary.taskAverage ?? 0;
    const uhScore = personalSummary.uhAverage ?? 0;
    const pasScore = personalSummary.pasScore ?? 0;
    return [
      {
        id: 'tugas',
        label: 'Rata-rata Tugas',
        value: taskScore,
        displayValue: personalSummary.taskAverage !== undefined ? String(taskScore) : 'Belum ada',
        color: '#059669',
        percentLabel: `${settings.bobotTugas}%`,
      },
      {
        id: 'uh',
        label: 'Rata-rata Ulangan',
        value: uhScore,
        displayValue: personalSummary.uhAverage !== undefined ? String(uhScore) : 'Belum ada',
        color: '#14274e',
        percentLabel: `${settings.bobotUh}%`,
      },
      {
        id: 'pas',
        label: 'Nilai PAS',
        value: pasScore,
        displayValue: personalSummary.pasScore !== undefined ? String(pasScore) : 'Menunggu',
        color: '#d97706',
        percentLabel: `${settings.bobotPas}%`,
      },
    ];
  }, [berandaDonutMode, settings.bobotTugas, settings.bobotUh, settings.bobotPas, personalSummary]);

  const studentTipConfig = useMemo(() => {
    if (pendingActionItems.length > 0) {
      const first = pendingActionItems[0];
      return {
        title: `Selesaikan ${pendingActionItems.length} Agenda Belajar`,
        body: `"${first.title}" menunggu diselesaikan. Kerjakan lebih awal agar nilai tetap optimal tanpa potongan keterlambatan.`,
        actionLabel: 'Kerjakan Sekarang',
        onAction: () => handleSelectTab(first.targetTab),
      };
    }
    if (personalSummary.pasGuidanceStatus === 'NEEDS_IMPROVEMENT') {
      return {
        title: 'Tips Peningkatan Nilai',
        body: `Nilai sementara masih perlu ditingkatkan menuju batas tuntas ${kkm}. Manfaatkan fitur Latihan Soal dan remedial Ulangan Harian.`,
        actionLabel: 'Buka Latihan & UH',
        onAction: () => handleSelectTab('UH'),
      };
    }
    if (personalSummary.pasGuidanceStatus === 'SAFE' || personalSummary.pasGuidanceStatus === 'COMPLETE') {
      return {
        title: 'Capaian Terjaga Baik',
        body: `Alhamdulillah, progres tugas dan ulangan Anda sudah melampaui batas tuntas ${kkm}. Pertahankan konsistensi hafalan dan materi bab terbaru.`,
        actionLabel: 'Buka Materi',
        onAction: () => handleSelectTab('MATERI'),
      };
    }
    return {
      title: 'Tips Belajar Harian',
      body: `Untuk mencapai batas tuntas ${kkm}, target minimal Penilaian Akhir Semester Anda adalah ${personalSummary.requiredPasScore}. Terus berlatih dari modul bab!`,
      actionLabel: 'Lihat Materi',
      onAction: () => handleSelectTab('MATERI'),
    };
  }, [pendingActionItems, personalSummary, kkm]);

  return (
    <MotionConfig reducedMotion="user">
    <div className="min-h-screen bg-[#f4efdf] text-[#14274e]">
      {/* Bilah Atas Mobile / Ujian Fokus */}
      <header
        className={`sticky top-0 z-30 border-b border-[#e5decb] bg-[#fffdf8]/95 text-[#14274e] shadow-[0_6px_18px_rgba(20,39,78,0.06)] backdrop-blur-md ${
          runningAttempt ? 'block' : 'lg:hidden'
        }`}
      >
        <div className="mx-auto flex h-[54px] max-w-5xl items-center justify-between gap-2 px-3.5 sm:px-6">
          <button
            type="button"
            disabled={Boolean(runningAttempt)}
            onClick={() => handleSelectTab('BERANDA')}
            title="Kembali ke Beranda"
            className="flex min-w-0 items-center gap-2.5 rounded-xl text-left transition-opacity hover:opacity-80 disabled:pointer-events-none"
          >
            <BrandBookLogo size={32} />
            <div className="min-w-0">
              <p className="truncate text-sm font-extrabold leading-none tracking-tight text-[#14274e]">
                Kelas PAI Digital
              </p>
              <p className="mt-0.5 truncate whitespace-nowrap text-[10px] font-semibold text-[#14274e]/65">
                {runningAttempt
                  ? 'Mode Ujian Fokus · Pendidikan Agama Islam'
                  : `${student.fullName.split(' ')[0]} · Kelas ${currentEnrollment?.className || student.activeClassName || '–'}`}
              </p>
            </div>
          </button>

          <div className="flex shrink-0 items-center gap-2">
            {!runningAttempt && visibleTahfidzTargets.length > 0 && (
              <button
                type="button"
                onClick={() => handleSelectTab('HAFALAN')}
                title={visibleTahfidzTargets[0].menuTitle || "Setoran Hafalan Qur'an"}
                aria-label={visibleTahfidzTargets[0].menuTitle || "Setoran Hafalan Qur'an"}
                className={`flex h-9 items-center gap-1 rounded-full px-2.5 text-[11px] font-extrabold transition-all ${
                  activeTab === 'HAFALAN'
                    ? 'clay-btn-emerald'
                    : 'clay-btn-soft text-[#047857]'
                }`}
              >
                <NavIcon name="hafalan" active={activeTab === 'HAFALAN'} className="h-4 w-4 shrink-0" />
                <span className="hidden min-[400px]:inline">Hafalan</span>
              </button>
            )}
            {!runningAttempt && visibleSeasonalPrograms.length > 0 && (
              <button
                type="button"
                onClick={() => handleSelectTab('KEGIATAN_SITUASIONAL')}
                title={visibleSeasonalPrograms[0].title}
                aria-label={visibleSeasonalPrograms[0].title}
                className={`flex h-9 items-center gap-1 rounded-full px-2.5 text-[11px] font-extrabold transition-all ${
                  activeTab === 'KEGIATAN_SITUASIONAL'
                    ? 'clay-btn-emerald'
                    : 'clay-btn-soft text-[#047857]'
                }`}
              >
                <NavIcon name="kegiatan" active={activeTab === 'KEGIATAN_SITUASIONAL'} className="h-4 w-4 shrink-0" />
                <span className="hidden min-[400px]:inline">Kegiatan</span>
              </button>
            )}
            {!runningAttempt && settings.caraPenilaianTampil && (
              <button
                type="button"
                onClick={() => setCaraPenilaianOpen(true)}
                className="clay-btn-soft hidden min-h-[36px] whitespace-nowrap rounded-full px-3.5 text-xs text-[#047857] sm:inline-flex sm:items-center"
              >
                Cara Penilaian
              </button>
            )}
            {!runningAttempt && onRefreshWorkspace && !session.isSimulation && (
              <button
                type="button"
                disabled={refreshingWorkspace}
                onClick={() => void onRefreshWorkspace()}
                title="Segarkan Data Terbaru"
                aria-label="Segarkan Data Terbaru"
                className="clay-btn-soft flex h-9 w-9 items-center justify-center rounded-full disabled:opacity-50"
              >
                <RefreshCw className={`h-4 w-4 ${refreshingWorkspace ? 'animate-spin' : ''}`} />
              </button>
            )}
            {!runningAttempt && (
              <NotificationBell
                role={session.role}
                uid={session.uid}
                teacherUid={session.teacherOwnerUid}
                studentId={student.studentId}
                classId={activeClassId}
                gradeLevel={activeGradeLevel}
                isSimulation={session.isSimulation}
                notifications={notifications}
                readState={notificationReadState}
                variant="header"
                onOpenNotificationsModal={onRefreshNotifications}
                onMarkAllRead={async (ids, directIds) => {
                  await onMarkAllNotificationsRead?.(ids, directIds);
                }}
                onMarkSingleRead={async (n) => {
                  await onMarkSingleNotificationRead?.(n);
                }}
                onSelectNotificationTarget={handleNotificationTargetNavigate}
                onNotify={onNotify}
              />
            )}
            {!runningAttempt && (
              <HeaderAccountMenu
                photoFileId={student.photoFileId}
                name={student.fullName}
                subtitle={`Kelas ${currentEnrollment?.className || student.activeClassName || '–'} · NIS ${student.nis}`}
                onOpenProfile={() => handleSelectTab('PROFIL')}
                onChangePassword={
                  !(student.googleEmail || session.email)
                    ? () => setChangePassOpen(true)
                    : undefined
                }
                onLogout={() => setLogoutConfirmOpen(true)}
              />
            )}
          </div>
        </div>
      </header>

      {/* Layar Ujian Daring Aktif vs Ruang Belajar Utama */}
      {runningAttempt ? (
        <motion.main
          key="student-exam-focus"
          initial={{ opacity: 0, y: 5 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.12, ease: [0.22, 1, 0.36, 1] }}
          className="mx-auto max-w-3xl px-3.5 py-5 pb-20 sm:px-6 sm:py-6 sm:pb-24"
        >
          <div className="clay-card p-5 sm:p-6">
            <div className="flex flex-col gap-3 border-b border-[#14274e]/10 pb-3.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-[#059669]">
                  ULANGAN HARIAN DARING ({runningAttempt.attempt.attemptKind === 'REMEDIAL' ? 'REMEDIAL' : 'UTAMA'}) • Tersimpan Otomatis
                </p>
                <h1 className="text-base font-extrabold text-[#14274e] sm:text-lg">
                  {runningAttempt.assessment.title}
                </h1>
              </div>
              <div className="clay-inset flex items-center justify-between gap-3 px-3.5 py-2 tabular-nums sm:block sm:shrink-0 sm:text-right">
                <p className="text-[11px] font-bold text-[#14274e]/75 sm:text-[10px]">Sisa Waktu Ujian</p>
                <p className="font-mono text-base font-extrabold text-[#14274e]">
                  {String(Math.floor(remainingSeconds / 60)).padStart(2, '0')}:
                  {String(remainingSeconds % 60).padStart(2, '0')}
                </p>
              </div>
            </div>

            <div className="mt-5 space-y-4 sm:space-y-5">
              {runningAttempt.questions.map((q, idx) => {
                const opts: Array<{ key: string; text?: string }> = [
                  { key: 'A', text: q.optionA },
                  { key: 'B', text: q.optionB },
                  { key: 'C', text: q.optionC },
                  { key: 'D', text: q.optionD },
                  { key: 'E', text: q.optionE },
                ].filter((o) => Boolean(o.text));

                return (
                  <div
                    key={q.questionId}
                    className="clay-inset p-3.5 sm:p-4"
                  >
                    <p className="text-sm font-bold leading-relaxed text-[#14274e]">
                      <span className="mr-1.5 tabular-nums">{idx + 1}.</span>
                      <ArabicAwareText text={q.stemText} />
                    </p>
                    <div className="mt-3 space-y-2">
                      {opts.map((o) => {
                        const chosen = uhAnswers[q.questionId] === o.key;
                        return (
                          <button
                            key={o.key}
                            type="button"
                            onClick={() => handleSelectUhOption(q.questionId, o.key)}
                            className={`flex min-h-[48px] w-full items-center gap-3 rounded-2xl border-2 px-3.5 py-2.5 text-left text-xs font-semibold transition-all duration-100 active:scale-[0.99] sm:text-sm ${
                              chosen
                                ? 'border-[#059669] bg-[#059669]/12 text-[#14274e] shadow-[0_4px_12px_rgba(5,150,105,0.12)]'
                                : 'border-transparent bg-[#fffdf8] text-[#14274e] shadow-[0_3px_10px_rgba(20,39,78,0.06)] hover:bg-[#faf5e6]'
                            }`}
                          >
                            <span
                              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-extrabold ${
                                chosen
                                  ? 'bg-[#059669] text-white'
                                  : 'bg-[#f4efdf] text-[#14274e]'
                              }`}
                            >
                              {o.key}
                            </span>
                            <ArabicAwareText text={o.text} />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-6 flex flex-col gap-3 border-t border-[#14274e]/10 pt-4 sm:flex-row sm:items-center sm:justify-between">
              <span className="text-xs font-semibold text-[#14274e]/75 tabular-nums">
                Terjawab: {Object.keys(uhAnswers).length} / {runningAttempt.questions.length} soal
              </span>
              <button
                type="button"
                disabled={uhSubmitting}
                onClick={() => void handleFinishUhAttempt(false)}
                className="clay-btn-emerald min-h-[48px] w-full rounded-full px-6 text-sm disabled:opacity-50 sm:w-auto"
              >
                {uhSubmitting ? 'Mengirim Jawaban...' : 'Kumpulkan Jawaban Ujian'}
              </button>
            </div>
          </div>
        </motion.main>
      ) : (
        <motion.div
          key="student-main-shell"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.11, ease: 'easeOut' }}
          className="mx-auto flex max-w-[1600px]"
        >
          {/* Bilah Sisi Clay Putih Mengambang Siswa (272px, aksen Emerald & Navy PAI) */}
          <aside className="clay-sidebar sticky top-4 m-4 mr-0 hidden h-[calc(100vh-2rem)] w-[272px] shrink-0 flex-col justify-between overflow-y-auto p-4 text-[#14274e] lg:flex">
            <div>
              <div className="flex items-center gap-3 px-1 pb-4">
                <BrandBookLogo size={40} />
                <div className="min-w-0">
                  <p className="truncate text-[15px] font-extrabold leading-tight text-[#14274e]">
                    Kelas PAI Digital
                  </p>
                  <p className="truncate whitespace-nowrap text-[10px] font-bold text-[#059669]">
                    Pendidikan Agama Islam
                  </p>
                </div>
              </div>

              <NotificationBell
                role={session.role}
                uid={session.uid}
                teacherUid={session.teacherOwnerUid}
                studentId={student.studentId}
                classId={activeClassId}
                gradeLevel={activeGradeLevel}
                isSimulation={session.isSimulation}
                notifications={notifications}
                readState={notificationReadState}
                variant="sidebar"
                onOpenNotificationsModal={onRefreshNotifications}
                onMarkAllRead={async (ids, directIds) => {
                  await onMarkAllNotificationsRead?.(ids, directIds);
                }}
                onMarkSingleRead={async (n) => {
                  await onMarkSingleNotificationRead?.(n);
                }}
                onSelectNotificationTarget={handleNotificationTargetNavigate}
                onNotify={onNotify}
              />

              <p className="px-3 pb-1.5 text-[11px] font-extrabold text-[#14274e]/55">
                Menu Belajar Siswa
              </p>
              <nav className="space-y-1" aria-label="Menu Utama Siswa">
                {studentNavItems.map((item) => {
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectTab(item.id)}
                      className={`relative flex min-h-[42px] w-full items-center justify-between gap-2.5 overflow-hidden rounded-2xl px-3.5 text-left text-xs font-extrabold transition-colors duration-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#059669] active:scale-[0.98] ${
                        active ? 'text-white' : 'text-[#14274e]/80 hover:bg-[#f4efdf]/80 hover:text-[#14274e]'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="student-sidebar-active-pill"
                          transition={{ type: 'spring', stiffness: 720, damping: 44, mass: 0.55 }}
                          className="clay-nav-active absolute inset-0 rounded-2xl"
                          aria-hidden="true"
                        />
                      )}
                      <span className="relative z-10 flex min-w-0 items-center gap-2.5">
                        <NavIcon
                          name={item.icon}
                          active={active}
                          className={`h-[18px] w-[18px] shrink-0 ${
                            active ? 'text-white' : 'text-[#14274e]/70'
                          }`}
                        />
                        <span className="truncate whitespace-nowrap">{item.label}</span>
                      </span>
                      {typeof item.badgeCount === 'number' && item.badgeCount > 0 && (
                        <span
                          className={`relative z-10 inline-flex min-w-[20px] shrink-0 items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums ${
                            active ? 'bg-white/25 text-white' : 'bg-[#059669]/15 text-[#047857]'
                          }`}
                        >
                          {item.badgeCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>

              <div className="my-4 border-t border-[#14274e]/10" />

              {/* Kartu Target Akademik Clay Navy PAI */}
              <div className="clay-promo-navy p-4 text-[11px] leading-relaxed">
                <p className="font-extrabold text-[#fffdf8]">Target Akademik Semester</p>
                <p className="mt-1 text-[#f4efdf]/85 tabular-nums">
                  {currentSemester
                    ? `${currentSemester.academicYearLabel} · ${currentSemester.term}`
                    : 'Semester Aktif'}
                </p>
                <p className="mt-0.5 tabular-nums text-[#f4efdf]/75">
                  Batas Tuntas Kelas {activeGradeLevel}:{' '}
                  <strong className="text-white">{kkm}</strong>
                </p>
                {settings.caraPenilaianTampil && (
                  <button
                    type="button"
                    onClick={() => setCaraPenilaianOpen(true)}
                    className="mt-3 min-h-[36px] w-full rounded-xl bg-[#fffdf8] px-3 text-xs font-extrabold text-[#14274e] shadow-sm transition-transform active:scale-95"
                  >
                    Panduan Cara Penilaian
                  </button>
                )}
              </div>
            </div>

            {/* Strip Akun Siswa + Ganti Kata Sandi + Keluar */}
            <div className="clay-inset mt-4 p-3.5">
              <div className="flex items-center justify-between gap-2.5">
                <button
                  type="button"
                  onClick={() => handleSelectTab('PROFIL')}
                  title="Buka Profil Akademik Siswa"
                  className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl text-left transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#059669]"
                >
                  <ProtectedAvatar
                    fileId={student.photoFileId}
                    name={student.fullName}
                    sizeClass="h-9 w-9"
                    roundedClass="rounded-xl"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-extrabold text-[#14274e]">
                      {student.fullName}
                    </p>
                    <p className="truncate text-[11px] font-bold text-[#059669] tabular-nums">
                      Kelas {currentEnrollment?.className || student.activeClassName || '–'} · NIS{' '}
                      {student.nis}
                    </p>
                  </div>
                </button>
                {!(student.googleEmail || session.email) && (
                  <button
                    type="button"
                    onClick={() => setChangePassOpen(true)}
                    title="Ganti Kata Sandi"
                    aria-label="Ganti Kata Sandi"
                    className="clay-btn-soft flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs"
                  >
                    🔑
                  </button>
                )}
              </div>

              {onRefreshWorkspace && !session.isSimulation && (
                <button
                  type="button"
                  disabled={refreshingWorkspace}
                  onClick={() => void onRefreshWorkspace()}
                  className="clay-btn-soft mt-2.5 flex min-h-[38px] w-full items-center justify-center gap-2 rounded-full px-3 text-xs disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${refreshingWorkspace ? 'animate-spin' : ''}`} />
                  <span>{refreshingWorkspace ? 'Menyegarkan...' : 'Segarkan Data'}</span>
                </button>
              )}
              <PWAInstallButton variant="sidebar" />
              <button
                type="button"
                onClick={() => setLogoutConfirmOpen(true)}
                className="mt-2.5 min-h-[38px] w-full rounded-full border border-[#dc2626]/25 bg-[#dc2626]/10 text-xs font-extrabold text-[#b91c1c] transition-colors hover:bg-[#dc2626] hover:text-white"
              >
                Keluar Akun
              </button>
            </div>
          </aside>

          {/* Konten Utama Siswa */}
          <main className="min-w-0 flex-1 px-3.5 py-5 pb-[calc(5.75rem+env(safe-area-inset-bottom))] sm:px-7 sm:py-7 lg:px-8 lg:py-6 lg:pb-12">
            <div className="mx-auto max-w-[1200px]">
              <WorkspaceDesktopHeader
                displayName={student.fullName}
                subtitle={`Kelas ${currentEnrollment?.className || student.activeClassName || '–'} · NIS ${student.nis} · ${currentSemester ? `${currentSemester.academicYearLabel} ${currentSemester.term}` : 'Semester Aktif'}`}
                photoFileId={student.photoFileId}
                accountSubtitle={`Kelas ${currentEnrollment?.className || student.activeClassName || '–'} · NIS ${student.nis}`}
                role={session.role}
                uid={session.uid}
                teacherUid={session.teacherOwnerUid}
                studentId={student.studentId}
                classId={activeClassId}
                gradeLevel={activeGradeLevel}
                isSimulation={session.isSimulation}
                notifications={notifications}
                readState={notificationReadState}
                onMarkAllRead={async (ids, directIds) => {
                  await onMarkAllNotificationsRead?.(ids, directIds);
                }}
                onMarkSingleRead={async (n) => {
                  await onMarkSingleNotificationRead?.(n);
                }}
                onSelectNotificationTarget={handleNotificationTargetNavigate}
                onOpenNotificationsModal={onRefreshNotifications}
                onOpenProfile={() => handleSelectTab('PROFIL')}
                onChangePassword={
                  !(student.googleEmail || session.email)
                    ? () => setChangePassOpen(true)
                    : undefined
                }
                onLogout={() => setLogoutConfirmOpen(true)}
                onNotify={onNotify}
                rightExtra={
                  <>
                    {settings.caraPenilaianTampil && (
                      <button
                        type="button"
                        onClick={() => setCaraPenilaianOpen(true)}
                        className="clay-btn-soft min-h-[42px] whitespace-nowrap rounded-2xl px-4 text-xs text-[#047857]"
                      >
                        Cara Penilaian
                      </button>
                    )}
                    {onRefreshWorkspace && !session.isSimulation && (
                      <button
                        type="button"
                        disabled={refreshingWorkspace}
                        onClick={() => void onRefreshWorkspace()}
                        title="Segarkan Data Terbaru"
                        aria-label="Segarkan Data Terbaru"
                        className="clay-btn-soft flex h-11 w-11 items-center justify-center rounded-full disabled:opacity-50"
                      >
                        <RefreshCw className={`h-4 w-4 ${refreshingWorkspace ? 'animate-spin' : ''}`} />
                      </button>
                    )}
                  </>
                }
              />

          {/* Pemilih Riwayat Kelas Lintas Semester (BR-17, FT-18) */}
          {visibleEnrollments.length > 1 && (
            <div className="clay-card-sm mb-5 flex flex-col gap-2 px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between">
              <span className="shrink-0 font-bold text-[#14274e]">
                Riwayat Kelas &amp; Semester Anda:
              </span>
              <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap">
                {visibleEnrollments.map((enr) => {
                  const sem = semesters.find((s) => s.semesterId === enr.semesterId);
                  const active = enr.semesterId === selectedSemesterId;
                  return (
                    <button
                      key={enr.enrollmentId}
                      type="button"
                      onClick={() => setSelectedSemesterId(enr.semesterId)}
                      className={`min-h-[38px] shrink-0 rounded-full px-3.5 text-xs font-extrabold transition-all active:scale-95 ${
                        active
                          ? 'clay-btn-navy'
                          : 'clay-btn-soft'
                      }`}
                    >
                      {enr.className} ({sem ? `${sem.academicYearLabel} ${sem.term}` : enr.status})
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Kontainer Transisi Cepat Antar Modul & Semester Siswa */}
          <motion.div
            key={`${activeTab}_${selectedSemesterId}`}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.11, ease: [0.22, 1, 0.36, 1] }}
          >
          {/* TAB 1: BERANDA SISWA (3D Pastel Clay Layout) */}
          {activeTab === 'BERANDA' && (
            <div>
              <div className="lg:hidden">
                <PageHeader
                  kicker={`KELAS ${currentEnrollment?.className || student.activeClassName || '–'} • NIS ${student.nis}`}
                  title={`Assalamu'alaikum, ${student.fullName.split(' ')[0]}`}
                  subtitle="Pantau capaian nilai pribadi, perkiraan nilai rapor, serta target nilai Penilaian Akhir Semester Anda."
                  rightAction={
                    settings.caraPenilaianTampil && (
                      <button
                        type="button"
                        onClick={() => setCaraPenilaianOpen(true)}
                        className="clay-btn-soft min-h-[42px] w-full rounded-2xl px-4 text-xs sm:hidden"
                      >
                        Lihat Cara Penilaian
                      </button>
                    )
                  }
                />
              </div>

              {/* Strip Akses Kegiatan Aktif */}
              {visibleSeasonalPrograms.length > 0 && (
                <div className="clay-card mb-5 flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
                  <div className="flex items-start gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#059669]/15 text-[#059669] shadow-sm">
                      <NavIcon name="kegiatan" className="h-5 w-5" />
                    </span>
                    <div>
                      <h2 className="text-sm font-extrabold text-[#14274e]">
                        {visibleSeasonalPrograms[0].title}
                      </h2>
                      <p className="mt-0.5 text-xs text-[#14274e]/75">
                        {visibleSeasonalPrograms[0].subtitle
                          ? visibleSeasonalPrograms[0].subtitle.replace(
                              /\s*\((?:Rekap\s+)?Non-Rapor\)/gi,
                              ''
                            )
                          : 'Isi jurnal ibadah harian dan kirim laporan kegiatan.'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSelectTab('KEGIATAN_SITUASIONAL')}
                    className="clay-btn-emerald min-h-[44px] w-full shrink-0 rounded-2xl px-5 text-xs sm:w-auto"
                  >
                    Buka Jurnal &amp; Laporan
                  </button>
                </div>
              )}

              <StudentTahfidzBanner
                targets={visibleTahfidzTargets}
                submissions={tahfidzSubmissions}
                onOpenTahfidz={() => handleSelectTab('HAFALAN')}
              />

              {/* Strip 4 KPI Clay Akademik Siswa */}
              <div className="grid grid-cols-1 gap-4 min-[390px]:grid-cols-2 xl:grid-cols-4">
                <ClayKpiCard
                  title="Nilai Sementara"
                  value={personalSummary.temporaryScore ?? '–'}
                  meta={`Tugas: ${personalSummary.taskAverage ?? '–'} · UH: ${personalSummary.uhAverage ?? '–'}`}
                  metaTone="emerald"
                  footnote={`Bobot Tugas ${settings.bobotTugas}% · UH ${settings.bobotUh}%`}
                  icon={<ClayGradeIcon />}
                  onClick={() => handleSelectTab('TUGAS')}
                />
                <ClayKpiCard
                  title={publishedReportGrade ? 'Nilai Rapor Akhir' : 'Perkiraan Rapor'}
                  value={
                    publishedReportGrade?.adjustedFinalScore ??
                    personalSummary.estimatedReportScore ??
                    '–'
                  }
                  meta={`Batas Nilai Tuntas ${kkm}`}
                  metaTone="emerald"
                  footnote={`Jenjang Kelas ${activeGradeLevel}`}
                  icon={<ClayTasksIcon />}
                  onClick={() => handleSelectTab('UH')}
                />
                <ClayKpiCard
                  title="Predikat Capaian"
                  value={personalSummary.predicateLetter}
                  meta={personalSummary.isProvisional ? 'Masih sementara' : 'Komponen lengkap'}
                  metaTone={personalSummary.isProvisional ? 'amber' : 'emerald'}
                  footnote="Kurikulum PAI Digital"
                  icon={<ClaySubmissionsIcon />}
                />
                <ClayKpiCard
                  title="Target Nilai PAS"
                  value={
                    personalSummary.pasGuidanceStatus === 'COMPLETE'
                      ? `${personalSummary.pasScore}`
                      : personalSummary.pasGuidanceStatus === 'SAFE'
                        ? 'Aman'
                        : personalSummary.pasGuidanceStatus === 'NEEDS_IMPROVEMENT'
                          ? 'Perlu Perbaikan'
                          : `Min. ${personalSummary.requiredPasScore}`
                  }
                  meta={
                    personalSummary.pasGuidanceStatus === 'SAFE'
                      ? 'Melampaui batas tuntas'
                      : personalSummary.pasGuidanceStatus === 'NEEDS_IMPROVEMENT'
                        ? 'Tingkatkan Tugas / UH'
                        : personalSummary.pasGuidanceStatus === 'COMPLETE'
                          ? 'Nilai PAS tercatat'
                          : `Agar tuntas batas ${kkm}`
                  }
                  metaTone={
                    personalSummary.pasGuidanceStatus === 'NEEDS_IMPROVEMENT'
                      ? 'amber'
                      : personalSummary.pasGuidanceStatus === 'SAFE' ||
                          personalSummary.pasGuidanceStatus === 'COMPLETE'
                        ? 'emerald'
                        : 'navy'
                  }
                  footnote="Penilaian Akhir Semester"
                  icon={<ClayTargetIcon />}
                  onClick={() => setCaraPenilaianOpen(true)}
                />
              </div>

              {/* Baris Tengah: 3D Clay Donut Chart + Perlu Segera Dikerjakan */}
              <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-12">
                <div className="lg:col-span-6">
                  <ClayDonutChart
                    title={
                      berandaDonutMode === 'BOBOT'
                        ? 'Komposisi Bobot Nilai Rapor'
                        : 'Ringkasan Nilai per Komponen'
                    }
                    centerLabel={berandaDonutMode === 'BOBOT' ? 'Total Bobot' : 'Perkiraan'}
                    centerValue={
                      berandaDonutMode === 'BOBOT'
                        ? '100%'
                        : String(
                            publishedReportGrade?.adjustedFinalScore ??
                              personalSummary.estimatedReportScore ??
                              personalSummary.temporaryScore ??
                              '–'
                          )
                    }
                    segments={studentDonutSegments}
                    filterOptions={[
                      { id: 'CAPAIAN', label: 'Capaian Saya' },
                      { id: 'BOBOT', label: 'Bobot Rapor' },
                    ]}
                    activeFilter={berandaDonutMode}
                    onFilterChange={(id) =>
                      setBerandaDonutMode(id === 'BOBOT' ? 'BOBOT' : 'CAPAIAN')
                    }
                    emptyMessage="Nilai komponen akan muncul setelah tugas atau ulangan Anda dinilai dan dipublikasikan oleh Guru PAI."
                  />
                </div>

                <div className="clay-card flex flex-col justify-between p-5 sm:p-6 lg:col-span-6">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-base font-extrabold text-[#14274e]">
                        Perlu Segera Dikerjakan ({pendingActionItems.length})
                      </h2>
                      <button
                        type="button"
                        onClick={() => handleSelectTab('TUGAS')}
                        className="clay-btn-soft min-h-[34px] rounded-xl px-3 text-[11px]"
                      >
                        Lihat Tugas
                      </button>
                    </div>

                    {pendingActionItems.length === 0 ? (
                      <div className="clay-inset mt-5 flex min-h-[190px] flex-col items-center justify-center p-5 text-center">
                        <p className="text-sm font-extrabold text-[#059669]">
                          Alhamdulillah, seluruh tugas &amp; ulangan terjawab!
                        </p>
                        <p className="mt-1 max-w-xs text-xs text-[#14274e]/65">
                          Gunakan waktu luang untuk mengulang materi bab atau berlatih soal pemahaman mandiri.
                        </p>
                      </div>
                    ) : (
                      <div className="mt-4 space-y-2.5">
                        {pendingActionItems.slice(0, 5).map((item) => (
                          <div
                            key={item.id}
                            className="clay-inset flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="truncate font-extrabold text-[#14274e]">{item.title}</p>
                              <p className="mt-0.5 truncate text-[11px] font-bold text-[#059669]">
                                {item.badge}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleSelectTab(item.targetTab)}
                              className="clay-btn-navy min-h-[38px] shrink-0 rounded-xl px-4 text-xs"
                            >
                              Kerjakan
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Baris Bawah: Rincian Nilai Terpublikasi + Karakter Siswa Sesuai Gender & Tips Sage */}
              <div className="mt-5 grid grid-cols-1 items-end gap-5 lg:grid-cols-12">
                <div className="space-y-5 lg:col-span-7">
                  {(() => {
                    const activePred = getPredicateThresholdsForGrade(activeGradeLevel, settings);
                    return (
                      <div className="clay-card p-5 sm:p-6">
                        <div className="flex flex-col justify-between gap-1 sm:flex-row sm:items-center">
                          <h2 className="text-base font-extrabold text-[#14274e]">
                            Rincian Nilai Terpublikasi
                          </h2>
                          <span className="text-[11px] font-semibold text-[#14274e]/70 tabular-nums">
                            Tuntas {kkm} · A ≥ {activePred.predicateA} · B ≥ {activePred.predicateB} · C ≥ {activePred.predicateC}
                          </span>
                        </div>
                        {semesterScores.length === 0 ? (
                          <div className="clay-inset mt-4 p-5 text-center text-xs font-semibold text-[#14274e]/65">
                            Belum ada nilai yang dipublikasikan pada semester ini.
                          </div>
                        ) : (
                          <div className="mt-4 space-y-3">
                            {semesterScores.map((sc) => {
                              const ass = assessments.find((a) => a.assessmentId === sc.assessmentId);
                              const displayedScore =
                                sc.assessmentType === 'UH' && sc.remedialScore !== undefined
                                  ? computeUhEffectiveScore(sc.originalScore, sc.remedialScore, kkm)
                                  : sc.effectiveScore;
                              const isBelowKkm = displayedScore < kkm;
                              const pred = computePredicateLetter(displayedScore, settings, activeGradeLevel);
                              return (
                                <div
                                  key={sc.scoreId}
                                  className="clay-inset p-3.5 text-xs"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-extrabold text-[#14274e]">
                                      {ass?.title ||
                                        (sc.assessmentType === 'PAS'
                                          ? 'Penilaian Akhir Semester'
                                          : sc.assessmentType === 'UH'
                                            ? 'Ulangan Harian'
                                            : sc.assessmentType)}
                                    </span>
                                    <div className="flex items-center gap-2 tabular-nums">
                                      <span className="text-[11px] font-bold text-[#14274e]/70">
                                        Predikat {pred}
                                      </span>
                                      <span
                                        className={`text-sm font-extrabold ${
                                          isBelowKkm ? 'text-[#b45309]' : 'text-[#059669]'
                                        }`}
                                      >
                                        {displayedScore}
                                      </span>
                                    </div>
                                  </div>
                                  <div
                                    className="relative mt-2 h-2.5 w-full overflow-hidden rounded-full bg-[#e6dec8] shadow-[inset_0_1px_2px_rgba(20,39,78,0.12)]"
                                    title={`Batas Nilai Tuntas: ${kkm}`}
                                  >
                                    <div
                                      className={`h-full rounded-full transition-[width] duration-300 ease-out ${
                                        isBelowKkm
                                          ? 'bg-gradient-to-r from-[#f59e0b] to-[#d97706]'
                                          : 'bg-gradient-to-r from-[#10b981] to-[#059669]'
                                      }`}
                                      style={{ width: `${Math.min(100, Math.max(0, displayedScore))}%` }}
                                    />
                                    <div
                                      aria-hidden="true"
                                      className="absolute top-0 bottom-0 w-0.5 bg-[#14274e]/75"
                                      style={{ left: `${Math.min(99, Math.max(1, kkm))}%` }}
                                    />
                                  </div>
                                  {sc.remedialScore !== undefined && (
                                    <p className="mt-1.5 text-[11px] text-[#14274e]/75 tabular-nums">
                                      Nilai Asli: {sc.originalScore} · Remedial: {sc.remedialScore} ·
                                      Nilai Efektif: {displayedScore} (Maksimal Batas Tuntas {kkm})
                                    </p>
                                  )}
                                  {sc.teacherComment && (
                                    <p className="mt-1.5 text-[#14274e]/85">
                                      Catatan Guru: <em>"{sc.teacherComment}"</em>
                                    </p>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  <StudentAttendanceCard
                    entries={attendanceEntries}
                    semesterId={selectedSemesterId || activeSemesterId}
                  />
                </div>

                {/* Karakter Siswa 3D Clay Sesuai Gender (L = Laki-laki, P = Perempuan) */}
                <div className="lg:col-span-5">
                  <ClayCharacterTipCard
                    role="STUDENT"
                    gender={student.gender === 'P' ? 'P' : 'L'}
                    altName={student.fullName}
                    tipTitle={studentTipConfig.title}
                    tipBody={studentTipConfig.body}
                    tipActionLabel={studentTipConfig.actionLabel}
                    onTipAction={studentTipConfig.onAction}
                  />
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: TUGAS PEMBELAJARAN (KHUSUS PENGUMPULAN BERKAS / TAUTAN) */}
          {activeTab === 'TUGAS' && (
            <div>
              <PageHeader
                kicker="PENGUMPULAN TUGAS"
                title="Tugas Pembelajaran"
                subtitle="Kumpulkan berkas atau tautan tugas mandiri sesuai tenggat kelas. Foto catatan otomatis dikompres agar hemat kuota."
              />

              {gradeTasks.length === 0 ? (
                <div className="clay-card p-8 text-center text-xs font-semibold text-[#14274e]/70">
                  Belum ada tugas pada semester ini.
                </div>
              ) : (
                <div className="space-y-4">
                  {gradeTasks.map((task) => {
                    const dl = deadlines.find(
                      (d) => d.assessmentId === task.assessmentId && d.classId === activeClassId
                    );
                    const grp = task.isGroupTask ? findGroupForTask(task.assessmentId) : undefined;
                    const sub = findSubmissionForTask(task.assessmentId);
                    const sc = semesterScores.find((s) => s.assessmentId === task.assessmentId);

                    return (
                      <div
                        key={task.assessmentId}
                        className="clay-card p-5"
                      >
                        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
                          <div>
                            <p className="text-xs font-bold text-[#059669] tabular-nums">
                              {task.isGroupTask
                                ? `Tugas Berkelompok${grp ? ` • ${grp.groupName}` : ''} · `
                                : ''}
                              Tenggat Kelas: {formatWibDateTime(dl?.dueAtIso)}
                            </p>
                            <h3 className="mt-0.5 text-base font-extrabold text-[#14274e]">
                              {task.title}
                            </h3>
                            {task.instructions && (
                              <p className="mt-1 text-xs leading-relaxed text-[#14274e]/80">
                                {task.instructions}
                              </p>
                            )}
                          </div>

                          {sc && (
                            <div className="clay-inset shrink-0 px-3.5 py-2 text-right tabular-nums">
                              <p className="text-[10px] font-bold text-[#14274e]/70">Nilai Efektif</p>
                              <p className="text-lg font-extrabold text-[#059669]">
                                {sc.effectiveScore}
                              </p>
                            </div>
                          )}
                        </div>

                        {task.isGroupTask && (
                          <div className="clay-inset mt-3 bg-[#059669]/[0.08] p-3 text-xs">
                            {grp ? (
                              <>
                                <p className="font-extrabold text-[#14274e]">
                                  {grp.groupName} ({grp.memberLabels.length} Anggota)
                                </p>
                                <p className="mt-0.5 text-[#14274e]/80">
                                  Anggota: {grp.memberLabels.join(', ')}
                                </p>
                                <p className="mt-1 text-[11px] font-semibold text-[#047857]">
                                  Cukup 1 perwakilan kelompok yang mengunggah tugas. Status pengumpulan akan otomatis tampil untuk semua anggota.
                                </p>
                              </>
                            ) : (
                              <p className="font-semibold text-[#14274e]/75">
                                Tugas ini merupakan tugas berkelompok. Pembagian kelompok kelas sedang disiapkan oleh Guru PAI.
                              </p>
                            )}
                          </div>
                        )}

                        {sub && (
                          <div className="clay-inset mt-3 p-3.5 text-xs">
                            <p className="font-bold text-[#14274e] tabular-nums">
                              {grp && sub.submittedByName
                                ? `Dikumpulkan oleh perwakilan kelompok (${sub.submittedByName}) pada ${formatWibDateTime(sub.submittedAtIso)}`
                                : `Sudah dikumpulkan pada ${formatWibDateTime(sub.submittedAtIso)}`}
                              {sub.isPinnedPortfolio ? ' • Ditandai Portofolio Terbaik oleh Guru' : ''}
                            </p>
                            {(sub.fileId || sub.submittedLink) && (
                              <div className="mt-1.5 flex flex-wrap gap-3">
                                {sub.fileId && (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      const ok = await openProtectedFile(sub.fileId!, sub.fileName);
                                      if (!ok) {
                                        onNotify('error', 'Gagal memuat berkas kiriman Anda.');
                                      }
                                    }}
                                    className="font-bold text-[#059669] underline"
                                  >
                                    Lihat Berkas ({sub.fileName || 'Lampiran'})
                                  </button>
                                )}
                                {sub.submittedLink && (
                                  <a
                                    href={sub.submittedLink}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="font-bold text-[#059669] underline"
                                  >
                                    Buka Tautan Terkirim
                                  </a>
                                )}
                              </div>
                            )}
                            {sub.revisionRequested && (
                              <p className="mt-1 font-bold text-[#dc2626]">
                                Permintaan Revisi Guru: {sub.revisionNote || 'Silakan perbaiki dan unggah ulang.'}
                              </p>
                            )}
                          </div>
                        )}

                        {task.assessmentId.startsWith('ass_thf_') ? (
                          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                            <span className="text-xs font-semibold text-[#047857]">
                              Setoran dilakukan tatap muka atau melalui perekam video di halaman Hafalan.
                            </span>
                            {visibleTahfidzTargets.length > 0 && (
                              <button
                                type="button"
                                onClick={() => handleSelectTab('HAFALAN')}
                                className="clay-btn-navy min-h-[44px] w-full rounded-2xl px-5 text-xs sm:w-auto"
                              >
                                Buka Setoran Hafalan
                              </button>
                            )}
                          </div>
                        ) : (
                          !isReadOnlyArchive && (
                            <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                              <button
                                type="button"
                                onClick={() => {
                                  setSubmitModalAss(task);
                                  setLinkInput(sub?.submittedLink || '');
                                  setNoteInput(sub?.studentNote || '');
                                  setSelectedTaskFile(null);
                                }}
                                className="clay-btn-emerald min-h-[44px] w-full rounded-2xl px-5 text-xs sm:w-auto"
                              >
                                {sub
                                  ? grp
                                    ? 'Perbarui Kiriman Kelompok'
                                    : 'Unggah Ulang / Perbarui Tugas'
                                  : grp
                                    ? 'Kumpulkan untuk Kelompok'
                                    : 'Kumpulkan Tugas'}
                              </button>
                            </div>
                          )
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: LATIHAN SOAL & ULANGAN HARIAN / REMEDIAL */}
          {activeTab === 'UH' && (() => {
            const legacyTaskPractices = gradeTasks.filter((t) =>
              uhQuestions.some(
                (q) => q.assessmentId === t.assessmentId && q.packetType === 'LATIHAN'
              )
            );
            const hasAnyPractice = gradePractices.length > 0 || legacyTaskPractices.length > 0;
            return (
              <div>
                <PageHeader
                  kicker="LATIHAN & EVALUASI CAPAIAN BAB"
                  title="Latihan & Ulangan Harian"
                  subtitle="Bagian Latihan Soal dan Ulangan Harian dipisahkan agar Anda mudah membedakan mana latihan mandiri (tanpa nilai rapor) dan mana Ulangan Harian resmi."
                />

                {!hasAnyPractice && gradeUhs.length === 0 ? (
                  <div className="clay-card p-8 text-center text-xs font-semibold text-[#14274e]/70">
                    Belum ada latihan soal atau jadwal Ulangan Harian pada semester ini.
                  </div>
                ) : (
                  <div className="space-y-7">
                    {/* Bagian 1: Kartu Latihan Soal Mandiri */}
                    {hasAnyPractice && (
                      <section className="space-y-3">
                        <div className="border-b border-[#059669]/20 pb-2">
                          <h2 className="text-sm font-extrabold text-[#14274e] sm:text-base">
                            Latihan Soal Mandiri ({gradePractices.length + legacyTaskPractices.length})
                          </h2>
                          <p className="text-xs text-[#14274e]/75">
                            Dikerjakan untuk berlatih dengan pembahasan otomatis. <strong>Tidak masuk nilai rapor</strong>.
                          </p>
                        </div>
                        <div className="space-y-4">
                          {gradePractices.map((prac) => {
                            const dl = deadlines.find(
                              (d) => d.assessmentId === prac.assessmentId && d.classId === activeClassId
                            );
                            const practiceQs = uhQuestions.filter(
                              (q) => q.assessmentId === prac.assessmentId && q.packetType === 'LATIHAN'
                            );
                            const pracRecord = ownPracticeAttempts.find(
                              (p) => p.assessmentId === prac.assessmentId
                            );
                            const notOpenedYet =
                              Boolean(dl?.openAtIso) &&
                              new Date(dl!.openAtIso!).getTime() > Date.now();
                            return (
                              <div
                                key={prac.assessmentId}
                                className="clay-card p-4 sm:p-5"
                              >
                                <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
                                  <div>
                                    <p className="text-xs font-bold text-[#059669]">
                                      Latihan Soal Mandiri • Tanpa Bobot Nilai Rapor
                                    </p>
                                    <h3 className="mt-0.5 text-base font-extrabold text-[#14274e]">
                                      {prac.title}
                                    </h3>
                                    {prac.instructions && (
                                      <p className="mt-1 text-xs text-[#14274e]/80">{prac.instructions}</p>
                                    )}
                                  </div>
                                  {pracRecord && (
                                    <div className="clay-inset shrink-0 px-3.5 py-2 text-right tabular-nums">
                                      <p className="text-[10px] font-bold text-[#14274e]/70">
                                        Skor Terbaik
                                      </p>
                                      <p className="text-lg font-extrabold text-[#059669]">
                                        {pracRecord.bestScore}
                                      </p>
                                    </div>
                                  )}
                                </div>

                                <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
                                  {notOpenedYet ? (
                                    <span className="clay-inset px-3.5 py-2 text-xs font-bold text-[#14274e] tabular-nums">
                                      Latihan belum dibuka (Jadwal mulai: {formatWibDateTime(dl?.openAtIso)})
                                    </span>
                                  ) : practiceQs.length === 0 ? (
                                    <span className="text-xs font-semibold text-[#14274e]/70">
                                      Guru sedang menyiapkan butir soal latihan.
                                    </span>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setPracticeModalAss(prac);
                                        setPracticeAnswers({});
                                        setPracticeResult(null);
                                      }}
                                      className="clay-btn-soft min-h-[44px] w-full rounded-2xl px-5 text-xs sm:w-auto"
                                    >
                                      Kerjakan Latihan Soal ({practiceQs.length} Soal)
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}

                          {legacyTaskPractices.map((task) => {
                            const practiceQs = uhQuestions.filter(
                              (q) => q.assessmentId === task.assessmentId && q.packetType === 'LATIHAN'
                            );
                            const pracRecord = ownPracticeAttempts.find(
                              (p) => p.assessmentId === task.assessmentId
                            );
                            return (
                              <div
                                key={`prac_${task.assessmentId}`}
                                className="clay-card p-4 sm:p-5"
                              >
                                <p className="text-xs font-bold text-[#059669]">
                                  Latihan Soal Pemahaman • Tanpa Bobot Nilai Rapor
                                </p>
                                <h3 className="mt-0.5 text-base font-extrabold text-[#14274e]">
                                  {task.title}
                                </h3>
                                <div className="mt-3">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setPracticeModalAss(task);
                                      setPracticeAnswers({});
                                      setPracticeResult(null);
                                    }}
                                    className="clay-btn-soft min-h-[44px] w-full rounded-2xl px-5 text-xs sm:w-auto"
                                  >
                                    Kerjakan Latihan Soal ({practiceQs.length} Soal)
                                    {pracRecord ? ` · Terbaik: ${pracRecord.bestScore}` : ''}
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </section>
                    )}

                    {/* Bagian 2: Kartu Ulangan Harian Resmi */}
                    <section className="space-y-3">
                      <div className="border-b border-[#14274e]/10 pb-2">
                        <h2 className="text-sm font-extrabold text-[#14274e] sm:text-base">
                          Ulangan Harian — Masuk Nilai Rapor ({gradeUhs.length})
                        </h2>
                        <p className="text-xs text-[#14274e]/75">
                          Ujian resmi per bab dengan waktu pengerjaan dan perhitungan ke Buku Nilai.
                        </p>
                      </div>
                      {gradeUhs.length === 0 ? (
                        <div className="clay-card p-6 text-center text-xs font-semibold text-[#14274e]/75">
                          Belum ada jadwal Ulangan Harian pada semester ini.
                        </div>
                      ) : (
                        <div className="space-y-4">
                          {gradeUhs.map((uh) => {
                            const dl = deadlines.find(
                              (d) => d.assessmentId === uh.assessmentId && d.classId === activeClassId
                            );
                            const sc = semesterScores.find((s) => s.assessmentId === uh.assessmentId);
                            const mainAttempt = ownUhAttempts.find(
                              (at) =>
                                at.assessmentId === uh.assessmentId &&
                                at.attemptKind === 'UTAMA' &&
                                at.status !== 'DIBATALKAN_GURU'
                            );
                            const remAttempt = ownUhAttempts.find(
                              (at) =>
                                at.assessmentId === uh.assessmentId &&
                                at.attemptKind === 'REMEDIAL' &&
                                at.status !== 'DIBATALKAN_GURU'
                            );
                            const uhPracticeQs = uhQuestions.filter(
                              (q) => q.assessmentId === uh.assessmentId && q.packetType === 'LATIHAN'
                            );
                            const uhPracRecord = ownPracticeAttempts.find(
                              (p) => p.assessmentId === uh.assessmentId
                            );

                            const notOpenedYet =
                              Boolean(dl?.openAtIso) &&
                              new Date(dl!.openAtIso!).getTime() > Date.now();

                            const eligibleRemedial =
                              !isReadOnlyArchive &&
                              !notOpenedYet &&
                              uh.uhMethod === 'DARING' &&
                              uh.autoRemedialEnabled &&
                              sc &&
                              sc.originalScore < kkm &&
                              sc.remedialScore === undefined &&
                              (!remAttempt || remAttempt.status === 'BERJALAN');

                            return (
                              <div
                                key={uh.assessmentId}
                                className="clay-card p-4 sm:p-5"
                              >
                                <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
                                  <div>
                                    <p className="text-xs font-bold text-[#059669] tabular-nums">
                                      Ulangan Harian • Metode:{' '}
                                      {uh.uhMethod === 'DARING'
                                        ? `Daring • Durasi ${uh.durationMinutes} Menit`
                                        : 'Tatap Muka di Kelas'}{' '}
                                      • Batas: {formatWibDateTime(dl?.dueAtIso)}
                                    </p>
                                    <h3 className="mt-0.5 text-base font-extrabold text-[#14274e]">
                                      {uh.title}
                                    </h3>
                                    {uh.instructions && (
                                      <p className="mt-1 text-xs text-[#14274e]/80">{uh.instructions}</p>
                                    )}
                                  </div>

                                  {sc && (
                                    <div className="clay-inset shrink-0 px-3.5 py-2 text-right tabular-nums">
                                      <p className="text-[10px] font-bold text-[#14274e]/70">
                                        Nilai Akhir Ulangan
                                      </p>
                                      <p className="text-lg font-extrabold text-[#14274e]">
                                        {sc.effectiveScore}
                                      </p>
                                    </div>
                                  )}
                                </div>

                                <div className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
                                  {uhPracticeQs.length > 0 && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setPracticeModalAss(uh);
                                        setPracticeAnswers({});
                                        setPracticeResult(null);
                                      }}
                                      className="clay-btn-soft min-h-[44px] w-full rounded-2xl px-5 text-xs sm:w-auto"
                                    >
                                      Latihan Persiapan ({uhPracticeQs.length} Soal)
                                      {uhPracRecord ? ` · Terbaik: ${uhPracRecord.bestScore}` : ''}
                                    </button>
                                  )}

                                  {uh.uhMethod === 'LURING' ? (
                                    <span className="text-xs font-semibold text-[#14274e]/75">
                                      Dilaksanakan secara tatap muka di kelas bersama Guru PAI.
                                    </span>
                                  ) : notOpenedYet ? (
                                    <span className="clay-inset px-3.5 py-2 text-xs font-bold text-[#14274e] tabular-nums">
                                      Ujian belum dibuka (Jadwal mulai: {formatWibDateTime(dl?.openAtIso)})
                                    </span>
                                  ) : !isReadOnlyArchive &&
                                    (!mainAttempt || mainAttempt.status === 'BERJALAN') &&
                                    !sc ? (
                                    <button
                                      type="button"
                                      onClick={() => void handleStartUhOrRemedial(uh, 'UTAMA')}
                                      className="clay-btn-emerald min-h-[44px] w-full rounded-2xl px-5 text-xs sm:w-auto"
                                    >
                                      {mainAttempt?.status === 'BERJALAN'
                                        ? 'Lanjutkan Ulangan Harian'
                                        : 'Mulai Ulangan Harian'}
                                    </button>
                                  ) : (
                                    <span className="text-xs font-semibold text-[#14274e]/75">
                                      Ulangan Harian utama telah diselesaikan.
                                    </span>
                                  )}

                                  {eligibleRemedial && (
                                    <button
                                      type="button"
                                      onClick={() => void handleStartUhOrRemedial(uh, 'REMEDIAL')}
                                      className="clay-btn-navy min-h-[44px] w-full rounded-2xl px-5 text-xs sm:w-auto"
                                    >
                                      Kerjakan Remedial Ulangan Harian (Target Nilai Tuntas {kkm})
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </section>
                  </div>
                )}
              </div>
            );
          })()}

          {/* TAB 4: MATERI PEMBELAJARAN */}
          {activeTab === 'MATERI' && (
            <div>
              <PageHeader
                kicker={`BAHAN AJAR KELAS ${activeGradeLevel}`}
                title="Materi Pembelajaran PAI"
                subtitle="Pelajari artikel kajian ayat bertajwid, simak video penjelasan, atau unduh modul pendamping."
              />

              {gradeChapters.length === 0 ? (
                <div className="clay-card p-8 text-center text-xs font-semibold text-[#14274e]/70">
                  Belum ada bab materi terpublikasi pada jenjang ini.
                </div>
              ) : (
                <div className="space-y-5">
                  {gradeChapters.map((ch) => {
                    const chMats = materials
                      .filter(
                        (m) => m.chapterId === ch.chapterId && m.isPublished && !m.deletedAtIso
                      )
                      .sort((a, b) => a.orderIndex - b.orderIndex);

                    return (
                      <div
                        key={ch.chapterId}
                        className="clay-card p-5 sm:p-6"
                      >
                        <p className="text-xs font-extrabold text-[#059669]">Bab #{ch.orderIndex}</p>
                        <h3 className="text-base font-extrabold text-[#14274e] sm:text-lg">
                          {ch.title}
                        </h3>
                        {ch.summary && (
                          <p className="mt-1 text-xs text-[#14274e]/75">{ch.summary}</p>
                        )}

                        <div className="mt-4 divide-y divide-[#14274e]/10 border-t border-[#14274e]/10">
                          {chMats.map((m) => (
                            <div key={m.materialId} className="py-4">
                              <h4 className="text-sm font-extrabold text-[#14274e]">{m.title}</h4>
                              {m.contentMode === 'ARTICLE' && m.sanitizedArticleHtml && (
                                <div
                                  className="pai-article-content clay-inset mt-3 p-4 text-sm text-[#14274e]"
                                  dangerouslySetInnerHTML={{
                                    __html: sanitizePaiArticleHtml(m.sanitizedArticleHtml),
                                  }}
                                />
                              )}
                              {m.contentMode === 'ARTICLE' &&
                                !m.sanitizedArticleHtml &&
                                m.externalUrl && (
                                  <MaterialEmbedViewer url={m.externalUrl} title={m.title} />
                                )}
                              {m.contentMode === 'EMBED_LINK' && m.externalUrl && (
                                <MaterialEmbedViewer url={m.externalUrl} title={m.title} />
                              )}
                              {m.contentMode === 'DRIVE_FILE' && m.attachmentFileId && (
                                <div className="mt-3">
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      const ok = await openProtectedFile(
                                        m.attachmentFileId!,
                                        m.attachmentFileName
                                      );
                                      if (!ok) {
                                        onNotify('error', 'Gagal mengunduh berkas materi pendamping.');
                                      }
                                    }}
                                    className="clay-btn-navy inline-flex min-h-[44px] items-center rounded-full px-5 text-xs"
                                  >
                                    Unduh Materi: {m.attachmentFileName || 'Berkas Pendamping'}
                                  </button>
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {activeTab === 'HAFALAN' && (
            <StudentTahfidzWorkspace
              session={session}
              student={student}
              activeSemesterId={selectedSemesterId || activeSemesterId}
              activeClassId={activeClassId}
              activeClassName={currentEnrollment?.className || student.activeClassName || ''}
              activeGradeLevel={activeGradeLevel}
              targets={visibleTahfidzTargets}
              submissions={tahfidzSubmissions}
              isReadOnly={isReadOnlyArchive}
              onSubmitVideo={onSubmitTahfidzVideo}
              onNotify={onNotify}
            />
          )}

          {activeTab === 'KEGIATAN_SITUASIONAL' && (
            <SeasonalWorkspace
              session={session}
              activeSemesterId={selectedSemesterId || activeSemesterId}
              programs={visibleSeasonalPrograms}
              journals={seasonalJournals}
              reports={seasonalReports}
              currentStudent={student}
              activeStudentClassId={activeClassId}
              activeStudentClassName={currentEnrollment?.className || student.activeClassName || ''}
              activeStudentGrade={activeGradeLevel}
              onSaveJournal={onSaveSeasonalJournal}
              onSubmitReport={onSubmitSeasonalReport}
              onNotify={onNotify}
            />
          )}

          {activeTab === 'CHAT' && (
            <ChatWorkspace
              session={session}
              activeSemesterId={selectedSemesterId || activeSemesterId}
              classes={[]}
              students={[student]}
              chatRooms={chatRooms}
              teacherPublicProfile={teacherPublicProfile}
              currentStudent={student}
              activeStudentClassId={activeClassId}
              activeStudentClassName={currentEnrollment?.className || student.activeClassName}
              simulationMessagesByRoom={simulationMessagesByRoom}
              onSendMessage={async (room, body) => {
                if (onSendChatMessage) await onSendChatMessage(room, body);
              }}
              onMarkRoomRead={async (roomId) => {
                if (onMarkChatRoomRead) await onMarkChatRoomRead(roomId);
              }}
            />
          )}

          {activeTab === 'PROFIL' && (
            <StudentProfileView
              session={session}
              student={student}
              currentEnrollment={currentEnrollment}
              teacherPublicProfile={teacherPublicProfile}
              onSaveStudentProfile={async (updates, uploadedFile) => {
                if (onUpdateStudentProfile) {
                  await onUpdateStudentProfile(updates, uploadedFile);
                }
              }}
              onNotify={onNotify}
            />
          )}
            </motion.div>
            </div>
          </main>
        </motion.div>
      )}

      {/* Navigasi Bawah Bergaya iPhone (Floating Glass Dock + Safe-Area) */}
      {!runningAttempt && (
        <IosMobileTabBar
          ariaLabel="Navigasi Bawah Siswa"
          layoutId="student-ios-active-pill"
          activeId={
            activeTab === 'PROFIL' ||
            activeTab === 'KEGIATAN_SITUASIONAL' ||
            activeTab === 'HAFALAN'
              ? ''
              : activeTab
          }
          onSelect={(id) => handleSelectTab(id as StudentTabId)}
          items={studentNavItems
            .filter(
              (tab) =>
                tab.id !== 'PROFIL' &&
                tab.id !== 'KEGIATAN_SITUASIONAL' &&
                tab.id !== 'HAFALAN'
            )
            .map((tab) => ({
              id: tab.id,
              label: tab.shortLabel,
              icon: tab.icon,
              badgeCount: tab.badgeCount,
            }))}
        />
      )}

      {/* Modal Pengumpulan / Unggah Ulang Tugas (Maks 25 MB + Kompresi Foto Otomatis) */}
      <ThemedModal
        open={Boolean(submitModalAss)}
        title={`Kumpulkan Tugas — ${submitModalAss?.title || ''}`}
        onClose={() => setSubmitModalAss(null)}
      >
        <form onSubmit={handleTaskSubmitForm} className="space-y-4">
          {submitModalAss?.isGroupTask && (() => {
            const modalGrp = findGroupForTask(submitModalAss.assessmentId);
            if (!modalGrp) return null;
            return (
              <div className="rounded-xl border border-[#059669]/30 bg-[#059669]/10 p-3 text-xs text-[#14274e]">
                <p className="font-extrabold text-[#047857]">
                  Pengumpulan Kelompok: {modalGrp.groupName}
                </p>
                <p className="mt-0.5 text-[#14274e]/85">
                  Anggota: {modalGrp.memberLabels.join(', ')}. Kiriman Anda otomatis tercatat untuk seluruh anggota kelompok.
                </p>
              </div>
            );
          })()}

          {(() => {
            const existingSubForModal = submitModalAss
              ? findSubmissionForTask(submitModalAss.assessmentId)
              : undefined;
            const isImageFile = Boolean(
              selectedTaskFile && selectedTaskFile.type.startsWith('image/')
            );
            const formatBytesLabel = (bytes: number) => {
              if (bytes < 1024 * 1024) {
                return `${Math.max(1, Math.round(bytes / 1024))} KB`;
              }
              return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
            };
            return (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  const dropped = e.dataTransfer.files?.[0];
                  if (dropped) {
                    setSelectedTaskFile(dropped);
                  }
                }}
                className={`rounded-2xl border-2 border-dashed transition-colors duration-150 ${
                  selectedTaskFile
                    ? 'border-[#059669]/45 bg-[#059669]/[0.05] p-4'
                    : 'border-[#14274e]/20 bg-[#f4efdf]/55 hover:border-[#059669]/50 hover:bg-[#f4efdf]/80'
                }`}
              >
                <input
                  id="student-task-file-input"
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.ppt,.pptx"
                  onChange={(e) => setSelectedTaskFile(e.target.files?.[0] || null)}
                  className="sr-only"
                />

                {!selectedTaskFile ? (
                  <label
                    htmlFor="student-task-file-input"
                    className="flex cursor-pointer flex-col items-center justify-center px-4 py-5 text-center"
                  >
                    <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#059669]/12 text-[#059669]">
                      <UploadCloud className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <span className="mt-2.5 text-xs font-extrabold text-[#14274e]">
                      Unggah Foto atau Dokumen Tugas
                    </span>
                    <span className="mt-1 max-w-xs text-[11px] leading-relaxed text-[#14274e]/70">
                      PDF, Word, PowerPoint, atau foto catatan (maks. 25 MB). Foto otomatis diperkecil.
                    </span>
                    <span className="mt-3 inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#14274e] px-4 py-2 text-xs font-extrabold text-[#f4efdf] shadow-[0_4px_12px_rgba(20,39,78,0.16)] transition-transform duration-100 active:scale-[0.97]">
                      Pilih Berkas dari Perangkat
                    </span>
                    {existingSubForModal?.fileName && (
                      <span className="mt-2.5 text-[11px] font-semibold text-[#14274e]/65">
                        Berkas sebelumnya: {existingSubForModal.fileName}
                      </span>
                    )}
                  </label>
                ) : (
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#059669]/15 text-[#059669]">
                        {isImageFile ? (
                          <ImageIcon className="h-5 w-5" aria-hidden="true" />
                        ) : (
                          <FileText className="h-5 w-5" aria-hidden="true" />
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-extrabold text-[#14274e]">
                          {selectedTaskFile.name}
                        </p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[#14274e]/75 tabular-nums">
                          <span>{formatBytesLabel(selectedTaskFile.size)}</span>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 font-bold text-[#047857]">
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Siap dikirim
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <label
                        htmlFor="student-task-file-input"
                        className="inline-flex min-h-[40px] cursor-pointer items-center rounded-xl border border-[#14274e]/15 bg-white px-3.5 text-xs font-bold text-[#14274e] transition-colors hover:bg-[#f4efdf]"
                      >
                        Ganti
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedTaskFile(null);
                          const inputEl = document.getElementById(
                            'student-task-file-input'
                          ) as HTMLInputElement | null;
                          if (inputEl) inputEl.value = '';
                        }}
                        aria-label="Hapus berkas terpilih"
                        className="inline-flex min-h-[40px] items-center gap-1 rounded-xl bg-[#dc2626]/10 px-3 text-xs font-bold text-[#b91c1c] transition-colors hover:bg-[#dc2626]/18"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Hapus</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          <div>
            <label className="mb-1 block text-xs font-bold text-[#14274e]">
              Atau Lampirkan Tautan Dokumen (Google Docs / Canva / Drive)
            </label>
            <input
              type="url"
              value={linkInput}
              onChange={(e) => setLinkInput(e.target.value)}
              placeholder="https://..."
              className="min-h-[44px] w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 px-4 text-sm transition-colors duration-100 focus:border-[#059669] focus:bg-white focus:ring-4 focus:ring-[#059669]/12 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-[#14274e]">
              Catatan Singkat untuk Guru (Opsional)
            </label>
            <textarea
              rows={2}
              maxLength={300}
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              className="w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 p-3 text-sm transition-colors duration-100 focus:border-[#059669] focus:bg-white focus:ring-4 focus:ring-[#059669]/12 focus:outline-none"
            />
          </div>

          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => setSubmitModalAss(null)}
              className="min-h-[44px] w-full rounded-2xl bg-[#14274e]/[0.07] px-4 text-xs font-bold text-[#14274e] transition-colors duration-100 hover:bg-[#14274e]/12 active:scale-[0.97] sm:w-auto"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submittingBusy}
              className="min-h-[44px] w-full rounded-2xl bg-[#059669] px-5 text-xs font-extrabold text-white shadow-[0_6px_16px_rgba(5,150,105,0.22)] transition-colors duration-100 hover:bg-[#047857] active:scale-[0.97] disabled:opacity-50 sm:w-auto"
            >
              {submittingBusy ? 'Mengunggah...' : 'Kirim Tugas'}
            </button>
          </div>
        </form>
      </ThemedModal>

      {/* Modal Latihan Soal Tanpa Bobot Nilai (BR-29) */}
      <ThemedModal
        open={Boolean(practiceModalAss)}
        title={`Latihan Pemahaman Mandiri — ${practiceModalAss?.title || ''}`}
        onClose={() => setPracticeModalAss(null)}
        maxWidthClass="max-w-2xl"
      >
        {practiceModalAss && (
          <div className="space-y-4">
            <p className="text-xs text-[#14274e]/80">
              Latihan ini membantu menguji pemahaman Anda dan tidak memengaruhi nilai rapor.
            </p>
            {uhQuestions
              .filter(
                (q) =>
                  q.assessmentId === practiceModalAss.assessmentId && q.packetType === 'LATIHAN'
              )
              .map((q, idx) => {
                const fb = practiceResult?.feedback.find((f) => f.questionId === q.questionId);
                return (
                  <div
                    key={q.questionId}
                    className="rounded-xl border border-[#14274e]/20 bg-[#f4efdf]/40 p-3.5 text-xs sm:p-4"
                  >
                    <p className="font-bold leading-relaxed text-[#14274e]">
                      {idx + 1}. <ArabicAwareText text={q.stemText} />
                    </p>
                    <div className="mt-2.5 space-y-2">
                      {(
                        [
                          ['A', q.optionA],
                          ['B', q.optionB],
                          ['C', q.optionC],
                          ['D', q.optionD],
                          ['E', q.optionE],
                        ] as Array<[string, string | undefined]>
                      )
                        .filter(([, txt]) => Boolean(txt))
                        .map(([key, txt]) => (
                          <button
                            key={key}
                            type="button"
                            onClick={() =>
                              setPracticeAnswers((prev) => ({ ...prev, [q.questionId]: key }))
                            }
                            className={`flex min-h-[44px] w-full items-center gap-2.5 rounded-xl border-2 px-3 py-2 text-left font-semibold transition-colors duration-100 active:scale-[0.99] ${
                              practiceAnswers[q.questionId] === key
                                ? 'border-[#059669] bg-[#059669]/15'
                                : 'border-[#14274e]/15 bg-white hover:bg-[#f4efdf]'
                            }`}
                          >
                            <span className="font-extrabold">{key}.</span>
                            <ArabicAwareText text={txt} />
                          </button>
                        ))}
                    </div>
                    <AnimatePresence>
                      {fb && (
                        <motion.div
                          initial={{ opacity: 0, y: 4 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.12, ease: [0.22, 1, 0.36, 1] }}
                          className="mt-2.5 rounded-lg bg-white p-3 text-[#14274e]"
                        >
                          <p className="font-extrabold text-[#059669]">
                            {fb.isCorrect ? 'Jawaban Tepat!' : `Jawaban Benar: Pilihan ${fb.correctOption}`}
                          </p>
                          {fb.explanation && <p className="mt-0.5 leading-relaxed">{fb.explanation}</p>}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}

            <div className="flex flex-col gap-2.5 pt-2 sm:flex-row sm:items-center sm:justify-between">
              {practiceResult ? (
                <span className="text-sm font-extrabold text-[#059669] tabular-nums">
                  Skor Latihan: {practiceResult.computedScore}
                </span>
              ) : (
                <span />
              )}
              <button
                type="button"
                disabled={practiceSubmitting}
                onClick={handleSubmitPracticeQuiz}
                className="min-h-[44px] w-full rounded-full bg-[#059669] px-5 text-xs font-extrabold text-white transition-transform duration-150 active:scale-[0.98] disabled:opacity-50 sm:w-auto"
              >
                {practiceSubmitting ? 'Memeriksa...' : 'Periksa Jawaban & Pembahasan'}
              </button>
            </div>
          </div>
        )}
      </ThemedModal>

      {/* Modal Cara Penilaian (BR-36) */}
      <ThemedModal
        open={caraPenilaianOpen}
        title="Panduan Cara Perhitungan Nilai PAI"
        onClose={() => setCaraPenilaianOpen(false)}
      >
        <div className="space-y-3 text-xs leading-relaxed text-[#14274e]">
          <p>
            <strong>1. Bobot Nilai Rapor:</strong> Rata-rata Tugas{' '}
            <strong>{settings.bobotTugas}%</strong> + Rata-rata Ulangan Harian{' '}
            <strong>{settings.bobotUh}%</strong> + Penilaian Akhir Semester{' '}
            <strong>{settings.bobotPas}%</strong>.
          </p>
          <p>
            <strong>2. Batas Ketuntasan Minimal &amp; Predikat Kelas {activeGradeLevel}:</strong>{' '}
            Batas Tuntas = <strong>{kkm}</strong> (Kelas X = {settings.kkmX}, Kelas XI ={' '}
            {settings.kkmXI}, Kelas XII = {settings.kkmXII}). Rentang predikat kelas Anda:{' '}
            {(() => {
              const p = getPredicateThresholdsForGrade(activeGradeLevel, settings);
              return (
                <>
                  <strong>A</strong> ≥ {p.predicateA}, <strong>B</strong> ≥ {p.predicateB},{' '}
                  <strong>C</strong> ≥ {p.predicateC}, dan <strong>D</strong> &lt; {kkm}.
                </>
              );
            })()}
          </p>
          <p>
            <strong>3. Aturan Remedial Ulangan Harian:</strong> Perbaikan nilai hanya berlaku untuk
            Ulangan Harian. Jika nilai remedial lebih baik, nilai yang diambil maksimal sebesar batas
            ketuntasan kelas, dan nilai Anda tidak akan pernah turun jika hasil remedial lebih rendah.
          </p>
          <p>
            <strong>4. Ketepatan Waktu Tugas:</strong> Keterlambatan pengumpulan dikenakan potongan{' '}
            {settings.latePenaltyPerDay}% per hari (maksimal {settings.maxLatePenalty}%), kecuali
            dibebaskan oleh Guru karena alasan yang sah.
          </p>
        </div>
      </ThemedModal>

      {/* Ganti Kata Sandi Siswa Minimal 6 Karakter (BR-49) */}
      <ChangePasswordModal
        open={changePassOpen}
        minLength={6}
        onClose={() => setChangePassOpen(false)}
        onSubmitPassword={onChangeStudentPassword}
      />

      <ConfirmDialog
        open={logoutConfirmOpen}
        title="Keluar dari Akun Siswa?"
        description="Anda dapat masuk kembali kapan saja menggunakan NIS dan kata sandi Anda."
        confirmLabel="Ya, Keluar"
        onCancel={() => setLogoutConfirmOpen(false)}
        onConfirm={onLogout}
      />
    </div>
    </MotionConfig>
  );
}
