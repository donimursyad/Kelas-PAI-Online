import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import clayDeskBoyStudent from '../assets/images/clay_desk_boy_student.png';
import clayDeskGirlStudent from '../assets/images/clay_desk_girl_student.png';
import clayDeskMaleTeacher from '../assets/images/clay_desk_male_teacher.png';
import clayDeskFemaleTeacher from '../assets/images/clay_desk_female_teacher.png';
import type { GradeLevel, NotificationReadStateRecord, NotificationRecord, SchoolClassRecord, UserRole } from '../types/domain';
import { NotificationBell } from './NotificationBell';
import { HeaderAccountMenu } from './SharedUI';

export function resolveTeacherGender(
  teacher?: { gender?: 'L' | 'P'; fullName?: string } | null,
  fallbackName?: string
): 'L' | 'P' {
  if (teacher?.gender === 'L' || teacher?.gender === 'P') {
    return teacher.gender;
  }
  const rawName = (teacher?.fullName || fallbackName || '').toLowerCase().trim();
  const femaleMarkers = [
    'ibu ',
    'bu ',
    'hj.',
    'hj ',
    'ny.',
    'ustadzah',
    'siti',
    'dewi',
    'aisyah',
    'fatimah',
    'nur ',
    'putri',
    'sri ',
    'rina',
    'fitri',
    'nabila',
    'zahra',
    'azizah',
    'rahma',
    'wati',
    'yuni',
    'inda',
    'ratna',
    'khodijah',
    'aminah',
    'hafsah',
    'annisa',
  ];
  if (femaleMarkers.some((marker) => rawName.includes(marker))) {
    return 'P';
  }
  return 'L';
}

export function getWibGreeting(name: string): { greeting: string; firstName: string } {
  const hourStr = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Jakarta',
    hour: 'numeric',
    hour12: false,
  }).format(new Date());
  const hour = Number(hourStr);
  let greeting = 'Selamat Pagi';
  if (hour >= 11 && hour < 15) greeting = 'Selamat Siang';
  else if (hour >= 15 && hour < 18) greeting = 'Selamat Sore';
  else if (hour >= 18 || hour < 4) greeting = 'Selamat Malam';

  const cleaned = (name || 'Sahabat PAI').trim().split(',')[0]?.trim() || 'Sahabat PAI';
  const parts = cleaned.split(/\s+/);
  const firstName =
    parts[0] && ['pak', 'bu', 'ibu', 'bapak', 'ust.', 'ustadz', 'ustadzah'].includes(parts[0].toLowerCase()) && parts[1]
      ? `${parts[0]} ${parts[1]}`
      : parts[0] || 'Sahabat PAI';
  return { greeting, firstName };
}

/* ============================================================================
 * 3D Sculpted Pastel Clay SVG Icons (PAI Emerald, Navy, Gold & Terracotta)
 * ========================================================================== */

export function ClayStudentsIcon({ className = 'h-12 w-12' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="clayNavyBack" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#3b5998" />
          <stop offset="100%" stopColor="#14274e" />
        </linearGradient>
        <linearGradient id="clayEmeraldFront" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#34d399" />
          <stop offset="100%" stopColor="#059669" />
        </linearGradient>
        <filter id="claySoftShadowS" x="-15%" y="-15%" width="130%" height="140%">
          <feDropShadow dx="0" dy="4" stdDeviation="3" floodColor="#14274e" floodOpacity="0.18" />
        </filter>
      </defs>
      <g filter="url(#claySoftShadowS)">
        <circle cx="42" cy="22" r="8" fill="url(#clayNavyBack)" />
        <path d="M31 46c0-7 5-12 11-12s11 5 11 12c0 2.5-2 4-4.5 4H35.5c-2.5 0-4.5-1.5-4.5-4z" fill="url(#clayNavyBack)" />
        <circle cx="24" cy="21" r="10" fill="url(#clayEmeraldFront)" />
        <circle cx="21" cy="18" r="3" fill="#ffffff" fillOpacity="0.28" />
        <path d="M9 48c0-8.5 6.7-14.5 15-14.5S39 39.5 39 48c0 3.2-2.5 5-5.5 5h-19C11.5 53 9 51.2 9 48z" fill="url(#clayEmeraldFront)" />
        <ellipse cx="18" cy="40" rx="4.5" ry="2" fill="#ffffff" fillOpacity="0.24" />
      </g>
    </svg>
  );
}

