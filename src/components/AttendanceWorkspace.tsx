import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Trash2,
} from 'lucide-react';
import type {
  ActiveSession,
  AttendanceEntryRecord,
  AttendanceSessionRecord,
  AttendanceStatus,
  ChapterRecord,
  ClassScheduleRecord,
  SchoolClassRecord,
  StudentRecord,
} from '../types/domain';
import {
  neutralizeSpreadsheetFormula,
  sortSchoolClasses,
  sortStudentsAlphabetically,
} from '../lib/gradingEngine';
import { ConfirmDialog, PageHeader, ThemedSelectButton } from './SharedUI';

const DAY_NAMES: Record<number, string> = {
  1: 'Senin',
  2: 'Selasa',
  3: 'Rabu',
  4: 'Kamis',
  5: 'Jumat',
  6: 'Sabtu',
  7: 'Minggu',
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

function getWibDayOfWeek(dateKey: string): number {
  const [y, m, d] = dateKey.split('-').map((n) => Number(n));
  if (!y || !m || !d) return 1;
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return dow === 0 ? 7 : dow;
}

function formatReadableIndoDate(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map((n) => Number(n));
  if (!y || !m || !d) return dateKey;
  const dateObj = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'UTC',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(dateObj);
}

const STATUS_META: Record<
  AttendanceStatus,
  { short: string; label: string; activeClass: string; badgeClass: string }
> = {
  HADIR: {
    short: 'H',
    label: 'Hadir',
    activeClass: 'bg-[#059669] text-white border-[#059669]',
    badgeClass: 'bg-[#059669]/12 text-[#047857]',
  },
  SAKIT: {
    short: 'S',
    label: 'Sakit',
    activeClass: 'bg-amber-600 text-white border-amber-600',
    badgeClass: 'bg-amber-500/15 text-amber-800',
  },
  IZIN: {
    short: 'I',
    label: 'Izin',
    activeClass: 'bg-sky-700 text-white border-sky-700',
    badgeClass: 'bg-sky-600/15 text-sky-800',
  },
  ALFA: {
    short: 'A',
    label: 'Alfa',
    activeClass: 'bg-[#dc2626] text-white border-[#dc2626]',
    badgeClass: 'bg-[#dc2626]/12 text-[#b91c1c]',
  },
};

export function AttendanceWorkspace({
  session,
  activeSemesterId,
  classes,
  students,
  chapters,
  schedules,
  attendanceSessions,
  attendanceEntries,
  isReadOnly = false,
  onSaveAttendanceSession,
  onDeleteAttendanceSession,
  onNotify,
}: {
  session: ActiveSession;
  activeSemesterId: string;
  classes: SchoolClassRecord[];
  students: StudentRecord[];
  chapters: ChapterRecord[];
  schedules: ClassScheduleRecord[];
  attendanceSessions: AttendanceSessionRecord[];
  attendanceEntries: AttendanceEntryRecord[];
  isReadOnly?: boolean;
  onSaveAttendanceSession: (
    sessionRecord: AttendanceSessionRecord,
    entries: AttendanceEntryRecord[]
  ) => Promise<void>;
  onDeleteAttendanceSession: (sessionRecord: AttendanceSessionRecord, entryIds: string[]) => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const semesterClasses = useMemo(
    () =>
      sortSchoolClasses(
        classes.filter((c) => c.semesterId === activeSemesterId && !c.deletedAtIso)
      ),
    [classes, activeSemesterId]
  );

  const [selectedClassId, setSelectedClassId] = useState(semesterClasses[0]?.classId || '');
  const [dateKey, setDateKey] = useState(getTodayWibDateKey);
  const [subTab, setSubTab] = useState<'CATAT' | 'REKAP'>('CATAT');

  useEffect(() => {
    if (!semesterClasses.some((c) => c.classId === selectedClassId)) {
      setSelectedClassId(semesterClasses[0]?.classId || '');
    }
  }, [semesterClasses, selectedClassId]);

  const activeClass = semesterClasses.find((c) => c.classId === selectedClassId);

  const classStudents = useMemo(
    () =>
      sortStudentsAlphabetically(
        students.filter(
          (s) =>
            s.activeClassId === selectedClassId &&
            s.status === 'AKTIF' &&
            !s.deletedAtIso
        )
      ),
    [students, selectedClassId]
  );

  const classSessions = useMemo(
    () =>
      attendanceSessions
        .filter((s) => s.semesterId === activeSemesterId && s.classId === selectedClassId)
        .sort((a, b) => {
          const cmp = String(b.dateKey).localeCompare(String(a.dateKey));
          if (cmp !== 0) return cmp;
          return b.meetingNumber - a.meetingNumber;
        }),
    [attendanceSessions, activeSemesterId, selectedClassId]
  );

  const classEntries = useMemo(
    () =>
      attendanceEntries.filter(
        (e) => e.semesterId === activeSemesterId && e.classId === selectedClassId
      ),
    [attendanceEntries, activeSemesterId, selectedClassId]
  );

  const gradeChapters = useMemo(() => {
    if (!activeClass) return [];
    return chapters
      .filter(
        (ch) =>
          ch.semesterId === activeSemesterId &&
          ch.gradeLevel === activeClass.gradeLevel &&
          !ch.deletedAtIso
      )
      .sort((a, b) => a.orderIndex - b.orderIndex);
  }, [chapters, activeSemesterId, activeClass]);

  const currentScheduleHint = useMemo(() => {
    if (!activeClass || !dateKey) return undefined;
    const dow = getWibDayOfWeek(dateKey);
    return schedules.find(
      (sch) =>
        sch.semesterId === activeSemesterId &&
        sch.classId === activeClass.classId &&
        sch.dayOfWeek === dow
    );
  }, [schedules, activeSemesterId, activeClass, dateKey]);

  const currentSessionId = activeClass
    ? `att_${activeSemesterId}_${activeClass.classId}_${dateKey}`
    : '';

  const existingSession = useMemo(
    () => classSessions.find((s) => s.sessionId === currentSessionId || s.dateKey === dateKey),
    [classSessions, currentSessionId, dateKey]
  );

  const [meetingNumber, setMeetingNumber] = useState(1);
  const [topicTitle, setTopicTitle] = useState('');
  const [teachingNote, setTeachingNote] = useState('');
  const [statusMap, setStatusMap] = useState<Record<string, AttendanceStatus>>({});
  const [noteMap, setNoteMap] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<AttendanceSessionRecord | null>(null);

  // Sync form state whenever class, date, or existing session data changes
  useEffect(() => {
    if (!activeClass) return;
    if (existingSession) {
      setMeetingNumber(existingSession.meetingNumber || 1);
      setTopicTitle(existingSession.topicTitle || '');
      setTeachingNote(existingSession.teachingNote || '');
      const entriesForSession = classEntries.filter(
        (e) => e.sessionId === existingSession.sessionId
      );
      const nextStatus: Record<string, AttendanceStatus> = {};
      const nextNote: Record<string, string> = {};
      classStudents.forEach((stu) => {
        const found = entriesForSession.find((e) => e.studentId === stu.studentId);
        nextStatus[stu.studentId] = found?.status || 'HADIR';
        if (found?.note) {
          nextNote[stu.studentId] = found.note;
        }
      });
      setStatusMap(nextStatus);
      setNoteMap(nextNote);
    } else {
      const nextNum =
        classSessions.reduce((max, s) => Math.max(max, s.meetingNumber || 0), 0) + 1;
      setMeetingNumber(nextNum);
      setTopicTitle(gradeChapters[0]?.title || '');
      setTeachingNote('');
      const defaultStatus: Record<string, AttendanceStatus> = {};
      classStudents.forEach((stu) => {
        defaultStatus[stu.studentId] = 'HADIR';
      });
      setStatusMap(defaultStatus);
      setNoteMap({});
    }
  }, [
    activeClass?.classId,
    dateKey,
    existingSession?.sessionId,
    classStudents.length,
  ]);

  const liveCounts = useMemo(() => {
    let HADIR = 0;
    let SAKIT = 0;
    let IZIN = 0;
    let ALFA = 0;
    classStudents.forEach((stu) => {
      const st = statusMap[stu.studentId] || 'HADIR';
      if (st === 'HADIR') HADIR += 1;
      else if (st === 'SAKIT') SAKIT += 1;
      else if (st === 'IZIN') IZIN += 1;
      else ALFA += 1;
    });
    return { HADIR, SAKIT, IZIN, ALFA };
  }, [classStudents, statusMap]);

  const studentRecapRows = useMemo(() => {
    return classStudents.map((stu) => {
      const stuEntries = classEntries.filter((e) => e.studentId === stu.studentId);
      const h = stuEntries.filter((e) => e.status === 'HADIR').length;
      const s = stuEntries.filter((e) => e.status === 'SAKIT').length;
      const i = stuEntries.filter((e) => e.status === 'IZIN').length;
      const a = stuEntries.filter((e) => e.status === 'ALFA').length;
      const total = h + s + i + a;
      const percent = total > 0 ? Math.round((h / total) * 100) : null;
      return { stu, h, s, i, a, total, percent };
    });
  }, [classStudents, classEntries]);

  const handleMarkAllPresent = () => {
    const next: Record<string, AttendanceStatus> = {};
    classStudents.forEach((stu) => {
      next[stu.studentId] = 'HADIR';
    });
    setStatusMap(next);
    setNoteMap({});
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeClass || isReadOnly) return;
    const cleanTopic = topicTitle.trim();
    if (!cleanTopic) {
      onNotify('error', 'Materi atau topik bahasan pertemuan wajib diisi.');
      return;
    }
    if (!dateKey) {
      onNotify('error', 'Pilih tanggal pertemuan terlebih dahulu.');
      return;
    }
    if (classStudents.length === 0) {
      onNotify('error', 'Belum ada siswa aktif pada kelas ini.');
      return;
    }

    const sessionId = existingSession?.sessionId || currentSessionId;
    const nowIso = new Date().toISOString();
    const sessionRecord: AttendanceSessionRecord = {
      sessionId,
      teacherUid: session.teacherOwnerUid || session.uid,
      semesterId: activeSemesterId,
      classId: activeClass.classId,
      className: activeClass.className,
      dateKey,
      meetingNumber: Math.max(1, Math.min(200, Math.round(Number(meetingNumber) || 1))),
      topicTitle: cleanTopic.slice(0, 180),
      ...(teachingNote.trim() ? { teachingNote: teachingNote.trim().slice(0, 1000) } : {}),
      presentCount: liveCounts.HADIR,
      sickCount: liveCounts.SAKIT,
      excusedCount: liveCounts.IZIN,
      absentCount: liveCounts.ALFA,
      totalStudents: classStudents.length,
      recordedAtIso: nowIso,
    };

    const entryRecords: AttendanceEntryRecord[] = classStudents.map((stu) => {
      const status = statusMap[stu.studentId] || 'HADIR';
      const note = status === 'HADIR' ? '' : (noteMap[stu.studentId] || '').trim().slice(0, 240);
      return {
        entryId: `atte_${sessionId}_${stu.studentId}`,
        sessionId,
        teacherUid: sessionRecord.teacherUid,
        semesterId: activeSemesterId,
        classId: activeClass.classId,
        className: activeClass.className,
        studentId: stu.studentId,
        studentUid: stu.studentUid || '',
        studentName: stu.fullName,
        dateKey,
        topicTitle: sessionRecord.topicTitle,
        status,
        ...(note ? { note } : {}),
        recordedAtIso: nowIso,
      };
    });

    setSaving(true);
    try {
      await onSaveAttendanceSession(sessionRecord, entryRecords);
    } finally {
      setSaving(false);
    }
  };

  const handleExportAttendanceExcel = () => {
    if (!activeClass) return;
    const wb = XLSX.utils.book_new();

    const recapSheetRows = studentRecapRows.map((row, idx) => ({
      No: idx + 1,
      NIS: neutralizeSpreadsheetFormula(row.stu.nis),
      'Nama Siswa': neutralizeSpreadsheetFormula(row.stu.fullName),
      Kelas: neutralizeSpreadsheetFormula(activeClass.className),
      Hadir: row.h,
      Sakit: row.s,
      Izin: row.i,
      Alfa: row.a,
      'Total Pertemuan Tercatat': row.total,
      'Persentase Hadir (%)': row.percent ?? 0,
    }));
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(recapSheetRows),
      'Rekap_Kehadiran'
    );

    const logRows = classSessions.map((ses) => ({
      'Pertemuan Ke': ses.meetingNumber,
      Tanggal: neutralizeSpreadsheetFormula(ses.dateKey),
      Kelas: neutralizeSpreadsheetFormula(ses.className),
      'Topik / Materi KBM': neutralizeSpreadsheetFormula(ses.topicTitle),
      Hadir: ses.presentCount,
      Sakit: ses.sickCount,
      Izin: ses.excusedCount,
      Alfa: ses.absentCount,
      'Catatan KBM': neutralizeSpreadsheetFormula(ses.teachingNote || ''),
    }));
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(logRows),
      'Jurnal_Mengajar'
    );

    XLSX.writeFile(
      wb,
      `Presensi_Jurnal_PAI_${activeClass.className.replace(/[^A-Za-z0-9_-]/g, '_')}.xlsx`
    );
    onNotify('success', 'Rekap presensi dan jurnal mengajar berhasil diunduh ke Excel.');
  };

  return (
    <div>
      <PageHeader
        kicker="PRESENSI & JURNAL MENGAJAR KBM"
        title="Presensi & Jurnal Kelas PAI"
        subtitle="Catat kehadiran siswa per pertemuan, simpan ringkasan materi KBM harian, dan pantau persentase kehadiran per kelas."
        rightAction={
          activeClass && classSessions.length > 0 ? (
            <button
              type="button"
              onClick={handleExportAttendanceExcel}
              className="clay-btn-navy inline-flex min-h-[44px] items-center gap-2 px-4 text-xs font-extrabold"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>Unduh Rekap Excel</span>
            </button>
          ) : undefined
        }
      />

      {semesterClasses.length === 0 ? (
        <div className="clay-card p-6 text-center">
          <p className="text-sm font-extrabold text-[#14274e]">Belum Ada Kelas Aktif</p>
          <p className="mt-1 text-xs text-[#14274e]/75">
            Tambahkan kelas di menu Kelas &amp; Siswa terlebih dahulu untuk mulai mencatat presensi pertemuan.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Pemilih Kelas & Sub-Tab */}
          <div className="clay-card p-4">
            <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:pb-0">
              {semesterClasses.map((cls) => (
                <button
                  key={cls.classId}
                  type="button"
                  onClick={() => setSelectedClassId(cls.classId)}
                  className={`min-h-[42px] shrink-0 rounded-full px-4 text-xs font-extrabold transition-all active:scale-95 ${
                    selectedClassId === cls.classId
                      ? 'clay-btn-navy !rounded-full'
                      : 'clay-btn-soft !rounded-full text-[#14274e]'
                  }`}
                >
                  {cls.className}
                </button>
              ))}
            </div>

            <div className="mt-3.5 grid grid-cols-2 gap-1.5 rounded-2xl bg-[#efe7d2] p-1">
              <button
                type="button"
                onClick={() => setSubTab('CATAT')}
                className={`min-h-[40px] rounded-xl px-3 text-xs font-extrabold transition-all ${
                  subTab === 'CATAT'
                    ? 'clay-card-sm !rounded-xl bg-[#fffdf8] text-[#14274e]'
                    : 'text-[#14274e]/70 hover:text-[#14274e]'
                }`}
              >
                Catat Presensi &amp; Jurnal
              </button>
              <button
                type="button"
                onClick={() => setSubTab('REKAP')}
                className={`min-h-[40px] rounded-xl px-3 text-xs font-extrabold transition-all ${
                  subTab === 'REKAP'
                    ? 'clay-card-sm !rounded-xl bg-[#fffdf8] text-[#14274e]'
                    : 'text-[#14274e]/70 hover:text-[#14274e]'
                }`}
              >
                Riwayat &amp; Rekap ({classSessions.length})
              </button>
            </div>
          </div>

          {subTab === 'CATAT' && activeClass && (
            <form onSubmit={handleSave} className="space-y-4">
              {/* Kartu Jurnal Pertemuan KBM */}
              <div className="clay-card p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-extrabold text-[#14274e]">
                      Jurnal Pertemuan Kelas {activeClass.className}
                    </h2>
                    <p className="mt-0.5 text-[11px] text-[#14274e]/70">
                      {existingSession
                        ? 'Menampilkan catatan pertemuan yang sudah tersimpan pada tanggal ini (bisa diperbarui).'
                        : 'Pertemuan baru — seluruh siswa otomatis bertanda Hadir untuk mempercepat pencatatan.'}
                    </p>
                  </div>
                  {currentScheduleHint && (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#059669]/12 px-3 py-1 text-[11px] font-bold text-[#047857] tabular-nums">
                      <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                      Jadwal {DAY_NAMES[currentScheduleHint.dayOfWeek]} {currentScheduleHint.startTime}–
                      {currentScheduleHint.endTime} WIB
                    </span>
                  )}
                </div>

                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-4">
                  <div>
                    <label className="mb-1 block text-xs font-bold text-[#14274e]">
                      Tanggal Pertemuan
                    </label>
                    <input
                      type="date"
                      value={dateKey}
                      onChange={(e) => setDateKey(e.target.value)}
                      className="min-h-[44px] w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 px-3 text-xs font-bold text-[#14274e] tabular-nums focus:border-[#059669] focus:bg-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-[#14274e]">
                      Pertemuan Ke-
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={200}
                      disabled={isReadOnly}
                      value={meetingNumber}
                      onChange={(e) => setMeetingNumber(Number(e.target.value) || 1)}
                      className="min-h-[44px] w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 px-3 text-sm font-bold text-[#14274e] tabular-nums focus:border-[#059669] focus:bg-white focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    {gradeChapters.length > 0 ? (
                      <ThemedSelectButton
                        label="Pilih Cepat dari Bab Kurikulum (Opsional)"
                        value={gradeChapters.find((c) => c.title === topicTitle)?.title || ''}
                        options={[
                          { value: '', label: 'Ketik topik bebas di bawah' },
                          ...gradeChapters.map((ch) => ({
                            value: ch.title,
                            label: `${ch.orderIndex}. ${ch.title}`,
                          })),
                        ]}
                        onChange={(val) => {
                          if (val) setTopicTitle(val);
                        }}
                      />
                    ) : (
                      <div className="rounded-2xl bg-[#f4efdf]/55 p-3 text-[11px] text-[#14274e]/75">
                        Ketik langsung topik bahasan hari ini di kolom di bawah.
                      </div>
                    )}
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-bold text-[#14274e]">
                      Materi / Topik Bahasan Hari Ini *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={180}
                      disabled={isReadOnly}
                      value={topicTitle}
                      onChange={(e) => setTopicTitle(e.target.value)}
                      placeholder="Contoh: Tajwid Mad Aridh Lissukun & Kajian Ayat"
                      className="min-h-[44px] w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 px-4 text-xs font-bold text-[#14274e] focus:border-[#059669] focus:bg-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-[#14274e]">
                      Catatan KBM / Refleksi Kelas (Opsional)
                    </label>
                    <input
                      type="text"
                      maxLength={1000}
                      disabled={isReadOnly}
                      value={teachingNote}
                      onChange={(e) => setTeachingNote(e.target.value)}
                      placeholder="Catatan singkat perkembangan kelas atau tugas lanjutan..."
                      className="min-h-[44px] w-full rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/35 px-4 text-xs text-[#14274e] focus:border-[#059669] focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Daftar Presensi Siswa */}
              <div className="clay-card p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
                    <span className="rounded-full bg-[#059669]/12 px-3 py-1 font-extrabold text-[#047857]">
                      Hadir: {liveCounts.HADIR}
                    </span>
                    <span className="rounded-full bg-amber-500/15 px-3 py-1 font-extrabold text-amber-800">
                      Sakit: {liveCounts.SAKIT}
                    </span>
                    <span className="rounded-full bg-sky-600/15 px-3 py-1 font-extrabold text-sky-800">
                      Izin: {liveCounts.IZIN}
                    </span>
                    <span className="rounded-full bg-[#dc2626]/12 px-3 py-1 font-extrabold text-[#b91c1c]">
                      Alfa: {liveCounts.ALFA}
                    </span>
                  </div>

                  {!isReadOnly && classStudents.length > 0 && (
                    <button
                      type="button"
                      onClick={handleMarkAllPresent}
                      className="clay-btn-soft inline-flex min-h-[40px] items-center gap-1.5 !rounded-full px-3.5 text-xs font-extrabold text-[#047857]"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Tandai Semua Hadir</span>
                    </button>
                  )}
                </div>

                {classStudents.length === 0 ? (
                  <p className="mt-4 text-center text-xs text-[#14274e]/70">
                    Belum ada siswa aktif di kelas {activeClass.className}.
                  </p>
                ) : (
                  <div className="mt-3 divide-y divide-[#14274e]/10">
                    {classStudents.map((stu, idx) => {
                      const currentStatus = statusMap[stu.studentId] || 'HADIR';
                      const showNote = currentStatus !== 'HADIR';
                      return (
                        <div key={stu.studentId} className="py-3">
                          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                            <div className="min-w-0">
                              <p className="text-xs font-extrabold text-[#14274e]">
                                <span className="mr-1.5 text-[#14274e]/50 tabular-nums">
                                  {idx + 1}.
                                </span>
                                {stu.fullName}
                              </p>
                              <p className="font-mono text-[11px] text-[#14274e]/60 tabular-nums">
                                NIS {stu.nis}
                              </p>
                            </div>

                            <div className="grid grid-cols-4 gap-1.5 sm:flex sm:shrink-0">
                              {(['HADIR', 'SAKIT', 'IZIN', 'ALFA'] as const).map((st) => {
                                const meta = STATUS_META[st];
                                const isSel = currentStatus === st;
                                return (
                                  <button
                                    key={st}
                                    type="button"
                                    disabled={isReadOnly}
                                    onClick={() =>
                                      setStatusMap((prev) => ({ ...prev, [stu.studentId]: st }))
                                    }
                                    className={`min-h-[40px] rounded-xl border px-3 text-xs font-extrabold transition-colors active:scale-95 ${
                                      isSel
                                        ? meta.activeClass
                                        : 'border-[#14274e]/15 bg-[#f4efdf]/40 text-[#14274e]/80 hover:bg-[#f4efdf]'
                                    }`}
                                  >
                                    {meta.label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          {showNote && (
                            <div className="mt-2">
                              <input
                                type="text"
                                maxLength={240}
                                disabled={isReadOnly}
                                value={noteMap[stu.studentId] || ''}
                                onChange={(e) =>
                                  setNoteMap((prev) => ({
                                    ...prev,
                                    [stu.studentId]: e.target.value,
                                  }))
                                }
                                placeholder={`Keterangan ${STATUS_META[currentStatus].label.toLowerCase()} (opsional, mis. surat orang tua / dispen)`}
                                className="min-h-[38px] w-full rounded-xl border border-[#14274e]/15 bg-[#f4efdf]/35 px-3 text-xs text-[#14274e] focus:border-[#059669] focus:bg-white focus:outline-none"
                              />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {!isReadOnly && classStudents.length > 0 && (
                  <div className="mt-4 flex justify-end border-t border-[#14274e]/10 pt-4">
                    <button
                      type="submit"
                      disabled={saving}
                      className="clay-btn-emerald inline-flex min-h-[46px] w-full items-center justify-center gap-2 px-6 text-xs font-extrabold disabled:opacity-50 sm:w-auto"
                    >
                      <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
                      <span>
                        {saving
                          ? 'Menyimpan Presensi...'
                          : existingSession
                            ? 'Perbarui Presensi & Jurnal KBM'
                            : 'Simpan Presensi & Jurnal KBM'}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            </form>
          )}

          {subTab === 'REKAP' && activeClass && (
            <div className="space-y-4">
              {/* Riwayat Pertemuan Kelas */}
              <div className="clay-card p-4 sm:p-5">
                <h2 className="text-sm font-extrabold text-[#14274e]">
                  Riwayat Jurnal Mengajar Kelas {activeClass.className}
                </h2>
                {classSessions.length === 0 ? (
                  <p className="mt-2 text-xs text-[#14274e]/70">
                    Belum ada catatan pertemuan pada kelas ini.
                  </p>
                ) : (
                  <div className="mt-3 divide-y divide-[#14274e]/10">
                    {classSessions.map((ses) => (
                      <div
                        key={ses.sessionId}
                        className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="rounded-full bg-[#14274e] px-2.5 py-0.5 text-[10px] font-extrabold text-[#f4efdf] tabular-nums">
                              Pertemuan #{ses.meetingNumber}
                            </span>
                            <span className="font-bold text-[#047857] tabular-nums">
                              {formatReadableIndoDate(ses.dateKey)}
                            </span>
                          </div>
                          <p className="mt-1 text-xs font-extrabold text-[#14274e]">
                            {ses.topicTitle}
                          </p>
                          {ses.teachingNote && (
                            <p className="mt-0.5 text-[11px] text-[#14274e]/75">
                              {ses.teachingNote}
                            </p>
                          )}
                          <p className="mt-1 text-[11px] text-[#14274e]/70 tabular-nums">
                            H: {ses.presentCount} · S: {ses.sickCount} · I: {ses.excusedCount} · A:{' '}
                            {ses.absentCount}
                          </p>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setDateKey(ses.dateKey);
                              setSubTab('CATAT');
                            }}
                            className="clay-btn-soft min-h-[38px] !rounded-full px-3.5 text-xs font-bold text-[#14274e]"
                          >
                            {isReadOnly ? 'Lihat' : 'Buka / Ubah'}
                          </button>
                          {!isReadOnly && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(ses)}
                              aria-label="Hapus sesi presensi"
                              className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-full border border-[#dc2626]/25 text-[#dc2626] hover:bg-[#dc2626]/10"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Rekap Persentase Kehadiran Siswa */}
              <div className="clay-card p-4 sm:p-5">
                <h2 className="text-sm font-extrabold text-[#14274e]">
                  Rekap Kehadiran Siswa Kelas {activeClass.className}
                </h2>
                {studentRecapRows.length === 0 ? (
                  <p className="mt-2 text-xs text-[#14274e]/70">
                    Belum ada siswa aktif pada kelas ini.
                  </p>
                ) : (
                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full min-w-[540px] border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b-2 border-[#14274e]/15 text-[#14274e]/75">
                          <th className="py-2 pr-3 font-bold">Nama Siswa</th>
                          <th className="py-2 px-2 text-right font-bold">H</th>
                          <th className="py-2 px-2 text-right font-bold">S</th>
                          <th className="py-2 px-2 text-right font-bold">I</th>
                          <th className="py-2 px-2 text-right font-bold">A</th>
                          <th className="py-2 pl-2 text-right font-bold">Kehadiran</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#14274e]/10 tabular-nums">
                        {studentRecapRows.map((row) => (
                          <tr key={row.stu.studentId}>
                            <td className="py-2.5 pr-3">
                              <p className="font-extrabold text-[#14274e]">{row.stu.fullName}</p>
                              <p className="font-mono text-[10px] text-[#14274e]/60">
                                NIS {row.stu.nis}
                              </p>
                            </td>
                            <td className="py-2.5 px-2 text-right font-bold text-[#047857]">
                              {row.h}
                            </td>
                            <td className="py-2.5 px-2 text-right font-bold text-amber-800">
                              {row.s}
                            </td>
                            <td className="py-2.5 px-2 text-right font-bold text-sky-800">
                              {row.i}
                            </td>
                            <td className="py-2.5 px-2 text-right font-bold text-[#b91c1c]">
                              {row.a}
                            </td>
                            <td className="py-2.5 pl-2 text-right font-extrabold text-[#14274e]">
                              {row.percent !== null ? `${row.percent}%` : '–'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Catatan Pertemuan?"
        description={
          deleteTarget
            ? `Catatan presensi Pertemuan #${deleteTarget.meetingNumber} (${formatReadableIndoDate(deleteTarget.dateKey)}) untuk kelas ${deleteTarget.className} akan dihapus permanen.`
            : ''
        }
        confirmLabel="Hapus Catatan"
        danger
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (!deleteTarget) return;
          const relatedEntryIds = attendanceEntries
            .filter((e) => e.sessionId === deleteTarget.sessionId)
            .map((e) => e.entryId);
          void onDeleteAttendanceSession(deleteTarget, relatedEntryIds);
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}

/**
 * Kartu Ringkasan Kehadiran Pribadi Siswa (hanya menampilkan catatan kehadiran siswa sendiri).
 */
export function StudentAttendanceCard({
  entries,
  semesterId,
}: {
  entries: AttendanceEntryRecord[];
  semesterId: string;
}) {
  const semesterEntries = useMemo(
    () =>
      entries
        .filter((e) => e.semesterId === semesterId)
        .sort((a, b) => String(b.dateKey).localeCompare(String(a.dateKey))),
    [entries, semesterId]
  );

  if (semesterEntries.length === 0) return null;

  const h = semesterEntries.filter((e) => e.status === 'HADIR').length;
  const s = semesterEntries.filter((e) => e.status === 'SAKIT').length;
  const i = semesterEntries.filter((e) => e.status === 'IZIN').length;
  const a = semesterEntries.filter((e) => e.status === 'ALFA').length;
  const total = semesterEntries.length;
  const pct = total > 0 ? Math.round((h / total) * 100) : 100;

  return (
    <div className="mt-5 clay-card p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-extrabold text-[#14274e]">Kehadiran Kelas PAI Saya</h2>
          <p className="mt-0.5 text-[11px] text-[#14274e]/70 tabular-nums">
            Tercatat dari {total} pertemuan pada semester ini
          </p>
        </div>
        <span className="rounded-full bg-[#059669]/12 px-3 py-1 text-xs font-extrabold text-[#047857] tabular-nums">
          Kehadiran {pct}%
        </span>
      </div>

      <div className="mt-3.5 grid grid-cols-4 gap-2.5 text-center tabular-nums">
        <div className="clay-inset p-2.5">
          <p className="text-base font-extrabold text-[#047857]">{h}</p>
          <p className="text-[10px] font-bold text-[#14274e]/75">Hadir</p>
        </div>
        <div className="clay-inset p-2.5">
          <p className="text-base font-extrabold text-amber-800">{s}</p>
          <p className="text-[10px] font-bold text-[#14274e]/75">Sakit</p>
        </div>
        <div className="clay-inset p-2.5">
          <p className="text-base font-extrabold text-sky-800">{i}</p>
          <p className="text-[10px] font-bold text-[#14274e]/75">Izin</p>
        </div>
        <div className="clay-inset p-2.5">
          <p className="text-base font-extrabold text-[#b91c1c]">{a}</p>
          <p className="text-[10px] font-bold text-[#14274e]/75">Alfa</p>
        </div>
      </div>

      <div className="mt-3.5 divide-y divide-[#14274e]/10">
        {semesterEntries.slice(0, 5).map((entry) => {
          const meta = STATUS_META[entry.status] || STATUS_META.HADIR;
          return (
            <div
              key={entry.entryId}
              className="flex items-start justify-between gap-3 py-2 text-xs"
            >
              <div className="min-w-0">
                <p className="font-bold text-[#14274e]">{entry.topicTitle}</p>
                <p className="text-[11px] text-[#14274e]/65 tabular-nums">
                  {formatReadableIndoDate(entry.dateKey)}
                  {entry.note ? ` • ${entry.note}` : ''}
                </p>
              </div>
              <span
                className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${meta.badgeClass}`}
              >
                {meta.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
