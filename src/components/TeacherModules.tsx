import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import * as XLSX from 'xlsx';
import {
  buildStudentGradeSummary,
  computeAutoPredicateThresholds,
  computeLateSubmissionPenalty,
  computePredicateLetter,
  computeTaskEffectiveScore,
  computeUhEffectiveScore,
  formatWibDateTime,
  getIndonesianCurrentSemester,
  getIndonesianSemesterPeriodLabel,
  getKkmForGrade,
  getPredicateThresholdsForGrade,
  isPracticeOnlyAssessment,
  neutralizeSpreadsheetFormula,
  parseIndonesianAcademicYear,
  sanitizePaiArticleHtml,
  sortSchoolClasses,
  sortSemestersIndonesian,
  sortStudentsAlphabetically,
  suggestNextIndonesianSemester,
} from '../lib/gradingEngine';
import {
  downloadAuthenticatedUrl,
  openProtectedFile,
  fetchProtectedFileBlobUrl,
  uploadFileToBackendOrDrive,
} from '../lib/driveUploadClient';
import type {
  ActiveSession,
  AssessmentRecord,
  AssessmentScoreRecord,
  ChapterRecord,
  ClassDeadlineRecord,
  ClassScheduleRecord,
  ContentMode,
  GradeLevel,
  MaterialRecord,
  MediaType,
  PaiWorkspaceData,
  QuestionBankItemRecord,
  QuestionBankRecord,
  QuestionPacketType,
  ReportGradeRecord,
  ReportTeacherNoteRecord,
  SemesterRecord,
  StoredFileRecord,
  StudentRecord,
  SubmissionRecord,
  SystemSettingRecord,
  TaskGroupRecord,
  TeacherRecord,
  TrashItemRecord,
  UhAnswerKeyRecord,
  UhQuestionRecord,
} from '../types/domain';
import { CBT_CONFIG } from '../config/cbtConfig';
import { EXTERNAL_PAI_QUESTION_BANKS } from '../data/cbtQuestionBank';
import {
  downloadCbtQuestionTemplateJson,
  downloadCbtQuestionTemplateXlsx,
  exportQuestionBankToXlsx,
  parseImportedCbtQuestions,
} from '../lib/cbtTemplateUtils';
import {
  auth,
  connectAnyGoogleDriveAccount,
  connectGoogleWorkspaceDocs,
  getWorkspaceAccessToken,
} from '../lib/firebase';
import {
  extractGoogleDocId,
  fetchAndConvertGoogleDoc,
  fetchPublicGoogleDocFallback,
  WorkspaceAuthRequiredError,
} from '../services/googleDocsService';
import {
  GoogleDocsMaterialPanel,
  VisualArticleEditor,
} from './GoogleDocsMaterialComposer';
import {
  ArabicAwareText,
  ConfirmDialog,
  MaterialEmbedViewer,
  PageHeader,
  ThemedDateTimePicker,
  ThemedModal,
  ThemedSelectButton,
} from './SharedUI';
import type { TeacherProfileSaveInput } from './ProfileView';
import {
  buildBackupRestorePlan,
  commitBackupRestoreToFirestore,
  parseBackupFile,
  type BackupRestoreResult,
  type ParsedBackupEnvelope,
} from '../services/backupRestoreService';

export interface WorkspaceHandlers {
  isReadOnlySemester: boolean;
  teacherUid: string;
  actorName: string;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
  onSaveChapter: (chapter: ChapterRecord, isNew: boolean) => Promise<void>;
  onBulkSaveChapters: (chapters: ChapterRecord[]) => Promise<void>;
  onSoftDeleteEntity: (
    entityType: TrashItemRecord['entityType'],
    entityId: string,
    titleSnapshot: string
  ) => Promise<void>;
  onRestoreTrashItem: (trash: TrashItemRecord) => Promise<void>;
  onPermanentDeleteTrashItems: (items: TrashItemRecord[]) => Promise<void>;
  onSaveMaterial: (material: MaterialRecord, newFile?: StoredFileRecord) => Promise<void>;
  onSaveAssessment: (
    assessment: AssessmentRecord,
    deadlines: ClassDeadlineRecord[]
  ) => Promise<void>;
  onSaveTaskGroupsBatch?: (
    assessmentId: string,
    classId: string,
    groups: TaskGroupRecord[],
    deletedGroupIds: string[]
  ) => Promise<void>;
  onSaveQuestionWithKey: (
    question: UhQuestionRecord,
    answerKey: UhAnswerKeyRecord
  ) => Promise<void>;
  onSaveQuestionsBatch?: (
    questions: UhQuestionRecord[],
    answerKeys: UhAnswerKeyRecord[]
  ) => Promise<void>;
  onSaveQuestionBank?: (
    bank: QuestionBankRecord,
    items: QuestionBankItemRecord[]
  ) => Promise<void>;
  onDeleteQuestionBank?: (bankId: string) => Promise<void>;
  onDeleteQuestion: (questionId: string) => Promise<void>;
  onUpdateSubmission: (submission: SubmissionRecord, updatedScore?: AssessmentScoreRecord) => Promise<void>;
  onReopenUhAttempt: (attemptId: string) => Promise<void>;
  onSaveScoresBatch: (scores: AssessmentScoreRecord[], publishDeadlineIds?: string[]) => Promise<void>;
  onSaveReportAdjustment: (
    report: ReportGradeRecord,
    privateNote?: ReportTeacherNoteRecord
  ) => Promise<void>;
  onSaveSettings: (settings: SystemSettingRecord) => Promise<void>;
  onSaveTeacher: (teacher: TeacherRecord) => Promise<void>;
  onSaveSchedule: (schedule: ClassScheduleRecord) => Promise<void>;
  onDeleteSchedule: (scheduleId: string) => Promise<void>;
  onCreateSemester: (academicYearLabel: string, term: 'GANJIL' | 'GENAP') => Promise<void>;
  onSwitchActiveSemester: (semesterId: string) => void;
  onDeleteEmptySemester?: (semesterId: string) => Promise<void>;
  onNormalizeSemesters?: () => Promise<void>;
  onCloseSemester: (semester: SemesterRecord, backupArchiveFileName?: string, sha256?: string) => Promise<void>;
  onRecordBackupArchive: (fileName: string, sha256: string, recordCount: number) => Promise<void>;
  onUpdateOwnProfileName?: (newDisplayName: string) => Promise<void>;
  onUpdateFullTeacherProfile?: (
    profile: TeacherProfileSaveInput,
    uploadedFile?: StoredFileRecord
  ) => Promise<void>;
  onSyncGoogleProfileName?: () => Promise<string | null>;
}

const DAY_NAMES: Record<number, string> = {
  1: 'Senin',
  2: 'Selasa',
  3: 'Rabu',
  4: 'Kamis',
  5: 'Jumat',
  6: 'Sabtu',
  7: 'Minggu',
};

function computeNextDateForSchedule(sch: ClassScheduleRecord): string {
  const now = new Date();
  const jsCurrentDay = now.getDay() === 0 ? 7 : now.getDay(); // 1=Mon..7=Sun
  let deltaDays = sch.dayOfWeek - jsCurrentDay;
  if (deltaDays <= 0) deltaDays += 7;
  const candidate = new Date(now.getTime() + deltaDays * 24 * 60 * 60 * 1000);
  const [hh, mm] = sch.endTime.split(':').map((n) => parseInt(n, 10));
  candidate.setHours(
    Number.isNaN(hh) ? 23 : hh,
    Number.isNaN(mm) ? 55 : Math.floor(mm / 5) * 5,
    0,
    0
  );
  return candidate.toISOString();
}

function computeNextScheduleDeadlineIso(
  classId: string,
  schedules: ClassScheduleRecord[],
  semesterId?: string
): string {
  const classScheds = schedules.filter(
    (s) => s.classId === classId && (!semesterId || s.semesterId === semesterId)
  );
  const now = new Date();
  if (classScheds.length === 0) {
    const nextWeek = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    nextWeek.setHours(23, 55, 0, 0);
    return nextWeek.toISOString();
  }

  let bestIso = '';
  for (const sch of classScheds) {
    const iso = computeNextDateForSchedule(sch);
    if (!bestIso || new Date(iso).getTime() < new Date(bestIso).getTime()) {
      bestIso = iso;
    }
  }
  return bestIso || now.toISOString();
}

/* ============================================================================
 * 1. MODUL BAB & BAHAN AJAR (BR-31, BR-37, BR-44, BR-45, EC-25)
 * ========================================================================== */