export function ClayClassesIcon({ className = 'h-12 w-12' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="clayKhakiBook" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#f3e7c3" />
          <stop offset="100%" stopColor="#c8b78a" />
        </linearGradient>
        <linearGradient id="clayNavyCover" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#2c4b85" />
          <stop offset="100%" stopColor="#14274e" />
        </linearGradient>
        <filter id="claySoftShadowC" x="-15%" y="-15%" width="130%" height="140%">
          <feDropShadow dx="0" dy="4" stdDeviation="3" floodColor="#14274e" floodOpacity="0.18" />
        </filter>
      </defs>
      <g filter="url(#claySoftShadowC)">
        <rect x="14" y="10" width="38" height="40" rx="10" fill="url(#clayKhakiBook)" transform="rotate(-6 33 30)" />
        <rect x="11" y="15" width="38" height="40" rx="10" fill="url(#clayNavyCover)" />
        <rect x="16" y="21" width="5" height="28" rx="2.5" fill="#ffffff" fillOpacity="0.22" />
        <rect x="25" y="23" width="17" height="5" rx="2.5" fill="#34d399" />
        <rect x="25" y="33" width="13" height="4" rx="2" fill="#e4d8b4" fillOpacity="0.85" />
        <rect x="25" y="41" width="9" height="4" rx="2" fill="#e4d8b4" fillOpacity="0.65" />
      </g>
    </svg>
  );
}

export function ClayTasksIcon({ className = 'h-12 w-12' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="clayEmeraldBag" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#34d399" />
          <stop offset="100%" stopColor="#047857" />
        </linearGradient>
        <filter id="claySoftShadowT" x="-15%" y="-15%" width="130%" height="140%">
          <feDropShadow dx="0" dy="4" stdDeviation="3" floodColor="#047857" floodOpacity="0.24" />
        </filter>
      </defs>
      <g filter="url(#claySoftShadowT)">
        <rect x="14" y="13" width="36" height="42" rx="10" fill="url(#clayEmeraldBag)" />
        <rect x="23" y="8" width="18" height="9" rx="4.5" fill="#e4d8b4" />
        <path d="M23 32l5.5 5.5 12-12" fill="none" stroke="#ffffff" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="22" y="44" width="20" height="4" rx="2" fill="#ffffff" fillOpacity="0.32" />
        <ellipse cx="22" cy="21" rx="4" ry="2" fill="#ffffff" fillOpacity="0.24" />
      </g>
    </svg>
  );
}

export function ClaySubmissionsIcon({ className = 'h-12 w-12' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="clayCoralTray" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#fb9282" />
          <stop offset="100%" stopColor="#e15b4f" />
        </linearGradient>
        <linearGradient id="clayGoldCoin" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#fde68a" />
          <stop offset="100%" stopColor="#d97706" />
        </linearGradient>
        <filter id="claySoftShadowSub" x="-15%" y="-15%" width="130%" height="140%">
          <feDropShadow dx="0" dy="4" stdDeviation="3" floodColor="#991b1b" floodOpacity="0.18" />
        </filter>
      </defs>
      <g filter="url(#claySoftShadowSub)">
        <path d="M16 25c0-4 3-7 7-7h18c4 0 7 3 7 7l4 21c1 5-2.5 9-7.5 9h-25C14.5 55 11 51 12 46l4-21z" fill="url(#clayCoralTray)" />
        <path d="M24 18c0-5 3.6-8 8-8s8 3 8 8" fill="none" stroke="#d9534f" strokeWidth="4" strokeLinecap="round" />
        <circle cx="32" cy="36" r="8" fill="url(#clayGoldCoin)" />
        <path d="M32 32v8M28.5 35.5L32 32l3.5 3.5" fill="none" stroke="#ffffff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </svg>
  );
}

