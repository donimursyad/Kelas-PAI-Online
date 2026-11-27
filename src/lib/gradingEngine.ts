import DOMPurify from 'dompurify';
import type {
  AssessmentRecord,
  AssessmentScoreRecord,
  GradeLevel,
  GradeSummaryRecord,
  PasGuidanceStatus,
  SchoolClassRecord,
  SemesterRecord,
  SemesterTerm,
  SystemSettingRecord,
} from '../types/domain';

/**
 * Penanda kartu Latihan Soal mandiri: disimpan dengan type='UH' dan uhMethod='NONE'
 * agar patuh pada aturan Firestore sekaligus terpisah penuh dari Ulangan Harian bernilai rapor.
 */
export function isPracticeOnlyAssessment(
  assessment: Pick<AssessmentRecord, 'type' | 'uhMethod'>
): boolean {
  return assessment.type === 'UH' && assessment.uhMethod === 'NONE';
}

/**
 * BR-08: Ambil nilai KKM sesuai jenjang siswa (X=75, XI=76, XII=77, dapat diubah guru).
 */
export function getKkmForGrade(grade: GradeLevel, settings: SystemSettingRecord): number {
  if (grade === 'X') return settings.kkmX;
  if (grade === 'XI') return settings.kkmXI;
  return settings.kkmXII;
}

/**
 * Hitung batas predikat A, B, C otomatis dari KKM jenjang (D < KKM; rentang KKM..100 dibagi 3 interval).
 */
export function computeAutoPredicateThresholds(kkm: number): {
  predicateA: number;
  predicateB: number;
  predicateC: number;
} {
  const safeKkm = Math.max(0, Math.min(100, Math.round(kkm)));
  if (safeKkm >= 98) {
    return {
      predicateC: safeKkm,
      predicateB: Math.min(100, safeKkm + 1),
      predicateA: Math.min(100, safeKkm + 2),
    };
  }
  const interval = (100 - safeKkm) / 3;
  return {
    predicateC: safeKkm,
    predicateB: Math.ceil(safeKkm + interval),
    predicateA: Math.ceil(safeKkm + 2 * interval),
  };
}

/**
 * Ambil batas predikat aktif untuk jenjang tertentu (otomatis mengikuti KKM atau manual per jenjang).
 */
export function getPredicateThresholdsForGrade(
  grade: GradeLevel,
  settings: SystemSettingRecord
): {
  predicateA: number;
  predicateB: number;
  predicateC: number;
  kkm: number;
  isAuto: boolean;
} {
  const kkm = getKkmForGrade(grade, settings);
  const isAuto = settings.predicateAutoFromKkm !== false;
  if (isAuto) {
    return {
      ...computeAutoPredicateThresholds(kkm),
      kkm,
      isAuto: true,
    };
  }

  const autoFallback = computeAutoPredicateThresholds(kkm);
  if (grade === 'X') {
    return {
      predicateA: settings.predicateAX ?? settings.predicateA ?? autoFallback.predicateA,
      predicateB: settings.predicateBX ?? settings.predicateB ?? autoFallback.predicateB,
      predicateC: settings.predicateCX ?? settings.predicateC ?? autoFallback.predicateC,
      kkm,
      isAuto: false,
    };
  }
  if (grade === 'XI') {
    return {
      predicateA: settings.predicateAXI ?? settings.predicateA ?? autoFallback.predicateA,
      predicateB: settings.predicateBXI ?? settings.predicateB ?? autoFallback.predicateB,
      predicateC: settings.predicateCXI ?? settings.predicateC ?? autoFallback.predicateC,
      kkm,
      isAuto: false,
    };
  }
  return {
    predicateA: settings.predicateAXII ?? settings.predicateA ?? autoFallback.predicateA,
    predicateB: settings.predicateBXII ?? settings.predicateB ?? autoFallback.predicateB,
    predicateC: settings.predicateCXII ?? settings.predicateC ?? autoFallback.predicateC,
    kkm,
    isAuto: false,
  };
}

