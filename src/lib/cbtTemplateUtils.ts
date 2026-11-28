import * as XLSX from 'xlsx';
import type { GradeLevel, QuestionBankItemRecord } from '../types/domain';
import { neutralizeSpreadsheetFormula } from './gradingEngine';
import type { ExternalBankQuestionItem, OptionLetter } from '../data/cbtQuestionBank';

export interface ParsedImportedBankResult {
  bankTitle: string;
  gradeLevel: GradeLevel;
  topic: string;
  items: ExternalBankQuestionItem[];
  errors: string[];
}

const VALID_OPTIONS = new Set<OptionLetter>(['A', 'B', 'C', 'D', 'E']);

function cleanCellText(raw: unknown, maxLen = 1500): string {
  if (raw === null || raw === undefined) return '';
  return String(raw)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .trim()
    .slice(0, maxLen);
}

function normalizeAnswerKey(raw: unknown): OptionLetter | null {
  const s = cleanCellText(raw, 20).toUpperCase().replace(/[^A-E]/g, '');
  if (s.length === 1 && VALID_OPTIONS.has(s as OptionLetter)) {
    return s as OptionLetter;
  }
  return null;
}

/**
 * Mengunduh Template Soal format Excel (.xlsx) agar Guru dapat mengisi soal A–E di luar aplikasi
 * lalu mengimpornya ke Bank Soal.
 */
export function downloadCbtQuestionTemplateXlsx(): void {
  const sampleRows = [
    {
      No: 1,
      Pertanyaan:
        'Makna "fastabiqul khairat" dalam QS. Al-Maidah ayat 48 yang tepat bagi pelajar SMA adalah ...',
      'Pilihan A': 'Menghindari semua persaingan di lingkungan sekolah',
      'Pilihan B': 'Berlomba-lomba melakukan amal kebaikan dan prestasi yang bermanfaat',
      'Pilihan C': 'Menunggu perintah guru sebelum berbuat baik',
      'Pilihan D': 'Mengutamakan kemenangan lomba semata tanpa etika',
      'Pilihan E': 'Fokus pada ibadah pribadi tanpa peduli lingkungan sosial',
      'Kunci (A-E)': 'B',
      Pembahasan:
        'Fastabiqul khairat berarti berlomba-lomba dalam kebaikan dalam ibadah maupun muamalah sosial.',
    },
    {
      No: 2,
      Pertanyaan: 'Sikap siswa yang mencerminkan etos kerja islami sesuai QS. At-Taubah: 105 adalah ...',
      'Pilihan A': 'Menyalin tugas teman agar cepat selesai',
      'Pilihan B': 'Belajar hanya menjelang ujian akhir saja',
      'Pilihan C': 'Menyelesaikan amanah tugas dengan jujur, sungguh-sungguh, dan tepat waktu',
      'Pilihan D': 'Menunda pekerjaan hingga melewati batas pengumpulan',
      'Pilihan E': 'Bekerja keras hanya jika diawasi secara langsung',
      'Kunci (A-E)': 'C',
      Pembahasan:
        'Etos kerja islami menuntut ketekunan, kejujuran, dan tanggung jawab karena setiap amal disaksikan Allah Swt.',
    },
  ];

  const guideRows = [
    { Kolom: 'No', Aturan: 'Nomor urut soal (opsional, angka 1, 2, 3, ...)' },
    { Kolom: 'Pertanyaan', Aturan: 'Wajib diisi. Mendukung teks Indonesia maupun potongan ayat Arab.' },
    { Kolom: 'Pilihan A .. Pilihan E', Aturan: 'Semua 5 pilihan A, B, C, D, dan E wajib diisi.' },
    { Kolom: 'Kunci (A-E)', Aturan: 'Wajib diisi tepat 1 huruf kapital: A, B, C, D, atau E.' },
    { Kolom: 'Pembahasan', Aturan: 'Penjelasan singkat jawaban benar (ditampilkan pada Mode Latihan Soal).' },
  ];

  const wb = XLSX.utils.book_new();
  const wsQuestions = XLSX.utils.json_to_sheet(sampleRows);
  wsQuestions['!cols'] = [
    { wch: 5 },
    { wch: 52 },
    { wch: 28 },
    { wch: 28 },
    { wch: 28 },
    { wch: 28 },
    { wch: 28 },
    { wch: 13 },
    { wch: 45 },
  ];
  const wsGuide = XLSX.utils.json_to_sheet(guideRows);
  wsGuide['!cols'] = [{ wch: 24 }, { wch: 70 }];

  XLSX.utils.book_append_sheet(wb, wsQuestions, 'Template_Soal');
  XLSX.utils.book_append_sheet(wb, wsGuide, 'Petunjuk_Pengisian');
  XLSX.writeFile(wb, 'Template_Bank_Soal_PAI_CBT.xlsx');
}

