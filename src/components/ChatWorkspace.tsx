import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Lock,
  MessageCircle,
  Search,
  Send,
  Unlock,
  Users,
} from 'lucide-react';
import { formatWibDateTime, sortSchoolClasses, sortStudentsAlphabetically } from '../lib/gradingEngine';
import {
  buildClassDiscussionRoomId,
  buildPrivateChatRoomId,
  subscribeRoomMessages,
} from '../services/firestoreService';
import type {
  ActiveSession,
  ChatMessageRecord,
  ChatRoomRecord,
  SchoolClassRecord,
  StudentRecord,
  TeacherPublicProfileRecord,
} from '../types/domain';
import { ArabicAwareText, PageHeader, ProtectedAvatar } from './SharedUI';

interface ChatWorkspaceProps {
  session: ActiveSession;
  activeSemesterId: string;
  classes: SchoolClassRecord[];
  students: StudentRecord[];
  chatRooms: ChatRoomRecord[];
  teacherPublicProfile?: TeacherPublicProfileRecord;
  currentStudent?: StudentRecord;
  activeStudentClassId?: string;
  activeStudentClassName?: string;
  simulationMessagesByRoom?: Record<string, ChatMessageRecord[]>;
  onSendMessage: (room: ChatRoomRecord, body: string) => Promise<void>;
  onMarkRoomRead: (roomId: string) => Promise<void>;
  onToggleRoomLock?: (room: ChatRoomRecord, nextLocked: boolean) => Promise<void>;
}

type RoomFilterType = 'ALL' | 'CLASS_DISCUSSION' | 'PRIVATE_TEACHER_STUDENT';

