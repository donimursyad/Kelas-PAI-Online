import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CBT_CONFIG } from '../../config/cbtConfig';
import type { OptionLetter } from '../../data/cbtQuestionBank';
import { auth } from '../../lib/firebase';
import { computeUhEffectiveScore, isPracticeOnlyAssessment } from '../../lib/gradingEngine';
import { saveUhAttemptDraftToSql } from '../../services/firestoreService';
import type {
  ActiveSession,
  AssessmentRecord,
  AssessmentScoreRecord,
  ClassDeadlineRecord,
  GradeLevel,
  PracticeAttemptRecord,
  StudentRecord,
  UhAttemptRecord,
  UhQuestionRecord,
} from '../../types/domain';
import { CbtConfirmSubmitModal } from './CbtConfirmSubmitModal';
import { CbtExamListPage } from './CbtExamListPage';
import { CbtHeader } from './CbtHeader';
import { CbtInstructionsPage } from './CbtInstructionsPage';
import { CbtQuestionPage } from './CbtQuestionPage';
import { CbtResultPage } from './CbtResultPage';
import {
  buildRenderedCbtQuestions,
  type CbtExamCardItem,
  type CbtPageStage,
  type CbtPracticeFeedbackItem,
  type CbtRenderedQuestion,
  type CbtResultSummary,
} from './types';
import { getClockSkewMs, getServerNowMs, syncServerClock } from '../../lib/serverClock';

interface CbtModuleProps {
  session: ActiveSession;
  student: StudentRecord;
  activeClassId: string;
  activeGradeLevel?: GradeLevel;
  selectedSemesterId: string;
  kkm: number;
  isReadOnlyArchive: boolean;
  assessments: AssessmentRecord[];
  deadlines: ClassDeadlineRecord[];
  uhQuestions: UhQuestionRecord[];
  ownScores: AssessmentScoreRecord[];
  ownUhAttempts: UhAttemptRecord[];
  uhAnswerKeys?: import('../../types/domain').UhAnswerKeyRecord[];
  remedialDays?: number;
  ownPracticeAttempts: PracticeAttemptRecord[];
  onRecordUhAttempt: (
    attempt: UhAttemptRecord,
    autoScoreRecord?: AssessmentScoreRecord,
    skipFirestoreWrite?: boolean
  ) => Promise<void>;
  onRecordPracticeAttempt: (practice: PracticeAttemptRecord) => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
  onActiveExamLockChange?: (locked: boolean) => void;
}

interface StoredDraftPayload {
  answers: Record<string, OptionLetter>;
  flaggedIds: string[];
  currentIndex: number;
  seed: string;
}

function getDraftStorageKey(scopeKey: string): string {
  return `pai_cbt_draft_${scopeKey}`;
}

function readLocalDraft(scopeKey: string): StoredDraftPayload | null {
  try {
    const raw = localStorage.getItem(getDraftStorageKey(scopeKey));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredDraftPayload>;
    return {
      answers: parsed.answers && typeof parsed.answers === 'object' ? parsed.answers : {},
      flaggedIds: Array.isArray(parsed.flaggedIds) ? parsed.flaggedIds : [],
      currentIndex: typeof parsed.currentIndex === 'number' ? parsed.currentIndex : 0,
      seed: typeof parsed.seed === 'string' ? parsed.seed : scopeKey,
    };
  } catch {
    return null;
  }
}

function writeLocalDraft(scopeKey: string, payload: StoredDraftPayload): void {
  try {
    localStorage.setItem(getDraftStorageKey(scopeKey), JSON.stringify(payload));
  } catch {
    // Abaikan jika storage browser penuh
  }
}

function clearLocalDraft(scopeKey: string): void {
  try {
    localStorage.removeItem(getDraftStorageKey(scopeKey));
  } catch {
    // Abaikan
  }
}

