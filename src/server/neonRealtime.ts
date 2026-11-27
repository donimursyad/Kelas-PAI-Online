import { createRealtime, rawSql, type RealtimeServer } from '@neon/realtime/server';
import type { RawSqlQuery } from '@neon/realtime/server';
import type { ChatMessageRecord, ChatRoomRecord, NotificationRecord } from '../types/domain.ts';

let cachedRealtimeServer: RealtimeServer<RawSqlQuery<unknown>> | null = null;

export function getNeonDatabaseName(): string {
  const dbUrl = (process.env.DATABASE_URL || '').trim();
  if (dbUrl) {
    try {
      const parsed = new URL(dbUrl);
      const dbName = parsed.pathname.replace(/^\/+/, '').trim();
      if (dbName) return dbName;
    } catch {
      // Fall back below
    }
  }
  return (process.env.SQL_DB_NAME || '').trim() || 'neondb';
}

export function isNeonRealtimeConfigured(): boolean {
  return Boolean(
    (process.env.NEON_REALTIME_URL || '').trim() &&
      (process.env.NEON_REALTIME_SECRET || '').trim()
  );
}

export function getNeonRealtimeServer(): RealtimeServer<RawSqlQuery<unknown>> | null {
  const secret = (process.env.NEON_REALTIME_SECRET || '').trim();
  if (!secret) return null;

  if (!cachedRealtimeServer) {
    cachedRealtimeServer = createRealtime({
      secret,
      db: getNeonDatabaseName(),
      debugMode: process.env.NODE_ENV === 'development',
    });
  }
  return cachedRealtimeServer;
}

const CHAT_MESSAGE_SELECT = `
  SELECT
    message_id AS "messageId",
    room_id AS "roomId",
    room_type AS "roomType",
    semester_id AS "semesterId",
    teacher_uid AS "teacherUid",
    class_id AS "classId",
    target_student_uid AS "targetStudentUid",
    sender_uid AS "senderUid",
    sender_role AS "senderRole",
    sender_name AS "senderName",
    sender_photo_file_id AS "senderPhotoFileId",
    body,
    created_at_iso AS "createdAtIso"
  FROM chat_messages
`;

export function buildTeacherChatMessagesLiveQuery(
  roomId: string,
  teacherUid?: string
): RawSqlQuery<ChatMessageRecord> {
  if (teacherUid) {
    return rawSql<ChatMessageRecord>(
      `${CHAT_MESSAGE_SELECT}
       WHERE room_id = $1 AND teacher_uid = $2
       ORDER BY created_at_iso ASC, message_id ASC
       LIMIT 300`,
      [roomId, teacherUid]
    );
  }
  return rawSql<ChatMessageRecord>(
    `${CHAT_MESSAGE_SELECT}
     WHERE room_id = $1
     ORDER BY created_at_iso ASC, message_id ASC
     LIMIT 300`,
    [roomId]
  );
}

export function buildClassChatMessagesLiveQuery(roomId: string): RawSqlQuery<ChatMessageRecord> {
  return rawSql<ChatMessageRecord>(
    `${CHAT_MESSAGE_SELECT}
     WHERE room_id = $1 AND room_type = $2
     ORDER BY created_at_iso ASC, message_id ASC
     LIMIT 300`,
    [roomId, 'CLASS_DISCUSSION']
  );
}

export function buildPrivateStudentChatMessagesLiveQuery(
  roomId: string,
  studentUid: string
): RawSqlQuery<ChatMessageRecord> {
  return rawSql<ChatMessageRecord>(
    `${CHAT_MESSAGE_SELECT}
     WHERE room_id = $1 AND room_type = $2 AND target_student_uid = $3
     ORDER BY created_at_iso ASC, message_id ASC
     LIMIT 300`,
    [roomId, 'PRIVATE_TEACHER_STUDENT', studentUid]
  );
}

const CHAT_ROOM_SELECT = `
  SELECT
    room_id AS "roomId",
    room_type AS "roomType",
    semester_id AS "semesterId",
    teacher_uid AS "teacherUid",
    teacher_name AS "teacherName",
    class_id AS "classId",
    class_name AS "className",
    student_id AS "studentId",
    student_uid AS "studentUid",
    student_name AS "studentName",
    last_message_text AS "lastMessageText",
    last_message_sender_uid AS "lastMessageSenderUid",
    last_message_sender_name AS "lastMessageSenderName",
    last_message_at_iso AS "lastMessageAtIso",
    teacher_unread_count AS "teacherUnreadCount",
    student_unread_count AS "studentUnreadCount",
    is_locked AS "isLocked"
  FROM chat_rooms
`;

export function buildTeacherChatRoomsLiveQuery(teacherUid: string): RawSqlQuery<ChatRoomRecord> {
  return rawSql<ChatRoomRecord>(
    `${CHAT_ROOM_SELECT}
     WHERE teacher_uid = $1
     ORDER BY last_message_at_iso DESC NULLS LAST, room_id ASC`,
    [teacherUid]
  );
}

export function buildStudentChatRoomsLiveQuery(
  studentUid: string,
  activeClassRoomId?: string
): RawSqlQuery<ChatRoomRecord> {
  if (activeClassRoomId) {
    return rawSql<ChatRoomRecord>(
      `${CHAT_ROOM_SELECT}
       WHERE student_uid = $1 OR room_id = $2
       ORDER BY last_message_at_iso DESC NULLS LAST, room_id ASC`,
      [studentUid, activeClassRoomId]
    );
  }
  return rawSql<ChatRoomRecord>(
    `${CHAT_ROOM_SELECT}
     WHERE student_uid = $1
     ORDER BY last_message_at_iso DESC NULLS LAST, room_id ASC`,
    [studentUid]
  );
}

const NOTIFICATION_SELECT = `
  SELECT
    notif_id AS "notifId",
    teacher_uid AS "teacherUid",
    recipient_uid AS "recipientUid",
    recipient_scope AS "recipientScope",
    class_id AS "classId",
    grade_level AS "gradeLevel",
    category,
    title,
    body,
    sender_uid AS "senderUid",
    sender_name AS "senderName",
    target_tab AS "targetTab",
    target_ref_id AS "targetRefId",
    is_read AS "isRead",
    created_at_iso AS "createdAtIso"
  FROM notifications
`;

export function buildTeacherNotificationsLiveQuery(
  teacherUid: string
): RawSqlQuery<NotificationRecord> {
  return rawSql<NotificationRecord>(
    `${NOTIFICATION_SELECT}
     WHERE teacher_uid = $1 AND (sender_uid <> $1 OR recipient_uid = $1)
     ORDER BY created_at_iso DESC, notif_id DESC
     LIMIT 150`,
    [teacherUid]
  );
}

export function buildStudentNotificationsLiveQuery(params: {
  uid: string;
  teacherUid?: string;
  classId?: string;
  gradeLevel?: string;
}): RawSqlQuery<NotificationRecord> {
  return rawSql<NotificationRecord>(
    `${NOTIFICATION_SELECT}
     WHERE sender_uid <> $1
       AND ($2 = '' OR teacher_uid = $2)
       AND (
         (recipient_scope = 'USER' AND recipient_uid = $1)
         OR (recipient_scope = 'CLASS' AND $3 <> '' AND class_id = $3)
         OR (recipient_scope = 'GRADE' AND $4 <> '' AND grade_level = $4)
         OR recipient_scope = 'ALL_STUDENTS'
       )
     ORDER BY created_at_iso DESC, notif_id DESC
     LIMIT 150`,
    [params.uid, params.teacherUid || '', params.classId || '', params.gradeLevel || '']
  );
}