export function ClayGradeIcon({ className = 'h-12 w-12' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="clayGoldBadge" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#fde047" />
          <stop offset="100%" stopColor="#d97706" />
        </linearGradient>
        <filter id="claySoftShadowG" x="-15%" y="-15%" width="130%" height="140%">
          <feDropShadow dx="0" dy="4" stdDeviation="3" floodColor="#92400e" floodOpacity="0.22" />
        </filter>
      </defs>
      <g filter="url(#claySoftShadowG)">
        <ellipse cx="26" cy="44" rx="14" ry="7" fill="#eab308" />
        <ellipse cx="26" cy="39" rx="14" ry="7" fill="#facc15" />
        <ellipse cx="38" cy="30" rx="14" ry="7" fill="#f59e0b" />
        <ellipse cx="38" cy="24" rx="14" ry="7" fill="url(#clayGoldBadge)" />
        <ellipse cx="36" cy="22" rx="6" ry="2.2" fill="#ffffff" fillOpacity="0.4" />
      </g>
    </svg>
  );
}

export function ClayTargetIcon({ className = 'h-12 w-12' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="claySkyRing" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#7dd3fc" />
          <stop offset="100%" stopColor="#0284c7" />
        </linearGradient>
        <filter id="claySoftShadowTg" x="-15%" y="-15%" width="130%" height="140%">
          <feDropShadow dx="0" dy="4" stdDeviation="3" floodColor="#0369a1" floodOpacity="0.2" />
        </filter>
      </defs>
      <g filter="url(#claySoftShadowTg)">
        <circle cx="32" cy="32" r="21" fill="url(#claySkyRing)" />
        <circle cx="32" cy="32" r="13.5" fill="#fffdf8" />
        <circle cx="32" cy="32" r="6.5" fill="#059669" />
        <circle cx="29" cy="29" r="2" fill="#ffffff" fillOpacity="0.45" />
      </g>
    </svg>
  );
}

export function ClayLightbulbIcon({ className = 'h-11 w-11' }: { className?: string }) {
  return (
    <svg viewBox="0 0 56 56" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="clayBulbGlow" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#fef08a" />
          <stop offset="100%" stopColor="#f59e0b" />
        </linearGradient>
        <filter id="claySoftShadowB" x="-15%" y="-15%" width="130%" height="140%">
          <feDropShadow dx="0" dy="3" stdDeviation="2.5" floodColor="#92400e" floodOpacity="0.22" />
        </filter>
      </defs>
      <g filter="url(#claySoftShadowB)">
        <path
          d="M28 8c-9 0-15 6.5-15 14.5 0 5.3 2.8 9.7 6.8 12.6 1.5 1.1 2.2 2.4 2.4 4.4h11.6c.2-2 .9-3.3 2.4-4.4 4-2.9 6.8-7.3 6.8-12.6C43 14.5 37 8 28 8z"
          fill="url(#clayBulbGlow)"
        />
        <ellipse cx="23" cy="17" rx="4" ry="2.2" transform="rotate(-25 23 17)" fill="#ffffff" fillOpacity="0.55" />
        <rect x="21" y="40" width="14" height="4.5" rx="2.25" fill="#94a3b8" />
        <rect x="23" y="45.5" width="10" height="4" rx="2" fill="#64748b" />
      </g>
    </svg>
  );
}