/**
 * BR-09: Tentukan huruf predikat berdasarkan jenjang kelas dan pengaturan guru.
 */
export function computePredicateLetter(
  score: number | undefined,
  settings: SystemSettingRecord,
  gradeLevel: GradeLevel = 'X'
): string {
  if (score === undefined || Number.isNaN(score)) return '–';
  const { predicateA, predicateB, predicateC } = getPredicateThresholdsForGrade(
    gradeLevel,
    settings
  );
  if (score >= predicateA) return 'A';
  if (score >= predicateB) return 'B';
  if (score >= predicateC) return 'C';
  return 'D';
}

/**
 * BR-10, EC-04, EC-05: Remedial hanya untuk UH.
 * nilai_efektif = MAKS(nilai_asli, MIN(nilai_remedial, KKM))
 */
export function computeUhEffectiveScore(
  originalScore: number,
  remedialScore: number | undefined,
  kkm: number
): number {
  if (remedialScore === undefined || Number.isNaN(remedialScore)) {
    return Math.round(originalScore * 100) / 100;
  }
  const cappedRemedial = Math.min(remedialScore, kkm);
  return Math.round(Math.max(originalScore, cappedRemedial) * 100) / 100;
}

/**
 * BR-11 & BR-12: Hitung keterlambatan tugas per 24 jam dibulatkan ke atas (minimal 1 hari bila lewat tenggat).
 * potongan = MIN(potonganPerHari * hariTerlambat, potonganMaks)
 */
export function computeLateSubmissionPenalty(
  submittedAtIso: string,
  dueAtIso: string,
  penaltyPerDay: number,
  maxPenalty: number
): { isLate: boolean; daysLate: number; penaltyPercent: number } {
  const submittedMs = new Date(submittedAtIso).getTime();
  const dueMs = new Date(dueAtIso).getTime();
  if (Number.isNaN(submittedMs) || Number.isNaN(dueMs) || submittedMs <= dueMs) {
    return { isLate: false, daysLate: 0, penaltyPercent: 0 };
  }
  const diffHours = (submittedMs - dueMs) / (1000 * 60 * 60);
  const daysLate = Math.max(1, Math.ceil(diffHours / 24));
  const penaltyPercent = Math.min(penaltyPerDay * daysLate, maxPenalty);
  return { isLate: true, daysLate, penaltyPercent };
}

/**
 * Hitung nilai efektif tugas setelah memperhitungkan potongan keterlambatan (kecuali dibatalkan guru - BR-11).
 */
export function computeTaskEffectiveScore(
  rawScore: number,
  penaltyPercent: number,
  penaltyWaivedByTeacher: boolean
): { appliedPenaltyPercent: number; effectiveScore: number } {
  const appliedPenaltyPercent = penaltyWaivedByTeacher ? 0 : Math.max(0, Math.min(100, penaltyPercent));
  const effectiveScore = Math.max(0, Math.round(rawScore * (1 - appliedPenaltyPercent / 100) * 100) / 100);
  return { appliedPenaltyPercent, effectiveScore };
}

/**
 * BR-01 s.d. BR-09, EC-01 s.d. EC-03:
 * Kalkulasi menyeluruh GradeSummary seorang siswa pada satu semester.
 */
