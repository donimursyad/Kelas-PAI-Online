# Patch gabungan Kelas PAI Online (v4)

Timpa berkas-berkas berikut ke folder proyek dengan path yang sama, lalu deploy ulang.
Vercel menjalankan `npm run build`, yang membuat ulang server.js dari server.ts.

Perubahan dibanding v3:
- Panel Nomor Soal kembali ke posisi semula (kartu dengan tombol Buka/Tutup).
  - Di laptop: daftar nomor tampil di kartu seperti biasa.
  - Di HP: tombol Buka menampilkan daftar nomor sebagai pop-up di tengah layar.
  - Kotak nomor dibuat lebih kecil (40 px) agar lebih banyak nomor muat.
- Tombol Sebelumnya, Ragu-ragu, dan Berikutnya menjadi ikon dengan tinggi dan gaya yang sama dengan tombol Kumpulkan.
- Tombol Daftar Soal di bar bawah dihapus, karena sudah ada di kartu Panel Nomor Soal.
- Perbaikan crash "Cannot read properties of null (reading 'driveAccountEmail')" di menu Pengaturan & Drive.

Isi lengkap (tetap berlaku dari v3):
1. server.ts: penyebut nilai memakai jumlah soal resmi paket.
2. CbtExamListPage.tsx: latihan yang sedang dikerjakan tidak bisa dilanjutkan setelah tenggat.
3. ChatWorkspace.tsx: kolom menulis chat tidak terpotong di laptop.
4. driveUploadClient.ts dan SharedUI.tsx: foto profil tersimpan lokal sehingga langsung tampil.
5. TeacherModules.tsx: toggle Drive memakai status terakhir dan menunggu status terbaru.
6. SharedUI.tsx: tombol Pasang Aplikasi ke HP disembunyikan; toast di bawah modal.
7. CbtQuestionPage.tsx, CbtQuestionNavPanel.tsx, CbtModule.tsx: judul dan bar navigasi tetap; hanya soal dan pilihan yang digulir.
8. TeacherModules.tsx: konfirmasi dan indikator "Menyimpan..." pada simpan tenggat, publikasi nilai, dan simpan pengaturan akademik (tidak dikunci).

Catatan:
- Nilai lama yang keliru tidak berubah otomatis. Perlu dihitung ulang per siswa.
- Belum diuji di perangkat. Mohon dicek di HP dan laptop, terutama halaman CBT.
