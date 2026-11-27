import { DEFAULT_SYSTEM_SETTINGS, type PaiWorkspaceData } from '../types/domain';
import { buildStudentGradeSummary } from './gradingEngine';

export function createInitialSeedWorkspace(teacherUid = 'sim_owner_pak_doni'): PaiWorkspaceData {
  const settings = {
    ...DEFAULT_SYSTEM_SETTINGS,
    teacherUid,
  };

  const ayCurrentId = 'ay_2026_2027';
  const ayPrevId = 'ay_2025_2026';
  const semActiveId = 'sem_2026_ganjil';
  const semPrevId = 'sem_2025_genap';

  const academicYears = [
    {
      academicYearId: ayCurrentId,
      teacherUid,
      label: '2026/2027',
      isCurrent: true,
    },
    {
      academicYearId: ayPrevId,
      teacherUid,
      label: '2025/2026',
      isCurrent: false,
    },
  ];

  const semesters = [
    {
      semesterId: semActiveId,
      academicYearId: ayCurrentId,
      academicYearLabel: '2026/2027',
      teacherUid,
      term: 'GANJIL' as const,
      status: 'BERJALAN' as const,
    },
    {
      semesterId: semPrevId,
      academicYearId: ayPrevId,
      academicYearLabel: '2025/2026',
      teacherUid,
      term: 'GENAP' as const,
      status: 'ARSIP' as const,
      closedAtIso: '2026-06-20T09:00:00.000Z',
      filePurgeAfterIso: '2026-07-20T09:00:00.000Z',
    },
  ];

  // Sesuai PRD Bagian 1: Ujicoba gelombang 1 kelas X-E-1 dan XI-F-M2-1 + contoh XII
  const classes = [
    {
      classId: 'cls_xe1',
      academicYearId: ayCurrentId,
      semesterId: semActiveId,
      teacherUid,
      gradeLevel: 'X' as const,
      className: 'X-E-1',
      isActive: true,
      accessOpened: true,
      activeStudentCount: 3,
    },
    {
      classId: 'cls_xifm21',
      academicYearId: ayCurrentId,
      semesterId: semActiveId,
      teacherUid,
      gradeLevel: 'XI' as const,
      className: 'XI-F-M2-1',
      isActive: true,
      accessOpened: true,
      activeStudentCount: 2,
    },
    {
      classId: 'cls_xiif1',
      academicYearId: ayCurrentId,
      semesterId: semActiveId,
      teacherUid,
      gradeLevel: 'XII' as const,
      className: 'XII-F-1',
      isActive: true,
      accessOpened: false,
      activeStudentCount: 0,
    },
  ];

  const students = [
    {
      studentId: 'stu_1001',
      studentUid: 'stu_1001',
      teacherUid,
      nis: '261001',
      nisn: '0091827361',
      fullName: 'Ahmad Fauzan Al-Farisi',
      gender: 'L' as const,
      status: 'AKTIF' as const,
      isActivated: true,
      activeClassId: 'cls_xe1',
      activeClassName: 'X-E-1',
      activeGradeLevel: 'X' as const,
    },
    {
      studentId: 'stu_1002',
      studentUid: 'stu_1002',
      teacherUid,
      nis: '261002',
      nisn: '0091827362',
      fullName: 'Siti Aisyah Rahmawati',
      gender: 'P' as const,
      status: 'AKTIF' as const,
      isActivated: true,
      activeClassId: 'cls_xe1',
      activeClassName: 'X-E-1',
      activeGradeLevel: 'X' as const,
    },
    {
      studentId: 'stu_1003',
      studentUid: '',
      teacherUid,
      nis: '261003',
      nisn: '0091827363',
      fullName: 'Muhammad Rizky Pratama',
      gender: 'L' as const,
      status: 'AKTIF' as const,
      isActivated: false,
      activeClassId: 'cls_xe1',
      activeClassName: 'X-E-1',
      activeGradeLevel: 'X' as const,
    },
    {
      studentId: 'stu_1101',
      studentUid: 'stu_1101',
      teacherUid,
      nis: '251101',
      nisn: '0084519201',
      fullName: 'Nabila Khairunnisa Putri',
      gender: 'P' as const,
      status: 'AKTIF' as const,
      isActivated: true,
      activeClassId: 'cls_xifm21',
      activeClassName: 'XI-F-M2-1',
      activeGradeLevel: 'XI' as const,
    },
    {
      studentId: 'stu_1102',
      studentUid: 'stu_1102',
      teacherUid,
      nis: '251102',
      nisn: '0084519202',
      fullName: 'Dimas Arya Saputra',
      gender: 'L' as const,
      status: 'AKTIF' as const,
      isActivated: true,
      activeClassId: 'cls_xifm21',
      activeClassName: 'XI-F-M2-1',
      activeGradeLevel: 'XI' as const,
    },
  ];

  // Riwayat kelas per tahun ajaran & semester (Super Prompt 5.1 & BR-17)
  const enrollments = [
    ...students.map((s) => ({
      enrollmentId: `${semActiveId}_${s.studentId}`,
      studentId: s.studentId,
      studentUid: s.studentUid || '',
      teacherUid,
      classId: s.activeClassId || 'cls_xe1',
      className: s.activeClassName || 'X-E-1',
      academicYearId: ayCurrentId,
      semesterId: semActiveId,
      gradeLevel: s.activeGradeLevel,
      status: 'ACTIVE' as const,
      startDateIso: '2026-07-15T00:00:00.000Z',
      visibilityToStudent: true,
    })),
    // Contoh riwayat kelas X tahun lalu untuk Nabila (kini kelas XI)
    {
      enrollmentId: `${semPrevId}_stu_1101`,
      studentId: 'stu_1101',
      studentUid: 'stu_1101',
      teacherUid,
      classId: 'cls_prev_xe2',
      className: 'X-E-2 (Arsip 2025/2026)',
      academicYearId: ayPrevId,
      semesterId: semPrevId,
      gradeLevel: 'X' as const,
      status: 'COMPLETED' as const,
      startDateIso: '2025-01-06T00:00:00.000Z',
      endDateIso: '2026-06-20T00:00:00.000Z',
      visibilityToStudent: true,
    },
  ];

  const teachers = [
    {
      teacherId: 'tch_pak_doni',
      uid: teacherUid,
      email: 'donimursyad90@gmail.com',
      fullName: 'Pak Doni (Guru PAI)',
      jabatan: 'Guru Pendidikan Agama Islam',
      subjectName: 'Pendidikan Agama Islam & Budi Pekerti',
      schoolName: 'SMA Negeri',
      isOwner: true,
      status: 'ACTIVE' as const,
    },
  ];

  const teacherPublicProfiles = [
    {
      teacherUid,
      fullName: 'Pak Doni (Guru PAI)',
      jabatan: 'Guru Pendidikan Agama Islam',
      subjectName: 'Pendidikan Agama Islam & Budi Pekerti',
      schoolName: 'SMA Negeri',
    },
  ];

  const chapters = [
    {
      chapterId: 'chp_x_bab1',
      semesterId: semActiveId,
      teacherUid,
      gradeLevel: 'X' as const,
      orderIndex: 1,
      title: 'Bab 1: Meraih Kesuksesan dengan Kompetisi dalam Kebaikan dan Etos Kerja',
      summary: 'Kajian QS. Al-Maidah/5: 48 dan QS. At-Taubah/9: 105 beserta hukum tajwid dan perilaku etos kerja.',
    },
    {
      chapterId: 'chp_x_bab2',
      semesterId: semActiveId,
      teacherUid,
      gradeLevel: 'X' as const,
      orderIndex: 2,
      title: 'Bab 2: Memahami Hakikat dan Mewujudkan Ketauhidan dengan Syu’abul Iman',
      summary: 'Pengertian iman, dimensi hati-lisan-amal, dan cabang-cabang iman dalam kehidupan pelajar.',
    },
    {
      chapterId: 'chp_xi_bab1',
      semesterId: semActiveId,
      teacherUid,
      gradeLevel: 'XI' as const,
      orderIndex: 1,
      title: 'Bab 1: Membiasakan Berpikir Kritis dan Semangat Mencintai IPTEK',
      summary: 'Telaah QS. Ali Imran/3: 190-191 dan hadis tentang ulil albab.',
    },
  ];

  const materials = [
    {
      materialId: 'mat_x_art1',
      semesterId: semActiveId,
      chapterId: 'chp_x_bab1',
      teacherUid,
      gradeLevel: 'X' as const,
      contentMode: 'ARTICLE' as const,
      mediaType: 'ARTIKEL' as const,
      title: 'Kajian Ayat & Hukum Tajwid QS. Al-Maidah Ayat 48',
      sanitizedArticleHtml: `
        <h2>Firman Allah SWT tentang Berlomba dalam Kebaikan</h2>
        <p>Perhatikan potongan ayat mulia berikut beserta penanda warna hukum bacaan tajwidnya:</p>
        <blockquote dir="rtl">
          وَأَ<span class="tajwid-ikhfa">نزَ</span>لْنَا إِلَيْكَ الْكِتَابَ بِالْحَقِّ مُصَدِّ<span class="tajwid-idgham">قًا لِّ</span>مَا بَيْنَ يَدَيْهِ ... فَاسْتَبِقُوا الْخَيْ<span class="tajwid-mad">رَاتِ</span>
        </blockquote>
        <p><strong>Keterangan Warna Tajwid:</strong> Hijau = <em>Ikhfa Haqiqi</em>, Ungu = <em>Idgham Bilaghunnah</em>, Cokelat Emas = <em>Mad Aridh Lissukun</em>.</p>
        <h3>Pesan Pokok bagi Siswa SMA</h3>
        <ul>
          <li>Setiap umat diberikan syariat dan jalan terang; tugas mukmin adalah bersegera melakukan amal terbaik.</li>
          <li>Kompetisi dalam kebaikan dimulai dari kejujuran mengerjakan tugas dan ketepatan waktu ibadah.</li>
        </ul>
      `,
      isPublished: true,
      orderIndex: 1,
    },
    {
      materialId: 'mat_x_vid1',
      semesterId: semActiveId,
      chapterId: 'chp_x_bab1',
      teacherUid,
      gradeLevel: 'X' as const,
      contentMode: 'EMBED_LINK' as const,
      mediaType: 'VIDEO' as const,
      title: 'Video Murottal & Penjelasan Tajwid QS. Al-Maidah: 48',
      externalUrl: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
      isPublished: true,
      orderIndex: 2,
    },
    {
      materialId: 'mat_xi_art1',
      semesterId: semActiveId,
      chapterId: 'chp_xi_bab1',
      teacherUid,
      gradeLevel: 'XI' as const,
      contentMode: 'ARTICLE' as const,
      mediaType: 'ARTIKEL' as const,
      title: 'Karakter Ulil Albab dalam QS. Ali Imran: 190-191',
      sanitizedArticleHtml: `
        <h2>Keseimbangan Dzikir dan Pikir</h2>
        <blockquote dir="rtl">
          إِنَّ فِي خَلْقِ السَّمَاوَاتِ وَالْأَرْضِ وَاخْتِلَافِ اللَّيْلِ وَالنَّهَارِ لَآيَاتٍ لِّأُولِي الْأَلْبَابِ
        </blockquote>
        <p>Ulil Albab senantiasa mengingat Allah saat berdiri, duduk, dan berbaring sembari meneliti keteraturan alam semesta.</p>
      `,
      isPublished: true,
      orderIndex: 1,
    },
  ];

  const assessments = [
    {
      assessmentId: 'ass_tugas_x1',
      semesterId: semActiveId,
      teacherUid,
      gradeLevel: 'X' as const,
      type: 'TUGAS' as const,
      chapterId: 'chp_x_bab1',
      title: 'Tugas 1: Analisis Hukum Tajwid QS. Al-Maidah: 48',
      instructions:
        'Tuliskan 5 hukum bacaan tajwid pada buku catatan, foto dengan jelas (sistem otomatis mengompres foto), lalu unggah berkas atau lampirkan tautan dokumen.',
      acceptsFile: true,
      acceptsLink: true,
      latePenaltyPerDay: 10,
      maxLatePenalty: 50,
      uhMethod: 'NONE' as const,
      durationMinutes: 0,
      shuffleQuestions: false,
      autoRemedialEnabled: false,
      remedialWindowDays: 7,
      isPublished: true,
    },
    {
      assessmentId: 'ass_uh_x1',
      semesterId: semActiveId,
      teacherUid,
      gradeLevel: 'X' as const,
      type: 'UH' as const,
      chapterId: 'chp_x_bab1',
      title: 'Ulangan Harian 1: Kompetisi dalam Kebaikan & Etos Kerja',
      instructions:
        'Pilihlah satu jawaban yang paling tepat! Jawaban tersimpan otomatis di perangkat Anda. Waktu pengerjaan 30 menit.',
      acceptsFile: false,
      acceptsLink: false,
      latePenaltyPerDay: 0,
      maxLatePenalty: 0,
      uhMethod: 'DARING' as const,
      durationMinutes: 30,
      shuffleQuestions: true,
      autoRemedialEnabled: true,
      remedialWindowDays: 7,
      isPublished: true,
    },
    {
      assessmentId: 'ass_lat_x1',
      semesterId: semActiveId,
      teacherUid,
      gradeLevel: 'X' as const,
      type: 'UH' as const,
      chapterId: 'chp_x_bab1',
      title: 'Latihan Soal 1: Fastabiqul Khairat & Tajwid',
      instructions:
        'Latihan soal pilihan ganda untuk menguji pemahaman bab. Hasil latihan disertai pembahasan langsung dan tidak masuk ke nilai rapor.',
      acceptsFile: false,
      acceptsLink: false,
      latePenaltyPerDay: 0,
      maxLatePenalty: 0,
      uhMethod: 'NONE' as const,
      durationMinutes: 0,
      shuffleQuestions: true,
      autoRemedialEnabled: false,
      remedialWindowDays: 7,
      isPublished: true,
    },
    {
      assessmentId: 'ass_tugas_xi1',
      semesterId: semActiveId,
      teacherUid,
      gradeLevel: 'XI' as const,
      type: 'TUGAS' as const,
      chapterId: 'chp_xi_bab1',
      title: 'Tugas 1: Refleksi Berpikir Kritis & Etika IPTEK',
      instructions: 'Susun esai singkat 1 halaman mengenai pemanfaatan teknologi secara bertanggung jawab dalam Islam.',
      acceptsFile: true,
      acceptsLink: true,
      latePenaltyPerDay: 10,
      maxLatePenalty: 50,
      uhMethod: 'NONE' as const,
      durationMinutes: 0,
      shuffleQuestions: false,
      autoRemedialEnabled: false,
      remedialWindowDays: 7,
      isPublished: true,
    },
  ];

  // Tenggat aktif di sekitar Nov 2026
  const deadlines = [
    {
      deadlineId: 'ass_tugas_x1_cls_xe1',
      assessmentId: 'ass_tugas_x1',
      classId: 'cls_xe1',
      semesterId: semActiveId,
      teacherUid,
      dueAtIso: '2026-11-11T16:59:00.000Z', // 23:59 WIB
      scoresPublished: true,
    },
    {
      deadlineId: 'ass_uh_x1_cls_xe1',
      assessmentId: 'ass_uh_x1',
      classId: 'cls_xe1',
      semesterId: semActiveId,
      teacherUid,
      openAtIso: '2026-11-01T00:00:00.000Z',
      dueAtIso: '2026-11-20T16:59:00.000Z',
      scoresPublished: true,
    },
    {
      deadlineId: 'ass_lat_x1_cls_xe1',
      assessmentId: 'ass_lat_x1',
      classId: 'cls_xe1',
      semesterId: semActiveId,
      teacherUid,
      openAtIso: '2026-11-01T00:00:00.000Z',
      dueAtIso: '2026-11-20T16:59:00.000Z',
      scoresPublished: true,
    },
    {
      deadlineId: 'ass_tugas_xi1_cls_xifm21',
      assessmentId: 'ass_tugas_xi1',
      classId: 'cls_xifm21',
      semesterId: semActiveId,
      teacherUid,
      dueAtIso: '2026-11-14T16:59:00.000Z',
      scoresPublished: true,
    },
  ];

  const uhQuestions = [
    {
      questionId: 'q_uh1_1',
      assessmentId: 'ass_uh_x1',
      teacherUid,
      packetType: 'UTAMA' as const,
      orderIndex: 1,
      stemText: 'Makna kalimat فَاسْتَبِقُوا الْخَيْرَاتِ dalam QS. Al-Maidah ayat 48 adalah ....',
      optionA: 'Berlomba-lombalah kamu dalam berbuat kebaikan',
      optionB: 'Bersabarlah menghadapi ujian kehidupan',
      optionC: 'Tegakkanlah keadilan di tengah masyarakat',
      optionD: 'Peliharalah amanah yang diberikan kepadamu',
      optionE: 'Jauhilah prasangka buruk kepada sesama',
    },
    {
      questionId: 'q_uh1_2',
      assessmentId: 'ass_uh_x1',
      teacherUid,
      packetType: 'UTAMA' as const,
      orderIndex: 2,
      stemText: 'Hukum bacaan nun sukun bertemu huruf ز pada lafaz وَأَنزَلْنَا adalah ....',
      optionA: 'Izhar Halqi',
      optionB: 'Ikhfa Haqiqi',
      optionC: 'Idgham Bighunnah',
      optionD: 'Iqlab',
      optionE: 'Idgham Mimi',
    },
    {
      questionId: 'q_uh1_3',
      assessmentId: 'ass_uh_x1',
      teacherUid,
      packetType: 'UTAMA' as const,
      orderIndex: 3,
      stemText: 'Menurut QS. At-Taubah ayat 105, hasil pekerjaan seorang mukmin akan dilihat oleh ....',
      optionA: 'Allah SWT, Rasul-Nya, dan orang-orang mukmin',
      optionB: 'Para pemimpin negeri semata',
      optionC: 'Keluarga terdekat saja',
      optionD: 'Rekan sejawat di tempat kerja',
      optionE: 'Seluruh penduduk bumi tanpa kecuali',
    },
    {
      questionId: 'q_lat_1',
      assessmentId: 'ass_lat_x1',
      teacherUid,
      packetType: 'LATIHAN' as const,
      orderIndex: 1,
      stemText: 'Manakah di bawah ini yang termasuk contoh perilaku fastabiqul khairat di sekolah?',
      optionA: 'Mengumpulkan tugas tepat waktu dengan hasil karya sendiri',
      optionB: 'Menyalin tugas teman agar cepat selesai',
      optionC: 'Menunda pekerjaan hingga melewati batas waktu',
      optionD: 'Membanggakan nilai di hadapan teman yang kesulitan',
    },
  ];

  const uhAnswerKeys = [
    {
      questionId: 'q_uh1_1',
      assessmentId: 'ass_uh_x1',
      teacherUid,
      correctOption: 'A' as const,
      explanation: 'Fastabiqul khairat secara bahasa dan istilah berarti berlomba-lomba dalam kebaikan.',
    },
    {
      questionId: 'q_uh1_2',
      assessmentId: 'ass_uh_x1',
      teacherUid,
      correctOption: 'B' as const,
      explanation: 'Nun sukun bertemu huruf Zai (ز) dibaca samar disertai dengung (Ikhfa Haqiqi).',
    },
    {
      questionId: 'q_uh1_3',
      assessmentId: 'ass_uh_x1',
      teacherUid,
      correctOption: 'A' as const,
      explanation: 'QS. At-Taubah: 105 menegaskan فَسَيَرَى اللَّهُ عَمَلَكُمْ وَرَسُولُهُ وَالْمُؤْمِنُونَ.',
    },
    {
      questionId: 'q_lat_1',
      assessmentId: 'ass_lat_x1',
      teacherUid,
      correctOption: 'A' as const,
      explanation: 'Kejujuran dan ketepatan waktu merupakan wujud nyata fastabiqul khairat seorang pelajar.',
    },
  ];

  const submissions = [
    {
      submissionId: 'ass_tugas_x1_stu_1001',
      assessmentId: 'ass_tugas_x1',
      semesterId: semActiveId,
      classId: 'cls_xe1',
      studentId: 'stu_1001',
      studentUid: 'stu_1001',
      teacherUid,
      submittedLink: 'https://docs.google.com/document/d/contoh-analisis-tajwid-ahmad',
      studentNote: 'Alhamdulillah sudah lengkap 5 hukum bacaan, Pak.',
      submittedAtIso: '2026-11-03T10:15:00.000Z',
      isLate: false,
      daysLate: 0,
      penaltyPercent: 0,
      penaltyWaivedByTeacher: false,
      reuploadCount: 0,
      revisionRequested: false,
      isPinnedPortfolio: true,
      lastRequestId: 'req_seed_1',
    },
    {
      submissionId: 'ass_tugas_x1_stu_1002',
      assessmentId: 'ass_tugas_x1',
      semesterId: semActiveId,
      classId: 'cls_xe1',
      studentId: 'stu_1002',
      studentUid: 'stu_1002',
      teacherUid,
      submittedLink: 'https://docs.google.com/document/d/contoh-analisis-tajwid-aisyah',
      studentNote: 'Berikut tugas analisis tajwid saya, Pak.',
      submittedAtIso: '2026-11-03T12:30:00.000Z',
      isLate: false,
      daysLate: 0,
      penaltyPercent: 0,
      penaltyWaivedByTeacher: false,
      reuploadCount: 0,
      revisionRequested: false,
      isPinnedPortfolio: false,
      lastRequestId: 'req_seed_2',
    },
  ];

  const scores = [
    {
      scoreId: 'ass_tugas_x1_stu_1001',
      assessmentId: 'ass_tugas_x1',
      assessmentType: 'TUGAS' as const,
      semesterId: semActiveId,
      classId: 'cls_xe1',
      studentId: 'stu_1001',
      studentUid: 'stu_1001',
      teacherUid,
      rawScore: 92,
      penaltyAppliedPercent: 0,
      originalScore: 92,
      effectiveScore: 92,
      teacherComment: 'Analisis tajwid sangat teliti dan tulisan Arab rapi. Pertahankan!',
      isPublishedToStudent: true,
    },
    {
      scoreId: 'ass_uh_x1_stu_1001',
      assessmentId: 'ass_uh_x1',
      assessmentType: 'UH' as const,
      semesterId: semActiveId,
      classId: 'cls_xe1',
      studentId: 'stu_1001',
      studentUid: 'stu_1001',
      teacherUid,
      rawScore: 88,
      penaltyAppliedPercent: 0,
      originalScore: 88,
      effectiveScore: 88,
      teacherComment: 'Pemahaman materi Bab 1 sangat baik.',
      isPublishedToStudent: true,
    },
    // Skenario Siti Aisyah: UH asli 68 (< KKM 75) sehingga berhak Remedial Otomatis (BR-10, BR-26)
    {
      scoreId: 'ass_tugas_x1_stu_1002',
      assessmentId: 'ass_tugas_x1',
      assessmentType: 'TUGAS' as const,
      semesterId: semActiveId,
      classId: 'cls_xe1',
      studentId: 'stu_1002',
      studentUid: 'stu_1002',
      teacherUid,
      rawScore: 85,
      penaltyAppliedPercent: 0,
      originalScore: 85,
      effectiveScore: 85,
      teacherComment: 'Sudah baik, perhatikan perbedaan Ikhfa dan Izhar.',
      isPublishedToStudent: true,
    },
    {
      scoreId: 'ass_uh_x1_stu_1002',
      assessmentId: 'ass_uh_x1',
      assessmentType: 'UH' as const,
      semesterId: semActiveId,
      classId: 'cls_xe1',
      studentId: 'stu_1002',
      studentUid: 'stu_1002',
      teacherUid,
      rawScore: 68,
      penaltyAppliedPercent: 0,
      originalScore: 68,
      effectiveScore: 68,
      teacherComment: 'Silakan ikuti Remedial Daring agar nilai efektif mencapai KKM 75.',
      isPublishedToStudent: true,
    },
    // Nilai Arsip Semester Lalu untuk Nabila (BR-17, BR-35)
    {
      scoreId: 'prev_pas_stu_1101',
      assessmentId: 'prev_pas',
      assessmentType: 'PAS' as const,
      semesterId: semPrevId,
      classId: 'cls_prev_xe2',
      studentId: 'stu_1101',
      studentUid: 'stu_1101',
      teacherUid,
      rawScore: 89,
      penaltyAppliedPercent: 0,
      originalScore: 89,
      effectiveScore: 89,
      teacherComment: 'Tuntas sangat baik pada Semester Genap Kelas X.',
      isPublishedToStudent: true,
    },
  ];

  const gradeSummaries = students.map((stu) =>
    buildStudentGradeSummary({
      semesterId: semActiveId,
      classId: stu.activeClassId || 'cls_xe1',
      gradeLevel: stu.activeGradeLevel,
      studentId: stu.studentId,
      studentUid: stu.studentUid,
      teacherUid,
      settings,
      publishedAssessments: assessments,
      studentScores: scores.filter(
        (sc) => sc.semesterId === semActiveId && sc.studentId === stu.studentId
      ),
    })
  );

  const schedules = [
    {
      scheduleId: 'sch_xe1',
      classId: 'cls_xe1',
      semesterId: semActiveId,
      teacherUid,
      dayOfWeek: 1, // Senin
      startTime: '07:30',
      endTime: '09:45',
    },
    {
      scheduleId: 'sch_xifm21',
      classId: 'cls_xifm21',
      semesterId: semActiveId,
      teacherUid,
      dayOfWeek: 3, // Rabu
      startTime: '10:00',
      endTime: '12:15',
    },
  ];

  const auditLogs = [
    {
      logId: 'log_init_1',
      teacherUid,
      actorUid: teacherUid,
      actorName: 'Pak Doni (Guru PAI)',
      action: 'SYSTEM_BOOTSTRAP',
      entityType: 'SEMESTER',
      entityId: semActiveId,
      summary: 'Menyiapkan Tahun Ajaran 2026/2027 Semester Ganjil dan kelas gelombang 1 (X-E-1 & XI-F-M2-1).',
      traceId: 'trc_seed_001',
      createdAtIso: '2026-11-04T01:00:00.000Z',
    },
  ];

  const seasonalPrograms = [
    {
      programId: 'prog_ramadhan_1448',
      teacherUid,
      semesterId: semActiveId,
      presetType: 'RAMADHAN' as const,
      title: 'Kegiatan Ramadhan 1448 H',
      subtitle: 'Jurnal ibadah harian & laporan pembinaan karakter Ramadhan.',
      startDate: '2026-11-01',
      endDate: '2026-11-30',
      targetGrades: ['X' as const, 'XI' as const, 'XII' as const],
      isVisibleToStudents: true,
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
  ];

  const seasonalJournals = [
    {
      entryId: 'prog_ramadhan_1448_stu_1001_2026-11-20',
      programId: 'prog_ramadhan_1448',
      teacherUid,
      semesterId: semActiveId,
      classId: 'cls_xe1',
      className: 'X-E-1',
      studentId: 'stu_1001',
      studentUid: 'stu_1001',
      studentName: 'Ahmad Fauzan Al-Farisi',
      dateKey: '2026-11-20',
      completedChecks: [
        'Shalat Fardhu 5 Waktu',
        'Puasa Ramadhan Penuh',
        'Shalat Tarawih & Witir',
        "Tadarus Al-Qur'an",
      ],
      quranReadingNote: 'QS. Al-Baqarah ayat 1–20',
      reflectionNote: 'Alhamdulillah dapat menjaga shalat berjamaah dan membaca 1 ruku setelah Subuh.',
      submittedAtIso: '2026-11-20T14:30:00.000Z',
    },
  ];

  const seasonalReports = [
    {
      reportId: 'rep_prog_ramadhan_1448_stu_1001_0',
      programId: 'prog_ramadhan_1448',
      promptTitle: 'Laporan Ringkasan Kultum / Ceramah',
      teacherUid,
      semesterId: semActiveId,
      classId: 'cls_xe1',
      className: 'X-E-1',
      studentId: 'stu_1001',
      studentUid: 'stu_1001',
      studentName: 'Ahmad Fauzan Al-Farisi',
      summaryText: 'Tema kultum ba’da Isya: Menjaga lisan dan adab bermedia sosial selama bulan Ramadhan.',
      reviewStatus: 'DITERIMA' as const,
      teacherNote: 'Ringkasan jelas dan inspiratif, pertahankan konsistensinya.',
      submittedAtIso: '2026-11-20T15:00:00.000Z',
    },
  ];

  const attendanceSessions = [
    {
      sessionId: `att_${semActiveId}_cls_xe1_2026-11-18`,
      teacherUid,
      semesterId: semActiveId,
      classId: 'cls_xe1',
      className: 'X-E-1',
      dateKey: '2026-11-18',
      meetingNumber: 1,
      topicTitle: 'Kajian QS. Al-Maidah Ayat 48 & Hukum Tajwid Ikhfa Haqiqi',
      teachingNote: 'Siswa antusias berdiskusi dan praktik membaca ayat per kelompok.',
      presentCount: 2,
      sickCount: 0,
      excusedCount: 0,
      absentCount: 0,
      totalStudents: 2,
      recordedAtIso: '2026-11-18T08:15:00.000Z',
    },
  ];

  const attendanceEntries = [
    {
      entryId: `atte_att_${semActiveId}_cls_xe1_2026-11-18_stu_1001`,
      sessionId: `att_${semActiveId}_cls_xe1_2026-11-18`,
      teacherUid,
      semesterId: semActiveId,
      classId: 'cls_xe1',
      className: 'X-E-1',
      studentId: 'stu_1001',
      studentUid: 'stu_1001',
      studentName: 'Ahmad Fauzan Al-Farisi',
      dateKey: '2026-11-18',
      topicTitle: 'Kajian QS. Al-Maidah Ayat 48 & Hukum Tajwid Ikhfa Haqiqi',
      status: 'HADIR' as const,
      recordedAtIso: '2026-11-18T08:15:00.000Z',
    },
    {
      entryId: `atte_att_${semActiveId}_cls_xe1_2026-11-18_stu_1002`,
      sessionId: `att_${semActiveId}_cls_xe1_2026-11-18`,
      teacherUid,
      semesterId: semActiveId,
      classId: 'cls_xe1',
      className: 'X-E-1',
      studentId: 'stu_1002',
      studentUid: 'stu_1002',
      studentName: 'Aisyah Putri Azzahra',
      dateKey: '2026-11-18',
      topicTitle: 'Kajian QS. Al-Maidah Ayat 48 & Hukum Tajwid Ikhfa Haqiqi',
      status: 'HADIR' as const,
      recordedAtIso: '2026-11-18T08:15:00.000Z',
    },
  ];

  const tahfidzTargets = [
    {
      targetId: 'thf_x_almaidah_48',
      teacherUid,
      semesterId: semActiveId,
      menuTitle: "Setoran Hafalan Qur'an",
      surahTitle: 'Q.S. Al-Maidah: 48 (Kompetisi dalam Kebaikan)',
      ayatRange: 'Ayat 48',
      arabicExcerpt:
        'وَأَنزَلْنَا إِلَيْكَ الْكِتَابَ بِالْحَقِّ مُصَدِّقًا لِّمَا بَيْنَ يَدَيْهِ مِنَ الْكِتَابِ وَمُهَيْمِنًا عَلَيْهِ',
      instructions:
        'Hafalkan potongan ayat beserta hukum bacaan tajwidnya. Setor langsung saat jam pelajaran atau rekam video maksimal 5 menit.',
      targetGrades: ['X' as const],
      isVisibleToStudents: true,
      allowFaceToFace: true,
      allowVideoRecord: true,
      maxDurationSec: 300,
      orderIndex: 1,
    },
    {
      targetId: 'thf_xi_yunus_40',
      teacherUid,
      semesterId: semActiveId,
      menuTitle: "Setoran Hafalan Qur'an",
      surahTitle: 'Q.S. Yunus: 40–41 (Toleransi & Menghargai Perbedaan)',
      ayatRange: 'Ayat 40–41',
      arabicExcerpt: 'وَمِنْهُم مَّن يُؤْمِنُ بِهِ وَمِنْهُم مَّن لَّا يُؤْمِنُ بِهِ',
      instructions:
        'Perhatikan panjang-pendek mad dan dengung ghunnah saat membaca.',
      targetGrades: ['XI' as const],
      isVisibleToStudents: true,
      allowFaceToFace: true,
      allowVideoRecord: true,
      maxDurationSec: 300,
      orderIndex: 2,
    },
  ];

  const tahfidzSubmissions = [
    {
      submissionId: 'thf_x_almaidah_48_stu_1001',
      targetId: 'thf_x_almaidah_48',
      surahTitle: 'Q.S. Al-Maidah: 48 (Kompetisi dalam Kebaikan)',
      teacherUid,
      semesterId: semActiveId,
      classId: 'cls_xe1',
      className: 'X-E-1',
      gradeLevel: 'X' as const,
      studentId: 'stu_1001',
      studentUid: 'stu_1001',
      studentName: 'Ahmad Zaki Al-Ghifari',
      method: 'TATAP_MUKA' as const,
      status: 'LANCAR' as const,
      score: 92,
      isScorePublished: true,
      teacherFeedback: 'Makhraj dan panjang mad sudah baik, pertahankan.',
      submittedAtIso: '2026-11-18T08:30:00.000Z',
      reviewedAtIso: '2026-11-18T08:35:00.000Z',
    },
  ];

  return {
    settings,
    academicYears,
    semesters,
    activeSemesterId: semActiveId,
    classes,
    students,
    enrollments,
    teachers,
    teacherPublicProfiles,
    chapters,
    materials,
    assessments,
    deadlines,
    taskGroups: [],
    submissions,
    files: [],
    scores,
    uhQuestions,
    uhAnswerKeys,
    uhAttempts: [],
    practiceAttempts: [],
    gradeSummaries,
    reportGrades: [],
    reportTeacherNotes: [],
    schedules,
    trashItems: [],
    auditLogs,
    archives: [],
    seasonalPrograms,
    seasonalJournals,
    seasonalReports,
    attendanceSessions,
    attendanceEntries,
    tahfidzTargets,
    tahfidzSubmissions,
  };
}