export function ClayPottedPlant({ className = 'h-20 w-16' }: { className?: string }) {
  return (
    <svg viewBox="0 0 72 88" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="clayPotTerracotta" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#f1ba8e" />
          <stop offset="100%" stopColor="#c47d4e" />
        </linearGradient>
        <linearGradient id="clayLeafSage" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#6ee7b7" />
          <stop offset="100%" stopColor="#047857" />
        </linearGradient>
        <filter id="claySoftShadowPlant" x="-15%" y="-15%" width="130%" height="140%">
          <feDropShadow dx="0" dy="4" stdDeviation="3" floodColor="#14274e" floodOpacity="0.16" />
        </filter>
      </defs>
      <g filter="url(#claySoftShadowPlant)">
        <ellipse cx="36" cy="28" rx="9" ry="18" fill="url(#clayLeafSage)" />
        <ellipse cx="22" cy="34" rx="8" ry="14" transform="rotate(-28 22 34)" fill="#10b981" />
        <ellipse cx="50" cy="34" rx="8" ry="14" transform="rotate(28 50 34)" fill="#059669" />
        <path d="M18 46h36l-4.5 27c-.5 3-3 5-6 5H28.5c-3 0-5.5-2-6-5L18 46z" fill="url(#clayPotTerracotta)" />
        <rect x="14" y="41" width="44" height="9" rx="4.5" fill="#eab083" />
        <ellipse cx="27" cy="44" rx="7" ry="1.6" fill="#ffffff" fillOpacity="0.35" />
      </g>
    </svg>
  );
}

export function ClayMosqueWallFrame({ className = 'h-24 w-24' }: { className?: string }) {
  return (
    <svg viewBox="0 0 96 96" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="clayFrameWood" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#e6c89a" />
          <stop offset="100%" stopColor="#b9935f" />
        </linearGradient>
        <linearGradient id="clayFrameSky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#dbeafe" />
          <stop offset="100%" stopColor="#d1fae5" />
        </linearGradient>
        <filter id="claySoftShadowFrame" x="-15%" y="-15%" width="130%" height="140%">
          <feDropShadow dx="0" dy="6" stdDeviation="4" floodColor="#14274e" floodOpacity="0.14" />
        </filter>
      </defs>
      <g filter="url(#claySoftShadowFrame)">
        <rect x="10" y="10" width="76" height="76" rx="18" fill="url(#clayFrameWood)" />
        <rect x="19" y="19" width="58" height="58" rx="12" fill="url(#clayFrameSky)" />
        {/* Crescent moon & star */}
        <path d="M62 29a6 6 0 1 0 5.5 8.4A5 5 0 1 1 62 29z" fill="#f59e0b" />
        {/* Stylized clay mosque dome & minaret */}
        <rect x="27" y="43" width="7" height="28" rx="2.5" fill="#14274e" />
        <path d="M26 43l4.5-7 4.5 7z" fill="#059669" />
        <path d="M36 53c0-9 6.5-15 14-15s14 6 14 15v18H36V53z" fill="#059669" />
        <rect x="31" y="59" width="38" height="14" rx="5" fill="#fffdf8" />
        <path d="M46 73v-6.5a4 4 0 0 1 8 0V73z" fill="#14274e" />
      </g>
    </svg>
  );
}

/* ============================================================================
 * Desktop Workspace Header (Greeting + Notification + Avatar ONLY — No Search Bar)
 * ========================================================================== */

