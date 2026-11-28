/**
 * Konfigurasi Global Modul CBT (Computer Based Test) — Kelas PAI Digital
 *
 * Ubah pengaturan di bawah ini untuk mengatur perilaku ujian dan latihan soal
 * tanpa perlu mengubah kode tampilan di komponen halaman CBT.
 */
export interface CbtGlobalConfig {
  /** Acak urutan soal saat siswa mengerjakan ujian/latihan */
  shuffleQuestions: boolean;
  /** Acak urutan pilihan jawaban A sampai E (kunci tetap dinilai akurat terhadap opsi asli) */
  shuffleOptions: boolean;
  /** Tampilkan benar/salah + pembahasan singkat tepat setelah siswa memilih jawaban di Mode Latihan */
  showExplanationImmediatelyInPractice: boolean;
  /** Tampilkan daftar soal beserta pembahasannya di Halaman Hasil Mode Latihan */
  showExplanationOnPracticeResult: boolean;
  /** Sembunyikan pembahasan selama Ulangan Harian berlangsung (wajib true untuk evaluasi resmi) */
  hideExplanationInUh: boolean;
  /** Ambang peringatan sisa waktu Ulangan Harian dalam detik (default: 300 detik = 5 menit) */
  uhWarningThresholdSeconds: number;
  /** Durasi bawaan saat Guru membuat Ulangan Harian baru (dalam menit) */
  defaultUhDurationMinutes: number;
  /** ID bank soal bawaan yang dipilih otomatis pada pengelola Bank Soal Eksternal */
  activeDefaultBankId: string;
}

export const CBT_CONFIG: CbtGlobalConfig = {
  shuffleQuestions: false,
  shuffleOptions: false,
  showExplanationImmediatelyInPractice: false,
  showExplanationOnPracticeResult: true,
  hideExplanationInUh: true,
  uhWarningThresholdSeconds: 300,
  defaultUhDurationMinutes: 45,
  activeDefaultBankId: 'ext_pai_x_etika_quran',
};
