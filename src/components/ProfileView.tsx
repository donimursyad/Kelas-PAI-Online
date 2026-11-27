import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Pencil,
  Phone,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { compressImageIfNeeded } from '../lib/gradingEngine';
import { uploadFileToBackendOrDrive } from '../lib/driveUploadClient';
import type {
  ActiveSession,
  ClassEnrollmentRecord,
  SchoolClassRecord,
  StoredFileRecord,
  StudentRecord,
  TeacherPublicProfileRecord,
  TeacherRecord,
} from '../types/domain';
import { PageHeader, ProtectedAvatar } from './SharedUI';

export interface TeacherProfileSaveInput {
  fullName: string;
  gender?: 'L' | 'P';
  photoFileId?: string;
  nip?: string;
  jabatan?: string;
  subjectName?: string;
  schoolName?: string;
  extraDuties?: string;
  contactPhone?: string;
}

function buildWhatsAppHref(rawPhone?: string): string | null {
  if (!rawPhone) return null;
  const digits = rawPhone.replace(/\D/g, '');
  if (digits.length < 8) return null;
  let normalized = digits;
  if (normalized.startsWith('0')) {
    normalized = `62${normalized.slice(1)}`;
  } else if (normalized.startsWith('8')) {
    normalized = `62${normalized}`;
  }
  return `https://wa.me/${normalized}`;
}

function WhatsAppIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M12.031 2c-5.516 0-9.969 4.453-9.969 9.969 0 1.766.469 3.484 1.344 5l-1.406 5.156 5.281-1.375c1.469.797 3.109 1.219 4.75 1.219 5.516 0 9.969-4.453 9.969-9.969S17.547 2 12.031 2zm5.813 14.125c-.25.703-1.438 1.344-2 1.422-.531.078-1.203.109-1.938-.125-.453-.141-1.031-.328-1.766-.656-3.094-1.344-5.109-4.469-5.266-4.672-.156-.203-1.266-1.688-1.266-3.219s.797-2.281 1.078-2.594c.281-.313.609-.391.813-.391.203 0 .406 0 .594.016.188.016.438-.078.688.531.25.609.859 2.094.938 2.25.078.156.125.344.016.547-.109.203-.156.328-.313.5-.156.172-.328.391-.469.531-.156.156-.328.328-.141.656.188.328.828 1.375 1.781 2.219 1.219 1.094 2.25 1.438 2.578 1.594.328.156.516.141.703-.078.188-.219.813-.953 1.031-1.281.219-.328.438-.266.734-.156.297.109 1.891.891 2.219 1.047.328.156.547.234.625.375.078.141.078.797-.172 1.5z" />
    </svg>
  );
}

