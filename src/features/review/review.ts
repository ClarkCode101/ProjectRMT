// The Review page: Practice, Mock exam and Flashcards in one swipe row. It opens on the mode she used last.

export type ReviewMode = 'practice' | 'mock' | 'flashcards'

/** In the order they appear on the Review page. */
export const REVIEW_MODES: readonly ReviewMode[] = ['practice', 'mock', 'flashcards']

export const REVIEW_PATH: Record<ReviewMode, string> = { practice: '/practice', mock: '/mock', flashcards: '/flashcards' }

const LAST_MODE_KEY = 'projectrmt:last-review'

export function readLastMode(): ReviewMode {
  try {
    const saved = localStorage.getItem(LAST_MODE_KEY)
    return REVIEW_MODES.includes(saved as ReviewMode) ? (saved as ReviewMode) : REVIEW_MODES[0]
  } catch {
    return REVIEW_MODES[0] // storage blocked
  }
}

export function saveLastMode(mode: ReviewMode) {
  try {
    localStorage.setItem(LAST_MODE_KEY, mode)
  } catch {
    // storage blocked: Practice shows first next time
  }
}
