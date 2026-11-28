import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  BellOff,
  BellRing,
  BookOpen,
  CheckCheck,
  ClipboardCheck,
  GraduationCap,
  Megaphone,
  MessageCircle,
  Send,
  Timer,
  Users,
} from 'lucide-react';
import { formatWibDateTime, sortSchoolClasses } from '../lib/gradingEngine';
import {
  getWebPushStatus,
  sendTestWebPush,
  subscribeToWebPush,
  unsubscribeFromWebPush,
  type WebPushStatus,
} from '../services/pushService';
import type {
  GradeLevel,
  NotificationCategory,
  NotificationReadStateRecord,
  NotificationRecord,
  SchoolClassRecord,
  UserRole,
} from '../types/domain';
import { ThemedModal, ThemedSelectButton } from './SharedUI';

export interface NotificationBellProps {
  role: UserRole;
  uid: string;
  teacherUid: string;
  studentId?: string;
  classId?: string;
  gradeLevel?: GradeLevel;
  isSimulation: boolean;
  notifications: NotificationRecord[];
  readState: NotificationReadStateRecord | null | undefined;
  activeClasses?: SchoolClassRecord[];
  variant?: 'header' | 'sidebar';
  onMarkAllRead: (notifIds: string[], directUserNotifIds: string[]) => Promise<void>;
  onMarkSingleRead: (notif: NotificationRecord) => Promise<void>;
  onSelectNotificationTarget?: (notif: NotificationRecord) => void;
  onSendAnnouncement?: (input: {
    recipientScope: 'ALL_STUDENTS' | 'GRADE' | 'CLASS';
    classId?: string;
    gradeLevel?: GradeLevel;
    title: string;
    body: string;
  }) => Promise<void>;
  onOpenNotificationsModal?: () => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function isNotificationUnread(
  notif: NotificationRecord,
  uid: string,
  readState: NotificationReadStateRecord | null | undefined
): boolean {
  if (readState === undefined) return false;
  if (notif.senderUid === uid) return false;
  if (notif.recipientScope === 'USER' && notif.isRead) return false;
  if (readState?.readNotifIds?.includes(notif.notifId)) return false;
  if (readState?.lastReadAtIso && notif.createdAtIso <= readState.lastReadAtIso) return false;
  return true;
}

function CategoryIcon({ category }: { category: NotificationCategory }) {
  const baseClass = 'h-4 w-4 shrink-0';
  switch (category) {
    case 'CHAT_PRIVAT':
      return <MessageCircle className={`${baseClass} text-[#059669]`} aria-hidden="true" />;
    case 'CHAT_KELAS':
      return <Users className={`${baseClass} text-[#14274e]`} aria-hidden="true" />;
    case 'TUGAS':
      return <ClipboardCheck className={`${baseClass} text-[#047857]`} aria-hidden="true" />;
    case 'UH':
      return <Timer className={`${baseClass} text-[#b45309]`} aria-hidden="true" />;
    case 'NILAI':
      return <GraduationCap className={`${baseClass} text-[#059669]`} aria-hidden="true" />;
    case 'MATERI':
      return <BookOpen className={`${baseClass} text-[#14274e]`} aria-hidden="true" />;
    case 'PENGUMUMAN':
    default:
      return <Megaphone className={`${baseClass} text-[#b45309]`} aria-hidden="true" />;
  }
}

export function NotificationBell({
  role,
  uid,
  teacherUid,
  studentId,
  classId,
  gradeLevel,
  isSimulation,
  notifications,
  readState,
  activeClasses = [],
  variant = 'header',
  onMarkAllRead,
  onMarkSingleRead,
  onSelectNotificationTarget,
  onSendAnnouncement,
  onOpenNotificationsModal,
  onNotify,
}: NotificationBellProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [pushStatus, setPushStatus] = useState<WebPushStatus>({
    supported: false,
    permission: 'unsupported',
    subscribed: false,
  });
  const [pushBusy, setPushBusy] = useState(false);
  const [composerOpen, setComposerOpen] = useState(false);
  const [scopeInput, setScopeInput] = useState<'ALL_STUDENTS' | 'GRADE' | 'CLASS'>('ALL_STUDENTS');
  const [gradeInput, setGradeInput] = useState<GradeLevel>('X');
  const [classInput, setClassInput] = useState<string>('');
  const [titleInput, setTitleInput] = useState('');
  const [bodyInput, setBodyInput] = useState('');
  const [sendingAnn, setSendingAnn] = useState(false);

  const sortedClasses = useMemo(() => sortSchoolClasses(activeClasses), [activeClasses]);

  useEffect(() => {
    if (!classInput && sortedClasses.length > 0) {
      setClassInput(sortedClasses[0].classId);
    }
  }, [classInput, sortedClasses]);

  const refreshPushStatus = async () => {
    const status = await getWebPushStatus();
    setPushStatus(status);
  };

  useEffect(() => {
    void refreshPushStatus();
  }, [modalOpen]);

  const unreadItems = useMemo(
    () => notifications.filter((n) => isNotificationUnread(n, uid, readState)),
    [notifications, uid, readState]
  );
  const unreadCount = unreadItems.length;

  const isTeacherOrOwner = role === 'OWNER' || role === 'GURU';

  const handleEnablePush = async () => {
    if (isSimulation) {
      onNotify('info', 'Notifikasi push perangkat hanya aktif saat masuk dengan akun asli.');
      return;
    }
    setPushBusy(true);
    try {
      await subscribeToWebPush({
        role,
        teacherUid,
        studentId,
        classId,
        gradeLevel,
      });
      await refreshPushStatus();
      onNotify('success', 'Notifikasi Push berhasil diaktifkan di perangkat ini.');
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Gagal mengaktifkan notifikasi push.'
      );
    } finally {
      setPushBusy(false);
    }
  };