export function WorkspaceDesktopHeader({
  displayName,
  subtitle,
  photoFileId,
  accountSubtitle,
  role,
  uid,
  teacherUid,
  studentId,
  classId,
  gradeLevel,
  isSimulation,
  notifications,
  readState,
  activeClasses,
  onMarkAllRead,
  onMarkSingleRead,
  onSelectNotificationTarget,
  onSendAnnouncement,
  onOpenNotificationsModal,
  onOpenProfile,
  onLogout,
  onChangePassword,
  onNotify,
  rightExtra,
}: {
  displayName: string;
  subtitle: string;
  photoFileId?: string;
  accountSubtitle: string;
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
  onOpenProfile: () => void;
  onLogout: () => void;
  onChangePassword?: () => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
  rightExtra?: React.ReactNode;
}) {
  const { greeting, firstName } = getWibGreeting(displayName);

  return (
    <header className="mb-6 hidden lg:flex lg:items-center lg:justify-between lg:gap-6">
      <div className="min-w-0">
        <div className="flex items-center gap-2.5">
          <h1 className="truncate text-[26px] font-extrabold tracking-tight text-[#14274e] xl:text-[28px]">
            {greeting}, {firstName}!
          </h1>
          <span
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-2xl bg-[#fffdf8] text-base shadow-[0_6px_14px_rgba(20,39,78,0.08),inset_0_2px_4px_rgba(255,255,255,0.95)]"
            aria-hidden="true"
          >
            👋
          </span>
        </div>
        <p className="mt-0.5 truncate text-xs font-medium text-[#14274e]/68">{subtitle}</p>
      </div>

      <div className="flex shrink-0 items-center gap-2.5">
        {rightExtra}
        <NotificationBell
          role={role}
          uid={uid}
          teacherUid={teacherUid}
          studentId={studentId}
          classId={classId}
          gradeLevel={gradeLevel}
          isSimulation={isSimulation}
          notifications={notifications}
          readState={readState}
          activeClasses={activeClasses}
          variant="header"
          onMarkAllRead={onMarkAllRead}
          onMarkSingleRead={onMarkSingleRead}
          onSelectNotificationTarget={onSelectNotificationTarget}
          onSendAnnouncement={onSendAnnouncement}
          onOpenNotificationsModal={onOpenNotificationsModal}
          onNotify={onNotify}
        />
        <HeaderAccountMenu
          photoFileId={photoFileId}
          name={displayName}
          subtitle={accountSubtitle}
          onOpenProfile={onOpenProfile}
          onChangePassword={onChangePassword}
          onLogout={onLogout}
        />
      </div>
    </header>
  );
}

/* ============================================================================
 * 3D Clay KPI Card
 * ========================================================================== */

export function ClayKpiCard({
  title,
  value,
  meta,
  metaTone = 'emerald',
  footnote,
  icon,
  onClick,
}: {
  title: string;
  value: string | number;
  meta: string;
  metaTone?: 'emerald' | 'amber' | 'navy' | 'rose';
  footnote: string;
  icon: React.ReactNode;
  onClick?: () => void;
}) {
  const metaColor =
    metaTone === 'emerald'
      ? 'text-[#059669]'
      : metaTone === 'amber'
        ? 'text-[#b45309]'
        : metaTone === 'rose'
          ? 'text-[#dc2626]'
          : 'text-[#14274e]';

  const cardInner = (
    <div className="flex h-full items-end justify-between gap-2">
      <div className="min-w-0">
        <p className="truncate text-xs font-bold text-[#14274e]/70">{title}</p>
        <p className="mt-1.5 text-[24px] font-extrabold tracking-tight text-[#14274e] tabular-nums xl:text-[26px]">
          {value}
        </p>
        <p className={`mt-2 text-[11px] font-extrabold tabular-nums ${metaColor}`}>{meta}</p>
        <p className="mt-0.5 truncate text-[11px] font-medium text-[#14274e]/55">{footnote}</p>
      </div>
      <div className="shrink-0 pb-0.5">{icon}</div>
    </div>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="clay-card block w-full p-4 text-left transition-transform duration-150 hover:-translate-y-0.5 active:translate-y-0 sm:p-5"
      >
        {cardInner}
      </button>
    );
  }

  return <div className="clay-card p-4 sm:p-5">{cardInner}</div>;
}

/* ============================================================================
 * 3D Shaded Clay Donut Chart
 * ========================================================================== */

export interface ClayDonutSegment {
  id: string;
  label: string;
  value: number;
  displayValue: string;
  color: string;
  percentLabel?: string;
}

