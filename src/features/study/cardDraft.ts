import type { StudyCard } from './api'
import type { CardDraft } from './MakeCardDialog'

/** The draft to edit a saved card (Edit card): the same sheet as Make a card, filled in. */
export function editDraft(card: StudyCard, fileName: string): CardDraft {
  return { fileId: card.fileId, fileName, page: card.page, quote: card.quote, rects: card.rects, edit: { id: card.id, front: card.front, back: card.back } }
}