/**
 * Mengunduh Template Soal format JSON agar mudah diedit dan ditukar sebagai bank soal eksternal.
 */
export function downloadCbtQuestionTemplateJson(): void {
  const samplePayload = {
    title: 'Contoh Bank Soal PAI SMA',
    gradeLevel: 'X',
    topic: 'Bab 1 — Kompetisi dalam Kebaikan',
    items: [
      {
        stemText: 'Apa sikap utama seorang pelajar yang mengamalkan fastabiqul khairat?',
        optionA: 'Menunda pekerjaan sekolah',
        optionB: 'Berlomba dalam kebaikan, belajar sungguh-sungguh, dan membantu sesama',
        optionC: 'Menghindari diskusi bersama teman',
        optionD: 'Bekerja hanya demi pujian',
        optionE: 'Menyimpan ilmu untuk diri sendiri',
        correctOption: 'B',
        explanation: 'Fastabiqul khairat berarti berlomba dalam kebaikan dan kebermanfaatan.',
      },
    ],
  };
  const blob = new Blob([JSON.stringify(samplePayload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'Template_Bank_Soal_PAI_CBT.json';
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Mengekspor daftar butir Bank Soal yang sudah tersimpan menjadi berkas Excel (.xlsx).
 */
export function exportQuestionBankToXlsx(
  title: string,
  items: QuestionBankItemRecord[]
): void {
  const rows = items.map((item, idx) => ({
    No: idx + 1,
    Pertanyaan: neutralizeSpreadsheetFormula(item.stemText),
    'Pilihan A': neutralizeSpreadsheetFormula(item.optionA),
    'Pilihan B': neutralizeSpreadsheetFormula(item.optionB),
    'Pilihan C': neutralizeSpreadsheetFormula(item.optionC),
    'Pilihan D': neutralizeSpreadsheetFormula(item.optionD),
    'Pilihan E': neutralizeSpreadsheetFormula(item.optionE),
    'Kunci (A-E)': item.correctOption,
    Pembahasan: neutralizeSpreadsheetFormula(item.explanation || ''),
  }));
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, 'Bank_Soal');
  const safeName = title.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 48) || 'Bank_Soal_PAI';
  XLSX.writeFile(wb, `${safeName}.xlsx`);
}

function getColumnValue(row: Record<string, unknown>, candidates: string[]): unknown {
  const entries = Object.entries(row);
  for (const cand of candidates) {
    const lowerCand = cand.toLowerCase();
    const matched = entries.find(([k]) => k.trim().toLowerCase() === lowerCand);
    if (matched) return matched[1];
  }
  for (const cand of candidates) {
    const lowerCand = cand.toLowerCase();
    const matched = entries.find(([k]) => k.trim().toLowerCase().includes(lowerCand));
    if (matched) return matched[1];
  }
  return '';
}

/**
 * Membaca berkas Excel (.xlsx/.xls/.csv) atau JSON menjadi item Bank Soal PAI A–E yang tervalidasi.
 */
export async function parseImportedCbtQuestions(
  file: File,
  fallbackGrade: GradeLevel = 'X'
): Promise<ParsedImportedBankResult> {
  const fileName = file.name || 'Bank Soal';
  const baseTitle = fileName.replace(/\.(xlsx|xls|csv|json)$/i, '').replace(/[_-]+/g, ' ').trim();
  const errors: string[] = [];
  const items: ExternalBankQuestionItem[] = [];

  if (/\.json$/i.test(fileName)) {
    const text = await file.text();
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      return {
        bankTitle: baseTitle || 'Bank Soal JSON',
        gradeLevel: fallbackGrade,
        topic: '',
        items: [],
        errors: ['Format file JSON tidak valid dan tidak dapat dibaca.'],
      };
    }

    const rawObj = Array.isArray(parsed)
      ? { items: parsed }
      : parsed && typeof parsed === 'object'
        ? (parsed as Record<string, unknown>)
        : {};
    const rawItems = Array.isArray(rawObj.items)
      ? rawObj.items
      : Array.isArray(rawObj.questions)
        ? rawObj.questions
        : [];

    const parsedGrade =
      rawObj.gradeLevel === 'XI' || rawObj.gradeLevel === 'XII' || rawObj.gradeLevel === 'X'
        ? (rawObj.gradeLevel as GradeLevel)
        : fallbackGrade;

    rawItems.forEach((raw, idx) => {
      if (!raw || typeof raw !== 'object') return;
      const r = raw as Record<string, unknown>;
      const stemText = cleanCellText(r.stemText ?? r.pertanyaan ?? r.soal, 2000);
      const optionA = cleanCellText(r.optionA ?? r.pilihanA ?? r.a, 800);
      const optionB = cleanCellText(r.optionB ?? r.pilihanB ?? r.b, 800);
      const optionC = cleanCellText(r.optionC ?? r.pilihanC ?? r.c, 800);
      const optionD = cleanCellText(r.optionD ?? r.pilihanD ?? r.d, 800);
      const optionE = cleanCellText(r.optionE ?? r.pilihanE ?? r.e, 800);
      const correctOption = normalizeAnswerKey(r.correctOption ?? r.kunci ?? r.jawaban);
      const explanation = cleanCellText(r.explanation ?? r.pembahasan, 1500);

      if (!stemText || !optionA || !optionB || !optionC || !optionD || !optionE || !correctOption) {
        errors.push(
          `Baris JSON #${idx + 1} dilewati: Pertanyaan, Pilihan A–E, dan Kunci (A–E) harus lengkap.`
        );
        return;
      }

      items.push({
        stemText,
        optionA,
        optionB,
        optionC,
        optionD,
        optionE,
        correctOption,
        explanation,
      });
    });

    return {
      bankTitle: cleanCellText(rawObj.title, 120) || baseTitle || 'Bank Soal Impor JSON',
      gradeLevel: parsedGrade,
      topic: cleanCellText(rawObj.topic, 120),
      items,
      errors,
    };
  }

  // Spreadsheet (.xlsx / .xls / .csv)
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const sheetName =
    wb.SheetNames.find((n) => n.toLowerCase().includes('template') || n.toLowerCase().includes('soal')) ||
    wb.SheetNames[0];
  if (!sheetName) {
    return {
      bankTitle: baseTitle || 'Bank Soal Excel',
      gradeLevel: fallbackGrade,
      topic: '',
      items: [],
      errors: ['Sheet soal tidak ditemukan pada berkas Excel.'],
    };
  }
  const sheet = wb.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });

  rows.forEach((row, idx) => {
    const stemText = cleanCellText(
      getColumnValue(row, ['Pertanyaan', 'Soal', 'stemText', 'Question']),
      2000
    );
    const optionA = cleanCellText(getColumnValue(row, ['Pilihan A', 'Opsi A', 'optionA', 'A']), 800);
    const optionB = cleanCellText(getColumnValue(row, ['Pilihan B', 'Opsi B', 'optionB', 'B']), 800);
    const optionC = cleanCellText(getColumnValue(row, ['Pilihan C', 'Opsi C', 'optionC', 'C']), 800);
    const optionD = cleanCellText(getColumnValue(row, ['Pilihan D', 'Opsi D', 'optionD', 'D']), 800);
    const optionE = cleanCellText(getColumnValue(row, ['Pilihan E', 'Opsi E', 'optionE', 'E']), 800);
    const correctOption = normalizeAnswerKey(
      getColumnValue(row, ['Kunci (A-E)', 'Kunci Jawaban', 'Kunci', 'correctOption', 'Jawaban'])
    );
    const explanation = cleanCellText(
      getColumnValue(row, ['Pembahasan', 'Penjelasan', 'explanation']),
      1500
    );

    if (!stemText && !optionA && !optionB) return; // Empty trailing row
    if (!stemText || !optionA || !optionB || !optionC || !optionD || !optionE || !correctOption) {
      errors.push(
        `Baris ${idx + 2} dilewati: Pertanyaan, seluruh pilihan A–E, dan Kunci (A–E) wajib terisi.`
      );
      return;
    }

    items.push({
      stemText,
      optionA,
      optionB,
      optionC,
      optionD,
      optionE,
      correctOption,
      explanation,
    });
  });

  return {
    bankTitle: baseTitle || 'Bank Soal Impor Excel',
    gradeLevel: fallbackGrade,
    topic: '',
    items,
    errors,
  };
}
