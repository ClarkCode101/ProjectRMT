import { SUBJECT_COLOR } from '@/lib/books'
import type { Subject } from '@/lib/studyRoom/progress'

/** The subject's color (the same as its books and tubes elsewhere); Mixed = the app's blue. */
export function subjectColor(subject: Subject): string {
  return SUBJECT_COLOR[subject] ?? 'var(--primary)'
}