export function buildStudentGradeSummary(params: {
  semesterId: string;
  classId: string;
  gradeLevel: GradeLevel;
  studentId: string;
  studentUid?: string;
  teacherUid: string;
  settings: SystemSettingRecord;
  publishedAssessments: AssessmentRecord[];
  studentScores: AssessmentScoreRecord[];
  forStudentView?: boolean;
}): GradeSummaryRecord {
  const {
    semesterId,
    classId,
    gradeLevel,
    studentId,
    studentUid,
    teacherUid,
    settings,
    publishedAssessments,
    studentScores,
    forStudentView = false,
  } = params;

  const kkmApplied = getKkmForGrade(gradeLevel, settings);
  const visibleScores = forStudentView
    ? studentScores.filter((s) => s.isPublishedToStudent)
    : studentScores;

  const practiceAssessmentIds = new Set(
    publishedAssessments.filter((a) => isPracticeOnlyAssessment(a)).map((a) => a.assessmentId)
  );

  const taskScores = visibleScores.filter((s) => s.assessmentType === 'TUGAS');
  const uhScores = visibleScores.filter(
    (s) => s.assessmentType === 'UH' && !practiceAssessmentIds.has(s.assessmentId)
  );
  const pasRecord = visibleScores.find((s) => s.assessmentType === 'PAS');

  // BR-01 & BR-02: Rata-rata nilai efektif dari komponen yang sudah dinilai (EC-01)
  const taskAverage =
    taskScores.length > 0
      ? Math.round(
          (taskScores.reduce((acc, s) => acc + s.effectiveScore, 0) / taskScores.length) * 100
        ) / 100
      : undefined;

  const uhAverage =
    uhScores.length > 0
      ? Math.round(
          (uhScores.reduce((acc, s) => {
            const effective =
              s.remedialScore !== undefined
                ? computeUhEffectiveScore(s.originalScore, s.remedialScore, kkmApplied)
                : s.effectiveScore;
            return acc + effective;
          }, 0) /
            uhScores.length) *
            100
        ) / 100
      : undefined;

  const pasScore = pasRecord ? pasRecord.effectiveScore : undefined;

  const wT = settings.bobotTugas;
  const wU = settings.bobotUh;
  const wP = settings.bobotPas;

  // BR-05: Nilai sementara = (T * wT + UH * wU) / (wT + wU); bila hanya satu komponen atau salah satu bobot 0, dipakai komponen yang tersedia
  let temporaryScore: number | undefined;
  if (taskAverage !== undefined && uhAverage !== undefined) {
    if (wT + wU > 0) {
      temporaryScore = Math.round(((taskAverage * wT + uhAverage * wU) / (wT + wU)) * 10) / 10;
    } else {
      temporaryScore = Math.round(((taskAverage + uhAverage) / 2) * 10) / 10;
    }
  } else if (taskAverage !== undefined) {
    temporaryScore = Math.round(taskAverage * 10) / 10;
  } else if (uhAverage !== undefined) {
    temporaryScore = Math.round(uhAverage * 10) / 10;
  }

  // Cek kelengkapan terhadap seluruh tugas & UH terbit di jenjang tersebut (BR-06, EC-03)
  const totalExpectedTasks = publishedAssessments.filter(
    (a) => a.isPublished && !a.deletedAtIso && a.gradeLevel === gradeLevel && a.type === 'TUGAS'
  ).length;
  const totalExpectedUh = publishedAssessments.filter(
    (a) =>
      a.isPublished &&
      !a.deletedAtIso &&
      a.gradeLevel === gradeLevel &&
      a.type === 'UH' &&
      !isPracticeOnlyAssessment(a)
  ).length;

  const isComponentsComplete =
    taskScores.length >= totalExpectedTasks &&
    uhScores.length >= totalExpectedUh &&
    (totalExpectedTasks > 0 || totalExpectedUh > 0);

  // BR-06: Nilai rapor = T * (wT/100) + UH * (wU/100) + PAS * (wP/100), dibulatkan ke bilangan bulat
  let estimatedReportScore: number | undefined;
  let isProvisional = true;
  if (pasScore !== undefined) {
    const tVal = taskAverage ?? 0;
    const uVal = uhAverage ?? 0;
    estimatedReportScore = Math.round(
      tVal * (wT / 100) + uVal * (wU / 100) + pasScore * (wP / 100)
    );
    isProvisional = !isComponentsComplete;
  } else if (temporaryScore !== undefined) {
    estimatedReportScore = Math.round(temporaryScore);
    isProvisional = true;
  }

  // BR-07: Kebutuhan nilai PAS = ceil((KKM - 0.5 - T*(wT/100) - UH*(wU/100)) / (wP/100))
  let requiredPasScore: number | undefined;
  let pasGuidanceStatus: PasGuidanceStatus = 'TARGET_NEEDED';

  if (pasScore !== undefined) {
    pasGuidanceStatus = 'COMPLETE';
  } else if (wP <= 0) {
    pasGuidanceStatus = (temporaryScore ?? 0) >= kkmApplied ? 'SAFE' : 'NEEDS_IMPROVEMENT';
  } else {
    const tPart = (taskAverage ?? 0) * (wT / 100);
    const uPart = (uhAverage ?? 0) * (wU / 100);
    const pasWeightRatio = wP / 100;
    const rawRequired = Math.ceil((kkmApplied - 0.5 - tPart - uPart) / pasWeightRatio);
    requiredPasScore = rawRequired;
    if (rawRequired <= 0) {
      pasGuidanceStatus = 'SAFE';
    } else if (rawRequired > 100) {
      pasGuidanceStatus = 'NEEDS_IMPROVEMENT';
    } else {
      pasGuidanceStatus = 'TARGET_NEEDED';
    }
  }

  const referenceForPredicate = estimatedReportScore ?? temporaryScore;
  const predicateLetter = computePredicateLetter(referenceForPredicate, settings, gradeLevel);

  return {
    summaryId: `${semesterId}_${studentId}`,
    semesterId,
    classId,
    gradeLevel,
    studentId,
    studentUid: studentUid || '',
    teacherUid,
    kkmApplied,
    ...(taskAverage !== undefined ? { taskAverage } : {}),
    ...(uhAverage !== undefined ? { uhAverage } : {}),
    ...(pasScore !== undefined ? { pasScore } : {}),
    ...(temporaryScore !== undefined ? { temporaryScore } : {}),
    ...(estimatedReportScore !== undefined ? { estimatedReportScore } : {}),
    isProvisional,
    predicateLetter,
    ...(requiredPasScore !== undefined ? { requiredPasScore } : {}),
    pasGuidanceStatus,
  };
}