export function MaterialsModule({
  data,
  handlers,
}: {
  data: PaiWorkspaceData;
  handlers: WorkspaceHandlers;
}) {
  const [selectedGrade, setSelectedGrade] = useState<GradeLevel>('X');
  const [chapterModalOpen, setChapterModalOpen] = useState(false);
  const [editingChapter, setEditingChapter] = useState<ChapterRecord | null>(null);
  const [chTitle, setChTitle] = useState('');
  const [chSummary, setChSummary] = useState('');

  // Bulk & Copy Chapters
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState('');

  // Material Editor Modal + Local Draft per Chapter (BR-45)
  type MaterialComposerTab = 'GOOGLE_DOCS' | 'VISUAL_NOTE' | 'EMBED_LINK' | 'DRIVE_FILE';
  const [matModalOpen, setMatModalOpen] = useState(false);
  const [activeChapterId, setActiveChapterId] = useState('');
  const [editingMaterial, setEditingMaterial] = useState<MaterialRecord | null>(null);
  const [composerTab, setComposerTab] = useState<MaterialComposerTab>('GOOGLE_DOCS');
  const [matTitle, setMatTitle] = useState('');
  const [matMode, setMatMode] = useState<ContentMode>('ARTICLE');
  const [matMediaType, setMatMediaType] = useState<MediaType>('ARTIKEL');
  const [matUrl, setMatUrl] = useState('');
  const [linkedDocUrl, setLinkedDocUrl] = useState('');
  const [matHtml, setMatHtml] = useState('');
  const [matPublished, setMatPublished] = useState(true);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [uploadedFileMeta, setUploadedFileMeta] = useState<StoredFileRecord | null>(null);
  const [hasSavedLocalDraft, setHasSavedLocalDraft] = useState(false);
  const [syncingMaterialId, setSyncingMaterialId] = useState<string | null>(null);

  const activeChapters = useMemo(
    () =>
      data.chapters
        .filter(
          (c) =>
            c.semesterId === data.activeSemesterId &&
            c.gradeLevel === selectedGrade &&
            !c.deletedAtIso
        )
        .sort((a, b) => a.orderIndex - b.orderIndex),
    [data.chapters, data.activeSemesterId, selectedGrade]
  );

  const draftStorageKey = activeChapterId
    ? `pai_draft_material_${data.activeSemesterId}_${activeChapterId}`
    : '';

  useEffect(() => {
    if (!draftStorageKey) {
      setHasSavedLocalDraft(false);
      return;
    }
    setHasSavedLocalDraft(Boolean(localStorage.getItem(draftStorageKey)));
  }, [draftStorageKey, matModalOpen]);

  const selectComposerTab = (tab: MaterialComposerTab) => {
    setComposerTab(tab);
    if (tab === 'GOOGLE_DOCS' || tab === 'VISUAL_NOTE') {
      setMatMode('ARTICLE');
      setMatMediaType('ARTIKEL');
    } else if (tab === 'EMBED_LINK') {
      setMatMode('EMBED_LINK');
      if (matMediaType === 'ARTIKEL') setMatMediaType('VIDEO');
    } else {
      setMatMode('DRIVE_FILE');
      setMatMediaType('PDF');
    }
  };

  const openNewMaterialModal = (chapterId: string) => {
    setActiveChapterId(chapterId);
    setEditingMaterial(null);
    const savedRaw = localStorage.getItem(`pai_draft_material_${data.activeSemesterId}_${chapterId}`);
    if (savedRaw) {
      try {
        const parsed = JSON.parse(savedRaw) as {
          title: string;
          mode: ContentMode;
          mediaType: MediaType;
          url: string;
          linkedDocUrl?: string;
          html: string;
          composerTab?: MaterialComposerTab;
        };
        const restoredMode = parsed.mode || 'ARTICLE';
        const restoredDocUrl =
          parsed.linkedDocUrl ||
          (restoredMode === 'ARTICLE' && parsed.url && extractGoogleDocId(parsed.url)
            ? parsed.url
            : '');
        const restoredTab: MaterialComposerTab =
          parsed.composerTab ||
          (restoredMode === 'EMBED_LINK'
            ? 'EMBED_LINK'
            : restoredMode === 'DRIVE_FILE'
              ? 'DRIVE_FILE'
              : restoredDocUrl
                ? 'GOOGLE_DOCS'
                : 'VISUAL_NOTE');

        setMatTitle(parsed.title || '');
        setMatMode(restoredMode);
        setMatMediaType(parsed.mediaType || 'ARTIKEL');
        setMatUrl(restoredMode === 'EMBED_LINK' ? parsed.url || '' : '');
        setLinkedDocUrl(restoredDocUrl);
        setMatHtml(parsed.html || '');
        setComposerTab(restoredTab);
        setMatPublished(true);
        setUploadedFileMeta(null);
        setMatModalOpen(true);
        handlers.onNotify('info', 'Draf lokal bab ini dipulihkan otomatis.');
        return;
      } catch {
        // Ignore corrupt draft
      }
    }
    setMatTitle('');
    setMatMode('ARTICLE');
    setMatMediaType('ARTIKEL');
    setComposerTab('GOOGLE_DOCS');
    setMatUrl('');
    setLinkedDocUrl('');
    setMatHtml('');
    setMatPublished(true);
    setUploadedFileMeta(null);
    setMatModalOpen(true);
  };

  const openEditMaterialModal = (mat: MaterialRecord) => {
    setActiveChapterId(mat.chapterId);
    setEditingMaterial(mat);
    setMatTitle(mat.title);
    setMatMode(mat.contentMode);
    setMatMediaType(mat.mediaType);
    const linkedDocId =
      mat.contentMode === 'ARTICLE' && mat.externalUrl
        ? extractGoogleDocId(mat.externalUrl)
        : null;
    if (mat.contentMode === 'ARTICLE') {
      setComposerTab(linkedDocId ? 'GOOGLE_DOCS' : 'VISUAL_NOTE');
      setLinkedDocUrl(linkedDocId ? mat.externalUrl || '' : '');
      setMatUrl('');
    } else if (mat.contentMode === 'EMBED_LINK') {
      setComposerTab('EMBED_LINK');
      setMatUrl(mat.externalUrl || '');
      setLinkedDocUrl('');
    } else {
      setComposerTab('DRIVE_FILE');
      setMatUrl('');
      setLinkedDocUrl('');
    }
    setMatHtml(mat.sanitizedArticleHtml || '');
    setMatPublished(mat.isPublished);
    setUploadedFileMeta(null);
    setMatModalOpen(true);
  };

  const handleSaveLocalDraft = () => {
    if (!draftStorageKey) return;
    localStorage.setItem(
      draftStorageKey,
      JSON.stringify({
        title: matTitle,
        mode: matMode,
        mediaType: matMediaType,
        url: matMode === 'EMBED_LINK' ? matUrl : '',
        linkedDocUrl,
        html: matHtml,
        composerTab,
      })
    );
    setHasSavedLocalDraft(true);
    handlers.onNotify('info', 'Draf bahan ajar berhasil tersimpan di perangkat ini.');
  };

  const handleDiscardLocalDraft = () => {
    if (draftStorageKey) {
      localStorage.removeItem(draftStorageKey);
    }
    setHasSavedLocalDraft(false);
    setMatTitle('');
    setMatUrl('');
    setLinkedDocUrl('');
    setMatHtml('');
    handlers.onNotify('info', 'Draf lokal bab ini telah dibuang.');
  };

  const uploadAttachmentInternal = async (
    file: File,
    category: 'MATERIAL_ATTACHMENT' | 'ARTICLE_INLINE_MEDIA'
  ): Promise<StoredFileRecord | null> => {
    if (file.size > 25 * 1024 * 1024) {
      handlers.onNotify('error', 'Ukuran berkas melebihi batas maksimal 25 MB.');
      return null;
    }
    setUploadingFile(true);
    try {
      const requestId = `req_mat_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const uploaded = await uploadFileToBackendOrDrive({
        file,
        category,
        semesterId: data.activeSemesterId,
        uploadedByUid: handlers.teacherUid,
        isPinned: true,
        requestId,
      });

      const stored: StoredFileRecord = {
        fileId: uploaded.fileId,
        driveFileId: uploaded.driveFileId,
        teacherUid: handlers.teacherUid,
        semesterId: data.activeSemesterId,
        category,
        retentionPolicy: 'PERMANENT',
        isPinned: true,
        originalName: uploaded.originalName,
        mimeType: uploaded.mimeType,
        sizeBytes: uploaded.sizeBytes,
        status: 'ACTIVE',
      };

      if (category === 'MATERIAL_ATTACHMENT') {
        setUploadedFileMeta(stored);
        if (!matTitle.trim()) setMatTitle(stored.originalName.replace(/\.[^.]+$/, ''));
        handlers.onNotify('success', 'Berkas bahan ajar tersimpan permanen di penyimpanan pemilik.');
      } else {
        handlers.onNotify('success', 'Gambar materi berhasil disisipkan (dilindungi permanen).');
      }
      return stored;
    } catch (err) {
      console.warn('Upload bahan ajar gagal:', err);
      handlers.onNotify(
        'error',
        err instanceof Error
          ? err.message
          : 'Terjadi gangguan koneksi saat mengirim berkas ke server. Pastikan jaringan stabil lalu coba lagi.'
      );
      return null;
    } finally {
      setUploadingFile(false);
    }
  };

  const handleUploadVisualInlineImage = async (file: File): Promise<string | null> => {
    const stored = await uploadAttachmentInternal(file, 'ARTICLE_INLINE_MEDIA');
    if (!stored) return null;
    return `/api/files/${stored.fileId}/download`;
  };

  const handleQuickSyncMaterialFromDocs = async (mat: MaterialRecord) => {
    if (!mat.externalUrl) return;
    setSyncingMaterialId(mat.materialId);
    try {
      let token = getWorkspaceAccessToken();
      if (!token) {
        try {
          const connected = await connectGoogleWorkspaceDocs();
          token = connected.accessToken;
        } catch (connErr) {
          // Coba muat lewat fallback tautan Google Docs yang dibagikan
          try {
            const fallbackParsed = await fetchPublicGoogleDocFallback(mat.externalUrl);
            await handlers.onSaveMaterial({
              ...mat,
              sanitizedArticleHtml: fallbackParsed.html,
            });
            handlers.onNotify(
              'success',
              `Materi "${mat.title}" berhasil disinkronkan dari tautan Google Docs.`
            );
            return;
          } catch {
            throw connErr;
          }
        }
      }
      const parsed = await fetchAndConvertGoogleDoc(token, mat.externalUrl);
      await handlers.onSaveMaterial({
        ...mat,
        sanitizedArticleHtml: parsed.html,
      });
      handlers.onNotify('success', `Materi "${mat.title}" berhasil disinkronkan dari Google Docs.`);
    } catch (err) {
      if (err instanceof WorkspaceAuthRequiredError) {
        try {
          const reconnected = await connectGoogleWorkspaceDocs();
          const parsed = await fetchAndConvertGoogleDoc(
            reconnected.accessToken,
            mat.externalUrl
          );
          await handlers.onSaveMaterial({
            ...mat,
            sanitizedArticleHtml: parsed.html,
          });
          handlers.onNotify('success', `Materi "${mat.title}" berhasil disinkronkan dari Google Docs.`);
          return;
        } catch (retryErr) {
          const retryMsg = retryErr instanceof Error ? retryErr.message : String(retryErr);
          if (!retryMsg.includes('auth/popup-closed-by-user')) {
            handlers.onNotify('error', 'Gagal menghubungkan ulang Google Docs.');
          }
          return;
        }
      }
      const msg = err instanceof Error ? err.message : String(err);
      if (!msg.includes('auth/popup-closed-by-user')) {
        handlers.onNotify('error', msg || 'Gagal menyinkronkan isi dari Google Docs.');
      }
    } finally {
      setSyncingMaterialId(null);
    }
  };

  const handleSubmitMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!matTitle.trim()) {
      handlers.onNotify('error', 'Judul materi wajib diisi.');
      return;
    }
    if (matMode === 'ARTICLE' && !matHtml.trim() && !linkedDocUrl.trim()) {
      handlers.onNotify(
        'error',
        'Pilih atau buat Google Docs, atau ketik isi materi pada tab Tulis Cepat terlebih dahulu.'
      );
      return;
    }
    if (matMode === 'EMBED_LINK' && !matUrl.trim()) {
      handlers.onNotify('error', 'Masukkan tautan video/dokumen terlebih dahulu.');
      return;
    }
    if (matMode === 'DRIVE_FILE' && !uploadedFileMeta && !editingMaterial?.attachmentFileId) {
      handlers.onNotify('error', 'Pilih berkas materi yang akan diunggah terlebih dahulu.');
      return;
    }

    let finalArticleHtml = matMode === 'ARTICLE' ? sanitizePaiArticleHtml(matHtml) : '';
    if (matMode === 'ARTICLE' && linkedDocUrl.trim() && !finalArticleHtml.trim()) {
      const token = getWorkspaceAccessToken();
      if (token) {
        try {
          const parsed = await fetchAndConvertGoogleDoc(token, linkedDocUrl);
          finalArticleHtml = parsed.html;
        } catch {
          // Biarkan tersimpan dengan tautan Google Docs jika belum sempat diisi
        }
      }
    }

    if (finalArticleHtml.length > 118000) {
      handlers.onNotify(
        'error',
        'Ukuran teks materi terlalu besar. Kurangi jumlah konten atau pisahkan menjadi 2 bagian materi.'
      );
      return;
    }

    const chapterMaterials = data.materials.filter(
      (m) => m.chapterId === activeChapterId && !m.deletedAtIso
    );
    const record: MaterialRecord = {
      materialId: editingMaterial?.materialId || `mat_${Date.now()}`,
      semesterId: data.activeSemesterId,
      chapterId: activeChapterId,
      teacherUid: handlers.teacherUid,
      gradeLevel: selectedGrade,
      contentMode: matMode,
      mediaType:
        matMode === 'ARTICLE'
          ? 'ARTIKEL'
          : matMode === 'DRIVE_FILE'
            ? 'PDF'
            : matMediaType,
      title: matTitle.trim(),
      externalUrl:
        matMode === 'EMBED_LINK'
          ? matUrl.trim()
          : matMode === 'ARTICLE'
            ? linkedDocUrl.trim()
            : '',
      sanitizedArticleHtml: finalArticleHtml,
      attachmentFileId:
        matMode === 'DRIVE_FILE'
          ? uploadedFileMeta?.fileId || editingMaterial?.attachmentFileId || ''
          : '',
      attachmentFileName:
        matMode === 'DRIVE_FILE'
          ? uploadedFileMeta?.originalName || editingMaterial?.attachmentFileName || ''
          : '',
      isPublished: matPublished,
      orderIndex: editingMaterial?.orderIndex || chapterMaterials.length + 1,
    };

    try {
      await handlers.onSaveMaterial(record, uploadedFileMeta || undefined);
      if (draftStorageKey && !editingMaterial) {
        localStorage.removeItem(draftStorageKey);
      }
      setMatModalOpen(false);
    } catch (err) {
      console.error('Gagal menyimpan bahan ajar:', err);
      handlers.onNotify(
        'error',
        'Gagal menyimpan bahan ajar ke database. Periksa koneksi lalu coba tekan Simpan kembali.'
      );
    }
  };

  const handleSaveChapterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chTitle.trim()) return;
    const ch: ChapterRecord = {
      chapterId: editingChapter?.chapterId || `chp_${Date.now()}`,
      semesterId: data.activeSemesterId,
      teacherUid: handlers.teacherUid,
      gradeLevel: selectedGrade,
      orderIndex: editingChapter?.orderIndex || activeChapters.length + 1,
      title: chTitle.trim(),
      summary: chSummary.trim(),
    };
    await handlers.onSaveChapter(ch, !editingChapter);
    setChapterModalOpen(false);
  };

  const handleDeleteChapterGuard = async (ch: ChapterRecord) => {
    const activeMats = data.materials.filter((m) => m.chapterId === ch.chapterId && !m.deletedAtIso);
    const activeTasks = data.assessments.filter((a) => a.chapterId === ch.chapterId && !a.deletedAtIso);
    if (activeMats.length > 0 || activeTasks.length > 0) {
      handlers.onNotify(
        'error',
        `Bab tidak dapat dihapus karena masih memiliki ${activeMats.length} materi dan ${activeTasks.length} penilaian aktif. Hapus atau pindahkan materi & penilaian terlebih dahulu.`
      );
      return;
    }
    await handlers.onSoftDeleteEntity('CHAPTER', ch.chapterId, ch.title);
  };

  const handleMoveChapter = async (idx: number, direction: -1 | 1) => {
    const targetIdx = idx + direction;
    if (targetIdx < 0 || targetIdx >= activeChapters.length) return;
    const a = { ...activeChapters[idx], orderIndex: targetIdx + 1 };
    const b = { ...activeChapters[targetIdx], orderIndex: idx + 1 };
    await handlers.onBulkSaveChapters([a, b]);
  };

  const handleBulkCreateChapters = async () => {
    const lines = bulkText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return;
    const startIdx = activeChapters.length + 1;
    const created: ChapterRecord[] = lines.map((line, i) => ({
      chapterId: `chp_${Date.now()}_${i}`,
      semesterId: data.activeSemesterId,
      teacherUid: handlers.teacherUid,
      gradeLevel: selectedGrade,
      orderIndex: startIdx + i,
      title: line,
      summary: '',
    }));
    await handlers.onBulkSaveChapters(created);
    setBulkText('');
    setBulkOpen(false);
  };

  return (
    <div>
      <PageHeader
        kicker="KURIKULUM & BAHAN AJAR"
        title="Kelola Bab & Materi"
        subtitle="Susun bab pelajaran dan tulis materi langsung memakai Google Docs, editor ringkas visual, atau sematkan video & berkas."
        rightAction={
          !handlers.isReadOnlySemester && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setBulkOpen(true)}
                className="clay-btn-soft min-h-[44px] px-4 text-xs font-bold text-[#14274e] active:scale-[0.97]"
              >
                Tempel Daftar Bab
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingChapter(null);
                  setChTitle('');
                  setChSummary('');
                  setChapterModalOpen(true);
                }}
                className="clay-btn-emerald min-h-[44px] px-5 text-xs font-extrabold active:scale-[0.97]"
              >
                + Tambah Bab Kelas {selectedGrade}
              </button>
            </div>
          )
        }
      />

      {/* Pemilih Jenjang X / XI / XII */}
      <div className="no-scrollbar mb-5 flex items-center gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:pb-0">
        {(['X', 'XI', 'XII'] as GradeLevel[]).map((g) => (
          <button
            key={g}
            type="button"
            onClick={() => setSelectedGrade(g)}
            className={`min-h-[42px] shrink-0 !rounded-full px-5 text-xs font-extrabold transition-all duration-100 active:scale-95 sm:text-sm ${
              selectedGrade === g
                ? 'clay-btn-navy'
                : 'clay-btn-soft text-[#14274e]'
            }`}
          >
            Jenjang Kelas {g}
          </button>
        ))}
      </div>

      <motion.div
        key={selectedGrade}
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.11, ease: [0.22, 1, 0.36, 1] }}
      >
      {activeChapters.length === 0 ? (
        <div className="clay-card border-2 border-dashed border-[#14274e]/15 p-8 text-center">
          <p className="text-base font-bold text-[#14274e]">
            Belum ada Bab pada Jenjang Kelas {selectedGrade}
          </p>
          <p className="mt-1 text-xs text-[#14274e]/70">
            Tambahkan bab pembelajaran terlebih dahulu sebelum menyusun artikel tajwid, video, atau berkas materi.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {activeChapters.map((ch, idx) => {
            const chMats = data.materials
              .filter((m) => m.chapterId === ch.chapterId && !m.deletedAtIso)
              .sort((a, b) => a.orderIndex - b.orderIndex);
            const hasLocalDraft = Boolean(
              localStorage.getItem(`pai_draft_material_${data.activeSemesterId}_${ch.chapterId}`)
            );

            return (
              <div
                key={ch.chapterId}
                className="clay-card p-4 sm:p-5"
              >
                <div className="flex flex-col gap-3 border-b border-[#14274e]/15 pb-4 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <p className="text-xs font-bold text-[#059669] tabular-nums">
                      Urutan Bab #{ch.orderIndex} • Kelas {ch.gradeLevel}
                      {hasLocalDraft ? ' • Memiliki Draf Lokal Belum Terbit' : ''}
                    </p>
                    <h3 className="mt-0.5 text-base font-extrabold text-[#14274e] sm:text-lg">
                      {ch.title}
                    </h3>
                    {ch.summary && (
                      <p className="mt-1 text-xs text-[#14274e]/75">{ch.summary}</p>
                    )}
                  </div>

                  {!handlers.isReadOnlySemester && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleMoveChapter(idx, -1)}
                        disabled={idx === 0}
                        aria-label="Naikkan urutan bab"
                        className="min-h-[42px] min-w-[42px] rounded-full border border-[#14274e]/25 text-xs font-bold active:scale-95 disabled:opacity-30 sm:min-h-[40px] sm:min-w-[40px]"
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMoveChapter(idx, 1)}
                        disabled={idx === activeChapters.length - 1}
                        aria-label="Turunkan urutan bab"
                        className="min-h-[42px] min-w-[42px] rounded-full border border-[#14274e]/25 text-xs font-bold active:scale-95 disabled:opacity-30 sm:min-h-[40px] sm:min-w-[40px]"
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        onClick={() => openNewMaterialModal(ch.chapterId)}
                        className="clay-btn-emerald min-h-[42px] !rounded-full px-4 text-xs font-bold active:scale-[0.98] sm:min-h-[40px]"
                      >
                        + Tambah Materi
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingChapter(ch);
                          setChTitle(ch.title);
                          setChSummary(ch.summary || '');
                          setChapterModalOpen(true);
                        }}
                        className="min-h-[42px] rounded-full border border-[#14274e]/25 px-3.5 text-xs font-bold text-[#14274e] hover:bg-[#f4efdf] active:scale-95 sm:min-h-[40px]"
                      >
                        Ubah
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteChapterGuard(ch)}
                        className="min-h-[42px] rounded-full border border-[#14274e]/25 px-3.5 text-xs font-bold text-red-800 hover:bg-[#ffb4a8]/40 active:scale-95 sm:min-h-[40px]"
                      >
                        Hapus
                      </button>
                    </div>
                  )}
                </div>

                {/* Daftar Materi di Dalam Bab */}
                {chMats.length === 0 ? (
                  <p className="pt-3 text-xs text-[#14274e]/65">
                    Belum ada materi di bab ini. Klik <strong>+ Tambah Materi</strong> untuk menulis
                    artikel, menyematkan video YouTube/Slides, atau mengunggah berkas PDF/PPT.
                  </p>
                ) : (
                  <div className="divide-y divide-[#14274e]/10 pt-2">
                    {chMats.map((m) => {
                      const isGoogleDocsMaterial =
                        m.contentMode === 'ARTICLE' &&
                        Boolean(m.externalUrl && extractGoogleDocId(m.externalUrl));

                      return (
                        <div key={m.materialId} className="py-3.5">
                          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                            <div>
                              <p className="text-xs font-semibold text-[#14274e]/65">
                                {isGoogleDocsMaterial
                                  ? 'Materi Google Docs'
                                  : m.contentMode === 'ARTICLE'
                                    ? 'Artikel Kajian & Tajwid'
                                    : m.contentMode === 'DRIVE_FILE'
                                      ? 'Berkas Google Drive Pemilik (Permanen)'
                                      : `Sematan ${m.mediaType}`}{' '}
                                • {m.isPublished ? 'Terbit untuk Siswa' : 'Disembunyikan'}
                              </p>
                              <h4 className="text-sm font-bold text-[#14274e]">{m.title}</h4>
                            </div>
                            {!handlers.isReadOnlySemester && (
                              <div className="flex flex-wrap items-center gap-2">
                                {isGoogleDocsMaterial && m.externalUrl && (
                                  <>
                                    <a
                                      href={m.externalUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex min-h-[42px] items-center rounded-full border border-[#059669]/30 bg-[#ecfdf5] px-3.5 text-xs font-bold text-[#047857] hover:bg-[#d1fae5] active:scale-95 sm:min-h-[40px]"
                                    >
                                      Buka Docs ↗
                                    </a>
                                    <button
                                      type="button"
                                      disabled={syncingMaterialId === m.materialId}
                                      onClick={() => void handleQuickSyncMaterialFromDocs(m)}
                                      className="min-h-[42px] rounded-full border border-[#059669]/30 bg-white px-3.5 text-xs font-bold text-[#059669] hover:bg-[#ecfdf5] active:scale-95 disabled:opacity-50 sm:min-h-[40px]"
                                    >
                                      {syncingMaterialId === m.materialId
                                        ? 'Menyinkronkan...'
                                        : 'Sinkronkan Docs'}
                                    </button>
                                  </>
                                )}
                                <button
                                  type="button"
                                  onClick={() => openEditMaterialModal(m)}
                                  className="min-h-[42px] rounded-full border border-[#14274e]/20 px-4 text-xs font-bold text-[#14274e] hover:bg-[#f4efdf] active:scale-95 sm:min-h-[40px]"
                                >
                                  Sunting
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handlers.onSoftDeleteEntity('MATERIAL', m.materialId, m.title)
                                  }
                                  className="min-h-[42px] rounded-full border border-[#14274e]/20 px-4 text-xs font-bold text-red-800 hover:bg-[#ffb4a8]/40 active:scale-95 sm:min-h-[40px]"
                                >
                                  Hapus
                                </button>
                              </div>
                            )}
                          </div>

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
                            isGoogleDocsMaterial && (
                              <p className="mt-2 rounded-xl border border-dashed border-[#059669]/30 bg-[#ecfdf5]/40 px-3.5 py-2.5 text-xs text-[#047857]">
                                Dokumen Google Docs sudah tertaut. Klik{' '}
                                <strong>Sinkronkan Docs</strong> setelah menulis di Google Docs agar
                                isinya tampil untuk siswa.
                              </p>
                            )}

                          {m.contentMode === 'EMBED_LINK' && m.externalUrl && (
                            <MaterialEmbedViewer url={m.externalUrl} title={m.title} />
                          )}

                          {m.contentMode === 'DRIVE_FILE' && m.attachmentFileId && (
                            <div className="mt-2.5">
                              <button
                                type="button"
                                onClick={async () => {
                                  const ok = await openProtectedFile(
                                    m.attachmentFileId!,
                                    m.attachmentFileName
                                  );
                                  if (!ok) {
                                    handlers.onNotify(
                                      'error',
                                      'Gagal mengunduh berkas lampiran materi.'
                                    );
                                  }
                                }}
                                className="inline-flex min-h-[42px] items-center rounded-2xl border border-[#14274e]/15 bg-[#f4efdf] px-4 py-2 text-xs font-bold text-[#14274e] transition-colors hover:bg-[#e4d8b4]"
                              >
                                Unduh Berkas: {m.attachmentFileName || 'Lampiran Materi'}
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      </motion.div>

      {/* Modal Tambah / Ubah Bab */}
      <ThemedModal
        open={chapterModalOpen}
        title={editingChapter ? 'Ubah Bab Pembelajaran' : `Tambah Bab Kelas ${selectedGrade}`}
        onClose={() => setChapterModalOpen(false)}
      >
        <form onSubmit={handleSaveChapterSubmit} className="space-y-3.5">
          <div>
            <label className="mb-1 block text-xs font-bold text-[#14274e]">Judul Bab</label>
            <input
              type="text"
              required
              value={chTitle}
              onChange={(e) => setChTitle(e.target.value)}
              placeholder="Contoh: Bab 1: Meraih Kesuksesan dengan Kompetisi dalam Kebaikan"
              className="min-h-[44px] w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 px-4 py-2 text-sm font-semibold focus:border-[#059669] focus:bg-white focus:ring-4 focus:ring-[#059669]/12 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-[#14274e]">
              Ringkasan Capaian Pembelajaran (Opsional)
            </label>
            <textarea
              rows={3}
              value={chSummary}
              onChange={(e) => setChSummary(e.target.value)}
              placeholder="Ringkasan ayat Al-Qur'an, hadis, dan karakter mulia yang dipelajari..."
              className="w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 p-3.5 text-sm focus:border-[#059669] focus:bg-white focus:ring-4 focus:ring-[#059669]/12 focus:outline-none"
            />
          </div>
          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => setChapterModalOpen(false)}
              className="clay-btn-soft min-h-[44px] w-full px-5 text-xs font-bold text-[#14274e] active:scale-[0.97] sm:w-auto"
            >
              Batal
            </button>
            <button
              type="submit"
              className="clay-btn-emerald min-h-[44px] w-full px-5 text-xs font-extrabold active:scale-[0.97] sm:w-auto"
            >
              Simpan Bab
            </button>
          </div>
        </form>
      </ThemedModal>

      {/* Modal Tempel Banyak Bab Sekaligus */}
      <ThemedModal
        open={bulkOpen}
        title={`Tempel Daftar Bab Kelas ${selectedGrade}`}
        onClose={() => setBulkOpen(false)}
      >
        <p className="text-xs text-[#14274e]/80">
          Tuliskan atau tempel daftar judul bab (satu baris untuk satu bab):
        </p>
        <textarea
          rows={5}
          value={bulkText}
          onChange={(e) => setBulkText(e.target.value)}
          placeholder={'Bab 3: Menjalani Hidup Penuh Manfaat dengan Menghindari Foya-foya\nBab 4: Asuransi, Bank, dan Koperasi Syariah'}
          className="mt-3 w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 p-3.5 text-sm focus:border-[#059669] focus:bg-white focus:ring-4 focus:ring-[#059669]/12 focus:outline-none"
        />
        <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={() => setBulkOpen(false)}
            className="clay-btn-soft min-h-[44px] w-full px-5 text-xs font-bold text-[#14274e] active:scale-[0.97] sm:w-auto"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={handleBulkCreateChapters}
            className="clay-btn-emerald min-h-[44px] w-full px-5 text-xs font-extrabold active:scale-[0.97] sm:w-auto"
          >
            Tambahkan Semua Bab
          </button>
        </div>
      </ThemedModal>

      {/* Modal Editor Materi: Google Docs, Tulis Cepat Visual, Video/Link, Unggah Berkas */}
      <ThemedModal
        open={matModalOpen}
        title={editingMaterial ? 'Sunting Bahan Ajar' : 'Tambah Bahan Ajar Baru'}
        onClose={() => setMatModalOpen(false)}
        maxWidthClass="max-w-3xl"
      >
        <form onSubmit={handleSubmitMaterial} className="space-y-4">
          <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-[#14274e]/10 bg-[#f4efdf]/55 p-1.5 sm:grid-cols-4">
            {(
              [
                { id: 'GOOGLE_DOCS', label: '1. Google Docs' },
                { id: 'VISUAL_NOTE', label: '2. Tulis Cepat' },
                { id: 'EMBED_LINK', label: '3. Video / Link' },
                { id: 'DRIVE_FILE', label: '4. Unggah Berkas' },
              ] as Array<{ id: MaterialComposerTab; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => selectComposerTab(tab.id)}
                className={`min-h-[42px] rounded-xl px-2.5 py-2 text-xs font-extrabold transition-colors duration-100 active:scale-[0.98] ${
                  composerTab === tab.id
                    ? 'bg-[#14274e] text-[#f4efdf] shadow-[0_3px_10px_rgba(20,39,78,0.18)]'
                    : 'bg-white/80 text-[#14274e] hover:bg-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-[#14274e]">Judul Materi</label>
            <input
              type="text"
              required
              value={matTitle}
              onChange={(e) => setMatTitle(e.target.value)}
              placeholder="Contoh: Kajian QS. Al-Maidah Ayat 48 & Etos Kerja"
              className="min-h-[44px] w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 px-4 py-2 text-sm font-semibold focus:border-[#059669] focus:bg-white focus:ring-4 focus:ring-[#059669]/12 focus:outline-none"
            />
          </div>

          {composerTab === 'GOOGLE_DOCS' && (
            <GoogleDocsMaterialPanel
              chapterTitle={
                activeChapters.find((c) => c.chapterId === activeChapterId)?.title || ''
              }
              matTitle={matTitle}
              matHtml={matHtml}
              linkedDocUrl={linkedDocUrl}
              onChangeTitle={setMatTitle}
              onChangeHtml={setMatHtml}
              onChangeLinkedDocUrl={setLinkedDocUrl}
              onNotify={handlers.onNotify}
            />
          )}

          {composerTab === 'VISUAL_NOTE' && (
            <VisualArticleEditor
              html={matHtml}
              onChange={setMatHtml}
              uploadingImage={uploadingFile}
              onUploadInlineImage={handleUploadVisualInlineImage}
            />
          )}

          {composerTab === 'EMBED_LINK' && (
            <div className="space-y-3">
              <ThemedSelectButton
                label="Jenis Media Sematan"
                value={matMediaType}
                options={[
                  { value: 'VIDEO', label: 'Video YouTube (Tanpa Autoplay)' },
                  { value: 'SLIDES', label: 'Presentasi Google Slides' },
                  { value: 'PDF', label: 'Dokumen PDF / Google Drive Preview' },
                  { value: 'LINK', label: 'Tautan Sumber Belajar Eksternal' },
                ]}
                onChange={(v) => setMatMediaType(v as MediaType)}
              />
              <div>
                <label className="mb-1 block text-xs font-bold text-[#14274e]">
                  Alamat Tautan (YouTube / Google Drive / Google Slides / PDF)
                </label>
                <input
                  type="url"
                  value={matUrl}
                  onChange={(e) => setMatUrl(e.target.value)}
                  placeholder="https://www.youtube.com/watch?v=..."
                  className="min-h-[44px] w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 px-4 py-2 text-sm focus:border-[#059669] focus:bg-white focus:ring-4 focus:ring-[#059669]/12 focus:outline-none"
                />
              </div>
              {matUrl && <MaterialEmbedViewer url={matUrl} title={matTitle || 'Pratinjau'} />}
            </div>
          )}

          {composerTab === 'DRIVE_FILE' && (
            <div className="rounded-[20px] border border-dashed border-[#14274e]/25 bg-[#f4efdf]/50 p-5">
              <p className="text-xs font-bold text-[#14274e]">
                Unggah Berkas Materi ke Folder Permanen Google Drive Pemilik (Maks. 25 MB)
              </p>
              <p className="mt-1 text-xs text-[#14274e]/75">
                Format didukung: PDF, PPT/PPTX, DOC/DOCX, JPG, atau PNG. Berkas materi ditandai{' '}
                <strong>PERMANENT</strong> sehingga aman dan tidak ikut terhapus 30 hari pasca tutup semester.
              </p>
              <label className="mt-3 inline-flex min-h-[44px] cursor-pointer items-center rounded-2xl bg-[#14274e] px-5 py-2 text-xs font-extrabold text-[#f4efdf] shadow-[0_4px_12px_rgba(20,39,78,0.16)] transition-colors duration-100 active:scale-[0.97]">
                {uploadingFile ? 'Mengunggah...' : 'Pilih Berkas dari Perangkat'}
                <input
                  type="file"
                  accept=".pdf,.doc,.docx,.ppt,.pptx,.xlsx,.jpg,.jpeg,.png,.webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void uploadAttachmentInternal(f, 'MATERIAL_ATTACHMENT');
                  }}
                />
              </label>
              {(uploadedFileMeta || editingMaterial?.attachmentFileName) && (
                <p className="mt-2.5 text-xs font-bold text-[#059669]">
                  Berkas terpilih:{' '}
                  {uploadedFileMeta?.originalName || editingMaterial?.attachmentFileName}
                </p>
              )}
            </div>
          )}

          <div className="flex flex-col gap-3 border-t border-[#14274e]/10 pt-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <label className="flex min-h-[40px] items-center gap-2 text-xs font-bold text-[#14274e]">
              <input
                type="checkbox"
                checked={matPublished}
                onChange={(e) => setMatPublished(e.target.checked)}
                className="h-4 w-4 accent-[#059669]"
              />
              Langsung tampilkan ke siswa
            </label>

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:flex-wrap sm:items-center">
              {!editingMaterial && (
                <>
                  <button
                    type="button"
                    onClick={handleSaveLocalDraft}
                    className="min-h-[44px] w-full rounded-2xl border border-[#c8b78a]/60 bg-[#f4efdf] px-4 text-xs font-bold text-[#14274e] transition-colors duration-100 hover:bg-[#e4d8b4] active:scale-[0.97] sm:w-auto"
                  >
                    Simpan Draf Lokal
                  </button>
                  {hasSavedLocalDraft && (
                    <button
                      type="button"
                      onClick={handleDiscardLocalDraft}
                      className="min-h-[44px] w-full rounded-2xl border border-[#dc2626]/20 bg-[#dc2626]/10 px-3.5 text-xs font-bold text-[#b91c1c] transition-colors duration-100 active:scale-[0.97] sm:w-auto"
                    >
                      Buang Draf
                    </button>
                  )}
                </>
              )}
              <button
                type="button"
                onClick={() => setMatModalOpen(false)}
                className="min-h-[44px] w-full rounded-2xl border border-[#14274e]/15 bg-white px-4 text-xs font-bold text-[#14274e] transition-colors duration-100 hover:bg-[#f4efdf] active:scale-[0.97] sm:w-auto"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={uploadingFile}
                className="min-h-[44px] w-full rounded-2xl bg-[#059669] px-5 text-xs font-extrabold text-white shadow-[0_6px_16px_rgba(5,150,105,0.22)] transition-colors duration-100 hover:bg-[#047857] active:scale-[0.97] sm:w-auto"
              >
                Simpan Materi
              </button>
            </div>
          </div>
        </form>
      </ThemedModal>
    </div>
  );
}

/* ============================================================================
 * 2. MODUL TUGAS, ULANGAN HARIAN & SOAL (BR-11..13, BR-20..27, BR-29, BR-46)
 * ========================================================================== */
export function AssessmentsModule({
  data,
  handlers,
  focusTarget,
  onFocusHandled,
}: {
  data: PaiWorkspaceData;
  handlers: WorkspaceHandlers;
  focusTarget?: { assessmentId: string; classId?: string; studentId?: string } | null;
  onFocusHandled?: () => void;
}) {
  const [gradeFilter, setGradeFilter] = useState<GradeLevel>('X');
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'LATIHAN' | 'UH' | 'TUGAS'>('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingAss, setEditingAss] = useState<AssessmentRecord | null>(null);

  const [assKind, setAssKind] = useState<'TUGAS' | 'LATIHAN' | 'UH'>('TUGAS');
  const [assChapterId, setAssChapterId] = useState('');
  const [assTitle, setAssTitle] = useState('');
  const [assInstructions, setAssInstructions] = useState('');
  const [isGroupTask, setIsGroupTask] = useState(false);
  const [uhMethod, setUhMethod] = useState<'DARING' | 'LURING'>('DARING');
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [latePerDay, setLatePerDay] = useState(data.settings.latePenaltyPerDay);
  const [maxLate, setMaxLate] = useState(data.settings.maxLatePenalty);
  const [classOpenMap, setClassOpenMap] = useState<Record<string, string>>({});
  const [classDueMap, setClassDueMap] = useState<Record<string, string>>({});

  // Task Group Management Modal
  const [groupModalAss, setGroupModalAss] = useState<AssessmentRecord | null>(null);
  const [groupClassId, setGroupClassId] = useState('');
  const [draftGroups, setDraftGroups] = useState<TaskGroupRecord[]>([]);
  const [deletedGroupIds, setDeletedGroupIds] = useState<string[]>([]);
  const [autoGroupSize, setAutoGroupSize] = useState<number>(4);
  const [activeGroupIdForPick, setActiveGroupIdForPick] = useState<string>('');
  const [savingGroupsBusy, setSavingGroupsBusy] = useState(false);

  // Question Builder Modal
  const [questionModalAss, setQuestionModalAss] = useState<AssessmentRecord | null>(null);
  const [qPacket, setQPacket] = useState<QuestionPacketType>('UTAMA');
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null);
  const [qStem, setQStem] = useState('');
  const [optA, setOptA] = useState('');
  const [optB, setOptB] = useState('');
  const [optC, setOptC] = useState('');
  const [optD, setOptD] = useState('');
  const [optE, setOptE] = useState('');
  const [correctOpt, setCorrectOpt] = useState<'A' | 'B' | 'C' | 'D' | 'E'>('A');
  const [explanation, setExplanation] = useState('');
  const [savingQuestionBusy, setSavingQuestionBusy] = useState(false);
  const [quickBankPickId, setQuickBankPickId] = useState('');
  const [quickImportBusy, setQuickImportBusy] = useState(false);

  // Reusable Bank Soal & Template CBT Modal
  const [bankModalOpen, setBankModalOpen] = useState(false);
  const [selectedBankId, setSelectedBankId] = useState('');
  const [bankImportingBusy, setBankImportingBusy] = useState(false);
  const [bankImportTitle, setBankImportTitle] = useState('');
  const [bankImportTopic, setBankImportTopic] = useState('');
  const [assignTargetAssId, setAssignTargetAssId] = useState('');
  const [assignTargetPacket, setAssignTargetPacket] = useState<QuestionPacketType>('LATIHAN');
  const [assigningBankBusy, setAssigningBankBusy] = useState(false);

  // Submissions & Attempts Inspector
  const [inspectAss, setInspectAss] = useState<AssessmentRecord | null>(null);
  const [inspectClassId, setInspectClassId] = useState('');
  const [inspectFilter, setInspectFilter] = useState<
    'ALL' | 'NEEDS_GRADING' | 'GRADED' | 'MISSING'
  >('ALL');
  const [inlineScoreDrafts, setInlineScoreDrafts] = useState<
    Record<string, { raw: string; comment: string }>
  >({});
  const [groupScoreDrafts, setGroupScoreDrafts] = useState<
    Record<string, { raw: string; comment: string }>
  >({});
  const [savingInlineKey, setSavingInlineKey] = useState<string | null>(null);

  const [highlightStudentId, setHighlightStudentId] = useState('');

  // Saat notifikasi tugas diklik, langsung buka pengumpulan tugas yang dimaksud
  useEffect(() => {
    if (!focusTarget) return;
    const targetAss = data.assessments.find((a) => a.assessmentId === focusTarget.assessmentId);
    if (targetAss) {
      setGradeFilter(targetAss.gradeLevel);
      setTypeFilter('ALL');
      setInspectAss(targetAss);
      setInspectClassId(focusTarget.classId || '');
      setInspectFilter('ALL');
      setHighlightStudentId(focusTarget.studentId || '');
    }
    onFocusHandled?.();
  }, [focusTarget]);

  // Gulir ke baris siswa yang dimaksud, lalu sorotan dihapus setelah beberapa detik
  useEffect(() => {
    if (!inspectAss || !highlightStudentId) return;
    const scrollTimer = window.setTimeout(() => {
      document
        .getElementById(`inspect-row-${highlightStudentId}`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 250);
    const clearTimer = window.setTimeout(() => setHighlightStudentId(''), 4000);
    return () => {
      window.clearTimeout(scrollTimer);
      window.clearTimeout(clearTimer);
    };
  }, [inspectAss, inspectClassId, highlightStudentId]);
  const [revisionPromptSub, setRevisionPromptSub] = useState<SubmissionRecord | null>(null);
  const [revisionNoteText, setRevisionNoteText] = useState('');

  const gradeClasses = useMemo(
    () =>
      sortSchoolClasses(
        data.classes.filter(
          (c) =>
            c.semesterId === data.activeSemesterId &&
            c.gradeLevel === gradeFilter &&
            !c.deletedAtIso
        )
      ),
    [data.classes, data.activeSemesterId, gradeFilter]
  );

  const gradeChapters = useMemo(
    () =>
      data.chapters.filter(
        (c) =>
          c.semesterId === data.activeSemesterId &&
          c.gradeLevel === gradeFilter &&
          !c.deletedAtIso
      ),
    [data.chapters, data.activeSemesterId, gradeFilter]
  );

  const assessmentsList = useMemo(
    () =>
      data.assessments.filter(
        (a) =>
          a.semesterId === data.activeSemesterId &&
          a.gradeLevel === gradeFilter &&
          a.type !== 'PAS' &&
          !a.deletedAtIso
      ),
    [data.assessments, data.activeSemesterId, gradeFilter]
  );

  const savedBanks = useMemo(
    () => data.questionBanks || [],
    [data.questionBanks]
  );

  const savedBankItems = data.questionBankItems || [];

  const allCbtTargetAssessments = useMemo(
    () =>
      data.assessments.filter(
        (a) =>
          a.semesterId === data.activeSemesterId &&
          !a.deletedAtIso &&
          (a.type === 'UH' || isPracticeOnlyAssessment(a))
      ),
    [data.assessments, data.activeSemesterId]
  );

  useEffect(() => {
    if (!selectedBankId && savedBanks.length > 0) {
      setSelectedBankId(savedBanks[0].bankId);
    }
  }, [savedBanks, selectedBankId]);

  useEffect(() => {
    if (!assignTargetAssId && allCbtTargetAssessments.length > 0) {
      const firstAss = allCbtTargetAssessments[0];
      setAssignTargetAssId(firstAss.assessmentId);
      setAssignTargetPacket(isPracticeOnlyAssessment(firstAss) ? 'LATIHAN' : 'UTAMA');
    }
  }, [allCbtTargetAssessments, assignTargetAssId]);

  const openCreateAssessment = (kind: 'TUGAS' | 'LATIHAN' | 'UH') => {
    setEditingAss(null);
    setAssKind(kind);
    setAssChapterId(gradeChapters[0]?.chapterId || '');
    setAssTitle('');
    setAssInstructions('');
    setIsGroupTask(false);
    setUhMethod('DARING');
    setDurationMinutes(CBT_CONFIG.defaultUhDurationMinutes);
    setLatePerDay(data.settings.latePenaltyPerDay);
    setMaxLate(data.settings.maxLatePenalty);

    const defaultOpenIso = new Date().toISOString();
    const openDefaults: Record<string, string> = {};
    const dueDefaults: Record<string, string> = {};
    for (const cls of gradeClasses) {
      openDefaults[cls.classId] = defaultOpenIso;
      dueDefaults[cls.classId] = computeNextScheduleDeadlineIso(
        cls.classId,
        data.schedules,
        data.activeSemesterId
      );
    }
    setClassOpenMap(openDefaults);
    setClassDueMap(dueDefaults);
    setModalOpen(true);
  };

  const openEditAssessment = (ass: AssessmentRecord) => {
    setEditingAss(ass);
    setAssKind(
      ass.type === 'TUGAS' ? 'TUGAS' : isPracticeOnlyAssessment(ass) ? 'LATIHAN' : 'UH'
    );
    setAssChapterId(ass.chapterId || '');
    setAssTitle(ass.title);
    setAssInstructions(ass.instructions || '');
    setIsGroupTask(Boolean(ass.isGroupTask));
    setUhMethod(ass.uhMethod === 'LURING' ? 'LURING' : 'DARING');
    setDurationMinutes(ass.durationMinutes || CBT_CONFIG.defaultUhDurationMinutes);
    setLatePerDay(ass.latePenaltyPerDay);
    setMaxLate(ass.maxLatePenalty);

    const openMap: Record<string, string> = {};
    const dueMap: Record<string, string> = {};
    for (const cls of gradeClasses) {
      const existing = data.deadlines.find(
        (d) => d.assessmentId === ass.assessmentId && d.classId === cls.classId
      );
      openMap[cls.classId] = existing?.openAtIso || new Date().toISOString();
      dueMap[cls.classId] =
        existing?.dueAtIso ||
        computeNextScheduleDeadlineIso(cls.classId, data.schedules, data.activeSemesterId);
    }
    setClassOpenMap(openMap);
    setClassDueMap(dueMap);
    setModalOpen(true);
  };

  const loadDraftGroupsForClass = (assId: string, clsId: string) => {
    const existing = (data.taskGroups || []).filter(
      (g) => g.assessmentId === assId && g.classId === clsId
    );
    setDraftGroups(existing.map((g) => ({ ...g, memberStudentIds: [...g.memberStudentIds] })));
    setDeletedGroupIds([]);
    setActiveGroupIdForPick(existing[0]?.groupId || '');
  };

  const openGroupModalForAssessment = (ass: AssessmentRecord, preferredClassId?: string) => {
    const targetCls = preferredClassId || gradeClasses[0]?.classId || '';
    setGroupModalAss(ass);
    setGroupClassId(targetCls);
    if (targetCls) {
      loadDraftGroupsForClass(ass.assessmentId, targetCls);
    } else {
      setDraftGroups([]);
      setDeletedGroupIds([]);
      setActiveGroupIdForPick('');
    }
  };

  const [assConfirmOpen, setAssConfirmOpen] = useState(false);
  const [assSaving, setAssSaving] = useState(false);
  const handleSaveAssessmentForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!assTitle.trim()) return;
    setAssConfirmOpen(true);
  };
  const performSaveAssessmentForm = async () => {
    if (!assTitle.trim()) return;
    const assessmentId =
      editingAss?.assessmentId ||
      `ass_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const dbType = assKind === 'TUGAS' ? 'TUGAS' : 'UH';
    const record: AssessmentRecord = {
      assessmentId,
      semesterId: data.activeSemesterId,
      teacherUid: handlers.teacherUid,
      gradeLevel: gradeFilter,
      type: dbType,
      chapterId: assChapterId || '',
      title: assTitle.trim(),
      instructions: assInstructions.trim(),
      acceptsFile: assKind === 'TUGAS',
      acceptsLink: assKind === 'TUGAS',
      latePenaltyPerDay: assKind === 'TUGAS' ? latePerDay : 0,
      maxLatePenalty: assKind === 'TUGAS' ? maxLate : 0,
      uhMethod: assKind === 'UH' ? uhMethod : 'NONE',
      durationMinutes: assKind === 'UH' && uhMethod === 'DARING' ? durationMinutes : 0,
      shuffleQuestions: assKind !== 'TUGAS' ? CBT_CONFIG.shuffleQuestions : false,
      autoRemedialEnabled: assKind === 'UH',
      remedialWindowDays: data.settings.remedialDays,
      isGroupTask: assKind === 'TUGAS' ? isGroupTask : false,
      isPublished: true,
      sourceBankId: editingAss?.sourceBankId || '',
    };

    const nextDeadlines: ClassDeadlineRecord[] = gradeClasses.map((cls) => {
      const prev = data.deadlines.find(
        (d) => d.assessmentId === assessmentId && d.classId === cls.classId
      );
      return {
        deadlineId: `${assessmentId}_${cls.classId}`,
        assessmentId,
        classId: cls.classId,
        semesterId: data.activeSemesterId,
        teacherUid: handlers.teacherUid,
        openAtIso: classOpenMap[cls.classId] || prev?.openAtIso || new Date().toISOString(),
        dueAtIso:
          classDueMap[cls.classId] ||
          computeNextScheduleDeadlineIso(cls.classId, data.schedules, data.activeSemesterId),
        scoresPublished: prev?.scoresPublished ?? false,
      };
    });

    setAssSaving(true);
    try {
      await handlers.onSaveAssessment(record, nextDeadlines);
      setModalOpen(false);
    } catch (err) {
      handlers.onNotify(
        'error',
        err instanceof Error
          ? err.message
          : 'Gagal menyimpan kartu penilaian ke server. Periksa koneksi Anda.'
      );
    } finally {
      setAssSaving(false);
      setAssConfirmOpen(false);
    }
  };

  const resetQuestionEditorForm = () => {
    setEditingQuestionId(null);
    setQStem('');
    setOptA('');
    setOptB('');
    setOptC('');
    setOptD('');
    setOptE('');
    setCorrectOpt('A');
    setExplanation('');
  };

  const handleAddQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!questionModalAss || savingQuestionBusy) return;
    if (
      !qStem.trim() ||
      !optA.trim() ||
      !optB.trim() ||
      !optC.trim() ||
      !optD.trim() ||
      !optE.trim()
    ) {
      handlers.onNotify(
        'error',
        'Pertanyaan dan seluruh pilihan jawaban A sampai E wajib diisi lengkap.'
      );
      return;
    }

    const existingQs = data.uhQuestions.filter(
      (q) => q.assessmentId === questionModalAss.assessmentId && q.packetType === qPacket
    );
    const existingTarget = editingQuestionId
      ? existingQs.find((q) => q.questionId === editingQuestionId)
      : undefined;
    const questionId =
      editingQuestionId || `q_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const question: UhQuestionRecord = {
      questionId,
      assessmentId: questionModalAss.assessmentId,
      teacherUid: handlers.teacherUid,
      packetType: qPacket,
      orderIndex: existingTarget?.orderIndex ?? existingQs.length + 1,
      stemText: qStem.trim(),
      optionA: optA.trim(),
      optionB: optB.trim(),
      optionC: optC.trim(),
      optionD: optD.trim(),
      optionE: optE.trim(),
    };
    const key: UhAnswerKeyRecord = {
      questionId,
      assessmentId: questionModalAss.assessmentId,
      teacherUid: handlers.teacherUid,
      correctOption: correctOpt,
      explanation: explanation.trim(),
    };

    setSavingQuestionBusy(true);
    try {
      await handlers.onSaveQuestionWithKey(question, key);
      resetQuestionEditorForm();
    } catch (err) {
      handlers.onNotify(
        'error',
        err instanceof Error
          ? err.message
          : 'Gagal menyimpan butir soal ke server. Isian form Anda tetap aman dan dapat disimpan ulang.'
      );
    } finally {
      setSavingQuestionBusy(false);
    }
  };

  const handleImportFileToBank = async (file: File) => {
    if (!handlers.onSaveQuestionBank) return;
    setBankImportingBusy(true);
    try {
      const parsed = await parseImportedCbtQuestions(file, gradeFilter);
      if (parsed.items.length === 0) {
        handlers.onNotify(
          'error',
          parsed.errors[0] || 'Tidak ada butir soal A–E yang valid pada file tersebut.'
        );
        return;
      }
      const bankId = `bank_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const nowIso = new Date().toISOString();
      const bank: QuestionBankRecord = {
        bankId,
        teacherUid: handlers.teacherUid,
        title: bankImportTitle.trim() || parsed.bankTitle,
        gradeLevel: parsed.gradeLevel,
        topic: bankImportTopic.trim() || parsed.topic || 'Pendidikan Agama Islam',
        sourceType: 'TEMPLATE_IMPORT',
        questionCount: parsed.items.length,
        createdAtIso: nowIso,
        updatedAtIso: nowIso,
      };
      const items: QuestionBankItemRecord[] = parsed.items.map((item, idx) => ({
        itemId: `qbi_${Date.now()}_${idx + 1}_${Math.random().toString(36).slice(2, 6)}`,
        bankId,
        teacherUid: handlers.teacherUid,
        orderIndex: idx + 1,
        stemText: item.stemText,
        optionA: item.optionA,
        optionB: item.optionB,
        optionC: item.optionC,
        optionD: item.optionD,
        optionE: item.optionE,
        correctOption: item.correctOption,
        explanation: item.explanation,
      }));
      await handlers.onSaveQuestionBank(bank, items);
      setSelectedBankId(bankId);
      setBankImportTitle('');
      setBankImportTopic('');
      if (parsed.errors.length > 0) {
        handlers.onNotify(
          'info',
          `${items.length} soal berhasil diimpor ke Bank Soal (${parsed.errors.length} baris dilewati karena belum lengkap).`
        );
      }
    } catch (err) {
      handlers.onNotify(
        'error',
        err instanceof Error ? err.message : 'Gagal membaca file impor Bank Soal.'
      );
    } finally {
      setBankImportingBusy(false);
    }
  };

  const handleLoadExternalBankPack = async (packId: string) => {
    if (!handlers.onSaveQuestionBank) return;
    const pack = EXTERNAL_PAI_QUESTION_BANKS.find((p) => p.bankId === packId);
    if (!pack) return;
    setBankImportingBusy(true);
    try {
      const bankId = `bank_${pack.bankId}_${Date.now().toString(36)}`;
      const nowIso = new Date().toISOString();
      const bank: QuestionBankRecord = {
        bankId,
        teacherUid: handlers.teacherUid,
        title: pack.title,
        gradeLevel: pack.gradeLevel,
        topic: pack.topic,
        description: pack.description,
        sourceType: 'EXTERNAL_FILE',
        questionCount: pack.items.length,
        createdAtIso: nowIso,
        updatedAtIso: nowIso,
      };
      const items: QuestionBankItemRecord[] = pack.items.map((item, idx) => ({
        itemId: `qbi_${Date.now()}_${idx + 1}_${Math.random().toString(36).slice(2, 6)}`,
        bankId,
        teacherUid: handlers.teacherUid,
        orderIndex: idx + 1,
        stemText: item.stemText,
        optionA: item.optionA,
        optionB: item.optionB,
        optionC: item.optionC,
        optionD: item.optionD,
        optionE: item.optionE,
        correctOption: item.correctOption,
        explanation: item.explanation,
      }));
      await handlers.onSaveQuestionBank(bank, items);
      setSelectedBankId(bankId);
    } catch (err) {
      handlers.onNotify(
        'error',
        err instanceof Error ? err.message : 'Gagal memuat paket bank soal eksternal.'
      );
    } finally {
      setBankImportingBusy(false);
    }
  };

  const handleApplyBankSourceToAssessment = async (
    sourceId: string,
    targetAssessmentId: string,
    targetPacket: QuestionPacketType
  ) => {
    if (!handlers.onSaveQuestionsBatch || !targetAssessmentId || !sourceId) return;
    const bankItems = savedBankItems.filter((i) => i.bankId === sourceId);
    const externalPack = EXTERNAL_PAI_QUESTION_BANKS.find((p) => p.bankId === sourceId);
    const sourceItems =
      bankItems.length > 0
        ? bankItems
        : externalPack
          ? externalPack.items
          : [];
    if (sourceItems.length === 0) {
      handlers.onNotify('error', 'Bank soal yang dipilih belum memiliki butir soal.');
      return;
    }

    const existingCount = data.uhQuestions.filter(
      (q) => q.assessmentId === targetAssessmentId && q.packetType === targetPacket
    ).length;
    const stamp = Date.now();
    const questions: UhQuestionRecord[] = [];
    const answerKeys: UhAnswerKeyRecord[] = [];
    sourceItems.forEach((item, idx) => {
      const qId = `q_${stamp}_${idx + 1}_${Math.random().toString(36).slice(2, 6)}`;
      questions.push({
        questionId: qId,
        assessmentId: targetAssessmentId,
        teacherUid: handlers.teacherUid,
        packetType: targetPacket,
        orderIndex: existingCount + idx + 1,
        stemText: item.stemText,
        optionA: item.optionA,
        optionB: item.optionB,
        optionC: item.optionC,
        optionD: item.optionD,
        optionE: item.optionE,
      });
      answerKeys.push({
        questionId: qId,
        assessmentId: targetAssessmentId,
        teacherUid: handlers.teacherUid,
        correctOption: item.correctOption,
        explanation: item.explanation || '',
      });
    });

    setAssigningBankBusy(true);
    try {
      await handlers.onSaveQuestionsBatch(questions, answerKeys);
    } catch (err) {
      handlers.onNotify(
        'error',
        err instanceof Error ? err.message : 'Gagal menyalin bank soal ke penilaian tujuan.'
      );
    } finally {
      setAssigningBankBusy(false);
    }
  };

  const handleDirectImportToCurrentAssessment = async (file: File) => {
    if (!questionModalAss || !handlers.onSaveQuestionsBatch) return;
    setQuickImportBusy(true);
    try {
      const parsed = await parseImportedCbtQuestions(file, questionModalAss.gradeLevel);
      if (parsed.items.length === 0) {
        handlers.onNotify(
          'error',
          parsed.errors[0] || 'File tidak berisi butir soal pilihan A–E yang valid.'
        );
        return;
      }
      const existingCount = data.uhQuestions.filter(
        (q) => q.assessmentId === questionModalAss.assessmentId && q.packetType === qPacket
      ).length;
      const stamp = Date.now();
      const questions: UhQuestionRecord[] = [];
      const answerKeys: UhAnswerKeyRecord[] = [];
      parsed.items.forEach((item, idx) => {
        const qId = `q_${stamp}_${idx + 1}_${Math.random().toString(36).slice(2, 6)}`;
        questions.push({
          questionId: qId,
          assessmentId: questionModalAss.assessmentId,
          teacherUid: handlers.teacherUid,
          packetType: qPacket,
          orderIndex: existingCount + idx + 1,
          stemText: item.stemText,
          optionA: item.optionA,
          optionB: item.optionB,
          optionC: item.optionC,
          optionD: item.optionD,
          optionE: item.optionE,
        });
        answerKeys.push({
          questionId: qId,
          assessmentId: questionModalAss.assessmentId,
          teacherUid: handlers.teacherUid,
          correctOption: item.correctOption,
          explanation: item.explanation || '',
        });
      });
      await handlers.onSaveQuestionsBatch(questions, answerKeys);

      // Simpan otomatis ke Bank Soal agar dapat dipakai ulang kapan saja
      if (handlers.onSaveQuestionBank) {
        const bankId = `bank_${stamp}_${Math.random().toString(36).slice(2, 6)}`;
        const nowIso = new Date().toISOString();
        await handlers.onSaveQuestionBank(
          {
            bankId,
            teacherUid: handlers.teacherUid,
            title: `${parsed.bankTitle} (Auto-Arsip)`,
            gradeLevel: parsed.gradeLevel,
            topic: parsed.topic || questionModalAss.title,
            sourceType: 'TEMPLATE_IMPORT',
            questionCount: parsed.items.length,
            createdAtIso: nowIso,
            updatedAtIso: nowIso,
          },
          parsed.items.map((item, idx) => ({
            itemId: `qbi_${stamp}_${idx + 1}_${Math.random().toString(36).slice(2, 6)}`,
            bankId,
            teacherUid: handlers.teacherUid,
            orderIndex: idx + 1,
            stemText: item.stemText,
            optionA: item.optionA,
            optionB: item.optionB,
            optionC: item.optionC,
            optionD: item.optionD,
            optionE: item.optionE,
            correctOption: item.correctOption,
            explanation: item.explanation || '',
          }))
        );
      }
    } catch (err) {
      handlers.onNotify(
        'error',
        err instanceof Error ? err.message : 'Gagal mengimpor file soal ke paket ini.'
      );
    } finally {
      setQuickImportBusy(false);
    }
  };

  const handleTogglePinPortfolio = async (sub: SubmissionRecord) => {
    const nextPinned = !sub.isPinnedPortfolio;
    if (sub.fileId) {
      try {
        const idToken = auth.currentUser ? await auth.currentUser.getIdToken() : '';
        await fetch(`/api/files/${sub.fileId}/pin`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
          },
          body: JSON.stringify({ isPinned: nextPinned }),
        });
      } catch {
        // Continue state update
      }
    }
    await handlers.onUpdateSubmission({
      ...sub,
      isPinnedPortfolio: nextPinned,
    });
    handlers.onNotify(
      'success',
      nextPinned
        ? 'Tugas ditandai Portofolio Terpilih (dilindungi permanen dari pembersihan 30 hari).'
        : 'Tanda portofolio permanen dilepas.'
    );
  };

  const handleToggleWaivePenalty = async (sub: SubmissionRecord) => {
    const nextWaived = !sub.penaltyWaivedByTeacher;
    const targetGrp = sub.groupId
      ? (data.taskGroups || []).find((g) => g.groupId === sub.groupId)
      : undefined;
    const targetMemberIds = targetGrp ? new Set(targetGrp.memberStudentIds) : new Set([sub.studentId]);
    const affectedScores = data.scores.filter(
      (sc) => sc.assessmentId === sub.assessmentId && targetMemberIds.has(sc.studentId)
    );
    const updatedScores = affectedScores.map((existingScore) => {
      const calc = computeTaskEffectiveScore(
        existingScore.rawScore,
        sub.penaltyPercent,
        nextWaived
      );
      return {
        ...existingScore,
        penaltyAppliedPercent: calc.appliedPenaltyPercent,
        effectiveScore: calc.effectiveScore,
      isPublishedToStudent: false,
    };
    });
    await handlers.onUpdateSubmission(
      { ...sub, penaltyWaivedByTeacher: nextWaived },
      updatedScores.length === 1 ? updatedScores[0] : undefined
    );
    if (updatedScores.length > 1) {
      await handlers.onSaveScoresBatch(updatedScores);
    }
  };

  const handleCopyWhatsAppReminder = (ass: AssessmentRecord, classId: string) => {
    const cls = data.classes.find((c) => c.classId === classId);
    const classStudents = sortStudentsAlphabetically(
      data.students.filter(
        (s) => s.activeClassId === classId && s.status === 'AKTIF' && !s.deletedAtIso
      )
    );
    const dl = data.deadlines.find(
      (d) => d.assessmentId === ass.assessmentId && d.classId === classId
    );

    if (ass.type === 'TUGAS' && ass.isGroupTask) {
      const classGroups = (data.taskGroups || []).filter(
        (g) => g.assessmentId === ass.assessmentId && g.classId === classId
      );
      const groupedIds = new Set(classGroups.flatMap((g) => g.memberStudentIds));
      const missingLines: string[] = [];

      classGroups.forEach((grp) => {
        const grpHasSub = data.submissions.some(
          (sb) =>
            sb.assessmentId === ass.assessmentId &&
            (sb.groupId === grp.groupId || grp.memberStudentIds.includes(sb.studentId))
        );
        if (!grpHasSub) {
          const names = classStudents
            .filter((s) => grp.memberStudentIds.includes(s.studentId))
            .map((s) => s.fullName)
            .join(', ');
          missingLines.push(`${missingLines.length + 1}. ${grp.groupName} (${names || 'Anggota'})`);
        }
      });

      classStudents
        .filter((s) => !groupedIds.has(s.studentId))
        .forEach((stu) => {
          const hasSub = data.submissions.some(
            (sb) => sb.assessmentId === ass.assessmentId && sb.studentId === stu.studentId
          );
          if (!hasSub) {
            missingLines.push(`${missingLines.length + 1}. ${stu.fullName}`);
          }
        });

      const text =
        missingLines.length === 0
          ? `Alhamdulillah, seluruh kelompok kelas ${cls?.className || ''} telah mengumpulkan tugas "${ass.title}". Terima kasih atas kerja samanya.`
          : `Assalamu'alaikum wr. wb. Pengingat santun Kelas PAI Digital (${cls?.className || ''}) untuk tugas kelompok "${ass.title}" (Tenggat: ${formatWibDateTime(dl?.dueAtIso)}).\n\nCukup 1 perwakilan kelompok yang mengunggah tugas bagi:\n${missingLines.join('\n')}\n\nTerima kasih, semangat berlomba dalam kebaikan.`;
      void navigator.clipboard.writeText(text);
      handlers.onNotify('success', 'Pesan pengingat WhatsApp tugas kelompok berhasil disalin.');
      return;
    }

    const missing = classStudents.filter((stu) => {
      if (ass.type === 'TUGAS') {
        return !data.submissions.some(
          (sub) => sub.assessmentId === ass.assessmentId && sub.studentId === stu.studentId
        );
      }
      return !data.scores.some(
        (sc) => sc.assessmentId === ass.assessmentId && sc.studentId === stu.studentId
      );
    });

    const text =
      missing.length === 0
        ? `Alhamdulillah, seluruh siswa kelas ${cls?.className || ''} telah menyelesaikan "${ass.title}". Terima kasih atas kedisiplinannya.`
        : `Assalamu'alaikum wr. wb. Pengingat santun Kelas PAI Digital (${cls?.className || ''}) untuk "${ass.title}" (Tenggat: ${formatWibDateTime(dl?.dueAtIso)}).\n\nMohon segera menyelesaikan bagi ananda:\n${missing.map((m, idx) => `${idx + 1}. ${m.fullName}`).join('\n')}\n\nTerima kasih, semangat berlomba dalam kebaikan.`;

    void navigator.clipboard.writeText(text);
    handlers.onNotify('success', 'Pesan pengingat WhatsApp berhasil disalin ke papan klip.');
  };

  const tugasList = assessmentsList.filter((a) => a.type === 'TUGAS');
  const latihanList = assessmentsList.filter((a) => isPracticeOnlyAssessment(a));
  const uhList = assessmentsList.filter(
    (a) => a.type === 'UH' && !isPracticeOnlyAssessment(a)
  );

  const renderAssessmentCard = (ass: AssessmentRecord) => {
    const isLatihan = isPracticeOnlyAssessment(ass);
    const isUh = ass.type === 'UH' && !isLatihan;
    const qCountUtama = data.uhQuestions.filter(
      (q) => q.assessmentId === ass.assessmentId && q.packetType === 'UTAMA'
    ).length;
    const qCountRemedial = data.uhQuestions.filter(
      (q) => q.assessmentId === ass.assessmentId && q.packetType === 'REMEDIAL'
    ).length;
    const qCountLatihan = data.uhQuestions.filter(
      (q) => q.assessmentId === ass.assessmentId && q.packetType === 'LATIHAN'
    ).length;

    const totalGroupsCount =
      ass.type === 'TUGAS' && ass.isGroupTask
        ? (data.taskGroups || []).filter((g) => g.assessmentId === ass.assessmentId).length
        : 0;

    return (
      <div
        key={ass.assessmentId}
        className="clay-card p-4 sm:p-5"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-xs font-bold text-[#059669]">
              {isLatihan
                ? `Latihan Soal Mandiri • Tidak Masuk Nilai Rapor (${qCountLatihan} Butir Soal)`
                : isUh
                  ? `Ulangan Harian (Masuk Nilai Rapor) • ${ass.uhMethod === 'DARING' ? `Daring • ${ass.durationMinutes} Menit` : 'Tatap Muka di Kelas'}`
                  : `${ass.isGroupTask ? 'Tugas Berkelompok (1 Kiriman/Kelompok)' : 'Tugas Pengumpulan Berkas'} • Potongan Terlambat ${ass.latePenaltyPerDay}%/hari (Maksimal ${ass.maxLatePenalty}%)`}
            </p>
            <h3 className="mt-0.5 text-base font-extrabold text-[#14274e] sm:text-lg">
              {ass.title}
            </h3>
            {ass.instructions && (
              <p className="mt-1 text-xs text-[#14274e]/80">{ass.instructions}</p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center">
            {isLatihan ? (
              <button
                type="button"
                onClick={() => {
                  setQuestionModalAss(ass);
                  setQPacket('LATIHAN');
                }}
                className="clay-btn-emerald min-h-[44px] px-4 text-xs font-extrabold active:scale-[0.97] sm:min-h-[40px]"
              >
                Kelola Soal Latihan ({qCountLatihan} Soal)
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setInspectAss(ass);
                  setInspectClassId(gradeClasses[0]?.classId || '');
                  setInspectFilter('ALL');
                }}
                className="clay-btn-navy min-h-[44px] px-4 text-xs font-bold active:scale-[0.97] sm:min-h-[40px]"
              >
                {isUh ? 'Periksa Hasil Ujian' : 'Periksa Pengumpulan & Nilai'}
              </button>
            )}

            {ass.type === 'TUGAS' && ass.isGroupTask && !handlers.isReadOnlySemester && (
              <button
                type="button"
                onClick={() => openGroupModalForAssessment(ass)}
                className="min-h-[44px] rounded-2xl border border-[#059669]/30 bg-[#059669]/10 px-4 text-xs font-extrabold text-[#047857] transition-colors duration-100 hover:bg-[#059669] hover:text-white active:scale-[0.97] sm:min-h-[40px]"
              >
                Atur Kelompok ({totalGroupsCount})
              </button>
            )}

            {(isUh || (!isLatihan && qCountLatihan > 0)) && (
              <button
                type="button"
                onClick={() => {
                  setQuestionModalAss(ass);
                  setQPacket(isUh ? 'UTAMA' : 'LATIHAN');
                }}
                className={`min-h-[44px] rounded-2xl border px-4 text-xs font-extrabold transition-colors duration-100 active:scale-[0.97] sm:min-h-[40px] ${
                  isUh
                    ? 'border-[#059669]/25 bg-[#059669]/10 text-[#047857] hover:bg-[#059669] hover:text-white'
                    : 'border-[#14274e]/15 bg-[#f4efdf] text-[#14274e] hover:bg-[#e4d8b4]'
                }`}
              >
                {isUh
                  ? `Bank Soal Ulangan (${qCountUtama} Utama · ${qCountRemedial} Remedial${qCountLatihan > 0 ? ` · ${qCountLatihan} Latihan` : ''})`
                  : `Latihan Lama (${qCountLatihan} Soal)`}
              </button>
            )}

            {!handlers.isReadOnlySemester && (
              <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
                <button
                  type="button"
                  onClick={() => openEditAssessment(ass)}
                  className="min-h-[44px] rounded-2xl border border-[#14274e]/15 bg-white px-3.5 text-xs font-bold text-[#14274e] transition-colors hover:bg-[#f4efdf] active:scale-[0.97] sm:min-h-[40px]"
                >
                  {isLatihan ? 'Edit Latihan' : isUh ? 'Edit UH & Jadwal' : 'Ubah Tugas'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handlers.onSoftDeleteEntity('ASSESSMENT', ass.assessmentId, ass.title)
                  }
                  className="min-h-[44px] rounded-2xl border border-[#dc2626]/20 bg-[#dc2626]/10 px-3.5 text-xs font-bold text-[#b91c1c] transition-colors hover:bg-[#dc2626]/15 active:scale-[0.97] sm:min-h-[40px]"
                >
                  Hapus
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Ringkasan Jadwal & Tenggat per Kelas */}
        <div className="mt-4 grid grid-cols-1 gap-2 border-t border-[#14274e]/10 pt-3.5 sm:grid-cols-3">
          {gradeClasses.map((cls) => {
            const dl = data.deadlines.find(
              (d) => d.assessmentId === ass.assessmentId && d.classId === cls.classId
            );
            const classStudents = data.students.filter(
              (s) => s.activeClassId === cls.classId && s.status === 'AKTIF' && !s.deletedAtIso
            );
            const classStudentIds = new Set(classStudents.map((s) => s.studentId));
            const stuCount = classStudents.length;
            const classGroups =
              ass.type === 'TUGAS' && ass.isGroupTask
                ? (data.taskGroups || []).filter(
                    (g) => g.assessmentId === ass.assessmentId && g.classId === cls.classId
                  )
                : [];
            const subCount = data.submissions.filter(
              (s) => s.assessmentId === ass.assessmentId && s.classId === cls.classId
            ).length;
            const submittedGroupCount =
              classGroups.length > 0
                ? classGroups.filter((grp) =>
                    data.submissions.some(
                      (sb) =>
                        sb.assessmentId === ass.assessmentId &&
                        (sb.groupId === grp.groupId || grp.memberStudentIds.includes(sb.studentId))
                    )
                  ).length
                : 0;
            const practiceDoneCount = data.practiceAttempts.filter(
              (p) => p.assessmentId === ass.assessmentId && classStudentIds.has(p.studentId)
            ).length;
            return (
              <div
                key={cls.classId}
                className="clay-inset flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-extrabold text-[#14274e]">{cls.className}</p>
                  <p className="truncate text-[#14274e]/75 tabular-nums">
                    {ass.type === 'UH' ? 'Batas ulangan' : 'Batas'}:{' '}
                    {formatWibDateTime(dl?.dueAtIso)}
                    {ass.type === 'UH' && ass.autoRemedialEnabled && dl?.dueAtIso
                      ? ` · Remedial s.d. ${formatWibDateTime(
                          new Date(
                            Date.parse(dl.dueAtIso) + data.settings.remedialDays * 86400000
                          ).toISOString()
                        )}`
                      : ''}
                  </p>
                </div>
                <span className="shrink-0 font-bold text-[#059669] tabular-nums">
                  {ass.type === 'TUGAS'
                    ? ass.isGroupTask && classGroups.length > 0
                      ? `${submittedGroupCount}/${classGroups.length} klp`
                      : `${subCount}/${stuCount}`
                    : isLatihan
                      ? `${practiceDoneCount}/${stuCount} berlatih`
                      : dl?.scoresPublished
                        ? 'Sudah Terbit'
                        : 'Belum Terbit'}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div>
      <PageHeader
        kicker="PENUGASAN, LATIHAN & UJIAN"
        title="Tugas, Latihan & Ulangan Harian"
        subtitle="Setiap jenis kartu dipisahkan: Tugas (unggah berkas), Latihan Soal (belajar mandiri tanpa nilai rapor), dan Ulangan Harian (evaluasi masuk rapor)."
        rightAction={
          !handlers.isReadOnlySemester && (
            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
              <button
                type="button"
                onClick={() => setBankModalOpen(true)}
                className="clay-btn-soft min-h-[44px] border border-[#14274e]/20 px-3 text-xs font-extrabold text-[#14274e] active:scale-[0.97] sm:px-4"
              >
                Bank Soal &amp; Template ({savedBanks.length})
              </button>
              <button
                type="button"
                onClick={() => openCreateAssessment('LATIHAN')}
                className="clay-btn-soft min-h-[44px] border border-[#059669]/25 px-3 text-xs font-extrabold text-[#047857] active:scale-[0.97] sm:px-4"
              >
                + Buat Latihan Soal
              </button>
              <button
                type="button"
                onClick={() => openCreateAssessment('UH')}
                className="clay-btn-navy min-h-[44px] px-3 text-xs font-extrabold active:scale-[0.97] sm:px-4"
              >
                + Buat Ulangan Harian
              </button>
              <button
                type="button"
                onClick={() => openCreateAssessment('TUGAS')}
                className="clay-btn-emerald col-span-2 min-h-[44px] px-3.5 text-xs font-extrabold active:scale-[0.97] sm:col-auto sm:px-4"
              >
                + Buat Tugas
              </button>
            </div>
          )
        }
      />

      <div className="mb-5 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="grid grid-cols-3 gap-1.5 sm:flex sm:items-center sm:gap-2">
          {(['X', 'XI', 'XII'] as GradeLevel[]).map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => setGradeFilter(g)}
              className={`min-h-[42px] !rounded-full px-3 text-xs font-extrabold transition-all duration-100 active:scale-95 sm:px-5 sm:text-sm ${
                gradeFilter === g
                  ? 'clay-btn-navy'
                  : 'clay-btn-soft text-[#14274e]'
              }`}
            >
              Kelas {g}
            </button>
          ))}
        </div>

        {/* Pemilih Jenis: Semua / Latihan Soal / Ulangan Harian / Tugas */}
        <div className="grid grid-cols-2 gap-1 rounded-[20px] bg-[#efe7d2] p-1 sm:flex sm:items-center sm:gap-1.5">
          {[
            { id: 'ALL' as const, label: `Semua (${assessmentsList.length})` },
            { id: 'LATIHAN' as const, label: `Latihan Soal (${latihanList.length})` },
            { id: 'UH' as const, label: `Ulangan Harian (${uhList.length})` },
            { id: 'TUGAS' as const, label: `Tugas (${tugasList.length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setTypeFilter(tab.id)}
              className={`min-h-[40px] rounded-2xl px-2.5 text-[11px] font-extrabold transition-all duration-100 tabular-nums active:scale-[0.98] sm:min-h-[36px] sm:px-3.5 sm:text-xs ${
                typeFilter === tab.id
                  ? 'clay-btn-emerald'
                  : 'text-[#14274e]/80 hover:bg-[#fffdf8]/70'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <motion.div
        key={`${gradeFilter}_${typeFilter}`}
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.11, ease: [0.22, 1, 0.36, 1] }}
      >
      {assessmentsList.length === 0 ? (
        <div className="clay-card border-2 border-dashed border-[#14274e]/15 p-8 text-center">
          <p className="text-base font-bold text-[#14274e]">
            Belum ada Latihan Soal, Ulangan Harian, atau Tugas untuk Kelas {gradeFilter}
          </p>
          <p className="mt-1 text-xs text-[#14274e]/70">
            Pilih tombol <strong>+ Buat Latihan Soal</strong>,{' '}
            <strong>+ Buat Ulangan Harian</strong>, atau <strong>+ Buat Tugas</strong> di atas sesuai kebutuhan.
          </p>
        </div>
      ) : (
        <div className="space-y-7">
          {(typeFilter === 'ALL' || typeFilter === 'LATIHAN') && (
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#059669]/20 pb-2">
                <div>
                  <h2 className="text-sm font-extrabold text-[#14274e] sm:text-base">
                    Kartu Latihan Soal Mandiri ({latihanList.length})
                  </h2>
                  <p className="text-xs text-[#14274e]/75">
                    Khusus latihan pemahaman siswa beserta pembahasan otomatis. <strong>Tidak masuk ke nilai rapor</strong>.
                  </p>
                </div>
              </div>
              {latihanList.length === 0 ? (
                <div className="clay-card border-2 border-dashed border-[#14274e]/15 p-6 text-center text-xs text-[#14274e]/75">
                  Belum ada Latihan Soal mandiri di Kelas {gradeFilter}. Klik{' '}
                  <strong>+ Buat Latihan Soal</strong> untuk membuat kartu latihan terpisah.
                </div>
              ) : (
                <div className="space-y-4">{latihanList.map(renderAssessmentCard)}</div>
              )}
            </section>
          )}

          {(typeFilter === 'ALL' || typeFilter === 'UH') && (
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#14274e]/12 pb-2">
                <div>
                  <h2 className="text-sm font-extrabold text-[#14274e] sm:text-base">
                    Kartu Ulangan Harian — Masuk Nilai Rapor ({uhList.length})
                  </h2>
                  <p className="text-xs text-[#14274e]/75">
                    Khusus ujian evaluasi bab berbatas waktu dengan paket <strong>Ulangan Utama</strong> dan <strong>Remedial</strong>.
                  </p>
                </div>
              </div>
              {uhList.length === 0 ? (
                <div className="clay-card border-2 border-dashed border-[#14274e]/15 p-6 text-center text-xs text-[#14274e]/75">
                  Belum ada Ulangan Harian di Kelas {gradeFilter}. Klik{' '}
                  <strong>+ Buat Ulangan Harian</strong> untuk membuat ujian berpenilaian rapor.
                </div>
              ) : (
                <div className="space-y-4">{uhList.map(renderAssessmentCard)}</div>
              )}
            </section>
          )}

          {(typeFilter === 'ALL' || typeFilter === 'TUGAS') && (
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#14274e]/12 pb-2">
                <div>
                  <h2 className="text-sm font-extrabold text-[#14274e] sm:text-base">
                    Kartu Tugas Pengumpulan Berkas &amp; Tautan ({tugasList.length})
                  </h2>
                  <p className="text-xs text-[#14274e]/75">
                    Khusus penugasan unggah foto, dokumen, atau tautan karya siswa (muncul di menu <strong>Tugas</strong> siswa).
                  </p>
                </div>
              </div>
              {tugasList.length === 0 ? (
                <div className="clay-card border-2 border-dashed border-[#14274e]/15 p-6 text-center text-xs text-[#14274e]/75">
                  Belum ada Tugas Berkas di Kelas {gradeFilter}.
                </div>
              ) : (
                <div className="space-y-4">{tugasList.map(renderAssessmentCard)}</div>
              )}
            </section>
          )}
        </div>
      )}
      </motion.div>

      {/* Modal Buat / Ubah Penilaian & Tenggat per Kelas */}
      <ThemedModal
        open={modalOpen}
        title={
          editingAss
            ? assKind === 'LATIHAN'
              ? 'Ubah Latihan Soal & Jadwal Kelas'
              : assKind === 'UH'
                ? 'Ubah Ulangan Harian & Tenggat Kelas'
                : 'Ubah Tugas & Tenggat Kelas'
            : assKind === 'LATIHAN'
              ? 'Buat Latihan Soal Baru (Tanpa Nilai Rapor)'
              : assKind === 'UH'
                ? 'Buat Ulangan Harian Baru (Masuk Nilai Rapor)'
                : 'Buat Tugas Berkas Baru'
        }
        onClose={() => setModalOpen(false)}
        maxWidthClass="max-w-2xl"
      >
        <ConfirmDialog
          open={assConfirmOpen}
          title="Simpan pengaturan ini?"
          description="Tenggat dan pengaturan akan langsung berlaku untuk siswa. Pastikan data sudah benar."
          confirmLabel={assSaving ? 'Menyimpan...' : 'Ya, Simpan'}
          onConfirm={() => void performSaveAssessmentForm()}
          onCancel={() => setAssConfirmOpen(false)}
        />
        <form onSubmit={handleSaveAssessmentForm} className="space-y-4">
          <div
            className={`rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed ${
              assKind === 'LATIHAN'
                ? 'border-[#059669]/40 bg-[#059669]/10 text-[#047857]'
                : assKind === 'UH'
                  ? 'border-[#14274e]/30 bg-[#e4d8b4]/55 text-[#14274e]'
                  : 'border-[#14274e]/20 bg-[#f4efdf] text-[#14274e]'
            }`}
          >
            {assKind === 'LATIHAN' ? (
              <>
                <strong>Jenis Kartu: Latihan Soal Mandiri.</strong> Setelah kartu ini disimpan, klik tombol{' '}
                <strong>Kelola Soal Latihan</strong> pada kartu untuk mengisi butir soal pilihan ganda &amp; pembahasan. Hasil latihan{' '}
                <strong>tidak memengaruhi nilai rapor</strong>.
              </>
            ) : assKind === 'UH' ? (
              <>
                <strong>Jenis Kartu: Ulangan Harian (Masuk Nilai Rapor).</strong> Nilai ujian ini akan otomatis masuk ke{' '}
                <strong>Buku Nilai &amp; Rapor</strong> siswa dan mendukung paket soal Utama serta Remedial.
              </>
            ) : (
              <>
                <strong>Jenis Kartu: Tugas Berkas / Tautan.</strong> Siswa akan mengumpulkan foto buku catatan, dokumen PDF/Word, atau tautan karya melalui menu Tugas.
              </>
            )}
          </div>

          <ThemedSelectButton
            label="Kaitkan dengan Bab Pembelajaran"
            value={assChapterId}
            options={[
              { value: '', label: 'Umum / Lintas Bab' },
              ...gradeChapters.map((c) => ({ value: c.chapterId, label: c.title })),
            ]}
            onChange={setAssChapterId}
          />

          <div>
            <label className="mb-1 block text-xs font-bold text-[#14274e]">
              {assKind === 'LATIHAN'
                ? 'Judul Latihan Soal'
                : assKind === 'UH'
                  ? 'Judul Ulangan Harian'
                  : 'Judul Tugas'}
            </label>
            <input
              type="text"
              required
              value={assTitle}
              onChange={(e) => setAssTitle(e.target.value)}
              placeholder={
                assKind === 'LATIHAN'
                  ? 'Contoh: Latihan Soal Bab 1: Tajwid & Fastabiqul Khairat'
                  : assKind === 'UH'
                    ? 'Contoh: Ulangan Harian 1: Meraih Kesuksesan dengan Berkompetisi dalam Kebaikan'
                    : 'Contoh: Tugas 1: Analisis Hukum Tajwid QS. Al-Maidah: 48'
              }
              className="min-h-[44px] w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 px-4 py-2 text-sm font-semibold focus:border-[#059669] focus:bg-white focus:ring-4 focus:ring-[#059669]/12 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-[#14274e]">Petunjuk Pengerjaan</label>
            <textarea
              rows={3}
              value={assInstructions}
              onChange={(e) => setAssInstructions(e.target.value)}
              className="w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 p-3.5 text-sm focus:border-[#059669] focus:bg-white focus:ring-4 focus:ring-[#059669]/12 focus:outline-none"
            />
          </div>

          {assKind === 'UH' ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <ThemedSelectButton
                label="Metode Pelaksanaan Ulangan Harian"
                value={uhMethod}
                options={[
                  {
                    value: 'DARING',
                    label: 'Ulangan Daring (Pilihan Ganda Otomatis)',
                    sublabel: 'Soal dikerjakan langsung dengan penghitung waktu otomatis',
                  },
                  {
                    value: 'LURING',
                    label: 'Ulangan Luring / Kertas di Kelas',
                    sublabel: 'Guru cukup memasukkan nilai hasil ujian ke Buku Nilai',
                  },
                ]}
                onChange={(v) => setUhMethod(v as 'DARING' | 'LURING')}
              />
              {uhMethod === 'DARING' && (
                <div>
                  <label className="mb-1 block text-xs font-bold text-[#14274e]">
                    Durasi Ujian (Menit)
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={180}
                    value={durationMinutes}
                    onChange={(e) => setDurationMinutes(Number(e.target.value) || 30)}
                    className="min-h-[44px] w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 px-4 py-2 text-sm font-bold tabular-nums focus:border-[#059669] focus:bg-white focus:ring-4 focus:ring-[#059669]/12 focus:outline-none"
                  />
                </div>
              )}
            </div>
          ) : assKind === 'TUGAS' ? (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-bold text-[#14274e]">
                    Potongan Terlambat (%/hari)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={latePerDay}
                    onChange={(e) => setLatePerDay(Number(e.target.value) || 0)}
                    className="min-h-[44px] w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 px-4 py-2 text-sm font-bold tabular-nums focus:border-[#059669] focus:bg-white focus:ring-4 focus:ring-[#059669]/12 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-[#14274e]">
                    Batas Potongan Maksimal (%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={maxLate}
                    onChange={(e) => setMaxLate(Number(e.target.value) || 0)}
                    className="min-h-[44px] w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 px-4 py-2 text-sm font-bold tabular-nums focus:border-[#059669] focus:bg-white focus:ring-4 focus:ring-[#059669]/12 focus:outline-none"
                  />
                </div>
              </div>

              <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-[#059669]/25 bg-[#059669]/[0.06] p-3.5 text-xs">
                <input
                  type="checkbox"
                  checked={isGroupTask}
                  onChange={(e) => setIsGroupTask(e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded accent-[#059669]"
                />
                <span>
                  <strong className="block text-[#14274e]">
                    Tugas Berkelompok (1 Kiriman per Kelompok)
                  </strong>
                  <span className="text-[#14274e]/75">
                    Cukup 1 perwakilan kelompok yang mengunggah berkas/tautan tugas. Semua anggota kelompok akan melihat status pengumpulan yang sama, dan Anda tetap bisa memberi nilai per kelompok maupun per siswa.
                  </span>
                </span>
              </label>
            </div>
          ) : null}

          {/* Jadwal Mulai & Tenggat per Kelas (Manual atau Ikuti Jadwal) */}
          <div className="space-y-3 border-t border-[#14274e]/15 pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-extrabold text-[#14274e]">
                  Jadwal &amp; Tenggat Waktu per Kelas
                </p>
                <p className="text-[11px] text-[#14274e]/75">
                  Atur tanggal &amp; jam secara manual sesuai keinginan, atau gunakan tombol cepat
                  di bawahnya.
                </p>
              </div>
              {gradeClasses.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    const firstId = gradeClasses[0]?.classId;
                    if (!firstId) return;
                    const refOpen = classOpenMap[firstId] || new Date().toISOString();
                    const refDue =
                      classDueMap[firstId] ||
                      computeNextScheduleDeadlineIso(
                        firstId,
                        data.schedules,
                        data.activeSemesterId
                      );
                    const nextOpen: Record<string, string> = {};
                    const nextDue: Record<string, string> = {};
                    for (const cls of gradeClasses) {
                      nextOpen[cls.classId] = refOpen;
                      nextDue[cls.classId] = refDue;
                    }
                    setClassOpenMap(nextOpen);
                    setClassDueMap(nextDue);
                    handlers.onNotify(
                      'info',
                      `Jadwal & tenggat seluruh kelas disamakan dengan ${gradeClasses[0].className}.`
                    );
                  }}
                  className="min-h-[40px] rounded-full border border-[#14274e]/30 bg-white px-3.5 text-[11px] font-extrabold text-[#14274e] hover:bg-[#f4efdf] active:scale-95 sm:min-h-[36px]"
                >
                  Samakan Semua Kelas
                </button>
              )}
            </div>

            {gradeClasses.map((cls) => {
              const classScheds = data.schedules
                .filter(
                  (s) => s.classId === cls.classId && s.semesterId === data.activeSemesterId
                )
                .sort((a, b) => a.dayOfWeek - b.dayOfWeek);

              return (
                <div
                  key={cls.classId}
                  className="space-y-2.5 rounded-xl border border-[#14274e]/20 bg-[#f4efdf]/40 p-3"
                >
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <ThemedDateTimePicker
                      label={`Mulai Dibuka — Kelas ${cls.className}`}
                      valueIso={classOpenMap[cls.classId] || ''}
                      onChangeIso={(iso) =>
                        setClassOpenMap((prev) => ({ ...prev, [cls.classId]: iso }))
                      }
                    />
                    <ThemedDateTimePicker
                      label={`Batas Akhir — Kelas ${cls.className}`}
                      valueIso={classDueMap[cls.classId] || ''}
                      onChangeIso={(iso) =>
                        setClassDueMap((prev) => ({ ...prev, [cls.classId]: iso }))
                      }
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        const d = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
                        d.setHours(23, 55, 0, 0);
                        setClassDueMap((prev) => ({ ...prev, [cls.classId]: d.toISOString() }));
                      }}
                      className="min-h-[40px] rounded-full border border-[#14274e]/25 bg-white px-3.5 text-[11px] font-bold text-[#14274e] hover:bg-[#f4efdf] active:scale-95 sm:min-h-[36px]"
                    >
                      +3 Hari (23:55)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const d = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
                        d.setHours(23, 55, 0, 0);
                        setClassDueMap((prev) => ({ ...prev, [cls.classId]: d.toISOString() }));
                      }}
                      className="min-h-[40px] rounded-full border border-[#14274e]/25 bg-white px-3.5 text-[11px] font-bold text-[#14274e] hover:bg-[#f4efdf] active:scale-95 sm:min-h-[36px]"
                    >
                      +7 Hari (23:55)
                    </button>

                    {classScheds.length === 0 ? (
                      <button
                        type="button"
                        onClick={() =>
                          setClassDueMap((prev) => ({
                            ...prev,
                            [cls.classId]: computeNextScheduleDeadlineIso(
                              cls.classId,
                              data.schedules,
                              data.activeSemesterId
                            ),
                          }))
                        }
                        className="min-h-[40px] rounded-full border border-[#14274e]/25 bg-[#e4d8b4]/70 px-3.5 text-[11px] font-bold text-[#14274e] active:scale-95 sm:min-h-[36px]"
                      >
                        Ikuti Jadwal Mingguan (+7 Hari)
                      </button>
                    ) : classScheds.length === 1 ? (
                      <button
                        type="button"
                        onClick={() =>
                          setClassDueMap((prev) => ({
                            ...prev,
                            [cls.classId]: computeNextDateForSchedule(classScheds[0]),
                          }))
                        }
                        className="min-h-[40px] rounded-full border border-[#14274e]/25 bg-[#e4d8b4]/70 px-3.5 text-[11px] font-bold text-[#14274e] hover:bg-[#e4d8b4] active:scale-95 sm:min-h-[36px]"
                      >
                        Ikuti Jadwal Mingguan ({DAY_NAMES[classScheds[0].dayOfWeek]})
                      </button>
                    ) : (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-bold text-[#14274e]/75">
                          Ikuti Jadwal Mingguan:
                        </span>
                        {classScheds.map((sch) => (
                          <button
                            key={sch.scheduleId}
                            type="button"
                            onClick={() =>
                              setClassDueMap((prev) => ({
                                ...prev,
                                [cls.classId]: computeNextDateForSchedule(sch),
                              }))
                            }
                            className="min-h-[40px] rounded-full border border-[#14274e]/25 bg-[#e4d8b4]/70 px-3.5 text-[11px] font-bold text-[#14274e] hover:bg-[#e4d8b4] active:scale-95 sm:min-h-[36px]"
                          >
                            {DAY_NAMES[sch.dayOfWeek]} ({sch.endTime} WIB)
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="min-h-[44px] w-full rounded-2xl border border-[#14274e]/15 bg-white px-5 text-xs font-bold text-[#14274e] transition-colors duration-100 hover:bg-[#f4efdf] active:scale-[0.97] sm:w-auto"
            >
              Batal
            </button>
            <button
              type="submit"
              className="min-h-[44px] w-full rounded-2xl bg-[#059669] px-5 text-xs font-extrabold text-white shadow-[0_6px_16px_rgba(5,150,105,0.22)] transition-colors duration-100 hover:bg-[#047857] active:scale-[0.97] sm:w-auto"
            >
              {assSaving ? 'Menyimpan...' : editingAss ? 'Simpan Perubahan' : 'Simpan Pengaturan'}
            </button>
          </div>
        </form>
      </ThemedModal>

      {/* Modal Pembentukan & Pengaturan Kelompok Siswa per Kelas */}
      <ThemedModal
        open={Boolean(groupModalAss)}
        title={`Atur Kelompok Tugas — ${groupModalAss?.title || ''}`}
        onClose={() => setGroupModalAss(null)}
        maxWidthClass="max-w-4xl"
      >
        {groupModalAss && (() => {
          const classStudents = sortStudentsAlphabetically(
            data.students.filter(
              (s) => s.activeClassId === groupClassId && s.status === 'AKTIF' && !s.deletedAtIso
            )
          );
          const studentById = new Map(classStudents.map((s) => [s.studentId, s]));
          const assignedIds = new Set(draftGroups.flatMap((g) => g.memberStudentIds));
          const ungroupedStudents = classStudents.filter((s) => !assignedIds.has(s.studentId));
          const activeTargetGroup =
            draftGroups.find((g) => g.groupId === activeGroupIdForPick) || draftGroups[0];

          const handleCreateEmptyGroup = () => {
            const nextNum = draftGroups.length + 1;
            const newGrp: TaskGroupRecord = {
              groupId: `grp_${Date.now()}_${nextNum}`,
              assessmentId: groupModalAss.assessmentId,
              semesterId: data.activeSemesterId,
              classId: groupClassId,
              teacherUid: handlers.teacherUid,
              groupName: `Kelompok ${nextNum}`,
              memberStudentIds: [],
              memberStudentUids: [],
              memberLabels: [],
            };
            setDraftGroups((prev) => [...prev, newGrp]);
            setActiveGroupIdForPick(newGrp.groupId);
          };

          const handleAutoSplit = (resetExisting: boolean) => {
            const sourceStudents = resetExisting ? classStudents : ungroupedStudents;
            if (sourceStudents.length === 0) {
              handlers.onNotify('info', 'Semua siswa pada kelas ini sudah masuk kelompok.');
              return;
            }
            const chunkSize = Math.max(2, Math.min(25, autoGroupSize || 4));
            const baseGroups = resetExisting ? [] : draftGroups;
            const toDelete = resetExisting
              ? [
                  ...deletedGroupIds,
                  ...draftGroups
                    .filter((g) =>
                      (data.taskGroups || []).some((og) => og.groupId === g.groupId)
                    )
                    .map((g) => g.groupId),
                ]
              : deletedGroupIds;

            const created: TaskGroupRecord[] = [];
            const baseCount = baseGroups.length;
            const stamp = Date.now();
            for (let i = 0; i < sourceStudents.length; i += chunkSize) {
              const chunk = sourceStudents.slice(i, i + chunkSize);
              const idxNum = baseCount + created.length + 1;
              created.push({
                groupId: `grp_${stamp}_${idxNum}`,
                assessmentId: groupModalAss.assessmentId,
                semesterId: data.activeSemesterId,
                classId: groupClassId,
                teacherUid: handlers.teacherUid,
                groupName: `Kelompok ${idxNum}`,
                memberStudentIds: chunk.map((s) => s.studentId),
                memberStudentUids: chunk
                  .map((s) => s.studentUid || '')
                  .filter((u) => Boolean(u)),
                memberLabels: chunk.map((s) => s.fullName.slice(0, 120)),
              });
            }
            const combined = [...baseGroups, ...created];
            setDraftGroups(combined);
            setDeletedGroupIds(Array.from(new Set(toDelete)));
            setActiveGroupIdForPick(combined[0]?.groupId || '');
            handlers.onNotify(
              'success',
              `${created.length} kelompok baru otomatis dibentuk (${chunkSize} siswa/kelompok). Klik Simpan Susunan Kelompok untuk menerapkan.`
            );
          };

          const handleAssignStudentToGroup = (studentId: string, targetGroupId: string) => {
            const targetGrp = draftGroups.find((g) => g.groupId === targetGroupId);
            if (!targetGrp) return;
            if (targetGrp.memberStudentIds.length >= 25) {
              handlers.onNotify('error', 'Maksimal 25 siswa dalam 1 kelompok.');
              return;
            }
            setDraftGroups((prev) =>
              prev.map((g) => {
                const filtered = g.memberStudentIds.filter((id) => id !== studentId);
                if (g.groupId === targetGroupId) {
                  return {
                    ...g,
                    memberStudentIds: [...filtered, studentId],
                  };
                }
                return { ...g, memberStudentIds: filtered };
              })
            );
          };

          const handleRemoveMemberFromGroup = (groupId: string, studentId: string) => {
            setDraftGroups((prev) =>
              prev.map((g) =>
                g.groupId === groupId
                  ? { ...g, memberStudentIds: g.memberStudentIds.filter((id) => id !== studentId) }
                  : g
              )
            );
          };

          const handleDeleteGroup = (groupId: string) => {
            setDraftGroups((prev) => prev.filter((g) => g.groupId !== groupId));
            setDeletedGroupIds((prev) => (prev.includes(groupId) ? prev : [...prev, groupId]));
            if (activeGroupIdForPick === groupId) {
              setActiveGroupIdForPick('');
            }
          };

          const handleSaveGroups = async () => {
            if (!handlers.onSaveTaskGroupsBatch) return;
            const nonEmptyGroups = draftGroups.filter((g) => g.memberStudentIds.length > 0);
            const droppedEmptyIds = draftGroups
              .filter((g) => g.memberStudentIds.length === 0)
              .map((g) => g.groupId);
            const allDeleted = Array.from(new Set([...deletedGroupIds, ...droppedEmptyIds]));

            setSavingGroupsBusy(true);
            try {
              await handlers.onSaveTaskGroupsBatch(
                groupModalAss.assessmentId,
                groupClassId,
                nonEmptyGroups,
                allDeleted
              );
              setGroupModalAss(null);
            } finally {
              setSavingGroupsBusy(false);
            }
          };

          return (
            <div className="space-y-4">
              <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:pb-0">
                {gradeClasses.map((cls) => (
                  <button
                    key={cls.classId}
                    type="button"
                    onClick={() => {
                      setGroupClassId(cls.classId);
                      loadDraftGroupsForClass(groupModalAss.assessmentId, cls.classId);
                    }}
                    className={`min-h-[40px] shrink-0 rounded-full px-4 text-xs font-extrabold ${
                      groupClassId === cls.classId
                        ? 'bg-[#14274e] text-[#f4efdf]'
                        : 'border border-[#14274e]/25 bg-white text-[#14274e]'
                    }`}
                  >
                    Kelas {cls.className}
                  </button>
                ))}
              </div>

              {/* Alat Bantu Bagi Kelompok Otomatis & Tambah Manual */}
              <div className="flex flex-col gap-2.5 rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/60 p-3.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-bold text-[#14274e]">Bagi Otomatis per:</span>
                  {[2, 3, 4, 5, 6].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setAutoGroupSize(n)}
                      className={`h-8 rounded-full px-3 font-extrabold ${
                        autoGroupSize === n
                          ? 'bg-[#14274e] text-white'
                          : 'border border-[#14274e]/20 bg-white text-[#14274e]'
                      }`}
                    >
                      {n} Siswa
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => handleAutoSplit(draftGroups.length === 0)}
                    className="min-h-[36px] rounded-xl bg-[#059669] px-3.5 font-extrabold text-white hover:bg-[#047857]"
                  >
                    {draftGroups.length === 0
                      ? 'Buat Kelompok Otomatis'
                      : 'Bagi Siswa Belum Punya Kelompok'}
                  </button>
                  {draftGroups.length > 0 && (
                    <button
                      type="button"
                      onClick={() => handleAutoSplit(true)}
                      className="min-h-[36px] rounded-xl border border-[#14274e]/20 bg-white px-3 font-bold text-[#14274e] hover:bg-[#f4efdf]"
                    >
                      Acak / Bagi Ulang Semua
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleCreateEmptyGroup}
                  className="min-h-[38px] shrink-0 rounded-xl border border-[#14274e] bg-white px-3.5 text-xs font-extrabold text-[#14274e] hover:bg-[#f4efdf]"
                >
                  + Tambah Kelompok Baru
                </button>
              </div>

              {/* Daftar Siswa Belum Masuk Kelompok */}
              <div className="rounded-2xl border border-[#14274e]/15 bg-white p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-extrabold text-[#14274e]">
                    Siswa Belum Masuk Kelompok ({ungroupedStudents.length} dari {classStudents.length})
                  </p>
                  {activeTargetGroup && ungroupedStudents.length > 0 && (
                    <p className="text-[11px] font-bold text-[#047857]">
                      Klik nama siswa untuk dimasukkan ke: <u>{activeTargetGroup.groupName}</u>
                    </p>
                  )}
                </div>
                {ungroupedStudents.length === 0 ? (
                  <p className="mt-2 text-xs font-semibold text-[#059669]">
                    Seluruh siswa aktif pada kelas ini sudah tergabung dalam kelompok.
                  </p>
                ) : (
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {ungroupedStudents.map((stu) => (
                      <button
                        key={stu.studentId}
                        type="button"
                        disabled={!activeTargetGroup}
                        onClick={() =>
                          activeTargetGroup &&
                          handleAssignStudentToGroup(stu.studentId, activeTargetGroup.groupId)
                        }
                        className="rounded-full border border-[#14274e]/20 bg-[#f4efdf]/75 px-3 py-1.5 text-xs font-bold text-[#14274e] transition-colors hover:border-[#059669] hover:bg-[#059669]/15 disabled:opacity-50"
                      >
                        + {stu.fullName}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Kartu Kelompok yang Dibentuk */}
              {draftGroups.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[#14274e]/25 bg-[#f4efdf]/35 p-6 text-center text-xs text-[#14274e]/75">
                  Belum ada kelompok untuk kelas ini. Gunakan tombol <strong>Buat Kelompok Otomatis</strong> atau <strong>+ Tambah Kelompok Baru</strong> di atas.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {draftGroups.map((grp) => {
                    const isPicked = activeTargetGroup?.groupId === grp.groupId;
                    const membersSorted = sortStudentsAlphabetically(
                      grp.memberStudentIds
                        .map((id) => studentById.get(id))
                        .filter((s): s is StudentRecord => Boolean(s))
                    );
                    return (
                      <div
                        key={grp.groupId}
                        onClick={() => setActiveGroupIdForPick(grp.groupId)}
                        className={`cursor-pointer rounded-2xl border p-3.5 transition-colors ${
                          isPicked
                            ? 'border-[#059669] bg-[#059669]/[0.05] ring-2 ring-[#059669]/20'
                            : 'border-[#14274e]/15 bg-white hover:border-[#14274e]/35'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <input
                            type="text"
                            maxLength={80}
                            value={grp.groupName}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) =>
                              setDraftGroups((prev) =>
                                prev.map((g) =>
                                  g.groupId === grp.groupId
                                    ? { ...g, groupName: e.target.value }
                                    : g
                                )
                              )
                            }
                            className="min-h-[36px] flex-1 rounded-xl border border-[#14274e]/20 bg-white px-3 text-xs font-extrabold text-[#14274e] focus:border-[#059669] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteGroup(grp.groupId);
                            }}
                            className="min-h-[36px] rounded-xl border border-[#dc2626]/20 bg-[#dc2626]/10 px-2.5 text-[11px] font-bold text-[#b91c1c] hover:bg-[#dc2626]/15"
                          >
                            Hapus
                          </button>
                        </div>

                        <div className="mt-2.5 space-y-1.5">
                          <p className="text-[11px] font-bold text-[#14274e]/70">
                            Anggota ({membersSorted.length} Siswa)
                            {isPicked ? ' • Target Penambahan Aktif' : ' • Klik kartu ini untuk memilih target'}
                          </p>
                          {membersSorted.length === 0 ? (
                            <p className="text-[11px] italic text-[#14274e]/55">
                              Belum ada anggota. Klik kartu ini lalu klik nama siswa di atas.
                            </p>
                          ) : (
                            <div className="flex flex-wrap gap-1.5">
                              {membersSorted.map((stu) => (
                                <span
                                  key={stu.studentId}
                                  className="inline-flex items-center gap-1 rounded-full bg-[#14274e]/8 px-2.5 py-1 text-[11px] font-bold text-[#14274e]"
                                >
                                  <span>{stu.fullName}</span>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleRemoveMemberFromGroup(grp.groupId, stu.studentId);
                                    }}
                                    aria-label={`Keluarkan ${stu.fullName}`}
                                    className="ml-0.5 font-extrabold text-[#b91c1c] hover:text-red-700"
                                  >
                                    ×
                                  </button>
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="flex flex-col-reverse gap-2 border-t border-[#14274e]/12 pt-3 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setGroupModalAss(null)}
                  className="min-h-[44px] w-full rounded-2xl border border-[#14274e]/15 bg-white px-5 text-xs font-bold text-[#14274e] hover:bg-[#f4efdf] sm:w-auto"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={savingGroupsBusy}
                  onClick={() => void handleSaveGroups()}
                  className="min-h-[44px] w-full rounded-2xl bg-[#059669] px-5 text-xs font-extrabold text-white shadow-[0_6px_16px_rgba(5,150,105,0.22)] hover:bg-[#047857] disabled:opacity-50 sm:w-auto"
                >
                  {savingGroupsBusy ? 'Menyimpan...' : 'Simpan Susunan Kelompok'}
                </button>
              </div>
            </div>
          );
        })()}
      </ThemedModal>

      {/* Modal Bank Soal Pilihan Ganda (UTAMA / REMEDIAL / LATIHAN) */}
      <ThemedModal
        open={Boolean(questionModalAss)}
        title={
          questionModalAss && isPracticeOnlyAssessment(questionModalAss)
            ? `Bank Soal Latihan — ${questionModalAss.title}`
            : `Bank Soal Ulangan Harian — ${questionModalAss?.title || ''}`
        }
        onClose={() => setQuestionModalAss(null)}
        maxWidthClass="max-w-3xl"
      >
        {questionModalAss && (() => {
          const isPracticeCard = isPracticeOnlyAssessment(questionModalAss);
          const legacyLatihanCount = data.uhQuestions.filter(
            (q) => q.assessmentId === questionModalAss.assessmentId && q.packetType === 'LATIHAN'
          ).length;
          const allowedPackets: QuestionPacketType[] = isPracticeCard
            ? ['LATIHAN']
            : questionModalAss.type === 'UH'
              ? ([
                  'UTAMA',
                  'REMEDIAL',
                  ...(legacyLatihanCount > 0 ? (['LATIHAN'] as QuestionPacketType[]) : []),
                ] as QuestionPacketType[])
              : ['LATIHAN'];

          return (
            <div className="space-y-4">
              {allowedPackets.length > 1 && (
                <div className="flex flex-wrap gap-2">
                  {allowedPackets.map((pkt) => {
                    const pktCount = data.uhQuestions.filter(
                      (q) => q.assessmentId === questionModalAss.assessmentId && q.packetType === pkt
                    ).length;
                    return (
                      <button
                        key={pkt}
                        type="button"
                        onClick={() => setQPacket(pkt)}
                        className={`min-h-[40px] rounded-full px-4 text-xs font-extrabold tabular-nums ${
                          qPacket === pkt
                            ? 'bg-[#14274e] text-[#f4efdf]'
                            : 'border border-[#14274e]/25 bg-white text-[#14274e]'
                        }`}
                      >
                        {pkt === 'LATIHAN'
                          ? `Latihan Lama (${pktCount})`
                          : pkt === 'UTAMA'
                            ? `Ulangan Utama (${pktCount})`
                            : `Paket Remedial (${pktCount})`}
                      </button>
                    );
                  })}
                </div>
              )}
              {qPacket === 'LATIHAN' && (
                <p className="rounded-xl border border-[#059669]/30 bg-[#059669]/10 px-3.5 py-2 text-xs font-semibold text-[#047857]">
                  Soal pada paket <strong>Latihan Mandiri</strong> otomatis muncul di kartu{' '}
                  <strong>Latihan Soal</strong> siswa lengkap dengan pembahasan, tanpa memengaruhi nilai rapor.
                </p>
              )}

            {!handlers.isReadOnlySemester && (
              <div className="space-y-3">
                {/* Bar Impor Template & Salin dari Bank Soal */}
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-extrabold text-[#14274e]">
                      Impor Cepat / Salin dari Bank Soal ke Paket {qPacket}
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={downloadCbtQuestionTemplateXlsx}
                        className="min-h-[36px] rounded-xl border border-slate-200 bg-white px-3 text-[11px] font-bold text-[#14274e] hover:bg-slate-100"
                      >
                        Unduh Template Excel
                      </button>
                      <label className="inline-flex min-h-[36px] cursor-pointer items-center rounded-xl bg-[#14274e] px-3 text-[11px] font-extrabold text-white hover:bg-[#1e3a6e]">
                        {quickImportBusy ? 'Mengimpor...' : 'Impor Excel / JSON'}
                        <input
                          type="file"
                          accept=".xlsx,.xls,.csv,.json"
                          disabled={quickImportBusy}
                          className="sr-only"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = '';
                            if (f) void handleDirectImportToCurrentAssessment(f);
                          }}
                        />
                      </label>
                    </div>
                  </div>
                  <div className="mt-2.5 flex flex-col gap-2 sm:flex-row sm:items-center">
                    <select
                      value={quickBankPickId}
                      onChange={(e) => setQuickBankPickId(e.target.value)}
                      className="min-h-[40px] flex-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-[#14274e]"
                    >
                      <option value="">-- Pilih Bank Soal untuk Disalin --</option>
                      {savedBanks.map((b) => (
                        <option key={b.bankId} value={b.bankId}>
                          [Tersimpan] {b.title} ({savedBankItems.filter((i) => i.bankId === b.bankId).length} soal · Kelas {b.gradeLevel})
                        </option>
                      ))}
                      {EXTERNAL_PAI_QUESTION_BANKS.map((pack) => (
                        <option key={pack.bankId} value={pack.bankId}>
                          [Bawaan] {pack.title} ({pack.items.length} soal)
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={!quickBankPickId || assigningBankBusy}
                      onClick={() =>
                        void handleApplyBankSourceToAssessment(
                          quickBankPickId,
                          questionModalAss.assessmentId,
                          qPacket
                        )
                      }
                      className="min-h-[40px] rounded-xl bg-[#059669] px-4 text-xs font-extrabold text-white disabled:opacity-50"
                    >
                      {assigningBankBusy ? 'Menyalin...' : 'Salin ke Paket Ini'}
                    </button>
                  </div>
                </div>

                <form
                  onSubmit={handleAddQuestion}
                  className="space-y-3 rounded-2xl border border-[#14274e]/20 bg-[#f4efdf]/60 p-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-extrabold text-[#14274e]">
                      {editingQuestionId
                        ? `Edit Butir Soal Paket ${qPacket}`
                        : `Tambah Butir Soal Paket ${qPacket} (Pilihan A–E & Mendukung Teks Arab)`}
                    </p>
                    {editingQuestionId && (
                      <button
                        type="button"
                        onClick={resetQuestionEditorForm}
                        className="text-xs font-bold text-[#14274e]/75 underline"
                      >
                        Batal Edit
                      </button>
                    )}
                  </div>
                  <textarea
                    rows={2}
                    required
                    value={qStem}
                    onChange={(e) => setQStem(e.target.value)}
                    placeholder="Tulis pertanyaan (boleh menyertakan potongan ayat Al-Qur'an / hadis)..."
                    className="w-full rounded-xl border border-[#14274e]/30 bg-white p-3 text-sm"
                  />
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <input
                      type="text"
                      required
                      value={optA}
                      onChange={(e) => setOptA(e.target.value)}
                      placeholder="Pilihan A (Wajib)"
                      className="min-h-[42px] rounded-xl border border-[#14274e]/30 bg-white px-3.5 text-xs font-semibold"
                    />
                    <input
                      type="text"
                      required
                      value={optB}
                      onChange={(e) => setOptB(e.target.value)}
                      placeholder="Pilihan B (Wajib)"
                      className="min-h-[42px] rounded-xl border border-[#14274e]/30 bg-white px-3.5 text-xs font-semibold"
                    />
                    <input
                      type="text"
                      required
                      value={optC}
                      onChange={(e) => setOptC(e.target.value)}
                      placeholder="Pilihan C (Wajib)"
                      className="min-h-[42px] rounded-xl border border-[#14274e]/30 bg-white px-3.5 text-xs font-semibold"
                    />
                    <input
                      type="text"
                      required
                      value={optD}
                      onChange={(e) => setOptD(e.target.value)}
                      placeholder="Pilihan D (Wajib)"
                      className="min-h-[42px] rounded-xl border border-[#14274e]/30 bg-white px-3.5 text-xs font-semibold"
                    />
                    <input
                      type="text"
                      required
                      value={optE}
                      onChange={(e) => setOptE(e.target.value)}
                      placeholder="Pilihan E (Wajib)"
                      className="min-h-[42px] rounded-xl border border-[#14274e]/30 bg-white px-3.5 text-xs font-semibold"
                    />
                    <ThemedSelectButton
                      label=""
                      value={correctOpt}
                      options={['A', 'B', 'C', 'D', 'E'].map((k) => ({
                        value: k,
                        label: `Kunci Jawaban Benar: Pilihan ${k}`,
                      }))}
                      onChange={(v) => setCorrectOpt(v as 'A' | 'B' | 'C' | 'D' | 'E')}
                    />
                  </div>
                  <input
                    type="text"
                    value={explanation}
                    onChange={(e) => setExplanation(e.target.value)}
                    placeholder="Pembahasan singkat (tampil langsung pada Mode Latihan Soal)..."
                    className="min-h-[42px] w-full rounded-xl border border-[#14274e]/30 bg-white px-3.5 text-xs"
                  />
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={savingQuestionBusy}
                      className="min-h-[44px] w-full rounded-xl bg-[#059669] px-5 text-xs font-extrabold text-white disabled:opacity-50 sm:w-auto"
                    >
                      {savingQuestionBusy
                        ? 'Menyimpan...'
                        : editingQuestionId
                          ? 'Simpan Perubahan Soal'
                          : '+ Simpan Butir Soal'}
                    </button>
                  </div>
                </form>
              </div>
            )}

            <div className="space-y-2.5">
              {data.uhQuestions
                .filter(
                  (q) =>
                    q.assessmentId === questionModalAss.assessmentId && q.packetType === qPacket
                )
                .map((q, idx) => {
                  const key = data.uhAnswerKeys.find((k) => k.questionId === q.questionId);
                  return (
                    <div
                      key={q.questionId}
                      className="rounded-xl border border-[#14274e]/20 bg-white p-3.5 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-bold text-[#14274e]">
                          {idx + 1}. <ArabicAwareText text={q.stemText} />
                        </p>
                        {!handlers.isReadOnlySemester && (
                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingQuestionId(q.questionId);
                                setQStem(q.stemText);
                                setOptA(q.optionA);
                                setOptB(q.optionB);
                                setOptC(q.optionC || '');
                                setOptD(q.optionD || '');
                                setOptE(q.optionE || '');
                                setCorrectOpt(
                                  (key?.correctOption as 'A' | 'B' | 'C' | 'D' | 'E') || 'A'
                                );
                                setExplanation(key?.explanation || '');
                              }}
                              className="min-h-[36px] rounded-xl border border-[#14274e]/20 px-3 font-bold text-[#14274e] hover:bg-[#f4efdf]"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => handlers.onDeleteQuestion(q.questionId)}
                              className="min-h-[36px] rounded-xl border border-[#14274e]/20 px-3 font-bold text-red-800 hover:bg-[#ffb4a8]/30"
                            >
                              Hapus
                            </button>
                          </div>
                        )}
                      </div>
                      <div className="mt-2 grid grid-cols-1 gap-1 text-[#14274e]/80 sm:grid-cols-2">
                        <span>A. <ArabicAwareText text={q.optionA} /></span>
                        <span>B. <ArabicAwareText text={q.optionB} /></span>
                        {q.optionC && <span>C. <ArabicAwareText text={q.optionC} /></span>}
                        {q.optionD && <span>D. <ArabicAwareText text={q.optionD} /></span>}
                        {q.optionE && <span>E. <ArabicAwareText text={q.optionE} /></span>}
                      </div>
                      <p className="mt-2 font-bold text-[#059669]">
                        Kunci Jawaban: {key?.correctOption || '–'}{' '}
                        {key?.explanation ? `• ${key.explanation}` : ''}
                      </p>
                    </div>
                  );
                })}
            </div>
          </div>
          );
        })()}
      </ThemedModal>

      {/* Modal Bank Soal PAI & Template CBT (Impor / Ekspor / Pakai Ulang) */}
      <ThemedModal
        open={bankModalOpen}
        title="Bank Soal PAI & Template CBT"
        onClose={() => setBankModalOpen(false)}
        maxWidthClass="max-w-4xl"
      >
        <div className="space-y-5 text-xs">
          {/* 1. Unduh Template & Bank Bawaan */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
            <p className="text-xs font-extrabold text-[#14274e]">
              1. Unduh Template Soal (Kerjakan di Luar Aplikasi) atau Muat Bank Soal Bawaan
            </p>
            <p className="mt-1 text-[#14274e]/75">
              Anda dapat mengisi soal pilihan ganda A–E di Excel atau JSON menggunakan template resmi, lalu mengunggahnya kembali untuk disimpan permanen sebagai Bank Soal.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={downloadCbtQuestionTemplateXlsx}
                className="min-h-[40px] rounded-xl border border-slate-200 bg-white px-3.5 font-extrabold text-[#14274e] hover:bg-slate-100"
              >
                Unduh Template Excel (.xlsx)
              </button>
              <button
                type="button"
                onClick={downloadCbtQuestionTemplateJson}
                className="min-h-[40px] rounded-xl border border-slate-200 bg-white px-3.5 font-extrabold text-[#14274e] hover:bg-slate-100"
              >
                Unduh Template JSON (.json)
              </button>
            </div>
            <div className="mt-3 border-t border-slate-200 pt-3">
              <p className="mb-2 font-bold text-[#14274e]">
                Paket Contoh Bank Soal Eksternal (src/data/cbtQuestionBank.ts):
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {EXTERNAL_PAI_QUESTION_BANKS.map((pack) => (
                  <div
                    key={pack.bankId}
                    className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-3"
                  >
                    <div>
                      <p className="font-extrabold text-[#14274e]">Kelas {pack.gradeLevel} · {pack.items.length} Soal</p>
                      <p className="mt-0.5 font-bold text-[#059669]">{pack.topic}</p>
                      <p className="mt-1 text-[11px] text-[#14274e]/70">{pack.title}</p>
                    </div>
                    <button
                      type="button"
                      disabled={bankImportingBusy}
                      onClick={() => void handleLoadExternalBankPack(pack.bankId)}
                      className="mt-2.5 min-h-[36px] rounded-lg bg-[#14274e] px-3 font-extrabold text-white hover:bg-[#1e3a6e] disabled:opacity-50"
                    >
                      Simpan ke Bank Soal
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* 2. Impor Excel / JSON ke Bank Soal Baru */}
          <div className="rounded-2xl border border-[#059669]/30 bg-[#059669]/[0.06] p-4">
            <p className="font-extrabold text-[#047857]">
              2. Impor File Soal (.xlsx, .csv, atau .json) Menjadi Bank Soal Reusable
            </p>
            <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input
                type="text"
                value={bankImportTitle}
                onChange={(e) => setBankImportTitle(e.target.value)}
                placeholder="Nama Bank Soal (opsional, default dari nama file)"
                className="min-h-[40px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold"
              />
              <input
                type="text"
                value={bankImportTopic}
                onChange={(e) => setBankImportTopic(e.target.value)}
                placeholder="Topik / Bab PAI (opsional)"
                className="min-h-[40px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold"
              />
            </div>
            <div className="mt-3">
              <label className="inline-flex min-h-[42px] cursor-pointer items-center rounded-xl bg-[#059669] px-4 font-extrabold text-white hover:bg-[#047857]">
                {bankImportingBusy ? 'Sedang Mengimpor...' : '+ Unggah & Simpan ke Bank Soal'}
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv,.json"
                  disabled={bankImportingBusy}
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) void handleImportFileToBank(f);
                  }}
                />
              </label>
            </div>
          </div>

          {/* 3. Daftar Bank Soal Tersimpan & Distribusi ke Latihan/UH */}
          <div className="space-y-3">
            <p className="font-extrabold text-[#14274e]">
              3. Daftar Bank Soal Tersimpan ({savedBanks.length})
            </p>
            {savedBanks.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 p-5 text-center text-[#14274e]/70">
                Belum ada Bank Soal tersimpan. Unggah template soal atau muat paket contoh di atas.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
                <div className="space-y-2 lg:col-span-5">
                  {savedBanks.map((bank) => {
                    const count = savedBankItems.filter((i) => i.bankId === bank.bankId).length;
                    const active = selectedBankId === bank.bankId;
                    return (
                      <div
                        key={bank.bankId}
                        className={`rounded-xl border p-3 transition-colors ${
                          active
                            ? 'border-[#14274e] bg-[#14274e]/[0.05]'
                            : 'border-slate-200 bg-white'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedBankId(bank.bankId)}
                          className="w-full text-left"
                        >
                          <p className="font-extrabold text-[#14274e]">{bank.title}</p>
                          <p className="mt-0.5 text-[11px] text-[#059669] font-bold">
                            Kelas {bank.gradeLevel} · {count} Soal · {bank.topic}
                          </p>
                        </button>
                        <div className="mt-2 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              exportQuestionBankToXlsx(
                                bank.title,
                                savedBankItems.filter((i) => i.bankId === bank.bankId)
                              )
                            }
                            className="min-h-[32px] rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-bold text-[#14274e]"
                          >
                            Ekspor Excel
                          </button>
                          {handlers.onDeleteQuestionBank && (
                            <button
                              type="button"
                              onClick={() => void handlers.onDeleteQuestionBank?.(bank.bankId)}
                              className="min-h-[32px] rounded-lg border border-red-200 bg-red-50 px-2.5 text-[11px] font-bold text-red-700"
                            >
                              Hapus Bank
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-3.5 lg:col-span-7">
                  {(() => {
                    const activeBank = savedBanks.find((b) => b.bankId === selectedBankId);
                    const activeItems = activeBank
                      ? savedBankItems.filter((i) => i.bankId === activeBank.bankId)
                      : [];
                    if (!activeBank) {
                      return (
                        <p className="text-[#14274e]/70">
                          Pilih salah satu Bank Soal di sebelah kiri untuk melihat isi dan menggunakannya ke Latihan/UH.
                        </p>
                      );
                    }
                    const chosenTargetAss = allCbtTargetAssessments.find(
                      (a) => a.assessmentId === assignTargetAssId
                    );
                    const targetIsPractice = chosenTargetAss
                      ? isPracticeOnlyAssessment(chosenTargetAss)
                      : false;
                    return (
                      <>
                        <div className="rounded-xl border border-[#14274e]/15 bg-[#f4efdf]/55 p-3">
                          <p className="font-extrabold text-[#14274e]">
                            Gunakan &ldquo;{activeBank.title}&rdquo; ke Latihan / Ulangan Harian
                          </p>
                          <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
                            <select
                              value={assignTargetAssId}
                              onChange={(e) => {
                                const nextId = e.target.value;
                                setAssignTargetAssId(nextId);
                                const ass = allCbtTargetAssessments.find(
                                  (a) => a.assessmentId === nextId
                                );
                                if (ass) {
                                  setAssignTargetPacket(
                                    isPracticeOnlyAssessment(ass) ? 'LATIHAN' : 'UTAMA'
                                  );
                                }
                              }}
                              className="min-h-[40px] rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold sm:col-span-2"
                            >
                              {allCbtTargetAssessments.length === 0 && (
                                <option value="">Belum ada kartu Latihan/UH</option>
                              )}
                              {allCbtTargetAssessments.map((a) => (
                                <option key={a.assessmentId} value={a.assessmentId}>
                                  [{isPracticeOnlyAssessment(a) ? 'Latihan' : 'UH'} · Kls {a.gradeLevel}] {a.title}
                                </option>
                              ))}
                            </select>
                            <select
                              value={targetIsPractice ? 'LATIHAN' : assignTargetPacket}
                              disabled={targetIsPractice}
                              onChange={(e) =>
                                setAssignTargetPacket(e.target.value as QuestionPacketType)
                              }
                              className="min-h-[40px] rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold"
                            >
                              {targetIsPractice ? (
                                <option value="LATIHAN">Paket Latihan</option>
                              ) : (
                                <>
                                  <option value="UTAMA">UH Utama</option>
                                  <option value="REMEDIAL">UH Remedial</option>
                                </>
                              )}
                            </select>
                          </div>
                          <button
                            type="button"
                            disabled={!assignTargetAssId || assigningBankBusy || activeItems.length === 0}
                            onClick={() =>
                              void handleApplyBankSourceToAssessment(
                                activeBank.bankId,
                                assignTargetAssId,
                                targetIsPractice ? 'LATIHAN' : assignTargetPacket
                              )
                            }
                            className="mt-2.5 min-h-[40px] w-full rounded-xl bg-[#059669] px-4 font-extrabold text-white disabled:opacity-50"
                          >
                            {assigningBankBusy
                              ? 'Menyalin Butir Soal...'
                              : `Salin ${activeItems.length} Soal ke Kartu Tujuan`}
                          </button>
                        </div>

                        <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                          {activeItems.map((it, idx) => (
                            <div
                              key={it.itemId}
                              className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5"
                            >
                              <p className="font-bold text-[#14274e]">
                                {idx + 1}. <ArabicAwareText text={it.stemText} />
                              </p>
                              <p className="mt-1 text-[11px] font-bold text-[#059669]">
                                Kunci: {it.correctOption}
                                {it.explanation ? ` · ${it.explanation}` : ''}
                              </p>
                            </div>
                          ))}
                        </div>
                      </>
                    );
                  })()}
                </div>
              </div>
            )}
          </div>
        </div>
      </ThemedModal>

      {/* Modal Pemeriksaan Pengumpulan, Penilaian Langsung, Kumpul Tatap Muka & Buka Ulang UH */}
      <ThemedModal
        open={Boolean(inspectAss)}
        title={`Pemeriksaan Kelas — ${inspectAss?.title || ''}`}
        onClose={() => setInspectAss(null)}
        maxWidthClass="max-w-4xl"
      >
        {inspectAss && (() => {
          const inspectClassStudents = sortStudentsAlphabetically(
            data.students.filter(
              (s) =>
                s.activeClassId === inspectClassId && s.status === 'AKTIF' && !s.deletedAtIso
            )
          );
          const inspectDl = data.deadlines.find(
            (d) => d.assessmentId === inspectAss.assessmentId && d.classId === inspectClassId
          );

          const isGroupInspection =
            inspectAss.type === 'TUGAS' && Boolean(inspectAss.isGroupTask);
          const inspectGroups = isGroupInspection
            ? (data.taskGroups || []).filter(
                (g) => g.assessmentId === inspectAss.assessmentId && g.classId === inspectClassId
              )
            : [];

          const findGroupForStudent = (studentId: string): TaskGroupRecord | undefined =>
            inspectGroups.find((g) => g.memberStudentIds.includes(studentId));

          const findSubmissionForGroup = (grp: TaskGroupRecord): SubmissionRecord | undefined =>
            data.submissions.find(
              (sb) =>
                sb.assessmentId === inspectAss.assessmentId &&
                (sb.groupId === grp.groupId || grp.memberStudentIds.includes(sb.studentId))
            );

          const findSubmissionForStudent = (stu: StudentRecord): SubmissionRecord | undefined => {
            if (isGroupInspection) {
              const grp = findGroupForStudent(stu.studentId);
              if (grp) return findSubmissionForGroup(grp);
            }
            return data.submissions.find(
              (sb) => sb.assessmentId === inspectAss.assessmentId && sb.studentId === stu.studentId
            );
          };

          const countNeedsGrading = inspectClassStudents.filter((stu) => {
            const sub = findSubmissionForStudent(stu);
            const sc = data.scores.find(
              (s) => s.assessmentId === inspectAss.assessmentId && s.studentId === stu.studentId
            );
            return Boolean(sub) && !sc;
          }).length;

          const countGraded = inspectClassStudents.filter((stu) =>
            data.scores.some(
              (s) => s.assessmentId === inspectAss.assessmentId && s.studentId === stu.studentId
            )
          ).length;

          const countMissing = inspectClassStudents.filter((stu) => {
            if (inspectAss.type === 'TUGAS') {
              const hasSub = Boolean(findSubmissionForStudent(stu));
              const hasSc = data.scores.some(
                (s) => s.assessmentId === inspectAss.assessmentId && s.studentId === stu.studentId
              );
              return !hasSub && !hasSc;
            }
            return !data.uhAttempts.some(
              (at) =>
                at.assessmentId === inspectAss.assessmentId &&
                at.studentId === stu.studentId &&
                at.status !== 'DIBATALKAN_GURU'
            );
          }).length;

          const matchesStudentFilter = (stu: StudentRecord): boolean => {
            if (inspectFilter === 'ALL' || inspectAss.type !== 'TUGAS') return true;
            const hasSub = Boolean(findSubmissionForStudent(stu));
            const hasSc = data.scores.some(
              (s) => s.assessmentId === inspectAss.assessmentId && s.studentId === stu.studentId
            );
            if (inspectFilter === 'NEEDS_GRADING') return hasSub && !hasSc;
            if (inspectFilter === 'GRADED') return hasSc;
            return !hasSub && !hasSc;
          };

          const visibleStudents = inspectClassStudents.filter(matchesStudentFilter);
          const groupedStudentIds = new Set(inspectGroups.flatMap((g) => g.memberStudentIds));
          const visibleUngroupedStudents = isGroupInspection
            ? visibleStudents.filter((stu) => !groupedStudentIds.has(stu.studentId))
            : visibleStudents;

          const handleSaveInlineTaskScore = async (
            stu: StudentRecord,
            sub: SubmissionRecord | undefined,
            mode: 'SCORE_ONLY' | 'OFFLINE_WITH_SCORE' | 'OFFLINE_MARK_ONLY',
            grp?: TaskGroupRecord
          ) => {
            const draftKey = `${inspectAss.assessmentId}_${stu.studentId}`;
            const draft = inlineScoreDrafts[draftKey];
            const existingScore = data.scores.find(
              (s) => s.assessmentId === inspectAss.assessmentId && s.studentId === stu.studentId
            );
            const rawStr = (draft?.raw ?? (existingScore ? String(existingScore.rawScore) : '')).trim();
            const commentStr = (draft?.comment ?? existingScore?.teacherComment ?? '').trim();

            if (mode !== 'OFFLINE_MARK_ONLY') {
              const numVal = Number(rawStr);
              if (!rawStr || Number.isNaN(numVal) || numVal < 0 || numVal > 100) {
                handlers.onNotify('error', `Masukkan angka nilai 0 sampai 100 untuk ${stu.fullName}.`);
                return;
              }
            }

            setSavingInlineKey(draftKey);
            try {
              const offlineSubmission: SubmissionRecord | undefined =
                !sub && (mode === 'OFFLINE_WITH_SCORE' || mode === 'OFFLINE_MARK_ONLY')
                  ? {
                      submissionId: grp
                        ? `grp_${inspectAss.assessmentId}_${grp.groupId}`
                        : `${inspectAss.assessmentId}_${stu.studentId}`,
                      assessmentId: inspectAss.assessmentId,
                      semesterId: data.activeSemesterId,
                      classId: inspectClassId,
                      studentId: stu.studentId,
                      studentUid: stu.studentUid || '',
                      teacherUid: handlers.teacherUid,
                      fileId: '',
                      fileName: '',
                      submittedLink: '',
                      studentNote: grp
                        ? `Dikumpulkan langsung ke Guru oleh ${grp.groupName} (Tatap Muka)`
                        : 'Dikumpulkan langsung ke Guru (Tatap Muka / Luring)',
                      submittedAtIso: new Date().toISOString(),
                      isLate: false,
                      daysLate: 0,
                      penaltyPercent: 0,
                      penaltyWaivedByTeacher: false,
                      reuploadCount: 0,
                      revisionRequested: false,
                      revisionNote: '',
                      isPinnedPortfolio: false,
                      lastRequestId: `req_off_${Date.now()}`,
                      ...(grp
                        ? {
                            groupId: grp.groupId,
                            submittedByStudentId: stu.studentId,
                            submittedByName: stu.fullName.slice(0, 120),
                            sharedStudentUids: grp.memberStudentUids,
                          }
                        : {}),
                    }
                  : undefined;

              if (mode === 'OFFLINE_MARK_ONLY' && offlineSubmission) {
                await handlers.onUpdateSubmission(offlineSubmission);
                handlers.onNotify(
                  'success',
                  grp
                    ? `${grp.groupName} ditandai sudah mengumpulkan langsung (tatap muka).`
                    : `${stu.fullName} ditandai sudah mengumpulkan langsung (tatap muka).`
                );
                return;
              }

              const raw = Math.max(0, Math.min(100, Math.round(Number(rawStr))));
              const calc = computeTaskEffectiveScore(
                raw,
                sub?.penaltyPercent || 0,
                sub?.penaltyWaivedByTeacher || false
              );
              const existingInlineScore = data.scores.find(
                (sc) => sc.assessmentId === inspectAss.assessmentId && sc.studentId === stu.studentId
              );
              const scoreRecord: AssessmentScoreRecord = {
                scoreId:
                  existingInlineScore?.scoreId || `${inspectAss.assessmentId}_${stu.studentId}`,
                assessmentId: inspectAss.assessmentId,
                assessmentType: inspectAss.type,
                semesterId: data.activeSemesterId,
                classId: inspectClassId,
                studentId: stu.studentId,
                studentUid: stu.studentUid || '',
                teacherUid: handlers.teacherUid,
                rawScore: raw,
                penaltyAppliedPercent: calc.appliedPenaltyPercent,
                originalScore: raw,
                effectiveScore: calc.effectiveScore,
                teacherComment: (
                  commentStr ||
                  (offlineSubmission ? 'Dikumpulkan langsung ke Guru (Tatap Muka).' : '')
                ).slice(0, 300),
                isPublishedToStudent: inspectDl?.scoresPublished ?? true,
              };

              if (offlineSubmission) {
                await handlers.onUpdateSubmission(offlineSubmission, scoreRecord);
                handlers.onNotify(
                  'success',
                  `Pengumpulan langsung & nilai ${stu.fullName} (${calc.effectiveScore}) tersimpan.`
                );
              } else {
                await handlers.onSaveScoresBatch([scoreRecord]);
              }
            } finally {
              setSavingInlineKey(null);
            }
          };

          const handleApplyGroupScoreBatch = async (
            grp: TaskGroupRecord,
            members: StudentRecord[],
            sub: SubmissionRecord | undefined
          ) => {
            if (members.length === 0) return;
            const grpKey = `${inspectAss.assessmentId}_${grp.groupId}`;
            const draft = groupScoreDrafts[grpKey];
            const rawStr = (draft?.raw ?? '').trim();
            const numVal = Number(rawStr);
            if (!rawStr || Number.isNaN(numVal) || numVal < 0 || numVal > 100) {
              handlers.onNotify('error', `Masukkan angka nilai 0 sampai 100 untuk ${grp.groupName}.`);
              return;
            }

            const raw = Math.max(0, Math.min(100, Math.round(numVal)));
            const calc = computeTaskEffectiveScore(
              raw,
              sub?.penaltyPercent || 0,
              sub?.penaltyWaivedByTeacher || false
            );
            const commentStr = (draft?.comment ?? '').trim();

            setSavingInlineKey(grpKey);
            try {
              if (!sub) {
                const rep = members[0];
                const offlineGrpSub: SubmissionRecord = {
                  submissionId: `grp_${inspectAss.assessmentId}_${grp.groupId}`,
                  assessmentId: inspectAss.assessmentId,
                  semesterId: data.activeSemesterId,
                  classId: inspectClassId,
                  studentId: rep.studentId,
                  studentUid: rep.studentUid || '',
                  teacherUid: handlers.teacherUid,
                  fileId: '',
                  fileName: '',
                  submittedLink: '',
                  studentNote: `Dikumpulkan langsung ke Guru oleh ${grp.groupName} (Tatap Muka)`,
                  submittedAtIso: new Date().toISOString(),
                  isLate: false,
                  daysLate: 0,
                  penaltyPercent: 0,
                  penaltyWaivedByTeacher: false,
                  reuploadCount: 0,
                  revisionRequested: false,
                  revisionNote: '',
                  isPinnedPortfolio: false,
                  lastRequestId: `req_off_${Date.now()}`,
                  groupId: grp.groupId,
                  submittedByStudentId: rep.studentId,
                  submittedByName: rep.fullName.slice(0, 120),
                  sharedStudentUids: grp.memberStudentUids,
                };
                await handlers.onUpdateSubmission(offlineGrpSub);
              }

              const batchScores: AssessmentScoreRecord[] = members.map((stu) => {
                const existingMemberScore = data.scores.find(
                  (sc) => sc.assessmentId === inspectAss.assessmentId && sc.studentId === stu.studentId
                );
                return {
                  scoreId:
                    existingMemberScore?.scoreId || `${inspectAss.assessmentId}_${stu.studentId}`,
                assessmentId: inspectAss.assessmentId,
                assessmentType: inspectAss.type,
                semesterId: data.activeSemesterId,
                classId: inspectClassId,
                studentId: stu.studentId,
                studentUid: stu.studentUid || '',
                teacherUid: handlers.teacherUid,
                rawScore: raw,
                penaltyAppliedPercent: calc.appliedPenaltyPercent,
                originalScore: raw,
                effectiveScore: calc.effectiveScore,
                  teacherComment: (
                    commentStr || `Nilai kelompok ${grp.groupName}`
                  ).slice(0, 300),
                  isPublishedToStudent: inspectDl?.scoresPublished ?? true,
                };
              });

              await handlers.onSaveScoresBatch(batchScores);
              setInlineScoreDrafts((prev) => {
                const next = { ...prev };
                for (const stu of members) {
                  next[`${inspectAss.assessmentId}_${stu.studentId}`] = {
                    raw: String(raw),
                    comment: (commentStr || `Nilai kelompok ${grp.groupName}`).slice(0, 300),
                  };
                }
                return next;
              });
              handlers.onNotify(
                'success',
                `Nilai ${calc.effectiveScore} diterapkan untuk ${members.length} anggota ${grp.groupName}.`
              );
            } finally {
              setSavingInlineKey(null);
            }
          };

          const renderSubmissionMetaAndActions = (
            sub: SubmissionRecord | undefined,
            existingScore: AssessmentScoreRecord | undefined,
            attempt: ReturnType<typeof data.uhAttempts.find>,
            isGroupSharedBox = false
          ) => {
            const isOfflineSubmission =
              Boolean(sub) &&
              !sub?.fileId &&
              !sub?.submittedLink &&
              (sub?.studentNote || '').toLowerCase().includes('langsung');

            if (inspectAss.type === 'TUGAS') {
              if (!sub) {
                return (
                  <p className="mt-0.5 font-semibold text-red-800">
                    {existingScore
                      ? 'Belum unggah berkas daring (nilai sudah tercatat langsung).'
                      : isGroupSharedBox
                        ? 'Kelompok ini belum mengumpulkan tugas melalui aplikasi.'
                        : 'Belum mengumpulkan melalui aplikasi'}
                  </p>
                );
              }
              return (
                <div className="mt-1 space-y-1 text-[#14274e]/80">
                  <p className="tabular-nums">
                    {isOfflineSubmission
                      ? `Dikumpulkan langsung ke Guru (Tatap Muka) • Dicatat ${formatWibDateTime(sub.submittedAtIso)}`
                      : `Dikumpulkan${sub.submittedByName ? ` oleh ${sub.submittedByName}` : ''}: ${formatWibDateTime(sub.submittedAtIso)}`}
                    {!isOfflineSubmission &&
                      (sub.isLate
                        ? ` • Terlambat ${sub.daysLate} hari (${sub.penaltyWaivedByTeacher ? 'Potongan dibatalkan Guru' : `Potongan ${sub.penaltyPercent}%`})`
                        : ' • Tepat Waktu')}
                    {sub.isPinnedPortfolio ? ' • Portofolio Permanen' : ''}
                    {sub.revisionRequested ? ' • Menunggu Revisi' : ''}
                  </p>
                  {sub.studentNote && !isOfflineSubmission && (
                    <p className="italic text-[#14274e]/75">
                      Catatan siswa: "{sub.studentNote}"
                    </p>
                  )}
                  <div className="flex flex-wrap gap-3">
                    {sub.fileId && (
                      <button
                        type="button"
                        onPointerEnter={() => void fetchProtectedFileBlobUrl(sub.fileId!)}
                        onTouchStart={() => void fetchProtectedFileBlobUrl(sub.fileId!)}
                        onClick={async () => {
                          const ok = await openProtectedFile(sub.fileId!, sub.fileName);
                          if (!ok) {
                            handlers.onNotify('error', 'Gagal memuat berkas kiriman siswa.');
                          }
                        }}
                        className="inline-flex min-h-[36px] items-center font-bold text-[#059669] underline"
                      >
                        Buka Berkas ({sub.fileName || 'Lampiran'})
                      </button>
                    )}
                    {sub.submittedLink && (
                      <a
                        href={sub.submittedLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[36px] items-center font-bold text-[#059669] underline"
                      >
                        Buka Tautan Tugas
                      </a>
                    )}
                  </div>
                </div>
              );
            }

            if (attempt) {
              return (
                <p className="mt-0.5 text-[#14274e]/80 tabular-nums">
                  Status Ujian:{' '}
                  {attempt.status === 'BERJALAN' ? 'Sedang Mengerjakan' : 'Selesai'} (
                  {attempt.attemptKind === 'REMEDIAL' ? 'Remedial' : 'Utama'}) • Nilai
                  Otomatis: <strong>{attempt.computedScore ?? '–'}</strong>
                </p>
              );
            }
            return (
              <p className="mt-0.5 text-[#14274e]/65">Belum ada percobaan ujian daring</p>
            );
          };

          const renderSubmissionButtons = (
            sub: SubmissionRecord | undefined,
            attempt: ReturnType<typeof data.uhAttempts.find>
          ) => {
            if (handlers.isReadOnlySemester) return null;
            const isOfflineSubmission =
              Boolean(sub) &&
              !sub?.fileId &&
              !sub?.submittedLink &&
              (sub?.studentNote || '').toLowerCase().includes('langsung');

            return (
              <div className="flex flex-wrap items-center gap-1.5">
                {inspectAss.type === 'TUGAS' && sub && (
                  <>
                    {!isOfflineSubmission && (
                      <button
                        type="button"
                        onClick={() => handleTogglePinPortfolio(sub)}
                        className={`min-h-[38px] rounded-full border px-3 font-bold ${
                          sub.isPinnedPortfolio
                            ? 'border-[#059669] bg-[#059669]/15 text-[#047857]'
                            : 'border-[#14274e]/25 bg-white text-[#14274e]'
                        }`}
                      >
                        {sub.isPinnedPortfolio ? 'Portofolio Aktif' : 'Jadikan Portofolio'}
                      </button>
                    )}
                    {sub.isLate && (
                      <button
                        type="button"
                        onClick={() => handleToggleWaivePenalty(sub)}
                        className="min-h-[38px] rounded-full border border-[#14274e]/25 bg-[#f4efdf] px-3 font-bold text-[#14274e]"
                      >
                        {sub.penaltyWaivedByTeacher
                          ? 'Terapkan Potongan'
                          : 'Bebaskan Potongan'}
                      </button>
                    )}
                    {!isOfflineSubmission && (
                      <button
                        type="button"
                        onClick={() => {
                          if (sub.revisionRequested) {
                            void handlers.onUpdateSubmission({
                              ...sub,
                              revisionRequested: false,
                              revisionNote: '',
                            });
                          } else {
                            setRevisionPromptSub(sub);
                            setRevisionNoteText(sub.revisionNote || '');
                          }
                        }}
                        className="min-h-[38px] rounded-full border border-[#14274e]/25 px-3 font-bold text-[#14274e]"
                      >
                        {sub.revisionRequested ? 'Batalkan Revisi' : 'Minta Revisi'}
                      </button>
                    )}
                  </>
                )}

                {inspectAss.type === 'UH' && attempt && (() => {
                  const soalUtama = data.uhQuestions.filter(
                    (q) => q.assessmentId === inspectAss.assessmentId && q.packetType === 'UTAMA'
                  ).length;
                  const jawabanKirim = attempt.submittedAnswers;
                  const terjawab = jawabanKirim
                    ? Object.values(jawabanKirim).filter(Boolean).length
                    : 0;
                  // Aturan: hanya ulangan utama yang belum dijawab lengkap yang boleh dibuka ulang
                  const bolehBuka =
                    attempt.attemptKind !== 'REMEDIAL' &&
                    (attempt.status === 'BERJALAN' ||
                      (Boolean(jawabanKirim) && soalUtama > 0 && terjawab < soalUtama));
                  return (
                    <button
                      type="button"
                      disabled={!bolehBuka}
                      onClick={() => handlers.onReopenUhAttempt(attempt.attemptId)}
                      className={`min-h-[38px] rounded-full border px-3.5 font-bold ${
                        !bolehBuka
                          ? 'cursor-not-allowed border-slate-300 bg-slate-100 text-slate-400'
                          : 'border-[#14274e] bg-[#ffb4a8]/45 text-[#14274e]'
                      }`}
                    >
                      {bolehBuka
                        ? 'Buka Ulang Ujian (Kendala Teknis)'
                        : 'Tidak Bisa Dibuka Ulang (sudah dijawab lengkap)'}
                    </button>
                  );
                })()}
                {inspectAss.type === 'UH' && attempt && (() => {
                  const soal = data.uhQuestions
                    .filter((q) => q.assessmentId === inspectAss.assessmentId && q.packetType === 'UTAMA')
                    .sort((a, b) => a.orderIndex - b.orderIndex);
                  const jawaban = attempt.submittedAnswers || attempt.draftAnswers || {};
                  const kunciOf = (qid: string) =>
                    data.uhAnswerKeys.find((k) => k.questionId === qid)?.correctOption || '';
                  const benar = soal.filter((q) => Boolean(kunciOf(q.questionId)) && jawaban[q.questionId] === kunciOf(q.questionId)).length;
                  return (
                    <details className="w-full rounded-xl border border-[#14274e]/15 bg-white p-3 text-[11px] text-[#14274e]">
                      <summary className="cursor-pointer font-extrabold">
                        Detail pengerjaan · {benar} dari {soal.length} benar
                      </summary>
                      <div className="mt-2 space-y-1">
                        <p>Mulai: {formatWibDateTime(attempt.startedAtIso)}</p>
                        <p>Batas kumpul: {formatWibDateTime(attempt.mustSubmitByIso)}</p>
                        <p>
                          Dikumpulkan:{' '}
                          {attempt.submittedAtIso ? formatWibDateTime(attempt.submittedAtIso) : 'belum dikumpulkan'}
                        </p>
                        <ol className="mt-2 list-decimal space-y-1 pl-5">
                          {soal.map((q) => {
                            const kunci = kunciOf(q.questionId) || '-';
                            const ans = jawaban[q.questionId];
                            const ragu = attempt.flaggedQuestionIds?.includes(q.questionId);
                            return (
                              <li key={q.questionId}>
                                {ans ? `Jawab ${ans}` : 'Tidak dijawab'} · kunci {kunci} ·{' '}
                                {ans && ans === kunci ? 'benar' : 'salah/kosong'}
                                {ragu ? ' · ditandai ragu' : ''}
                              </li>
                            );
                          })}
                        </ol>
                      </div>
                    </details>
                  );
                })()}
              </div>
            );
          };

          const renderStudentInlineRow = (
            stu: StudentRecord,
            sub: SubmissionRecord | undefined,
            hideSubmissionMeta = false
          ) => {
            const existingScore = data.scores.find(
              (sc) =>
                sc.assessmentId === inspectAss.assessmentId && sc.studentId === stu.studentId
            );
            const attempt = data.uhAttempts.find(
              (at) =>
                at.assessmentId === inspectAss.assessmentId &&
                at.studentId === stu.studentId &&
                at.status !== 'DIBATALKAN_GURU'
            );

            const draftKey = `${inspectAss.assessmentId}_${stu.studentId}`;
            const draft = inlineScoreDrafts[draftKey];
            const rawInputVal =
              draft?.raw ?? (existingScore ? String(existingScore.rawScore) : '');
            const commentInputVal = draft?.comment ?? existingScore?.teacherComment ?? '';
            const numericRaw = Number(rawInputVal);
            const previewCalc =
              rawInputVal.trim() !== '' && !Number.isNaN(numericRaw)
                ? computeTaskEffectiveScore(
                    Math.max(0, Math.min(100, Math.round(numericRaw))),
                    sub?.penaltyPercent || 0,
                    sub?.penaltyWaivedByTeacher || false
                  )
                : null;

            return (
              <div
                key={stu.studentId}
                id={`inspect-row-${stu.studentId}`}
                className={`space-y-2.5 p-3.5 text-xs ${
                  highlightStudentId === stu.studentId
                    ? 'rounded-xl bg-[#ecfdf5] ring-2 ring-[#059669]'
                    : ''
                }`}
              >
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-extrabold text-[#14274e]">
                        {stu.fullName}{' '}
                        <span className="font-normal text-[#14274e]/65 tabular-nums">
                          (NIS {stu.nis})
                        </span>
                      </p>
                      {inspectAss.type === 'TUGAS' && existingScore && (
                        <span className="rounded-lg bg-[#059669]/12 px-2 py-0.5 text-[11px] font-extrabold text-[#047857] tabular-nums">
                          Nilai Akhir: {existingScore.effectiveScore}
                          {existingScore.penaltyAppliedPercent > 0
                            ? ` (Mentah ${existingScore.rawScore}, Pot. ${existingScore.penaltyAppliedPercent}%)`
                            : ''}
                        </span>
                      )}
                      {inspectAss.type === 'UH' && attempt && attempt.correctCount !== undefined && (
                        <span className="rounded-lg bg-[#14274e]/8 px-2 py-0.5 text-[11px] font-semibold text-[#14274e] tabular-nums">
                          Diagnosa: benar {attempt.correctCount} dari {attempt.scoreDenominator ?? '-'} soal 
                          (dijawab {attempt.answeredCount ?? '-'}, soal dikirim {attempt.submittedQuestionCount ?? '-'}, 
                          soal resmi {attempt.officialQuestionCount ?? '-'}), nilai sistem {attempt.computedScore ?? '-'}
                        </span>
                      )}
                      {inspectAss.type === 'TUGAS' && sub && !existingScore && (
                        <span className="rounded-lg bg-[#e4d8b4]/85 px-2 py-0.5 text-[11px] font-bold text-[#14274e]">
                          Perlu Dinilai
                        </span>
                      )}
                    </div>

                    {!hideSubmissionMeta &&
                      renderSubmissionMetaAndActions(sub, existingScore, attempt)}
                  </div>

                  {!hideSubmissionMeta && renderSubmissionButtons(sub, attempt)}
                </div>

                {inspectAss.type === 'TUGAS' && !handlers.isReadOnlySemester && (
                  <div className="flex flex-col gap-2 rounded-xl border border-[#14274e]/10 bg-[#f4efdf]/45 p-2.5 sm:flex-row sm:items-end">
                    <div className="w-full sm:w-28">
                      <label className="mb-1 block text-[11px] font-bold text-[#14274e]/80">
                        Nilai (0–100)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        placeholder="0–100"
                        value={rawInputVal}
                        onChange={(e) =>
                          setInlineScoreDrafts((prev) => ({
                            ...prev,
                            [draftKey]: {
                              raw: e.target.value,
                              comment: commentInputVal,
                            },
                          }))
                        }
                        className="min-h-[38px] w-full rounded-xl border border-[#14274e]/20 bg-white px-3 text-xs font-extrabold text-[#14274e] tabular-nums focus:border-[#059669] focus:outline-none"
                      />
                    </div>

                    <div className="flex-1">
                      <label className="mb-1 block text-[11px] font-bold text-[#14274e]/80">
                        Catatan Guru (Opsional)
                        {previewCalc && previewCalc.appliedPenaltyPercent > 0 && (
                          <span className="ml-2 font-extrabold text-[#b91c1c] tabular-nums">
                            • Akhir setelah pot. {previewCalc.appliedPenaltyPercent}%:{' '}
                            {previewCalc.effectiveScore}
                          </span>
                        )}
                      </label>
                      <input
                        type="text"
                        maxLength={300}
                        placeholder={
                          sub
                            ? 'Tulis umpan balik singkat untuk siswa...'
                            : 'Catatan tugas atau keterangan kumpul langsung...'
                        }
                        value={commentInputVal}
                        onChange={(e) =>
                          setInlineScoreDrafts((prev) => ({
                            ...prev,
                            [draftKey]: {
                              raw: rawInputVal,
                              comment: e.target.value,
                            },
                          }))
                        }
                        className="min-h-[38px] w-full rounded-xl border border-[#14274e]/20 bg-white px-3 text-xs text-[#14274e] focus:border-[#059669] focus:outline-none"
                      />
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {sub ? (
                        <button
                          type="button"
                          disabled={savingInlineKey === draftKey}
                          onClick={() =>
                            void handleSaveInlineTaskScore(stu, sub, 'SCORE_ONLY')
                          }
                          className="min-h-[38px] whitespace-nowrap rounded-xl bg-[#059669] px-3.5 text-xs font-extrabold text-white shadow-[0_2px_8px_rgba(5,150,105,0.2)] transition-colors hover:bg-[#047857] disabled:opacity-50"
                        >
                          {savingInlineKey === draftKey
                            ? 'Menyimpan...'
                            : existingScore
                              ? 'Perbarui Nilai'
                              : 'Simpan Nilai'}
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            disabled={savingInlineKey === draftKey}
                            onClick={() =>
                              void handleSaveInlineTaskScore(
                                stu,
                                undefined,
                                'OFFLINE_WITH_SCORE'
                              )
                            }
                            className="min-h-[38px] whitespace-nowrap rounded-xl bg-[#059669] px-3.5 text-xs font-extrabold text-white shadow-[0_2px_8px_rgba(5,150,105,0.2)] transition-colors hover:bg-[#047857] disabled:opacity-50"
                          >
                            {savingInlineKey === draftKey
                              ? 'Menyimpan...'
                              : 'Simpan Nilai & Tandai Kumpul'}
                          </button>
                          {!rawInputVal.trim() && (
                            <button
                              type="button"
                              disabled={savingInlineKey === draftKey}
                              onClick={() =>
                                void handleSaveInlineTaskScore(
                                  stu,
                                  undefined,
                                  'OFFLINE_MARK_ONLY'
                                )
                              }
                              className="min-h-[38px] whitespace-nowrap rounded-xl border border-[#14274e]/20 bg-white px-3 text-[11px] font-bold text-[#14274e] hover:bg-[#e4d8b4]/50 disabled:opacity-50"
                            >
                              Tandai Kumpul Langsung
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          };

          return (
          <div className="space-y-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
              <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:pb-0">
                {gradeClasses.map((cls) => (
                  <button
                    key={cls.classId}
                    type="button"
                    onClick={() => setInspectClassId(cls.classId)}
                    className={`min-h-[42px] shrink-0 rounded-full px-4 text-xs font-extrabold ${
                      inspectClassId === cls.classId
                        ? 'bg-[#14274e] text-[#f4efdf]'
                        : 'border border-[#14274e]/25 bg-white text-[#14274e]'
                    }`}
                  >
                    Kelas {cls.className}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {isGroupInspection && inspectClassId && !handlers.isReadOnlySemester && (
                  <button
                    type="button"
                    onClick={() => {
                      const targetAss = inspectAss;
                      const targetCls = inspectClassId;
                      setInspectAss(null);
                      openGroupModalForAssessment(targetAss, targetCls);
                    }}
                    className="min-h-[42px] rounded-full border border-[#059669]/35 bg-[#059669]/10 px-4 text-xs font-extrabold text-[#047857] hover:bg-[#059669] hover:text-white"
                  >
                    Atur Kelompok Kelas Ini ({inspectGroups.length})
                  </button>
                )}
                {inspectClassId && (
                  <button
                    type="button"
                    onClick={() => handleCopyWhatsAppReminder(inspectAss, inspectClassId)}
                    className="min-h-[42px] w-full rounded-full bg-[#059669] px-4 text-xs font-extrabold text-white sm:w-auto"
                  >
                    Salin Pengingat WhatsApp
                  </button>
                )}
              </div>
            </div>

            {inspectAss.type === 'TUGAS' && (
              <div className="flex flex-wrap gap-1.5 rounded-2xl border border-[#14274e]/10 bg-[#f4efdf]/65 p-1.5">
                {[
                  { id: 'ALL' as const, label: `Semua (${inspectClassStudents.length})` },
                  { id: 'NEEDS_GRADING' as const, label: `Perlu Dinilai (${countNeedsGrading})` },
                  { id: 'GRADED' as const, label: `Sudah Dinilai (${countGraded})` },
                  { id: 'MISSING' as const, label: `Belum Mengumpulkan (${countMissing})` },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setInspectFilter(tab.id)}
                    className={`min-h-[36px] rounded-xl px-3 text-xs font-extrabold transition-colors tabular-nums ${
                      inspectFilter === tab.id
                        ? 'bg-[#14274e] text-[#f4efdf]'
                        : 'text-[#14274e]/80 hover:bg-white/80'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            )}

            {/* Tampilan Kelompok untuk Tugas Berkelompok */}
            {isGroupInspection && inspectGroups.length > 0 && (
              <div className="space-y-3">
                {inspectGroups.map((grp) => {
                  const members = sortStudentsAlphabetically(
                    inspectClassStudents.filter((stu) =>
                      grp.memberStudentIds.includes(stu.studentId)
                    )
                  );
                  const visibleMembers = members.filter(matchesStudentFilter);
                  if (visibleMembers.length === 0) return null;

                  const grpSub = findSubmissionForGroup(grp);
                  const grpKey = `${inspectAss.assessmentId}_${grp.groupId}`;
                  const grpDraft = groupScoreDrafts[grpKey] || { raw: '', comment: '' };
                  const allGraded = members.every((m) =>
                    data.scores.some(
                      (sc) =>
                        sc.assessmentId === inspectAss.assessmentId && sc.studentId === m.studentId
                    )
                  );

                  return (
                    <div
                      key={grp.groupId}
                      className="overflow-hidden rounded-2xl border border-[#14274e]/20 bg-white shadow-[0_2px_10px_rgba(20,39,78,0.04)]"
                    >
                      <div className="border-b border-[#14274e]/12 bg-[#f4efdf]/65 p-3.5 text-xs">
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-extrabold text-[#14274e]">
                                {grp.groupName}
                              </span>
                              <span className="rounded-lg bg-[#14274e]/10 px-2 py-0.5 text-[11px] font-bold text-[#14274e] tabular-nums">
                                {members.length} Anggota
                              </span>
                              {allGraded ? (
                                <span className="rounded-lg bg-[#059669]/15 px-2 py-0.5 text-[11px] font-extrabold text-[#047857]">
                                  Semua Sudah Dinilai
                                </span>
                              ) : grpSub ? (
                                <span className="rounded-lg bg-[#e4d8b4] px-2 py-0.5 text-[11px] font-bold text-[#14274e]">
                                  Perwakilan Sudah Kumpul • Perlu Dinilai
                                </span>
                              ) : null}
                            </div>
                            {renderSubmissionMetaAndActions(grpSub, undefined, undefined, true)}
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            {renderSubmissionButtons(grpSub, undefined)}
                            {!grpSub && !handlers.isReadOnlySemester && members.length > 0 && (
                              <button
                                type="button"
                                disabled={savingInlineKey === `${inspectAss.assessmentId}_${members[0].studentId}`}
                                onClick={() =>
                                  void handleSaveInlineTaskScore(
                                    members[0],
                                    undefined,
                                    'OFFLINE_MARK_ONLY',
                                    grp
                                  )
                                }
                                className="min-h-[38px] rounded-full border border-[#14274e]/25 bg-white px-3.5 text-[11px] font-bold text-[#14274e] hover:bg-[#e4d8b4]/60"
                              >
                                Tandai Kumpul Langsung Kelompok
                              </button>
                            )}
                          </div>
                        </div>

                        {!handlers.isReadOnlySemester && (
                          <div className="mt-3 flex flex-col gap-2 rounded-xl border border-[#059669]/25 bg-white p-2.5 sm:flex-row sm:items-end">
                            <div className="w-full sm:w-28">
                              <label className="mb-1 block text-[11px] font-bold text-[#047857]">
                                Nilai Kelompok
                              </label>
                              <input
                                type="number"
                                min={0}
                                max={100}
                                placeholder="0–100"
                                value={grpDraft.raw}
                                onChange={(e) =>
                                  setGroupScoreDrafts((prev) => ({
                                    ...prev,
                                    [grpKey]: {
                                      raw: e.target.value,
                                      comment: grpDraft.comment,
                                    },
                                  }))
                                }
                                className="min-h-[38px] w-full rounded-xl border border-[#14274e]/20 bg-white px-3 text-xs font-extrabold text-[#14274e] tabular-nums focus:border-[#059669] focus:outline-none"
                              />
                            </div>
                            <div className="flex-1">
                              <label className="mb-1 block text-[11px] font-bold text-[#14274e]/80">
                                Catatan untuk Semua Anggota (Opsional)
                              </label>
                              <input
                                type="text"
                                maxLength={300}
                                placeholder={`Contoh: Kerja sama ${grp.groupName} sangat rapi dan lengkap...`}
                                value={grpDraft.comment}
                                onChange={(e) =>
                                  setGroupScoreDrafts((prev) => ({
                                    ...prev,
                                    [grpKey]: {
                                      raw: grpDraft.raw,
                                      comment: e.target.value,
                                    },
                                  }))
                                }
                                className="min-h-[38px] w-full rounded-xl border border-[#14274e]/20 bg-white px-3 text-xs text-[#14274e] focus:border-[#059669] focus:outline-none"
                              />
                            </div>
                            <button
                              type="button"
                              disabled={savingInlineKey === grpKey}
                              onClick={() =>
                                void handleApplyGroupScoreBatch(grp, members, grpSub)
                              }
                              className="min-h-[38px] whitespace-nowrap rounded-xl bg-[#059669] px-4 text-xs font-extrabold text-white shadow-[0_2px_8px_rgba(5,150,105,0.2)] hover:bg-[#047857] disabled:opacity-50"
                            >
                              {savingInlineKey === grpKey
                                ? 'Menyimpan...'
                                : `Terapkan ke Semua (${members.length} Siswa)`}
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="divide-y divide-[#14274e]/10">
                        {visibleMembers.map((stu) => renderStudentInlineRow(stu, grpSub, true))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Daftar Individu / Siswa yang Belum Masuk Kelompok */}
            {(!isGroupInspection || visibleUngroupedStudents.length > 0 || inspectGroups.length === 0) && (
              <div className="divide-y divide-[#14274e]/15 rounded-xl border border-[#14274e]/20">
                {isGroupInspection && inspectGroups.length > 0 && visibleUngroupedStudents.length > 0 && (
                  <div className="bg-[#f4efdf]/60 px-3.5 py-2 text-xs font-extrabold text-[#14274e]">
                    Siswa Belum Masuk Kelompok ({visibleUngroupedStudents.length})
                  </div>
                )}
                {visibleUngroupedStudents.length === 0 ? (
                  <div className="p-6 text-center text-xs font-semibold text-[#14274e]/70">
                    {isGroupInspection && inspectGroups.length > 0
                      ? 'Seluruh siswa yang sesuai filter sudah tergabung dalam kelompok di atas.'
                      : 'Tidak ada siswa pada kategori filter ini.'}
                  </div>
                ) : (
                  visibleUngroupedStudents.map((stu) =>
                    renderStudentInlineRow(stu, findSubmissionForStudent(stu), false)
                  )
                )}
              </div>
            )}
          </div>
          );
        })()}
      </ThemedModal>

      {/* Modal Catatan Revisi Tugas (FT-42) */}
      <ThemedModal
        open={Boolean(revisionPromptSub)}
        title="Minta Siswa Memperbaiki Tugas"
        onClose={() => setRevisionPromptSub(null)}
        maxWidthClass="max-w-md"
      >
        <p className="text-xs text-[#14274e]/80">
          Tuliskan petunjuk perbaikan agar siswa dapat mengunggah ulang tanpa menggandakan catatan nilai:
        </p>
        <textarea
          rows={3}
          maxLength={300}
          value={revisionNoteText}
          onChange={(e) => setRevisionNoteText(e.target.value)}
          placeholder="Contoh: Mohon lengkapi analisis hukum bacaan ayat ke-2 dengan foto yang lebih terang."
          className="mt-3 w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 p-3 text-sm focus:border-[#059669] focus:bg-white focus:ring-4 focus:ring-[#059669]/12 focus:outline-none"
        />
        <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={() => setRevisionPromptSub(null)}
            className="min-h-[44px] w-full rounded-2xl border border-[#14274e]/15 bg-white px-4 text-xs font-bold text-[#14274e] transition-colors duration-100 hover:bg-[#f4efdf] active:scale-[0.97] sm:w-auto"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={async () => {
              if (!revisionPromptSub) return;
              await handlers.onUpdateSubmission({
                ...revisionPromptSub,
                revisionRequested: true,
                revisionNote: revisionNoteText.trim(),
              });
              setRevisionPromptSub(null);
            }}
            className="min-h-[44px] w-full rounded-2xl bg-[#059669] px-5 text-xs font-extrabold text-white shadow-[0_6px_16px_rgba(5,150,105,0.22)] transition-colors duration-100 hover:bg-[#047857] active:scale-[0.97] sm:w-auto"
          >
            Kirim Permintaan Revisi
          </button>
        </div>
      </ThemedModal>
    </div>
  );
}

/* ============================================================================
 * 3. MODUL BUKU NILAI, IMPOR PAS, RAPOR AKHIR & EKSPOR EXCEL (BR-01..10, 13, 32, 33, 35)
 * ========================================================================== */
export function GradesModule({
  data,
  handlers,
}: {
  data: PaiWorkspaceData;
  handlers: WorkspaceHandlers;
}) {
  const semesterClasses = useMemo(
    () =>
      sortSchoolClasses(
        data.classes.filter(
          (c) => c.semesterId === data.activeSemesterId && !c.deletedAtIso
        )
      ),
    [data.classes, data.activeSemesterId]
  );

  const [selectedClassId, setSelectedClassId] = useState(semesterClasses[0]?.classId || '');
  useEffect(() => {
    if (!semesterClasses.some((c) => c.classId === selectedClassId)) {
      setSelectedClassId(semesterClasses[0]?.classId || '');
    }
  }, [semesterClasses, selectedClassId]);

  const currentClass = semesterClasses.find((c) => c.classId === selectedClassId);

  // Score Editor Modal
  const [scoreModalStudentId, setScoreModalStudentId] = useState<string | null>(null);
  const [selectedAssessmentId, setSelectedAssessmentId] = useState('');
  // Kosong jika belum ada nilai, agar tidak terisi angka 85 secara otomatis
  const [rawScoreInput, setRawScoreInput] = useState('');
  const [remedialScoreInput, setRemedialScoreInput] = useState('');
  const [commentInput, setCommentInput] = useState('');

  // PAS Import Modal (BR-32, FT-33)
  const [pasModalOpen, setPasModalOpen] = useState(false);
  const [pasInfo, setPasInfo] = useState('');
  const [pasFileName, setPasFileName] = useState('');
  const pasFileInputRef = useRef<HTMLInputElement>(null);
  const [pasPreview, setPasPreview] = useState<
    Array<{ nis: string; studentId: string; fullName: string; pasScore: number }>
  >([]);
  const [pasUnmatched, setPasUnmatched] = useState<string[]>([]);

  // Final Report Adjustment Modal (BR-33, FT-34)
  const [reportModalStudentId, setReportModalStudentId] = useState<string | null>(null);
  const [adjScore, setAdjScore] = useState(80);
  const [adjCategory, setAdjCategory] = useState('Keaktifan & Akhlak Mulia di Kelas');
  const [privateNote, setPrivateNote] = useState('');

  const classStudents = useMemo(
    () =>
      sortStudentsAlphabetically(
        data.students.filter(
          (s) => s.activeClassId === selectedClassId && s.status === 'AKTIF' && !s.deletedAtIso
        )
      ),
    [data.students, selectedClassId]
  );

  const classAssessments = useMemo(
    () =>
      currentClass
        ? data.assessments.filter(
            (a) =>
              a.semesterId === data.activeSemesterId &&
              a.gradeLevel === currentClass.gradeLevel &&
              a.type !== 'PAS' &&
              !isPracticeOnlyAssessment(a) &&
              !a.deletedAtIso
          )
        : [],
    [data.assessments, data.activeSemesterId, currentClass]
  );

  const studentRows = useMemo(() => {
    if (!currentClass) return [];
    return classStudents.map((stu) => {
      const stuScores = data.scores.filter(
        (sc) => sc.semesterId === data.activeSemesterId && sc.studentId === stu.studentId
      );
      const summary = buildStudentGradeSummary({
        semesterId: data.activeSemesterId,
        classId: currentClass.classId,
        gradeLevel: currentClass.gradeLevel,
        studentId: stu.studentId,
        studentUid: stu.studentUid,
        teacherUid: handlers.teacherUid,
        settings: data.settings,
        publishedAssessments: data.assessments,
        studentScores: stuScores,
        forStudentView: false,
      });
      const report = data.reportGrades.find(
        (r) => r.semesterId === data.activeSemesterId && r.studentId === stu.studentId
      );
      return { stu, summary, report, stuScores };
    });
  }, [
    classStudents,
    currentClass,
    data.scores,
    data.activeSemesterId,
    data.settings,
    data.assessments,
    data.reportGrades,
    handlers.teacherUid,
  ]);

  // Class Trend Averages (BR-35: Tanpa peringkat individu siswa!)
  const classAverages = useMemo(() => {
    const avgOf = (vals: Array<number | undefined>): number | null => {
      const valid = vals.filter((v): v is number => v !== undefined);
      if (valid.length === 0) return null;
      return Math.round((valid.reduce((a, b) => a + b, 0) / valid.length) * 10) / 10;
    };
    return {
      tugas: avgOf(studentRows.map((r) => r.summary.taskAverage)),
      uh: avgOf(studentRows.map((r) => r.summary.uhAverage)),
      pas: avgOf(studentRows.map((r) => r.summary.pasScore)),
      rapor: avgOf(
        studentRows.map(
          (r) => r.report?.adjustedFinalScore ?? r.summary.estimatedReportScore
        )
      ),
    };
  }, [studentRows]);

  const handleOpenScoreEditor = (studentId: string) => {
    const firstAss = classAssessments[0]?.assessmentId || '';
    setScoreModalStudentId(studentId);
    setSelectedAssessmentId(firstAss);
    const existing = data.scores.find(
      (s) => s.assessmentId === firstAss && s.studentId === studentId
    );
    setRawScoreInput(existing?.rawScore !== undefined ? String(existing.rawScore) : '');
    setRemedialScoreInput(
      existing?.remedialScore !== undefined ? String(existing.remedialScore) : ''
    );
    setCommentInput(existing?.teacherComment || '');
  };

  const isUhScoreModal = Boolean(
    data.assessments.find((a) => a.assessmentId === selectedAssessmentId)?.type === 'UH'
  );
  const handleSaveSingleScore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scoreModalStudentId || !selectedAssessmentId || !currentClass) return;
    if (isUhScoreModal) {
      handlers.onNotify('error', 'Nilai ulangan harian dihitung otomatis oleh sistem dan tidak bisa diisi manual.');
      return;
    }
    const ass = classAssessments.find((a) => a.assessmentId === selectedAssessmentId);
    if (!ass) return;

    const raw = Math.max(0, Math.min(100, Number(rawScoreInput) || 0));
    const kkm = getKkmForGrade(currentClass.gradeLevel, data.settings);
    let penaltyApplied = 0;
    let effective = raw;
    let remVal: number | undefined;

    if (ass.type === 'TUGAS') {
      const sub = data.submissions.find(
        (sb) => sb.assessmentId === ass.assessmentId && sb.studentId === scoreModalStudentId
      );
      const calc = computeTaskEffectiveScore(
        raw,
        sub?.penaltyPercent || 0,
        sub?.penaltyWaivedByTeacher || false
      );
      penaltyApplied = calc.appliedPenaltyPercent;
      effective = calc.effectiveScore;
    } else if (ass.type === 'UH') {
      if (remedialScoreInput.trim() !== '') {
        remVal = Math.max(0, Math.min(100, Number(remedialScoreInput) || 0));
      }
      effective = computeUhEffectiveScore(raw, remVal, kkm);
    }

    const stu = data.students.find((s) => s.studentId === scoreModalStudentId);
    const dl = data.deadlines.find(
      (d) => d.assessmentId === ass.assessmentId && d.classId === currentClass.classId
    );

    const existingSingleScore = data.scores.find(
      (sc) => sc.assessmentId === ass.assessmentId && sc.studentId === scoreModalStudentId
    );
    const record: AssessmentScoreRecord = {
      scoreId: existingSingleScore?.scoreId || `${ass.assessmentId}_${scoreModalStudentId}`,
      assessmentId: ass.assessmentId,
      assessmentType: ass.type,
      semesterId: data.activeSemesterId,
      classId: currentClass.classId,
      studentId: scoreModalStudentId,
      studentUid: stu?.studentUid || '',
      teacherUid: handlers.teacherUid,
      rawScore: raw,
      penaltyAppliedPercent: penaltyApplied,
      originalScore: raw,
      ...(remVal !== undefined ? { remedialScore: remVal } : {}),
      effectiveScore: effective,
      teacherComment: commentInput.trim().slice(0, 300),
      isPublishedToStudent: dl?.scoresPublished ?? true,
    };

    await handlers.onSaveScoresBatch([record]);
    setScoreModalStudentId(null);
  };

  const [publishConfirmOpen, setPublishConfirmOpen] = useState(false);
  const [publishBusy, setPublishBusy] = useState(false);
  const handlePublishClassScores = async () => {
    setPublishBusy(true);
    try {
      await performPublishClassScores();
    } finally {
      setPublishBusy(false);
      setPublishConfirmOpen(false);
    }
  };
  const performPublishClassScores = async () => {
    if (!currentClass) return;
    // Hanya nilai yang belum terbit (atau berubah tanpa Perbarui Nilai) yang dikirim
    const classScores = data.scores
      .filter(
        (sc) =>
          sc.semesterId === data.activeSemesterId &&
          sc.classId === currentClass.classId &&
          sc.isPublishedToStudent !== true
      )
      .map((sc) => ({ ...sc, isPublishedToStudent: true }));
    if (classScores.length === 0) {
      handlers.onNotify('info', `Semua nilai kelas ${currentClass.className} sudah terbit.`);
      return;
    }
    const deadlineIds = data.deadlines
      .filter(
        (d) => d.semesterId === data.activeSemesterId && d.classId === currentClass.classId
      )
      .map((d) => d.deadlineId);

    await handlers.onSaveScoresBatch(classScores, deadlineIds);
    handlers.onNotify(
      'success',
      `Seluruh nilai kelas ${currentClass.className} telah dipublikasikan ke beranda masing-masing siswa.`
    );
  };

  const normalizeImportKey = (k: string) => k.toLowerCase().replace(/[^a-z0-9]/g, '');
  const pickImportCell = (row: Record<string, unknown>, names: string[]) => {
    for (const key of Object.keys(row)) {
      const nk = normalizeImportKey(key);
      if (names.some((n) => nk === n || nk.startsWith(n))) return row[key];
    }
    return undefined;
  };

  // Satu tab per kelas pada semester aktif, berisi siswa kelas tersebut
  const pasClassSheets = () =>
    semesterClasses
      .slice()
      .sort((x, y) => x.className.localeCompare(y.className, 'id', { numeric: true }))
      .map((cls) => ({
        cls,
        siswa: data.students
          .filter((st) => st.activeClassId === cls.classId && !st.deletedAtIso)
          .sort((p, q) => p.fullName.localeCompare(q.fullName, 'id')),
      }));

  const pasSheetName = (name: string) => name.replace(/[\\/?*[\]:]/g, '-').slice(0, 31);

  const handleDownloadPasTemplate = () => {
    const sheetsTemplate = pasClassSheets().filter((x) => x.siswa.length > 0);
    if (sheetsTemplate.length === 0) {
      handlers.onNotify('error', 'Belum ada siswa di kelas semester aktif.');
      return;
    }
    const wbTemplate = XLSX.utils.book_new();
    for (const { cls, siswa } of sheetsTemplate) {
      const wsTemplate = XLSX.utils.json_to_sheet(
        siswa.map((st, idx) => ({
          'Nomor Urut': idx + 1,
          NIS: String(st.nis ?? ''),
          'Nama Siswa': st.fullName,
          Nilai: '',
        }))
      );
      XLSX.utils.book_append_sheet(wbTemplate, wsTemplate, pasSheetName(cls.className));
    }
    XLSX.writeFile(wbTemplate, `Template_PAS_${data.activeSemesterId}.xlsx`);
  };

  const handlePasFileSelect = async (file: File) => {
    setPasFileName(file.name);
    setPasInfo('');
    setPasPreview([]);
    setPasUnmatched([]);
    try {
      let wb: XLSX.WorkBook;
      if (file.name.toLowerCase().endsWith('.csv')) {
        const teks = await file.text();
        const barisPertama = teks.split(/\r?\n/, 1)[0] ?? '';
        const pemisah =
          (barisPertama.match(/;/g) ?? []).length > (barisPertama.match(/,/g) ?? []).length
            ? ';'
            : ',';
        wb = XLSX.read(teks, { type: 'string', FS: pemisah });
      } else {
        wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
      }

      const daftarKelas = pasClassSheets();
      const matchedImport: Array<{ nis: string; studentId: string; fullName: string; pasScore: number }> = [];
      const unmatchedImport: string[] = [];
      const infoBaris: string[] = [];

      for (const namaSheet of wb.SheetNames) {
        const sheet = wb.Sheets[namaSheet];
        const rowsImport = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
        if (rowsImport.length === 0) continue;

        const kelasSheet =
          daftarKelas.find((x) => pasSheetName(x.cls.className) === namaSheet) ??
          (wb.SheetNames.length === 1 && currentClass
            ? daftarKelas.find((x) => x.cls.classId === currentClass.classId)
            : undefined);
        if (!kelasSheet) {
          unmatchedImport.push(`Tab "${namaSheet}" tidak cocok dengan nama kelas`);
          continue;
        }

        let tanpaNis = 0;
        for (const r of rowsImport) {
          const nisVal = String(pickImportCell(r, ['nis', 'nomorinduk']) ?? '').trim();
          if (!nisVal) {
            tanpaNis++;
            continue;
          }
          const teksNilai = String(
            pickImportCell(r, ['nilai', 'pas', 'score', 'penilaianakhirsemester']) ?? ''
          ).trim();
          const stu = kelasSheet.siswa.find((st) => String(st.nis ?? '') === nisVal);
          if (!stu) {
            unmatchedImport.push(`${namaSheet}: ${nisVal} (bukan siswa kelas ini)`);
            continue;
          }
          if (teksNilai === '') {
            unmatchedImport.push(`${namaSheet}: ${nisVal} (nilai kosong)`);
            continue;
          }
          const scoreVal = Number(teksNilai.replace(',', '.'));
          if (Number.isNaN(scoreVal) || scoreVal < 0 || scoreVal > 100) {
            unmatchedImport.push(`${namaSheet}: ${nisVal} (nilai tidak valid)`);
            continue;
          }
          matchedImport.push({
            nis: stu.nis,
            studentId: stu.studentId,
            fullName: stu.fullName,
            pasScore: Math.round(scoreVal * 100) / 100,
          });
        }
        infoBaris.push(
          `${namaSheet}: ${rowsImport.length} baris` +
            (tanpaNis > 0 ? ` (${tanpaNis} tanpa NIS dilewati)` : '')
        );
      }

      if (infoBaris.length === 0) {
        setPasInfo('Berkas tidak berisi data. Pastikan baris pertama berisi judul kolom NIS dan Nilai.');
        return;
      }
      setPasPreview(matchedImport);
      setPasUnmatched(unmatchedImport);
      setPasInfo(`Terbaca ${infoBaris.join('; ')}.`);
    } catch {
      handlers.onNotify(
        'error',
        'Berkas tidak dapat dibaca. Gunakan Excel (.xlsx) atau CSV dengan kolom NIS dan Nilai.'
      );
    }
  };

  const handleConfirmPasImport = async () => {
    if (pasPreview.length === 0) return;
    const batchScores: AssessmentScoreRecord[] = pasPreview.map((item) => {
      const stu = data.students.find((s) => s.studentId === item.studentId);
      return {
        scoreId: `pas_${data.activeSemesterId}_${item.studentId}`,
        assessmentId: `pas_${data.activeSemesterId}`,
        assessmentType: 'PAS',
        semesterId: data.activeSemesterId,
        classId: stu?.activeClassId || selectedClassId,
        studentId: item.studentId,
        studentUid: stu?.studentUid || '',
        teacherUid: handlers.teacherUid,
        rawScore: item.pasScore,
        penaltyAppliedPercent: 0,
        originalScore: item.pasScore,
        effectiveScore: item.pasScore,
        teacherComment: 'Nilai Penilaian Akhir Semester hasil impor sistem ujian sekolah',
        isPublishedToStudent: true,
      };
    });
    await handlers.onSaveScoresBatch(batchScores);
    setPasPreview([]);
    setPasUnmatched([]);
    setPasModalOpen(false);
    handlers.onNotify(
      'success',
      `${batchScores.length} nilai Penilaian Akhir Semester berhasil diimpor.`
    );
  };

  const handleExportClassExcel = () => {
    if (!currentClass) return;
    const exportRows = studentRows.map((r, idx) => ({
      No: idx + 1,
      NIS: neutralizeSpreadsheetFormula(r.stu.nis),
      NISN: neutralizeSpreadsheetFormula(r.stu.nisn),
      'Nama Siswa': neutralizeSpreadsheetFormula(r.stu.fullName),
      Kelas: neutralizeSpreadsheetFormula(currentClass.className),
      'Batas Nilai Tuntas': r.summary.kkmApplied,
      [`Rata-rata Tugas (${data.settings.bobotTugas}%)`]: r.summary.taskAverage ?? '',
      [`Rata-rata Ulangan Harian Efektif (${data.settings.bobotUh}%)`]: r.summary.uhAverage ?? '',
      [`Penilaian Akhir Semester (${data.settings.bobotPas}%)`]: r.summary.pasScore ?? '',
      'Nilai Sementara': r.summary.temporaryScore ?? '',
      'Nilai Rapor Rumus': r.summary.estimatedReportScore ?? '',
      'Nilai Rapor Akhir Guru':
        r.report?.adjustedFinalScore ?? r.summary.estimatedReportScore ?? '',
      Predikat: r.summary.predicateLetter,
    }));

    const ws = XLSX.utils.json_to_sheet(exportRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, `Nilai_${currentClass.className}`);
    XLSX.writeFile(wb, `Buku_Nilai_PAI_${currentClass.className}_${data.activeSemesterId}.xlsx`);
    handlers.onNotify('success', 'Berkas Excel Buku Nilai berhasil diunduh.');
  };

  const currentClassKkm = currentClass
    ? getKkmForGrade(currentClass.gradeLevel, data.settings)
    : data.settings.kkmX;
  const currentClassPred = currentClass
    ? getPredicateThresholdsForGrade(currentClass.gradeLevel, data.settings)
    : getPredicateThresholdsForGrade('X', data.settings);

  return (
    <div>
      <PageHeader
        kicker="PENILAIAN & RAPOR"
        title="Buku Nilai & Rapor"
        subtitle={`Pantau nilai per komponen (Tugas ${data.settings.bobotTugas}%, Ulangan Harian ${data.settings.bobotUh}%, Penilaian Akhir Semester ${data.settings.bobotPas}%), impor nilai dari sistem ujian sekolah, sesuaikan rapor akhir, dan unduh rekap Excel.`}
        rightAction={
          <div className="flex flex-wrap gap-2">
            {!handlers.isReadOnlySemester && (
              <>
                <button
                  type="button"
                  onClick={() => setPasModalOpen(true)}
                  className="clay-btn-soft min-h-[44px] px-4 text-xs font-extrabold text-[#14274e] active:scale-[0.97]"
                >
                  Impor Nilai Akhir Semester
                </button>
                <button
                  type="button"
                  onClick={() => setPublishConfirmOpen(true)}
                  className="clay-btn-emerald min-h-[44px] px-4 text-xs font-extrabold active:scale-[0.97]"
                >
                  {publishBusy ? 'Memproses...' : 'Publikasikan Nilai Kelas'}
                </button>
                <ConfirmDialog
                  open={publishConfirmOpen}
                  title="Publikasikan nilai kelas?"
                  description="Nilai yang belum terbit akan langsung tampil di beranda setiap siswa. Pastikan nilai sudah diperiksa."
                  confirmLabel={publishBusy ? 'Memproses...' : 'Ya, Publikasikan'}
                  onConfirm={() => void handlePublishClassScores()}
                  onCancel={() => setPublishConfirmOpen(false)}
                />
              </>
            )}
            <button
              type="button"
              onClick={handleExportClassExcel}
              className="clay-btn-navy min-h-[44px] px-4 text-xs font-extrabold active:scale-[0.97]"
            >
              Unduh Excel (.xlsx)
            </button>
          </div>
        }
      />

      {/* Pemilih Kelas */}
      <div className="no-scrollbar mb-5 flex gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:pb-0">
        {semesterClasses.map((cls) => (
          <button
            key={cls.classId}
            type="button"
            onClick={() => setSelectedClassId(cls.classId)}
            className={`min-h-[42px] shrink-0 !rounded-full px-5 text-xs font-extrabold transition-all duration-100 active:scale-95 ${
              selectedClassId === cls.classId
                ? 'clay-btn-navy'
                : 'clay-btn-soft text-[#14274e]'
            }`}
          >
            {cls.className} (Batas Tuntas {getKkmForGrade(cls.gradeLevel, data.settings)})
          </button>
        ))}
      </div>

      <motion.div
        key={selectedClassId}
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.11, ease: [0.22, 1, 0.36, 1] }}
      >
      {/* Grafik Tren Rata-rata Kelas Tanpa Peringkat Individu (BR-35) */}
      {currentClass && (
        <div className="clay-card mb-5 p-4 sm:p-5">
          <div className="flex flex-col justify-between gap-1.5 sm:flex-row sm:items-center">
            <div>
              <h3 className="text-sm font-extrabold text-[#14274e]">
                Grafik Rata-rata Komponen Kelas {currentClass.className}
              </h3>
              <p className="mt-0.5 text-[11px] text-[#14274e]/70 tabular-nums">
                Batas Nilai Tuntas Kelas {currentClass.gradeLevel}:{' '}
                <strong className="text-[#14274e]">{currentClassKkm}</strong> • Predikat Kelas{' '}
                {currentClass.gradeLevel}: A ≥ {currentClassPred.predicateA} • B ≥{' '}
                {currentClassPred.predicateB} • C ≥ {currentClassPred.predicateC} • D &lt;{' '}
                {currentClassKkm}{' '}
                <span className="text-[#059669]">
                  ({currentClassPred.isAuto ? 'Otomatis dari KKM' : 'Aturan Manual'})
                </span>
              </p>
            </div>
            <span className="text-xs text-[#14274e]/70">
              Garis vertikal menandai batas ketuntasan kelas ({currentClassKkm})
            </span>
          </div>
          <div className="mt-4 grid grid-cols-1 gap-3 min-[390px]:grid-cols-2 sm:grid-cols-4 sm:gap-4">
            {[
              { label: `Rata-rata Tugas (${data.settings.bobotTugas}%)`, val: classAverages.tugas },
              {
                label: `Rata-rata Ulangan Harian (${data.settings.bobotUh}%)`,
                val: classAverages.uh,
              },
              {
                label: `Rata-rata Penilaian Akhir (${data.settings.bobotPas}%)`,
                val: classAverages.pas,
              },
              { label: 'Rata-rata Rapor', val: classAverages.rapor },
            ].map((bar) => {
              const numericVal = bar.val;
              const isBelowKkm = numericVal !== null && numericVal < currentClassKkm;
              const predicate =
                numericVal !== null
                  ? computePredicateLetter(numericVal, data.settings, currentClass.gradeLevel)
                  : '–';
              return (
                <div key={bar.label} className="clay-inset p-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs font-semibold text-[#14274e]/80">{bar.label}</span>
                    <span className="shrink-0 text-base font-extrabold text-[#14274e] tabular-nums">
                      {numericVal !== null ? numericVal : '–'}
                    </span>
                  </div>
                  <div
                    className="relative mt-2 h-2.5 w-full overflow-hidden rounded-full bg-[#14274e]/10"
                    title={`Batas Nilai Tuntas: ${currentClassKkm}`}
                  >
                    <div
                      className={`h-full rounded-full transition-[width] duration-300 ease-out ${
                        isBelowKkm ? 'bg-amber-600' : 'bg-[#059669]'
                      }`}
                      style={{
                        width: `${numericVal !== null ? Math.min(100, Math.max(0, numericVal)) : 0}%`,
                      }}
                    />
                    <div
                      aria-hidden="true"
                      className="absolute top-0 bottom-0 w-0.5 bg-[#14274e]/75"
                      style={{ left: `${Math.min(99, Math.max(1, currentClassKkm))}%` }}
                    />
                  </div>
                  <div className="mt-1.5 flex items-center justify-between gap-1 text-[10px] font-bold tabular-nums">
                    <span className={isBelowKkm ? 'text-amber-700' : 'text-[#059669]'}>
                      {numericVal === null
                        ? 'Belum ada nilai'
                        : isBelowKkm
                          ? `Di bawah batas ${currentClassKkm}`
                          : `Tuntas (≥ ${currentClassKkm})`}
                    </span>
                    {numericVal !== null && (
                      <span className="rounded-full bg-white px-2 py-0.5 text-[#14274e]">
                        Predikat {predicate}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Tampilan Kartu Mobile Buku Nilai Tanpa Scroll Horizontal (< 768px) */}
      <div className="space-y-3.5 md:hidden">
        {studentRows.length === 0 ? (
          <div className="clay-card border-2 border-dashed border-[#14274e]/15 p-6 text-center text-xs text-[#14274e]/75">
            Belum ada siswa aktif pada kelas ini.
          </div>
        ) : (
          studentRows.map(({ stu, summary, report }) => {
            const finalScore = report?.adjustedFinalScore ?? summary.estimatedReportScore;
            return (
              <div
                key={stu.studentId}
                className="clay-card p-4 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-extrabold text-[#14274e]">{stu.fullName}</p>
                    <p className="font-mono text-[11px] text-[#14274e]/65 tabular-nums">
                      NIS {stu.nis}
                    </p>
                  </div>
                  <div className="clay-inset shrink-0 px-3 py-1.5 text-right tabular-nums">
                    <p className="text-[10px] font-bold text-[#14274e]/70">Rapor · Predikat</p>
                    <p className="text-sm font-extrabold text-[#14274e]">
                      {finalScore ?? '–'}
                      {summary.isProvisional && finalScore !== undefined ? '*' : ''} ·{' '}
                      <span className="text-[#059669]">{summary.predicateLetter}</span>
                    </p>
                  </div>
                </div>

                <div className="clay-inset mt-3 grid grid-cols-3 gap-2 p-2.5 text-center tabular-nums">
                  <div>
                    <p className="text-[10px] font-semibold text-[#14274e]/70">
                      Tugas {data.settings.bobotTugas}%
                    </p>
                    <p className="text-xs font-extrabold text-[#14274e]">
                      {summary.taskAverage ?? '–'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold text-[#14274e]/70">
                      Ulangan {data.settings.bobotUh}%
                    </p>
                    <p className="text-xs font-extrabold text-[#14274e]">
                      {summary.uhAverage ?? '–'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold text-[#14274e]/70">
                      Akhir {data.settings.bobotPas}%
                    </p>
                    <p className="text-xs font-extrabold text-[#14274e]">
                      {summary.pasScore ?? '–'}
                    </p>
                  </div>
                </div>

                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] tabular-nums">
                  <span className="font-semibold text-[#14274e]/80">
                    Sementara: <strong className="text-[#14274e]">{summary.temporaryScore ?? '–'}</strong>
                  </span>
                  <span className="font-bold text-[#059669]">
                    Target:{' '}
                    {summary.pasGuidanceStatus === 'COMPLETE'
                      ? 'Sudah Lengkap'
                      : summary.pasGuidanceStatus === 'SAFE'
                        ? 'Sudah aman'
                        : summary.pasGuidanceStatus === 'NEEDS_IMPROVEMENT'
                          ? 'Perlu perbaikan'
                          : `Minimal ${summary.requiredPasScore}`}
                  </span>
                </div>

                {!handlers.isReadOnlySemester && (
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handleOpenScoreEditor(stu.studentId)}
                      className="clay-btn-soft min-h-[44px] px-3 font-bold text-[#14274e] active:scale-[0.97]"
                    >
                      Input Nilai
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setReportModalStudentId(stu.studentId);
                        setAdjScore(
                          report?.adjustedFinalScore ?? summary.estimatedReportScore ?? 80
                        );
                        setAdjCategory(
                          report?.adjustmentCategory || 'Keaktifan & Akhlak Mulia di Kelas'
                        );
                        const existingNote = data.reportTeacherNotes.find(
                          (n) => n.reportId === `${data.activeSemesterId}_${stu.studentId}`
                        );
                        setPrivateNote(existingNote?.privateNote || '');
                      }}
                      className="min-h-[44px] rounded-2xl bg-[#e4d8b4]/85 px-3 font-bold text-[#14274e] shadow-[0_6px_14px_-6px_rgba(20,39,78,0.12),inset_0_2px_4px_rgba(255,255,255,0.65)] transition-colors duration-100 hover:bg-[#e4d8b4] active:scale-[0.97]"
                    >
                      Rapor Akhir
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Tabel Buku Nilai Desktop & Tablet (>= 768px) */}
      <div className="clay-card hidden overflow-x-auto md:block">
        <table className="w-full min-w-[780px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-[#14274e]/12 bg-[#f4efdf]/80 text-[#14274e]">
              <th className="px-4 py-3 font-extrabold">Siswa &amp; NIS</th>
              <th className="px-3 py-3 text-right font-extrabold">
                Tugas ({data.settings.bobotTugas}%)
              </th>
              <th className="px-3 py-3 text-right font-extrabold">
                Ulangan Efektif ({data.settings.bobotUh}%)
              </th>
              <th className="px-3 py-3 text-right font-extrabold">
                Penilaian Akhir ({data.settings.bobotPas}%)
              </th>
              <th className="px-3 py-3 text-right font-extrabold">Sementara</th>
              <th className="px-3 py-3 text-right font-extrabold">Rapor</th>
              <th className="px-3 py-3 text-center font-extrabold">Predikat</th>
              <th className="px-3 py-3 font-extrabold">Target Nilai Akhir</th>
              <th className="px-4 py-3 text-right font-extrabold">Tindakan</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#14274e]/15">
            {studentRows.map(({ stu, summary, report }) => {
              const finalScore = report?.adjustedFinalScore ?? summary.estimatedReportScore;
              return (
                <tr key={stu.studentId} className="hover:bg-[#f4efdf]/40">
                  <td className="px-4 py-3">
                    <p className="font-bold text-[#14274e]">{stu.fullName}</p>
                    <p className="text-[11px] text-[#14274e]/65 tabular-nums">NIS {stu.nis}</p>
                  </td>
                  <td className="px-3 py-3 text-right font-semibold tabular-nums">
                    {summary.taskAverage ?? '–'}
                  </td>
                  <td className="px-3 py-3 text-right font-semibold tabular-nums">
                    {summary.uhAverage ?? '–'}
                  </td>
                  <td className="px-3 py-3 text-right font-semibold tabular-nums">
                    {summary.pasScore ?? '–'}
                  </td>
                  <td className="px-3 py-3 text-right font-bold tabular-nums">
                    {summary.temporaryScore ?? '–'}
                  </td>
                  <td className="px-3 py-3 text-right font-extrabold text-[#14274e] tabular-nums">
                    {finalScore ?? '–'}
                    {summary.isProvisional && finalScore !== undefined ? '*' : ''}
                  </td>
                  <td className="px-3 py-3 text-center font-extrabold tabular-nums">
                    {summary.predicateLetter}
                  </td>
                  <td className="px-3 py-3 text-[11px] font-semibold tabular-nums">
                    {summary.pasGuidanceStatus === 'COMPLETE'
                      ? 'Nilai Sudah Lengkap'
                      : summary.pasGuidanceStatus === 'SAFE'
                        ? 'Sudah aman'
                        : summary.pasGuidanceStatus === 'NEEDS_IMPROVEMENT'
                          ? 'Perlu perbaikan nilai'
                          : `Minimal ${summary.requiredPasScore}`}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {!handlers.isReadOnlySemester && (
                      <div className="inline-flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleOpenScoreEditor(stu.studentId)}
                          className="min-h-[36px] rounded-full border border-[#14274e]/25 px-3 font-bold text-[#14274e] hover:bg-[#f4efdf]"
                        >
                          Nilai
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setReportModalStudentId(stu.studentId);
                            setAdjScore(
                              report?.adjustedFinalScore ?? summary.estimatedReportScore ?? 80
                            );
                            setAdjCategory(
                              report?.adjustmentCategory || 'Keaktifan & Akhlak Mulia di Kelas'
                            );
                            const existingNote = data.reportTeacherNotes.find(
                              (n) => n.reportId === `${data.activeSemesterId}_${stu.studentId}`
                            );
                            setPrivateNote(existingNote?.privateNote || '');
                          }}
                          className="min-h-[36px] rounded-full bg-[#e4d8b4]/70 px-3 font-bold text-[#14274e]"
                        >
                          Rapor Akhir
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      </motion.div>

      {/* Modal Input Nilai Komponen & Remedial UH */}
      <ThemedModal
        open={Boolean(scoreModalStudentId)}
        title="Input / Perbarui Nilai Komponen & Komentar"
        onClose={() => setScoreModalStudentId(null)}
      >
        {classAssessments.length === 0 ? (
          <p className="text-xs text-[#14274e]">
            Belum ada penilaian Tugas atau Ulangan pada jenjang kelas ini.
          </p>
        ) : (
          <form onSubmit={handleSaveSingleScore} className="space-y-3.5">
            {isUhScoreModal && (
              <p className="rounded-xl bg-amber-50 p-3 text-xs font-bold text-amber-800">
                Nilai ulangan harian dihitung otomatis oleh sistem dan tidak bisa diisi manual.
              </p>
            )}
            <ThemedSelectButton
              label="Pilih Komponen Tugas / Ulangan"
              value={selectedAssessmentId}
              options={classAssessments.map((a) => ({
                value: a.assessmentId,
                label: `[${a.type === 'UH' ? 'Ulangan Harian' : 'Tugas'}] ${a.title}`,
              }))}
              onChange={(val) => {
                setSelectedAssessmentId(val);
                const ex = data.scores.find(
                  (s) => s.assessmentId === val && s.studentId === scoreModalStudentId
                );
                setRawScoreInput(ex?.rawScore !== undefined ? String(ex.rawScore) : '');
                setRemedialScoreInput(
                  ex?.remedialScore !== undefined ? String(ex.remedialScore) : ''
                );
                setCommentInput(ex?.teacherComment || '');
              }}
            />

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-[#14274e]">
                  Nilai Asli (0 – 100)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  required
                  value={rawScoreInput}
                  onChange={(e) => setRawScoreInput(e.target.value)}
                  disabled={isUhScoreModal}
                  className="min-h-[44px] w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 px-4 text-sm font-bold tabular-nums focus:border-[#059669] focus:bg-white focus:ring-4 focus:ring-[#059669]/12 focus:outline-none"
                />
              </div>
              {classAssessments.find((a) => a.assessmentId === selectedAssessmentId)?.type ===
                'UH' && (
                <div>
                  <label className="mb-1 block text-xs font-bold text-[#14274e]">
                    Nilai Remedial Ulangan Harian (Maksimal Sesuai Batas Nilai Tuntas)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={remedialScoreInput}
                    onChange={(e) => setRemedialScoreInput(e.target.value)}
                    disabled={isUhScoreModal}
                    placeholder="Kosongkan bila tidak remedial"
                    className="min-h-[44px] w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 px-4 text-sm font-bold tabular-nums focus:border-[#059669] focus:bg-white focus:ring-4 focus:ring-[#059669]/12 focus:outline-none"
                  />
                </div>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-[#14274e]">
                Komentar Pembinaan Guru (Maksimal 300 Karakter)
              </label>
              <textarea
                rows={3}
                maxLength={300}
                value={commentInput}
                onChange={(e) => setCommentInput(e.target.value)}
                className="w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 p-3 text-sm focus:border-[#059669] focus:bg-white focus:ring-4 focus:ring-[#059669]/12 focus:outline-none"
              />
            </div>

            <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setScoreModalStudentId(null)}
                className="min-h-[44px] w-full rounded-2xl border border-[#14274e]/15 bg-white px-4 text-xs font-bold text-[#14274e] transition-colors duration-100 hover:bg-[#f4efdf] active:scale-[0.97] sm:w-auto"
              >
                Batal
              </button>
              <button
                type="submit"
                className="min-h-[44px] w-full rounded-2xl bg-[#059669] px-5 text-xs font-extrabold text-white shadow-[0_6px_16px_rgba(5,150,105,0.22)] transition-colors duration-100 hover:bg-[#047857] active:scale-[0.97] sm:w-auto"
              >
                Simpan Nilai
              </button>
            </div>
          </form>
        )}
      </ThemedModal>

      {/* Modal Impor PAS (.xlsx / .csv) */}
      <ThemedModal
        open={pasModalOpen}
        title="Impor Nilai Penilaian Akhir Semester"
        onClose={() => setPasModalOpen(false)}
        maxWidthClass="max-w-lg"
      >
        <p className="text-xs leading-relaxed text-[#14274e]/80">
          Unggah berkas daftar nilai (Excel atau CSV) yang memuat kolom <strong>NIS</strong> dan{' '}
          <strong>Nilai</strong> (atau <strong>PAS</strong>). Nilai Penilaian Akhir Semester
          bersifat tunggal tanpa remedial, dan Penilaian Tengah Semester ditiadakan sesuai
          Kurikulum Merdeka.
        </p>

        <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
          <button
            type="button"
            onClick={handleDownloadPasTemplate}
            className="min-h-[40px] rounded-2xl border border-[#14274e]/20 bg-white px-4 text-xs font-bold text-[#14274e]"
          >
            Unduh Template (.xlsx)
          </button>
          <span className="text-[11px] text-[#14274e]/70">
            Satu tab per kelas: Nomor Urut, NIS, Nama Siswa, Nilai. Isi kolom Nilai lalu unggah kembali.
          </span>
        </div>
        <div className="mt-3">
          <input
            ref={pasFileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handlePasFileSelect(f);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => pasFileInputRef.current?.click()}
            className="min-h-[46px] w-full rounded-2xl border border-[#14274e]/20 bg-white px-4 text-xs font-extrabold text-[#14274e] active:scale-[0.98]"
          >
            Pilih Berkas Nilai (.xlsx / .csv)
          </button>
          <p className="mt-1.5 text-[11px] text-[#14274e]/70">
            {pasFileName ? `Berkas dipilih: ${pasFileName}` : 'Belum ada berkas dipilih.'}
          </p>
        </div>

        {pasInfo && <p className="mt-2 text-xs text-[#14274e]/80">{pasInfo}</p>}
        {pasPreview.length > 0 && (
          <div className="mt-4 rounded-2xl border border-[#14274e]/12 bg-[#f4efdf] p-3 text-xs">
            <p className="font-extrabold text-[#059669]">
              Siap diimpor: {pasPreview.length} siswa cocok
            </p>
            <ul className="mt-1.5 max-h-36 space-y-1 overflow-y-auto tabular-nums">
              {pasPreview.map((p) => (
                <li key={p.nis}>
                  {p.nis} — {p.fullName}: <strong>{p.pasScore}</strong>
                </li>
              ))}
            </ul>
          </div>
        )}

        {pasUnmatched.length > 0 && (
          <p className="mt-2 text-xs text-red-800">
            Dilewati (NIS tidak ditemukan / nilai di luar 0–100): {pasUnmatched.join(', ')}
          </p>
        )}

        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={() => setPasModalOpen(false)}
            className="min-h-[44px] w-full rounded-2xl border border-[#14274e]/15 bg-white px-4 text-xs font-bold text-[#14274e] transition-colors duration-100 hover:bg-[#f4efdf] active:scale-[0.97] sm:w-auto"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={pasPreview.length === 0}
            onClick={handleConfirmPasImport}
            className="min-h-[44px] w-full rounded-2xl bg-[#059669] px-5 text-xs font-extrabold text-white shadow-[0_6px_16px_rgba(5,150,105,0.22)] transition-colors duration-100 hover:bg-[#047857] active:scale-[0.97] disabled:opacity-40 sm:w-auto"
          >
            Simpan Impor Nilai
          </button>
        </div>
      </ThemedModal>

      {/* Modal Penyesuaian Rapor Akhir & Catatan Pribadi Guru (BR-33, FT-34) */}
      <ThemedModal
        open={Boolean(reportModalStudentId)}
        title="Penyesuaian Nilai Rapor Akhir & Catatan Pribadi Guru"
        onClose={() => setReportModalStudentId(null)}
      >
        {reportModalStudentId && (
          <div className="space-y-3.5">
            <div>
              <label className="mb-1 block text-xs font-bold text-[#14274e]">
                Nilai Rapor Akhir Ditetapkan Guru (0 – 100)
              </label>
              <input
                type="number"
                min={0}
                max={100}
                value={adjScore}
                onChange={(e) => setAdjScore(Number(e.target.value) || 0)}
                className="min-h-[44px] w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 px-4 text-sm font-bold tabular-nums focus:border-[#059669] focus:bg-white focus:ring-4 focus:ring-[#059669]/12 focus:outline-none"
              />
            </div>

            <ThemedSelectButton
              label="Alasan Penyesuaian"
              value={adjCategory}
              options={[
                { value: 'Sesuai Rumus Akademik', label: 'Sesuai Rumus Akademik' },
                {
                  value: 'Keaktifan & Akhlak Mulia di Kelas',
                  label: 'Keaktifan & Akhlak Mulia di Kelas',
                },
                {
                  value: 'Ketuntasan Ibadah & Praktik PAI',
                  label: 'Ketuntasan Ibadah & Praktik PAI',
                },
              ]}
              onChange={setAdjCategory}
            />

            <div>
              <label className="mb-1 block text-xs font-bold text-[#14274e]">
                Catatan Pribadi Guru (Rahasia — Tidak Pernah Ditampilkan ke Siswa)
              </label>
              <textarea
                rows={3}
                value={privateNote}
                onChange={(e) => setPrivateNote(e.target.value)}
                placeholder="Catatan internal pertimbangan pembinaan siswa..."
                className="w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 p-3 text-sm focus:border-[#059669] focus:bg-white focus:ring-4 focus:ring-[#059669]/12 focus:outline-none"
              />
            </div>

            <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setReportModalStudentId(null)}
                className="min-h-[44px] w-full rounded-2xl border border-[#14274e]/15 bg-white px-4 text-xs font-bold text-[#14274e] transition-colors duration-100 hover:bg-[#f4efdf] active:scale-[0.97] sm:w-auto"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={async () => {
                  const row = studentRows.find((r) => r.stu.studentId === reportModalStudentId);
                  if (!row || !currentClass) return;
                  const reportId = `${data.activeSemesterId}_${row.stu.studentId}`;
                  await handlers.onSaveReportAdjustment(
                    {
                      reportId,
                      semesterId: data.activeSemesterId,
                      classId: currentClass.classId,
                      studentId: row.stu.studentId,
                      studentUid: row.stu.studentUid || '',
                      teacherUid: handlers.teacherUid,
                      formulaScore: row.summary.estimatedReportScore ?? 0,
                      adjustedFinalScore: Math.max(0, Math.min(100, adjScore)),
                      adjustmentCategory: adjCategory,
                      isPublished: true,
                    },
                    privateNote.trim()
                      ? {
                          reportId,
                          teacherUid: handlers.teacherUid,
                          privateNote: privateNote.trim(),
                        }
                      : undefined
                  );
                  setReportModalStudentId(null);
                }}
                className="min-h-[44px] w-full rounded-2xl bg-[#059669] px-5 text-xs font-extrabold text-white shadow-[0_6px_16px_rgba(5,150,105,0.22)] transition-colors duration-100 hover:bg-[#047857] active:scale-[0.97] sm:w-auto"
              >
                Simpan Rapor Akhir
              </button>
            </div>
          </div>
        )}
      </ThemedModal>
    </div>
  );
}

/* ============================================================================
 * 4. MODUL SEMESTER, JADWAL, PENGATURAN, GOOGLE DRIVE, BACKUP, SAMPAH & AUDIT
 * ========================================================================== */
export function SemesterAndScheduleModule({
  data,
  handlers,
  extraBackupCollections,
}: {
  data: PaiWorkspaceData;
  handlers: WorkspaceHandlers;
  extraBackupCollections?: Record<string, unknown>;
}) {
  const indoNow = useMemo(() => getIndonesianCurrentSemester(), []);
  const sortedSemesters = useMemo(
    () => sortSemestersIndonesian(data.semesters),
    [data.semesters]
  );
  const runningSemesters = useMemo(
    () => sortedSemesters.filter((s) => s.status === 'BERJALAN'),
    [sortedSemesters]
  );
  const currentRunningSem = runningSemesters[0];
  const suggestedNext = useMemo(
    () => suggestNextIndonesianSemester(currentRunningSem),
    [currentRunningSem]
  );

  const [newAyLabel, setNewAyLabel] = useState(suggestedNext.academicYearLabel);
  const [newTerm, setNewTerm] = useState<'GANJIL' | 'GENAP'>(suggestedNext.term);
  const [closeConfirmSem, setCloseConfirmSem] = useState<SemesterRecord | null>(null);
  const [deleteConfirmSem, setDeleteConfirmSem] = useState<SemesterRecord | null>(null);
  const [createConfirmTarget, setCreateConfirmTarget] = useState<{
    academicYearLabel: string;
    term: 'GANJIL' | 'GENAP';
  } | null>(null);

  useEffect(() => {
    setNewAyLabel(suggestedNext.academicYearLabel);
    setNewTerm(suggestedNext.term);
  }, [suggestedNext.academicYearLabel, suggestedNext.term]);

  const semesterHasData = (semesterId: string) =>
    data.classes.some((c) => c.semesterId === semesterId) ||
    data.enrollments.some((e) => e.semesterId === semesterId) ||
    data.assessments.some((a) => a.semesterId === semesterId) ||
    data.deadlines.some((d) => d.semesterId === semesterId) ||
    data.submissions.some((s) => s.semesterId === semesterId) ||
    data.scores.some((sc) => sc.semesterId === semesterId) ||
    data.gradeSummaries.some((g) => g.semesterId === semesterId) ||
    data.reportGrades.some((r) => r.semesterId === semesterId) ||
    data.schedules.some((sch) => sch.semesterId === semesterId);

  const activeSemesterClasses = useMemo(
    () =>
      sortSchoolClasses(
        data.classes.filter(
          (c) => c.semesterId === data.activeSemesterId && !c.deletedAtIso
        )
      ),
    [data.classes, data.activeSemesterId]
  );

  // Schedule state (FT-28)
  const [schClassId, setSchClassId] = useState(activeSemesterClasses[0]?.classId || '');
  const [schDay, setSchDay] = useState('1');
  const [schStart, setSchStart] = useState('07:30');
  const [schEnd, setSchEnd] = useState('09:45');

  useEffect(() => {
    if (!activeSemesterClasses.some((c) => c.classId === schClassId)) {
      setSchClassId(activeSemesterClasses[0]?.classId || '');
    }
  }, [activeSemesterClasses, schClassId]);

  const activeSem = data.semesters.find((s) => s.semesterId === data.activeSemesterId);

  const handleRequestCreateSemester = () => {
    const parsed = parseIndonesianAcademicYear(newAyLabel);
    if (!parsed.valid) {
      handlers.onNotify(
        'error',
        'Format Tahun Ajaran Indonesia harus berurutan, misalnya 2026/2027.'
      );
      return;
    }

    const exists = data.semesters.some(
      (s) => s.academicYearLabel === parsed.normalized && s.term === newTerm
    );
    if (exists) {
      handlers.onNotify(
        'info',
        `Tahun Ajaran ${parsed.normalized} Semester ${
          newTerm === 'GANJIL' ? 'Ganjil' : 'Genap'
        } sudah ada dalam daftar.`
      );
      return;
    }

    if (runningSemesters.length > 0) {
      setCreateConfirmTarget({
        academicYearLabel: parsed.normalized,
        term: newTerm,
      });
      return;
    }

    void handlers.onCreateSemester(parsed.normalized, newTerm);
  };

  const handleConfirmCloseSemester = async () => {
    if (!closeConfirmSem) return;
    let backupName: string | undefined;
    let sha: string | undefined;
    try {
      const idToken = auth.currentUser ? await auth.currentUser.getIdToken() : '';
      const res = await fetch('/api/admin/backup-export', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        body: JSON.stringify({
          backupKind: 'SEMESTER_CLOSE',
          snapshotPayload: {
            ...data,
            ...(extraBackupCollections || {}),
          },
        }),
      });
      const body = (await res.json()) as {
        status: string;
        data?: { backupFileName: string; sha256Checksum: string };
      };
      if (body.status === 'ok' && body.data) {
        backupName = body.data.backupFileName;
        sha = body.data.sha256Checksum;
      }
    } catch {
      // Proceed safely even if local backup endpoint unreachable
    }
    await handlers.onCloseSemester(closeConfirmSem, backupName, sha);
    setCloseConfirmSem(null);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        kicker="TAHUN AJARAN & JADWAL INDONESIA"
        title="Semester & Jadwal Mengajar"
        subtitle="Mengikuti kalender pendidikan Indonesia (Ganjil Juli–Desember & Genap Januari–Juni). Hanya 1 semester yang aktif berjalan dalam satu waktu."
      />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="clay-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-extrabold text-[#14274e]">Daftar Semester</h3>
            <span className="rounded-full bg-[#059669]/12 px-2.5 py-1 text-[11px] font-extrabold text-[#047857]">
              Kalender Indonesia: {indoNow.academicYearLabel} ({indoNow.term === 'GANJIL' ? 'Ganjil' : 'Genap'})
            </span>
          </div>

          <p className="mt-1.5 text-[11px] leading-relaxed text-[#14274e]/75">
            Periode aktif nasional saat ini: <strong>{indoNow.periodLabel}</strong>. Semester{' '}
            <strong>Ganjil</strong> berlangsung Juli–Desember dan <strong>Genap</strong> Januari–Juni.
          </p>

          {runningSemesters.length > 1 && (
            <div className="mt-3 rounded-2xl border border-[#dc2626]/25 bg-[#ffb4a8]/35 p-3 text-xs text-[#14274e]">
              <p className="font-extrabold">
                Terdeteksi {runningSemesters.length} semester berstatus Sedang Berjalan.
              </p>
              <p className="mt-0.5 text-[11px] text-[#14274e]/85">
                Di Indonesia seharusnya hanya ada 1 semester berjalan pada satu waktu.
              </p>
              {handlers.onNormalizeSemesters && (
                <button
                  type="button"
                  onClick={() => void handlers.onNormalizeSemesters?.()}
                  className="clay-btn-navy mt-2 min-h-[38px] !rounded-xl px-3.5 text-[11px] font-extrabold active:scale-[0.97]"
                >
                  Sesuaikan Menjadi 1 Semester Berjalan
                </button>
              )}
            </div>
          )}

          <div className="mt-3 space-y-2.5">
            {sortedSemesters.map((sem) => {
              const isCurrent = sem.semesterId === data.activeSemesterId;
              const isRunning = sem.status === 'BERJALAN';
              const isEmpty = !semesterHasData(sem.semesterId);
              const canDelete = isEmpty && data.semesters.length > 1 && handlers.onDeleteEmptySemester;
              const periodText = getIndonesianSemesterPeriodLabel(sem.academicYearLabel, sem.term);

              return (
                <div
                  key={sem.semesterId}
                  className={`flex flex-col justify-between gap-2.5 p-3.5 sm:flex-row sm:items-center ${
                    isCurrent
                      ? 'clay-inset border border-[#14274e]/15'
                      : 'clay-card-sm'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="text-sm font-extrabold text-[#14274e]">
                        Tahun Ajaran {sem.academicYearLabel} — Semester{' '}
                        {sem.term === 'GANJIL' ? 'Ganjil' : 'Genap'}
                      </p>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                          isRunning
                            ? 'bg-[#059669]/15 text-[#047857]'
                            : 'bg-[#14274e]/10 text-[#14274e]/75'
                        }`}
                      >
                        {isRunning ? 'Sedang Berjalan' : 'Arsip'}
                      </span>
                      {isCurrent && (
                        <span className="rounded-full bg-[#14274e] px-2 py-0.5 text-[10px] font-bold text-[#f4efdf]">
                          Ditinjau
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-[#14274e]/75 tabular-nums">
                      Periode {periodText}
                      {sem.filePurgeAfterIso
                        ? ` • Pembersihan berkas tugas reguler: ${formatWibDateTime(sem.filePurgeAfterIso, false)}`
                        : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {!isCurrent && (
                      <button
                        type="button"
                        onClick={() => handlers.onSwitchActiveSemester(sem.semesterId)}
                        className="min-h-[42px] rounded-2xl border border-[#14274e]/15 bg-white px-4 text-xs font-bold text-[#14274e] transition-colors duration-100 hover:bg-[#f4efdf] active:scale-[0.97] sm:min-h-[38px]"
                      >
                        Tinjau
                      </button>
                    )}
                    {isRunning && (
                      <button
                        type="button"
                        onClick={() => setCloseConfirmSem(sem)}
                        className="min-h-[42px] rounded-2xl border border-[#dc2626]/20 bg-[#dc2626]/10 px-4 text-xs font-extrabold text-[#b91c1c] transition-colors duration-100 hover:bg-[#dc2626]/16 active:scale-[0.97] sm:min-h-[38px]"
                      >
                        Tutup Semester
                      </button>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => setDeleteConfirmSem(sem)}
                        className="min-h-[42px] rounded-2xl border border-[#14274e]/15 bg-white px-3.5 text-xs font-bold text-[#b91c1c] transition-colors duration-100 hover:bg-[#ffb4a8]/35 active:scale-[0.97] sm:min-h-[38px]"
                      >
                        Hapus
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-5 border-t border-[#14274e]/10 pt-4">
            <p className="text-xs font-extrabold text-[#14274e]">
              Buka Pergantian Semester Baru
            </p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-[#14274e]/70">
              {currentRunningSem
                ? `Membuka semester baru akan otomatis mengarsipkan ${currentRunningSem.academicYearLabel} (${currentRunningSem.term === 'GANJIL' ? 'Ganjil' : 'Genap'}) agar hanya 1 semester berjalan.`
                : 'Pilih Tahun Ajaran dan Ganjil/Genap sesuai kalender pendidikan Indonesia.'}
            </p>
            <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-3">
              <input
                type="text"
                value={newAyLabel}
                onChange={(e) => setNewAyLabel(e.target.value)}
                placeholder="2026/2027"
                className="min-h-[44px] rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 px-4 text-xs font-bold tabular-nums focus:border-[#059669] focus:bg-white focus:ring-4 focus:ring-[#059669]/12 focus:outline-none"
              />
              <ThemedSelectButton
                label=""
                value={newTerm}
                options={[
                  { value: 'GANJIL', label: 'Semester Ganjil', sublabel: 'Juli – Desember' },
                  { value: 'GENAP', label: 'Semester Genap', sublabel: 'Januari – Juni' },
                ]}
                onChange={(v) => setNewTerm(v as 'GANJIL' | 'GENAP')}
              />
              <button
                type="button"
                onClick={handleRequestCreateSemester}
                className="clay-btn-emerald min-h-[44px] px-4 text-xs font-extrabold active:scale-[0.97]"
              >
                + Buka Semester
              </button>
            </div>
          </div>
        </div>

        {/* Jadwal Mengajar Mingguan (FT-28, BR-27) */}
        <div className="clay-card p-5">
          <h3 className="text-base font-extrabold text-[#14274e]">
            Jadwal Mengajar Mingguan ({activeSem?.academicYearLabel}{' '}
            {activeSem?.term === 'GANJIL' ? 'Ganjil' : 'Genap'})
          </h3>
          <p className="mt-1 text-xs text-[#14274e]/75">
            Digunakan untuk menghitung tenggat tugas &amp; ulangan secara otomatis ke pertemuan kelas berikutnya.
          </p>

          {!handlers.isReadOnlySemester && activeSemesterClasses.length > 0 && (
            <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <ThemedSelectButton
                label="Kelas"
                value={schClassId}
                options={activeSemesterClasses.map((c) => ({
                  value: c.classId,
                  label: c.className,
                }))}
                onChange={setSchClassId}
              />
              <ThemedSelectButton
                label="Hari Pertemuan"
                value={schDay}
                options={Object.entries(DAY_NAMES).map(([k, v]) => ({ value: k, label: v }))}
                onChange={setSchDay}
              />
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#14274e]">Jam Mulai</label>
                <input
                  type="time"
                  value={schStart}
                  onChange={(e) => setSchStart(e.target.value)}
                  className="min-h-[44px] w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 px-4 text-xs font-bold tabular-nums focus:border-[#059669] focus:bg-white focus:ring-4 focus:ring-[#059669]/12 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#14274e]">Jam Selesai</label>
                <input
                  type="time"
                  value={schEnd}
                  onChange={(e) => setSchEnd(e.target.value)}
                  className="min-h-[44px] w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 px-4 text-xs font-bold tabular-nums focus:border-[#059669] focus:bg-white focus:ring-4 focus:ring-[#059669]/12 focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2">
                <button
                  type="button"
                  onClick={() => {
                    if (!schClassId) {
                      handlers.onNotify('error', 'Pilih kelas terlebih dahulu.');
                      return;
                    }
                    void handlers.onSaveSchedule({
                      scheduleId: `sch_${schClassId}_${schDay}`,
                      classId: schClassId,
                      semesterId: data.activeSemesterId,
                      teacherUid: handlers.teacherUid,
                      dayOfWeek: Number(schDay),
                      startTime: schStart,
                      endTime: schEnd,
                    });
                  }}
                  className="clay-btn-navy min-h-[44px] w-full px-4 text-xs font-extrabold active:scale-[0.97]"
                >
                  + Simpan Jadwal Mengajar
                </button>
              </div>
            </div>
          )}

          <div className="mt-4 divide-y divide-[#14274e]/15">
            {data.schedules
              .filter((s) => s.semesterId === data.activeSemesterId)
              .map((sch) => {
                const cls = data.classes.find((c) => c.classId === sch.classId);
                return (
                  <div
                    key={sch.scheduleId}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                  >
                    <span className="font-bold text-[#14274e] tabular-nums">
                      {cls?.className || sch.classId} — {DAY_NAMES[sch.dayOfWeek]} ({sch.startTime}–
                      {sch.endTime} WIB)
                    </span>
                    {!handlers.isReadOnlySemester && (
                      <button
                        type="button"
                        onClick={() => handlers.onDeleteSchedule(sch.scheduleId)}
                        className="min-h-[40px] rounded-full border border-[#14274e]/20 px-3.5 font-bold text-red-800 hover:bg-[#ffb4a8]/30"
                      >
                        Hapus
                      </button>
                    )}
                  </div>
                );
              })}
          </div>
        </div>
      </div>

      {/* Konfirmasi Pergantian Semester Berjalan */}
      <ConfirmDialog
        open={Boolean(createConfirmTarget)}
        title="Konfirmasi Pergantian Semester Berjalan"
        description={
          createConfirmTarget && currentRunningSem
            ? `Sesuai kalender pendidikan Indonesia, hanya 1 semester yang dapat berstatus Sedang Berjalan. Membuka Tahun Ajaran ${createConfirmTarget.academicYearLabel} Semester ${
                createConfirmTarget.term === 'GANJIL' ? 'Ganjil' : 'Genap'
              } akan otomatis menutup & mengarsipkan Tahun Ajaran ${currentRunningSem.academicYearLabel} Semester ${
                currentRunningSem.term === 'GANJIL' ? 'Ganjil' : 'Genap'
              }. Lanjutkan?`
            : ''
        }
        confirmLabel="Ya, Buka & Arsipkan Sebelumnya"
        onCancel={() => setCreateConfirmTarget(null)}
        onConfirm={() => {
          if (!createConfirmTarget) return;
          void handlers.onCreateSemester(
            createConfirmTarget.academicYearLabel,
            createConfirmTarget.term
          );
          setCreateConfirmTarget(null);
        }}
      />

      {/* Konfirmasi Hapus Semester Kosong */}
      <ConfirmDialog
        open={Boolean(deleteConfirmSem)}
        title="Hapus Semester Kosong"
        description={
          deleteConfirmSem
            ? `Hapus Tahun Ajaran ${deleteConfirmSem.academicYearLabel} Semester ${
                deleteConfirmSem.term === 'GANJIL' ? 'Ganjil' : 'Genap'
              } dari daftar? Tindakan ini aman karena belum ada data kelas maupun nilai di dalamnya.`
            : ''
        }
        confirmLabel="Hapus Semester"
        danger
        onCancel={() => setDeleteConfirmSem(null)}
        onConfirm={() => {
          if (!deleteConfirmSem || !handlers.onDeleteEmptySemester) return;
          void handlers.onDeleteEmptySemester(deleteConfirmSem.semesterId);
          setDeleteConfirmSem(null);
        }}
      />

      {/* Konfirmasi Tutup Semester Wajib Ketik TUTUP (BR-15, BR-28) */}
      <ConfirmDialog
        open={Boolean(closeConfirmSem)}
        title="Konfirmasi Tutup Semester & Arsipkan"
        description="Menutup semester akan mengunci seluruh nilai, tugas, dan ulangan semester ini menjadi arsip permanen yang tidak dapat diubah, membuat paket cadangan data kelas secara otomatis, serta menjadwalkan pembersihan berkas tugas reguler siswa 30 hari ke depan (Materi, Gambar Artikel, Arsip Nilai, dan Portofolio Terpilih tetap aman permanen)."
        confirmLabel="Tutup & Arsipkan Semester"
        danger
        requireKeyword="TUTUP"
        onCancel={() => setCloseConfirmSem(null)}
        onConfirm={handleConfirmCloseSemester}
      />
    </div>
  );
}

export function SettingsDriveBackupModule({
  data,
  handlers,
  session,
  extraBackupCollections,
  onRestoreBackupWorkspace,
}: {
  data: PaiWorkspaceData;
  handlers: WorkspaceHandlers;
  session?: ActiveSession;
  extraBackupCollections?: Record<string, unknown>;
  onRestoreBackupWorkspace?: (result: BackupRestoreResult) => Promise<void>;
}) {
  const [form, setForm] = useState<SystemSettingRecord>(data.settings);
  const [cachedDriveConnected] = useState<boolean | null>(() => {
    try {
      const v = localStorage.getItem('pai_drive_connected_v1');
      return v === null ? null : v === '1';
    } catch {
      return null;
    }
  });
  const [driveStatusLoaded, setDriveStatusLoaded] = useState(false);
  const [sysStatus, setSysStatus] = useState<{
    driveConnected: boolean;
    driveAuthMode?: 'REFRESH_TOKEN' | 'SESSION_TOKEN' | 'NONE';
    driveSessionExpiresAtMs?: number;
    driveAccountEmail?: string;
    driveOauthClientConfigured: boolean;
    driveOauthRedirectUri?: string;
    firestoreAdminReachable?: boolean;
    storageMode: string;
    activeFileCount: number;
    totalStoredBytes: number;
    lastBackupIso: string | null;
    firebaseProjectId: string;
  } | null>(null);
  const [backupResult, setBackupResult] = useState<{
    backupFileName: string;
    sha256Checksum: string;
    downloadUrl: string;
    sizeBytes: number;
  } | null>(null);
  const [busyBackup, setBusyBackup] = useState(false);
  const [busyCleanup, setBusyCleanup] = useState(false);
  const [busyDriveSwitch, setBusyDriveSwitch] = useState(false);
  const driveKnown = driveStatusLoaded || cachedDriveConnected !== null;
  const driveOn = sysStatus ? sysStatus.driveConnected : cachedDriveConnected === true;
  const [parsedBackup, setParsedBackup] = useState<ParsedBackupEnvelope | null>(null);
  const [resetStudentLinksOnRestore, setResetStudentLinksOnRestore] = useState(true);
  const [busyParseRestore, setBusyParseRestore] = useState(false);
  const [busyCommitRestore, setBusyCommitRestore] = useState(false);
  const [restoreProgress, setRestoreProgress] = useState<{
    label: string;
    done: number;
    total: number;
  } | null>(null);
  const [restoreReport, setRestoreReport] = useState<{
    writtenCount: number;
    skippedCount: number;
    warnings: string[];
  } | null>(null);

  // Add Co-Teacher (BR-39)
  const [newTeacherEmail, setNewTeacherEmail] = useState('');
  const [newTeacherName, setNewTeacherName] = useState('');

  const refreshSystemStatus = async () => {
    try {
      const res = await fetch(
        `/api/system/status?origin=${encodeURIComponent(window.location.origin)}`
      );
      const body = (await res.json()) as {
        status: string;
        data?: {
          driveConnected: boolean;
          driveAuthMode?: 'REFRESH_TOKEN' | 'SESSION_TOKEN' | 'NONE';
          driveSessionExpiresAtMs?: number;
          driveAccountEmail?: string;
          driveOauthClientConfigured: boolean;
          driveOauthRedirectUri?: string;
          firestoreAdminReachable?: boolean;
          storageMode: string;
          activeFileCount: number;
          totalStoredBytes: number;
          lastBackupIso: string | null;
          firebaseProjectId: string;
        };
      };
      if (body.status === 'ok' && body.data) {
        setSysStatus(body.data);
        setDriveStatusLoaded(true);
        try {
          localStorage.setItem('pai_drive_connected_v1', body.data.driveConnected ? '1' : '0');
        } catch {
          // abaikan
        }
      }
    } catch {
      // Ignore offline
    }
  };

  useEffect(() => {
    setForm(data.settings);
    void refreshSystemStatus();

    const handlePopupMessage = (ev: MessageEvent) => {
      if (ev.data?.type === 'OAUTH_AUTH_SUCCESS' && ev.data?.provider === 'google_drive') {
        setBusyDriveSwitch(false);
        const linkedEmail = typeof ev.data?.driveEmail === 'string' ? ev.data.driveEmail.trim() : '';
        handlers.onNotify(
          'success',
          `Google Drive permanen berhasil terhubung${linkedEmail ? ` ke ${linkedEmail}` : ''}! 5 folder terstruktur siap digunakan.`
        );
        void refreshSystemStatus();
      } else if (ev.data?.type === 'OAUTH_AUTH_ERROR' && ev.data?.provider === 'google_drive') {
        setBusyDriveSwitch(false);
        handlers.onNotify(
          'error',
          ev.data?.message || 'Gagal menghubungkan Google Drive Pemilik.'
        );
      }
    };
    const handleWindowFocus = () => {
      void refreshSystemStatus();
    };
    window.addEventListener('message', handlePopupMessage);
    window.addEventListener('focus', handleWindowFocus);
    return () => {
      window.removeEventListener('message', handlePopupMessage);
      window.removeEventListener('focus', handleWindowFocus);
    };
  }, [data.settings]);

  const [gradingConfirmOpen, setGradingConfirmOpen] = useState(false);
  const [gradingSaving, setGradingSaving] = useState(false);
  const handleSaveGradingSettings = (e: React.FormEvent) => {
    e.preventDefault();
    setGradingConfirmOpen(true);
  };
  const performSaveGradingSettings = async () => {
    setGradingSaving(true);
    try {
      await runSaveGradingSettings();
    } finally {
      setGradingSaving(false);
      setGradingConfirmOpen(false);
    }
  };
  const runSaveGradingSettings = async () => {
    const bobotTugas = Math.max(0, Math.min(100, Math.round(Number(form.bobotTugas) || 0)));
    const bobotUh = Math.max(0, Math.min(100, Math.round(Number(form.bobotUh) || 0)));
    const bobotPas = Math.max(0, Math.min(100, Math.round(Number(form.bobotPas) || 0)));
    if (bobotUh + bobotTugas + bobotPas !== 100) {
      handlers.onNotify(
        'error',
        'Jumlah bobot Ulangan Harian + Tugas + Penilaian Akhir Semester wajib tepat 100%.'
      );
      return;
    }

    const kkmX = Math.max(0, Math.min(100, Math.round(Number(form.kkmX) || 0)));
    const kkmXI = Math.max(0, Math.min(100, Math.round(Number(form.kkmXI) || 0)));
    const kkmXII = Math.max(0, Math.min(100, Math.round(Number(form.kkmXII) || 0)));
    const isAuto = form.predicateAutoFromKkm !== false;

    const autoX = computeAutoPredicateThresholds(kkmX);
    const autoXI = computeAutoPredicateThresholds(kkmXI);
    const autoXII = computeAutoPredicateThresholds(kkmXII);

    const clampNum = (v: number | undefined, fallback: number) =>
      Math.max(0, Math.min(100, Math.round(v !== undefined && !Number.isNaN(Number(v)) ? Number(v) : fallback)));

    const predicateAX = isAuto ? autoX.predicateA : clampNum(form.predicateAX, autoX.predicateA);
    const predicateBX = isAuto ? autoX.predicateB : clampNum(form.predicateBX, autoX.predicateB);
    const predicateCX = isAuto ? autoX.predicateC : clampNum(form.predicateCX, autoX.predicateC);

    const predicateAXI = isAuto ? autoXI.predicateA : clampNum(form.predicateAXI, autoXI.predicateA);
    const predicateBXI = isAuto ? autoXI.predicateB : clampNum(form.predicateBXI, autoXI.predicateB);
    const predicateCXI = isAuto ? autoXI.predicateC : clampNum(form.predicateCXI, autoXI.predicateC);

    const predicateAXII = isAuto ? autoXII.predicateA : clampNum(form.predicateAXII, autoXII.predicateA);
    const predicateBXII = isAuto ? autoXII.predicateB : clampNum(form.predicateBXII, autoXII.predicateB);
    const predicateCXII = isAuto ? autoXII.predicateC : clampNum(form.predicateCXII, autoXII.predicateC);

    if (!isAuto) {
      const checks: Array<{ label: string; a: number; b: number; c: number; kkm: number }> = [
        { label: 'Kelas X', a: predicateAX, b: predicateBX, c: predicateCX, kkm: kkmX },
        { label: 'Kelas XI', a: predicateAXI, b: predicateBXI, c: predicateCXI, kkm: kkmXI },
        { label: 'Kelas XII', a: predicateAXII, b: predicateBXII, c: predicateCXII, kkm: kkmXII },
      ];
      for (const item of checks) {
        if (!(item.a > item.b && item.b > item.c && item.c >= item.kkm)) {
          handlers.onNotify(
            'error',
            `Batas Predikat ${item.label} tidak valid: pastikan Predikat A > B > C dan Predikat C minimal sama dengan Batas Tuntas (${item.kkm}).`
          );
          return;
        }
      }
    }

    await handlers.onSaveSettings({
      ...form,
      settingKey: 'grading',
      teacherUid: form.teacherUid || handlers.teacherUid,
      bobotTugas,
      bobotUh,
      bobotPas,
      kkmX,
      kkmXI,
      kkmXII,
      remedialDays: Math.max(0, Math.min(60, Math.round(Number(form.remedialDays) || 0))),
      predicateAutoFromKkm: isAuto,
      predicateA: predicateAX,
      predicateB: predicateBX,
      predicateC: predicateCX,
      predicateAX,
      predicateBX,
      predicateCX,
      predicateAXI,
      predicateBXI,
      predicateCXI,
      predicateAXII,
      predicateBXII,
      predicateCXII,
    });
  };

  const connectSelectedGoogleDriveAccount = async (isSwitching = false) => {
    const currentUser = auth.currentUser;
    if (!currentUser) {
      handlers.onNotify('error', 'Masuk terlebih dahulu menggunakan akun Google Pemilik / Guru.');
      return;
    }

    // Jika server sudah memiliki GOOGLE_DRIVE_CLIENT_ID & GOOGLE_DRIVE_CLIENT_SECRET, gunakan OAuth Code Flow untuk token permanen (refresh_token)
    if (sysStatus?.driveOauthClientConfigured) {
      const popup = window.open('about:blank', 'google_drive_oauth_popup', 'width=560,height=720');
      if (!popup) {
        handlers.onNotify(
          'error',
          'Pop-up pemilihan akun Google diblokir oleh browser. Izinkan pop-up untuk situs ini lalu coba lagi.'
        );
        return;
      }

      setBusyDriveSwitch(true);
      try {
        const freshIdToken = await currentUser.getIdToken(true);
        const urlRes = await fetch(
          `/api/drive/oauth-url?origin=${encodeURIComponent(window.location.origin)}`,
          {
            headers: {
              Authorization: `Bearer ${freshIdToken}`,
            },
          }
        );
        const urlBody = (await urlRes.json().catch(() => ({}))) as {
          status?: string;
          message?: string;
          data?: { url?: string };
        };
        if (!urlRes.ok || urlBody.status !== 'ok' || !urlBody.data?.url) {
          popup.close();
          setBusyDriveSwitch(false);
          handlers.onNotify(
            'error',
            urlBody.message || `Gagal menyiapkan otorisasi Google Drive (HTTP ${urlRes.status}).`
          );
          return;
        }
        popup.location.href = urlBody.data.url;
        const pollTimer = window.setInterval(() => {
          if (popup.closed) {
            window.clearInterval(pollTimer);
            setBusyDriveSwitch(false);
            void refreshSystemStatus();
          }
        }, 500);
      } catch (err) {
        popup.close();
        setBusyDriveSwitch(false);
        handlers.onNotify(
          'error',
          err instanceof Error ? err.message : 'Gagal membuka jendela otorisasi Google Drive.'
        );
      }
      return;
    }

    setBusyDriveSwitch(true);
    try {
      const { accessToken, email } = await connectAnyGoogleDriveAccount();
      const freshIdToken = await currentUser.getIdToken(true);
      const res = await fetch('/api/drive/connect-session-token', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${freshIdToken}`,
        },
        body: JSON.stringify({
          idToken: freshIdToken,
          accessToken,
          expiresInSeconds: 3300,
        }),
      });
      const rawText = await res.text();
      let body: {
        status?: string;
        message?: string;
        data?: { driveEmail?: string };
      } = {};
      try {
        body = JSON.parse(rawText);
      } catch {
        const snippet = rawText.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
        handlers.onNotify(
          'error',
          `Server mengembalikan respons tidak terduga (HTTP ${res.status})${snippet ? `: ${snippet}` : '.'}`
        );
        return;
      }
      if (!res.ok || body.status !== 'ok') {
        handlers.onNotify(
          'error',
          body.message || `Gagal menghubungkan Google Drive (HTTP ${res.status}).`
        );
        return;
      }
      await refreshSystemStatus();
      const linkedEmail = body.data?.driveEmail || email || '';
      handlers.onNotify(
        'success',
        `${isSwitching ? 'Akun Google Drive diganti ke' : 'Google Drive berhasil terhubung ke'} ${
          linkedEmail || 'akun Google pilihan Anda'
        }! 5 folder terstruktur siap digunakan.`
      );
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      const msg = err instanceof Error ? err.message : String(err);
      if (
        code === 'auth/popup-closed-by-user' ||
        msg.includes('auth/popup-closed-by-user') ||
        code === 'auth/cancelled-popup-request'
      ) {
        return;
      }
      if (code === 'auth/popup-blocked' || msg.includes('auth/popup-blocked')) {
        handlers.onNotify(
          'error',
          'Pop-up pemilihan akun Google diblokir oleh browser. Izinkan pop-up untuk situs ini lalu coba lagi.'
        );
        return;
      }
      handlers.onNotify(
        'error',
        msg || 'Gagal menghubungi layanan Google Drive.'
      );
    } finally {
      setBusyDriveSwitch(false);
    }
  };

  const handleToggleGoogleDrive = async () => {
    const currentUser = auth.currentUser;
    if (!currentUser) {
      handlers.onNotify('error', 'Masuk terlebih dahulu menggunakan akun Google Pemilik / Guru.');
      return;
    }

    const currentlyConnected = Boolean(sysStatus?.driveConnected);
    if (!currentlyConnected) {
      await connectSelectedGoogleDriveAccount(false);
      return;
    }

    setBusyDriveSwitch(true);
    try {
      const idToken = await currentUser.getIdToken();
      const res = await fetch('/api/drive/disconnect', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ idToken }),
      });
      const body = (await res.json().catch(() => ({}))) as { status?: string; message?: string };
      if (!res.ok || body.status !== 'ok') {
        handlers.onNotify(
          'error',
          body.message || `Gagal memutuskan sambungan Google Drive (HTTP ${res.status}).`
        );
        return;
      }
      await refreshSystemStatus();
      handlers.onNotify(
        'info',
        'Sambungan Google Drive diputuskan. Berkas baru dialihkan sementara ke Neon Object Storage.'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      handlers.onNotify('error', msg || 'Gagal memutuskan layanan Google Drive.');
    } finally {
      setBusyDriveSwitch(false);
    }
  };

  const handleSwitchGoogleDriveAccount = async () => {
    await connectSelectedGoogleDriveAccount(true);
  };

  const handleRunControlledBackup = async () => {
    setBusyBackup(true);
    try {
      const idToken = auth.currentUser ? await auth.currentUser.getIdToken() : '';
      const res = await fetch('/api/admin/backup-export', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        body: JSON.stringify({
          backupKind: 'MANUAL_EXPORT',
          snapshotPayload: {
            ...data,
            ...(extraBackupCollections || {}),
          },
        }),
      });
      const body = (await res.json()) as {
        status: string;
        message?: string;
        data?: {
          backupFileName: string;
          sha256Checksum: string;
          downloadUrl: string;
          sizeBytes: number;
        };
      };
      if (!res.ok || body.status !== 'ok' || !body.data) {
        handlers.onNotify('error', body.message || 'Gagal mengekspor cadangan database.');
        return;
      }
      setBackupResult(body.data);
      await handlers.onRecordBackupArchive(
        body.data.backupFileName,
        body.data.sha256Checksum,
        data.students.length + data.scores.length
      );
      await refreshSystemStatus();
      handlers.onNotify('success', 'Paket cadangan data kelas berhasil dibuat.');
    } finally {
      setBusyBackup(false);
    }
  };

  const handleSelectBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusyParseRestore(true);
    setRestoreReport(null);
    setRestoreProgress(null);
    try {
      const idToken = auth.currentUser ? await auth.currentUser.getIdToken() : undefined;
      const parsed = await parseBackupFile(file, idToken);
      setParsedBackup(parsed);
      handlers.onNotify(
        'info',
        `Berkas "${parsed.fileName}" berhasil dibaca. Periksa ringkasan sebelum menyimpan ke database.`
      );
    } catch (err) {
      setParsedBackup(null);
      handlers.onNotify(
        'error',
        err instanceof Error ? err.message : 'Gagal membaca berkas cadangan.'
      );
    } finally {
      setBusyParseRestore(false);
    }
  };

  const handleCommitBackupRestore = async () => {
    if (!parsedBackup) return;
    const targetTeacherUid =
      session?.teacherOwnerUid || handlers.teacherUid || auth.currentUser?.uid || '';
    if (!targetTeacherUid) {
      handlers.onNotify('error', 'Sesi Guru / Pemilik belum siap. Silakan muat ulang halaman.');
      return;
    }

    setBusyCommitRestore(true);
    setRestoreReport(null);
    setRestoreProgress({ label: 'Menyiapkan data cadangan...', done: 0, total: 1 });
    try {
      const plan = buildBackupRestorePlan(parsedBackup, data, {
        targetTeacherUid,
        resetStudentLinks: resetStudentLinksOnRestore,
      });
      const result = await commitBackupRestoreToFirestore(
        plan,
        Boolean(session?.isSimulation),
        (label, done, total) => setRestoreProgress({ label, done, total })
      );
      if (onRestoreBackupWorkspace) {
        await onRestoreBackupWorkspace(result);
      }
      setRestoreReport({
        writtenCount: result.writtenCount,
        skippedCount: result.skippedCount,
        warnings: result.warnings,
      });
      setParsedBackup(null);
      await refreshSystemStatus();
    } catch (err) {
      handlers.onNotify(
        'error',
        err instanceof Error ? err.message : 'Gagal memulihkan cadangan ke database.'
      );
    } finally {
      setBusyCommitRestore(false);
    }
  };

  const handleRunRetentionCleanup = async () => {
    setBusyCleanup(true);
    try {
      const closedIds = data.semesters
        .filter(
          (s) =>
            s.status === 'ARSIP' &&
            s.filePurgeAfterIso &&
            new Date(s.filePurgeAfterIso).getTime() <= Date.now()
        )
        .map((s) => s.semesterId);

      const idToken = auth.currentUser ? await auth.currentUser.getIdToken() : '';
      const res = await fetch('/api/admin/retention-cleanup', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        body: JSON.stringify({ closedSemesterIds: closedIds }),
      });
      const body = (await res.json()) as {
        status: string;
        data?: { purgedCount: number; skippedPermanentCount: number; freedBytes: number };
      };
      if (body.status === 'ok' && body.data) {
        await refreshSystemStatus();
        handlers.onNotify(
          'success',
          `Retensi dijalankan: ${body.data.purgedCount} berkas tugas kedaluwarsa dibersihkan, ${body.data.skippedPermanentCount} berkas permanen dilindungi.`
        );
      }
    } finally {
      setBusyCleanup(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        kicker="KONFIGURASI SISTEM"
        title="Pengaturan & Drive"
        subtitle="Atur batas nilai tuntas, bobot penilaian, visibilitas panduan siswa, sambungan Google Drive pemilik, serta cadangan data kelas."
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Pengaturan Rumus & Batas Nilai Tuntas */}
        <ConfirmDialog
          open={gradingConfirmOpen}
          title="Simpan pengaturan akademik?"
          description="Batas nilai tuntas dan bobot penilaian akan dipakai untuk perhitungan nilai berikutnya."
          confirmLabel={gradingSaving ? 'Menyimpan...' : 'Ya, Simpan'}
          onConfirm={() => void performSaveGradingSettings()}
          onCancel={() => setGradingConfirmOpen(false)}
        />
        <form
          onSubmit={handleSaveGradingSettings}
          className="clay-card space-y-4 p-5"
        >
          <h3 className="text-base font-extrabold text-[#14274e]">
            Parameter Batas Nilai Tuntas, Bobot &amp; Predikat
          </h3>

          <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-bold">Batas Tuntas Kelas X</label>
              <input
                type="number"
                value={form.kkmX}
                onChange={(e) => setForm({ ...form, kkmX: Number(e.target.value) })}
                className="min-h-[44px] w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 px-3 text-sm font-bold tabular-nums focus:border-[#059669] focus:bg-white focus:ring-4 focus:ring-[#059669]/12 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold">Batas Tuntas Kelas XI</label>
              <input
                type="number"
                value={form.kkmXI}
                onChange={(e) => setForm({ ...form, kkmXI: Number(e.target.value) })}
                className="min-h-[44px] w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 px-3 text-sm font-bold tabular-nums focus:border-[#059669] focus:bg-white focus:ring-4 focus:ring-[#059669]/12 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold">Batas Tuntas Kelas XII</label>
              <input
                type="number"
                value={form.kkmXII}
                onChange={(e) => setForm({ ...form, kkmXII: Number(e.target.value) })}
                className="min-h-[44px] w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 px-3 text-sm font-bold tabular-nums focus:border-[#059669] focus:bg-white focus:ring-4 focus:ring-[#059669]/12 focus:outline-none"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3">
            <div>
              <label className="mb-1 block text-xs font-bold">
                Lama Remedial (hari, dihitung dari batas ulangan utama)
              </label>
              <input
                type="number"
                min={0}
                max={60}
                value={form.remedialDays}
                onChange={(e) => setForm({ ...form, remedialDays: Number(e.target.value) })}
                className="min-h-[44px] w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 px-3 text-sm font-bold tabular-nums focus:border-[#14274e]/40 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-bold">Bobot Tugas (%)</label>
              <input
                type="number"
                value={form.bobotTugas}
                onChange={(e) => setForm({ ...form, bobotTugas: Number(e.target.value) })}
                className="min-h-[44px] w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 px-3 text-sm font-bold tabular-nums focus:border-[#059669] focus:bg-white focus:ring-4 focus:ring-[#059669]/12 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold">Bobot Ulangan Harian (%)</label>
              <input
                type="number"
                value={form.bobotUh}
                onChange={(e) => setForm({ ...form, bobotUh: Number(e.target.value) })}
                className="min-h-[44px] w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 px-3 text-sm font-bold tabular-nums focus:border-[#059669] focus:bg-white focus:ring-4 focus:ring-[#059669]/12 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold">Bobot Penilaian Akhir (%)</label>
              <input
                type="number"
                value={form.bobotPas}
                onChange={(e) => setForm({ ...form, bobotPas: Number(e.target.value) })}
                className="min-h-[44px] w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 px-3 text-sm font-bold tabular-nums focus:border-[#059669] focus:bg-white focus:ring-4 focus:ring-[#059669]/12 focus:outline-none"
              />
            </div>
          </div>

          {/* Pengaturan Batas Predikat Per Jenjang (Opsi 3: Otomatis KKM + Opsi Manual) */}
          <div className="clay-inset p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex min-h-[38px] cursor-pointer items-center gap-2.5 text-xs font-extrabold text-[#14274e]">
                <input
                  type="checkbox"
                  checked={form.predicateAutoFromKkm !== false}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    const ax = computeAutoPredicateThresholds(form.kkmX);
                    const axi = computeAutoPredicateThresholds(form.kkmXI);
                    const axii = computeAutoPredicateThresholds(form.kkmXII);
                    if (checked) {
                      setForm({
                        ...form,
                        predicateAutoFromKkm: true,
                        predicateA: ax.predicateA,
                        predicateB: ax.predicateB,
                        predicateC: ax.predicateC,
                        predicateAX: ax.predicateA,
                        predicateBX: ax.predicateB,
                        predicateCX: ax.predicateC,
                        predicateAXI: axi.predicateA,
                        predicateBXI: axi.predicateB,
                        predicateCXI: axi.predicateC,
                        predicateAXII: axii.predicateA,
                        predicateBXII: axii.predicateB,
                        predicateCXII: axii.predicateC,
                      });
                    } else {
                      setForm({
                        ...form,
                        predicateAutoFromKkm: false,
                        predicateAX: form.predicateAX ?? ax.predicateA,
                        predicateBX: form.predicateBX ?? ax.predicateB,
                        predicateCX: form.predicateCX ?? ax.predicateC,
                        predicateAXI: form.predicateAXI ?? axi.predicateA,
                        predicateBXI: form.predicateBXI ?? axi.predicateB,
                        predicateCXI: form.predicateCXI ?? axi.predicateC,
                        predicateAXII: form.predicateAXII ?? axii.predicateA,
                        predicateBXII: form.predicateBXII ?? axii.predicateB,
                        predicateCXII: form.predicateCXII ?? axii.predicateC,
                      });
                    }
                  }}
                  className="h-4 w-4 accent-[#059669]"
                />
                Hitung batas predikat otomatis dari Batas Tuntas (KKM) per jenjang
              </label>
              {form.predicateAutoFromKkm === false && (
                <button
                  type="button"
                  onClick={() => {
                    const ax = computeAutoPredicateThresholds(form.kkmX);
                    const axi = computeAutoPredicateThresholds(form.kkmXI);
                    const axii = computeAutoPredicateThresholds(form.kkmXII);
                    setForm({
                      ...form,
                      predicateAX: ax.predicateA,
                      predicateBX: ax.predicateB,
                      predicateCX: ax.predicateC,
                      predicateAXI: axi.predicateA,
                      predicateBXI: axi.predicateB,
                      predicateCXI: axi.predicateC,
                      predicateAXII: axii.predicateA,
                      predicateBXII: axii.predicateB,
                      predicateCXII: axii.predicateC,
                    });
                  }}
                  className="min-h-[34px] rounded-full border border-[#14274e]/15 bg-white px-3 text-[11px] font-bold text-[#14274e] hover:bg-[#e4d8b4]/50"
                >
                  Isi ulang dari rumus KKM
                </button>
              )}
            </div>

            {form.predicateAutoFromKkm !== false ? (
              <div className="mt-2.5 space-y-2 text-[11px] text-[#14274e]">
                <p className="text-[#14274e]/75">
                  Rentang nilai tuntas (KKM sampai 100) otomatis dibagi menjadi 3 interval sama
                  untuk predikat C, B, dan A. Nilai di bawah KKM otomatis mendapat predikat D.
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {(
                    [
                      { label: 'Kelas X', kkm: form.kkmX },
                      { label: 'Kelas XI', kkm: form.kkmXI },
                      { label: 'Kelas XII', kkm: form.kkmXII },
                    ] as const
                  ).map((item) => {
                    const p = computeAutoPredicateThresholds(item.kkm);
                    return (
                      <div
                        key={item.label}
                        className="rounded-xl border border-[#14274e]/12 bg-white p-2.5 tabular-nums"
                      >
                        <p className="font-extrabold text-[#14274e]">
                          {item.label} <span className="text-[#059669]">(KKM {item.kkm})</span>
                        </p>
                        <p className="mt-1 text-[10px] leading-relaxed text-[#14274e]/85">
                          <strong>A:</strong> {p.predicateA}–100 • <strong>B:</strong>{' '}
                          {p.predicateB}–{Math.max(p.predicateB, p.predicateA - 1)}
                          <br />
                          <strong>C:</strong> {p.predicateC}–
                          {Math.max(p.predicateC, p.predicateB - 1)} • <strong>D:</strong> &lt;{' '}
                          {item.kkm}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="mt-3 space-y-3">
                {(
                  [
                    {
                      label: 'Kelas X',
                      kkm: form.kkmX,
                      keyA: 'predicateAX',
                      keyB: 'predicateBX',
                      keyC: 'predicateCX',
                    },
                    {
                      label: 'Kelas XI',
                      kkm: form.kkmXI,
                      keyA: 'predicateAXI',
                      keyB: 'predicateBXI',
                      keyC: 'predicateCXI',
                    },
                    {
                      label: 'Kelas XII',
                      kkm: form.kkmXII,
                      keyA: 'predicateAXII',
                      keyB: 'predicateBXII',
                      keyC: 'predicateCXII',
                    },
                  ] as const
                ).map((row) => {
                  const fallback = computeAutoPredicateThresholds(row.kkm);
                  return (
                    <div
                      key={row.label}
                      className="rounded-2xl border border-[#14274e]/12 bg-white p-3"
                    >
                      <p className="mb-2 text-xs font-extrabold text-[#14274e] tabular-nums">
                        {row.label} (Batas Tuntas: {row.kkm})
                      </p>
                      <div className="grid grid-cols-1 gap-2.5 min-[420px]:grid-cols-3">
                        <div>
                          <label className="mb-1 block text-[11px] font-bold">Batas A</label>
                          <input
                            type="number"
                            value={form[row.keyA] ?? fallback.predicateA}
                            onChange={(e) =>
                              setForm({ ...form, [row.keyA]: Number(e.target.value) })
                            }
                            className="min-h-[42px] w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 px-3 text-sm font-bold tabular-nums focus:border-[#059669] focus:bg-white focus:ring-4 focus:ring-[#059669]/12 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] font-bold">Batas B</label>
                          <input
                            type="number"
                            value={form[row.keyB] ?? fallback.predicateB}
                            onChange={(e) =>
                              setForm({ ...form, [row.keyB]: Number(e.target.value) })
                            }
                            className="min-h-[42px] w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 px-3 text-sm font-bold tabular-nums focus:border-[#059669] focus:bg-white focus:ring-4 focus:ring-[#059669]/12 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] font-bold">Batas C</label>
                          <input
                            type="number"
                            value={form[row.keyC] ?? fallback.predicateC}
                            onChange={(e) =>
                              setForm({ ...form, [row.keyC]: Number(e.target.value) })
                            }
                            className="min-h-[42px] w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 px-3 text-sm font-bold tabular-nums focus:border-[#059669] focus:bg-white focus:ring-4 focus:ring-[#059669]/12 focus:outline-none"
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <label className="flex min-h-[40px] items-center gap-2.5 pt-1 text-xs font-bold text-[#14274e]">
            <input
              type="checkbox"
              checked={form.caraPenilaianTampil}
              onChange={(e) => setForm({ ...form, caraPenilaianTampil: e.target.checked })}
              className="h-4 w-4 accent-[#059669]"
            />
            Tampilkan panduan "Cara Penilaian" di akun Siswa
          </label>

          <button
            type="submit"
            className="clay-btn-emerald min-h-[44px] w-full px-5 text-xs font-extrabold active:scale-[0.97]"
          >
            {gradingSaving ? 'Menyimpan...' : 'Simpan Pengaturan Akademik'}
          </button>
        </form>

        {/* Panel Koneksi Google Drive Pemilik & Cadangan Data Kelas */}
        <div className="clay-card space-y-4 p-5">
          <h3 className="text-base font-extrabold text-[#14274e]">
            Penyimpanan Google Drive &amp; Cadangan Data Kelas
          </h3>

          <div className="clay-inset p-4 text-xs text-[#14274e]">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-extrabold text-[#14274e]">Status Google Drive:</span>
                  {driveOn ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#059669]/30 bg-[#059669]/15 px-3 py-0.5 text-[11px] font-extrabold text-[#047857]">
                      <span className="h-2 w-2 rounded-full bg-[#059669]" />
                      Terhubung
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#14274e]/15 bg-white/80 px-3 py-0.5 text-[11px] font-extrabold text-[#14274e]/75">
                      <span className="h-2 w-2 rounded-full bg-[#14274e]/35" />
                      Terputus
                    </span>
                  )}
                </div>
                <p className="mt-1 text-[11px] text-[#14274e]/85">
                  {driveOn ? (
                    <>
                      Google Drive aktif pada akun{' '}
                      <strong className="text-[#14274e]">
                        {sysStatus?.driveAccountEmail || 'Google pilihan Anda'}
                      </strong>{' '}
                      — 5 folder terstruktur siap dipakai.{' '}
                      <span className="text-[#14274e]/65">
                        ({sysStatus?.driveAuthMode === 'REFRESH_TOKEN'
                          ? 'Koneksi permanen aktif'
                          : 'Sesi pop-up aktif ~1 jam; otomatis cadangkan ke Neon Object Storage bila sesi habis'}
                        )
                      </span>
                    </>
                  ) : (
                    'Saat ini berkas baru disimpan di Neon Object Storage. Anda bebas menautkan akun Google Drive mana saja (Gmail pribadi, cadangan, atau Belajar.id) tanpa keluar dari akun guru.'
                  )}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {driveOn && (
                  <button
                    type="button"
                    disabled={busyDriveSwitch}
                    onClick={() => void handleSwitchGoogleDriveAccount()}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-2xl border border-[#14274e]/20 bg-white px-3.5 py-2 text-xs font-extrabold text-[#14274e] transition-colors duration-150 hover:bg-[#14274e]/5 disabled:opacity-60"
                  >
                    Ganti Akun Drive
                  </button>
                )}

                <button
                  type="button"
                  role="switch"
                  aria-checked={driveOn}
                  disabled={busyDriveSwitch || !driveKnown}
                  onClick={() => void handleToggleGoogleDrive()}
                  className={`inline-flex min-h-[44px] shrink-0 items-center justify-between gap-3 rounded-2xl border px-3.5 py-2 text-xs font-extrabold transition-colors duration-150 disabled:opacity-60 ${
                    driveOn
                      ? 'border-[#059669]/35 bg-white text-[#047857] hover:bg-[#059669]/5'
                      : 'border-[#14274e]/20 bg-[#14274e] text-[#f4efdf] hover:bg-[#1e3a6e]'
                  }`}
                >
                  <span>
                    {busyDriveSwitch
                      ? 'Memproses...'
                      : !driveKnown
                        ? 'Memeriksa...'
                      : driveOn
                        ? 'Putuskan Drive'
                        : 'Hubungkan Drive'}
                  </span>
                  <span
                    aria-hidden="true"
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                      driveOn ? 'bg-[#059669]' : 'bg-white/25'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                        driveOn ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </span>
                </button>
              </div>
            </div>

            <p className="mt-3 border-t border-[#14274e]/10 pt-2.5 tabular-nums">
              Berkas Aktif: {sysStatus?.activeFileCount ?? 0} berkas (
              {(((sysStatus?.totalStoredBytes ?? 0) / 1024 / 1024) || 0).toFixed(2)} MB) • Cadangan
              Terakhir: {sysStatus?.lastBackupIso ? formatWibDateTime(sysStatus.lastBackupIso) : 'Belum dijalankan'}
            </p>
            <p className="mt-1.5 leading-relaxed text-[#14274e]/80">
              Anda dapat memilih akun Google Drive mana saja saat menautkan (tidak mengubah sesi
              login guru saat ini). Seluruh operasi berkas melewati jalur aman aplikasi dengan empat
              kategori terlindungi: <strong>Materi</strong>, <strong>Gambar Artikel</strong>,{' '}
              <strong>Arsip Nilai &amp; Cadangan Data</strong>, dan{' '}
              <strong>Portofolio Tugas Terpilih</strong>.
            </p>

            {!sysStatus?.driveOauthClientConfigured && (
              <div className="mt-3 rounded-xl border border-amber-500/30 bg-amber-50/80 p-3 text-[11px] leading-relaxed text-[#14274e]">
                <p className="font-extrabold text-amber-900">
                  Tips Agar Token Google Drive Permanen (Tidak Kedaluwarsa):
                </p>
                <p className="mt-1 text-[#14274e]/85">
                  Saat ini server belum memiliki <code className="font-bold">GOOGLE_DRIVE_CLIENT_SECRET</code>,
                  sehingga koneksi pop-up memakai token sesi sementara (~1 jam). Untuk mengaktifkan{' '}
                  <strong>Refresh Token Permanen</strong> (tetap aktif meski browser ditutup &amp; bebas ganti akun kapan saja),
                  tambahkan <code className="font-bold">GOOGLE_DRIVE_CLIENT_ID</code> &amp;{' '}
                  <code className="font-bold">GOOGLE_DRIVE_CLIENT_SECRET</code> di Environment Variables dengan{' '}
                  <em>Authorized Redirect URI</em> berikut:
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <code className="max-w-full break-all rounded-lg border border-amber-500/30 bg-white px-2.5 py-1 text-[10px] font-bold text-[#14274e]">
                    {sysStatus?.driveOauthRedirectUri || `${window.location.origin}/auth/callback`}
                  </code>
                  <button
                    type="button"
                    onClick={() => {
                      const uri = sysStatus?.driveOauthRedirectUri || `${window.location.origin}/auth/callback`;
                      void navigator.clipboard?.writeText(uri);
                      handlers.onNotify('info', 'Callback URI disalin ke clipboard.');
                    }}
                    className="rounded-lg border border-[#14274e]/20 bg-white px-2.5 py-1 text-[10px] font-extrabold text-[#14274e] hover:bg-[#14274e]/5"
                  >
                    Salin URI
                  </button>
                </div>
              </div>
            )}

            <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
              <button
                type="button"
                disabled={busyBackup}
                onClick={handleRunControlledBackup}
                className="clay-btn-emerald min-h-[44px] w-full px-4 text-xs font-extrabold active:scale-[0.97] sm:w-auto"
              >
                {busyBackup ? 'Mengekspor...' : 'Buat Cadangan Data Kelas'}
              </button>
              <button
                type="button"
                disabled={busyCleanup}
                onClick={handleRunRetentionCleanup}
                className="clay-btn-soft min-h-[44px] w-full px-4 text-xs font-bold text-[#14274e] active:scale-[0.97] sm:w-auto"
              >
                {busyCleanup ? 'Memeriksa...' : 'Jalankan Retensi 30 Hari'}
              </button>
            </div>
          </div>

          {backupResult && (
            <div className="rounded-xl border border-[#059669] bg-[#059669]/10 p-3.5 text-xs text-[#14274e]">
              <p className="font-extrabold text-[#047857]">Paket Cadangan Siap Diunduh</p>
              <p className="mt-1 font-mono text-[11px] break-all">
                Kode Verifikasi Berkas: {backupResult.sha256Checksum}
              </p>
              <button
                type="button"
                onClick={async () => {
                  const ok = await downloadAuthenticatedUrl(
                    backupResult.downloadUrl,
                    backupResult.backupFileName
                  );
                  if (!ok) {
                    handlers.onNotify('error', 'Gagal mengunduh berkas cadangan data kelas.');
                  }
                }}
                className="clay-btn-navy mt-2 inline-flex min-h-[44px] items-center !rounded-full px-4 font-bold"
              >
                Unduh {backupResult.backupFileName}
              </button>
            </div>
          )}

          {/* Impor / Pulihkan Cadangan Data Kelas (.json.gz / .json) */}
          <div className="clay-card-sm p-4 text-xs text-[#14274e]">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h4 className="font-extrabold text-[#14274e]">
                  Impor / Pulihkan dari Berkas Cadangan (.json.gz / .json)
                </h4>
                <p className="mt-0.5 text-[11px] leading-relaxed text-[#14274e]/75">
                  Unggah berkas <code className="rounded bg-[#f4efdf] px-1">backup_kelaspai_*.json.gz</code>{' '}
                  dari aplikasi lama untuk memindahkan data kelas, siswa, materi, tugas, nilai, dan
                  pengaturan ke proyek &amp; akun Anda saat ini.
                </p>
              </div>
              <label
                className={`clay-btn-navy inline-flex min-h-[44px] shrink-0 cursor-pointer items-center justify-center px-4 text-xs font-extrabold ${
                  busyParseRestore || busyCommitRestore ? 'pointer-events-none opacity-60' : ''
                }`}
              >
                <span>{busyParseRestore ? 'Membaca Berkas...' : 'Pilih Berkas Backup'}</span>
                <input
                  type="file"
                  accept=".gz,.json,application/gzip,application/json"
                  disabled={busyParseRestore || busyCommitRestore}
                  onChange={handleSelectBackupFile}
                  className="sr-only"
                />
              </label>
            </div>

            {parsedBackup && (
              <div className="clay-inset mt-3 space-y-3 border border-[#059669]/25 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-extrabold text-[#14274e] break-all">
                    Pratinjau: {parsedBackup.fileName}
                  </p>
                  <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-[#047857]">
                    Diekspor: {formatWibDateTime(parsedBackup.exportedAtIso)}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-4">
                  <div className="rounded-lg bg-white px-2.5 py-1.5">
                    <span className="text-[#14274e]/65">Semester:</span>{' '}
                    <strong className="tabular-nums">{parsedBackup.counts.semesters}</strong>
                  </div>
                  <div className="rounded-lg bg-white px-2.5 py-1.5">
                    <span className="text-[#14274e]/65">Kelas:</span>{' '}
                    <strong className="tabular-nums">{parsedBackup.counts.classes}</strong>
                  </div>
                  <div className="rounded-lg bg-white px-2.5 py-1.5">
                    <span className="text-[#14274e]/65">Siswa:</span>{' '}
                    <strong className="tabular-nums">{parsedBackup.counts.students}</strong>
                  </div>
                  <div className="rounded-lg bg-white px-2.5 py-1.5">
                    <span className="text-[#14274e]/65">Bab / Materi:</span>{' '}
                    <strong className="tabular-nums">
                      {parsedBackup.counts.chapters} / {parsedBackup.counts.materials}
                    </strong>
                  </div>
                  <div className="rounded-lg bg-white px-2.5 py-1.5">
                    <span className="text-[#14274e]/65">Tugas/UH/PAS:</span>{' '}
                    <strong className="tabular-nums">{parsedBackup.counts.assessments}</strong>
                  </div>
                  <div className="rounded-lg bg-white px-2.5 py-1.5">
                    <span className="text-[#14274e]/65">Kiriman Siswa:</span>{' '}
                    <strong className="tabular-nums">{parsedBackup.counts.submissions}</strong>
                  </div>
                  <div className="rounded-lg bg-white px-2.5 py-1.5">
                    <span className="text-[#14274e]/65">Nilai:</span>{' '}
                    <strong className="tabular-nums">{parsedBackup.counts.scores}</strong>
                  </div>
                  <div className="rounded-lg bg-white px-2.5 py-1.5">
                    <span className="text-[#14274e]/65">Rapor:</span>{' '}
                    <strong className="tabular-nums">{parsedBackup.counts.reportGrades}</strong>
                  </div>
                </div>

                <label className="flex cursor-pointer items-start gap-2.5 rounded-lg bg-white/80 p-2.5 text-[11px] leading-relaxed">
                  <input
                    type="checkbox"
                    checked={resetStudentLinksOnRestore}
                    disabled={busyCommitRestore}
                    onChange={(e) => setResetStudentLinksOnRestore(e.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 accent-[#059669]"
                  />
                  <span>
                    <strong>Reset tautan akun Google siswa lama</strong> (Disarankan saat pindah
                    proyek Firebase / akun pemilik baru agar siswa dapat menautkan ulang akun Google
                    mereka; NIS, NISN, kelas, dan nilai tetap utuh).
                  </span>
                </label>

                {restoreProgress && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-bold text-[#047857]">
                      <span>{restoreProgress.label}</span>
                      <span className="tabular-nums">
                        {restoreProgress.done} / {restoreProgress.total}
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-white">
                      <div
                        className="h-full bg-[#059669] transition-all duration-200"
                        style={{
                          width: `${Math.min(
                            100,
                            Math.round((restoreProgress.done / Math.max(1, restoreProgress.total)) * 100)
                          )}%`,
                        }}
                      />
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busyCommitRestore}
                    onClick={handleCommitBackupRestore}
                    className="clay-btn-emerald min-h-[44px] px-4 text-xs font-extrabold disabled:opacity-60"
                  >
                    {busyCommitRestore
                      ? 'Menyimpan ke Database...'
                      : 'Pulihkan & Simpan ke Database Baru'}
                  </button>
                  <button
                    type="button"
                    disabled={busyCommitRestore}
                    onClick={() => {
                      setParsedBackup(null);
                      setRestoreProgress(null);
                    }}
                    className="clay-btn-soft min-h-[44px] px-4 text-xs font-bold text-[#14274e] disabled:opacity-60"
                  >
                    Batal
                  </button>
                </div>
              </div>
            )}

            {restoreReport && (
              <div className="mt-3 rounded-xl border border-[#059669]/40 bg-[#059669]/10 p-3 text-[11px] text-[#14274e]">
                <p className="font-extrabold text-[#047857]">
                  Pemulihan Selesai: {restoreReport.writtenCount} data berhasil disimpan
                  {restoreReport.skippedCount > 0 ? ` (${restoreReport.skippedCount} dilewati)` : ''}.
                </p>
                {restoreReport.warnings.length > 0 && (
                  <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[#14274e]/85">
                    {restoreReport.warnings.map((w, idx) => (
                      <li key={idx}>{w}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          {/* Daftar Banyak Guru (BR-39: Kapasitas hingga 3 Guru PAI) */}
          <div className="border-t border-[#14274e]/15 pt-4">
            <h4 className="text-xs font-extrabold text-[#14274e]">
              Pengelola &amp; Rekan Guru PAI (Kapasitas hingga 3 Guru)
            </h4>
            <div className="mt-2 space-y-1.5 text-xs">
              {data.teachers.map((t) => (
                <div
                  key={t.teacherId}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#f4efdf]/60 px-3 py-2"
                >
                  <span className="font-bold break-all">
                    {t.fullName} ({t.email})
                  </span>
                  <span className="shrink-0 font-semibold text-[#059669]">
                    {t.isOwner ? 'Pemilik' : 'Guru PAI'}
                  </span>
                </div>
              ))}
            </div>
            {data.teachers.length < 3 && (
              <div className="mt-2.5 flex flex-col gap-2 sm:flex-row">
                <input
                  type="text"
                  value={newTeacherName}
                  onChange={(e) => setNewTeacherName(e.target.value)}
                  placeholder="Nama Rekan Guru PAI"
                  className="min-h-[44px] flex-1 rounded-full border border-[#14274e]/30 px-3.5 text-xs"
                />
                <input
                  type="email"
                  value={newTeacherEmail}
                  onChange={(e) => setNewTeacherEmail(e.target.value)}
                  placeholder="Email Google Rekan Guru"
                  className="min-h-[44px] flex-1 rounded-full border border-[#14274e]/30 px-3.5 text-xs"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!newTeacherName.trim() || !newTeacherEmail.includes('@')) return;
                    const id = `tch_${Date.now()}`;
                    void handlers.onSaveTeacher({
                      teacherId: id,
                      uid: id,
                      email: newTeacherEmail.trim(),
                      fullName: newTeacherName.trim(),
                      isOwner: false,
                      status: 'ACTIVE',
                    });
                    setNewTeacherName('');
                    setNewTeacherEmail('');
                  }}
                  className="min-h-[44px] rounded-full bg-[#14274e] px-4 text-xs font-bold text-[#f4efdf]"
                >
                  + Tambah
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

const TRASH_ENTITY_LABELS: Record<TrashItemRecord['entityType'], string> = {
  CLASS: 'Kelas',
  CHAPTER: 'Bab Kurikulum',
  MATERIAL: 'Bahan Ajar',
  ASSESSMENT: 'Tugas / Ulangan',
};

export function TrashModule({
  data,
  handlers,
}: {
  data: PaiWorkspaceData;
  handlers: WorkspaceHandlers;
}) {
  const activeTrash = data.trashItems.filter((t) => !t.restored);
  const [confirmSingleItem, setConfirmSingleItem] = useState<TrashItemRecord | null>(null);
  const [confirmEmptyAllOpen, setConfirmEmptyAllOpen] = useState(false);

  return (
    <div>
      <PageHeader
        kicker="PEMULIHAN DATA"
        title="Tempat Sampah"
        subtitle="Item kelas kosong, bab, materi, atau penilaian yang dihapus disimpan selama 30 hari, atau dapat Anda hapus permanen kapan saja."
        rightAction={
          activeTrash.length > 0 && (
            <button
              type="button"
              onClick={() => setConfirmEmptyAllOpen(true)}
              className="min-h-[44px] w-full rounded-2xl border border-[#dc2626]/25 bg-[#dc2626]/10 px-4 text-xs font-extrabold text-[#b91c1c] transition-colors duration-100 hover:bg-[#dc2626]/16 active:scale-[0.97] sm:w-auto"
            >
              Kosongkan Tempat Sampah ({activeTrash.length})
            </button>
          )
        }
      />

      {activeTrash.length === 0 ? (
        <div className="clay-card border-2 border-dashed border-[#14274e]/15 p-8 text-center text-xs text-[#14274e]/75">
          Tempat sampah bersih. Tidak ada item yang sedang menunggu penghapusan permanen.
        </div>
      ) : (
        <div className="clay-card divide-y divide-[#14274e]/10">
          {activeTrash.map((item) => (
            <div
              key={item.trashId}
              className="flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center"
            >
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#059669]">
                  {TRASH_ENTITY_LABELS[item.entityType] || item.entityType}
                </p>
                <p className="text-sm font-extrabold text-[#14274e]">{item.titleSnapshot}</p>
                <p className="text-xs text-[#14274e]/70 tabular-nums">
                  Batas pemulihan otomatis s.d.: {formatWibDateTime(item.purgeAfterIso, false)}
                </p>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row sm:shrink-0">
                <button
                  type="button"
                  onClick={() => handlers.onRestoreTrashItem(item)}
                  className="clay-btn-emerald min-h-[44px] px-5 text-xs font-extrabold active:scale-[0.97]"
                >
                  Pulihkan Item
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmSingleItem(item)}
                  className="min-h-[44px] rounded-2xl border border-[#dc2626]/20 bg-[#dc2626]/10 px-4 text-xs font-extrabold text-[#b91c1c] transition-colors duration-100 hover:bg-[#dc2626]/16 active:scale-[0.97]"
                >
                  Hapus Permanen
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmSingleItem)}
        title="Hapus Permanen Item?"
        description={
          confirmSingleItem
            ? `"${confirmSingleItem.titleSnapshot}" akan dihapus permanen sekarang tanpa menunggu 30 hari dan tidak dapat dipulihkan kembali.`
            : ''
        }
        confirmLabel="Ya, Hapus Permanen"
        danger
        onCancel={() => setConfirmSingleItem(null)}
        onConfirm={() => {
          if (confirmSingleItem) {
            void handlers.onPermanentDeleteTrashItems([confirmSingleItem]);
          }
          setConfirmSingleItem(null);
        }}
      />

      <ConfirmDialog
        open={confirmEmptyAllOpen}
        title="Kosongkan Seluruh Tempat Sampah?"
        description={`Sebanyak ${activeTrash.length} item di Tempat Sampah akan dihapus permanen sekarang tanpa menunggu 30 hari dan tidak dapat dipulihkan kembali.`}
        confirmLabel="Ya, Kosongkan Semua"
        danger
        onCancel={() => setConfirmEmptyAllOpen(false)}
        onConfirm={() => {
          void handlers.onPermanentDeleteTrashItems(activeTrash);
          setConfirmEmptyAllOpen(false);
        }}
      />
    </div>
  );
}

type AuditCategoryFilter =
  | 'ALL'
  | 'NILAI'
  | 'PENILAIAN'
  | 'MATERI'
  | 'KELAS_SISWA'
  | 'PENGATURAN'
  | 'SAMPAH';

type AuditDateFilter = 'ALL' | 'TODAY' | '7D' | '30D';

function matchesAuditCategory(
  action: string,
  entityType: string,
  category: AuditCategoryFilter
): boolean {
  if (category === 'ALL') return true;
  if (category === 'SAMPAH') {
    return (
      action === 'SOFT_DELETE' ||
      action === 'RESTORE_TRASH' ||
      action === 'PERMANENT_DELETE_TRASH' ||
      action === 'EMPTY_TRASH' ||
      entityType === 'TRASH'
    );
  }
  if (category === 'NILAI') {
    return entityType === 'SCORE' || entityType === 'REPORT_GRADE';
  }
  if (category === 'PENILAIAN') {
    return (
      entityType === 'TUGAS' ||
      entityType === 'UH' ||
      entityType === 'PAS' ||
      entityType === 'ASSESSMENT' ||
      entityType === 'UH_ATTEMPT'
    );
  }
  if (category === 'MATERI') {
    return entityType === 'CHAPTER' || entityType === 'MATERIAL';
  }
  if (category === 'KELAS_SISWA') {
    return entityType === 'CLASS' || entityType === 'STUDENT';
  }
  if (category === 'PENGATURAN') {
    return (
      entityType === 'SETTINGS' ||
      entityType === 'TEACHER' ||
      entityType === 'SEMESTER' ||
      entityType === 'BACKUP'
    );
  }
  return true;
}

export function AuditLogModule({ data }: { data: PaiWorkspaceData }) {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<AuditCategoryFilter>('ALL');
  const [dateFilter, setDateFilter] = useState<AuditDateFilter>('ALL');
  const [visibleLimit, setVisibleLimit] = useState(40);

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const nowMs = now.getTime();

    return data.auditLogs.filter((log) => {
      if (!matchesAuditCategory(log.action, log.entityType, categoryFilter)) {
        return false;
      }

      if (dateFilter !== 'ALL') {
        if (!log.createdAtIso) return false;
        const logMs = new Date(log.createdAtIso).getTime();
        if (Number.isNaN(logMs)) return false;
        if (dateFilter === 'TODAY' && logMs < startOfToday) return false;
        if (dateFilter === '7D' && nowMs - logMs > 7 * 24 * 60 * 60 * 1000) return false;
        if (dateFilter === '30D' && nowMs - logMs > 30 * 24 * 60 * 60 * 1000) return false;
      }

      if (q) {
        const haystack =
          `${log.action} ${log.entityType} ${log.summary} ${log.actorName} ${log.traceId}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    });
  }, [data.auditLogs, searchQuery, categoryFilter, dateFilter]);

  useEffect(() => {
    setVisibleLimit(40);
  }, [searchQuery, categoryFilter, dateFilter]);

  const hasActiveFilter =
    searchQuery.trim() !== '' || categoryFilter !== 'ALL' || dateFilter !== 'ALL';
  const displayedLogs = filteredLogs.slice(0, visibleLimit);

  return (
    <div>
      <PageHeader
        kicker="REKAM JEJAK KEAMANAN"
        title="Riwayat Aktivitas"
        subtitle="Catatan kronologis aktivitas penting pada sistem yang tidak dapat diubah atau dihapus secara sepihak. Gunakan filter di bawah untuk menelusuri riwayat."
      />

      {/* Filter Riwayat Aktivitas */}
      <div className="clay-card mb-4 space-y-3 p-4">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari pelaku, keterangan aktivitas, atau kode catatan..."
            className="min-h-[44px] flex-1 rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 px-4 text-xs font-semibold text-[#14274e] focus:border-[#059669] focus:bg-white focus:ring-4 focus:ring-[#059669]/12 focus:outline-none"
          />
          <select
            aria-label="Filter rentang waktu riwayat aktivitas"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value as AuditDateFilter)}
            className="min-h-[44px] rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 px-4 text-xs font-bold text-[#14274e] focus:border-[#059669] focus:bg-white focus:ring-4 focus:ring-[#059669]/12 focus:outline-none sm:w-48"
          >
            <option value="ALL">Semua Waktu</option>
            <option value="TODAY">Hari Ini</option>
            <option value="7D">7 Hari Terakhir</option>
            <option value="30D">30 Hari Terakhir</option>
          </select>
        </div>

        <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:pb-0">
          {(
            [
              { id: 'ALL', label: 'Semua Kategori' },
              { id: 'NILAI', label: 'Nilai & Rapor' },
              { id: 'PENILAIAN', label: 'Tugas & Ulangan' },
              { id: 'MATERI', label: 'Bab & Bahan Ajar' },
              { id: 'KELAS_SISWA', label: 'Kelas & Siswa' },
              { id: 'PENGATURAN', label: 'Pengaturan & Semester' },
              { id: 'SAMPAH', label: 'Tempat Sampah' },
            ] as const
          ).map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategoryFilter(cat.id)}
              className={`min-h-[40px] shrink-0 !rounded-full px-4 text-xs font-extrabold transition-all duration-100 active:scale-95 ${
                categoryFilter === cat.id
                  ? 'clay-btn-navy'
                  : 'clay-btn-soft text-[#14274e]'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#14274e]/75 tabular-nums">
          <span>
            Menampilkan <strong>{displayedLogs.length}</strong> dari{' '}
            <strong>{filteredLogs.length}</strong> catatan cocok (total {data.auditLogs.length}{' '}
            catatan)
          </span>
          {hasActiveFilter && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setCategoryFilter('ALL');
                setDateFilter('ALL');
              }}
              className="clay-btn-soft min-h-[36px] px-3 text-[11px] font-bold text-[#14274e]"
            >
              Atur Ulang Filter
            </button>
          )}
        </div>
      </div>

      <div className="clay-card divide-y divide-[#14274e]/10">
        {displayedLogs.length === 0 ? (
          <p className="p-6 text-center text-xs text-[#14274e]/70">
            {data.auditLogs.length === 0
              ? 'Belum ada catatan aktivitas.'
              : 'Tidak ada catatan aktivitas yang cocok dengan filter yang dipilih.'}
          </p>
        ) : (
          displayedLogs.map((log) => (
            <div key={log.logId} className="p-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-extrabold text-[#14274e]">
                  {log.action} • <span className="text-[#059669]">{log.entityType}</span>
                </span>
                <span className="font-mono text-[11px] text-[#14274e]/65 tabular-nums">
                  {formatWibDateTime(log.createdAtIso)}
                </span>
              </div>
              <p className="mt-1 text-[#14274e]/85">{log.summary}</p>
              <p className="mt-0.5 text-[11px] text-[#14274e]/60">
                Pelaku: {log.actorName} • Kode Catatan: {log.traceId}
              </p>
            </div>
          ))
        )}
      </div>

      {filteredLogs.length > visibleLimit && (
        <div className="mt-4 flex justify-center">
          <button
            type="button"
            onClick={() => setVisibleLimit((prev) => prev + 40)}
            className="clay-btn-soft min-h-[44px] px-5 text-xs font-extrabold text-[#14274e] active:scale-[0.97]"
          >
            Tampilkan Lebih Banyak ({filteredLogs.length - visibleLimit} tersisa)
          </button>
        </div>
      )}
    </div>
  );
}
