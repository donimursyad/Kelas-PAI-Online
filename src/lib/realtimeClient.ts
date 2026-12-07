import { auth } from './firebase';
import type { GradeLevel, UserRole } from '../types/domain';

export type RealtimeDomain =
  | 'assessments'
  | 'deadlines'
  | 'uhQuestions'
  | 'materials'
  | 'chapters'
  | 'submissions'
  | 'uhAttempts'
  | 'scores'
  | 'reportGrades'
  | 'taskGroups'
  | 'tahfidzTargets'
  | 'tahfidzSubmissions'
  | 'seasonalPrograms'
  | 'seasonalReports'
  | 'seasonalJournals'
  | 'attendanceSessions'
  | 'attendanceEntries'
  | 'notifications'
  | 'semesters'
  | 'settings'
  | 'teacherProfiles'
  | 'chatRooms'
  | 'chatMessages';

export type RealtimeScope = 'TEACHER' | 'USER' | 'CLASS' | 'GRADE' | 'ALL_STUDENTS';

export interface RealtimeSyncEventPayload {
  eventId: string;
  atMs: number;
  scope: RealtimeScope;
  classId?: string;
  gradeLevel?: GradeLevel;
  domains: RealtimeDomain[];
  label?: string;
}

type RealtimeSignalListener = (domains: RealtimeDomain[], label?: string) => void;
const realtimeSignalListeners = new Set<RealtimeSignalListener>();

export function notifyLocalRealtimeDomains(domains: RealtimeDomain[], label?: string): void {
  if (!Array.isArray(domains) || domains.length === 0) return;
  for (const listener of Array.from(realtimeSignalListeners)) {
    try {
      listener(domains, label);
    } catch {
      // Non-fatal listener guard
    }
  }
}

export function subscribeRealtimeSignals(
  domains: RealtimeDomain[],
  onSignal: (matchedDomains: RealtimeDomain[], label?: string) => void
): () => void {
  const domainSet = new Set<RealtimeDomain>(domains);
  const handler: RealtimeSignalListener = (incoming, label) => {
    const matched = incoming.filter((d) => domainSet.has(d));
    if (matched.length > 0) {
      onSignal(matched, label);
    }
  };
  realtimeSignalListeners.add(handler);
  return () => {
    realtimeSignalListeners.delete(handler);
  };
}

export async function emitRealtimeSyncSignal(input: {
  teacherUid: string;
  scope: RealtimeScope;
  targetUid?: string;
  targetUids?: string[];
  classId?: string;
  gradeLevel?: GradeLevel;
  domains: RealtimeDomain[];
  label?: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user || !input.teacherUid || input.domains.length === 0) return;

  try {
    const idToken = await user.getIdToken();
    await fetch('/api/realtime/emit', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(input),
    });
  } catch {
    // Non-fatal: PostgreSQL data is already persisted; SSE is an instant delivery layer
  }
}

export function connectRealtimeEventStream(params: {
  role: UserRole;
  teacherUid: string;
  classId?: string;
  gradeLevel?: GradeLevel;
  initialBootMs: number;
  onSyncDomains: (domains: RealtimeDomain[], label?: string) => void;
}): () => void {
  let disposed = false;
  let eventSource: EventSource | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let backoffMs = 3000;
  const lastSyncedByDomain: Record<string, number> = {};
  let baselineMs = params.initialBootMs || Date.now();

  const clearReconnect = () => {
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  };

  const closeStream = () => {
    clearReconnect();
    if (eventSource) {
      eventSource.close();
      eventSource = null;
    }
  };

  const openStream = async (forceRefreshToken = false) => {
    if (disposed) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;

    const user = auth.currentUser;
    if (!user) return;

    closeStream();

    try {
      const token = await user.getIdToken(forceRefreshToken);
      if (disposed) return;

      const qs = new URLSearchParams({
        token,
        role: params.role,
        teacherUid: params.teacherUid,
      });
      if (params.classId) qs.set('classId', params.classId);
      if (params.gradeLevel) qs.set('gradeLevel', params.gradeLevel);

      const es = new EventSource(`/api/realtime/stream?${qs.toString()}`);
      eventSource = es;

      es.addEventListener('hello', (evt) => {
        backoffMs = 3000;
        try {
          const parsed = JSON.parse((evt as MessageEvent).data) as {
            domainVersions?: Record<string, number>;
          };
          const versions = parsed.domainVersions || {};
          const missedDomains: RealtimeDomain[] = [];
          for (const [dom, verMs] of Object.entries(versions)) {
            const localCursor = Math.max(baselineMs, lastSyncedByDomain[dom] || 0);
            if (typeof verMs === 'number' && verMs > localCursor) {
              missedDomains.push(dom as RealtimeDomain);
              lastSyncedByDomain[dom] = verMs;
            }
          }
          if (missedDomains.length > 0) {
            params.onSyncDomains(missedDomains);
            notifyLocalRealtimeDomains(missedDomains);
          }
        } catch {
          // Ignore malformed hello frame
        }
      });

      es.addEventListener('sync', (evt) => {
        backoffMs = 3000;
        try {
          const parsed = JSON.parse((evt as MessageEvent).data) as RealtimeSyncEventPayload;
          if (Array.isArray(parsed.domains) && parsed.domains.length > 0) {
            const nowMs = parsed.atMs || Date.now();
            parsed.domains.forEach((d) => {
              lastSyncedByDomain[d] = Math.max(lastSyncedByDomain[d] || 0, nowMs);
            });
            baselineMs = Math.max(baselineMs, nowMs);
            params.onSyncDomains(parsed.domains, parsed.label);
            notifyLocalRealtimeDomains(parsed.domains, parsed.label);
          }
        } catch {
          // Ignore malformed sync frame
        }
      });

      es.onerror = () => {
        if (disposed) return;
        es.close();
        if (eventSource === es) eventSource = null;
        clearReconnect();
        const waitMs = backoffMs;
        backoffMs = Math.min(30_000, Math.round(backoffMs * 1.8));
        // Sambung ulang memakai token yang masih berlaku (tanpa meminta token baru ke Firebase)
        reconnectTimer = setTimeout(() => {
          void openStream(false);
        }, waitMs);
      };
    } catch {
      if (!disposed) {
        clearReconnect();
        reconnectTimer = setTimeout(() => {
          void openStream(false);
        }, backoffMs);
        backoffMs = Math.min(30_000, Math.round(backoffMs * 1.8));
      }
    }
  };

  const handleVisibilityChange = () => {
    if (disposed) return;
    if (document.visibilityState === 'hidden') {
      closeStream();
    } else {
      backoffMs = 3000;
      void openStream(false);
    }
  };

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibilityChange);
  }

  void openStream(false);

  return () => {
    disposed = true;
    closeStream();
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    }
  };
}