/**
 * EC-22: Pastikan NISN berjumlah 10 digit (beri nol di depan bila terpotong oleh Excel).
 */
export function normalizeNisn(rawNisn: string | number): string {
  const digits = String(rawNisn ?? '')
    .replace(/\D/g, '')
    .slice(0, 10);
  return digits.padStart(10, '0');
}

/**
 * Keamanan Bagian 11 PRD: Netralkan potensi Formula Injection saat ekspor ke Excel/CSV.
 */
export function neutralizeSpreadsheetFormula(value: string): string {
  if (!value) return '';
  if (/^[=+\-@]/.test(value)) {
    return `'${value}`;
  }
  return value;
}

/**
 * BR-25: Deteksi apakah teks mengandung aksara Arab Unicode.
 */
export function containsArabicScript(text?: string): boolean {
  if (!text) return false;
  return /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/.test(text);
}

/**
 * BR-44 & EC-24: Ubah tautan YouTube, Google Drive, Google Slides, atau PDF langsung
 * menjadi URL sematan (embed) aman TANPA autoplay.
 */
export function resolveSafeEmbedUrl(rawUrl?: string): {
  canEmbed: boolean;
  embedUrl: string;
  providerLabel: string;
} {
  if (!rawUrl) return { canEmbed: false, embedUrl: '', providerLabel: 'Tautan' };
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { canEmbed: false, embedUrl: '', providerLabel: 'Tautan' };
    }

    // YouTube -> youtube-nocookie.com, autoplay=0
    if (parsed.hostname.includes('youtube.com') || parsed.hostname === 'youtu.be') {
      let videoId = '';
      if (parsed.hostname === 'youtu.be') {
        videoId = parsed.pathname.slice(1).split('/')[0];
      } else if (parsed.pathname.startsWith('/embed/')) {
        videoId = parsed.pathname.split('/embed/')[1].split('/')[0];
      } else if (parsed.pathname.startsWith('/shorts/')) {
        videoId = parsed.pathname.split('/shorts/')[1].split('/')[0];
      } else {
        videoId = parsed.searchParams.get('v') || '';
      }
      if (videoId && /^[a-zA-Z0-9_-]{6,20}$/.test(videoId)) {
        return {
          canEmbed: true,
          embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=0&rel=0`,
          providerLabel: 'Video YouTube',
        };
      }
    }

    // Google Drive File -> /preview
    if (parsed.hostname === 'drive.google.com') {
      const match = parsed.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
      if (match?.[1]) {
        return {
          canEmbed: true,
          embedUrl: `https://drive.google.com/file/d/${match[1]}/preview`,
          providerLabel: 'Berkas Google Drive',
        };
      }
    }

    // Google Slides -> /embed
    if (parsed.hostname === 'docs.google.com' && parsed.pathname.includes('/presentation/d/')) {
      const match = parsed.pathname.match(/\/presentation\/d\/([a-zA-Z0-9_-]+)/);
      if (match?.[1]) {
        return {
          canEmbed: true,
          embedUrl: `https://docs.google.com/presentation/d/${match[1]}/embed?start=false&loop=false`,
          providerLabel: 'Google Slides',
        };
      }
    }

    // Direct PDF link
    if (parsed.pathname.toLowerCase().endsWith('.pdf')) {
      return {
        canEmbed: true,
        embedUrl: parsed.toString(),
        providerLabel: 'Dokumen PDF',
      };
    }

    return { canEmbed: false, embedUrl: '', providerLabel: 'Tautan Luar' };
  } catch {
    return { canEmbed: false, embedUrl: '', providerLabel: 'Tautan Luar' };
  }
}