export function ChatWorkspace({
  session,
  activeSemesterId,
  classes,
  students,
  chatRooms,
  teacherPublicProfile,
  currentStudent,
  activeStudentClassId,
  activeStudentClassName,
  simulationMessagesByRoom = {},
  onSendMessage,
  onMarkRoomRead,
  onToggleRoomLock,
}: ChatWorkspaceProps) {
  const isTeacher = session.role === 'OWNER' || session.role === 'GURU';
  const teacherUid = session.teacherOwnerUid;
  const teacherDisplayName =
    teacherPublicProfile?.fullName || (isTeacher ? session.displayName : 'Guru PAI Pengampu');

  const [filterType, setFilterType] = useState<RoomFilterType>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedRoomId, setSelectedRoomId] = useState<string>('');
  const [mobileShowThread, setMobileShowThread] = useState(false);
  const [liveMessages, setLiveMessages] = useState<ChatMessageRecord[]>([]);
  const [draftText, setDraftText] = useState('');
  const [sending, setSending] = useState(false);
  const [togglingLock, setTogglingLock] = useState(false);
  const bottomAnchorRef = useRef<HTMLDivElement | null>(null);

  const existingRoomsById = useMemo(() => {
    const map = new Map<string, ChatRoomRecord>();
    chatRooms.forEach((r) => map.set(r.roomId, r));
    return map;
  }, [chatRooms]);

  const activeSemesterClasses = useMemo(
    () =>
      sortSchoolClasses(
        classes.filter((c) => c.semesterId === activeSemesterId && !c.deletedAtIso)
      ),
    [classes, activeSemesterId]
  );

  // Daftar ruang chat gabungan (Ruang Kelas + Chat Privat Guru-Siswa)
  const unifiedRooms = useMemo<ChatRoomRecord[]>(() => {
    const map = new Map<string, ChatRoomRecord>();

    if (isTeacher) {
      // 1. Semua kelas aktif pada semester berjalan memiliki ruang diskusi
      activeSemesterClasses.forEach((cls) => {
        const roomId = buildClassDiscussionRoomId(cls.classId);
        const existing = existingRoomsById.get(roomId);
        map.set(
          roomId,
          existing || {
            roomId,
            roomType: 'CLASS_DISCUSSION',
            semesterId: activeSemesterId || cls.semesterId,
            teacherUid,
            teacherName: teacherDisplayName,
            classId: cls.classId,
            className: cls.className,
            teacherUnreadCount: 0,
            studentUnreadCount: 0,
            isLocked: false,
          }
        );
      });

      // 2. Chat privat dengan setiap siswa aktif yang sudah mengaktifkan akun / punya studentUid
      const activeStudents = sortStudentsAlphabetically(
        students.filter((s) => !s.deletedAtIso && s.status === 'AKTIF')
      );
      activeStudents.forEach((stu) => {
        const roomId = buildPrivateChatRoomId(stu.studentId, teacherUid);
        const existing = existingRoomsById.get(roomId);
        map.set(
          roomId,
          existing || {
            roomId,
            roomType: 'PRIVATE_TEACHER_STUDENT',
            semesterId: activeSemesterId,
            teacherUid,
            teacherName: teacherDisplayName,
            classId: stu.activeClassId || 'unassigned',
            className: stu.activeClassName || `Jenjang ${stu.activeGradeLevel}`,
            studentId: stu.studentId,
            studentUid: stu.studentUid || stu.studentId,
            studentName: stu.fullName,
            teacherUnreadCount: 0,
            studentUnreadCount: 0,
          }
        );
      });

      // 3. Pastikan room eksisting tetap muncul bila belum masuk daftar
      chatRooms.forEach((r) => {
        if (!map.has(r.roomId)) map.set(r.roomId, r);
      });
    } else if (currentStudent) {
      // Siswa melihat 1 Ruang Diskusi Kelas berjalan + 1 Chat Privat dengan Guru PAI
      const clsId = activeStudentClassId || currentStudent.activeClassId || 'kelas_aktif';
      const clsName =
        activeStudentClassName ||
        currentStudent.activeClassName ||
        `Kelas ${currentStudent.activeGradeLevel}`;
      const classRoomId = buildClassDiscussionRoomId(clsId);
      const existingClassRoom = existingRoomsById.get(classRoomId);
      map.set(
        classRoomId,
        existingClassRoom || {
          roomId: classRoomId,
          roomType: 'CLASS_DISCUSSION',
          semesterId: activeSemesterId,
          teacherUid,
          teacherName: teacherDisplayName,
          classId: clsId,
          className: clsName,
          teacherUnreadCount: 0,
          studentUnreadCount: 0,
          isLocked: false,
        }
      );

      const privRoomId = buildPrivateChatRoomId(currentStudent.studentId, teacherUid);
      const existingPrivRoom = existingRoomsById.get(privRoomId);
      map.set(
        privRoomId,
        existingPrivRoom || {
          roomId: privRoomId,
          roomType: 'PRIVATE_TEACHER_STUDENT',
          semesterId: activeSemesterId,
          teacherUid,
          teacherName: teacherDisplayName,
          classId: clsId,
          className: clsName,
          studentId: currentStudent.studentId,
          studentUid: currentStudent.studentUid || session.uid,
          studentName: currentStudent.fullName,
          teacherUnreadCount: 0,
          studentUnreadCount: 0,
        }
      );
    }

    return Array.from(map.values()).sort((a, b) => {
      const aUnread = isTeacher ? a.teacherUnreadCount : a.studentUnreadCount;
      const bUnread = isTeacher ? b.teacherUnreadCount : b.studentUnreadCount;
      if (aUnread > 0 !== bUnread > 0) return aUnread > 0 ? -1 : 1;
      const aTime = a.lastMessageAtIso || '';
      const bTime = b.lastMessageAtIso || '';
      if (aTime !== bTime) return bTime.localeCompare(aTime);
      if (a.roomType !== b.roomType) return a.roomType === 'CLASS_DISCUSSION' ? -1 : 1;
      const aTitle =
        a.roomType === 'CLASS_DISCUSSION' ? a.className : a.studentName || a.teacherName;
      const bTitle =
        b.roomType === 'CLASS_DISCUSSION' ? b.className : b.studentName || b.teacherName;
      return aTitle.localeCompare(bTitle, 'id');
    });
  }, [
    isTeacher,
    activeSemesterClasses,
    existingRoomsById,
    activeSemesterId,
    teacherUid,
    teacherDisplayName,
    students,
    chatRooms,
    currentStudent,
    activeStudentClassId,
    activeStudentClassName,
    session.uid,
  ]);

  const filteredRooms = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return unifiedRooms.filter((r) => {
      if (filterType !== 'ALL' && r.roomType !== filterType) return false;
      if (!q) return true;
      return (
        r.className.toLowerCase().includes(q) ||
        (r.studentName || '').toLowerCase().includes(q) ||
        r.teacherName.toLowerCase().includes(q)
      );
    });
  }, [unifiedRooms, filterType, searchQuery]);

  // Pilih room pertama secara otomatis di desktop bila belum ada yang dipilih
  useEffect(() => {
    if (!selectedRoomId && unifiedRooms.length > 0) {
      setSelectedRoomId(unifiedRooms[0].roomId);
    } else if (
      selectedRoomId &&
      unifiedRooms.length > 0 &&
      !unifiedRooms.some((r) => r.roomId === selectedRoomId)
    ) {
      setSelectedRoomId(unifiedRooms[0].roomId);
    }
  }, [selectedRoomId, unifiedRooms]);

  const selectedRoom = useMemo(
    () => unifiedRooms.find((r) => r.roomId === selectedRoomId) || null,
    [unifiedRooms, selectedRoomId]
  );

  // Langganan real-time pesan untuk ruang aktif
  useEffect(() => {
    if (!selectedRoom) {
      setLiveMessages([]);
      return;
    }

    if (session.isSimulation) {
      setLiveMessages(simulationMessagesByRoom[selectedRoom.roomId] || []);
      return;
    }

    const unsub = subscribeRoomMessages(
      {
        roomId: selectedRoom.roomId,
        roomType: selectedRoom.roomType,
        teacherUid: selectedRoom.teacherUid,
        viewerRole: session.role,
        viewerUid: session.uid,
      },
      (msgs) => {
        setLiveMessages(msgs);
      }
    );
    return () => unsub();
  }, [
    selectedRoom?.roomId,
    selectedRoom?.roomType,
    selectedRoom?.teacherUid,
    session.isSimulation,
    session.role,
    session.uid,
    simulationMessagesByRoom,
  ]);

  // Tandai ruang chat sudah dibaca ketika dibuka
  useEffect(() => {
    if (!selectedRoom) return;
    const unread = isTeacher ? selectedRoom.teacherUnreadCount : selectedRoom.studentUnreadCount;
    if (unread > 0) {
      void onMarkRoomRead(selectedRoom.roomId);
    }
  }, [selectedRoom, isTeacher, onMarkRoomRead]);

  // Gulir otomatis ke pesan terbaru
  useEffect(() => {
    bottomAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [liveMessages.length, selectedRoom?.roomId]);

  const studentMapById = useMemo(
    () => new Map(students.map((s) => [s.studentId, s])),
    [students]
  );

  const handleSelectRoom = (room: ChatRoomRecord) => {
    setSelectedRoomId(room.roomId);
    setMobileShowThread(true);
    const unread = isTeacher ? room.teacherUnreadCount : room.studentUnreadCount;
    if (unread > 0) {
      void onMarkRoomRead(room.roomId);
    }
  };

  const handleSubmitSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRoom) return;
    const trimmed = draftText.trim();
    if (!trimmed) return;
    if (!isTeacher && selectedRoom.roomType === 'CLASS_DISCUSSION' && selectedRoom.isLocked) {
      return;
    }

    setSending(true);
    try {
      await onSendMessage(selectedRoom, trimmed);
      setDraftText('');
    } finally {
      setSending(false);
    }
  };

  const handleToggleLock = async () => {
    if (!selectedRoom || !onToggleRoomLock || selectedRoom.roomType !== 'CLASS_DISCUSSION') return;
    setTogglingLock(true);
    try {
      await onToggleRoomLock(selectedRoom, !selectedRoom.isLocked);
    } finally {
      setTogglingLock(false);
    }
  };

  const totalUnread = unifiedRooms.reduce(
    (sum, r) => sum + (isTeacher ? r.teacherUnreadCount : r.studentUnreadCount),
    0
  );

  const switchToPrivateRoom = () => {
    const priv = unifiedRooms.find((r) => r.roomType === 'PRIVATE_TEACHER_STUDENT');
    if (priv) {
      handleSelectRoom(priv);
    }
  };

  return (
    <div>
      <PageHeader
        kicker="KOMUNIKASI REAL-TIME"
        title="Ruang Diskusi & Chat Privat"
        subtitle={
          isTeacher
            ? 'Balas konsultasi privat siswa atau pimpin diskusi materi langsung per kelas secara real-time.'
            : 'Berdiskusi bersama teman sekelas atau berkonsultasi langsung dengan Guru PAI pengampu.'
        }
        rightAction={
          totalUnread > 0 ? (
            <span className="inline-flex min-h-[36px] items-center rounded-full bg-[#059669]/12 px-3.5 text-xs font-extrabold text-[#047857] tabular-nums">
              {totalUnread} pesan belum dibaca
            </span>
          ) : undefined
        }
      />

      <div className="clay-card grid grid-cols-1 overflow-hidden lg:h-[calc(100vh-215px)] lg:min-h-[540px] lg:grid-cols-[330px_1fr] lg:grid-rows-[minmax(0,1fr)]">
        {/* Panel Daftar Ruang Chat */}
        <div
          className={`flex min-h-0 flex-col border-b border-[#14274e]/10 bg-[#faf5e6]/80 lg:border-r lg:border-b-0 ${
            mobileShowThread ? 'hidden lg:flex' : 'flex'
          }`}
        >
          {/* Filter Segmented Control + Pencarian */}
          <div className="space-y-2.5 border-b border-[#14274e]/10 p-3.5">
            <div className="grid grid-cols-3 gap-1 rounded-2xl bg-[#efe7d2] p-1">
              {(
                [
                  { id: 'ALL', label: 'Semua' },
                  { id: 'CLASS_DISCUSSION', label: 'Kelas' },
                  { id: 'PRIVATE_TEACHER_STUDENT', label: 'Privat' },
                ] as const
              ).map((tab) => {
                const active = filterType === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilterType(tab.id)}
                    className={`min-h-[36px] rounded-xl text-[11px] font-extrabold transition-all ${
                      active
                        ? 'clay-card-sm !rounded-xl bg-[#fffdf8] text-[#14274e]'
                        : 'text-[#14274e]/70 hover:text-[#14274e]'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {isTeacher && (
              <div className="relative">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#14274e]/45"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari nama siswa atau kelas..."
                  className="min-h-[40px] w-full rounded-xl border border-[#14274e]/12 bg-white pr-3 pl-9 text-xs font-semibold text-[#14274e] focus:border-[#059669] focus:outline-none"
                />
              </div>
            )}
          </div>

          {/* Daftar Thread */}
          <div className="max-h-[60vh] flex-1 divide-y divide-[#14274e]/8 overflow-y-auto lg:max-h-none">
            {filteredRooms.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#14274e]/65">
                Tidak ada ruang percakapan yang cocok dengan pencarian Anda.
              </div>
            ) : (
              filteredRooms.map((room) => {
                const selected = selectedRoom?.roomId === room.roomId;
                const unread = isTeacher ? room.teacherUnreadCount : room.studentUnreadCount;
                const isClassRoom = room.roomType === 'CLASS_DISCUSSION';
                const peerStudent = room.studentId ? studentMapById.get(room.studentId) : undefined;
                const roomTitle = isClassRoom
                  ? `Diskusi Kelas ${room.className}`
                  : isTeacher
                    ? room.studentName || 'Siswa'
                    : room.teacherName;
                const roomSub = isClassRoom
                  ? room.isLocked
                    ? 'Ruang dikunci sementara'
                    : 'Ruang diskusi kelas aktif'
                  : isTeacher
                    ? `Chat Privat · ${room.className}`
                    : 'Chat Privat Guru PAI';

                return (
                  <button
                    key={room.roomId}
                    type="button"
                    onClick={() => handleSelectRoom(room)}
                    className={`flex min-h-[68px] w-full items-center gap-3 px-3.5 py-3 text-left transition-all ${
                      selected
                        ? 'bg-[#fffdf8] shadow-[0_8px_18px_-6px_rgba(20,39,78,0.1),inset_0_2px_4px_rgba(255,255,255,0.9)]'
                        : 'hover:bg-[#fffdf8]/65'
                    }`}
                  >
                    {isClassRoom ? (
                      <div
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${
                          selected
                            ? 'bg-[#059669] text-white'
                            : 'bg-[#14274e]/10 text-[#14274e]'
                        }`}
                      >
                        <Users className="h-5 w-5" aria-hidden="true" />
                      </div>
                    ) : (
                      <ProtectedAvatar
                        fileId={
                          isTeacher
                            ? peerStudent?.photoFileId
                            : teacherPublicProfile?.photoFileId
                        }
                        name={roomTitle}
                        sizeClass="h-10 w-10"
                        roundedClass="rounded-2xl"
                      />
                    )}

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="flex min-w-0 items-center gap-1.5 truncate text-xs font-extrabold text-[#14274e]">
                          <span className="truncate">{roomTitle}</span>
                          {room.isLocked && (
                            <Lock className="h-3 w-3 shrink-0 text-[#b45309]" aria-hidden="true" />
                          )}
                        </p>
                        {unread > 0 && (
                          <span className="inline-flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded-full bg-[#059669] px-1.5 text-[10px] font-extrabold text-white tabular-nums">
                            {unread}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 truncate text-[11px] text-[#14274e]/65">
                        {room.lastMessageText || roomSub}
                      </p>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Panel Percakapan Aktif */}
        <div
          className={`flex min-h-[460px] flex-col bg-[#fffdf8] lg:min-h-0 ${
            mobileShowThread ? 'flex' : 'hidden lg:flex'
          }`}
        >
          {!selectedRoom ? (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
              <MessageCircle className="h-10 w-10 text-[#14274e]/25" aria-hidden="true" />
              <p className="mt-3 text-sm font-extrabold text-[#14274e]">
                Pilih Percakapan
              </p>
              <p className="mt-1 max-w-xs text-xs text-[#14274e]/65">
                Pilih ruang diskusi kelas atau chat privat di sebelah kiri untuk mulai berkirim pesan.
              </p>
            </div>
          ) : (
            <>
              {/* Header Percakapan */}
              <div className="flex items-center justify-between gap-3 border-b border-[#14274e]/10 bg-[#fffdf8] px-4 py-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setMobileShowThread(false)}
                    aria-label="Kembali ke daftar chat"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#14274e]/[0.06] text-[#14274e] lg:hidden"
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  </button>

                  {selectedRoom.roomType === 'CLASS_DISCUSSION' ? (
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#059669]/12 text-[#059669]">
                      <Users className="h-4 w-4" aria-hidden="true" />
                    </div>
                  ) : (
                    <ProtectedAvatar
                      fileId={
                        isTeacher
                          ? (selectedRoom.studentId
                              ? studentMapById.get(selectedRoom.studentId)?.photoFileId
                              : undefined)
                          : teacherPublicProfile?.photoFileId
                      }
                      name={
                        isTeacher
                          ? selectedRoom.studentName || 'Siswa'
                          : selectedRoom.teacherName
                      }
                      sizeClass="h-9 w-9"
                      roundedClass="rounded-xl"
                    />
                  )}

                  <div className="min-w-0">
                    <h2 className="truncate text-sm font-extrabold text-[#14274e]">
                      {selectedRoom.roomType === 'CLASS_DISCUSSION'
                        ? `Ruang Diskusi Kelas ${selectedRoom.className}`
                        : isTeacher
                          ? selectedRoom.studentName || 'Siswa'
                          : selectedRoom.teacherName}
                    </h2>
                    <p className="truncate text-[11px] font-semibold text-[#14274e]/65">
                      {selectedRoom.roomType === 'CLASS_DISCUSSION'
                        ? selectedRoom.isLocked
                          ? 'Mode Hanya-Baca (Dikunci oleh Guru)'
                          : 'Terbuka untuk seluruh siswa kelas ini'
                        : isTeacher
                          ? `Chat Privat · Kelas ${selectedRoom.className}`
                          : 'Konsultasi Privat dengan Guru PAI'}
                    </p>
                  </div>
                </div>

                {isTeacher &&
                  selectedRoom.roomType === 'CLASS_DISCUSSION' &&
                  onToggleRoomLock && (
                    <button
                      type="button"
                      disabled={togglingLock}
                      onClick={() => void handleToggleLock()}
                      className={`inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl px-3 text-xs font-extrabold transition-colors disabled:opacity-50 ${
                        selectedRoom.isLocked
                          ? 'bg-[#059669]/12 text-[#047857] hover:bg-[#059669]/20'
                          : 'bg-[#b45309]/10 text-[#b45309] hover:bg-[#b45309]/18'
                      }`}
                    >
                      {selectedRoom.isLocked ? (
                        <>
                          <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Buka Diskusi</span>
                        </>
                      ) : (
                        <>
                          <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Kunci Diskusi</span>
                        </>
                      )}
                    </button>
                  )}
              </div>

              {/* Arus Pesan */}
              <div className="flex-1 space-y-3 overflow-y-auto bg-[#f4efdf]/30 p-4">
                {liveMessages.length === 0 ? (
                  <div className="mx-auto my-8 max-w-sm rounded-2xl border border-dashed border-[#14274e]/15 bg-white/80 p-5 text-center text-xs text-[#14274e]/70">
                    Belum ada pesan di ruang ini. Mulailah dengan salam atau pertanyaan singkat.
                  </div>
                ) : (
                  liveMessages.map((msg) => {
                    const isMine = msg.senderUid === session.uid;
                    const isMsgTeacher =
                      msg.senderRole === 'OWNER' || msg.senderRole === 'GURU';

                    return (
                      <div
                        key={msg.messageId}
                        className={`flex items-end gap-2 ${
                          isMine ? 'justify-end' : 'justify-start'
                        }`}
                      >
                        {!isMine && (
                          <ProtectedAvatar
                            fileId={msg.senderPhotoFileId}
                            name={msg.senderName}
                            sizeClass="h-7 w-7"
                            roundedClass="rounded-lg"
                          />
                        )}
                        <div
                          className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 shadow-sm sm:max-w-[70%] ${
                            isMine
                              ? 'rounded-br-sm bg-[#059669] text-white'
                              : isMsgTeacher
                                ? 'rounded-bl-sm border border-[#c8b78a]/50 bg-[#fffdf7] text-[#14274e]'
                                : 'rounded-bl-sm border border-[#14274e]/10 bg-white text-[#14274e]'
                          }`}
                        >
                          {!isMine && (
                            <p className="mb-0.5 text-[10px] font-extrabold opacity-80">
                              {msg.senderName}
                              {isMsgTeacher ? ' · Guru PAI' : ''}
                            </p>
                          )}
                          <p className="whitespace-pre-wrap break-words text-xs leading-relaxed sm:text-[13px]">
                            <ArabicAwareText text={msg.body} />
                          </p>
                          <p
                            className={`mt-1 text-right text-[10px] tabular-nums ${
                              isMine ? 'text-white/80' : 'text-[#14274e]/50'
                            }`}
                          >
                            {formatWibDateTime(msg.createdAtIso, true)}
                          </p>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={bottomAnchorRef} />
              </div>

              {/* Kotak Input / Status Terkunci */}
              {!isTeacher &&
              selectedRoom.roomType === 'CLASS_DISCUSSION' &&
              selectedRoom.isLocked ? (
                <div className="flex flex-col items-center justify-between gap-2 border-t border-[#14274e]/10 bg-[#f4efdf]/65 px-4 py-3 text-xs sm:flex-row">
                  <p className="font-semibold text-[#14274e]/80">
                    Ruang diskusi kelas sedang dikunci sementara oleh Guru PAI.
                  </p>
                  <button
                    type="button"
                    onClick={switchToPrivateRoom}
                    className="clay-btn-emerald min-h-[38px] shrink-0 px-3.5 text-xs font-extrabold"
                  >
                    Chat Privat Guru
                  </button>
                </div>
              ) : (
                <form
                  onSubmit={handleSubmitSend}
                  className="flex items-end gap-2 border-t border-[#14274e]/10 bg-[#fffdf8] p-3"
                >
                  <textarea
                    rows={1}
                    maxLength={1500}
                    value={draftText}
                    onChange={(e) => setDraftText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        void handleSubmitSend(e);
                      }
                    }}
                    placeholder={
                      selectedRoom.roomType === 'CLASS_DISCUSSION'
                        ? `Tulis pesan untuk Kelas ${selectedRoom.className}...`
                        : 'Tulis pesan...'
                    }
                    className="max-h-28 min-h-[44px] flex-1 resize-none rounded-2xl border border-[#14274e]/15 bg-[#f4efdf]/40 px-4 py-2.5 text-xs text-[#14274e] focus:border-[#059669] focus:bg-white focus:outline-none sm:text-sm"
                  />
                  <button
                    type="submit"
                    disabled={sending || !draftText.trim()}
                    aria-label="Kirim pesan"
                    className="clay-btn-emerald inline-flex h-[44px] min-w-[44px] shrink-0 items-center justify-center gap-1.5 px-4 text-xs font-extrabold active:scale-95 disabled:opacity-45"
                  >
                    <Send className="h-4 w-4" aria-hidden="true" />
                    <span className="hidden sm:inline">
                      {sending ? 'Mengirim...' : 'Kirim'}
                    </span>
                  </button>
                </form>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