export function TeacherProfileView({
  session,
  teacher,
  activeClasses,
  students,
  onSaveProfile,
  onSyncGoogleName,
  onNotify,
  onNavigateToClasses,
}: {
  session: ActiveSession;
  teacher?: TeacherRecord;
  activeClasses: SchoolClassRecord[];
  students: StudentRecord[];
  onSaveProfile: (
    profile: TeacherProfileSaveInput,
    uploadedFile?: StoredFileRecord
  ) => Promise<void>;
  onSyncGoogleName?: () => Promise<string | null>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
  onNavigateToClasses?: () => void;
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [fullName, setFullName] = useState(teacher?.fullName || session.displayName || '');
  const [gender, setGender] = useState<'L' | 'P' | ''>(teacher?.gender || '');
  const [nip, setNip] = useState(teacher?.nip || '');
  const [jabatan, setJabatan] = useState(teacher?.jabatan || 'Guru Pendidikan Agama Islam');
  const [subjectName, setSubjectName] = useState(
    teacher?.subjectName || 'Pendidikan Agama Islam & Budi Pekerti'
  );
  const [schoolName, setSchoolName] = useState(teacher?.schoolName || '');
  const [extraDuties, setExtraDuties] = useState(teacher?.extraDuties || '');
  const [contactPhone, setContactPhone] = useState(teacher?.contactPhone || '');
  const [photoFileId, setPhotoFileId] = useState(teacher?.photoFileId || '');
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [syncingGoogle, setSyncingGoogle] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const resetDraftFromTeacher = () => {
    setFullName(teacher?.fullName || session.displayName || '');
    setGender(teacher?.gender || '');
    setNip(teacher?.nip || '');
    setJabatan(teacher?.jabatan || 'Guru Pendidikan Agama Islam');
    setSubjectName(teacher?.subjectName || 'Pendidikan Agama Islam & Budi Pekerti');
    setSchoolName(teacher?.schoolName || '');
    setExtraDuties(teacher?.extraDuties || '');
    setContactPhone(teacher?.contactPhone || '');
    setPhotoFileId(teacher?.photoFileId || '');
  };

  useEffect(() => {
    resetDraftFromTeacher();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teacher, session.displayName]);

  const handlePhotoFileSelected = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      onNotify('error', 'Pilih file foto berformat JPG, PNG, atau WEBP.');
      return;
    }
    setUploadingPhoto(true);
    try {
      const readyFile = await compressImageIfNeeded(file);
      if (readyFile.size > 5 * 1024 * 1024) {
        onNotify('error', 'Ukuran foto profil setelah kompresi maksimal 5 MB.');
        return;
      }

      if (session.isSimulation) {
        onNotify('info', 'Mode simulasi: pengunggahan foto ke Google Drive hanya aktif pada akun asli.');
        return;
      }

      const requestId = `req_prof_t_${session.uid}_${Date.now()}`;
      const uploaded = await uploadFileToBackendOrDrive({
        file: readyFile,
        category: 'PROFILE_PHOTO',
        semesterId: 'profile_permanent',
        uploadedByUid: session.uid,
        isPinned: true,
        requestId,
      });

      const nextPhotoId = uploaded.fileId;
      const uploadedStored: StoredFileRecord = {
        fileId: uploaded.fileId,
        driveFileId: uploaded.driveFileId,
        teacherUid: session.uid,
        semesterId: 'profile_permanent',
        category: 'PROFILE_PHOTO',
        retentionPolicy: 'PERMANENT',
        isPinned: true,
        originalName: uploaded.originalName,
        mimeType: uploaded.mimeType,
        sizeBytes: uploaded.sizeBytes,
        status: 'ACTIVE',
      };

      const cleanFullName = fullName.trim() || teacher?.fullName || session.displayName || 'Guru PAI';
      await onSaveProfile(
        {
          fullName: cleanFullName,
          ...(gender ? { gender } : {}),
          photoFileId: nextPhotoId,
          nip,
          jabatan,
          subjectName,
          schoolName,
          extraDuties,
          contactPhone,
        },
        uploadedStored
      );
      setPhotoFileId(nextPhotoId);
      onNotify('success', 'Foto profil guru berhasil diperbarui.');
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Gagal mengunggah foto profil. Silakan coba lagi.'
      );
    } finally {
      setUploadingPhoto(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleRemovePhoto = async () => {
    setSaving(true);
    try {
      const cleanFullName = fullName.trim() || teacher?.fullName || session.displayName || 'Guru PAI';
      await onSaveProfile({
        fullName: cleanFullName,
        ...(gender ? { gender } : {}),
        photoFileId: '',
        nip,
        jabatan,
        subjectName,
        schoolName,
        extraDuties,
        contactPhone,
      });
      setPhotoFileId('');
      onNotify('info', 'Foto profil dihapus, tampilan kembali menggunakan inisial.');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = fullName.trim().slice(0, 120);
    if (!cleanName) {
      onNotify('error', 'Nama lengkap dan gelar tidak boleh kosong.');
      return;
    }
    setSaving(true);
    try {
      await onSaveProfile({
        fullName: cleanName,
        ...(gender ? { gender } : {}),
        photoFileId,
        nip: nip.trim(),
        jabatan: jabatan.trim(),
        subjectName: subjectName.trim(),
        schoolName: schoolName.trim(),
        extraDuties: extraDuties.trim(),
        contactPhone: contactPhone.trim().slice(0, 32),
      });
      setIsEditing(false);
    } finally {
      setSaving(false);
    }
  };

  const waHref = buildWhatsAppHref(contactPhone);

  return (
    <div className="space-y-6">
      <PageHeader
        kicker={session.role === 'OWNER' ? 'IDENTITAS PEMILIK & GURU PAI' : 'IDENTITAS GURU PAI'}
        title="Profil Guru"
        subtitle="Ringkasan identitas resmi dan kontak guru pengampu di Kelas PAI Digital."
      />

      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handlePhotoFileSelected(f);
        }}
      />

      {/* Kartu Tunggal Profil Guru (Mode Tampil vs Mode Edit) */}
      <div className="clay-card mx-auto max-w-3xl p-5 sm:p-7">
        {/* Bagian Kepala Kartu: Avatar + Nama + Tombol Edit */}
        <div className="flex flex-col gap-4 border-b border-[#14274e]/10 pb-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col items-center gap-4 text-center sm:flex-row sm:text-left">
            <div className="relative shrink-0">
              <ProtectedAvatar
                fileId={photoFileId}
                name={fullName || session.displayName}
                sizeClass="h-24 w-24"
                textSizeClass="text-2xl"
                roundedClass="rounded-3xl"
              />
              {uploadingPhoto && (
                <div className="absolute inset-0 flex items-center justify-center rounded-3xl bg-[#14274e]/60 text-[11px] font-bold text-white backdrop-blur-xs">
                  Mengunggah...
                </div>
              )}
            </div>

            <div className="min-w-0">
              <p className="inline-flex items-center gap-1.5 text-[11px] font-extrabold tracking-wide text-[#047857] uppercase">
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>{session.role === 'OWNER' ? 'Pemilik / Admin & Guru PAI' : 'Guru PAI'}</span>
              </p>
              <h2 className="mt-1 text-lg font-extrabold text-[#14274e] sm:text-xl">
                {fullName || session.displayName}
              </h2>
              <p className="mt-0.5 text-xs font-bold text-[#047857]">
                {jabatan || 'Guru Pendidikan Agama Islam'}
              </p>
              {session.email && (
                <p className="mt-1 truncate font-mono text-[11px] text-[#14274e]/60">
                  {session.email}
                </p>
              )}
            </div>
          </div>

          <div className="flex shrink-0 justify-center sm:justify-end">
            {!isEditing ? (
              <button
                type="button"
                onClick={() => setIsEditing(true)}
                className="clay-btn-navy inline-flex min-h-[42px] items-center gap-2 rounded-2xl px-5 text-xs font-extrabold"
              >
                <Pencil className="h-3.5 w-3.5" />
                <span>Edit Profil</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={saving || uploadingPhoto}
                onClick={() => {
                  resetDraftFromTeacher();
                  setIsEditing(false);
                }}
                className="clay-btn-soft inline-flex min-h-[42px] items-center gap-1.5 rounded-2xl px-4 text-xs font-bold disabled:opacity-50"
              >
                <X className="h-4 w-4" />
                <span>Batal Edit</span>
              </button>
            )}
          </div>
        </div>

        {!isEditing ? (
          /* Mode Kartu Ringkas */
          <div className="mt-5 space-y-5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="clay-inset p-3.5">
                <p className="text-[11px] font-semibold text-[#14274e]/65">NIP / NUPTK</p>
                <p className="mt-0.5 font-mono text-sm font-extrabold text-[#14274e] tabular-nums">
                  {nip || 'Belum diisi'}
                </p>
              </div>

              <div className="clay-inset p-3.5">
                <p className="text-[11px] font-semibold text-[#14274e]/65">Jenis Kelamin</p>
                <p className="mt-0.5 text-sm font-extrabold text-[#14274e]">
                  {gender === 'P' ? 'Perempuan' : gender === 'L' ? 'Laki-laki' : 'Otomatis dari nama'}
                </p>
              </div>

              <div className="clay-inset p-3.5">
                <p className="text-[11px] font-semibold text-[#14274e]/65">Jabatan</p>
                <p className="mt-0.5 text-sm font-extrabold text-[#14274e]">
                  {jabatan || 'Belum diisi'}
                </p>
              </div>

              <div className="clay-inset p-3.5">
                <p className="text-[11px] font-semibold text-[#14274e]/65">Mata Pelajaran</p>
                <p className="mt-0.5 text-sm font-extrabold text-[#14274e]">
                  {subjectName || 'Belum diisi'}
                </p>
              </div>

              <div className="clay-inset p-3.5 sm:col-span-2">
                <p className="text-[11px] font-semibold text-[#14274e]/65">Nama Sekolah</p>
                <p className="mt-0.5 text-sm font-extrabold text-[#14274e]">
                  {schoolName || 'Belum diisi'}
                </p>
              </div>

              <div className="clay-inset p-3.5 sm:col-span-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-semibold text-[#14274e]/65">
                      Kontak (No. HP / WhatsApp)
                    </p>
                    <p className="mt-0.5 font-mono text-sm font-extrabold text-[#14274e] tabular-nums">
                      {contactPhone || 'Belum diisi'}
                    </p>
                  </div>
                  {waHref && (
                    <a
                      href={waHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[#059669]/12 px-3.5 text-xs font-extrabold text-[#047857] transition-colors hover:bg-[#059669]/20"
                    >
                      <WhatsAppIcon className="h-4 w-4 text-[#25D366]" />
                      <span>Uji Tautan WhatsApp</span>
                    </a>
                  )}
                </div>
              </div>

              <div className="clay-inset p-3.5 sm:col-span-2">
                <p className="text-[11px] font-semibold text-[#14274e]/65">Tugas Tambahan</p>
                <p className="mt-0.5 text-sm font-semibold text-[#14274e]">
                  {extraDuties || 'Belum ada tugas tambahan'}
                </p>
              </div>
            </div>

            <div className="clay-inset p-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-extrabold text-[#14274e]">
                  Kelas yang Diampu (Semester Aktif)
                </h3>
                {onNavigateToClasses && (
                  <button
                    type="button"
                    onClick={onNavigateToClasses}
                    className="text-xs font-extrabold text-[#047857] hover:underline"
                  >
                    Kelola Kelas
                  </button>
                )}
              </div>
              {activeClasses.length === 0 ? (
                <p className="mt-2 text-xs text-[#14274e]/70">
                  Belum ada kelas aktif di semester ini.
                </p>
              ) : (
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {activeClasses.map((cls) => {
                    const activeCount = students.filter(
                      (s) =>
                        s.activeClassId === cls.classId &&
                        s.status === 'AKTIF' &&
                        !s.deletedAtIso
                    ).length;
                    return (
                      <div
                        key={cls.classId}
                        className="clay-card-sm px-3 py-1.5 text-xs"
                      >
                        <span className="font-extrabold text-[#14274e]">{cls.className}</span>
                        <span className="ml-1.5 text-[11px] font-semibold text-[#14274e]/65 tabular-nums">
                          ({activeCount} siswa)
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <p className="text-[11px] leading-relaxed text-[#14274e]/65">
              Catatan privasi: Data yang tampil di halaman profil siswa hanya{' '}
              <strong>Foto, Nama, NIP, Jabatan, dan Kontak WhatsApp</strong> Anda. Email pribadi tidak ditampilkan ke siswa.
            </p>
          </div>
        ) : (
          /* Mode Edit di Dalam Kartu */
          <form onSubmit={handleSubmit} className="mt-5 space-y-5">
            <div className="clay-inset flex flex-wrap items-center gap-2 p-3.5">
              <button
                type="button"
                disabled={uploadingPhoto || saving}
                onClick={() => fileInputRef.current?.click()}
                className="clay-btn-emerald inline-flex min-h-[40px] items-center gap-2 rounded-xl px-4 text-xs font-extrabold disabled:opacity-50"
              >
                <Camera className="h-4 w-4" />
                <span>{photoFileId ? 'Ganti Foto Profil' : 'Unggah Foto Profil'}</span>
              </button>
              {photoFileId && (
                <button
                  type="button"
                  disabled={uploadingPhoto || saving}
                  onClick={() => void handleRemovePhoto()}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#dc2626]/20 bg-white px-3.5 text-xs font-bold text-[#b91c1c] transition-colors hover:bg-[#dc2626]/8 disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Hapus Foto</span>
                </button>
              )}
              {!session.isSimulation && onSyncGoogleName && (
                <button
                  type="button"
                  disabled={syncingGoogle || saving}
                  onClick={async () => {
                    setSyncingGoogle(true);
                    try {
                      const synced = await onSyncGoogleName();
                      if (synced) setFullName(synced);
                    } finally {
                      setSyncingGoogle(false);
                    }
                  }}
                  className="clay-btn-soft inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncingGoogle ? 'animate-spin' : ''}`} />
                  <span>{syncingGoogle ? 'Menyinkronkan...' : 'Sinkron Nama Google'}</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-bold text-[#14274e]">
                  Nama Lengkap &amp; Gelar <span className="text-[#dc2626]">*</span>
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Contoh: Doni Mursyad, S.Pd.I., M.Pd."
                  className="min-h-[44px] w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 px-4 text-sm font-bold text-[#14274e] transition-colors focus:border-[#059669] focus:bg-white focus:ring-4 focus:ring-[#059669]/12 focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1.5 block text-xs font-bold text-[#14274e]">
                  Jenis Kelamin (Menyesuaikan Karakter 3D Dasbor)
                </label>
                <div className="grid grid-cols-2 gap-2.5 sm:max-w-xs">
                  {([
                    { value: 'L' as const, label: 'Laki-laki' },
                    { value: 'P' as const, label: 'Perempuan' },
                  ]).map((opt) => {
                    const active = gender === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setGender(opt.value)}
                        className={`min-h-[42px] rounded-2xl px-4 text-xs font-extrabold transition-all ${
                          active
                            ? 'clay-btn-emerald'
                            : 'clay-btn-soft text-[#14274e]/75'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-[#14274e]">NIP / NUPTK</label>
                <input
                  type="text"
                  maxLength={40}
                  value={nip}
                  onChange={(e) => setNip(e.target.value)}
                  placeholder="Contoh: 19900415 202221 1 008"
                  className="min-h-[44px] w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 px-4 font-mono text-xs font-bold text-[#14274e] tabular-nums transition-colors focus:border-[#059669] focus:bg-white focus:ring-4 focus:ring-[#059669]/12 focus:outline-none sm:text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-[#14274e]">Jabatan</label>
                <input
                  type="text"
                  maxLength={100}
                  value={jabatan}
                  onChange={(e) => setJabatan(e.target.value)}
                  placeholder="Contoh: Guru PAI Ahli Pertama"
                  className="min-h-[44px] w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 px-4 text-sm font-bold text-[#14274e] transition-colors focus:border-[#059669] focus:bg-white focus:ring-4 focus:ring-[#059669]/12 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-[#14274e]">
                  Kontak (No. HP / WhatsApp)
                </label>
                <input
                  type="tel"
                  maxLength={32}
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  placeholder="Contoh: 0812-3456-7890"
                  className="min-h-[44px] w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 px-4 font-mono text-xs font-bold text-[#14274e] tabular-nums transition-colors focus:border-[#059669] focus:bg-white focus:ring-4 focus:ring-[#059669]/12 focus:outline-none sm:text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-[#14274e]">Mata Pelajaran</label>
                <input
                  type="text"
                  maxLength={100}
                  value={subjectName}
                  onChange={(e) => setSubjectName(e.target.value)}
                  placeholder="Pendidikan Agama Islam & Budi Pekerti"
                  className="min-h-[44px] w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 px-4 text-sm font-bold text-[#14274e] transition-colors focus:border-[#059669] focus:bg-white focus:ring-4 focus:ring-[#059669]/12 focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-bold text-[#14274e]">Nama Sekolah</label>
                <input
                  type="text"
                  maxLength={120}
                  value={schoolName}
                  onChange={(e) => setSchoolName(e.target.value)}
                  placeholder="Contoh: SMAN 1 ..."
                  className="min-h-[44px] w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 px-4 text-sm font-bold text-[#14274e] transition-colors focus:border-[#059669] focus:bg-white focus:ring-4 focus:ring-[#059669]/12 focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-bold text-[#14274e]">Tugas Tambahan</label>
                <textarea
                  rows={2}
                  maxLength={240}
                  value={extraDuties}
                  onChange={(e) => setExtraDuties(e.target.value)}
                  placeholder="Contoh: Wali Kelas XI, Pembina Rohis, Koordinator Kegiatan Keagamaan"
                  className="w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 p-3.5 text-sm font-semibold text-[#14274e] transition-colors focus:border-[#059669] focus:bg-white focus:ring-4 focus:ring-[#059669]/12 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-col-reverse gap-2 border-t border-[#14274e]/10 pt-4 sm:flex-row sm:justify-end">
              <button
                type="button"
                disabled={saving || uploadingPhoto}
                onClick={() => {
                  resetDraftFromTeacher();
                  setIsEditing(false);
                }}
                className="min-h-[44px] w-full rounded-2xl border border-[#14274e]/15 bg-white px-5 text-xs font-bold text-[#14274e] transition-colors hover:bg-[#f4efdf] disabled:opacity-50 sm:w-auto"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving || uploadingPhoto}
                className="clay-btn-emerald inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl px-6 text-xs font-extrabold disabled:opacity-50 sm:w-auto sm:text-sm"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>{saving ? 'Menyimpan...' : 'Simpan Profil'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

export function StudentProfileView({
  session,
  student,
  currentEnrollment,
  teacherPublicProfile,
  onSaveStudentProfile,
  onNotify,
}: {
  session: ActiveSession;
  student: StudentRecord;
  currentEnrollment?: ClassEnrollmentRecord;
  teacherPublicProfile?: TeacherPublicProfileRecord;
  onSaveStudentProfile: (
    updates: { photoFileId?: string; contactPhone?: string },
    uploadedFile?: StoredFileRecord
  ) => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [contactPhone, setContactPhone] = useState(student.contactPhone || '');
  const [photoFileId, setPhotoFileId] = useState(student.photoFileId || '');
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setContactPhone(student.contactPhone || '');
    setPhotoFileId(student.photoFileId || '');
  }, [student.contactPhone, student.photoFileId]);

  const activeClassLabel = currentEnrollment?.className || student.activeClassName || '–';
  const teacherWaHref = buildWhatsAppHref(teacherPublicProfile?.contactPhone);

  const handlePhotoFileSelected = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      onNotify('error', 'Pilih file foto berformat JPG, PNG, atau WEBP.');
      return;
    }
    setUploadingPhoto(true);
    try {
      const readyFile = await compressImageIfNeeded(file);
      if (readyFile.size > 5 * 1024 * 1024) {
        onNotify('error', 'Ukuran foto profil setelah kompresi maksimal 5 MB.');
        return;
      }
      if (session.isSimulation) {
        onNotify('info', 'Mode pratinjau: unggah foto profil hanya tersedia saat siswa masuk dengan akun asli.');
        return;
      }

      const requestId = `req_prof_s_${student.studentId}_${Date.now()}`;
      const uploaded = await uploadFileToBackendOrDrive({
        file: readyFile,
        category: 'PROFILE_PHOTO',
        semesterId: 'profile_permanent',
        ownerStudentId: student.studentId,
        studentName: student.fullName,
        className: activeClassLabel,
        uploadedByUid: session.uid,
        isPinned: true,
        requestId,
      });

      const uploadedStored: StoredFileRecord = {
        fileId: uploaded.fileId,
        driveFileId: uploaded.driveFileId,
        teacherUid: student.teacherUid || session.teacherOwnerUid,
        ownerStudentId: student.studentId,
        semesterId: 'profile_permanent',
        category: 'PROFILE_PHOTO',
        retentionPolicy: 'PERMANENT',
        isPinned: true,
        originalName: uploaded.originalName,
        mimeType: uploaded.mimeType,
        sizeBytes: uploaded.sizeBytes,
        status: 'ACTIVE',
      };

      await onSaveStudentProfile(
        { photoFileId: uploaded.fileId, contactPhone: contactPhone.trim() },
        uploadedStored
      );
      setPhotoFileId(uploaded.fileId);
      onNotify('success', 'Foto profil Anda berhasil diperbarui.');
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Gagal mengunggah foto profil. Silakan coba lagi.'
      );
    } finally {
      setUploadingPhoto(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSaveContact = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveStudentProfile({
        photoFileId,
        contactPhone: contactPhone.trim().slice(0, 32),
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        kicker={`KELAS ${activeClassLabel} • IDENTITAS AKADEMIK`}
        title="Profil Akademik Siswa"
        subtitle="Kelola foto profil dan nomor kontak Anda. Data resmi akademik (Nama, Kelas, NIS, dan NISN) dikelola oleh Guru PAI."
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Identitas Siswa */}
        <div className="clay-card p-5 sm:p-6 lg:col-span-7">
          <div className="flex flex-col items-center gap-4 border-b border-[#14274e]/10 pb-5 sm:flex-row sm:items-center">
            <div className="relative">
              <ProtectedAvatar
                fileId={photoFileId}
                name={student.fullName}
                sizeClass="h-24 w-24"
                textSizeClass="text-2xl"
                roundedClass="rounded-3xl"
              />
              {uploadingPhoto && (
                <div className="absolute inset-0 flex items-center justify-center rounded-3xl bg-[#14274e]/60 text-[11px] font-bold text-white backdrop-blur-xs">
                  Mengunggah...
                </div>
              )}
            </div>

            <div className="min-w-0 flex-1 text-center sm:text-left">
              <h2 className="text-lg font-extrabold text-[#14274e]">{student.fullName}</h2>
              <p className="mt-0.5 text-xs font-bold text-[#047857]">
                Kelas {activeClassLabel} · Jenjang {currentEnrollment?.gradeLevel || student.activeGradeLevel} · {student.gender === 'P' ? 'Perempuan' : 'Laki-laki'}
              </p>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handlePhotoFileSelected(f);
                }}
              />
              <div className="mt-3 flex flex-wrap justify-center gap-2 sm:justify-start">
                <button
                  type="button"
                  disabled={uploadingPhoto || saving}
                  onClick={() => fileInputRef.current?.click()}
                  className="clay-btn-emerald inline-flex min-h-[40px] items-center gap-2 rounded-2xl px-4 text-xs font-extrabold disabled:opacity-50"
                >
                  <Camera className="h-4 w-4" />
                  <span>{photoFileId ? 'Ubah Foto Profil' : 'Unggah Foto Profil'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Data Resmi Akademik (Read-only untuk Siswa) */}
          <div className="mt-5">
            <p className="text-xs font-extrabold text-[#14274e]">Data Resmi Akademik</p>
            <div className="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="clay-inset p-3.5">
                <p className="text-[11px] font-semibold text-[#14274e]/65">Nama Lengkap</p>
                <p className="mt-0.5 text-sm font-extrabold text-[#14274e]">{student.fullName}</p>
              </div>
              <div className="clay-inset p-3.5">
                <p className="text-[11px] font-semibold text-[#14274e]/65">Kelas yang Sedang Berjalan</p>
                <p className="mt-0.5 text-sm font-extrabold text-[#14274e]">
                  {activeClassLabel} (Kelas {currentEnrollment?.gradeLevel || student.activeGradeLevel})
                </p>
              </div>
              <div className="clay-inset p-3.5">
                <p className="text-[11px] font-semibold text-[#14274e]/65">NIS</p>
                <p className="mt-0.5 font-mono text-sm font-extrabold text-[#14274e] tabular-nums">
                  {student.nis}
                </p>
              </div>
              <div className="clay-inset p-3.5">
                <p className="text-[11px] font-semibold text-[#14274e]/65">NISN</p>
                <p className="mt-0.5 font-mono text-sm font-extrabold text-[#14274e] tabular-nums">
                  {student.nisn}
                </p>
              </div>
            </div>
            {(student.googleEmail || session.email) && (
              <div className="mt-3 rounded-2xl border border-[#059669]/20 bg-[#059669]/[0.06] px-3.5 py-2.5 text-xs">
                <span className="font-semibold text-[#14274e]/75">Akun Google Aktif: </span>
                <span className="font-bold text-[#047857] break-all">
                  {student.googleEmail || session.email}
                </span>
              </div>
            )}
          </div>

          {/* Kontak yang Bisa Diperbarui Siswa */}
          <form onSubmit={handleSaveContact} className="mt-5 border-t border-[#14274e]/10 pt-5">
            <label className="mb-1 flex items-center gap-1.5 text-xs font-extrabold text-[#14274e]">
              <Phone className="h-3.5 w-3.5 text-[#059669]" />
              <span>Kontak (No. HP / WhatsApp Aktif)</span>
            </label>
            <div className="mt-2 flex flex-col gap-2.5 sm:flex-row">
              <input
                type="tel"
                maxLength={32}
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                placeholder="Contoh: 0812-3456-7890"
                className="min-h-[44px] flex-1 rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 px-4 text-sm font-bold text-[#14274e] tabular-nums transition-colors focus:border-[#059669] focus:bg-white focus:ring-4 focus:ring-[#059669]/12 focus:outline-none"
              />
              <button
                type="submit"
                disabled={saving || uploadingPhoto}
                className="clay-btn-navy inline-flex min-h-[44px] items-center justify-center gap-2 rounded-2xl px-5 text-xs font-extrabold disabled:opacity-50"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>{saving ? 'Menyimpan...' : 'Simpan Kontak'}</span>
              </button>
            </div>
          </form>
        </div>

        {/* Kartu Profil Guru Pengampu (Foto, Nama, NIP, Jabatan, Kontak WhatsApp) */}
        <div className="lg:col-span-5">
          <div className="clay-card p-5 sm:p-6">
            <div className="flex items-center gap-2 text-xs font-extrabold text-[#047857]">
              <UserCheck className="h-4 w-4" />
              <span>GURU PENGAMPU</span>
            </div>

            {teacherPublicProfile ? (
              <div className="mt-5">
                <div className="flex flex-col items-center text-center">
                  <ProtectedAvatar
                    fileId={teacherPublicProfile.photoFileId}
                    name={teacherPublicProfile.fullName}
                    sizeClass="h-20 w-20"
                    textSizeClass="text-xl"
                    roundedClass="rounded-3xl"
                  />
                  <h3 className="mt-3.5 text-base font-extrabold text-[#14274e]">
                    {teacherPublicProfile.fullName}
                  </h3>
                  <p className="mt-1 font-mono text-xs font-bold text-[#14274e]/75 tabular-nums">
                    NIP: {teacherPublicProfile.nip || '–'}
                  </p>
                  <p className="mt-1 text-xs font-bold text-[#047857]">
                    {teacherPublicProfile.jabatan || 'Guru Pendidikan Agama Islam'}
                  </p>
                </div>

                <div className="mt-5 border-t border-[#14274e]/10 pt-4 text-xs">
                  <p className="font-semibold text-[#14274e]/65">Kontak</p>
                  <div className="mt-1.5">
                    {teacherPublicProfile.contactPhone ? (
                      <div className="clay-inset flex flex-wrap items-center justify-between gap-2 p-3">
                        <span className="font-mono text-xs font-extrabold text-[#14274e] tabular-nums">
                          {teacherPublicProfile.contactPhone}
                        </span>
                        {teacherWaHref && (
                          <a
                            href={teacherWaHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="clay-btn-emerald inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-extrabold"
                          >
                            <WhatsAppIcon className="h-4 w-4 text-white" />
                            <span>Chat WhatsApp</span>
                          </a>
                        )}
                      </div>
                    ) : (
                      <span className="font-semibold text-[#14274e]/60">Belum tersedia</span>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <p className="mt-3 text-xs leading-relaxed text-[#14274e]/75">
                Profil Guru Pendidikan Agama Islam sedang disiapkan oleh pengampu kelas Anda.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