export function ClayDonutChart({
  title,
  centerLabel,
  centerValue,
  segments,
  filterOptions,
  activeFilter,
  onFilterChange,
  emptyMessage = 'Belum ada data untuk ditampilkan.',
}: {
  title: string;
  centerLabel: string;
  centerValue: string;
  segments: ClayDonutSegment[];
  filterOptions?: Array<{ id: string; label: string }>;
  activeFilter?: string;
  onFilterChange?: (id: string) => void;
  emptyMessage?: string;
}) {
  const total = segments.reduce((acc, s) => acc + Math.max(0, s.value), 0);
  const radius = 58;
  const circumference = 2 * Math.PI * radius;

  let cumulativeOffset = 0;
  const activeSegments = segments.filter((s) => s.value > 0);

  return (
    <div className="clay-card p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-extrabold text-[#14274e]">{title}</h2>
        {filterOptions && filterOptions.length > 0 && onFilterChange && (
          <div className="inline-flex flex-wrap items-center gap-1 rounded-2xl bg-[#f5efe0] p-1 shadow-[inset_0_2px_4px_rgba(20,39,78,0.06)]">
            {filterOptions.map((opt) => {
              const active = opt.id === activeFilter;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onFilterChange(opt.id)}
                  className={`min-h-[32px] rounded-xl px-2.5 text-[11px] font-extrabold transition-all ${
                    active
                      ? 'bg-[#fffdf8] text-[#14274e] shadow-[0_3px_8px_rgba(20,39,78,0.10)]'
                      : 'text-[#14274e]/65 hover:text-[#14274e]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {total <= 0 ? (
        <div className="clay-inset mt-5 flex min-h-[190px] items-center justify-center p-5 text-center text-xs font-semibold text-[#14274e]/65">
          {emptyMessage}
        </div>
      ) : (
        <div className="mt-5 flex flex-col items-center gap-6 sm:flex-row sm:items-center">
          {/* 3D Clay Shaded Donut SVG */}
          <div className="relative h-44 w-44 shrink-0">
            <svg viewBox="0 0 160 160" className="h-full w-full -rotate-90" aria-hidden="true">
              <defs>
                <filter id="donutClayDepth" x="-20%" y="-20%" width="140%" height="140%">
                  <feDropShadow dx="0" dy="5" stdDeviation="4" floodColor="#14274e" floodOpacity="0.16" />
                </filter>
              </defs>
              {/* Soft inset ring track */}
              <circle
                cx="80"
                cy="80"
                r={radius}
                fill="none"
                stroke="#ede4cc"
                strokeWidth="26"
              />
              <g filter="url(#donutClayDepth)">
                {activeSegments.map((seg) => {
                  const ratio = Math.max(0, seg.value) / total;
                  const segLen = Math.max(2, ratio * circumference);
                  const dashArray = `${segLen} ${circumference - segLen}`;
                  const dashOffset = -cumulativeOffset;
                  cumulativeOffset += ratio * circumference;
                  return (
                    <circle
                      key={seg.id}
                      cx="80"
                      cy="80"
                      r={radius}
                      fill="none"
                      stroke={seg.color}
                      strokeWidth="26"
                      strokeDasharray={dashArray}
                      strokeDashoffset={dashOffset}
                    />
                  );
                })}
              </g>
              {/* Subtle specular inner bevel */}
              <circle
                cx="80"
                cy="80"
                r={radius + 6}
                fill="none"
                stroke="#ffffff"
                strokeOpacity="0.28"
                strokeWidth="3"
              />
            </svg>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-4 text-center">
              <span className="text-[11px] font-bold text-[#14274e]/60">{centerLabel}</span>
              <span className="mt-0.5 text-xl font-extrabold tracking-tight text-[#14274e] tabular-nums">
                {centerValue}
              </span>
            </div>
          </div>

          {/* Right Breakdown List */}
          <div className="w-full min-w-0 flex-1 space-y-2.5">
            {segments.map((seg) => {
              const pct = total > 0 ? Math.round((Math.max(0, seg.value) / total) * 100) : 0;
              return (
                <div key={seg.id} className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className="h-3 w-3 shrink-0 rounded-full shadow-[inset_0_1px_2px_rgba(255,255,255,0.7),0_2px_4px_rgba(20,39,78,0.16)]"
                      style={{ backgroundColor: seg.color }}
                      aria-hidden="true"
                    />
                    <span className="truncate font-bold text-[#14274e]/85">{seg.label}</span>
                  </div>
                  <div className="flex shrink-0 items-center gap-2.5 tabular-nums">
                    <span className="font-extrabold text-[#14274e]">{seg.displayValue}</span>
                    <span className="w-9 text-right text-[11px] font-bold text-[#14274e]/55">
                      {seg.percentLabel ?? `${pct}%`}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
 * Animated Gender-Matched 3D Clay Character + Bottom Sage Tip Banner
 * ========================================================================== */

export function ClayCharacterTipCard({
  role,
  gender,
  tipTitle,
  tipBody,
  tipActionLabel,
  onTipAction,
  altName,
}: {
  role: 'TEACHER' | 'STUDENT';
  gender: 'L' | 'P';
  tipTitle: string;
  tipBody: string;
  tipActionLabel?: string;
  onTipAction?: () => void;
  altName?: string;
}) {
  const shouldReduceMotion = useReducedMotion();

  const characterSrc =
    role === 'STUDENT'
      ? gender === 'P'
        ? clayDeskGirlStudent
        : clayDeskBoyStudent
      : gender === 'P'
        ? clayDeskFemaleTeacher
        : clayDeskMaleTeacher;

  const characterAlt =
    role === 'STUDENT'
      ? gender === 'P'
        ? `Ilustrasi 3D Siswi SMA ${altName || 'PAI Digital'}`
        : `Ilustrasi 3D Siswa SMA ${altName || 'PAI Digital'}`
      : gender === 'P'
        ? `Ilustrasi 3D Ibu Guru PAI ${altName || ''}`.trim()
        : `Ilustrasi 3D Bapak Guru PAI ${altName || ''}`.trim();

  return (
    <div className="relative flex min-h-[296px] flex-col justify-end overflow-visible pt-4">
      {/* Wall art & plant accents matching the studio clay composition */}
      <motion.div
        aria-hidden="true"
        animate={shouldReduceMotion ? undefined : { y: [0, -3, 0] }}
        transition={{ duration: 4.5, repeat: Infinity, ease: 'easeInOut' }}
        className="pointer-events-none absolute top-2 right-2 hidden sm:block"
      >
        <ClayMosqueWallFrame className="h-20 w-20 opacity-95" />
      </motion.div>

      <motion.div
        aria-hidden="true"
        animate={shouldReduceMotion ? undefined : { y: [0, -2, 0] }}
        transition={{ duration: 3.8, repeat: Infinity, ease: 'easeInOut', delay: 0.4 }}
        className="pointer-events-none absolute bottom-20 left-2 z-10 hidden sm:block"
      >
        <ClayPottedPlant className="h-16 w-14 opacity-95" />
      </motion.div>

      {/* Seated 3D Clay Character */}
      <div className="relative z-10 mx-auto -mb-9 flex w-full max-w-[270px] justify-center sm:mr-4 sm:ml-auto">
        <motion.img
          src={characterSrc}
          alt={characterAlt}
          animate={shouldReduceMotion ? undefined : { y: [0, -5, 0] }}
          transition={{ duration: 3.6, repeat: Infinity, ease: 'easeInOut' }}
          className="h-[235px] w-auto select-none object-contain drop-shadow-[0_16px_26px_rgba(20,39,78,0.18)]"
          draggable={false}
        />
      </div>

      {/* Bottom Olive-Sage Clay Tips Banner */}
      <div className="clay-banner-sage relative z-20 p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <ClayLightbulbIcon className="h-10 w-10 shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-extrabold text-[#14274e]">{tipTitle}</p>
              {tipActionLabel && onTipAction && (
                <button
                  type="button"
                  onClick={onTipAction}
                  className="clay-btn-soft min-h-[30px] rounded-xl px-2.5 text-[11px] font-extrabold text-[#047857]"
                >
                  {tipActionLabel}
                </button>
              )}
            </div>
            <p className="mt-1 text-xs leading-relaxed font-semibold text-[#14274e]/80">
              {tipBody}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
