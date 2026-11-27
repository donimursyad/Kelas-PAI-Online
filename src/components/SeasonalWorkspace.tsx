import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Calendar,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Plus,
  Sparkles,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { auth } from '../lib/firebase';
import {
  compressImageIfNeeded,
  formatWibDateTime,
  neutralizeSpreadsheetFormula,
  sortSchoolClasses,
  sortStudentsAlphabetically,
} from '../lib/gradingEngine';
import { openProtectedFile, uploadFileToBackendOrDrive } from '../lib/driveUploadClient';
import type {
  ActiveSession,
  GradeLevel,
  SchoolClassRecord,
  SeasonalJournalEntryRecord,
  SeasonalPresetType,
  SeasonalProgramRecord,
  SeasonalReportReviewStatus,
  SeasonalReportSubmissionRecord,
  StoredFileRecord,
  StudentRecord,
} from '../types/domain';
import { ConfirmDialog, PageHeader, ThemedModal } from './SharedUI';

type SeasonalSubTab = 'JURNAL' | 'LAPORAN' | 'REKAP';

export const SEASONAL_PRESETS: Record<
  SeasonalPresetType,
  {
    label: string;
    title: string;
    subtitle: string;
    checklistItems: string[];
    reportPrompts: string[];
  }
> = {
  RAMADHAN: {
    label: 'Kegiatan Ramadhan',
    title: 'Kegiatan Ramadhan 1448 H',
    subtitle: 'Jurnal ibadah harian & laporan pembinaan karakter selama Ramadhan.',
    checklistItems: [
      'Shalat Fardhu 5 Waktu',
      'Puasa Ramadhan Penuh',
      'Shalat Tarawih & Witir',
      "Tadarus Al-Qur'an",
      'Infaq / Sedekah / Amal Baik',
      'Mengikuti Kajian / Kultum',
    ],
    reportPrompts: [
      'Laporan Ringkasan Kultum / Ceramah',
      'Laporan Tadarus / Setoran Hafalan',
      'Dokumentasi Kegiatan Sosial / Pesantren Kilat',
    ],
  },
  PESANTREN_KILAT: {
    label: 'Pesantren Kilat',
    title: 'Pesantren Kilat Sekolah',
    subtitle: 'Catatan kehadiran, praktik ibadah, dan laporan resume materi pesantren kilat.',
    checklistItems: [
      'Mengikuti Sesi Pembukaan & Tadarus',
      'Shalat Dhuha Berjamaah',
      'Shalat Dzuhur Berjamaah',
      'Mencatat Materi Pembinaan Akhlak',
    ],
    reportPrompts: [
      'Resume Materi Pesantren Kilat',
      'Dokumentasi Praktik Ibadah / Kelompok',
    ],
  },
  PHBI: {
    label: 'Peringatan Hari Besar Islam',
    title: 'Peringatan Hari Besar Islam (PHBI)',
    subtitle: 'Partisipasi dan laporan hikmah kegiatan PHBI sekolah.',
    checklistItems: [
      'Hadir Tepat Waktu pada Kegiatan PHBI',
      'Mengikuti Pembacaan Shalawat & Tilawah',
      'Mencatat Poin Hikmah Tausiyah',
    ],
    reportPrompts: [
      'Laporan Hikmah & Refleksi PHBI',
      'Foto / Dokumentasi Kepanitiaan atau Peserta',
    ],
  },
  CUSTOM: {
    label: 'Program Khusus',
    title: 'Kegiatan Pembinaan Karakter PAI',
    subtitle: 'Kegiatan pembinaan karakter dan praktik ibadah bersama Guru PAI.',
    checklistItems: [
      'Shalat Fardhu 5 Waktu',
      "Membaca Al-Qur'an Harian",
      'Amal Kebaikan Hari Ini',
    ],
    reportPrompts: ['Laporan Kegiatan Situasional'],
  },
};

function getTodayWibDateKey(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value || '2026';
  const m = parts.find((p) => p.type === 'month')?.value || '01';
  const d = parts.find((p) => p.type === 'day')?.value || '01';
  return `${y}-${m}-${d}`;
}

function buildSafePromptSlug(promptTitle: string, index: number): string {
  const raw = promptTitle
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 24);
  return `p${index}_${raw || 'lap'}`;
}

function reviewStatusLabel(status: SeasonalReportReviewStatus): string {
  if (status === 'DITERIMA') return 'Diterima Guru';
  if (status === 'PERLU_LENGKAPI') return 'Perlu Dilengkapi';
  return 'Menunggu Pemeriksaan';
}

function reviewStatusToneClass(status: SeasonalReportReviewStatus): string {
  if (status === 'DITERIMA') return 'bg-[#059669]/12 text-[#047857]';
  if (status === 'PERLU_LENGKAPI') return 'bg-[#dc2626]/12 text-[#b91c1c]';
  return 'bg-[#c8b78a]/30 text-[#14274e]';
}

interface SeasonalWorkspaceProps {
  session: ActiveSession;
  activeSemesterId: string;
  programs: SeasonalProgramRecord[];
  journals: SeasonalJournalEntryRecord[];
  reports: SeasonalReportSubmissionRecord[];
  classes?: SchoolClassRecord[];
  students?: StudentRecord[];
  currentStudent?: StudentRecord;
  activeStudentClassId?: string;
  activeStudentClassName?: string;
  activeStudentGrade?: GradeLevel;
  isReadOnly?: boolean;
  onSaveProgram?: (program: SeasonalProgramRecord) => Promise<void>;
  onDeleteProgram?: (program: SeasonalProgramRecord) => Promise<void>;
  onSaveJournal?: (entry: SeasonalJournalEntryRecord) => Promise<void>;
  onSubmitReport?: (
    report: SeasonalReportSubmissionRecord,
    isNew: boolean,
    uploadedFile?: StoredFileRecord
  ) => Promise<void>;
  onReviewReport?: (
    reportId: string,
    reviewStatus: SeasonalReportReviewStatus,
    teacherNote: string
  ) => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function SeasonalWorkspace({
  session,
  activeSemesterId,
  programs,
  journals,
  reports,
  classes = [],
  students = [],
  currentStudent,
  activeStudentClassId = '',
  activeStudentClassName = '',
  activeStudentGrade = 'X',
  isReadOnly = false,
  onSaveProgram,
  onDeleteProgram,
  onSaveJournal,
  onSubmitReport,
  onReviewReport,
  onNotify,
}: SeasonalWorkspaceProps) {
  const isTeacher = session.role === 'OWNER' || session.role === 'GURU';

  const visiblePrograms = useMemo(() => {
    const base = programs.filter((p) => !p.deletedAtIso);
    if (isTeacher) return base;
    return base.filter(
      (p) =>
        p.isVisibleToStudents &&
        (p.targetGrades.length === 0 || p.targetGrades.includes(activeStudentGrade))
    );
  }, [programs, isTeacher, activeStudentGrade]);

  const [selectedProgramId, setSelectedProgramId] = useState<string>('');
  const [subTab, setSubTab] = useState<SeasonalSubTab>('JURNAL');

  useEffect(() => {
    if (visiblePrograms.length === 0) {
      setSelectedProgramId('');
      return;
    }
    if (!visiblePrograms.some((p) => p.programId === selectedProgramId)) {
      setSelectedProgramId(visiblePrograms[0].programId);
    }
  }, [visiblePrograms, selectedProgramId]);

  const activeProgram = useMemo(
    () => visiblePrograms.find((p) => p.programId === selectedProgramId) || visiblePrograms[0] || null,
    [visiblePrograms, selectedProgramId]
  );

  // ============================================================================
  // Teacher Program Editor State
  // ============================================================================
  const [programModalOpen, setProgramModalOpen] = useState(false);
  const [editingProgram, setEditingProgram] = useState<SeasonalProgramRecord | null>(null);
  const [formPreset, setFormPreset] = useState<SeasonalPresetType>('RAMADHAN');
  const [formTitle, setFormTitle] = useState('');
  const [formSubtitle, setFormSubtitle] = useState('');
  const [formStartDate, setFormStartDate] = useState('');
  const [formEndDate, setFormEndDate] = useState('');
  const [formGrades, setFormGrades] = useState<GradeLevel[]>(['X', 'XI', 'XII']);
  const [formVisible, setFormVisible] = useState(true);
  const [formChecklist, setFormChecklist] = useState<string[]>([]);
  const [newCheckInput, setNewCheckInput] = useState('');
  const [formPrompts, setFormPrompts] = useState<string[]>([]);
  const [newPromptInput, setNewPromptInput] = useState('');
  const [savingProgram, setSavingProgram] = useState(false);
  const [deleteConfirmProg, setDeleteConfirmProg] = useState<SeasonalProgramRecord | null>(null);

  const openCreateProgramModal = (preset: SeasonalPresetType = 'RAMADHAN') => {
    const template = SEASONAL_PRESETS[preset];
    setEditingProgram(null);
    setFormPreset(preset);
    setFormTitle(template.title);
    setFormSubtitle(template.subtitle);
    setFormStartDate(getTodayWibDateKey());
    setFormEndDate('');
    setFormGrades(['X', 'XI', 'XII']);
    setFormVisible(true);
    setFormChecklist([...template.checklistItems]);
    setFormPrompts([...template.reportPrompts]);
    setNewCheckInput('');
    setNewPromptInput('');
    setProgramModalOpen(true);
  };

  const openEditProgramModal = (prog: SeasonalProgramRecord) => {
    setEditingProgram(prog);
    setFormPreset(prog.presetType);
    setFormTitle(prog.title);
    setFormSubtitle(prog.subtitle || '');
    setFormStartDate(prog.startDate || '');
    setFormEndDate(prog.endDate || '');
    setFormGrades(prog.targetGrades.length > 0 ? [...prog.targetGrades] : ['X', 'XI', 'XII']);
    setFormVisible(prog.isVisibleToStudents);
    setFormChecklist([...prog.checklistItems]);
    setFormPrompts([...prog.reportPrompts]);
    setNewCheckInput('');
    setNewPromptInput('');
    setProgramModalOpen(true);
  };

  const handleApplyPresetToForm = (preset: SeasonalPresetType) => {
    const template = SEASONAL_PRESETS[preset];
    setFormPreset(preset);
    if (!editingProgram) {
      setFormTitle(template.title);
      setFormSubtitle(template.subtitle);
      setFormChecklist([...template.checklistItems]);
      setFormPrompts([...template.reportPrompts]);
    }
  };

  const handleToggleFormGrade = (g: GradeLevel) => {
    setFormGrades((prev) => {
      if (prev.includes(g)) {
        if (prev.length === 1) return prev;
        return prev.filter((x) => x !== g);
      }
      return [...prev, g];
    });
  };

  const handleSaveProgramForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveProgram) return;
    if (!formTitle.trim()) {
      onNotify('error', 'Judul kegiatan situasional wajib diisi.');
      return;
    }
    const cleanChecklist = formChecklist.map((c) => c.trim().slice(0, 120)).filter(Boolean);
    const cleanPrompts = formPrompts.map((p) => p.trim().slice(0, 120)).filter(Boolean);
    if (cleanChecklist.length === 0 && cleanPrompts.length === 0) {
      onNotify('error', 'Tambahkan minimal satu butir checklist harian atau laporan.');
      return;
    }

