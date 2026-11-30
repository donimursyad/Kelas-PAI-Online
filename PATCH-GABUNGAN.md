# Patch gabungan Kelas PAI Online (v3)

Timpa berkas-berkas berikut ke folder proyek dengan path yang sama, lalu deploy ulang.
Vercel menjalankan `npm run build`, yang membuat ulang server.js dari server.ts.

1. server.ts: penyebut nilai memakai jumlah soal resmi paket dari database. 38 benar dari 40 tidak lagi 100.
2. src/components/cbt/CbtExamListPage.tsx: latihan yang sedang dikerjakan tidak bisa dilanjutkan setelah tenggat (kelas X dan XI).
3. src/components/ChatWorkspace.tsx: kolom menulis chat tidak terpotong di laptop.
4. src/lib/driveUploadClient.ts dan src/components/SharedUI.tsx: foto profil tersimpan lokal sehingga langsung tampil saat dibuka.
5. src/components/TeacherModules.tsx: toggle Hubungkan Drive memakai status terakhir dan menunggu status terbaru ("Memeriksa...").
6. src/components/SharedUI.tsx: tombol "Pasang Aplikasi ke HP" disembunyikan (SHOW_PWA_INSTALL_BUTTON = false). Toast diturunkan ke z-45 agar tidak menutupi notifikasi.
7. src/components/cbt/CbtQuestionPage.tsx, CbtQuestionNavPanel.tsx, CbtModule.tsx: di halaman soal CBT siswa, judul dan tombol navigasi tetap di tempat; hanya area soal dan pilihan jawaban yang digulir. Daftar soal dibuka sebagai pop-up dari tombol "Daftar Soal".
   - Tinggi area ujian memakai calc(100dvh-10rem). Sesuaikan jika jarak header aplikasi berbeda.
8. src/components/TeacherModules.tsx: tombol Simpan Pengaturan, Simpan Perubahan, Publikasikan Nilai Kelas, dan Simpan Pengaturan Akademik menampilkan status "Menyimpan..." / "Memproses..." dan meminta konfirmasi sebelum berjalan. Tombol tidak dikunci.

Catatan:
- Nilai lama yang keliru tidak berubah otomatis. Perlu dihitung ulang per siswa.
- Detail pengerjaan di tampilan guru masih membaca jawaban draf, belum jawaban final.
- Belum diuji di perangkat. Mohon dicek terutama halaman CBT di HP dan laptop.