/**
 * BR-37: Sanitasi ketat HTML untuk Editor Artikel Bahan Ajar PAI & Tajwid.
 */
export function sanitizePaiArticleHtml(dirtyHtml: string): string {
  return DOMPurify.sanitize(dirtyHtml, {
    ALLOWED_TAGS: [
      'h1',
      'h2',
      'h3',
      'h4',
      'p',
      'br',
      'hr',
      'strong',
      'b',
      'em',
      'i',
      'u',
      's',
      'del',
      'ul',
      'ol',
      'li',
      'blockquote',
      'span',
      'div',
      'img',
      'a',
      'table',
      'thead',
      'tbody',
      'tr',
      'th',
      'td',
    ],
    ALLOWED_ATTR: ['dir', 'class', 'href', 'target', 'rel', 'src', 'alt', 'colspan', 'rowspan'],
  });
}

/**
 * PRD Bagian 10 & EC-09: Kompresi foto tugas di perangkat siswa sebelum diunggah
 * agar hemat kuota seluler dan ruang Google Drive 15 GB.
 */
export async function compressImageIfNeeded(file: File, maxDimension = 1600): Promise<File> {
  if (!file.type.startsWith('image/') || file.size <= 450 * 1024) {
    return file;
  }

  return new Promise((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      let { width, height } = img;
      if (width > maxDimension || height > maxDimension) {
        const ratio = Math.min(maxDimension / width, maxDimension / height);
        width = Math.round(width * ratio);
        height = Math.round(height * ratio);
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(file);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (blob) => {
          if (!blob || blob.size >= file.size) {
            resolve(file);
            return;
          }
          const compressedName = file.name.replace(/\.[^.]+$/, '') + '.jpg';
          resolve(new File([blob], compressedName, { type: 'image/jpeg' }));
        },
        'image/jpeg',
        0.82
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };
    img.src = objectUrl;
  });
}

/**
 * Format tanggal dan jam ke Zona Waktu Asia/Jakarta (WIB).
 */
export function formatWibDateTime(iso?: string, includeTime = true): string {
  if (!iso) return '–';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '–';
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    ...(includeTime ? { hour: '2-digit', minute: '2-digit', hour12: false } : {}),
  }).format(d) + (includeTime ? ' WIB' : '');
}

export interface IndonesianSemesterNow {
  academicYearLabel: string;
  term: SemesterTerm;
  periodLabel: string;
  nextAcademicYearLabel: string;
  nextTerm: SemesterTerm;
}

