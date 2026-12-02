import type {
  AssessmentRecord,
  AssessmentScoreRecord,
  ClassDeadlineRecord,
  PracticeAttemptRecord,
  UhAttemptRecord,
  UhQuestionRecord,
} from '../../types/domain';
import type { OptionLetter } from '../../data/cbtQuestionBank';

export type CbtPageStage = 'LIST' | 'INSTRUCTIONS' | 'EXAM' | 'RESULT';
export type CbtExamMode = 'LATIHAN' | 'UH';
export type CbtExamStatus = 'BELUM_DIKERJAKAN' | 'SEDANG_DIKERJAKAN' | 'SELESAI';

export interface CbtRenderedOption {
  displayLetter: OptionLetter;
  canonicalLetter: OptionLetter;
  text: string;
}

export interface CbtRenderedQuestion {
  questionId: string;
  stemText: string;
  options: CbtRenderedOption[];
}

export interface CbtPracticeFeedbackItem {
  questionId: string;
  isCorrect: boolean;
  correctCanonicalLetter: OptionLetter;
  explanation: string;
}

export interface CbtResultSummary {
  assessment: AssessmentRecord;
  mode: CbtExamMode;
  attemptKind: 'UTAMA' | 'REMEDIAL' | 'LATIHAN';
  computedScore: number;
  correctCount: number;
  wrongCount: number;
  unansweredCount: number;
  totalQuestions: number;
  autoSubmitted?: boolean;
  submittedAtIso: string;
  questions: CbtRenderedQuestion[];
  answersByQuestionId: Record<string, OptionLetter>;
  feedbackByQuestionId: Record<string, CbtPracticeFeedbackItem>;
}

export interface CbtExamCardItem {
  assessment: AssessmentRecord;
  mode: CbtExamMode;
  attemptKind: 'UTAMA' | 'REMEDIAL' | 'LATIHAN';
  questionCount: number;
  durationMinutes: number;
  status: CbtExamStatus;
  deadline?: ClassDeadlineRecord;
  isLockedFuture: boolean;
  isMethodLuring: boolean;
  activeAttempt?: UhAttemptRecord;
  scoreRecord?: AssessmentScoreRecord;
  practiceRecord?: PracticeAttemptRecord;
  eligibleRemedial?: boolean;
  isSusulan?: boolean;
}

const OPTION_LETTERS: OptionLetter[] = ['A', 'B', 'C', 'D', 'E'];

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function seededShuffle<T>(items: T[], seedStr: string): T[] {
  const arr = [...items];
  let s = hashSeed(seedStr) || 1;
  for (let i = arr.length - 1; i > 0; i -= 1) {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    const j = s % (i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export function buildRenderedCbtQuestions(
  rawQuestions: UhQuestionRecord[],
  options: {
    shuffleQuestions: boolean;
    shuffleOptions: boolean;
    seed: string;
  }
): CbtRenderedQuestion[] {
  const sorted = [...rawQuestions].sort((a, b) => a.orderIndex - b.orderIndex);
  const orderedQuestions = options.shuffleQuestions
    ? seededShuffle(sorted, `${options.seed}_questions`)
    : sorted;

  return orderedQuestions.map((q) => {
    const rawOpts: Array<{ canonicalLetter: OptionLetter; text: string }> = [
      { canonicalLetter: 'A', text: q.optionA },
      { canonicalLetter: 'B', text: q.optionB },
      ...(q.optionC ? [{ canonicalLetter: 'C' as OptionLetter, text: q.optionC }] : []),
      ...(q.optionD ? [{ canonicalLetter: 'D' as OptionLetter, text: q.optionD }] : []),
      ...(q.optionE ? [{ canonicalLetter: 'E' as OptionLetter, text: q.optionE }] : []),
    ];

    const finalOptsOrder = options.shuffleOptions
      ? seededShuffle(rawOpts, `${options.seed}_opt_${q.questionId}`)
      : rawOpts;

    return {
      questionId: q.questionId,
      stemText: q.stemText,
      options: finalOptsOrder.map((opt, idx) => ({
        displayLetter: OPTION_LETTERS[idx] || opt.canonicalLetter,
        canonicalLetter: opt.canonicalLetter,
        text: opt.text,
      })),
    };
  });
}

export function formatCountdownMmSs(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
