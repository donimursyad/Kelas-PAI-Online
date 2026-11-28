import type { GradeLevel } from '../types/domain';

export type OptionLetter = 'A' | 'B' | 'C' | 'D' | 'E';

export interface ExternalBankQuestionItem {
  stemText: string;
  optionA: string;
  optionB: string;
  optionC: string;
  optionD: string;
  optionE: string;
  correctOption: OptionLetter;
  explanation: string;
}

export interface ExternalQuestionBankPack {
  bankId: string;
  title: string;
  gradeLevel: GradeLevel;
  topic: string;
  description: string;
  items: ExternalBankQuestionItem[];
}

/**
 * Bank Soal Eksternal Pendidikan Agama Islam (PAI) SMA.
 *
 * Untuk mengganti bank soal dengan paket lain tanpa mengubah kode tampilan:
 * 1) Cukup ganti atau tambahkan objek pada array `EXTERNAL_PAI_QUESTION_BANKS`, atau
 * 2) Impor file Excel (.xlsx) / JSON melalui menu "Bank Soal PAI" di halaman Guru.
 */
export const EXTERNAL_PAI_QUESTION_BANKS: ExternalQuestionBankPack[] = [
  {
    bankId: 'ext_pai_x_etika_quran',
    title: 'Bank Soal PAI Kelas X — Kompetisi dalam Kebaikan & Etos Kerja',
    gradeLevel: 'X',
    topic: 'QS. Al-Maidah: 48 & QS. At-Taubah: 105',
    description:
      'Paket soal pilihan ganda A–E tentang berlomba dalam kebaikan (fastabiqul khairat), etos kerja islami, dan makna ayat terkait.',
    items: [
      {
        stemText:
          'Dalam QS. Al-Maidah ayat 48 terdapat perintah Allah Swt. untuk "fastabiqul khairat". Makna paling tepat dari istilah tersebut bagi pelajar SMA adalah ...',
        optionA: 'Berlomba-lomba meraih kemenangan dalam pertandingan olahraga antarsekolah',
        optionB: 'Berlomba-lomba dalam melakukan amal kebaikan dan prestasi yang bermanfaat',
        optionC: 'Menghindari persaingan agar tidak menimbulkan perselisihan di kelas',
        optionD: 'Menunggu perintah guru sebelum melakukan kebaikan kepada sesama',
        optionE: 'Mengutamakan ibadah ritual saja tanpa memperhatikan hubungan sosial',
        correctOption: 'B',
        explanation:
          'Fastabiqul khairat berarti berlomba-lomba dalam kebaikan, baik dalam belajar, beramal saleh, maupun berkontribusi positif bagi sesama.',
      },
      {
        stemText:
          'Sikap seorang siswa yang mencerminkan pengamalan QS. At-Taubah ayat 105 tentang etos kerja dalam kehidupan sekolah adalah ...',
        optionA: 'Mengerjakan tugas kelompok hanya saat guru berada di dalam kelas',
        optionB: 'Menyalin jawaban teman agar tugas cepat selesai sebelum jam pulang',
        optionC: 'Menyelesaikan tugas tepat waktu dengan sungguh-sungguh dan penuh tanggung jawab',
        optionD: 'Belajar keras hanya pada malam menjelang Ulangan Akhir Semester saja',
        optionE: 'Menolak membantu teman yang kesulitan karena khawatir tersaingi',
        correctOption: 'C',
        explanation:
          'QS. At-Taubah: 105 menegaskan bahwa Allah, Rasul-Nya, dan orang-orang beriman akan melihat pekerjaan kita; pelajar muslim dituntut bekerja keras, jujur, dan bertanggung jawab.',
      },
      {
        stemText:
          'Fungsi utama diturunkannya Al-Qur’an sebagai "Muhaimin" terhadap kitab-kitab terdahulu dalam QS. Al-Maidah ayat 48 adalah ...',
        optionA: 'Penghapus seluruh kisah nabi-nabi terdahulu',
        optionB: 'Pemelihara, pengawas, serta tolok ukur kebenaran kitab sebelumnya',
        optionC: 'Pengganti bahasa seluruh kitab samawi menjadi bahasa Arab',
        optionD: 'Pembatas agar umat Islam tidak mempelajari sejarah umat terdahulu',
        optionE: 'Penutup segala bentuk ijtihad para ulama di bidang hukum',
        correctOption: 'B',
        explanation:
          'Kata Muhaiminan berarti Al-Qur’an menjadi penjaga, saksi, dan pembenar/batu uji atas kemurnian ajaran kitab-kitab terdahulu.',
      },
      {
        stemText:
          'Hukum bacaan tajwid pada lafaz "فَاسْتَبِقُوا الْخَيْرَاتِ" ketika terdapat alif lam diikuti huruf kha (خ) adalah ...',
        optionA: 'Alif lam syamsiyah karena dibaca melebur ke huruf berikutnya',
        optionB: 'Idgham bighunnah karena nun sukun bertemu huruf kha',
        optionC: 'Alif lam qamariyah karena huruf lam dibaca jelas',
        optionD: 'Ikhfa haqiqi karena tanwin bertemu huruf ya',
        optionE: 'Qalqalah kubra karena berada di akhir kalimat',
        correctOption: 'C',
        explanation:
          'Huruf kha (خ) termasuk huruf qamariyah sehingga alif lam pada الْخَيْرَاتِ dibaca jelas (izhar qamariyah).',
      },
      {
        stemText:
          'Apabila terjadi perbedaan pendapat di antara anggota kelompok diskusi PAI saat menyusun presentasi, sikap yang sesuai dengan semangat fastabiqul khairat adalah ...',
        optionA: 'Memaksakan pendapat pribadi karena merasa paling sering membaca buku',
        optionB: 'Membubarkan diskusi dan mengerjakan tugas secara terpisah',
        optionC: 'Bermusyawarah dengan santun dan memilih argumen yang paling maslahat',
        optionD: 'Mendiamkan teman yang berbeda pendapat hingga presentasi selesai',
        optionE: 'Menyerahkan seluruh keputusan tanpa mau memberi usulan sama sekali',
        correctOption: 'C',
        explanation:
          'Musyawarah yang santun dan mengedepankan kemaslahatan mencerminkan akhlak mulia dalam berlomba menuju kebaikan.',
      },
    ],
  },
  {
    bankId: 'ext_pai_xi_toleransi_dakwah',
    title: 'Bank Soal PAI Kelas XI — Toleransi & Menjaga Martabat Manusia',
    gradeLevel: 'XI',
    topic: 'QS. Yunus: 40–41 & QS. Al-Maidah: 32',
    description:
      'Paket soal pilihan ganda A–E mengenai toleransi beragama dalam batas akidah, anti-kekerasan, serta pemeliharaan jiwa manusia.',
    items: [
      {
        stemText:
          'Batasan toleransi dalam Islam yang diajarkan pada QS. Yunus ayat 40–41 adalah ...',
        optionA: 'Mencampuradukkan tata cara peribadatan agar terlihat rukun',
        optionB: 'Menghormati keyakinan orang lain tanpa mencampuri urusan akidah dan ibadah masing-masing',
        optionC: 'Menghindari semua bentuk kerja sama sosial dengan pemeluk agama lain',
        optionD: 'Memaksa orang lain menerima pendapat kita dengan cara halus',
        optionE: 'Mengikuti semua ritual agama lain sebagai bentuk solidaritas sosial',
        correctOption: 'B',
        explanation:
          'QS. Yunus: 41 menegaskan "bagiku pekerjaanku dan bagimu pekerjaanmu": umat Islam menghormati kebebasan beragama dalam muamalah sosial sambil tetap menjaga kemurnian akidah.',
      },
      {
        stemText:
          'Dalam QS. Al-Maidah ayat 32 disebutkan bahwa menyelamatkan satu nyawa manusia bernilai seperti ...',
        optionA: 'Memberi makan seratus orang miskin di bulan Ramadhan',
        optionB: 'Menyelamatkan kehidupan seluruh umat manusia',
        optionC: 'Membangun masjid di setiap wilayah perkotaan',
        optionD: 'Menghafalkan tiga puluh juz Al-Qur’an secara lancar',
        optionE: 'Menunaikan ibadah haji dan umrah berkali-kali',
        correctOption: 'B',
        explanation:
          'QS. Al-Maidah: 32 menegaskan tingginya nilai kehormatan nyawa manusia: siapa yang memelihara kehidupan seorang manusia, seakan ia memelihara kehidupan manusia semuanya.',
      },
      {
        stemText:
          'Contoh perilaku pelajar yang menolak tindak perundungan (bullying) di lingkungan sekolah sesuai nilai QS. Al-Maidah ayat 32 adalah ...',
        optionA: 'Merekam tindakan perundungan dan menyebarkannya agar viral',
        optionB: 'Berdiam diri agar tidak ikut menjadi sasaran pelaku',
        optionC: 'Melaporkan kepada guru BK serta mendampingi korban dengan empati',
        optionD: 'Membalas pelaku dengan kekerasan yang lebih berat',
        optionE: 'Menganggap perundungan sebagai candaan biasa antar teman sebaya',
        correctOption: 'C',
        explanation:
          'Melindungi sesama dari bahaya fisik maupun psikis dan menempuh jalur penyelesaian yang bermartabat adalah wujud nyata menjaga kehormatan manusia.',
      },
    ],
  },
  {
    bankId: 'ext_pai_xii_berpikir_kritis',
    title: 'Bank Soal PAI Kelas XII — Berpikir Kritis & Demokratis',
    gradeLevel: 'XII',
    topic: 'QS. Ali Imran: 190–191 & QS. Ali Imran: 159',
    description:
      'Paket soal pilihan ganda A–E tentang ciri Ulul Albab, berpikir kritis terhadap fenomena alam, dan musyawarah yang lembut.',
    items: [
      {
        stemText:
          'Dua aktivitas utama yang senantiasa dilakukan oleh golongan Ulul Albab menurut QS. Ali Imran ayat 191 adalah ...',
        optionA: 'Berdagang dan mengumpulkan harta sebanyak mungkin',
        optionB: 'Mengingat Allah (zikir) dan memikirkan ciptaan-Nya (tafakur)',
        optionC: 'Berdebat panjang tentang masalah khilafiyah di media sosial',
        optionD: 'Menyendiri di tempat terpencil dan meninggalkan urusan dunia',
        optionE: 'Menghafalkan syair-syair klasik tanpa memahami maknanya',
        correctOption: 'B',
        explanation:
          'Ulul Albab adalah orang berakal yang memadukan zikir (mengingat Allah dalam segala keadaan) dan fikir (menelaah penciptaan langit dan bumi).',
      },
      {
        stemText:
          'Dalam QS. Ali Imran ayat 159, Allah Swt. menganjurkan seorang pemimpin atau peserta musyawarah agar bersikap ...',
        optionA: 'Keras hati agar keputusan segera disetujui seluruh anggota',
        optionB: 'Lemah lembut, pemaaf, memohonkan ampun, lalu bertawakal',
        optionC: 'Selalu menunda keputusan hingga semua pihak sepakat mutlak',
        optionD: 'Mengambil keputusan sepihak tanpa mendengar masukan bawahan',
        optionE: 'Menghukum anggota yang berbeda pandangan dalam rapat',
        correctOption: 'B',
        explanation:
          'QS. Ali Imran: 159 mengajarkan kelembutan hati, sikap pemaaf, istighfar bersama, bermusyawarah dalam urusan, dan tawakal setelah tekad bulat.',
      },
      {
        stemText:
          'Bentuk penerapan berpikir kritis seorang pelajar muslim saat menerima berita viral di media sosial adalah ...',
        optionA: 'Langsung membagikan tautan berita ke grup kelas agar cepat tahu',
        optionB: 'Melakukan tabayyun dengan memeriksa sumber dan kebenaran informasi terlebih dahulu',
        optionC: 'Menulis komentar emosional sebelum membaca isi berita secara utuh',
        optionD: 'Mempercayai berita hanya karena jumlah tanda suka yang banyak',
        optionE: 'Menyimpan berita hoaks untuk bahan ejekan di sekolah',
        correctOption: 'B',
        explanation:
          'Berpikir kritis dalam Islam selalu disertai prinsip tabayyun (klarifikasi fakta dan sumber) agar tidak terjerumus menyebarkan fitnah atau berita palsu.',
      },
    ],
  },
];