  const handleDisablePush = async () => {
    setPushBusy(true);
    try {
      await unsubscribeFromWebPush();
      await refreshPushStatus();
      onNotify('info', 'Notifikasi push pada perangkat ini dinonaktifkan.');
    } finally {
      setPushBusy(false);
    }
  };

  const handleTestPush = async () => {
    setPushBusy(true);
    try {
      const sent = await sendTestWebPush();
      if (sent > 0) {
        onNotify('success', 'Notifikasi uji coba telah dikirim ke perangkat Anda.');
      } else {
        onNotify('info', 'Langganan perangkat tidak ditemukan. Coba aktifkan ulang notifikasi push.');
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal mengirim notifikasi uji coba.');
    } finally {
      setPushBusy(false);
    }
  };

  const handleSubmitAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSendAnnouncement) return;
    if (!titleInput.trim() || !bodyInput.trim()) {
      onNotify('error', 'Judul dan isi pengumuman tidak boleh kosong.');
      return;
    }
    if (scopeInput === 'CLASS' && !classInput) {
      onNotify('error', 'Pilih kelas tujuan pengumuman.');
      return;
    }
    setSendingAnn(true);
    try {
      await onSendAnnouncement({
        recipientScope: scopeInput,
        classId: scopeInput === 'CLASS' ? classInput : undefined,
        gradeLevel: scopeInput === 'GRADE' ? gradeInput : undefined,
        title: titleInput.trim(),
        body: bodyInput.trim(),
      });
      setTitleInput('');
      setBodyInput('');
      setComposerOpen(false);
      onNotify('success', 'Pengumuman berhasil dikirim & notifikasi disebarkan ke siswa.');
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Gagal mengirim pengumuman.'
      );
    } finally {
      setSendingAnn(false);
    }
  };

  const handleMarkAll = async () => {
    const ids = notifications.slice(0, 100).map((n) => n.notifId);
    const directUserIds = unreadItems
      .filter((n) => n.recipientScope === 'USER' && (n.recipientUid === uid || n.teacherUid === uid))
      .map((n) => n.notifId);
    await onMarkAllRead(ids, directUserIds);
  };

  return (
    <>
      {variant === 'sidebar' ? (
        <button
          type="button"
          onClick={() => {
            setModalOpen(true);
            onOpenNotificationsModal?.();
          }}
          aria-label={`Pusat Notifikasi${unreadCount > 0 ? ` (${unreadCount} belum dibaca)` : ''}`}
          className="clay-btn-soft mb-3 flex min-h-[42px] w-full items-center justify-between gap-2.5 rounded-2xl px-3.5 text-left text-xs font-extrabold text-[#14274e] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#059669]"
        >
          <span className="flex min-w-0 items-center gap-2.5">
            <span className="relative flex h-[18px] w-[18px] shrink-0 items-center justify-center text-[#059669]">
              <Bell className="h-[18px] w-[18px]" aria-hidden="true" />
              {pushStatus.subscribed && (
                <span className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-[#059669]" />
              )}
            </span>
            <span className="truncate whitespace-nowrap">Notifikasi</span>
          </span>
          {unreadCount > 0 && (
            <span className="inline-flex min-w-[22px] items-center justify-center rounded-full bg-[#dc2626] px-1.5 py-0.5 text-[10px] font-extrabold text-white tabular-nums">
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </button>
      ) : (
        <button
          type="button"
          onClick={() => {
            setModalOpen(true);
            onOpenNotificationsModal?.();
          }}
          aria-label={`Buka Notifikasi${unreadCount > 0 ? ` (${unreadCount} belum dibaca)` : ''}`}
          className="relative flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-full border-[1.5px] border-white/95 bg-[#fffdf8] text-[#14274e] shadow-[0_8px_18px_-4px_rgba(20,39,78,0.14),inset_0_2px_4px_rgba(255,255,255,0.95),inset_0_-2px_4px_rgba(200,183,138,0.2)] transition-transform duration-100 hover:scale-[1.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#059669] active:scale-95"
        >
          {unreadCount > 0 ? (
            <BellRing className="h-[18px] w-[18px] text-[#14274e]" aria-hidden="true" />
          ) : (
            <Bell className="h-[18px] w-[18px] text-[#14274e]" aria-hidden="true" />
          )}
          {unreadCount > 0 && (
            <span className="absolute -top-1 -right-1 flex h-[19px] min-w-[19px] items-center justify-center rounded-full bg-[#dc2626] px-1 text-[10px] font-extrabold leading-none text-white ring-2 ring-[#f4efdf] tabular-nums">
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </button>
      )}

      <ThemedModal
        open={modalOpen}
        title="Pusat Notifikasi & Pengumuman"
        onClose={() => setModalOpen(false)}
        maxWidthClass="max-w-lg"
      >
        <div className="space-y-4">
          {/* Status Web Push Notification */}
          <div className="clay-inset p-3.5">
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 text-xs font-extrabold text-[#14274e]">
                  {pushStatus.subscribed ? (
                    <BellRing className="h-4 w-4 text-[#059669]" aria-hidden="true" />
                  ) : (
                    <BellOff className="h-4 w-4 text-[#14274e]/60" aria-hidden="true" />
                  )}
                  <span>
                    {isSimulation
                      ? 'Notifikasi Push (Mode Pratinjau)'
                      : !pushStatus.supported
                        ? 'Notifikasi Push Belum Didukung Browser Ini'
                        : pushStatus.subscribed
                          ? 'Notifikasi Push Perangkat Aktif'
                          : pushStatus.permission === 'denied'
                            ? 'Izin Notifikasi Diblokir Browser'
                            : 'Aktifkan Notifikasi Push Latar Belakang'}
                  </span>
                </p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-[#14274e]/75">
                  {pushStatus.subscribed
                    ? 'Pesan chat, tugas baru, & nilai tetap masuk meski aplikasi tidak sedang dibuka.'
                    : pushStatus.permission === 'denied'
                      ? 'Buka pengaturan situs di browser Anda lalu izinkan Notifikasi untuk Kelas PAI Digital.'
                      : 'Terima pemberitahuan langsung di perangkat saat ada chat masuk, tugas baru, atau pengumuman.'}
                </p>
              </div>

              {!isSimulation && pushStatus.supported && pushStatus.permission !== 'denied' && (
                <div className="flex shrink-0 flex-wrap gap-1.5">
                  {pushStatus.subscribed ? (
                    <>
                      <button
                        type="button"
                        disabled={pushBusy}
                        onClick={() => void handleTestPush()}
                        className="clay-btn-soft min-h-[38px] !rounded-xl px-3 text-[11px] font-extrabold text-[#14274e] disabled:opacity-50"
                      >
                        Uji Push
                      </button>
                      <button
                        type="button"
                        disabled={pushBusy}
                        onClick={() => void handleDisablePush()}
                        className="min-h-[38px] rounded-xl bg-[#dc2626]/10 px-3 text-[11px] font-bold text-[#b91c1c] transition-colors hover:bg-[#dc2626]/20 disabled:opacity-50"
                      >
                        Matikan
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={pushBusy}
                      onClick={() => void handleEnablePush()}
                      className="clay-btn-emerald min-h-[40px] !rounded-xl px-4 text-xs font-extrabold disabled:opacity-50"
                    >
                      {pushBusy ? 'Mengaktifkan...' : 'Aktifkan Push'}
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Pengumuman Cepat Khusus Guru PAI */}
          {isTeacherOrOwner && onSendAnnouncement && (
            <div className="clay-inset border border-[#059669]/20 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-extrabold text-[#14274e]">
                  Siarkan Pengumuman ke Siswa
                </p>
                <button
                  type="button"
                  onClick={() => setComposerOpen((o) => !o)}
                  className="clay-btn-emerald min-h-[36px] !rounded-xl px-3 text-[11px] font-extrabold"
                >
                  {composerOpen ? 'Tutup Form' : '+ Buat Pengumuman'}
                </button>
              </div>

              {composerOpen && (
                <form onSubmit={handleSubmitAnnouncement} className="mt-3 space-y-2.5 border-t border-[#14274e]/10 pt-3">
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <ThemedSelectButton
                      label="Sasaran Penerima"
                      value={scopeInput}
                      options={[
                        { value: 'ALL_STUDENTS', label: 'Seluruh Siswa Aktif' },
                        { value: 'GRADE', label: 'Per Jenjang (X / XI / XII)' },
                        ...(sortedClasses.length > 0
                          ? [{ value: 'CLASS', label: 'Kelas Tertentu' }]
                          : []),
                      ]}
                      onChange={(val) =>
                        setScopeInput(val as 'ALL_STUDENTS' | 'GRADE' | 'CLASS')
                      }
                    />
                    {scopeInput === 'GRADE' && (
                      <ThemedSelectButton
                        label="Pilih Jenjang"
                        value={gradeInput}
                        options={[
                          { value: 'X', label: 'Kelas X' },
                          { value: 'XI', label: 'Kelas XI' },
                          { value: 'XII', label: 'Kelas XII' },
                        ]}
                        onChange={(val) => setGradeInput(val as GradeLevel)}
                      />
                    )}
                    {scopeInput === 'CLASS' && (
                      <ThemedSelectButton
                        label="Pilih Kelas"
                        value={classInput}
                        options={sortedClasses.map((c) => ({
                          value: c.classId,
                          label: c.className,
                        }))}
                        onChange={setClassInput}
                      />
                    )}
                  </div>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={titleInput}
                    onChange={(e) => setTitleInput(e.target.value)}
                    placeholder="Judul pengumuman (contoh: Persiapan Penilaian Harian)"
                    className="min-h-[42px] w-full rounded-xl border border-[#14274e]/15 bg-white px-3.5 text-xs font-bold text-[#14274e] focus:border-[#059669] focus:outline-none"
                  />
                  <textarea
                    required
                    rows={2}
                    maxLength={400}
                    value={bodyInput}
                    onChange={(e) => setBodyInput(e.target.value)}
                    placeholder="Tulis isi pengumuman untuk siswa..."
                    className="w-full rounded-xl border border-[#14274e]/15 bg-white p-3 text-xs text-[#14274e] focus:border-[#059669] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={sendingAnn}
                    className="clay-btn-navy inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 !rounded-xl px-4 text-xs font-extrabold disabled:opacity-50"
                  >
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{sendingAnn ? 'Mengirim Pengumuman...' : 'Kirim Pengumuman & Push'}</span>
                  </button>
                </form>
              )}
            </div>
          )}

          {/* Header Daftar Notifikasi */}
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-extrabold text-[#14274e] tabular-nums">
              Daftar Pemberitahuan ({unreadCount} belum dibaca)
            </p>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => void handleMarkAll()}
                className="clay-btn-soft inline-flex min-h-[36px] items-center gap-1 !rounded-xl px-3 text-[11px] font-bold text-[#14274e]"
              >
                <CheckCheck className="h-3.5 w-3.5 text-[#059669]" aria-hidden="true" />
                <span>Tandai Semua Dibaca</span>
              </button>
            )}
          </div>

          {/* Daftar Notifikasi */}
          {notifications.length === 0 ? (
            <div className="clay-inset border border-dashed border-[#14274e]/20 p-6 text-center text-xs text-[#14274e]/70">
              Belum ada notifikasi masuk saat ini.
            </div>
          ) : (
            <div className="max-h-[50vh] space-y-2.5 overflow-y-auto pr-0.5">
              {notifications.slice(0, 50).map((notif) => {
                const unread = isNotificationUnread(notif, uid, readState);
                return (
                  <button
                    key={notif.notifId}
                    type="button"
                    onClick={async () => {
                      await onMarkSingleRead(notif);
                      setModalOpen(false);
                      onSelectNotificationTarget?.(notif);
                    }}
                    className={`clay-card-sm flex w-full items-start gap-3 p-3.5 text-left transition-all duration-100 active:scale-[0.99] ${
                      unread
                        ? '!border-[#059669]/35 !bg-[#ecfdf5]/80 hover:!bg-[#ecfdf5]'
                        : 'hover:bg-[#faf5e6]'
                    }`}
                  >
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white shadow-sm ring-1 ring-[#14274e]/10">
                      <CategoryIcon category={notif.category} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-extrabold text-[#14274e]">{notif.title}</p>
                        {unread && (
                          <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-[#059669]" />
                        )}
                      </div>
                      <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-[#14274e]/80">
                        {notif.body}
                      </p>
                      <p className="mt-1 text-[10px] font-semibold text-[#14274e]/55 tabular-nums">
                        {notif.senderName} · {formatWibDateTime(notif.createdAtIso)}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </ThemedModal>
    </>
  );
}