    setSavingProgram(true);
    try {
      const nextProg: SeasonalProgramRecord = {
        programId:
          editingProgram?.programId ||
          `prog_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
        teacherUid: editingProgram?.teacherUid || session.teacherOwnerUid,
        semesterId: editingProgram?.semesterId || activeSemesterId || 'sem_active',
        presetType: formPreset,
        title: formTitle.trim().slice(0, 120),
        subtitle: formSubtitle.trim().slice(0, 240) || undefined,
        startDate: formStartDate || undefined,
        endDate: formEndDate || undefined,
        targetGrades: formGrades,
        isVisibleToStudents: formVisible,
        checklistItems: cleanChecklist,
        reportPrompts: cleanPrompts,
      };
      await onSaveProgram(nextProg);
      setSelectedProgramId(nextProg.programId);
      setProgramModalOpen(false);
    } finally {
      setSavingProgram(false);
    }
  };

  // ============================================================================
  // Filtered Data for Active Program
  // ============================================================================
  const programJournals = useMemo(() => {
    if (!activeProgram) return [];
    return journals
      .filter((j) => j.programId === activeProgram.programId)
      .sort((a, b) => String(b.dateKey).localeCompare(String(a.dateKey)));
  }, [journals, activeProgram]);

  const programReports = useMemo(() => {
    if (!activeProgram) return [];
    return reports
      .filter((r) => r.programId === activeProgram.programId)
      .sort((a, b) => String(b.submittedAtIso).localeCompare(String(a.submittedAtIso)));
  }, [reports, activeProgram]);

  // ============================================================================
  // Teacher Monitoring & Recap State
  // ============================================================================
  const sortedClasses = useMemo(() => sortSchoolClasses(classes), [classes]);
  const [filterClassId, setFilterClassId] = useState<string>('ALL');
  const [filterDateKey, setFilterDateKey] = useState<string>('');
  const [filterStatus, setFilterStatus] = useState<'ALL' | SeasonalReportReviewStatus>('ALL');
  const [reviewingReport, setReviewingReport] = useState<SeasonalReportSubmissionRecord | null>(null);
  const [reviewStatusDraft, setReviewStatusDraft] = useState<SeasonalReportReviewStatus>('DITERIMA');
  const [reviewNoteDraft, setReviewNoteDraft] = useState('');
  const [savingReview, setSavingReview] = useState(false);

  const teacherFilteredJournals = useMemo(
    () =>
      programJournals.filter(
        (j) =>
          (filterClassId === 'ALL' || j.classId === filterClassId) &&
          (!filterDateKey || j.dateKey === filterDateKey)
      ),
    [programJournals, filterClassId, filterDateKey]
  );

  const teacherFilteredReports = useMemo(
    () =>
      programReports.filter(
        (r) =>
          (filterClassId === 'ALL' || r.classId === filterClassId) &&
          (filterStatus === 'ALL' || r.reviewStatus === filterStatus)
      ),
    [programReports, filterClassId, filterStatus]
  );

  const teacherRecapRows = useMemo(() => {
    if (!activeProgram) return [];
    const targetGradeSet = new Set(activeProgram.targetGrades);
    const eligibleStudents = sortStudentsAlphabetically(
      students.filter(
        (s) =>
          !s.deletedAtIso &&
          s.status === 'AKTIF' &&
          (targetGradeSet.size === 0 || targetGradeSet.has(s.activeGradeLevel)) &&
          (filterClassId === 'ALL' || s.activeClassId === filterClassId)
      )
    );
    const maxCheckCount = Math.max(1, activeProgram.checklistItems.length);

    return eligibleStudents.map((stu) => {
      const stuJournals = programJournals.filter((j) => j.studentId === stu.studentId);
      const stuReports = programReports.filter((r) => r.studentId === stu.studentId);
      const daysFilled = stuJournals.length;
      const totalChecksDone = stuJournals.reduce(
        (acc, j) => acc + (j.completedChecks?.length || 0),
        0
      );
      const avgChecklistPercent =
        daysFilled > 0
          ? Math.min(100, Math.round((totalChecksDone / (daysFilled * maxCheckCount)) * 100))
          : 0;
      const acceptedReports = stuReports.filter((r) => r.reviewStatus === 'DITERIMA').length;
      const submittedReports = stuReports.length;

      return {
        student: stu,
        daysFilled,
        totalChecksDone,
        avgChecklistPercent,
        submittedReports,
        acceptedReports,
      };
    });
  }, [activeProgram, students, programJournals, programReports, filterClassId]);

  const handleExportNonRaporExcel = () => {
    if (!activeProgram) return;
    const rows = teacherRecapRows.map((row, idx) => ({
      No: idx + 1,
      NIS: neutralizeSpreadsheetFormula(row.student.nis),
      'Nama Siswa': neutralizeSpreadsheetFormula(row.student.fullName),
      Kelas: neutralizeSpreadsheetFormula(row.student.activeClassName || '–'),
      'Hari Mengisi Jurnal': row.daysFilled,
      'Total Butir Ibadah Tercapai': row.totalChecksDone,
      'Konsistensi Harian (%)': row.avgChecklistPercent,
      'Laporan Dikirim': row.submittedReports,
      'Laporan Diterima': row.acceptedReports,
      Keterangan: 'Rekap Non-Rapor (Terpisah dari Nilai Akademik)',
    }));
    const sheet = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, sheet, 'Rekap Non-Rapor');
    const safeSlug = activeProgram.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .slice(0, 32);
    XLSX.writeFile(wb, `Rekap_Non_Rapor_${safeSlug || 'kegiatan'}.xlsx`);
    onNotify('success', 'Rekap Non-Rapor berhasil diunduh ke berkas Excel (.xlsx).');
  };

  // ============================================================================
  // Student Journal & Report Interactive State
  // ============================================================================
  const [studentDateKey, setStudentDateKey] = useState<string>(getTodayWibDateKey);
  const [checkedItemsDraft, setCheckedItemsDraft] = useState<string[]>([]);
  const [quranDraft, setQuranDraft] = useState('');
  const [reflectionDraft, setReflectionDraft] = useState('');
  const [savingJournal, setSavingJournal] = useState(false);

  const studentExistingJournal = useMemo(() => {
    if (!activeProgram || !currentStudent) return undefined;
    return programJournals.find(
      (j) =>
        j.programId === activeProgram.programId &&
        j.studentId === currentStudent.studentId &&
        j.dateKey === studentDateKey
    );
  }, [activeProgram, currentStudent, programJournals, studentDateKey]);

  useEffect(() => {
    if (studentExistingJournal) {
      setCheckedItemsDraft(studentExistingJournal.completedChecks || []);
      setQuranDraft(studentExistingJournal.quranReadingNote || '');
      setReflectionDraft(studentExistingJournal.reflectionNote || '');
    } else {
      setCheckedItemsDraft([]);
      setQuranDraft('');
      setReflectionDraft('');
    }
  }, [studentExistingJournal, activeProgram?.programId, studentDateKey]);

  const handleToggleChecklistItem = (item: string) => {
    setCheckedItemsDraft((prev) =>
      prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item]
    );
  };

  const handleSaveStudentJournal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProgram || !currentStudent || !onSaveJournal) return;
    if (checkedItemsDraft.length === 0 && !quranDraft.trim() && !reflectionDraft.trim()) {
      onNotify('error', 'Centang minimal satu kegiatan atau tuliskan catatan hari ini.');
      return;
    }

    setSavingJournal(true);
    try {
      const entryId = `${activeProgram.programId}_${currentStudent.studentId}_${studentDateKey}`;
      const entry: SeasonalJournalEntryRecord = {
        entryId,
        programId: activeProgram.programId,
        teacherUid: activeProgram.teacherUid || session.teacherOwnerUid,
        semesterId: activeProgram.semesterId || activeSemesterId,
        classId: activeStudentClassId || currentStudent.activeClassId || 'cls_unknown',
        className: activeStudentClassName || currentStudent.activeClassName || 'Kelas',
        studentId: currentStudent.studentId,
        studentUid: currentStudent.studentUid || auth.currentUser?.uid || session.uid,
        studentName: currentStudent.fullName.slice(0, 120),
        dateKey: studentDateKey,
        completedChecks: checkedItemsDraft,
        quranReadingNote: quranDraft.trim().slice(0, 200) || undefined,
        reflectionNote: reflectionDraft.trim().slice(0, 600) || undefined,
        submittedAtIso: new Date().toISOString(),
      };
      await onSaveJournal(entry);
    } finally {
      setSavingJournal(false);
    }
  };

  // Student Report Modal State
  const [reportModalTarget, setReportModalTarget] = useState<{
    promptTitle: string;
    promptIndex: number;
    existing?: SeasonalReportSubmissionRecord;
  } | null>(null);
  const [reportSummaryDraft, setReportSummaryDraft] = useState('');
  const [reportLinkDraft, setReportLinkDraft] = useState('');
  const [reportFileDraft, setReportFileDraft] = useState<File | null>(null);
  const [submittingReport, setSubmittingReport] = useState(false);

  const openStudentReportModal = (
    promptTitle: string,
    promptIndex: number,
    existing?: SeasonalReportSubmissionRecord
  ) => {
    setReportModalTarget({ promptTitle, promptIndex, existing });
    setReportSummaryDraft(existing?.summaryText || '');
    setReportLinkDraft(existing?.externalLink || '');
    setReportFileDraft(null);
  };

  const handleSubmitStudentReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportModalTarget || !activeProgram || !currentStudent || !onSubmitReport) return;
    if (
      !reportSummaryDraft.trim() &&
      !reportLinkDraft.trim() &&
      !reportFileDraft &&
      !reportModalTarget.existing?.fileId
    ) {
      onNotify('error', 'Tuliskan ringkasan laporan, tautan, atau unggah foto/berkas dokumentasi.');
      return;
    }

    setSubmittingReport(true);
    try {
      const requestId = `req_srep_${activeProgram.programId}_${currentStudent.studentId}_${Date.now()}`;
      let uploadedStored: StoredFileRecord | undefined;

      if (reportFileDraft) {
        const readyFile = await compressImageIfNeeded(reportFileDraft);
        if (readyFile.size > 25 * 1024 * 1024) {
          onNotify('error', 'Ukuran berkas melebihi batas maksimal 25 MB.');
          return;
        }
        const uploaded = await uploadFileToBackendOrDrive({
          file: readyFile,
          category: 'STUDENT_SUBMISSION',
          semesterId: activeProgram.semesterId || activeSemesterId,
          ownerStudentId: currentStudent.studentId,
          studentName: currentStudent.fullName || '',
          className: activeStudentClassName || currentStudent.activeClassName || '',
          assessmentTitle: `${activeProgram.title} - ${reportModalTarget.promptTitle}`,
          uploadedByUid: session.uid,
          isPinned: false,
          requestId,
        });
        uploadedStored = {
          fileId: uploaded.fileId,
          driveFileId: uploaded.driveFileId,
          teacherUid: activeProgram.teacherUid || session.teacherOwnerUid,
          ownerStudentId: currentStudent.studentId,
          semesterId: activeProgram.semesterId || activeSemesterId,
          category: 'STUDENT_SUBMISSION',
          retentionPolicy: 'PURGE_30D_AFTER_CLOSE',
          isPinned: false,
          originalName: uploaded.originalName,
          mimeType: uploaded.mimeType,
          sizeBytes: uploaded.sizeBytes,
          status: 'ACTIVE',
        };
      }

      const prev = reportModalTarget.existing;
      const slug = buildSafePromptSlug(
        reportModalTarget.promptTitle,
        reportModalTarget.promptIndex
      );
      const reportId = prev?.reportId || `rep_${activeProgram.programId}_${currentStudent.studentId}_${slug}`.slice(0, 120);

      const submission: SeasonalReportSubmissionRecord = {
        reportId,
        programId: activeProgram.programId,
        promptTitle: reportModalTarget.promptTitle.slice(0, 120),
        teacherUid: activeProgram.teacherUid || session.teacherOwnerUid,
        semesterId: activeProgram.semesterId || activeSemesterId,
        classId: activeStudentClassId || currentStudent.activeClassId || 'cls_unknown',
        className: activeStudentClassName || currentStudent.activeClassName || 'Kelas',
        studentId: currentStudent.studentId,
        studentUid: currentStudent.studentUid || auth.currentUser?.uid || session.uid,
        studentName: currentStudent.fullName.slice(0, 120),
        summaryText: reportSummaryDraft.trim().slice(0, 1200) || undefined,
        externalLink: reportLinkDraft.trim().slice(0, 500) || undefined,
        fileId: uploadedStored?.fileId || prev?.fileId || undefined,
        fileName: uploadedStored?.originalName || prev?.fileName || undefined,
        reviewStatus: 'MENUNGGU',
        submittedAtIso: new Date().toISOString(),
      };

      await onSubmitReport(submission, !prev, uploadedStored);
      setReportModalTarget(null);
      setReportFileDraft(null);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Gagal mengirim laporan kegiatan situasional.'
      );
    } finally {
      setSubmittingReport(false);
    }
  };

  // Student personal stats
  const studentPersonalStats = useMemo(() => {
    if (!activeProgram || !currentStudent) {
      return { daysFilled: 0, totalChecks: 0, avgPercent: 0, acceptedReports: 0, myJournals: [], myReports: [] };
    }
    const myJournals = programJournals.filter((j) => j.studentId === currentStudent.studentId);
    const myReports = programReports.filter((r) => r.studentId === currentStudent.studentId);
    const maxCheck = Math.max(1, activeProgram.checklistItems.length);
    const totalChecks = myJournals.reduce((acc, j) => acc + (j.completedChecks?.length || 0), 0);
    const avgPercent =
      myJournals.length > 0
        ? Math.min(100, Math.round((totalChecks / (myJournals.length * maxCheck)) * 100))
        : 0;
    const acceptedReports = myReports.filter((r) => r.reviewStatus === 'DITERIMA').length;
    return {
      daysFilled: myJournals.length,
      totalChecks,
      avgPercent,
      acceptedReports,
      myJournals,
      myReports,
    };
  }, [activeProgram, currentStudent, programJournals, programReports]);

  return (
    <div>
      <PageHeader
        kicker={isTeacher ? 'MENU SITUASIONAL · REKAP TERPISAH (NON-RAPOR)' : 'KEGIATAN PAI'}
        title={activeProgram?.title || (isTeacher ? 'Kegiatan Situasional & Ramadhan' : 'Kegiatan PAI')}
        subtitle={
          (activeProgram?.subtitle
            ? isTeacher
              ? activeProgram.subtitle
              : activeProgram.subtitle.replace(/\s*\((?:Rekap\s+)?Non-Rapor\)/gi, '')
            : '') ||
          (isTeacher
            ? 'Kelola jurnal ibadah harian dan laporan kegiatan khusus di luar perhitungan nilai rapor.'
            : 'Isi jurnal ibadah harian dan kirim laporan kegiatan dari Guru PAI.')
        }
        rightAction={
          isTeacher && !isReadOnly && visiblePrograms.length > 0 ? (
            <button
              type="button"
              onClick={() => openCreateProgramModal('RAMADHAN')}
              className="clay-btn-emerald inline-flex min-h-[44px] items-center gap-2 px-4 text-xs font-extrabold active:scale-[0.97]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Buat Kegiatan Situasional</span>
            </button>
          ) : undefined
        }
      />

      {/* Empty State */}
      {visiblePrograms.length === 0 ? (
        <div className="clay-card p-6 text-center sm:p-8">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#059669]/12 text-[#059669]">
            <Sparkles className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="mt-3 text-base font-extrabold text-[#14274e]">
            {isTeacher
              ? 'Belum Ada Kegiatan Situasional Aktif'
              : 'Belum Ada Kegiatan yang Dibuka'}
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-[#14274e]/75">
            {isTeacher
              ? 'Aktifkan menu situasional seperti Kegiatan Ramadhan, Pesantren Kilat, atau PHBI lengkap dengan jurnal harian dan laporan. Hasil rekap terpisah dari nilai rapor.'
              : 'Kegiatan seperti Ramadhan atau Pesantren Kilat akan muncul di sini saat Guru PAI membukanya.'}
          </p>
          {isTeacher && !isReadOnly && (
            <div className="mt-5 flex justify-center">
              <button
                type="button"
                onClick={() => openCreateProgramModal('RAMADHAN')}
                className="clay-btn-emerald inline-flex min-h-[44px] items-center gap-2 px-5 text-xs font-extrabold active:scale-[0.97]"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Buat Kegiatan Situasional</span>
              </button>
            </div>
          )}
        </div>
      ) : (
        activeProgram && (
          <div className="space-y-5">
            {/* Program Selector & Teacher Visibility Switch Bar */}
            <div className="clay-card p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 flex-1">
                  {visiblePrograms.length > 1 && (
                    <div className="no-scrollbar mb-2.5 flex gap-2 overflow-x-auto pb-1">
                      {visiblePrograms.map((p) => {
                        const isSel = p.programId === activeProgram.programId;
                        return (
                          <button
                            key={p.programId}
                            type="button"
                            onClick={() => setSelectedProgramId(p.programId)}
                            className={`min-h-[38px] shrink-0 rounded-full px-3.5 text-xs font-extrabold transition-all ${
                              isSel
                                ? 'clay-btn-navy !rounded-full'
                                : 'clay-btn-soft !rounded-full text-[#14274e]'
                            }`}
                          >
                            {p.title}
                            {isTeacher && !p.isVisibleToStudents ? ' (Tersembunyi)' : ''}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#14274e]/75">
                    <span className="font-extrabold text-[#047857]">
                      {SEASONAL_PRESETS[activeProgram.presetType]?.label ||
                        (isTeacher ? 'Program Situasional' : 'Kegiatan PAI')}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      Sasaran: Kelas {activeProgram.targetGrades.join(', ')}
                    </span>
                    {(activeProgram.startDate || activeProgram.endDate) && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                          {activeProgram.startDate || '–'} s.d. {activeProgram.endDate || '–'}
                        </span>
                      </>
                    )}
                    {isTeacher && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-bold text-[#14274e]">
                          Rekap Non-Rapor
                        </span>
                      </>
                    )}
                  </div>
                </div>

                {isTeacher && !isReadOnly && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void onSaveProgram?.({
                          ...activeProgram,
                          isVisibleToStudents: !activeProgram.isVisibleToStudents,
                        })
                      }
                      className={`min-h-[40px] !rounded-full px-4 text-xs font-extrabold transition-all ${
                        activeProgram.isVisibleToStudents
                          ? 'clay-btn-emerald'
                          : 'clay-btn-soft text-[#14274e]'
                      }`}
                    >
                      {activeProgram.isVisibleToStudents
                        ? 'Tampil di Siswa: AKTIF'
                        : 'Tampil di Siswa: NONAKTIF'}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditProgramModal(activeProgram)}
                      className="clay-btn-soft min-h-[40px] !rounded-full px-4 text-xs font-bold text-[#14274e]"
                    >
                      Sesuaikan Kegiatan
                    </button>
                    {onDeleteProgram && (
                      <button
                        type="button"
                        onClick={() => setDeleteConfirmProg(activeProgram)}
                        aria-label="Hapus kegiatan situasional"
                        className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-full border border-[#dc2626]/25 text-[#dc2626] hover:bg-[#dc2626]/10"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Segmented Sub-Tab Selector */}
              <div className="mt-4 grid grid-cols-3 gap-1.5 rounded-2xl bg-[#efe7d2] p-1">
                {(
                  [
                    {
                      id: 'JURNAL' as const,
                      label: isTeacher ? `Jurnal Siswa (${teacherFilteredJournals.length})` : 'Jurnal Harian',
                    },
                    {
                      id: 'LAPORAN' as const,
                      label: isTeacher ? `Tugas & Laporan (${teacherFilteredReports.length})` : 'Tugas & Laporan',
                    },
                    {
                      id: 'REKAP' as const,
                      label: isTeacher ? 'Rekap Non-Rapor' : 'Rekap Saya',
                    },
                  ]
                ).map((t) => {
                  const active = subTab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setSubTab(t.id)}
                      className={`min-h-[42px] rounded-xl px-2 text-xs font-extrabold transition-all ${
                        active
                          ? 'clay-card-sm !rounded-xl bg-[#fffdf8] text-[#14274e]'
                          : 'text-[#14274e]/70 hover:text-[#14274e]'
                      }`}
                    >
                      {t.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* ================================================================= */}
            {/* TEACHER VIEW                                                      */}
            {/* ================================================================= */}
            {isTeacher ? (
              <>
                {/* Class Filter Bar for Teacher */}
                <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:pb-0">
                    <button
                      type="button"
                      onClick={() => setFilterClassId('ALL')}
                      className={`min-h-[40px] shrink-0 !rounded-full px-4 text-xs font-extrabold ${
                        filterClassId === 'ALL'
                          ? 'clay-btn-navy'
                          : 'clay-btn-soft text-[#14274e]'
                      }`}
                    >
                      Semua Kelas
                    </button>
                    {sortedClasses
                      .filter(
                        (c) =>
                          !c.deletedAtIso &&
                          (activeProgram.targetGrades.length === 0 ||
                            activeProgram.targetGrades.includes(c.gradeLevel))
                      )
                      .map((c) => (
                        <button
                          key={c.classId}
                          type="button"
                          onClick={() => setFilterClassId(c.classId)}
                          className={`min-h-[40px] shrink-0 !rounded-full px-4 text-xs font-extrabold ${
                            filterClassId === c.classId
                              ? 'clay-btn-navy'
                              : 'clay-btn-soft text-[#14274e]'
                          }`}
                        >
                          {c.className}
                        </button>
                      ))}
                  </div>

                  {subTab === 'JURNAL' && (
                    <div className="flex items-center gap-2">
                      <input
                        type="date"
                        value={filterDateKey}
                        onChange={(e) => setFilterDateKey(e.target.value)}
                        aria-label="Filter tanggal jurnal"
                        className="min-h-[40px] rounded-xl border border-[#14274e]/15 bg-[#fffdf8] px-3 text-xs font-bold text-[#14274e]"
                      />
                      {filterDateKey && (
                        <button
                          type="button"
                          onClick={() => setFilterDateKey('')}
                          className="clay-btn-soft min-h-[40px] !rounded-xl px-3 text-xs font-bold text-[#14274e]"
                        >
                          Semua Tanggal
                        </button>
                      )}
                    </div>
                  )}

                  {subTab === 'LAPORAN' && (
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          { id: 'ALL', label: 'Semua' },
                          { id: 'MENUNGGU', label: 'Menunggu' },
                          { id: 'DITERIMA', label: 'Diterima' },
                          { id: 'PERLU_LENGKAPI', label: 'Perlu Lengkapi' },
                        ] as const
                      ).map((st) => (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => setFilterStatus(st.id)}
                          className={`min-h-[38px] !rounded-full px-3.5 text-xs font-bold ${
                            filterStatus === st.id
                              ? 'clay-btn-emerald'
                              : 'clay-btn-soft text-[#14274e]'
                          }`}
                        >
                          {st.label}
                        </button>
                      ))}
                    </div>
                  )}

                  {subTab === 'REKAP' && (
                    <button
                      type="button"
                      onClick={handleExportNonRaporExcel}
                      className="clay-btn-navy inline-flex min-h-[42px] items-center gap-2 px-4 text-xs font-extrabold"
                    >
                      <Download className="h-4 w-4" aria-hidden="true" />
                      <span>Unduh Rekap Excel (Non-Rapor)</span>
                    </button>
                  )}
                </div>

                {/* TEACHER TAB 1: JURNAL HARIAN */}
                {subTab === 'JURNAL' && (
                  <div className="space-y-3.5">
                    {teacherFilteredJournals.length === 0 ? (
                      <div className="clay-card p-6 text-center text-xs text-[#14274e]/75">
                        Belum ada catatan jurnal harian siswa yang masuk untuk filter ini.
                      </div>
                    ) : (
                      teacherFilteredJournals.map((entry) => (
                        <div
                          key={entry.entryId}
                          className="clay-card p-4 sm:p-5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <p className="text-sm font-extrabold text-[#14274e]">
                                {entry.studentName}
                              </p>
                              <p className="text-[11px] font-semibold text-[#14274e]/70 tabular-nums">
                                Kelas {entry.className} · Tanggal {entry.dateKey} · Diisi{' '}
                                {formatWibDateTime(entry.submittedAtIso, true)}
                              </p>
                            </div>
                            <span className="text-xs font-extrabold text-[#047857] tabular-nums">
                              {entry.completedChecks.length}/{Math.max(1, activeProgram.checklistItems.length)} butir tercapai
                            </span>
                          </div>

                          {entry.completedChecks.length > 0 && (
                            <p className="mt-2.5 text-xs leading-relaxed text-[#14274e]/85">
                              <strong>Terlaksana:</strong> {entry.completedChecks.join(' · ')}
                            </p>
                          )}
                          {entry.quranReadingNote && (
                            <p className="mt-1 text-xs text-[#047857]">
                              <strong>Tadarus:</strong> {entry.quranReadingNote}
                            </p>
                          )}
                          {entry.reflectionNote && (
                            <p className="clay-inset mt-2 px-3 py-2 text-xs text-[#14274e]">
                              {entry.reflectionNote}
                            </p>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                )}

                {/* TEACHER TAB 2: TUGAS & LAPORAN */}
                {subTab === 'LAPORAN' && (
                  <div className="space-y-3.5">
                    {teacherFilteredReports.length === 0 ? (
                      <div className="clay-card p-6 text-center text-xs text-[#14274e]/75">
                        Belum ada laporan kegiatan situasional dari siswa untuk filter ini.
                      </div>
                    ) : (
                      teacherFilteredReports.map((rep) => (
                        <div
                          key={rep.reportId}
                          className="clay-card p-4 sm:p-5"
                        >
                          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                            <div className="min-w-0">
                              <p className="text-[11px] font-bold text-[#047857]">
                                {rep.promptTitle}
                              </p>
                              <h3 className="text-sm font-extrabold text-[#14274e]">
                                {rep.studentName} · Kelas {rep.className}
                              </h3>
                              <p className="text-[11px] text-[#14274e]/65 tabular-nums">
                                Dikirim {formatWibDateTime(rep.submittedAtIso, true)}
                              </p>
                            </div>
                            <span
                              className={`inline-flex shrink-0 items-center rounded-full px-3 py-1 text-[11px] font-extrabold ${reviewStatusToneClass(rep.reviewStatus)}`}
                            >
                              {reviewStatusLabel(rep.reviewStatus)}
                            </span>
                          </div>

                          {rep.summaryText && (
                            <p className="clay-inset mt-2.5 p-3 text-xs leading-relaxed text-[#14274e]">
                              {rep.summaryText}
                            </p>
                          )}

                          <div className="mt-3 flex flex-wrap items-center gap-2">
                            {rep.fileId && (
                              <button
                                type="button"
                                onClick={async () => {
                                  const ok = await openProtectedFile(rep.fileId!, rep.fileName);
                                  if (!ok) onNotify('error', 'Gagal memuat atau mengunduh berkas lampiran.');
                                }}
                                className="clay-btn-soft inline-flex min-h-[38px] items-center gap-1.5 !rounded-xl px-3 text-xs font-bold text-[#14274e]"
                              >
                                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>{rep.fileName || 'Unduh Lampiran'}</span>
                              </button>
                            )}
                            {rep.externalLink && (
                              <a
                                href={rep.externalLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#059669]/30 bg-[#059669]/10 px-3 text-xs font-bold text-[#047857]"
                              >
                                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Buka Tautan</span>
                              </a>
                            )}
                            {!isReadOnly && (
                              <button
                                type="button"
                                onClick={() => {
                                  setReviewingReport(rep);
                                  setReviewStatusDraft(
                                    rep.reviewStatus === 'MENUNGGU' ? 'DITERIMA' : rep.reviewStatus
                                  );
                                  setReviewNoteDraft(rep.teacherNote || '');
                                }}
                                className="clay-btn-navy min-h-[38px] !rounded-xl px-3.5 text-xs font-extrabold"
                              >
                                Periksa &amp; Beri Catatan
                              </button>
                            )}
                          </div>

                          {rep.teacherNote && (
                            <p className="mt-2.5 text-xs text-[#14274e]/80">
                              <strong>Catatan Guru:</strong> {rep.teacherNote}
                            </p>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                )}

                {/* TEACHER TAB 3: REKAP TERPISAH NON-RAPOR */}
                {subTab === 'REKAP' && (
                  <div className="clay-card overflow-hidden">
                    <div className="border-b border-[#14274e]/10 bg-[#faf5e6]/80 px-4 py-3 text-xs text-[#14274e]">
                      <p className="font-extrabold">Rekap Pembinaan Karakter (Non-Rapor)</p>
                      <p className="mt-0.5 text-[11px] text-[#14274e]/75">
                        Seluruh angka pada tabel ini berdiri terpisah dan tidak memengaruhi Nilai Tugas, Ulangan Harian, PAS, maupun Nilai Rapor.
                      </p>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="min-w-full divide-y divide-[#14274e]/10 text-left text-xs">
                        <thead className="bg-[#f4efdf]/35 text-[11px] font-extrabold text-[#14274e]">
                          <tr>
                            <th className="px-4 py-3">Siswa</th>
                            <th className="px-4 py-3">Kelas</th>
                            <th className="px-4 py-3 text-right">Hari Jurnal</th>
                            <th className="px-4 py-3 text-right">Konsistensi Checklist</th>
                            <th className="px-4 py-3 text-right">Laporan Diterima</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#14274e]/10">
                          {teacherRecapRows.length === 0 ? (
                            <tr>
                              <td colSpan={5} className="px-4 py-6 text-center text-[#14274e]/70">
                                Belum ada siswa aktif pada kelas/jenjang yang dipilih.
                              </td>
                            </tr>
                          ) : (
                            teacherRecapRows.map((row) => (
                              <tr key={row.student.studentId} className="hover:bg-[#f4efdf]/30">
                                <td className="px-4 py-3">
                                  <p className="font-extrabold text-[#14274e]">
                                    {row.student.fullName}
                                  </p>
                                  <p className="font-mono text-[11px] text-[#14274e]/65 tabular-nums">
                                    NIS {row.student.nis}
                                  </p>
                                </td>
                                <td className="px-4 py-3 font-semibold text-[#14274e]">
                                  {row.student.activeClassName || '–'}
                                </td>
                                <td className="px-4 py-3 text-right font-extrabold text-[#14274e] tabular-nums">
                                  {row.daysFilled} hari
                                </td>
                                <td className="px-4 py-3 text-right font-extrabold text-[#047857] tabular-nums">
                                  {row.avgChecklistPercent}% ({row.totalChecksDone} butir)
                                </td>
                                <td className="px-4 py-3 text-right font-extrabold text-[#14274e] tabular-nums">
                                  {row.acceptedReports}/{Math.max(row.submittedReports, activeProgram.reportPrompts.length)}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </>
            ) : (
              /* ================================================================= */
              /* STUDENT VIEW                                                      */
              /* ================================================================= */
              <>
                {subTab === 'JURNAL' && (
                  <form
                    onSubmit={handleSaveStudentJournal}
                    className="clay-card p-4 sm:p-6"
                  >
                    <div className="flex flex-col gap-3 border-b border-[#14274e]/10 pb-4 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <h2 className="text-base font-extrabold text-[#14274e]">
                          Jurnal Kegiatan Harian
                        </h2>
                        <p className="text-xs text-[#14274e]/75">
                          Centang kegiatan ibadah &amp; kebaikan yang Anda laksanakan pada tanggal ini.
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <label
                          htmlFor="student-journal-date"
                          className="text-xs font-bold text-[#14274e]"
                        >
                          Tanggal:
                        </label>
                        <input
                          id="student-journal-date"
                          type="date"
                          value={studentDateKey}
                          onChange={(e) => setStudentDateKey(e.target.value || getTodayWibDateKey())}
                          className="min-h-[42px] rounded-xl border border-[#14274e]/15 bg-[#f4efdf]/45 px-3 text-xs font-extrabold text-[#14274e] tabular-nums"
                        />
                      </div>
                    </div>

                    {studentExistingJournal && (
                      <p className="mt-3 text-xs font-bold text-[#047857]">
                        Jurnal tanggal {studentDateKey} sudah tersimpan. Anda masih dapat memperbarui isian di bawah.
                      </p>
                    )}

                    <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {activeProgram.checklistItems.map((item) => {
                        const checked = checkedItemsDraft.includes(item);
                        return (
                          <button
                            key={item}
                            type="button"
                            onClick={() => handleToggleChecklistItem(item)}
                            className={`flex min-h-[50px] items-center gap-3 rounded-2xl border-2 px-4 py-2.5 text-left text-xs font-bold transition-all ${
                              checked
                                ? 'border-[#059669] bg-[#059669]/10 text-[#14274e] shadow-[0_6px_14px_-6px_rgba(5,150,105,0.2)]'
                                : 'clay-inset border-[#14274e]/10 text-[#14274e]/85 hover:bg-[#f4efdf]'
                            }`}
                          >
                            <span
                              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-extrabold ${
                                checked
                                  ? 'bg-[#059669] text-white'
                                  : 'border border-[#14274e]/25 bg-white text-transparent'
                              }`}
                            >
                              ✓
                            </span>
                            <span className="leading-snug">{item}</span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="student-quran-note"
                          className="mb-1.5 block text-xs font-extrabold text-[#14274e]"
                        >
                          Bacaan Tadarus / Surat &amp; Ayat (Opsional)
                        </label>
                        <input
                          id="student-quran-note"
                          type="text"
                          maxLength={200}
                          value={quranDraft}
                          onChange={(e) => setQuranDraft(e.target.value)}
                          placeholder="Contoh: QS. Al-Baqarah ayat 1–20"
                          className="min-h-[44px] w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 px-4 text-sm transition-colors focus:border-[#059669] focus:bg-white focus:outline-none"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="student-reflection-note"
                          className="mb-1.5 block text-xs font-extrabold text-[#14274e]"
                        >
                          Catatan Refleksi / Kebaikan Hari Ini (Opsional)
                        </label>
                        <textarea
                          id="student-reflection-note"
                          rows={2}
                          maxLength={600}
                          value={reflectionDraft}
                          onChange={(e) => setReflectionDraft(e.target.value)}
                          placeholder="Tuliskan hikmah atau amal kebaikan yang dilakukan hari ini..."
                          className="w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 p-3 text-sm transition-colors focus:border-[#059669] focus:bg-white focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <span className="text-xs font-semibold text-[#14274e]/75 tabular-nums">
                        Tercapai: {checkedItemsDraft.length} dari {activeProgram.checklistItems.length} butir kegiatan
                      </span>
                      <button
                        type="submit"
                        disabled={savingJournal}
                        className="clay-btn-emerald min-h-[46px] w-full px-6 text-xs font-extrabold disabled:opacity-50 sm:w-auto"
                      >
                        {savingJournal
                          ? 'Menyimpan...'
                          : studentExistingJournal
                            ? 'Perbarui Jurnal Tanggal Ini'
                            : 'Simpan Jurnal Harian'}
                      </button>
                    </div>
                  </form>
                )}