/**
 * Menentukan Tahun Ajaran & Semester berjalan sesuai kalender pendidikan Indonesia (WIB):
 * - Juli – Desember: Semester Ganjil (Gasal) pada Tahun Ajaran Y/(Y+1)
 * - Januari – Juni: Semester Genap pada Tahun Ajaran (Y-1)/Y
 */
export function getIndonesianCurrentSemester(now = new Date()): IndonesianSemesterNow {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: 'numeric',
  }).formatToParts(now);

  const yearPart = Number(parts.find((p) => p.type === 'year')?.value || now.getFullYear());
  const monthPart = Number(parts.find((p) => p.type === 'month')?.value || now.getMonth() + 1);

  if (monthPart >= 7) {
    const academicYearLabel = `${yearPart}/${yearPart + 1}`;
    return {
      academicYearLabel,
      term: 'GANJIL',
      periodLabel: `Juli – Desember ${yearPart}`,
      nextAcademicYearLabel: academicYearLabel,
      nextTerm: 'GENAP',
    };
  }

  const startYear = yearPart - 1;
  return {
    academicYearLabel: `${startYear}/${yearPart}`,
    term: 'GENAP',
    periodLabel: `Januari – Juni ${yearPart}`,
    nextAcademicYearLabel: `${yearPart}/${yearPart + 1}`,
    nextTerm: 'GANJIL',
  };
}

/**
 * Mengurai label Tahun Ajaran Indonesia (YYYY/YYYY+1), mis. "2026/2027".
 */
export function parseIndonesianAcademicYear(raw: string): {
  valid: boolean;
  normalized: string;
  startYear: number;
  endYear: number;
} {
  const cleaned = raw.trim().replace(/\s+/g, '').replace(/-/g, '/');
  const match = cleaned.match(/^(\d{4})\/(\d{4})$/);
  if (!match) {
    return { valid: false, normalized: cleaned, startYear: 0, endYear: 0 };
  }
  const startYear = Number(match[1]);
  const endYear = Number(match[2]);
  const valid = startYear >= 2000 && startYear <= 2100 && endYear === startYear + 1;
  return {
    valid,
    normalized: `${startYear}/${endYear}`,
    startYear,
    endYear,
  };
}

/**
 * Label rentang bulan resmi semester Indonesia berdasarkan Tahun Ajaran dan Ganjil/Genap.
 */
export function getIndonesianSemesterPeriodLabel(
  academicYearLabel: string,
  term: SemesterTerm
): string {
  const parsed = parseIndonesianAcademicYear(academicYearLabel);
  if (!parsed.valid) {
    return term === 'GANJIL' ? 'Juli – Desember' : 'Januari – Juni';
  }
  return term === 'GANJIL'
    ? `Juli – Desember ${parsed.startYear}`
    : `Januari – Juni ${parsed.endYear}`;
}

/**
 * Menyarankan semester berikutnya berdasarkan semester aktif atau kalender Indonesia saat ini.
 */
export function suggestNextIndonesianSemester(
  currentRunning?: Pick<SemesterRecord, 'academicYearLabel' | 'term'>
): { academicYearLabel: string; term: SemesterTerm } {
  const indoNow = getIndonesianCurrentSemester();
  if (!currentRunning) {
    return { academicYearLabel: indoNow.academicYearLabel, term: indoNow.term };
  }
  const parsed = parseIndonesianAcademicYear(currentRunning.academicYearLabel);
  if (!parsed.valid) {
    return { academicYearLabel: indoNow.academicYearLabel, term: indoNow.term };
  }
  if (currentRunning.term === 'GANJIL') {
    return { academicYearLabel: parsed.normalized, term: 'GENAP' };
  }
  return {
    academicYearLabel: `${parsed.endYear}/${parsed.endYear + 1}`,
    term: 'GANJIL',
  };
}

/**
 * Urutkan daftar semester terbaru ke terlama: semester BERJALAN di atas, lalu Tahun Ajaran & Ganjil/Genap.
 */
