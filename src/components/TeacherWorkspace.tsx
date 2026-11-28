import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion, MotionConfig } from 'motion/react';
import { RefreshCw } from 'lucide-react';
import * as XLSX from 'xlsx';
import { auth } from '../lib/firebase';
import {
  buildStudentGradeSummary,
  computePredicateLetter,
  formatWibDateTime,
  getKkmForGrade,
  isPracticeOnlyAssessment,
  normalizeNisn,
  sortSchoolClasses,
  sortStudentsAlphabetically,
} from '../lib/gradingEngine';
import type {
  ActiveSession,
  AttendanceEntryRecord,
  AttendanceSessionRecord,
  ChatMessageRecord,
  ChatRoomRecord,
  ClassEnrollmentRecord,
  GradeLevel,
  NotificationReadStateRecord,
  NotificationRecord,
  PaiWorkspaceData,
  SchoolClassRecord,
  SeasonalJournalEntryRecord,
  SeasonalProgramRecord,
  SeasonalReportReviewStatus,
  SeasonalReportSubmissionRecord,
  SemesterRecord,
  StudentRecord,
  StudentStatus,
  TahfidzSubmissionRecord,
  TahfidzTargetRecord,
} from '../types/domain';
import {
  BrandBookLogo,
  ChangePasswordModal,
  ConfirmDialog,
  HeaderAccountMenu,
  IosMobileTabBar,
  NavIcon,
  PageHeader,
  ProtectedAvatar,
  PWAInstallButton,
  ThemedModal,
  ThemedSelectButton,
} from './SharedUI';
import {
  AssessmentsModule,
  AuditLogModule,
  GradesModule,
  MaterialsModule,
  SemesterAndScheduleModule,
  SettingsDriveBackupModule,
  TrashModule,
  type WorkspaceHandlers,
} from './TeacherModules';
import { TeacherProfileView } from './ProfileView';
import { ChatWorkspace } from './ChatWorkspace';
import { NotificationBell } from './NotificationBell';
import { SeasonalWorkspace } from './SeasonalWorkspace';
import { AttendanceWorkspace } from './AttendanceWorkspace';
import { TeacherTahfidzWorkspace } from './TahfidzWorkspace';
import {
  ClayCharacterTipCard,
  ClayClassesIcon,
  ClayDonutChart,
  ClayKpiCard,
  ClayStudentsIcon,
  ClaySubmissionsIcon,
  ClayTasksIcon,
  resolveTeacherGender,
  WorkspaceDesktopHeader,
} from './ClayDashboardWidgets';
import type { BackupRestoreResult } from '../services/backupRestoreService';

export type TeacherMenuId =
  | 'DASBOR'
  | 'KELAS_SISWA'
  | 'PRESENSI'
  | 'MATERI'
  | 'TUGAS_UH'
  | 'HAFALAN'
  | 'NILAI_RAPOR'
  | 'KEGIATAN_SITUASIONAL'
  | 'CHAT'
  | 'SEMESTER_JADWAL'
  | 'PENGATURAN'
  | 'PROFIL'
  | 'SAMPAH'
  | 'AUDIT';

export interface AdminStudentPreviewRequest {
  mode: 'LIVE_SANDBOX' | 'SEED_SCENARIO';
  studentId?: string;
  gradeLevel?: GradeLevel;
  includeDrafts?: boolean;
  seedPersona?: 'stu_1001' | 'stu_1002' | 'stu_1101';
}

interface TeacherWorkspaceProps {
  session: ActiveSession;
  data: PaiWorkspaceData;
  handlers: WorkspaceHandlers;
  chatRooms?: ChatRoomRecord[];
  simulationMessagesByRoom?: Record<string, ChatMessageRecord[]>;
  notifications?: NotificationRecord[];
  notificationReadState?: NotificationReadStateRecord | null;
  seasonalPrograms?: SeasonalProgramRecord[];
  seasonalJournals?: SeasonalJournalEntryRecord[];
  seasonalReports?: SeasonalReportSubmissionRecord[];
  attendanceSessions?: AttendanceSessionRecord[];
  attendanceEntries?: AttendanceEntryRecord[];
  tahfidzTargets?: TahfidzTargetRecord[];
  tahfidzSubmissions?: TahfidzSubmissionRecord[];
  onSaveTahfidzTarget?: (target: TahfidzTargetRecord) => Promise<void>;
  onDeleteTahfidzTarget?: (target: TahfidzTargetRecord) => Promise<void>;
  onGradeTahfidzSubmission?: (submission: TahfidzSubmissionRecord) => Promise<void>;
  onSaveSeasonalProgram?: (program: SeasonalProgramRecord) => Promise<void>;
  onDeleteSeasonalProgram?: (program: SeasonalProgramRecord) => Promise<void>;
  onReviewSeasonalReport?: (
    reportId: string,
    reviewStatus: SeasonalReportReviewStatus,
    teacherNote: string
  ) => Promise<void>;
  onSaveAttendanceSession?: (
    sessionRecord: AttendanceSessionRecord,
    entries: AttendanceEntryRecord[]
  ) => Promise<void>;
  onDeleteAttendanceSession?: (
    sessionRecord: AttendanceSessionRecord,
    entryIds: string[]
  ) => Promise<void>;
  onSendChatMessage?: (room: ChatRoomRecord, body: string) => Promise<void>;
  onMarkChatRoomRead?: (roomId: string) => Promise<void>;
  onToggleChatRoomLock?: (room: ChatRoomRecord, nextLocked: boolean) => Promise<void>;
  onMarkAllNotificationsRead?: (notifIds: string[], directUserNotifIds: string[]) => Promise<void>;
  onMarkSingleNotificationRead?: (notif: NotificationRecord) => Promise<void>;
  onSendAnnouncement?: (input: {
    recipientScope: 'ALL_STUDENTS' | 'GRADE' | 'CLASS';
    classId?: string;
    gradeLevel?: GradeLevel;
    title: string;
    body: string;
  }) => Promise<void>;
  onSeedPilotData: () => Promise<void>;
  onStartStudentPreview?: (req: AdminStudentPreviewRequest) => Promise<void> | void;
  onSaveClass: (cls: SchoolClassRecord) => Promise<void>;
  onToggleClassAccess: (cls: SchoolClassRecord) => Promise<void>;
  onImportStudentsBatch: (
    newStudents: StudentRecord[],
    newEnrollments: ClassEnrollmentRecord[]
  ) => Promise<void>;
  onUpdateStudentStatusOrClass: (
    student: StudentRecord,
    enrollment?: ClassEnrollmentRecord,
    revokeMode?: 'RESET_ACTIVATION' | 'DEACTIVATE_PINDAH_LULUS' | 'REACTIVATE'
  ) => Promise<void>;
  onToggleEnrollmentVisibility: (enrollment: ClassEnrollmentRecord) => Promise<void>;
  onChangeTeacherPassword: (oldPass: string, newPass: string) => Promise<void>;
  onRestoreBackupWorkspace?: (result: BackupRestoreResult) => Promise<void>;
  onMenuActive?: (menu: TeacherMenuId) => void;
  onRefreshNotifications?: () => void;
  onRefreshWorkspace?: () => Promise<void>;
  refreshingWorkspace?: boolean;
  onLogout: () => Promise<void>;
}