                {subTab === 'LAPORAN' && (
                  <div className="space-y-3.5">
                    {activeProgram.reportPrompts.length === 0 ? (
                      <div className="clay-card p-6 text-center text-xs text-[#14274e]/75">
                        Tidak ada tugas/laporan khusus pada kegiatan ini.
                      </div>
                    ) : (
                      activeProgram.reportPrompts.map((promptTitle, idx) => {
                        const slug = buildSafePromptSlug(promptTitle, idx);
                        const existing = studentPersonalStats.myReports.find(
                          (r) =>
                            r.promptTitle === promptTitle ||
                            r.reportId.endsWith(`_${slug}`)
                        );
                        const isAccepted = existing?.reviewStatus === 'DITERIMA';
                        return (
                          <div
                            key={`${promptTitle}_${idx}`}
                            className="clay-card p-4 sm:p-5"
                          >
                            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                              <div>
                                <p className="text-[11px] font-bold text-[#047857]">
                                  Laporan #{idx + 1}
                                </p>
                                <h3 className="text-sm font-extrabold text-[#14274e]">
                                  {promptTitle}
                                </h3>
                                {existing && (
                                  <p className="mt-0.5 text-[11px] text-[#14274e]/70 tabular-nums">
                                    Dikirim {formatWibDateTime(existing.submittedAtIso, true)}
                                  </p>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center gap-2">
                                {existing && (
                                  <span
                                    className={`inline-flex items-center rounded-full px-3 py-1 text-[11px] font-extrabold ${reviewStatusToneClass(existing.reviewStatus)}`}
                                  >
                                    {reviewStatusLabel(existing.reviewStatus)}
                                  </span>
                                )}
                                {!isAccepted && (
                                  <button
                                    type="button"
                                    onClick={() => openStudentReportModal(promptTitle, idx, existing)}
                                    className="clay-btn-navy min-h-[42px] px-4 text-xs font-extrabold"
                                  >
                                    {existing ? 'Perbarui Laporan' : 'Kirim Laporan'}
                                  </button>
                                )}
                              </div>
                            </div>

                            {existing?.summaryText && (
                              <p className="clay-inset mt-3 p-3 text-xs leading-relaxed text-[#14274e]">
                                {existing.summaryText}
                              </p>
                            )}

                            {(existing?.fileId || existing?.externalLink) && (
                              <div className="mt-2.5 flex flex-wrap gap-2">
                                {existing.fileId && (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      const ok = await openProtectedFile(existing.fileId!, existing.fileName);
                                      if (!ok) onNotify('error', 'Gagal memuat atau mengunduh berkas lampiran.');
                                    }}
                                    className="clay-btn-soft inline-flex min-h-[36px] items-center gap-1.5 !rounded-xl px-3 text-xs font-bold text-[#14274e]"
                                  >
                                    <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>{existing.fileName || 'Berkas Terlampir'}</span>
                                  </button>
                                )}
                                {existing.externalLink && (
                                  <a
                                    href={existing.externalLink}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[#059669]/30 bg-[#059669]/10 px-3 text-xs font-bold text-[#047857]"
                                  >
                                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>Lihat Tautan</span>
                                  </a>
                                )}
                              </div>
                            )}

                            {existing?.teacherNote && (
                              <p className="mt-2.5 text-xs text-[#047857]">
                                <strong>Catatan Guru:</strong> {existing.teacherNote}
                              </p>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                )}

                {subTab === 'REKAP' && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
                      <div className="clay-card-sm p-4">
                        <p className="text-xs font-semibold text-[#14274e]/70">Hari Mengisi Jurnal</p>
                        <p className="mt-1 text-2xl font-extrabold text-[#14274e] tabular-nums">
                          {studentPersonalStats.daysFilled} hari
                        </p>
                      </div>
                      <div className="clay-card-sm p-4">
                        <p className="text-xs font-semibold text-[#14274e]/70">Konsistensi Checklist</p>
                        <p className="mt-1 text-2xl font-extrabold text-[#047857] tabular-nums">
                          {studentPersonalStats.avgPercent}%
                        </p>
                        <p className="mt-0.5 text-[11px] text-[#14274e]/70 tabular-nums">
                          {studentPersonalStats.totalChecks} butir terlaksana
                        </p>
                      </div>
                      <div className="clay-card-sm p-4">
                        <p className="text-xs font-semibold text-[#14274e]/70">Laporan Diterima</p>
                        <p className="mt-1 text-2xl font-extrabold text-[#14274e] tabular-nums">
                          {studentPersonalStats.acceptedReports}/{Math.max(studentPersonalStats.myReports.length, activeProgram.reportPrompts.length)}
                        </p>
                      </div>
                    </div>

                    <div className="clay-card p-5">
                      <h3 className="text-sm font-extrabold text-[#14274e]">
                        Riwayat Pengisian Jurnal Anda
                      </h3>
                      {studentPersonalStats.myJournals.length === 0 ? (
                        <p className="mt-2 text-xs text-[#14274e]/70">
                          Belum ada jurnal harian yang diisi untuk kegiatan ini.
                        </p>
                      ) : (
                        <div className="mt-3 divide-y divide-[#14274e]/10">
                          {studentPersonalStats.myJournals.map((entry) => (
                            <div key={entry.entryId} className="py-2.5 text-xs">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-extrabold text-[#14274e] tabular-nums">
                                  {entry.dateKey}
                                </span>
                                <span className="font-bold text-[#047857] tabular-nums">
                                  {entry.completedChecks.length}/{activeProgram.checklistItems.length} butir
                                </span>
                              </div>
                              {entry.quranReadingNote && (
                                <p className="mt-0.5 text-[#14274e]/80">
                                  Tadarus: {entry.quranReadingNote}
                                </p>
                              )}
                              {entry.reflectionNote && (
                                <p className="mt-0.5 text-[#14274e]/70">{entry.reflectionNote}</p>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )
      )}

      {/* ================================================================= */}
      {/* TEACHER MODAL: BUAT / SESUAIKAN KEGIATAN SITUASIONAL               */}
      {/* ================================================================= */}
      <ThemedModal
        open={programModalOpen}
        title={editingProgram ? 'Sesuaikan Kegiatan Situasional' : 'Buat Kegiatan Situasional Baru'}
        onClose={() => setProgramModalOpen(false)}
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSaveProgramForm} className="space-y-4">
          <div>
            <p className="mb-1.5 text-xs font-extrabold text-[#14274e]">
              Pilih Template Situasional
            </p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(['RAMADHAN', 'PESANTREN_KILAT', 'PHBI', 'CUSTOM'] as const).map((presetKey) => {
                const active = formPreset === presetKey;
                return (
                  <button
                    key={presetKey}
                    type="button"
                    onClick={() => handleApplyPresetToForm(presetKey)}
                    className={`min-h-[40px] rounded-xl px-2.5 text-xs font-extrabold transition-colors ${
                      active
                        ? 'bg-[#059669] text-white'
                        : 'border border-[#14274e]/15 bg-[#f4efdf]/55 text-[#14274e] hover:bg-[#f4efdf]'
                    }`}
                  >
                    {SEASONAL_PRESETS[presetKey].label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-extrabold text-[#14274e]">
                Judul Kegiatan
              </label>
              <input
                type="text"
                required
                maxLength={120}
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
                placeholder="Contoh: Kegiatan Ramadhan 1448 H"
                className="min-h-[44px] w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 px-4 text-sm font-bold focus:border-[#059669] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-extrabold text-[#14274e]">
                Keterangan Singkat
              </label>
              <input
                type="text"
                maxLength={240}
                value={formSubtitle}
                onChange={(e) => setFormSubtitle(e.target.value)}
                className="min-h-[44px] w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 px-4 text-xs focus:border-[#059669] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-extrabold text-[#14274e]">
                Tanggal Mulai (Opsional)
              </label>
              <input
                type="date"
                value={formStartDate}
                onChange={(e) => setFormStartDate(e.target.value)}
                className="min-h-[44px] w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 px-4 text-xs font-bold"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-extrabold text-[#14274e]">
                Tanggal Selesai (Opsional)
              </label>
              <input
                type="date"
                value={formEndDate}
                onChange={(e) => setFormEndDate(e.target.value)}
                className="min-h-[44px] w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 px-4 text-xs font-bold"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#14274e]/10 bg-[#f4efdf]/45 p-3">
            <div>
              <p className="text-xs font-extrabold text-[#14274e]">Jenjang Sasaran</p>
              <div className="mt-1.5 flex gap-1.5">
                {(['X', 'XI', 'XII'] as const).map((g) => {
                  const selected = formGrades.includes(g);
                  return (
                    <button
                      key={g}
                      type="button"
                      onClick={() => handleToggleFormGrade(g)}
                      className={`min-h-[36px] min-w-[44px] rounded-xl px-3 text-xs font-extrabold ${
                        selected
                          ? 'bg-[#14274e] text-[#f4efdf]'
                          : 'border border-[#14274e]/15 bg-white text-[#14274e]'
                      }`}
                    >
                      {g}
                    </button>
                  );
                })}
              </div>
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-xs font-extrabold text-[#14274e]">
              <input
                type="checkbox"
                checked={formVisible}
                onChange={(e) => setFormVisible(e.target.checked)}
                className="h-4 w-4 accent-[#059669]"
              />
              <span>Tampilkan Menu di Akun Siswa</span>
            </label>
          </div>

          {/* Checklist Editor */}
          <div>
            <p className="mb-1.5 text-xs font-extrabold text-[#14274e]">
              Butir Checklist Jurnal Harian ({formChecklist.length}/20)
            </p>
            <div className="space-y-1.5">
              {formChecklist.map((item, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="text"
                    maxLength={120}
                    value={item}
                    onChange={(e) =>
                      setFormChecklist((prev) =>
                        prev.map((x, i) => (i === idx ? e.target.value : x))
                      )
                    }
                    className="min-h-[40px] flex-1 rounded-xl border border-[#14274e]/15 bg-white px-3 text-xs font-semibold"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setFormChecklist((prev) => prev.filter((_, i) => i !== idx))
                    }
                    aria-label="Hapus butir checklist"
                    className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-[#dc2626] hover:bg-[#dc2626]/10"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              ))}
              {formChecklist.length < 20 && (
                <div className="flex gap-2">
                  <input
                    type="text"
                    maxLength={120}
                    value={newCheckInput}
                    onChange={(e) => setNewCheckInput(e.target.value)}
                    placeholder="Tambah butir checklist harian..."
                    className="min-h-[40px] flex-1 rounded-xl border border-[#14274e]/15 bg-[#f4efdf]/35 px-3 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!newCheckInput.trim()) return;
                      setFormChecklist((prev) => [...prev, newCheckInput.trim().slice(0, 120)]);
                      setNewCheckInput('');
                    }}
                    className="min-h-[40px] rounded-xl bg-[#14274e] px-3.5 text-xs font-bold text-[#f4efdf]"
                  >
                    Tambah
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Prompts Editor */}
          <div>
            <p className="mb-1.5 text-xs font-extrabold text-[#14274e]">
              Tugas / Laporan Situasional ({formPrompts.length}/10)
            </p>
            <div className="space-y-1.5">
              {formPrompts.map((item, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="text"
                    maxLength={120}
                    value={item}
                    onChange={(e) =>
                      setFormPrompts((prev) =>
                        prev.map((x, i) => (i === idx ? e.target.value : x))
                      )
                    }
                    className="min-h-[40px] flex-1 rounded-xl border border-[#14274e]/15 bg-white px-3 text-xs font-semibold"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setFormPrompts((prev) => prev.filter((_, i) => i !== idx))
                    }
                    aria-label="Hapus judul laporan"
                    className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-[#dc2626] hover:bg-[#dc2626]/10"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              ))}
              {formPrompts.length < 10 && (
                <div className="flex gap-2">
                  <input
                    type="text"
                    maxLength={120}
                    value={newPromptInput}
                    onChange={(e) => setNewPromptInput(e.target.value)}
                    placeholder="Tambah tugas / laporan kegiatan..."
                    className="min-h-[40px] flex-1 rounded-xl border border-[#14274e]/15 bg-[#f4efdf]/35 px-3 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!newPromptInput.trim()) return;
                      setFormPrompts((prev) => [...prev, newPromptInput.trim().slice(0, 120)]);
                      setNewPromptInput('');
                    }}
                    className="min-h-[40px] rounded-xl bg-[#14274e] px-3.5 text-xs font-bold text-[#f4efdf]"
                  >
                    Tambah
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => setProgramModalOpen(false)}
              className="clay-btn-soft min-h-[44px] w-full px-4 text-xs font-bold text-[#14274e] sm:w-auto"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={savingProgram}
              className="clay-btn-emerald min-h-[44px] w-full px-5 text-xs font-extrabold disabled:opacity-50 sm:w-auto"
            >
              {savingProgram ? 'Menyimpan...' : 'Simpan Kegiatan'}
            </button>
          </div>
        </form>
      </ThemedModal>

      {/* ================================================================= */}
      {/* TEACHER MODAL: PERIKSA LAPORAN SISWA                              */}
      {/* ================================================================= */}
      <ThemedModal
        open={Boolean(reviewingReport)}
        title={`Periksa Laporan — ${reviewingReport?.studentName || ''}`}
        onClose={() => setReviewingReport(null)}
        maxWidthClass="max-w-md"
      >
        {reviewingReport && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!onReviewReport) return;
              setSavingReview(true);
              try {
                await onReviewReport(
                  reviewingReport.reportId,
                  reviewStatusDraft,
                  reviewNoteDraft
                );
                setReviewingReport(null);
              } finally {
                setSavingReview(false);
              }
            }}
            className="space-y-4"
          >
            <div className="rounded-2xl bg-[#f4efdf]/60 p-3 text-xs text-[#14274e]">
              <p className="font-extrabold">{reviewingReport.promptTitle}</p>
              {reviewingReport.summaryText && (
                <p className="mt-1 leading-relaxed">{reviewingReport.summaryText}</p>
              )}
            </div>

            <div>
              <p className="mb-1.5 text-xs font-extrabold text-[#14274e]">Status Pemeriksaan</p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setReviewStatusDraft('DITERIMA')}
                  className={`min-h-[42px] rounded-xl text-xs font-extrabold ${
                    reviewStatusDraft === 'DITERIMA'
                      ? 'bg-[#059669] text-white'
                      : 'border border-[#14274e]/15 bg-white text-[#14274e]'
                  }`}
                >
                  Diterima
                </button>
                <button
                  type="button"
                  onClick={() => setReviewStatusDraft('PERLU_LENGKAPI')}
                  className={`min-h-[42px] rounded-xl text-xs font-extrabold ${
                    reviewStatusDraft === 'PERLU_LENGKAPI'
                      ? 'bg-[#dc2626] text-white'
                      : 'border border-[#14274e]/15 bg-white text-[#14274e]'
                  }`}
                >
                  Perlu Dilengkapi
                </button>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-extrabold text-[#14274e]">
                Catatan Pembinaan Guru (Opsional)
              </label>
              <textarea
                rows={3}
                maxLength={300}
                value={reviewNoteDraft}
                onChange={(e) => setReviewNoteDraft(e.target.value)}
                placeholder="Berikan apresiasi atau arahan pelengkap untuk siswa..."
                className="w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 p-3 text-xs focus:border-[#059669] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setReviewingReport(null)}
                className="clay-btn-soft min-h-[42px] px-4 text-xs font-bold text-[#14274e]"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingReview}
                className="clay-btn-emerald min-h-[42px] px-5 text-xs font-extrabold"
              >
                {savingReview ? 'Menyimpan...' : 'Simpan Pemeriksaan'}
              </button>
            </div>
          </form>
        )}
      </ThemedModal>

      {/* ================================================================= */}
      {/* STUDENT MODAL: KIRIM / PERBARUI LAPORAN SITUASIONAL               */}
      {/* ================================================================= */}
      <ThemedModal
        open={Boolean(reportModalTarget)}
        title={`Kirim Laporan — ${reportModalTarget?.promptTitle || ''}`}
        onClose={() => setReportModalTarget(null)}
        maxWidthClass="max-w-lg"
      >
        {reportModalTarget && (
          <form onSubmit={handleSubmitStudentReport} className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-extrabold text-[#14274e]">
                Ringkasan / Catatan Laporan
              </label>
              <textarea
                rows={4}
                maxLength={1200}
                value={reportSummaryDraft}
                onChange={(e) => setReportSummaryDraft(e.target.value)}
                placeholder="Tuliskan ringkasan materi kultum, progres tadarus, atau catatan kegiatan Anda..."
                className="w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 p-3 text-sm focus:border-[#059669] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="rounded-2xl border-2 border-dashed border-[#14274e]/20 bg-[#f4efdf]/45 p-4 text-center">
              <input
                id="seasonal-report-file"
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx"
                onChange={(e) => setReportFileDraft(e.target.files?.[0] || null)}
                className="sr-only"
              />
              {!reportFileDraft ? (
                <label
                  htmlFor="seasonal-report-file"
                  className="flex cursor-pointer flex-col items-center gap-1.5"
                >
                  <UploadCloud className="h-5 w-5 text-[#059669]" aria-hidden="true" />
                  <span className="text-xs font-extrabold text-[#14274e]">
                    Unggah Foto Dokumentasi atau PDF (Opsional)
                  </span>
                  <span className="text-[11px] text-[#14274e]/70">
                    Maksimal 25 MB. Foto diperkecil otomatis.
                  </span>
                  {reportModalTarget.existing?.fileName && (
                    <span className="mt-1 text-[11px] font-bold text-[#047857]">
                      Berkas sebelumnya: {reportModalTarget.existing.fileName}
                    </span>
                  )}
                </label>
              ) : (
                <div className="flex items-center justify-between gap-2 text-left">
                  <div className="flex min-w-0 items-center gap-2">
                    {reportFileDraft.type.startsWith('image/') ? (
                      <ImageIcon className="h-4 w-4 shrink-0 text-[#059669]" aria-hidden="true" />
                    ) : (
                      <FileText className="h-4 w-4 shrink-0 text-[#059669]" aria-hidden="true" />
                    )}
                    <span className="truncate text-xs font-extrabold text-[#14274e]">
                      {reportFileDraft.name}
                    </span>
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-[#059669]" aria-hidden="true" />
                  </div>
                  <button
                    type="button"
                    onClick={() => setReportFileDraft(null)}
                    className="text-xs font-bold text-[#dc2626]"
                  >
                    Hapus
                  </button>
                </div>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-extrabold text-[#14274e]">
                Atau Tautan Dokumen (Opsional)
              </label>
              <input
                type="url"
                maxLength={500}
                value={reportLinkDraft}
                onChange={(e) => setReportLinkDraft(e.target.value)}
                placeholder="https://..."
                className="min-h-[44px] w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 px-4 text-sm focus:border-[#059669] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setReportModalTarget(null)}
                className="clay-btn-soft min-h-[44px] px-4 text-xs font-bold text-[#14274e]"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submittingReport}
                className="clay-btn-emerald min-h-[44px] px-5 text-xs font-extrabold disabled:opacity-50"
              >
                {submittingReport ? 'Mengirim...' : 'Kirim Laporan'}
              </button>
            </div>
          </form>
        )}
      </ThemedModal>

      <ConfirmDialog
        open={Boolean(deleteConfirmProg)}
        title="Hapus Kegiatan Situasional?"
        description={`Kegiatan "${deleteConfirmProg?.title || ''}" akan disembunyikan dari guru dan siswa.`}
        confirmLabel="Ya, Hapus"
        danger
        onCancel={() => setDeleteConfirmProg(null)}
        onConfirm={async () => {
          if (!deleteConfirmProg || !onDeleteProgram) return;
          await onDeleteProgram(deleteConfirmProg);
          setDeleteConfirmProg(null);
        }}
      />
    </div>
  );
}