export function sortSemestersIndonesian(semesters: SemesterRecord[]): SemesterRecord[] {
  return [...semesters].sort((a, b) => {
    if (a.status !== b.status) {
      return a.status === 'BERJALAN' ? -1 : 1;
    }
    const ayA = parseIndonesianAcademicYear(a.academicYearLabel).startYear;
    const ayB = parseIndonesianAcademicYear(b.academicYearLabel).startYear;
    if (ayA !== ayB) return ayB - ayA;
    if (a.term !== b.term) return a.term === 'GENAP' ? -1 : 1;
    return a.semesterId.localeCompare(b.semesterId);
  });
}

/**
 * Memilih SATU semester utama yang sah berstatus BERJALAN sesuai kalender Indonesia & kepemilikan data.
 */
export function pickPrimaryRunningSemester(
  semesters: SemesterRecord[],
  dataCountBySemesterId: Record<string, number> = {},
  now = new Date()
): SemesterRecord | undefined {
  const running = semesters.filter((s) => s.status === 'BERJALAN');
  const pool = running.length > 0 ? running : semesters;
  if (pool.length === 0) return undefined;

  const indoNow = getIndonesianCurrentSemester(now);
  const ranked = [...pool].sort((a, b) => {
    const aMatchesIndo =
      a.academicYearLabel === indoNow.academicYearLabel && a.term === indoNow.term ? 1 : 0;
    const bMatchesIndo =
      b.academicYearLabel === indoNow.academicYearLabel && b.term === indoNow.term ? 1 : 0;
    if (aMatchesIndo !== bMatchesIndo) return bMatchesIndo - aMatchesIndo;

    const aCount = dataCountBySemesterId[a.semesterId] || 0;
    const bCount = dataCountBySemesterId[b.semesterId] || 0;
    if (aCount !== bCount) return bCount - aCount;

    const ayA = parseIndonesianAcademicYear(a.academicYearLabel).startYear;
    const ayB = parseIndonesianAcademicYear(b.academicYearLabel).startYear;
    if (ayA !== ayB) return ayB - ayA;

    return a.semesterId === 'sem_2026_ganjil' ? -1 : b.semesterId === 'sem_2026_ganjil' ? 1 : 0;
  });

  return ranked[0];
}

const GRADE_ORDER: Record<GradeLevel, number> = {
  X: 1,
  XI: 2,
  XII: 3,
};

/**
 * Mengurutkan daftar kelas sesuai jenjang (X -> XI -> XII) lalu urutan angka alami nama kelas
 * (mis. X-E-1, X-E-2, ..., X-E-10, XI-F-M2-1, XII-F-1).
 */
export function sortSchoolClasses<T extends Pick<SchoolClassRecord, 'gradeLevel' | 'className'>>(
  classes: T[]
): T[] {
  return [...classes].sort((a, b) => {
    const gDiff = (GRADE_ORDER[a.gradeLevel] ?? 9) - (GRADE_ORDER[b.gradeLevel] ?? 9);
    if (gDiff !== 0) return gDiff;
    return a.className.localeCompare(b.className, 'id', {
      numeric: true,
      sensitivity: 'base',
    });
  });
}

/**
 * Mengurutkan daftar siswa berdasarkan abjad nama lengkap (A -> Z) sesuai lokal Indonesia,
 * dan menggunakan NIS sebagai pemecah seri bila terdapat nama yang sama.
 */
export function sortStudentsAlphabetically<T extends { fullName: string; nis?: string }>(
  students: T[]
): T[] {
  return [...students].sort((a, b) => {
    const nameA = String(a.fullName || '').trim();
    const nameB = String(b.fullName || '').trim();
    const nameCmp = nameA.localeCompare(nameB, 'id', { sensitivity: 'base' });
    if (nameCmp !== 0) return nameCmp;
    return String(a.nis || '').localeCompare(String(b.nis || ''), 'id', {
      numeric: true,
      sensitivity: 'base',
    });
  });
}