export function CbtModule({
  session,
  student,
  activeClassId,
  activeGradeLevel,
  selectedSemesterId,
  kkm,
  isReadOnlyArchive,
  assessments,
  deadlines,
  uhQuestions,
  ownScores,
  ownUhAttempts,
  uhAnswerKeys,
  remedialDays,
  ownPracticeAttempts,
  onRecordUhAttempt,
  onRecordPracticeAttempt,
  onNotify,
  onActiveExamLockChange,
}: CbtModuleProps) {
  const [stage, setStage] = useState<CbtPageStage>('LIST');
  const [selectedCard, setSelectedCard] = useState<CbtExamCardItem | null>(null);
  // Pratinjau Owner: hasil per soal ulangan yang sudah selesai (tidak pernah tampil untuk siswa)
  const [ownerReviewCard, setOwnerReviewCard] = useState<CbtExamCardItem | null>(null);

  const [activeAttempt, setActiveAttempt] = useState<UhAttemptRecord | null>(null);
  const [renderedQuestions, setRenderedQuestions] = useState<CbtRenderedQuestion[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answersByQId, setAnswersByQId] = useState<Record<string, OptionLetter>>({});
  const [flaggedIds, setFlaggedIds] = useState<string[]>([]);
  const [navPanelOpen, setNavPanelOpen] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches
  );
  const [draftSeed, setDraftSeed] = useState('');

  const [startingBusy, setStartingBusy] = useState(false);
  const [submittingBusy, setSubmittingBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [checkingPracticeQId, setCheckingPracticeQId] = useState<string | null>(null);
  const [practiceFeedbackMap, setPracticeFeedbackMap] = useState<
    Record<string, CbtPracticeFeedbackItem>
  >({});
  const [resultSummary, setResultSummary] = useState<CbtResultSummary | null>(null);

  const fiveMinWarnedRef = useRef(false);
  const autoSubmitTriggeredRef = useRef(false);
  const latestFinishExamRef = useRef<(autoSubmitted?: boolean) => Promise<void>>(async () => {});
  const lastRemoteDraftSyncMsRef = useRef<number>(0);
  // Draf terakhir yang belum sempat dikirim ke server (dikirim setelah 20 detik, saat tab ditutup, atau saat selesai)
  const pendingRemoteDraftRef = useRef<{
    attemptId: string;
    answers: Record<string, string>;
    flagged: string[];
  } | null>(null);
  const remoteDraftTimerRef = useRef<number | null>(null);

  const remoteDraftInFlightRef = useRef(false);
  // Setiap jawaban dikirim ke server saat dijawab. Pengiriman dilakukan berurutan agar
  // draf terbaru selalu yang tersimpan. Jika gagal (misalnya koneksi putus), dicoba ulang.
  const flushRemoteDraft = useCallback(async () => {
    if (remoteDraftInFlightRef.current) return;
    remoteDraftInFlightRef.current = true;
    try {
      while (pendingRemoteDraftRef.current) {
        const pending = pendingRemoteDraftRef.current;
        pendingRemoteDraftRef.current = null;
        try {
          await saveUhAttemptDraftToSql(pending.attemptId, pending.answers, pending.flagged);
          lastRemoteDraftSyncMsRef.current = Date.now();
        } catch {
          // Gagal sementara: simpan kembali dan coba lagi sebentar lagi. Draf lokal tetap aman.
          if (!pendingRemoteDraftRef.current) pendingRemoteDraftRef.current = pending;
          break;
        }
      }
    } finally {
      remoteDraftInFlightRef.current = false;
    }
    if (pendingRemoteDraftRef.current && remoteDraftTimerRef.current === null) {
      remoteDraftTimerRef.current = window.setTimeout(() => {
        remoteDraftTimerRef.current = null;
        void flushRemoteDraft();
      }, 3000);
    }
  }, []);

  // Kirim draf terakhir saat tab ditutup, berpindah aplikasi, atau halaman dilepas
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushRemoteDraft();
    };
    const onPageHide = () => flushRemoteDraft();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
      flushRemoteDraft();
    };
  }, [flushRemoteDraft]);

  // Beri tahu layout induk agar menutup bilah samping saat UH Daring sedang berlangsung
  useEffect(() => {
    onActiveExamLockChange?.(stage === 'EXAM' && selectedCard?.mode === 'UH');
    return () => onActiveExamLockChange?.(false);
  }, [stage, selectedCard, onActiveExamLockChange]);

  // Bangun daftar kartu Latihan Soal & Ulangan Harian untuk kelas & semester aktif
  const examCards = useMemo<CbtExamCardItem[]>(() => {
    const cards: CbtExamCardItem[] = [];
    const nowMs = Date.now();

    const targetGrade = activeGradeLevel || student.activeGradeLevel;
    const publishedList = assessments.filter(
      (a) =>
        a.semesterId === selectedSemesterId &&
        a.gradeLevel === targetGrade &&
        a.isPublished &&
        !a.deletedAtIso
    );

    // 1. Latihan Soal Mandiri
    for (const ass of publishedList) {
      const isDedicatedPractice = isPracticeOnlyAssessment(ass);
      const practiceQs = uhQuestions.filter(
        (q) => q.assessmentId === ass.assessmentId && q.packetType === 'LATIHAN'
      );
      if (!isDedicatedPractice && practiceQs.length === 0) continue;

      const dl = deadlines.find(
        (d) => d.assessmentId === ass.assessmentId && d.classId === activeClassId
      );
      const pracRec = ownPracticeAttempts.find((p) => p.assessmentId === ass.assessmentId);
      const localDraft = readLocalDraft(`latihan_${ass.assessmentId}_${student.studentId}`);
      const hasOngoingDraft = Boolean(localDraft && Object.keys(localDraft.answers).length > 0);
      const isLockedFuture = Boolean(dl?.openAtIso && new Date(dl.openAtIso).getTime() > nowMs);

      cards.push({
        assessment: ass,
        mode: 'LATIHAN',
        attemptKind: 'LATIHAN',
        questionCount: practiceQs.length,
        durationMinutes: 0,
        status: hasOngoingDraft
          ? 'SEDANG_DIKERJAKAN'
          : pracRec && pracRec.attemptCount > 0
            ? 'SELESAI'
            : 'BELUM_DIKERJAKAN',
        deadline: dl,
        isLockedFuture,
        isMethodLuring: false,
        practiceRecord: pracRec,
      });
    }

    // 2. Ulangan Harian Resmi
    for (const ass of publishedList) {
      if (ass.type !== 'UH' || isPracticeOnlyAssessment(ass)) continue;
      const dl = deadlines.find(
        (d) => d.assessmentId === ass.assessmentId && d.classId === activeClassId
      );
      const sc = ownScores.find((s) => s.assessmentId === ass.assessmentId);
      const mainAttempt = ownUhAttempts.find(
        (at) =>
          at.assessmentId === ass.assessmentId &&
          at.attemptKind === 'UTAMA' &&
          at.status !== 'DIBATALKAN_GURU'
      );
      const remAttempt = ownUhAttempts.find(
        (at) =>
          at.assessmentId === ass.assessmentId &&
          at.attemptKind === 'REMEDIAL' &&
          at.status !== 'DIBATALKAN_GURU'
      );
      const isLockedFuture = Boolean(dl?.openAtIso && new Date(dl.openAtIso).getTime() > nowMs);
      const eligibleRemedial =
        !isReadOnlyArchive &&
        !isLockedFuture &&
        ass.uhMethod === 'DARING' &&
        ass.autoRemedialEnabled &&
        Boolean(sc) &&
        (sc?.originalScore ?? 100) < kkm &&
        sc?.remedialScore === undefined &&
        (!remAttempt || remAttempt.status === 'BERJALAN');

      const attemptKind: 'UTAMA' | 'REMEDIAL' = eligibleRemedial ? 'REMEDIAL' : 'UTAMA';
      // Ulangan susulan: belum pernah ada upaya dan tenggat diperpanjang setelah lewat
      const isSusulan = attemptKind === 'UTAMA' && !mainAttempt && Boolean(dl?.susulanSejakIso);
      const relevantAttempt = attemptKind === 'REMEDIAL' ? remAttempt : mainAttempt;

      const dedicatedRemedialQs = uhQuestions.filter(
        (q) => q.assessmentId === ass.assessmentId && q.packetType === 'REMEDIAL'
      );
      const mainQs = uhQuestions.filter(
        (q) => q.assessmentId === ass.assessmentId && q.packetType === 'UTAMA'
      );
      const effectiveQs =
        attemptKind === 'REMEDIAL' && dedicatedRemedialQs.length > 0
          ? dedicatedRemedialQs
          : mainQs;

      let status: CbtExamCardItem['status'] = 'BELUM_DIKERJAKAN';
      if (relevantAttempt?.status === 'BERJALAN') {
        status = 'SEDANG_DIKERJAKAN';
      } else if (
        relevantAttempt?.status === 'TERKIRIM' ||
        relevantAttempt?.status === 'OTOMATIS_TERKIRIM' ||
        (attemptKind === 'UTAMA' &&
          Boolean(sc) &&
          !(
            !mainAttempt &&
            ownUhAttempts.some(
              (at) =>
                at.assessmentId === ass.assessmentId &&
                at.attemptKind === 'UTAMA' &&
                at.status === 'DIBATALKAN_GURU'
            )
          ))
      ) {
        status = 'SELESAI';
      }

      cards.push({
        assessment: ass,
        mode: 'UH',
        attemptKind,
        questionCount: effectiveQs.length,
        durationMinutes: ass.durationMinutes || CBT_CONFIG.defaultUhDurationMinutes,
        status,
        deadline:
          attemptKind === 'REMEDIAL' && dl?.dueAtIso
            ? {
                ...dl,
                dueAtIso: new Date(
                  Date.parse(dl.dueAtIso) + (remedialDays ?? 7) * 86400000
                ).toISOString(),
              }
            : dl,
        isLockedFuture,
        isMethodLuring: ass.uhMethod === 'LURING',
        activeAttempt: relevantAttempt,
        scoreRecord: sc,
        eligibleRemedial,
        isSusulan,
      });
    }

    return cards;
  }, [
    assessments,
    selectedSemesterId,
    student.activeGradeLevel,
    student.studentId,
    uhQuestions,
    deadlines,
    activeClassId,
    ownPracticeAttempts,
    ownScores,
    ownUhAttempts,
    isReadOnlyArchive,
    kkm,
  ]);

  const activeScopeKey = useMemo(() => {
    if (!selectedCard) return '';
    if (selectedCard.mode === 'UH' && activeAttempt) {
      return `uh_${activeAttempt.attemptId}`;
    }
    return `latihan_${selectedCard.assessment.assessmentId}_${student.studentId}`;
  }, [selectedCard, activeAttempt, student.studentId]);

  const persistCurrentDraft = useCallback(
    (
      nextAnswers: Record<string, OptionLetter>,
      nextFlagged: string[],
      nextIdx: number,
      seedVal: string
    ) => {
      if (!activeScopeKey) return;
      writeLocalDraft(activeScopeKey, {
        answers: nextAnswers,
        flaggedIds: nextFlagged,
        currentIndex: nextIdx,
        seed: seedVal,
      });

      // Sinkronisasi ke SQL untuk UH Daring aktif: setiap jawaban langsung dikirim ke server
      if (selectedCard?.mode === 'UH' && activeAttempt && !session.isSimulation) {
        pendingRemoteDraftRef.current = {
          attemptId: activeAttempt.attemptId,
          answers: nextAnswers,
          flagged: nextFlagged,
        };
        // Klik beruntun digabung: pengiriman paling cepat tiap 2 detik, draf terbaru yang dikirim
        if (remoteDraftTimerRef.current === null) {
          remoteDraftTimerRef.current = window.setTimeout(() => {
            remoteDraftTimerRef.current = null;
            void flushRemoteDraft();
          }, 2000);
        }
      }
    },
    [activeScopeKey, selectedCard, activeAttempt, session.isSimulation, flushRemoteDraft]
  );

  // Hitung mundur timer & peringatan 5 menit + pengumpulan otomatis saat habis (Mode UH)
  useEffect(() => {
    if (stage !== 'EXAM' || selectedCard?.mode !== 'UH' || !activeAttempt) return;

    const tick = () => {
      const diffSec = Math.max(
        0,
        Math.floor((new Date(activeAttempt.mustSubmitByIso).getTime() - getServerNowMs()) / 1000)
      );
      setRemainingSeconds(diffSec);

      if (
        diffSec > 0 &&
        diffSec <= CBT_CONFIG.uhWarningThresholdSeconds &&
        !fiveMinWarnedRef.current
      ) {
        fiveMinWarnedRef.current = true;
        onNotify(
          'info',
          'Peringatan: Sisa waktu Ulangan Harian tinggal 5 menit lagi! Segera periksa jawaban Anda.'
        );
      }

      if (diffSec <= 0 && !autoSubmitTriggeredRef.current) {
        autoSubmitTriggeredRef.current = true;
        const jitterMs = Math.floor(Math.random() * 3000);
        setTimeout(() => {
          void latestFinishExamRef.current(true);
        }, jitterMs);
      }
    };

    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [stage, selectedCard, activeAttempt, onNotify]);

  const beginExamSession = useCallback(
    async (card: CbtExamCardItem, forceResetDraft = false) => {
      if (startingBusy) return;
      setStartingBusy(true);

      try {
        const isUh = card.mode === 'UH';
        let rawQs: UhQuestionRecord[] = [];
        if (!isUh) {
          rawQs = uhQuestions.filter(
            (q) => q.assessmentId === card.assessment.assessmentId && q.packetType === 'LATIHAN'
          );
        } else if (card.attemptKind === 'REMEDIAL') {
          const dedicated = uhQuestions.filter(
            (q) => q.assessmentId === card.assessment.assessmentId && q.packetType === 'REMEDIAL'
          );
          rawQs =
            dedicated.length > 0
              ? dedicated
              : uhQuestions.filter(
                  (q) =>
                    q.assessmentId === card.assessment.assessmentId && q.packetType === 'UTAMA'
                );
        } else {
          rawQs = uhQuestions.filter(
            (q) => q.assessmentId === card.assessment.assessmentId && q.packetType === 'UTAMA'
          );
        }

        if (rawQs.length === 0) {
          onNotify('error', 'Butir soal untuk paket ini belum tersedia.');
          return;
        }

        // Jam server menentukan tenggat. Percobaan baru tidak bisa dibuat setelah tenggat.
        await syncServerClock();
        const dueMs = card.deadline?.dueAtIso ? Date.parse(card.deadline.dueAtIso) : NaN;
        const sudahBerjalan = ownUhAttempts.some(
          (at) =>
            at.assessmentId === card.assessment.assessmentId &&
            at.attemptKind === card.attemptKind &&
            at.status === 'BERJALAN'
        );
        if (!sudahBerjalan && !Number.isNaN(dueMs) && getServerNowMs() > dueMs) {
          onNotify('error', 'Tenggat sudah lewat. Ujian ini tidak bisa dimulai lagi.');
          return;
        }
        if (Math.abs(getClockSkewMs()) > 120000) {
          onNotify(
            'info',
            'Jam perangkat Anda berbeda cukup jauh dari jam server. Waktu ujian mengikuti jam server.'
          );
        }

        let resolvedAttempt: UhAttemptRecord | null = null;
        let scopeKey = `latihan_${card.assessment.assessmentId}_${student.studentId}`;

        if (isUh) {
          const existingRunning = ownUhAttempts.find(
            (at) =>
              at.assessmentId === card.assessment.assessmentId &&
              at.attemptKind === card.attemptKind &&
              at.status === 'BERJALAN'
          );
          const nowMs = getServerNowMs();
          const batasTenggatMs = Number.isNaN(dueMs) ? Infinity : dueMs;
          resolvedAttempt =
            existingRunning || {
              attemptId: `att_${card.assessment.assessmentId}_${student.studentId}_${card.attemptKind}_${nowMs}`,
              assessmentId: card.assessment.assessmentId,
              semesterId: selectedSemesterId,
              classId: activeClassId,
              studentId: student.studentId,
              studentUid: student.studentUid || auth.currentUser?.uid || '',
              teacherUid: session.teacherOwnerUid,
              attemptKind: card.attemptKind === 'REMEDIAL' ? 'REMEDIAL' : 'UTAMA',
              status: 'BERJALAN',
              startedAtIso: new Date(nowMs).toISOString(),
              mustSubmitByIso: new Date(
                Math.min(
                  nowMs + (card.durationMinutes || CBT_CONFIG.defaultUhDurationMinutes) * 60 * 1000,
                  batasTenggatMs
                )
              ).toISOString(),
            };

          if (!existingRunning) {
            await onRecordUhAttempt(resolvedAttempt);
          }
          scopeKey = `uh_${resolvedAttempt.attemptId}`;
        } else if (forceResetDraft) {
          clearLocalDraft(scopeKey);
        }

        const existingLocalDraft = forceResetDraft ? null : readLocalDraft(scopeKey);
        const seed =
          existingLocalDraft?.seed ||
          (resolvedAttempt
            ? resolvedAttempt.attemptId
            : `${card.assessment.assessmentId}_${student.studentId}_${Date.now()}`);

        const builtQuestions = buildRenderedCbtQuestions(rawQs, {
          shuffleQuestions: CBT_CONFIG.shuffleQuestions || Boolean(card.assessment.shuffleQuestions),
          shuffleOptions: CBT_CONFIG.shuffleOptions,
          seed,
        });

        const initialAnswers: Record<string, OptionLetter> =
          existingLocalDraft?.answers ||
          ((resolvedAttempt?.draftAnswers as Record<string, OptionLetter> | undefined) || {});
        const initialFlagged: string[] =
          existingLocalDraft?.flaggedIds || resolvedAttempt?.flaggedQuestionIds || [];
        const initialIdx = Math.min(
          Math.max(0, existingLocalDraft?.currentIndex || 0),
          Math.max(0, builtQuestions.length - 1)
        );

        writeLocalDraft(scopeKey, {
          answers: initialAnswers,
          flaggedIds: initialFlagged,
          currentIndex: initialIdx,
          seed,
        });

        fiveMinWarnedRef.current = false;
        autoSubmitTriggeredRef.current = false;
        setActiveAttempt(resolvedAttempt);
        setRenderedQuestions(builtQuestions);
        setAnswersByQId(initialAnswers);
        setFlaggedIds(initialFlagged);
        setCurrentIndex(initialIdx);
        setDraftSeed(seed);
        setPracticeFeedbackMap({});
        setResultSummary(null);
        setConfirmOpen(false);
        setStage('EXAM');
      } catch {
        onNotify(
          'error',
          'Gagal memulai sesi ujian di server. Periksa koneksi internet Anda lalu coba lagi.'
        );
      } finally {
        setStartingBusy(false);
      }
    },
    [
      startingBusy,
      uhQuestions,
      student.studentId,
      student.studentUid,
      ownUhAttempts,
      selectedSemesterId,
      activeClassId,
      session.teacherOwnerUid,
      onRecordUhAttempt,
      onNotify,
    ]
  );

  // Konversi huruf tampilan (A–E setelah opsional shuffleOptions) ke huruf kanonik server
  const mapAnswersToCanonical = useCallback(
    (displayAnswers: Record<string, OptionLetter>): Record<string, string> => {
      const canonicalMap: Record<string, string> = {};
      for (const q of renderedQuestions) {
        const chosenDisp = displayAnswers[q.questionId];
        if (!chosenDisp) continue;
        const optObj = q.options.find((o) => o.displayLetter === chosenDisp);
        if (optObj) {
          canonicalMap[q.questionId] = optObj.canonicalLetter;
        }
      }
      return canonicalMap;
    },
    [renderedQuestions]
  );

  const handleSelectOption = useCallback(
    async (questionId: string, chosenDisplayLetter: OptionLetter) => {
      const nextAnswers = { ...answersByQId, [questionId]: chosenDisplayLetter };
      setAnswersByQId(nextAnswers);
      persistCurrentDraft(nextAnswers, flaggedIds, currentIndex, draftSeed);

      // Mode 1: Latihan Soal — langsung tampilkan benar/salah + pembahasan singkat
      if (
        selectedCard?.mode === 'LATIHAN' &&
        CBT_CONFIG.showExplanationImmediatelyInPractice
      ) {
        const question = renderedQuestions.find((q) => q.questionId === questionId);
        const optObj = question?.options.find((o) => o.displayLetter === chosenDisplayLetter);
        if (!optObj) return;

        setCheckingPracticeQId(questionId);
        try {
          const idToken =
            !session.isSimulation && auth.currentUser
              ? await auth.currentUser.getIdToken().catch(() => undefined)
              : undefined;

          const res = await fetch('/api/uh/check-practice-answer', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              assessmentId: selectedCard.assessment.assessmentId,
              questionId,
              selectedOption: optObj.canonicalLetter,
              idToken,
              isSimulation: session.isSimulation,
            }),
          });
          const body = (await res.json().catch(() => ({}))) as {
            status?: string;
            data?: {
              questionId: string;
              isCorrect: boolean;
              correctOption: OptionLetter;
              explanation: string;
            };
          };

          if (res.ok && body.status === 'ok' && body.data) {
            const payload = body.data;
            setPracticeFeedbackMap((prev) => ({
              ...prev,
              [questionId]: {
                questionId,
                isCorrect: payload.isCorrect,
                correctCanonicalLetter: payload.correctOption,
                explanation: payload.explanation || '',
              },
            }));
          }
        } catch {
          // Tetap biarkan pilihan tersimpan di state & localStorage
        } finally {
          setCheckingPracticeQId((curr) => (curr === questionId ? null : curr));
        }
      }
    },
    [
      answersByQId,
      flaggedIds,
      currentIndex,
      draftSeed,
      persistCurrentDraft,
      selectedCard,
      renderedQuestions,
      session.isSimulation,
    ]
  );

  const handleToggleFlag = useCallback(
    (questionId: string) => {
      const exists = flaggedIds.includes(questionId);
      const nextFlagged = exists
        ? flaggedIds.filter((id) => id !== questionId)
        : [...flaggedIds, questionId];
      setFlaggedIds(nextFlagged);
      persistCurrentDraft(answersByQId, nextFlagged, currentIndex, draftSeed);
    },
    [flaggedIds, answersByQId, currentIndex, draftSeed, persistCurrentDraft]
  );

  const handleJumpToIndex = useCallback(
    (nextIdx: number) => {
      const clamped = Math.min(Math.max(0, nextIdx), Math.max(0, renderedQuestions.length - 1));
      setCurrentIndex(clamped);
      window.setTimeout(() => {
        document
          .getElementById('cbt-soal-atas')
          ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 50);
      persistCurrentDraft(answersByQId, flaggedIds, clamped, draftSeed);
    },
    [renderedQuestions.length, answersByQId, flaggedIds, draftSeed, persistCurrentDraft]
  );

  const handleFinishExam = useCallback(
    async (autoSubmitted = false) => {
      if (!selectedCard || submittingBusy) return;
      setSubmittingBusy(true);
      setConfirmOpen(false);

      try {
        const canonicalAnswers = mapAnswersToCanonical(answersByQId);
        const questionIds = renderedQuestions.map((q) => q.questionId);
        const requestId =
          selectedCard.mode === 'UH' && activeAttempt
            ? `req_uh_${activeAttempt.attemptId}`
            : `req_lat_${selectedCard.assessment.assessmentId}_${Date.now()}`;

        const idToken =
          !session.isSimulation && auth.currentUser
            ? await auth.currentUser.getIdToken().catch(() => undefined)
            : undefined;

        const res = await fetch('/api/uh/submit-attempt', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            requestId,
            assessmentId: selectedCard.assessment.assessmentId,
            questionIds,
            answers: canonicalAnswers,
            mode: selectedCard.mode,
            ...(activeAttempt ? { mustSubmitByIso: activeAttempt.mustSubmitByIso } : {}),
            autoSubmitted,
            idToken,
            isSimulation: session.isSimulation,
            ...(activeAttempt
              ? {
                  attemptId: activeAttempt.attemptId,
                  attemptKind: activeAttempt.attemptKind,
                }
              : {}),
            studentId: student.studentId,
            classId: activeClassId,
            semesterId: selectedSemesterId,
          }),
        });

        const body = (await res.json().catch(() => ({}))) as {
          status?: string;
          message?: string;
          data?: {
            computedScore: number;
            effectiveScore?: number;
            isPublishedToStudent?: boolean;
            scorePersistedToFirestore?: boolean;
            attemptPersistedToFirestore?: boolean;
            correctCount?: number;
            wrongCount?: number;
            unansweredCount?: number;
            totalQuestions?: number;
            submittedAtIso: string;
            status: 'TERKIRIM' | 'OTOMATIS_TERKIRIM';
            practiceFeedback?: Array<{
              questionId: string;
              isCorrect: boolean;
              correctOption: OptionLetter;
              explanation: string;
            }>;
          };
        };

        if (!res.ok || body.status !== 'ok' || !body.data) {
          onNotify(
            'error',
            body.message ||
              'Gagal mengumpulkan jawaban ke server. Jangan tutup halaman, jawaban Anda tersimpan lokal.'
          );
          return;
        }

        const data = body.data;
        const answeredCount = Object.keys(canonicalAnswers).length;
        const correctCount = data.correctCount ?? 0;
        const wrongCount = data.wrongCount ?? Math.max(0, answeredCount - correctCount);
        const unansweredCount =
          data.unansweredCount ?? Math.max(0, questionIds.length - answeredCount);

        if (selectedCard.mode === 'UH' && activeAttempt) {
          const completedAttempt: UhAttemptRecord = {
            ...activeAttempt,
            studentUid: activeAttempt.studentUid || student.studentUid || auth.currentUser?.uid || '',
            status: data.status,
            submittedAtIso: data.submittedAtIso,
            computedScore: data.computedScore,
            submitRequestId: requestId,
          };

          const dl = deadlines.find(
            (d) =>
              d.assessmentId === selectedCard.assessment.assessmentId &&
              d.classId === activeClassId
          );
          const prevScore = ownScores.find(
            (s) => s.assessmentId === selectedCard.assessment.assessmentId
          );
          const resolvedPublished = true; // Nilai CBT langsung terbit ke siswa

          let scoreRecord: AssessmentScoreRecord;
          if (activeAttempt.attemptKind === 'REMEDIAL' && prevScore) {
            const eff =
              data.effectiveScore ??
              computeUhEffectiveScore(prevScore.originalScore, data.computedScore, kkm);
            scoreRecord = {
              ...prevScore,
              remedialScore: data.computedScore,
              effectiveScore: eff,
              isPublishedToStudent: resolvedPublished,
            };
          } else {
            scoreRecord = {
              scoreId: `${selectedCard.assessment.assessmentId}_${student.studentId}`,
              assessmentId: selectedCard.assessment.assessmentId,
              assessmentType: 'UH',
              semesterId: selectedSemesterId,
              classId: activeClassId,
              studentId: student.studentId,
              studentUid: student.studentUid || auth.currentUser?.uid || '',
              teacherUid: session.teacherOwnerUid,
              rawScore: data.computedScore,
              penaltyAppliedPercent: 0,
              originalScore: data.computedScore,
              effectiveScore: data.effectiveScore ?? data.computedScore,
              teacherComment: 'Dinilai otomatis oleh sistem CBT PAI.',
              isPublishedToStudent: resolvedPublished,
            };
          }

          await onRecordUhAttempt(
            completedAttempt,
            scoreRecord,
            Boolean(data.attemptPersistedToFirestore)
          );
        } else {
          const prevPrac = ownPracticeAttempts.find(
            (p) => p.assessmentId === selectedCard.assessment.assessmentId
          );
          await onRecordPracticeAttempt({
            practiceId: `${selectedCard.assessment.assessmentId}_${student.studentId}`,
            assessmentId: selectedCard.assessment.assessmentId,
            studentId: student.studentId,
            studentUid: student.studentUid || auth.currentUser?.uid || '',
            teacherUid: session.teacherOwnerUid,
            attemptCount: (prevPrac?.attemptCount || 0) + 1,
            lastScore: data.computedScore,
            bestScore: Math.max(prevPrac?.bestScore || 0, data.computedScore),
          });
        }

        const fbMap: Record<string, CbtPracticeFeedbackItem> = { ...practiceFeedbackMap };
        if (Array.isArray(data.practiceFeedback)) {
          for (const f of data.practiceFeedback) {
            fbMap[f.questionId] = {
              questionId: f.questionId,
              isCorrect: f.isCorrect,
              correctCanonicalLetter: f.correctOption,
              explanation: f.explanation || '',
            };
          }
        }

        if (activeScopeKey) clearLocalDraft(activeScopeKey);
        pendingRemoteDraftRef.current = null;
        if (remoteDraftTimerRef.current !== null) {
          window.clearTimeout(remoteDraftTimerRef.current);
          remoteDraftTimerRef.current = null;
        }

        setResultSummary({
          assessment: selectedCard.assessment,
          mode: selectedCard.mode,
          attemptKind: selectedCard.attemptKind,
          computedScore: data.computedScore,
          correctCount,
          wrongCount,
          unansweredCount,
          totalQuestions: questionIds.length,
          autoSubmitted,
          submittedAtIso: data.submittedAtIso,
          questions: renderedQuestions,
          answersByQuestionId: answersByQId,
          feedbackByQuestionId: fbMap,
        });
        setActiveAttempt(null);
        setStage('RESULT');

        onNotify(
          'success',
          autoSubmitted
            ? 'Waktu habis — jawaban Anda telah dikumpulkan otomatis.'
            : selectedCard.mode === 'UH'
              ? 'Alhamdulillah, jawaban Ulangan Harian berhasil dikumpulkan!'
              : 'Latihan soal selesai dinilai!'
        );
      } catch {
        onNotify(
          'error',
          'Koneksi terputus saat mengumpulkan. Jangan tutup halaman, jawaban Anda tersimpan lokal.'
        );
      } finally {
        setSubmittingBusy(false);
      }
    },
    [
      selectedCard,
      submittingBusy,
      mapAnswersToCanonical,
      answersByQId,
      renderedQuestions,
      activeAttempt,
      session.isSimulation,
      session.teacherOwnerUid,
      student.studentId,
      student.studentUid,
      activeClassId,
      selectedSemesterId,
      deadlines,
      ownScores,
      kkm,
      onRecordUhAttempt,
      ownPracticeAttempts,
      onRecordPracticeAttempt,
      practiceFeedbackMap,
      activeScopeKey,
      onNotify,
    ]
  );

  latestFinishExamRef.current = handleFinishExam;

  const answeredCount = useMemo(
    () => renderedQuestions.filter((q) => Boolean(answersByQId[q.questionId])).length,
    [renderedQuestions, answersByQId]
  );
  const flaggedCount = useMemo(
    () => renderedQuestions.filter((q) => flaggedIds.includes(q.questionId)).length,
    [renderedQuestions, flaggedIds]
  );

  const handleExitToList = () => {
    setStage('LIST');
    setSelectedCard(null);
    setActiveAttempt(null);
    setResultSummary(null);
    setConfirmOpen(false);
  };

  // Saat ujian, halaman tidak ikut bergulir: hanya area soal yang bergulir
  useEffect(() => {
    if (stage !== 'EXAM') return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [stage]);

  if (ownerReviewCard && session.isSimulation) {
    const reviewKind = ownerReviewCard.attemptKind === 'REMEDIAL' ? 'REMEDIAL' : 'UTAMA';
    const reviewAttempt = ownUhAttempts.find(
      (at) =>
        at.assessmentId === ownerReviewCard.assessment.assessmentId &&
        at.attemptKind === reviewKind &&
        at.status !== 'DIBATALKAN_GURU'
    );
    const keyList = uhAnswerKeys ?? [];
    const reviewQuestions = uhQuestions
      .filter(
        (q) =>
          q.assessmentId === ownerReviewCard.assessment.assessmentId && q.packetType === reviewKind
      )
      .sort((a, b) => a.orderIndex - b.orderIndex);
    const reviewAnswers: Record<string, string> =
      reviewAttempt?.submittedAnswers ?? reviewAttempt?.draftAnswers ?? {};
    const rows = reviewQuestions.map((q, idx) => {
      const jawab = String(reviewAnswers[q.questionId] || '').toUpperCase();
      const kunci = keyList.find((k) => k.questionId === q.questionId)?.correctOption ?? '';
      const hasil = !kunci
        ? 'kunci tidak ada'
        : !jawab
          ? 'kosong'
          : jawab === kunci
            ? 'benar'
            : 'salah';
      return { no: idx + 1, jawab, kunci, hasil };
    });
    const benar = rows.filter((r) => r.hasil === 'benar').length;
    const salah = rows.filter((r) => r.hasil === 'salah').length;
    const kosong = rows.filter((r) => r.hasil === 'kosong').length;

    return (
      <div className="rounded-xl border border-slate-200 bg-[#f8f9fb] p-4 text-[#14274e]">
        <div className="mb-3 flex items-start justify-between gap-2">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wide text-[#14274e]/60">
              Pratinjau Owner · tidak terlihat oleh siswa
            </p>
            <h3 className="text-base font-extrabold">{ownerReviewCard.assessment.title}</h3>
          </div>
          <button
            type="button"
            onClick={() => setOwnerReviewCard(null)}
            className="min-h-[38px] shrink-0 rounded-full border border-[#14274e]/25 px-3 font-bold"
          >
            Kembali
          </button>
        </div>
        {!reviewAttempt ? (
          <p className="text-sm">Belum ada catatan pengerjaan untuk ulangan ini.</p>
        ) : (
          <>
            <p className="text-sm font-bold">
              Benar {benar} · Salah {salah} · Kosong {kosong} dari {rows.length} soal · Nilai
              tersimpan {reviewAttempt.computedScore ?? '-'}
            </p>
            <p className="mb-3 text-[11px] text-[#14274e]/70">
              {reviewAttempt.submittedAnswers
                ? 'Sumber: jawaban yang dikumpulkan'
                : 'Sumber: catatan sementara (ulangan sebelum pembaruan, mungkin tidak lengkap)'}
            </p>
            <ol className="space-y-1 text-sm">
              {rows.map((r) => (
                <li
                  key={r.no}
                  className="flex flex-wrap items-center gap-x-3 gap-y-0.5 rounded-lg bg-white px-2 py-1"
                >
                  <span className="w-8 font-bold">{r.no}.</span>
                  <span>Jawab: {r.jawab || '-'}</span>
                  <span>Kunci: {r.kunci || '-'}</span>
                  <span
                    className={
                      r.hasil === 'benar'
                        ? 'font-bold text-emerald-700'
                        : r.hasil === 'salah'
                          ? 'font-bold text-red-700'
                          : 'text-slate-500'
                    }
                  >
                    {r.hasil}
                  </span>
                </li>
              ))}
            </ol>
          </>
        )}
      </div>
    );
  }

  if (stage === 'LIST') {
    return (
      <CbtExamListPage
        items={examCards}
        kkm={kkm}
        isReadOnlyArchive={isReadOnlyArchive}
        onReviewFinished={session.isSimulation ? (card) => setOwnerReviewCard(card) : undefined}
        onSelectExam={(card) => {
          if (session.isSimulation && card.mode === 'UH' && card.status === 'SELESAI') {
            setOwnerReviewCard(card);
            return;
          }
          setSelectedCard(card);
          setStage('INSTRUCTIONS');
        }}
      />
    );
  }

  // Saat ujian, kotak ujian menutupi layar penuh (fixed). Judul dan bar bawah
  // selalu terlihat di HP maupun laptop, tidak tergantung posisi gulir halaman.
  const isExam = stage === 'EXAM';
  return (
    <div
      className={
        isExam
          ? 'fixed inset-0 z-40 flex flex-col overflow-hidden bg-[#f8f9fb] pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]'
          : 'min-h-[70vh] rounded-xl border border-slate-200 bg-[#f8f9fb]'
      }
    >
      <div className="shrink-0">
      <CbtHeader
        stage={stage}
        title={selectedCard?.assessment.title || 'Ujian CBT PAI'}
        mode={selectedCard?.mode}
        attemptKind={selectedCard?.attemptKind}
        remainingSeconds={remainingSeconds}
        answeredCount={answeredCount}
        totalQuestions={renderedQuestions.length}
        onExitToList={handleExitToList}
      />
      </div>

      {stage === 'INSTRUCTIONS' && selectedCard && (
        <CbtInstructionsPage
          item={selectedCard}
          startingBusy={startingBusy}
          onBack={handleExitToList}
          onStart={() => void beginExamSession(selectedCard, false)}
        />
      )}

      {stage === 'EXAM' && selectedCard && (
        <>
          <CbtQuestionPage
            mode={selectedCard.mode}
            questions={renderedQuestions}
            currentIndex={currentIndex}
            answers={answersByQId}
            flaggedIds={flaggedIds}
            remainingSeconds={remainingSeconds}
            navPanelOpen={navPanelOpen}
            checkingPracticeQId={checkingPracticeQId}
            practiceFeedbackMap={practiceFeedbackMap}
            submittingBusy={submittingBusy}
            onToggleNavPanel={() => setNavPanelOpen((v) => !v)}
            onJumpToIndex={handleJumpToIndex}
            onSelectOption={(qId, letter) => void handleSelectOption(qId, letter)}
            onToggleFlag={handleToggleFlag}
            onPrev={() => handleJumpToIndex(currentIndex - 1)}
            onNext={() => handleJumpToIndex(currentIndex + 1)}
            onRequestSubmit={() => setConfirmOpen(true)}
          />

          <CbtConfirmSubmitModal
            open={confirmOpen}
            answeredCount={answeredCount}
            totalQuestions={renderedQuestions.length}
            flaggedCount={flaggedCount}
            submittingBusy={submittingBusy}
            onCancel={() => setConfirmOpen(false)}
            onConfirm={() => void handleFinishExam(false)}
          />
        </>
      )}

      {stage === 'RESULT' && resultSummary && (
        <CbtResultPage
          result={resultSummary}
          onRetryPractice={
            resultSummary.mode === 'LATIHAN' && selectedCard
              ? () => void beginExamSession(selectedCard, true)
              : undefined
          }
          onBackToList={handleExitToList}
        />
      )}
    </div>
  );
}