export function TeacherWorkspace({
  session,
  data,
  handlers,
  chatRooms = [],
  simulationMessagesByRoom = {},
  notifications = [],
  notificationReadState = null,
  seasonalPrograms = [],
  seasonalJournals = [],
  seasonalReports = [],
  attendanceSessions = [],
  attendanceEntries = [],
  tahfidzTargets = [],
  tahfidzSubmissions = [],
  onSaveTahfidzTarget,
  onDeleteTahfidzTarget,
  onGradeTahfidzSubmission,
  onSaveSeasonalProgram,
  onDeleteSeasonalProgram,
  onReviewSeasonalReport,
  onSaveAttendanceSession,
  onDeleteAttendanceSession,
  onSendChatMessage,
  onMarkChatRoomRead,
  onToggleChatRoomLock,
  onMarkAllNotificationsRead,
  onMarkSingleNotificationRead,
  onSendAnnouncement,
  onSeedPilotData,
  onStartStudentPreview,
  onSaveClass,
  onToggleClassAccess,
  onImportStudentsBatch,
  onUpdateStudentStatusOrClass,
  onToggleEnrollmentVisibility,
  onChangeTeacherPassword,
  onRestoreBackupWorkspace,
  onMenuActive,
  onRefreshNotifications,
  onRefreshWorkspace,
  refreshingWorkspace = false,
  onLogout,
}: TeacherWorkspaceProps) {
  const [activeMenu, setActiveMenu] = useState<TeacherMenuId>('DASBOR');

  useEffect(() => {
    onMenuActive?.(activeMenu);
  }, [activeMenu, onMenuActive]);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [changePassOpen, setChangePassOpen] = useState(false);
  const [focusAssessment, setFocusAssessment] = useState<{
    assessmentId: string;
    classId?: string;
    studentId?: string;
  } | null>(null);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [seedingBusy, setSeedingBusy] = useState(false);
  const hasTeacherPasswordProvider =
    session.isSimulation ||
    Boolean(auth.currentUser?.providerData?.some((p) => p.providerId === 'password'));
  const extraBackupCollections = useMemo(
    () => ({
      seasonalPrograms,
      seasonalJournals,
      seasonalReports,
      attendanceSessions,
      attendanceEntries,
      tahfidzTargets,
      tahfidzSubmissions,
    }),
    [
      seasonalPrograms,
      seasonalJournals,
      seasonalReports,
      attendanceSessions,
      attendanceEntries,
      tahfidzTargets,
      tahfidzSubmissions,
    ]
  );

  // Admin Student Preview Modal state (khusus OWNER)
  const [previewModalOpen, setPreviewModalOpen] = useState(false);
  const [previewStudentId, setPreviewStudentId] = useState<string>('__VIRTUAL__');
  const [previewGradeLevel, setPreviewGradeLevel] = useState<GradeLevel>('X');
  const [previewIncludeDrafts, setPreviewIncludeDrafts] = useState(true);

  const handleSelectMenu = (menuId: TeacherMenuId) => {
    setMobileDrawerOpen(false);
    setActiveMenu(menuId);
    if (typeof window !== 'undefined' && window.scrollY > 40) {
      window.scrollTo(0, 0);
    }
  };

  // Dashboard on-demand class average calculator (BR-47) & donut filter
  const [computedDashAverages, setComputedDashAverages] = useState<Record<string, number> | null>(
    null
  );
  const [dashDonutFilter, setDashDonutFilter] = useState<'KOMPONEN' | 'JENJANG'>('KOMPONEN');

  // Classes & Students module states
  const [classModalOpen, setClassModalOpen] = useState(false);
  const [editingClass, setEditingClass] = useState<SchoolClassRecord | null>(null);
  const [clsNameInput, setClsNameInput] = useState('');
  const [clsGradeInput, setClsGradeInput] = useState<GradeLevel>('X');
  const [selectedRosterClassId, setSelectedRosterClassId] = useState<string>('ALL');
  const [studentSearch, setStudentSearch] = useState('');

  // Import Students Modal (BR-43, EC-13, EC-22, EC-23)
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importTargetClassId, setImportTargetClassId] = useState('');
  const [pasteRosterText, setPasteRosterText] = useState('');
  const [importPreview, setImportPreview] = useState<
    Array<{ nis: string; nisn: string; fullName: string; gender: 'L' | 'P' }>
  >([]);
  const [importErrors, setImportErrors] = useState<string[]>([]);

  // Student Status / History Modal (BR-16, BR-17, BR-28)
  const [statusConfirmTarget, setStatusConfirmTarget] = useState<{
    student: StudentRecord;
    nextStatus: StudentStatus;
    purgeAfterIso: string;
  } | null>(null);
  const [historyModalStudent, setHistoryModalStudent] = useState<StudentRecord | null>(null);
  const [moveClassId, setMoveClassId] = useState('');

  const activeSemester = data.semesters.find((s) => s.semesterId === data.activeSemesterId);
  const activeClasses = useMemo(
    () =>
      sortSchoolClasses(
        data.classes.filter(
          (c) => c.semesterId === data.activeSemesterId && !c.deletedAtIso
        )
      ),
    [data.classes, data.activeSemesterId]
  );

  const activeStudents = useMemo(
    () => sortStudentsAlphabetically(data.students.filter((s) => !s.deletedAtIso)),
    [data.students]
  );

  // Check H-7 30-day retention warning banner
  const upcomingPurgeSemesters = useMemo(() => {
    const now = Date.now();
    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
    return data.semesters.filter((s) => {
      if (s.status !== 'ARSIP' || !s.filePurgeAfterIso) return false;
      const diff = new Date(s.filePurgeAfterIso).getTime() - now;
      return diff > 0 && diff <= sevenDaysMs;
    });
  }, [data.semesters]);

  const computeDashboardClassAverages = useCallback(() => {
    const result: Record<string, number> = {};
    for (const cls of activeClasses) {
      const clsStudents = activeStudents.filter(
        (s) => s.activeClassId === cls.classId && s.status === 'AKTIF'
      );
      if (clsStudents.length === 0) {
        result[cls.classId] = 0;
        continue;
      }
      const vals: number[] = [];
      for (const stu of clsStudents) {
        const sum = buildStudentGradeSummary({
          semesterId: data.activeSemesterId,
          classId: cls.classId,
          gradeLevel: cls.gradeLevel,
          studentId: stu.studentId,
          teacherUid: handlers.teacherUid,
          settings: data.settings,
          publishedAssessments: data.assessments,
          studentScores: data.scores.filter(
            (sc) => sc.semesterId === data.activeSemesterId && sc.studentId === stu.studentId
          ),
        });
        const report = data.reportGrades.find(
          (r) => r.semesterId === data.activeSemesterId && r.studentId === stu.studentId
        );
        const v = report?.adjustedFinalScore ?? sum.estimatedReportScore ?? sum.temporaryScore;
        if (v !== undefined) vals.push(v);
      }
      result[cls.classId] =
        vals.length > 0
          ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10
          : 0;
    }
    return result;
  }, [
    activeClasses,
    activeStudents,
    data.activeSemesterId,
    data.assessments,
    data.reportGrades,
    data.scores,
    data.settings,
    handlers.teacherUid,
  ]);

  const handleComputeDashboardClassAverages = () => {
    setComputedDashAverages(computeDashboardClassAverages());
  };

  useEffect(() => {
    if (computedDashAverages !== null) {
      setComputedDashAverages(computeDashboardClassAverages());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [computeDashboardClassAverages]);

  const handleDeleteClassWithGuard = async (cls: SchoolClassRecord) => {
    const count = activeStudents.filter(
      (s) => s.activeClassId === cls.classId && s.status === 'AKTIF'
    ).length;
    if (count > 0) {
      handlers.onNotify(
        'error',
        `Kelas ${cls.className} tidak dapat dihapus karena masih memiliki ${count} siswa aktif. Pindahkan atau ubah data siswa terlebih dahulu.`
      );
      return;
    }
    await handlers.onSoftDeleteEntity('CLASS', cls.classId, `Kelas ${cls.className}`);
  };

  const parseRosterRows = (
    rawRows: Array<{ nis: string; nisn: string; fullName: string; gender?: string }>
  ) => {
    const existingNisSet = new Set(activeStudents.map((s) => s.nis));
    const batchNisSet = new Set<string>();
    const valid: Array<{ nis: string; nisn: string; fullName: string; gender: 'L' | 'P' }> = [];
    const errs: string[] = [];

    rawRows.forEach((r, idx) => {
      const cleanNis = String(r.nis || '').trim();
      const rawNisnDigits = String(r.nisn || '').replace(/\D/g, '');
      const cleanName = String(r.fullName || '').trim();
      const genderChar = String(r.gender || 'L').trim().toUpperCase().startsWith('P') ? 'P' : 'L';

      if (!cleanNis || !cleanName || rawNisnDigits.length < 7) {
        errs.push(`Baris ${idx + 1}: NIS, NISN, atau Nama belum lengkap.`);
        return;
      }
      if (existingNisSet.has(cleanNis) || batchNisSet.has(cleanNis)) {
        errs.push(`Baris ${idx + 1}: NIS ${cleanNis} sudah terdaftar dalam sistem (duplikat tidak diizinkan).`);
        return;
      }
      batchNisSet.add(cleanNis);
      valid.push({
        nis: cleanNis,
        nisn: normalizeNisn(rawNisnDigits),
        fullName: cleanName,
        gender: genderChar,
      });
    });

    setImportPreview(valid);
    setImportErrors(errs);
  };

  const handleStudentFileUpload = async (file: File) => {
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
      const mapped = rows.map((r) => ({
        nis: String(r.NIS ?? r.nis ?? ''),
        nisn: String(r.NISN ?? r.nisn ?? ''),
        fullName: String(r.Nama ?? r.nama ?? r['Nama Lengkap'] ?? r.FullName ?? ''),
        gender: String(r.JK ?? r.jk ?? r.Gender ?? 'L'),
      }));
      parseRosterRows(mapped);
    } catch {
      handlers.onNotify('error', 'Berkas daftar siswa gagal dibaca.');
    }
  };

  const handleParsePastedRoster = () => {
    const lines = pasteRosterText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    const mapped = lines.map((line) => {
      const parts = line.split(/[\t,;]+/).map((p) => p.trim());
      return {
        nis: parts[0] || '',
        nisn: parts[1] || '',
        fullName: parts[2] || '',
        gender: parts[3] || 'L',
      };
    });
    parseRosterRows(mapped);
  };

  const handleDownloadSampleCsv = () => {
    const csvContent =
      'NIS,NISN,Nama Lengkap,JK\n261010,0091827390,Fathurrahman Al-Ghifari,L\n261011,0091827391,Zahra Khairunnisa,P\n';
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Contoh_Impor_Siswa_Kelas_PAI.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleConfirmStudentImport = async () => {
    const targetCls = activeClasses.find((c) => c.classId === importTargetClassId);
    if (!targetCls || importPreview.length === 0) {
      handlers.onNotify('error', 'Pilih kelas tujuan terlebih dahulu.');
      return;
    }

    const nowIso = new Date().toISOString();
    const createdStudents: StudentRecord[] = [];
    const createdEnrollments: ClassEnrollmentRecord[] = [];

    importPreview.forEach((row, i) => {
      const studentId = `stu_${Date.now()}_${i}`;
      createdStudents.push({
        studentId,
        studentUid: '',
        teacherUid: handlers.teacherUid,
        nis: row.nis,
        nisn: row.nisn,
        fullName: row.fullName,
        gender: row.gender,
        status: 'AKTIF',
        isActivated: false,
        activeClassId: targetCls.classId,
        activeClassName: targetCls.className,
        activeGradeLevel: targetCls.gradeLevel,
      });
      createdEnrollments.push({
        enrollmentId: `${data.activeSemesterId}_${studentId}`,
        studentId,
        studentUid: '',
        teacherUid: handlers.teacherUid,
        classId: targetCls.classId,
        className: targetCls.className,
        academicYearId: targetCls.academicYearId,
        semesterId: data.activeSemesterId,
        gradeLevel: targetCls.gradeLevel,
        status: 'ACTIVE',
        startDateIso: nowIso,
        visibilityToStudent: true,
      });
    });

    await onImportStudentsBatch(createdStudents, createdEnrollments);
    setImportPreview([]);
    setImportErrors([]);
    setPasteRosterText('');
    setImportModalOpen(false);
  };

  const filteredStudents = useMemo(() => {
    return activeStudents.filter((s) => {
      const classOk =
        selectedRosterClassId === 'ALL' || s.activeClassId === selectedRosterClassId;
      const q = studentSearch.trim().toLowerCase();
      const searchOk =
        !q ||
        s.fullName.toLowerCase().includes(q) ||
        s.nis.toLowerCase().includes(q) ||
        s.nisn.toLowerCase().includes(q);
      return classOk && searchOk;
    });
  }, [activeStudents, selectedRosterClassId, studentSearch]);

  const chatUnreadTotal = useMemo(
    () => chatRooms.reduce((sum, r) => sum + (r.teacherUnreadCount || 0), 0),
    [chatRooms]
  );

  const primaryMenus: Array<{
    id: TeacherMenuId;
    label: string;
    icon: string;
    badgeCount?: number;
  }> = [
    { id: 'DASBOR', label: 'Dasbor Utama', icon: 'dasbor' },
    { id: 'KELAS_SISWA', label: 'Kelas & Siswa', icon: 'siswa' },
    { id: 'PRESENSI', label: 'Presensi & Jurnal KBM', icon: 'presensi' },
    { id: 'MATERI', label: 'Bab & Bahan Ajar', icon: 'materi' },
    { id: 'TUGAS_UH', label: 'Tugas, Latihan & Ulangan', icon: 'tugas' },
    {
      id: 'HAFALAN',
      label: "Hafalan Qur'an",
      icon: 'hafalan',
      badgeCount: tahfidzSubmissions.filter((s) => s.status === 'MENUNGGU_PENILAIAN').length,
    },
    { id: 'NILAI_RAPOR', label: 'Buku Nilai & Rapor', icon: 'nilai' },
    { id: 'KEGIATAN_SITUASIONAL', label: 'Kegiatan Situasional', icon: 'kegiatan' },
    {
      id: 'CHAT',
      label: 'Ruang Diskusi & Chat',
      icon: 'chat',
      badgeCount: chatUnreadTotal,
    },
    { id: 'SEMESTER_JADWAL', label: 'Semester & Jadwal', icon: 'jadwal' },
    { id: 'PENGATURAN', label: 'Pengaturan & Drive', icon: 'pengaturan' },
  ];

  const secondaryMenus: Array<{ id: TeacherMenuId; label: string; icon: string }> = [
    { id: 'PROFIL', label: 'Profil Saya', icon: 'profil' },
    { id: 'SAMPAH', label: 'Tempat Sampah', icon: 'sampah' },
    { id: 'AUDIT', label: 'Riwayat Aktivitas', icon: 'audit' },
  ];

  const activeTeacherRecord = useMemo(
    () =>
      data.teachers.find(
        (t) => t.uid === session.uid || t.teacherId === session.uid || t.uid === handlers.teacherUid
      ),
    [data.teachers, session.uid, handlers.teacherUid]
  );

  const activeTeacherPublicProfile = useMemo(
    () =>
      (data.teacherPublicProfiles || []).find(
        (tp) => tp.teacherUid === handlers.teacherUid || tp.teacherUid === session.uid
      ) || {
        teacherUid: handlers.teacherUid,
        fullName: activeTeacherRecord?.fullName || session.displayName,
        photoFileId: activeTeacherRecord?.photoFileId,
      },
    [data.teacherPublicProfiles, handlers.teacherUid, session.uid, activeTeacherRecord, session.displayName]
  );

  const handleNotificationTargetNavigate = (notif: NotificationRecord) => {
    if (notif.targetTab === 'CHAT' || notif.category === 'CHAT_PRIVAT' || notif.category === 'CHAT_KELAS') {
      handleSelectMenu('CHAT');
      return;
    }
    if (notif.targetTab === 'TUGAS_UH' || notif.category === 'TUGAS' || notif.category === 'UH') {
      if (notif.targetRefId) {
        const [assessmentId, studentId] = notif.targetRefId.split('|');
        setFocusAssessment({ assessmentId, classId: notif.classId, studentId });
      }
      handleSelectMenu('TUGAS_UH');
      return;
    }
    if (notif.targetTab === 'NILAI_RAPOR' || notif.category === 'NILAI') {
      handleSelectMenu('NILAI_RAPOR');
      return;
    }
    if (notif.targetTab === 'MATERI' || notif.category === 'MATERI') {
      handleSelectMenu('MATERI');
      return;
    }
    if (notif.targetTab === 'KEGIATAN_SITUASIONAL') {
      handleSelectMenu('KEGIATAN_SITUASIONAL');
      return;
    }
    if (notif.targetTab === 'HAFALAN') {
      handleSelectMenu('HAFALAN');
      return;
    }
  };

  const teacherGender = resolveTeacherGender(activeTeacherRecord, session.displayName);
  const activeOnlyStudentsCount = activeStudents.filter((s) => s.status === 'AKTIF').length;
  const activatedStudentsCount = activeStudents.filter((s) => s.isActivated).length;
  const openAccessClassesCount = activeClasses.filter((c) => c.accessOpened).length;
  const semesterAssessments = data.assessments.filter(
    (a) => a.semesterId === data.activeSemesterId && a.type !== 'PAS' && !a.deletedAtIso
  );
  const tugasCount = semesterAssessments.filter((a) => a.type === 'TUGAS').length;
  const latihanCount = semesterAssessments.filter((a) => isPracticeOnlyAssessment(a)).length;
  const uhCount = semesterAssessments.filter(
    (a) => a.type === 'UH' && !isPracticeOnlyAssessment(a)
  ).length;
  const semesterSubmissions = data.submissions.filter(
    (sb) => sb.semesterId === data.activeSemesterId
  );
  const portfolioCount = data.submissions.filter((sb) => sb.isPinnedPortfolio).length;
  const pendingTahfidzCount = tahfidzSubmissions.filter(
    (s) => s.status === 'MENUNGGU_PENILAIAN'
  ).length;

  const recentTeacherActivities = useMemo(() => {
    const taskItems = semesterSubmissions.map((sb) => {
      const stu = activeStudents.find((s) => s.studentId === sb.studentId);
      const ass = data.assessments.find((a) => a.assessmentId === sb.assessmentId);
      return {
        id: `sub_${sb.submissionId}`,
        title: stu?.fullName || sb.submittedByName || 'Siswa PAI',
        subtitle: ass?.title || 'Pengumpulan Tugas',
        timeIso: sb.submittedAtIso,
        statusLabel: sb.revisionRequested
          ? 'Perlu Revisi'
          : sb.isLate
            ? `Terlambat ${sb.daysLate}h`
            : 'Tepat Waktu',
        tone: sb.revisionRequested ? 'amber' : 'emerald',
        targetMenu: 'TUGAS_UH' as TeacherMenuId,
        kind: 'TUGAS' as const,
      };
    });
    const hafalanItems = tahfidzSubmissions
      .filter((s) => s.semesterId === data.activeSemesterId)
      .map((s) => {
        const stu = activeStudents.find((st) => st.studentId === s.studentId);
        return {
          id: `thf_${s.submissionId}`,
          title: stu?.fullName || s.studentName || 'Siswa PAI',
          subtitle: `Setoran ${s.surahTitle}`,
          timeIso: s.submittedAtIso,
          statusLabel:
            s.status === 'MENUNGGU_PENILAIAN'
              ? 'Menunggu Nilai'
              : s.status === 'PERLU_MUROJAAH'
                ? "Perlu Muroja'ah"
                : 'Dinilai',
          tone: s.status === 'MENUNGGU_PENILAIAN' ? 'amber' : 'emerald',
          targetMenu: 'HAFALAN' as TeacherMenuId,
          kind: 'HAFALAN' as const,
        };
      });
    return [...taskItems, ...hafalanItems]
      .sort((a, b) => new Date(b.timeIso || 0).getTime() - new Date(a.timeIso || 0).getTime())
      .slice(0, 5);
  }, [semesterSubmissions, tahfidzSubmissions, activeStudents, data.assessments, data.activeSemesterId]);

  const teacherDonutSegments = useMemo(() => {
    if (dashDonutFilter === 'JENJANG') {
      const countX = activeStudents.filter(
        (s) => s.status === 'AKTIF' && s.activeGradeLevel === 'X'
      ).length;
      const countXI = activeStudents.filter(
        (s) => s.status === 'AKTIF' && s.activeGradeLevel === 'XI'
      ).length;
      const countXII = activeStudents.filter(
        (s) => s.status === 'AKTIF' && s.activeGradeLevel === 'XII'
      ).length;
      return [
        { id: 'x', label: 'Kelas X', value: countX, displayValue: `${countX} siswa`, color: '#059669' },
        { id: 'xi', label: 'Kelas XI', value: countXI, displayValue: `${countXI} siswa`, color: '#14274e' },
        { id: 'xii', label: 'Kelas XII', value: countXII, displayValue: `${countXII} siswa`, color: '#d97706' },
      ];
    }
    return [
      { id: 'tugas', label: 'Tugas', value: tugasCount, displayValue: `${tugasCount} paket`, color: '#059669' },
      { id: 'uh', label: 'Ulangan Harian', value: uhCount, displayValue: `${uhCount} paket`, color: '#14274e' },
      { id: 'latihan', label: 'Latihan Mandiri', value: latihanCount, displayValue: `${latihanCount} paket`, color: '#d97706' },
      {
        id: 'hafalan',
        label: "Setoran Hafalan",
        value: tahfidzSubmissions.filter((t) => t.semesterId === data.activeSemesterId).length,
        displayValue: `${tahfidzSubmissions.filter((t) => t.semesterId === data.activeSemesterId).length} setoran`,
        color: '#0284c7',
      },
    ];
  }, [dashDonutFilter, activeStudents, tugasCount, uhCount, latihanCount, tahfidzSubmissions, data.activeSemesterId]);

  return (
    <MotionConfig reducedMotion="user">
    <div className="min-h-screen bg-[#f4efdf] text-[#14274e]">
      {/* Bilah Atas Mobile & Tablet */}
      <header className="sticky top-0 z-30 flex h-[54px] items-center justify-between gap-2 border-b border-[#e5decb] bg-[#fffdf8]/95 px-3.5 text-[#14274e] shadow-[0_6px_18px_rgba(20,39,78,0.06)] backdrop-blur-md sm:px-6 lg:hidden">
        <button
          type="button"
          onClick={() => handleSelectMenu('DASBOR')}
          title="Kembali ke Dasbor Utama"
          className="flex min-w-0 items-center gap-2.5 rounded-xl text-left transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#059669]"
        >
          <BrandBookLogo size={32} />
          <div className="min-w-0">
            <p className="truncate text-sm font-extrabold leading-none tracking-tight text-[#14274e]">
              Kelas PAI Digital
            </p>
            <p className="mt-0.5 truncate whitespace-nowrap text-[10px] font-semibold text-[#14274e]/65">
              {session.displayName} · {session.role === 'OWNER' ? 'Pemilik / Admin' : 'Guru PAI'}
            </p>
          </div>
        </button>
        <div className="flex shrink-0 items-center gap-2">
          {session.role === 'OWNER' && onStartStudentPreview && (
            <button
              type="button"
              onClick={() => setPreviewModalOpen(true)}
              className="clay-btn-emerald min-h-[36px] whitespace-nowrap rounded-full px-3 text-[11px] font-extrabold sm:px-3.5 sm:text-xs"
            >
              Uji Siswa
            </button>
          )}
          {onRefreshWorkspace && !session.isSimulation && (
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
          <NotificationBell
            role={session.role}
            uid={session.uid}
            teacherUid={handlers.teacherUid}
            isSimulation={session.isSimulation}
            notifications={notifications}
            readState={notificationReadState}
            activeClasses={activeClasses}
            variant="header"
            onOpenNotificationsModal={onRefreshNotifications}
            onMarkAllRead={async (ids, directIds) => {
              await onMarkAllNotificationsRead?.(ids, directIds);
            }}
            onMarkSingleRead={async (n) => {
              await onMarkSingleNotificationRead?.(n);
            }}
            onSelectNotificationTarget={handleNotificationTargetNavigate}
            onSendAnnouncement={onSendAnnouncement}
            onNotify={handlers.onNotify}
          />
          <HeaderAccountMenu
            photoFileId={activeTeacherRecord?.photoFileId}
            name={activeTeacherRecord?.fullName || session.displayName}
            subtitle={session.role === 'OWNER' ? 'Pemilik / Admin' : 'Guru PAI'}
            onOpenProfile={() => handleSelectMenu('PROFIL')}
            onLogout={() => setLogoutConfirmOpen(true)}
          />
        </div>
      </header>

      <div className="mx-auto flex max-w-[1600px]">
        {/* Bilah Sisi Clay Putih Mengambang (272px, aksen Emerald & Navy PAI) */}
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
              teacherUid={handlers.teacherUid}
              isSimulation={session.isSimulation}
              notifications={notifications}
              readState={notificationReadState}
              activeClasses={activeClasses}
              variant="sidebar"
              onOpenNotificationsModal={onRefreshNotifications}
              onMarkAllRead={async (ids, directIds) => {
                await onMarkAllNotificationsRead?.(ids, directIds);
              }}
              onMarkSingleRead={async (n) => {
                await onMarkSingleNotificationRead?.(n);
              }}
              onSelectNotificationTarget={handleNotificationTargetNavigate}
              onSendAnnouncement={onSendAnnouncement}
              onNotify={handlers.onNotify}
            />

            <p className="px-3 pb-1.5 text-[11px] font-extrabold text-[#14274e]/55">
              Menu Akademik
            </p>
            <nav className="space-y-1" aria-label="Menu Utama Guru">
              {primaryMenus.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => handleSelectMenu(m.id)}
                  className={`relative flex min-h-[40px] w-full items-center justify-between gap-2.5 overflow-hidden rounded-2xl px-3.5 text-left text-xs font-extrabold transition-colors duration-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#059669] active:scale-[0.98] ${
                    activeMenu === m.id
                      ? 'text-white'
                      : 'text-[#14274e]/80 hover:bg-[#f4efdf]/80 hover:text-[#14274e]'
                  }`}
                >
                  {activeMenu === m.id && (
                    <motion.span
                      layoutId="teacher-sidebar-active-pill"
                      transition={{ type: 'spring', stiffness: 720, damping: 44, mass: 0.55 }}
                      className="clay-nav-active absolute inset-0 rounded-2xl"
                      aria-hidden="true"
                    />
                  )}
                  <span className="relative z-10 flex min-w-0 items-center gap-2.5">
                    <NavIcon
                      name={m.icon}
                      active={activeMenu === m.id}
                      className={`h-[18px] w-[18px] shrink-0 ${
                        activeMenu === m.id ? 'text-white' : 'text-[#14274e]/70'
                      }`}
                    />
                    <span className="truncate whitespace-nowrap">{m.label}</span>
                  </span>
                  {typeof m.badgeCount === 'number' && m.badgeCount > 0 && (
                    <span className="relative z-10 inline-flex min-w-[20px] shrink-0 items-center justify-center rounded-full bg-[#dc2626] px-1.5 py-0.5 text-[10px] font-extrabold text-white tabular-nums">
                      {m.badgeCount > 99 ? '99+' : m.badgeCount}
                    </span>
                  )}
                </button>
              ))}
            </nav>

            <div className="my-3.5 border-t border-[#14274e]/10" />

            <p className="px-3 pb-1.5 text-[11px] font-extrabold text-[#14274e]/55">
              Pemeliharaan &amp; Arsip
            </p>
            <nav className="space-y-1" aria-label="Menu Pemeliharaan">
              {secondaryMenus.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => handleSelectMenu(m.id)}
                  className={`relative flex min-h-[38px] w-full items-center gap-2.5 overflow-hidden rounded-2xl px-3.5 text-left text-xs font-bold transition-colors duration-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#059669] active:scale-[0.98] ${
                    activeMenu === m.id
                      ? 'text-white'
                      : 'text-[#14274e]/75 hover:bg-[#f4efdf]/80 hover:text-[#14274e]'
                  }`}
                >
                  {activeMenu === m.id && (
                    <motion.span
                      layoutId="teacher-sidebar-active-pill"
                      transition={{ type: 'spring', stiffness: 720, damping: 44, mass: 0.55 }}
                      className="clay-nav-active absolute inset-0 rounded-2xl"
                      aria-hidden="true"
                    />
                  )}
                  <NavIcon
                    name={m.icon}
                    active={activeMenu === m.id}
                    className={`relative z-10 h-[18px] w-[18px] shrink-0 ${
                      activeMenu === m.id ? 'text-white' : 'text-[#14274e]/70'
                    }`}
                  />
                  <span className="relative z-10 truncate whitespace-nowrap">{m.label}</span>
                </button>
              ))}
            </nav>

            {/* Kartu Promo Clay Navy PAI */}
            <div className="clay-promo-navy mt-4 p-4 text-[11px] leading-relaxed">
              <p className="font-extrabold text-[#fffdf8]">Semester Aktif &amp; Portofolio</p>
              <p className="mt-1 text-[#f4efdf]/85 tabular-nums">
                {activeSemester ? `${activeSemester.academicYearLabel} · ${activeSemester.term}` : 'Tahun Ajaran Aktif'}
              </p>
              <p className="mt-1 text-[#f4efdf]/75">
                Tandai tugas terbaik sebagai Portofolio agar berkas tersimpan permanen.
              </p>
              {session.role === 'OWNER' && onStartStudentPreview && (
                <button
                  type="button"
                  onClick={() => setPreviewModalOpen(true)}
                  className="mt-3 min-h-[36px] w-full rounded-xl bg-[#fffdf8] px-3 text-xs font-extrabold text-[#14274e] shadow-sm transition-transform active:scale-95"
                >
                  Uji Tampilan Siswa
                </button>
              )}
            </div>
          </div>

          {/* Strip Akun Guru & Aksi */}
          <div className="clay-inset mt-4 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => handleSelectMenu('PROFIL')}
                title="Buka halaman Profil Guru"
                className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl text-left transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#059669]"
              >
                <ProtectedAvatar
                  fileId={activeTeacherRecord?.photoFileId}
                  name={activeTeacherRecord?.fullName || session.displayName}
                  sizeClass="h-9 w-9"
                  roundedClass="rounded-xl"
                />
                <div className="min-w-0">
                  <p className="truncate text-xs font-extrabold text-[#14274e]">
                    {session.displayName}
                  </p>
                  <p className="truncate text-[11px] font-bold text-[#059669]">
                    {session.role === 'OWNER' ? 'Pemilik / Admin' : 'Guru PAI'}
                  </p>
                </div>
              </button>
              {hasTeacherPasswordProvider && (
                <button
                  type="button"
                  onClick={() => setChangePassOpen(true)}
                  title="Ganti Kata Sandi Guru"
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

        {/* Konten Utama */}
        <main className="min-w-0 flex-1 px-3.5 py-5 pb-[calc(5.75rem+env(safe-area-inset-bottom))] sm:px-7 sm:py-7 lg:px-8 lg:py-6 lg:pb-12">
          <div className="mx-auto max-w-[1200px]">
            <WorkspaceDesktopHeader
              displayName={activeTeacherRecord?.fullName || session.displayName}
              subtitle={`Semester ${activeSemester?.academicYearLabel || '2026/2027'} · ${activeSemester?.term || 'GANJIL'} · Pendidikan Agama Islam`}
              photoFileId={activeTeacherRecord?.photoFileId}
              accountSubtitle={session.role === 'OWNER' ? 'Pemilik / Admin' : 'Guru PAI'}
              role={session.role}
              uid={session.uid}
              teacherUid={handlers.teacherUid}
              isSimulation={session.isSimulation}
              notifications={notifications}
              readState={notificationReadState}
              activeClasses={activeClasses}
              onMarkAllRead={async (ids, directIds) => {
                await onMarkAllNotificationsRead?.(ids, directIds);
              }}
              onMarkSingleRead={async (n) => {
                await onMarkSingleNotificationRead?.(n);
              }}
              onSelectNotificationTarget={handleNotificationTargetNavigate}
              onSendAnnouncement={onSendAnnouncement}
              onOpenNotificationsModal={onRefreshNotifications}
              onOpenProfile={() => handleSelectMenu('PROFIL')}
              onChangePassword={hasTeacherPasswordProvider ? () => setChangePassOpen(true) : undefined}
              onLogout={() => setLogoutConfirmOpen(true)}
              onNotify={handlers.onNotify}
              rightExtra={
                <>
                  {session.role === 'OWNER' && onStartStudentPreview && (
                    <button
                      type="button"
                      onClick={() => setPreviewModalOpen(true)}
                      className="clay-btn-emerald min-h-[42px] whitespace-nowrap rounded-2xl px-4 text-xs"
                    >
                      Uji Tampilan Siswa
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

          {/* Pita Peringatan Mode Arsip Hanya-Baca */}
          {handlers.isReadOnlySemester && (
            <div className="clay-card-sm mb-5 flex flex-wrap items-center justify-between gap-2 bg-[#f3e7c3]/80 px-4 py-3 text-xs font-bold text-[#14274e]">
              <span>
                Anda sedang meninjau Semester Arsip ({activeSemester?.academicYearLabel}{' '}
                {activeSemester?.term}). Seluruh data bersifat arsip permanen dan tidak dapat diubah.
              </span>
              <button
                type="button"
                onClick={() => handleSelectMenu('SEMESTER_JADWAL')}
                className="clay-btn-navy min-h-[38px] rounded-xl px-4 py-1.5 text-xs"
              >
                Pindah Semester
              </button>
            </div>
          )}

          {/* Pita Peringatan 7 Hari Sebelum Pembersihan Berkas */}
          {upcomingPurgeSemesters.map((s) => (
            <div
              key={s.semesterId}
              className="clay-card-sm mb-5 border-[#dc2626]/20 bg-[#ffb4a8]/45 px-4 py-3 text-xs font-bold text-[#14274e]"
            >
              Pengingat 7 Hari Sebelum Pembersihan: Berkas tugas reguler pada Tahun Ajaran{' '}
              {s.academicYearLabel} ({s.term}) akan dibersihkan otomatis pada{' '}
              {formatWibDateTime(s.filePurgeAfterIso, false)}. Pastikan tugas terbaik sudah
              ditandai Portofolio.
            </div>
          ))}

          {/* Kontainer Transisi Cepat Antar Modul Guru */}
          <motion.div
            key={activeMenu}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.11, ease: [0.22, 1, 0.36, 1] }}
          >
          {/* 1. DASBOR GURU (3D Pastel Clay Layout) */}
          {activeMenu === 'DASBOR' && (
            <div>
              <div className="lg:hidden">
                <PageHeader
                  kicker={`TAHUN AJARAN ${activeSemester?.academicYearLabel || '2026/2027'} • ${activeSemester?.term || 'GANJIL'}`}
                  title="Dasbor Guru PAI"
                  subtitle="Ringkasan aktivitas kelas, distribusi instrumen penilaian, dan progres ketuntasan siswa."
                  rightAction={
                    session.role === 'OWNER' && onStartStudentPreview ? (
                      <button
                        type="button"
                        onClick={() => setPreviewModalOpen(true)}
                        className="clay-btn-emerald min-h-[42px] rounded-2xl px-4 text-xs"
                      >
                        Uji Tampilan Siswa
                      </button>
                    ) : undefined
                  }
                />
              </div>

              {/* Tombol Inisialisasi Data Contoh Kurikulum PAI bila Firestore Baru Kosong */}
              {!session.isSimulation && activeClasses.length === 0 && (
                <div className="clay-card mb-6 p-6">
                  <h2 className="text-lg font-extrabold text-[#14274e]">
                    Ruang Kerja Kelas PAI Siap Digunakan
                  </h2>
                  <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-[#14274e]/80 sm:text-sm">
                    Penyimpanan data utama kelas sudah aktif dan terlindungi. Klik tombol di bawah
                    bila Anda ingin memuat contoh awal{' '}
                    <strong>Kelas X-E-1 &amp; XI-F-M2-1</strong> beserta contoh Bab Al-Maidah: 48
                    dan bank soal ulangan harian agar siap langsung diuji.
                  </p>
                  <button
                    type="button"
                    disabled={seedingBusy}
                    onClick={async () => {
                      setSeedingBusy(true);
                      try {
                        await onSeedPilotData();
                      } finally {
                        setSeedingBusy(false);
                      }
                    }}
                    className="clay-btn-emerald mt-4 min-h-[44px] rounded-2xl px-6 text-xs disabled:opacity-50 sm:text-sm"
                  >
                    {seedingBusy
                      ? 'Menyiapkan Data Contoh...'
                      : 'Muat Contoh Data Kelas & Materi'}
                  </button>
                </div>
              )}

              {/* Strip 4 KPI Clay Utama */}
              <div className="grid grid-cols-1 gap-4 min-[390px]:grid-cols-2 xl:grid-cols-4">
                <ClayKpiCard
                  title="Siswa Aktif"
                  value={activeOnlyStudentsCount}
                  meta={`${activatedStudentsCount} akun teraktivasi`}
                  metaTone="emerald"
                  footnote={`Total ${activeStudents.length} data siswa`}
                  icon={<ClayStudentsIcon />}
                  onClick={() => handleSelectMenu('KELAS_SISWA')}
                />
                <ClayKpiCard
                  title="Kelas Semester Ini"
                  value={activeClasses.length}
                  meta={`${openAccessClassesCount} kelas akses terbuka`}
                  metaTone="navy"
                  footnote={`${activeSemester?.academicYearLabel || '2026/2027'} · ${activeSemester?.term || 'GANJIL'}`}
                  icon={<ClayClassesIcon />}
                  onClick={() => handleSelectMenu('KELAS_SISWA')}
                />
                <ClayKpiCard
                  title="Tugas, Latihan & UH"
                  value={semesterAssessments.length}
                  meta={`${tugasCount} tugas · ${uhCount} ulangan`}
                  metaTone="emerald"
                  footnote={`${latihanCount} paket latihan mandiri`}
                  icon={<ClayTasksIcon />}
                  onClick={() => handleSelectMenu('TUGAS_UH')}
                />
                <ClayKpiCard
                  title="Pengumpulan Masuk"
                  value={semesterSubmissions.length}
                  meta={`${portfolioCount} portofolio permanen`}
                  metaTone={pendingTahfidzCount > 0 ? 'amber' : 'emerald'}
                  footnote={
                    pendingTahfidzCount > 0
                      ? `${pendingTahfidzCount} setoran hafalan menunggu nilai`
                      : 'Seluruh setoran hafalan terpantau'
                  }
                  icon={<ClaySubmissionsIcon />}
                  onClick={() => handleSelectMenu(pendingTahfidzCount > 0 ? 'HAFALAN' : 'TUGAS_UH')}
                />
              </div>

              {/* Akses Cepat Menu Guru Khusus Layar HP / Tablet */}
              <div className="clay-card mt-5 p-4 lg:hidden">
                <p className="text-xs font-extrabold text-[#14274e]">Menu Cepat Guru PAI</p>
                <p className="mt-0.5 text-[11px] text-[#14274e]/70">
                  Pilih menu di bawah untuk langsung mengelola pembelajaran kelas.
                </p>
                <div className="mt-3 grid grid-cols-2 gap-2.5">
                  {[
                    { id: 'PRESENSI' as const, label: 'Presensi & Jurnal KBM', icon: 'presensi' },
                    { id: 'TUGAS_UH' as const, label: 'Tugas, Latihan & Ulangan', icon: 'tugas' },
                    { id: 'HAFALAN' as const, label: "Hafalan Qur'an", icon: 'hafalan' },
                    { id: 'MATERI' as const, label: 'Bab & Bahan Ajar', icon: 'materi' },
                    { id: 'NILAI_RAPOR' as const, label: 'Buku Nilai & Rapor', icon: 'nilai' },
                    { id: 'KEGIATAN_SITUASIONAL' as const, label: 'Kegiatan Situasional', icon: 'kegiatan' },
                    { id: 'CHAT' as const, label: 'Ruang Diskusi & Chat', icon: 'chat' },
                    { id: 'KELAS_SISWA' as const, label: 'Kelas & Siswa', icon: 'siswa' },
                    { id: 'SEMESTER_JADWAL' as const, label: 'Semester & Jadwal', icon: 'jadwal' },
                  ].map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectMenu(item.id)}
                      className="clay-inset flex min-h-[48px] items-center gap-2.5 px-3 py-2 text-left text-xs font-extrabold text-[#14274e] transition-transform duration-100 active:scale-[0.97]"
                    >
                      <NavIcon name={item.icon} className="h-[18px] w-[18px] shrink-0 text-[#059669]" />
                      <span className="leading-tight">{item.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Baris Tengah: 3D Clay Donut Chart + Aktivitas Pengumpulan & Hafalan Terbaru */}
              <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-12">
                <div className="lg:col-span-6">
                  <ClayDonutChart
                    title={
                      dashDonutFilter === 'JENJANG'
                        ? 'Sebaran Siswa per Jenjang'
                        : 'Ringkasan Instrumen Belajar'
                    }
                    centerLabel={dashDonutFilter === 'JENJANG' ? 'Total Siswa' : 'Total Item'}
                    centerValue={
                      dashDonutFilter === 'JENJANG'
                        ? String(activeOnlyStudentsCount)
                        : String(
                            teacherDonutSegments.reduce((acc, s) => acc + s.value, 0)
                          )
                    }
                    segments={teacherDonutSegments}
                    filterOptions={[
                      { id: 'KOMPONEN', label: 'Komponen' },
                      { id: 'JENJANG', label: 'Per Jenjang' },
                    ]}
                    activeFilter={dashDonutFilter}
                    onFilterChange={(id) =>
                      setDashDonutFilter(id === 'JENJANG' ? 'JENJANG' : 'KOMPONEN')
                    }
                    emptyMessage="Belum ada data instrumen atau siswa pada semester aktif."
                  />
                </div>

                <div className="clay-card flex flex-col justify-between p-5 sm:p-6 lg:col-span-6">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-base font-extrabold text-[#14274e]">
                        Kiriman &amp; Setoran Terbaru
                      </h2>
                      <button
                        type="button"
                        onClick={() => handleSelectMenu('TUGAS_UH')}
                        className="clay-btn-soft min-h-[34px] rounded-xl px-3 text-[11px]"
                      >
                        Lihat Semua
                      </button>
                    </div>

                    {recentTeacherActivities.length === 0 ? (
                      <div className="clay-inset mt-5 flex min-h-[190px] items-center justify-center p-5 text-center text-xs font-semibold text-[#14274e]/65">
                        Belum ada pengumpulan tugas atau setoran hafalan siswa pada semester ini.
                      </div>
                    ) : (
                      <div className="mt-4 space-y-2.5">
                        {recentTeacherActivities.map((act) => (
                          <button
                            key={act.id}
                            type="button"
                            onClick={() => handleSelectMenu(act.targetMenu)}
                            className="clay-inset flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-transform duration-100 hover:-translate-y-0.5"
                          >
                            <div className="flex min-w-0 items-center gap-3">
                              <span
                                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white shadow-sm ${
                                  act.kind === 'HAFALAN' ? 'bg-[#14274e]' : 'bg-[#059669]'
                                }`}
                              >
                                <NavIcon
                                  name={act.kind === 'HAFALAN' ? 'hafalan' : 'tugas'}
                                  active
                                  className="h-4 w-4"
                                />
                              </span>
                              <div className="min-w-0">
                                <p className="truncate text-xs font-extrabold text-[#14274e]">
                                  {act.title}
                                </p>
                                <p className="truncate text-[11px] font-medium text-[#14274e]/65">
                                  {act.subtitle}
                                </p>
                              </div>
                            </div>
                            <div className="shrink-0 text-right tabular-nums">
                              <p
                                className={`text-[11px] font-extrabold ${
                                  act.tone === 'amber' ? 'text-[#b45309]' : 'text-[#059669]'
                                }`}
                              >
                                {act.statusLabel}
                              </p>
                              <p className="text-[10px] font-medium text-[#14274e]/55">
                                {act.timeIso ? formatWibDateTime(act.timeIso, false) : 'Baru saja'}
                              </p>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Baris Bawah: Pantauan Kelas (Progres Bar) + Karakter Guru 3D & Tips Sage */}
              <div className="mt-5 grid grid-cols-1 items-end gap-5 lg:grid-cols-12">
                <div className="clay-card p-5 sm:p-6 lg:col-span-7">
                  <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                    <div>
                      <h3 className="text-base font-extrabold text-[#14274e]">
                        Pantauan Kelas &amp; Rata-rata Nilai
                      </h3>
                      <p className="text-xs text-[#14274e]/70">
                        Perhitungan rata-rata dijalankan saat diminta agar halaman tetap ringan.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleComputeDashboardClassAverages}
                      className="clay-btn-navy min-h-[42px] w-full shrink-0 rounded-2xl px-4 text-xs sm:w-auto"
                    >
                      Hitung Rata-rata Kelas
                    </button>
                  </div>

                  {activeClasses.length === 0 ? (
                    <div className="clay-inset mt-4 p-5 text-center text-xs font-semibold text-[#14274e]/65">
                      Belum ada rombongan belajar aktif pada semester ini.
                    </div>
                  ) : (
                    <div className="mt-4 space-y-3">
                      {activeClasses.map((cls) => {
                        const clsStudents = activeStudents.filter(
                          (s) => s.activeClassId === cls.classId && s.status === 'AKTIF'
                        );
                        const stuCount = clsStudents.length;
                        const activatedCount = clsStudents.filter((s) => s.isActivated).length;
                        const avg = computedDashAverages?.[cls.classId];
                        const clsKkm = getKkmForGrade(cls.gradeLevel, data.settings);
                        const progressPct =
                          avg !== undefined
                            ? Math.min(100, Math.max(0, Math.round(avg)))
                            : stuCount > 0
                              ? Math.round((activatedCount / stuCount) * 100)
                              : 0;
                        return (
                          <div
                            key={cls.classId}
                            className="clay-inset flex flex-col gap-2.5 p-3.5 text-xs sm:flex-row sm:items-center sm:justify-between"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                  <span className="text-sm font-extrabold text-[#14274e]">
                                    {cls.className}
                                  </span>
                                  <span className="text-[11px] font-semibold text-[#14274e]/65 tabular-nums">
                                    Jenjang {cls.gradeLevel} · {stuCount} siswa · Batas Tuntas {clsKkm}
                                  </span>
                                </div>
                                <span
                                  className={`font-extrabold tabular-nums ${
                                    avg !== undefined && avg > 0 && avg < clsKkm
                                      ? 'text-[#b45309]'
                                      : 'text-[#059669]'
                                  }`}
                                >
                                  {avg !== undefined
                                    ? avg > 0
                                      ? `Rata-rata ${avg} (${computePredicateLetter(avg, data.settings, cls.gradeLevel)})`
                                      : 'Belum ada nilai'
                                    : `${activatedCount}/${stuCount} aktivasi (${progressPct}%)`}
                                </span>
                              </div>
                              <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-[#e6dec8] shadow-[inset_0_1px_2px_rgba(20,39,78,0.12)]">
                                <div
                                  className={`h-full rounded-full transition-[width] duration-300 ${
                                    avg !== undefined && avg > 0 && avg < clsKkm
                                      ? 'bg-gradient-to-r from-[#f59e0b] to-[#d97706]'
                                      : 'bg-gradient-to-r from-[#10b981] to-[#059669]'
                                  }`}
                                  style={{ width: `${progressPct}%` }}
                                />
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedRosterClassId(cls.classId);
                                handleSelectMenu('KELAS_SISWA');
                              }}
                              className="clay-btn-soft inline-flex min-h-[38px] shrink-0 items-center justify-center rounded-xl px-3.5 text-xs"
                            >
                              Buka Kelas
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="lg:col-span-5">
                  <ClayCharacterTipCard
                    role="TEACHER"
                    gender={teacherGender}
                    altName={activeTeacherRecord?.fullName || session.displayName}
                    tipTitle={
                      pendingTahfidzCount > 0
                        ? 'Tips Pembinaan Hafalan'
                        : 'Tips Pengelolaan Guru'
                    }
                    tipBody={
                      pendingTahfidzCount > 0
                        ? `Terdapat ${pendingTahfidzCount} setoran hafalan siswa menunggu penilaian. Beri catatan apresiasi agar semangat murajaah siswa terus terjaga.`
                        : 'Sematkan tugas terbaik siswa sebagai Portofolio agar berkas tetap tersimpan permanen setelah pembersihan semester.'
                    }
                    tipActionLabel={pendingTahfidzCount > 0 ? 'Nilai Hafalan' : 'Lihat Nilai'}
                    onTipAction={() =>
                      handleSelectMenu(pendingTahfidzCount > 0 ? 'HAFALAN' : 'NILAI_RAPOR')
                    }
                  />
                </div>
              </div>
            </div>
          )}

          {/* 2. MODUL KELAS & SISWA (BR-16, BR-17, BR-38, BR-42, BR-43) */}
          {activeMenu === 'KELAS_SISWA' && (
            <div>
              <PageHeader
                kicker="MANAJEMEN ROMBONGAN BELAJAR"
                title="Kelas & Data Siswa"
                subtitle="Kelola kelas, buka atau tutup akses aktivasi siswa, impor daftar siswa dari Excel/CSV, serta jaga riwayat kelas lintas tahun ajaran."
                rightAction={
                  !handlers.isReadOnlySemester && (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setImportTargetClassId(activeClasses[0]?.classId || '');
                          setImportPreview([]);
                          setImportErrors([]);
                          setImportModalOpen(true);
                        }}
                        className="clay-btn-soft min-h-[44px] rounded-2xl px-4 text-xs"
                      >
                        Impor Siswa (.xlsx/.csv)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingClass(null);
                          setClsNameInput('');
                          setClsGradeInput('X');
                          setClassModalOpen(true);
                        }}
                        className="clay-btn-emerald min-h-[44px] rounded-2xl px-5 text-xs"
                      >
                        + Tambah Kelas
                      </button>
                    </div>
                  )
                }
              />

              {/* Daftar Kelas & Sakelar Akses Aktivasi (BR-38, EC-26) */}
              <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {activeClasses.map((cls) => {
                  const count = activeStudents.filter(
                    (s) => s.activeClassId === cls.classId && s.status === 'AKTIF'
                  ).length;
                  return (
                    <div
                      key={cls.classId}
                      className="clay-card p-4 sm:p-5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-xs font-extrabold text-[#059669]">
                            Jenjang Kelas {cls.gradeLevel}
                          </p>
                          <h3 className="text-lg font-extrabold text-[#14274e]">{cls.className}</h3>
                          <p className="text-xs font-semibold text-[#14274e]/70 tabular-nums">
                            {count} siswa aktif
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={handlers.isReadOnlySemester}
                          onClick={() => onToggleClassAccess(cls)}
                          className={`min-h-[38px] rounded-full px-3.5 text-xs font-extrabold transition-all active:scale-95 ${
                            cls.accessOpened
                              ? 'clay-btn-emerald'
                              : 'clay-btn-soft'
                          }`}
                        >
                          {cls.accessOpened ? 'Akses Dibuka' : 'Akses Ditutup'}
                        </button>
                      </div>

                      {!handlers.isReadOnlySemester && (
                        <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-[#14274e]/10 pt-2.5 text-xs">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingClass(cls);
                              setClsNameInput(cls.className);
                              setClsGradeInput(cls.gradeLevel);
                              setClassModalOpen(true);
                            }}
                            className="min-h-[38px] font-bold text-[#14274e] hover:underline"
                          >
                            Ganti Nama
                          </button>
                          <span className="text-[#14274e]/30">•</span>
                          <button
                            type="button"
                            onClick={() => handleDeleteClassWithGuard(cls)}
                            className="min-h-[38px] font-bold text-[#dc2626] hover:underline"
                          >
                            Hapus Kelas Kosong
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Filter & Pencarian Siswa */}
              <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:pb-0">
                  <button
                    type="button"
                    onClick={() => setSelectedRosterClassId('ALL')}
                    className={`min-h-[42px] shrink-0 rounded-full px-4 text-xs font-extrabold transition-all active:scale-95 ${
                      selectedRosterClassId === 'ALL'
                        ? 'clay-btn-navy'
                        : 'clay-btn-soft'
                    }`}
                  >
                    Semua Kelas ({activeStudents.length})
                  </button>
                  {activeClasses.map((c) => (
                    <button
                      key={c.classId}
                      type="button"
                      onClick={() => setSelectedRosterClassId(c.classId)}
                      className={`min-h-[42px] shrink-0 rounded-full px-4 text-xs font-extrabold transition-all active:scale-95 ${
                        selectedRosterClassId === c.classId
                          ? 'clay-btn-navy'
                          : 'clay-btn-soft'
                      }`}
                    >
                      {c.className}
                    </button>
                  ))}
                </div>
                <input
                  type="search"
                  value={studentSearch}
                  onChange={(e) => setStudentSearch(e.target.value)}
                  placeholder="Cari nama, NIS, atau NISN..."
                  className="min-h-[44px] w-full rounded-2xl border border-[#e5decb] bg-[#fffdf8] px-4 text-sm font-semibold shadow-[inset_0_2px_4px_rgba(20,39,78,0.05),0_4px_12px_rgba(20,39,78,0.05)] transition-colors duration-100 focus:border-[#059669] focus:ring-4 focus:ring-[#059669]/12 focus:outline-none sm:w-64 sm:text-xs"
                />
              </div>

              {/* Daftar Siswa: Kartu Mobile (<768px) + Tabel Desktop (>=768px) */}
              <motion.div
                key={selectedRosterClassId}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.11, ease: [0.22, 1, 0.36, 1] }}
              >
                  {/* Tampilan Kartu Mobile Tanpa Scroll Horizontal */}
                  <div className="space-y-3 md:hidden">
                    {filteredStudents.length === 0 ? (
                      <div className="clay-card p-6 text-center text-xs font-semibold text-[#14274e]/75">
                        Tidak ada data siswa yang cocok pada filter ini.
                      </div>
                    ) : (
                      filteredStudents.map((stu) => (
                        <div
                          key={stu.studentId}
                          className="clay-card p-4 text-xs"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex min-w-0 items-start gap-2.5">
                              <ProtectedAvatar
                                fileId={stu.photoFileId}
                                name={stu.fullName}
                                sizeClass="h-10 w-10"
                                roundedClass="rounded-xl"
                              />
                              <div className="min-w-0">
                                <p className="text-sm font-extrabold text-[#14274e]">
                                  {stu.fullName}{' '}
                                  <span className="text-[11px] font-semibold text-[#14274e]/65">
                                    ({stu.gender})
                                  </span>
                                </p>
                                <p className="mt-0.5 font-mono text-[11px] text-[#14274e]/75 tabular-nums">
                                  NIS {stu.nis} • NISN {stu.nisn}
                                </p>
                                {stu.contactPhone && (
                                  <p className="mt-0.5 text-[11px] font-medium text-[#14274e]/70 tabular-nums">
                                    Kontak: {stu.contactPhone}
                                  </p>
                                )}
                              </div>
                            </div>
                            <span className="shrink-0 text-[11px] font-extrabold text-[#059669]">
                              {stu.activeClassName || '–'}
                            </span>
                          </div>

                          <div className="clay-inset mt-2.5 px-3 py-2 text-[11px]">
                            <p className="font-bold text-[#14274e]">
                              {stu.status} • {stu.isActivated ? 'Sudah Aktivasi' : 'Belum Aktivasi'}
                            </p>
                            {stu.isActivated && stu.googleEmail && (
                              <p className="mt-0.5 truncate font-medium text-[#047857]">
                                {stu.googleEmail}
                              </p>
                            )}
                          </div>

                          <div className="mt-3 grid grid-cols-1 gap-2 min-[380px]:grid-cols-2">
                            <button
                              type="button"
                              onClick={() => {
                                setHistoryModalStudent(stu);
                                setMoveClassId(stu.activeClassId || activeClasses[0]?.classId || '');
                              }}
                              className="clay-btn-soft min-h-[44px] rounded-xl px-3"
                            >
                              Riwayat &amp; Kelas
                            </button>
                            {!handlers.isReadOnlySemester && (stu.isActivated || stu.studentUid || stu.googleEmail) && (
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateStudentStatusOrClass(
                                    { ...stu, isActivated: false, studentUid: '', googleEmail: '' },
                                    undefined,
                                    'RESET_ACTIVATION'
                                  )
                                }
                                className="clay-btn-soft min-h-[44px] rounded-xl px-3"
                              >
                                Reset Aktivasi
                              </button>
                            )}
                            {!handlers.isReadOnlySemester && stu.status === 'AKTIF' ? (
                              <button
                                type="button"
                                onClick={() => {
                                  const purgeIso = new Date(
                                    Date.now() + 30 * 24 * 60 * 60 * 1000
                                  ).toISOString();
                                  setStatusConfirmTarget({
                                    student: stu,
                                    nextStatus: 'PINDAH',
                                    purgeAfterIso: purgeIso,
                                  });
                                }}
                                className="min-h-[44px] rounded-xl bg-[#ffb4a8]/70 px-3 font-bold text-[#14274e] active:scale-[0.98]"
                              >
                                Pindah / Lulus
                              </button>
                            ) : (
                              !handlers.isReadOnlySemester && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onUpdateStudentStatusOrClass(
                                      { ...stu, status: 'AKTIF', purgeAfterIso: '' },
                                      undefined,
                                      'REACTIVATE'
                                    )
                                  }
                                  className="clay-btn-emerald min-h-[44px] rounded-xl px-3"
                                >
                                  Aktifkan Lagi
                                </button>
                              )
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  {/* Tabel Daftar Siswa Desktop & Tablet */}
                  <div className="clay-card hidden overflow-x-auto md:block">
                    <table className="w-full min-w-[760px] border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#14274e]/10 bg-[#faf5e6]">
                          <th className="px-4 py-3.5 font-extrabold">Nama Siswa</th>
                          <th className="px-3 py-3.5 font-extrabold">NIS / NISN</th>
                          <th className="px-3 py-3.5 font-extrabold">Kelas Aktif</th>
                          <th className="px-3 py-3.5 font-extrabold">Status Akun</th>
                          <th className="px-4 py-3.5 text-right font-extrabold">Kelola &amp; Riwayat</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#14274e]/10">
                        {filteredStudents.map((stu) => (
                          <tr key={stu.studentId} className="hover:bg-[#f4efdf]/45">
                            <td className="px-4 py-3 font-bold text-[#14274e]">
                              <div className="flex items-center gap-2.5">
                                <ProtectedAvatar
                                  fileId={stu.photoFileId}
                                  name={stu.fullName}
                                  sizeClass="h-9 w-9"
                                  roundedClass="rounded-xl"
                                />
                                <div className="min-w-0">
                                  <p className="truncate font-bold text-[#14274e]">
                                    {stu.fullName}{' '}
                                    <span className="text-[11px] font-normal text-[#14274e]/65">
                                      ({stu.gender})
                                    </span>
                                  </p>
                                  {stu.contactPhone && (
                                    <p className="truncate text-[11px] font-medium text-[#14274e]/65 tabular-nums">
                                      {stu.contactPhone}
                                    </p>
                                  )}
                                </div>
                              </div>
                            </td>
                            <td className="px-3 py-3 font-mono tabular-nums">
                              {stu.nis} / {stu.nisn}
                            </td>
                            <td className="px-3 py-3 font-bold">{stu.activeClassName || '–'}</td>
                            <td className="px-3 py-3">
                              <span className="font-bold text-[#14274e]">{stu.status}</span>
                              <span className="ml-1.5 text-[#14274e]/70">
                                • {stu.isActivated ? 'Sudah Aktivasi' : 'Belum Aktivasi'}
                              </span>
                              {stu.isActivated && stu.googleEmail && (
                                <p className="mt-0.5 text-[11px] font-medium text-[#047857]">
                                  {stu.googleEmail}
                                </p>
                              )}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="inline-flex flex-wrap justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setHistoryModalStudent(stu);
                                    setMoveClassId(stu.activeClassId || activeClasses[0]?.classId || '');
                                  }}
                                  className="clay-btn-soft min-h-[36px] rounded-full px-3"
                                >
                                  Riwayat &amp; Kelas
                                </button>
                                {!handlers.isReadOnlySemester && (stu.isActivated || stu.studentUid || stu.googleEmail) && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onUpdateStudentStatusOrClass(
                                        { ...stu, isActivated: false, studentUid: '', googleEmail: '' },
                                        undefined,
                                        'RESET_ACTIVATION'
                                      )
                                    }
                                    className="clay-btn-soft min-h-[36px] rounded-full px-3"
                                  >
                                    Reset Aktivasi
                                  </button>
                                )}
                                {!handlers.isReadOnlySemester && stu.status === 'AKTIF' ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const purgeIso = new Date(
                                        Date.now() + 30 * 24 * 60 * 60 * 1000
                                      ).toISOString();
                                      setStatusConfirmTarget({
                                        student: stu,
                                        nextStatus: 'PINDAH',
                                        purgeAfterIso: purgeIso,
                                      });
                                    }}
                                    className="min-h-[36px] rounded-full bg-[#ffb4a8]/70 px-3 font-bold text-[#14274e]"
                                  >
                                    Pindah / Lulus
                                  </button>
                                ) : (
                                  !handlers.isReadOnlySemester && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onUpdateStudentStatusOrClass(
                                          { ...stu, status: 'AKTIF', purgeAfterIso: '' },
                                          undefined,
                                          'REACTIVATE'
                                        )
                                      }
                                      className="clay-btn-emerald min-h-[36px] rounded-full px-3"
                                    >
                                      Aktifkan Lagi
                                    </button>
                                  )
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </motion.div>
            </div>
          )}

          {activeMenu === 'PRESENSI' && (
            <AttendanceWorkspace
              session={session}
              activeSemesterId={data.activeSemesterId}
              classes={activeClasses}
              students={activeStudents}
              chapters={data.chapters}
              schedules={data.schedules}
              attendanceSessions={attendanceSessions}
              attendanceEntries={attendanceEntries}
              isReadOnly={handlers.isReadOnlySemester}
              onSaveAttendanceSession={async (sessionRecord, entries) => {
                if (onSaveAttendanceSession) {
                  await onSaveAttendanceSession(sessionRecord, entries);
                }
              }}
              onDeleteAttendanceSession={async (sessionRecord, entryIds) => {
                if (onDeleteAttendanceSession) {
                  await onDeleteAttendanceSession(sessionRecord, entryIds);
                }
              }}
              onNotify={handlers.onNotify}
            />
          )}
          {activeMenu === 'MATERI' && <MaterialsModule data={data} handlers={handlers} />}
          {activeMenu === 'TUGAS_UH' && (
            <AssessmentsModule
              data={data}
              handlers={handlers}
              focusTarget={focusAssessment}
              onFocusHandled={() => setFocusAssessment(null)}
            />
          )}
          {activeMenu === 'HAFALAN' && (
            <TeacherTahfidzWorkspace
              session={session}
              activeSemesterId={data.activeSemesterId}
              targets={tahfidzTargets}
              submissions={tahfidzSubmissions}
              classes={activeClasses}
              students={activeStudents}
              isReadOnly={handlers.isReadOnlySemester}
              onSaveTarget={onSaveTahfidzTarget}
              onDeleteTarget={onDeleteTahfidzTarget}
              onGradeSubmission={onGradeTahfidzSubmission}
              onNotify={handlers.onNotify}
            />
          )}
          {activeMenu === 'NILAI_RAPOR' && <GradesModule data={data} handlers={handlers} />}
          {activeMenu === 'KEGIATAN_SITUASIONAL' && (
            <SeasonalWorkspace
              session={session}
              activeSemesterId={data.activeSemesterId}
              programs={seasonalPrograms}
              journals={seasonalJournals}
              reports={seasonalReports}
              classes={activeClasses}
              students={activeStudents}
              isReadOnly={handlers.isReadOnlySemester}
              onSaveProgram={onSaveSeasonalProgram}
              onDeleteProgram={onDeleteSeasonalProgram}
              onReviewReport={onReviewSeasonalReport}
              onNotify={handlers.onNotify}
            />
          )}
          {activeMenu === 'CHAT' && (
            <ChatWorkspace
              session={session}
              activeSemesterId={data.activeSemesterId}
              classes={activeClasses}
              students={activeStudents}
              chatRooms={chatRooms}
              teacherPublicProfile={activeTeacherPublicProfile}
              simulationMessagesByRoom={simulationMessagesByRoom}
              onSendMessage={async (room, body) => {
                if (onSendChatMessage) await onSendChatMessage(room, body);
              }}
              onMarkRoomRead={async (roomId) => {
                if (onMarkChatRoomRead) await onMarkChatRoomRead(roomId);
              }}
              onToggleRoomLock={onToggleChatRoomLock}
            />
          )}
          {activeMenu === 'SEMESTER_JADWAL' && (
            <SemesterAndScheduleModule
              data={data}
              handlers={handlers}
              extraBackupCollections={extraBackupCollections}
            />
          )}
          {activeMenu === 'PENGATURAN' && (
            <SettingsDriveBackupModule
              data={data}
              handlers={handlers}
              session={session}
              extraBackupCollections={extraBackupCollections}
              onRestoreBackupWorkspace={onRestoreBackupWorkspace}
            />
          )}
          {activeMenu === 'PROFIL' && (
            <TeacherProfileView
              session={session}
              teacher={activeTeacherRecord}
              activeClasses={activeClasses}
              students={activeStudents}
              onSaveProfile={async (profile, uploadedFile) => {
                if (handlers.onUpdateFullTeacherProfile) {
                  await handlers.onUpdateFullTeacherProfile(profile, uploadedFile);
                } else if (handlers.onUpdateOwnProfileName) {
                  await handlers.onUpdateOwnProfileName(profile.fullName);
                }
              }}
              onSyncGoogleName={handlers.onSyncGoogleProfileName}
              onNotify={handlers.onNotify}
              onNavigateToClasses={() => handleSelectMenu('KELAS_SISWA')}
            />
          )}
          {activeMenu === 'SAMPAH' && <TrashModule data={data} handlers={handlers} />}
          {activeMenu === 'AUDIT' && <AuditLogModule data={data} />}
          </motion.div>
          </div>
        </main>
      </div>

      {/* Navigasi Bawah Bergaya iPhone (Floating Glass Dock + Safe-Area) */}
      <IosMobileTabBar
        ariaLabel="Navigasi Bawah Guru"
        layoutId="teacher-ios-active-pill"
        activeId={
          activeMenu === 'PROFIL'
            ? ''
            : mobileDrawerOpen ||
                activeMenu === 'PRESENSI' ||
                activeMenu === 'MATERI' ||
                activeMenu === 'HAFALAN' ||
                activeMenu === 'KEGIATAN_SITUASIONAL' ||
                activeMenu === 'SEMESTER_JADWAL' ||
                activeMenu === 'PENGATURAN' ||
                activeMenu === 'SAMPAH' ||
                activeMenu === 'AUDIT' ||
                activeMenu === 'KELAS_SISWA'
              ? 'LAINNYA'
              : activeMenu
        }
        onSelect={(id) => {
          if (id === 'LAINNYA') {
            setMobileDrawerOpen(true);
          } else {
            handleSelectMenu(id as TeacherMenuId);
          }
        }}
        items={[
          { id: 'DASBOR', label: 'Dasbor', icon: 'dasbor' },
          { id: 'TUGAS_UH', label: 'Tugas', icon: 'tugas' },
          { id: 'NILAI_RAPOR', label: 'Nilai', icon: 'nilai' },
          {
            id: 'CHAT',
            label: 'Chat',
            icon: 'chat',
            badgeCount: chatUnreadTotal,
          },
          { id: 'LAINNYA', label: 'Lainnya', icon: 'lainnya' },
        ]}
      />

      {/* Laci Menu Lainnya Mobile (Hanya Menu yang Belum Ada di Navigasi Bawah) */}
      <ThemedModal
        open={mobileDrawerOpen}
        title="Menu Tambahan Guru PAI"
        onClose={() => setMobileDrawerOpen(false)}
        maxWidthClass="max-w-sm"
      >
        <div className="space-y-2">
          {[
            { id: 'PRESENSI' as const, label: 'Presensi & Jurnal KBM', icon: 'presensi' },
            { id: 'HAFALAN' as const, label: "Setoran Hafalan Qur'an (Per Jenjang)", icon: 'hafalan' },
            { id: 'KEGIATAN_SITUASIONAL' as const, label: 'Kegiatan Situasional (Non-Rapor)', icon: 'kegiatan' },
            { id: 'KELAS_SISWA' as const, label: 'Kelas & Siswa', icon: 'siswa' },
            { id: 'MATERI' as const, label: 'Bab & Bahan Ajar', icon: 'materi' },
            { id: 'SEMESTER_JADWAL' as const, label: 'Semester & Jadwal', icon: 'jadwal' },
            { id: 'PENGATURAN' as const, label: 'Pengaturan & Google Drive', icon: 'pengaturan' },
            { id: 'SAMPAH' as const, label: 'Tempat Sampah', icon: 'sampah' },
            { id: 'AUDIT' as const, label: 'Riwayat Aktivitas', icon: 'audit' },
          ].map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => handleSelectMenu(m.id)}
              className={`flex min-h-[46px] w-full items-center gap-3 rounded-2xl px-3.5 text-left text-xs font-extrabold transition-all active:scale-[0.98] ${
                activeMenu === m.id
                  ? 'clay-btn-emerald'
                  : 'clay-inset text-[#14274e]'
              }`}
            >
              <NavIcon name={m.icon} active={activeMenu === m.id} className="h-4 w-4 shrink-0 text-current" />
              <span>{m.label}</span>
            </button>
          ))}
          <div className="space-y-2 border-t border-[#14274e]/15 pt-2">
            <PWAInstallButton
              variant="menuItem"
              onAfterAction={() => setMobileDrawerOpen(false)}
            />
            {session.role === 'OWNER' && onStartStudentPreview && (
              <button
                type="button"
                onClick={() => {
                  setMobileDrawerOpen(false);
                  setPreviewModalOpen(true);
                }}
                className="clay-btn-emerald flex min-h-[44px] w-full items-center gap-3 rounded-2xl px-3.5 text-left text-xs"
              >
                <span>Uji Tampilan &amp; Aktivitas Siswa</span>
              </button>
            )}
            {hasTeacherPasswordProvider && (
              <button
                type="button"
                onClick={() => {
                  setMobileDrawerOpen(false);
                  setChangePassOpen(true);
                }}
                className="flex min-h-[44px] w-full items-center gap-3 rounded-xl border border-[#14274e]/25 px-3.5 text-left text-xs font-bold text-[#14274e] hover:bg-black/5"
              >
                <span className="text-sm">🔑</span>
                <span>Ganti Kata Sandi Guru</span>
              </button>
            )}
          </div>
        </div>
      </ThemedModal>

      {/* Modal Tambah / Ubah Kelas */}
      <ThemedModal
        open={classModalOpen}
        title={editingClass ? 'Ganti Nama Kelas' : 'Tambah Kelas Baru'}
        onClose={() => setClassModalOpen(false)}
        maxWidthClass="max-w-md"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!clsNameInput.trim()) return;
            const ayId = activeSemester?.academicYearId || data.academicYears[0]?.academicYearId || 'ay_2026_2027';
            const cls: SchoolClassRecord = {
              classId: editingClass?.classId || `cls_${Date.now()}`,
              academicYearId: ayId,
              semesterId: data.activeSemesterId,
              teacherUid: handlers.teacherUid,
              gradeLevel: clsGradeInput,
              className: clsNameInput.trim(),
              isActive: true,
              accessOpened: editingClass?.accessOpened ?? false,
              activeStudentCount: editingClass?.activeStudentCount ?? 0,
            };
            await onSaveClass(cls);
            setClassModalOpen(false);
          }}
          className="space-y-3.5"
        >
          <ThemedSelectButton
            label="Jenjang Kelas"
            value={clsGradeInput}
            options={[
              { value: 'X', label: 'Kelas X' },
              { value: 'XI', label: 'Kelas XI' },
              { value: 'XII', label: 'Kelas XII' },
            ]}
            onChange={(v) => setClsGradeInput(v as GradeLevel)}
          />
          <div>
            <label className="mb-1 block text-xs font-bold text-[#14274e]">Nama Kelas</label>
            <input
              type="text"
              required
              value={clsNameInput}
              onChange={(e) => setClsNameInput(e.target.value)}
              placeholder="Contoh: X-E-1 atau XI-F-M2-1"
              className="min-h-[44px] w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 px-4 text-sm font-bold transition-colors duration-100 focus:border-[#059669] focus:bg-white focus:ring-4 focus:ring-[#059669]/12 focus:outline-none"
            />
          </div>
          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => setClassModalOpen(false)}
              className="min-h-[44px] w-full rounded-2xl bg-[#14274e]/[0.07] px-4 text-xs font-bold text-[#14274e] transition-colors duration-100 hover:bg-[#14274e]/12 active:scale-[0.97] sm:w-auto"
            >
              Batal
            </button>
            <button
              type="submit"
              className="min-h-[44px] w-full rounded-2xl bg-[#059669] px-5 text-xs font-extrabold text-white shadow-[0_6px_16px_rgba(5,150,105,0.22)] transition-colors duration-100 hover:bg-[#047857] active:scale-[0.97] sm:w-auto"
            >
              Simpan Kelas
            </button>
          </div>
        </form>
      </ThemedModal>

      {/* Modal Impor Siswa Excel / CSV / Tempel (BR-43, EC-13, EC-22, EC-23) */}
      <ThemedModal
        open={importModalOpen}
        title="Impor Daftar Siswa (.xlsx / .csv / Tempel)"
        onClose={() => setImportModalOpen(false)}
        maxWidthClass="max-w-xl"
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-[#14274e]/80">
              NISN 9 digit dari Excel otomatis dilengkapi nol di depan menjadi 10 digit standar nasional.
            </p>
            <button
              type="button"
              onClick={handleDownloadSampleCsv}
              className="min-h-[40px] rounded-full border border-[#14274e]/30 bg-[#f4efdf] px-4 py-1.5 text-xs font-bold text-[#14274e]"
            >
              Unduh Contoh Berkas CSV
            </button>
          </div>

          <ThemedSelectButton
            label="Kelas Tujuan"
            value={importTargetClassId}
            options={activeClasses.map((c) => ({
              value: c.classId,
              label: `${c.className} (Jenjang ${c.gradeLevel})`,
            }))}
            onChange={setImportTargetClassId}
          />

          <div>
            <label className="mb-1 block text-xs font-bold text-[#14274e]">
              Cara 1: Pilih Berkas Excel (.xlsx / .xls) atau CSV
            </label>
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleStudentFileUpload(f);
              }}
              className="block w-full text-xs"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-[#14274e]">
              Cara 2: Atau Tempel Baris Data (Format: NIS, NISN, Nama Lengkap, L/P)
            </label>
            <textarea
              rows={3}
              value={pasteRosterText}
              onChange={(e) => setPasteRosterText(e.target.value)}
              placeholder="261010, 0091827390, Fathurrahman Al-Ghifari, L"
              className="w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 p-3 font-mono text-xs transition-colors duration-100 focus:border-[#059669] focus:bg-white focus:ring-4 focus:ring-[#059669]/12 focus:outline-none"
            />
            <button
              type="button"
              onClick={handleParsePastedRoster}
              className="mt-2 min-h-[40px] rounded-2xl border border-[#14274e]/15 bg-white px-4 py-1.5 text-xs font-bold transition-colors duration-100 hover:bg-[#f4efdf] active:scale-95"
            >
              Periksa Teks Tempelan
            </button>
          </div>

          {importPreview.length > 0 && (
            <div className="rounded-2xl bg-[#f4efdf]/80 p-3 text-xs">
              <p className="font-extrabold text-[#047857]">
                Siap diimpor: {importPreview.length} siswa valid
              </p>
              <ul className="mt-1 max-h-32 space-y-1 overflow-y-auto font-mono text-[11px]">
                {importPreview.map((r) => (
                  <li key={r.nis}>
                    {r.nis} • {r.nisn} • {r.fullName} ({r.gender})
                  </li>
                ))}
              </ul>
            </div>
          )}

          {importErrors.length > 0 && (
            <div className="rounded-2xl bg-[#ffb4a8]/40 p-3 text-xs text-[#14274e]">
              <p className="font-bold">Baris perlu diperbaiki:</p>
              <ul className="mt-1 list-disc pl-4">
                {importErrors.slice(0, 5).map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => setImportModalOpen(false)}
              className="min-h-[44px] w-full rounded-2xl bg-[#14274e]/[0.07] px-4 text-xs font-bold text-[#14274e] transition-colors duration-100 hover:bg-[#14274e]/12 active:scale-[0.97] sm:w-auto"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={importPreview.length === 0 || !importTargetClassId}
              onClick={handleConfirmStudentImport}
              className="min-h-[44px] w-full rounded-2xl bg-[#059669] px-5 text-xs font-extrabold text-white shadow-[0_6px_16px_rgba(5,150,105,0.22)] transition-colors duration-100 hover:bg-[#047857] active:scale-[0.97] disabled:opacity-40 sm:w-auto"
            >
              Simpan {importPreview.length} Siswa
            </button>
          </div>
        </div>
      </ThemedModal>

      {/* Modal Riwayat Kelas Lintas Tahun Ajaran & Pindah Kelas (Super Prompt 5.1 & BR-17) */}
      <ThemedModal
        open={Boolean(historyModalStudent)}
        title={`Riwayat Kelas & Semester — ${historyModalStudent?.fullName || ''}`}
        onClose={() => setHistoryModalStudent(null)}
        maxWidthClass="max-w-lg"
      >
        {historyModalStudent && (
          <div className="space-y-4">
            <div className="flex items-center gap-3 rounded-2xl border border-[#14274e]/10 bg-[#f4efdf]/55 p-3">
              <ProtectedAvatar
                fileId={historyModalStudent.photoFileId}
                name={historyModalStudent.fullName}
                sizeClass="h-12 w-12"
                roundedClass="rounded-2xl"
              />
              <div className="min-w-0">
                <p className="truncate text-sm font-extrabold text-[#14274e]">
                  {historyModalStudent.fullName}
                </p>
                <p className="font-mono text-[11px] text-[#14274e]/75 tabular-nums">
                  NIS {historyModalStudent.nis} · NISN {historyModalStudent.nisn}
                </p>
                {historyModalStudent.contactPhone && (
                  <p className="text-[11px] font-semibold text-[#047857] tabular-nums">
                    Kontak: {historyModalStudent.contactPhone}
                  </p>
                )}
              </div>
            </div>
            <div>
              <p className="text-xs font-extrabold text-[#14274e]">
                Riwayat Penempatan Kelas
              </p>
              <div className="mt-2 divide-y divide-[#14274e]/15 rounded-xl border border-[#14274e]/20">
                {data.enrollments
                  .filter((e) => e.studentId === historyModalStudent.studentId)
                  .map((enr) => {
                    const sem = data.semesters.find((s) => s.semesterId === enr.semesterId);
                    return (
                      <div
                        key={enr.enrollmentId}
                        className="flex items-center justify-between p-3 text-xs"
                      >
                        <div>
                          <p className="font-bold text-[#14274e]">
                            Kelas {enr.className} (Jenjang {enr.gradeLevel})
                          </p>
                          <p className="text-[#14274e]/70">
                            Tahun Ajaran {sem?.academicYearLabel || enr.academicYearId} • {sem?.term || ''} •{' '}
                            {enr.status === 'ACTIVE' ? 'Aktif' : enr.status}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onToggleEnrollmentVisibility(enr)}
                          className={`min-h-[38px] shrink-0 rounded-full px-3.5 py-1 text-[11px] font-bold ${
                            enr.visibilityToStudent
                              ? 'bg-[#059669]/15 text-[#047857]'
                              : 'bg-[#14274e]/10 text-[#14274e]'
                          }`}
                        >
                          {enr.visibilityToStudent ? 'Tampil di Siswa' : 'Disembunyikan'}
                        </button>
                      </div>
                    );
                  })}
              </div>
            </div>

            {!handlers.isReadOnlySemester && (
              <div className="border-t border-[#14274e]/15 pt-3">
                <ThemedSelectButton
                  label="Pindahkan / Naikkan ke Kelas Semester Aktif (Tanpa Menghapus Riwayat Lama)"
                  value={moveClassId}
                  options={activeClasses.map((c) => ({
                    value: c.classId,
                    label: `${c.className} (Jenjang ${c.gradeLevel})`,
                  }))}
                  onChange={setMoveClassId}
                />
                <button
                  type="button"
                  onClick={async () => {
                    const target = activeClasses.find((c) => c.classId === moveClassId);
                    if (!target) return;
                    const updatedStudent: StudentRecord = {
                      ...historyModalStudent,
                      activeClassId: target.classId,
                      activeClassName: target.className,
                      activeGradeLevel: target.gradeLevel,
                    };
                    const newEnr: ClassEnrollmentRecord = {
                      enrollmentId: `${data.activeSemesterId}_${historyModalStudent.studentId}`,
                      studentId: historyModalStudent.studentId,
                      studentUid: historyModalStudent.studentUid || '',
                      teacherUid: handlers.teacherUid,
                      classId: target.classId,
                      className: target.className,
                      academicYearId: target.academicYearId,
                      semesterId: data.activeSemesterId,
                      gradeLevel: target.gradeLevel,
                      status: 'ACTIVE',
                      startDateIso: new Date().toISOString(),
                      visibilityToStudent: true,
                    };
                    await onUpdateStudentStatusOrClass(updatedStudent, newEnr);
                    setHistoryModalStudent(null);
                  }}
                  className="mt-3 min-h-[44px] w-full rounded-full bg-[#14274e] text-xs font-extrabold text-[#f4efdf]"
                >
                  Simpan Penempatan Kelas Semester Ini
                </button>
              </div>
            )}
          </div>
        )}
      </ThemedModal>

      {/* Dialog Konfirmasi Status Pindah / Lulus (BR-16, BR-28) */}
      <ConfirmDialog
        open={Boolean(statusConfirmTarget)}
        title="Konfirmasi Nonaktifkan Akun Siswa (Pindah / Lulus)"
        description={
          statusConfirmTarget
            ? `Akun ${statusConfirmTarget.student.fullName} (NIS ${statusConfirmTarget.student.nis}) akan langsung dinonaktifkan dan sesi login dicabut seketika. Berkas tugas siswa nonaktif dijadwalkan dibersihkan permanen pada: ${formatWibDateTime(statusConfirmTarget.purgeAfterIso, false)}.`
            : ''
        }
        confirmLabel="Nonaktifkan & Cabut Sesi"
        danger
        onCancel={() => setStatusConfirmTarget(null)}
        onConfirm={async () => {
          if (!statusConfirmTarget) return;
          await onUpdateStudentStatusOrClass(
            {
              ...statusConfirmTarget.student,
              status: statusConfirmTarget.nextStatus,
              purgeAfterIso: statusConfirmTarget.purgeAfterIso,
            },
            undefined,
            'DEACTIVATE_PINDAH_LULUS'
          );
          setStatusConfirmTarget(null);
        }}
      />

      {/* Modal Uji Tampilan & Aktivitas Siswa (Khusus Guru Admin / OWNER) */}
      {session.role === 'OWNER' && onStartStudentPreview && (
        <ThemedModal
          open={previewModalOpen}
          title="Uji Tampilan & Aktivitas Siswa (Khusus Admin)"
          onClose={() => setPreviewModalOpen(false)}
          maxWidthClass="max-w-lg"
        >
          <p className="text-xs leading-relaxed text-[#14274e]/80 text-justify">
            Uji tampilan materi, pengumpulan tugas, ulangan harian, perbaikan nilai, serta perhitungan rapor langsung dari sudut pandang siswa sebelum dipublikasikan. Mode uji coba ini bersifat sementara dan tidak mengubah data siswa sungguhan.
          </p>

          {/* Bagian 1: Uji Data Kelas Guru Saat Ini */}
          <div className="mt-4 rounded-[20px] border border-[#14274e]/10 bg-[#f4efdf]/65 p-4">
            <h3 className="text-xs font-extrabold text-[#14274e]">
              1. Uji pada Data Kelas Anda Saat Ini
            </h3>

            <div className="mt-3 space-y-2.5">
              <ThemedSelectButton
                label="Profil Siswa Pratinjau"
                value={previewStudentId}
                options={[
                  { value: '__VIRTUAL__', label: 'Siswa Penguji Virtual (Semua Aktivitas Dibuka)' },
                  ...activeStudents
                    .filter((s) => s.status === 'AKTIF')
                    .map((s) => ({
                      value: s.studentId,
                      label: `${s.fullName} — Kelas ${s.activeClassName || s.activeGradeLevel} (NIS ${s.nis})`,
                    })),
                ]}
                onChange={setPreviewStudentId}
              />

              {previewStudentId === '__VIRTUAL__' && (
                <ThemedSelectButton
                  label="Jenjang Materi & Penilaian yang Diuji"
                  value={previewGradeLevel}
                  options={[
                    { value: 'X', label: 'Kelas X' },
                    { value: 'XI', label: 'Kelas XI' },
                    { value: 'XII', label: 'Kelas XII' },
                  ]}
                  onChange={(val) => setPreviewGradeLevel(val as GradeLevel)}
                />
              )}

              <label className="flex cursor-pointer items-start gap-2.5 pt-1 text-xs font-semibold text-[#14274e]">
                <input
                  type="checkbox"
                  checked={previewIncludeDrafts}
                  onChange={(e) => setPreviewIncludeDrafts(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#059669]"
                />
                <span>
                  Sertakan materi, tugas, &amp; ulangan berstatus <strong>Draf</strong> (belum dipublikasi ke siswa sungguhan)
                </span>
              </label>

              <button
                type="button"
                onClick={async () => {
                  setPreviewModalOpen(false);
                  await onStartStudentPreview({
                    mode: 'LIVE_SANDBOX',
                    studentId: previewStudentId === '__VIRTUAL__' ? undefined : previewStudentId,
                    gradeLevel: previewGradeLevel,
                    includeDrafts: previewIncludeDrafts,
                  });
                }}
                className="mt-1 min-h-[44px] w-full rounded-2xl bg-[#059669] px-5 text-xs font-extrabold text-white shadow-[0_6px_16px_rgba(5,150,105,0.22)] transition-colors duration-100 hover:bg-[#047857] active:scale-[0.97]"
              >
                Buka Pratinjau Kelas Saya
              </button>
            </div>
          </div>

          {/* Bagian 2: Akun Contoh Bawaan */}
          <div className="mt-4 space-y-2">
            <h3 className="text-xs font-extrabold text-[#14274e]">
              2. Atau Pilih Skenario Contoh Bawaan
            </h3>

            <button
              type="button"
              onClick={async () => {
                setPreviewModalOpen(false);
                await onStartStudentPreview({
                  mode: 'SEED_SCENARIO',
                  seedPersona: 'stu_1001',
                });
              }}
              className="flex w-full flex-col rounded-2xl border border-[#14274e]/12 bg-white p-3.5 text-left shadow-[0_2px_10px_rgba(20,39,78,0.04)] transition-colors duration-100 hover:bg-[#f4efdf] active:scale-[0.99]"
            >
              <span className="text-xs font-extrabold text-[#14274e]">
                Ahmad Fauzan — Siswa Kelas X-E-1
              </span>
              <span className="mt-0.5 text-[11px] text-[#14274e]/75 tabular-nums">
                Tugas selesai, nilai di atas batas ketuntasan, &amp; estimasi rapor aman.
              </span>
            </button>

            <button
              type="button"
              onClick={async () => {
                setPreviewModalOpen(false);
                await onStartStudentPreview({
                  mode: 'SEED_SCENARIO',
                  seedPersona: 'stu_1002',
                });
              }}
              className="flex w-full flex-col rounded-2xl border border-[#14274e]/12 bg-white p-3.5 text-left shadow-[0_2px_10px_rgba(20,39,78,0.04)] transition-colors duration-100 hover:bg-[#f4efdf] active:scale-[0.99]"
            >
              <span className="text-xs font-extrabold text-[#14274e]">
                Siti Aisyah — Siswa Kelas X-E-1 (Skenario Remedial)
              </span>
              <span className="mt-0.5 text-[11px] text-[#14274e]/75 tabular-nums">
                Ulangan Harian di bawah batas tuntas sehingga fitur perbaikan nilai otomatis terbuka.
              </span>
            </button>

            <button
              type="button"
              onClick={async () => {
                setPreviewModalOpen(false);
                await onStartStudentPreview({
                  mode: 'SEED_SCENARIO',
                  seedPersona: 'stu_1101',
                });
              }}
              className="flex w-full flex-col rounded-2xl border border-[#14274e]/12 bg-white p-3.5 text-left shadow-[0_2px_10px_rgba(20,39,78,0.04)] transition-colors duration-100 hover:bg-[#f4efdf] active:scale-[0.99]"
            >
              <span className="text-xs font-extrabold text-[#14274e]">
                Nabila Khairunnisa — Siswa Kelas XI-F-M2-1 (Lintas Tahun)
              </span>
              <span className="mt-0.5 text-[11px] text-[#14274e]/75 tabular-nums">
                Riwayat semester kelas X sebelumnya masih tersimpan sebagai arsip baca.
              </span>
            </button>
          </div>
        </ThemedModal>
      )}

      {/* Modal Ganti Kata Sandi Guru Minimal 8 Karakter (BR-49) */}
      <ChangePasswordModal
        open={changePassOpen}
        minLength={8}
        onClose={() => setChangePassOpen(false)}
        onSubmitPassword={onChangeTeacherPassword}
      />

      {/* Konfirmasi Keluar (BR-48) */}
      <ConfirmDialog
        open={logoutConfirmOpen}
        title="Keluar dari Ruang Kerja Guru?"
        description="Pastikan seluruh perubahan materi atau penilaian telah tersimpan sebelum mengakhiri sesi."
        confirmLabel="Ya, Keluar"
        onCancel={() => setLogoutConfirmOpen(false)}
        onConfirm={onLogout}
      />
    </div>
    </MotionConfig>
  );
}
