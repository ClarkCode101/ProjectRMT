import { Pencil, Plus, Trash2, X } from 'lucide-react'
import { Dialog } from '@/components/Dialog'
import { quietButtonClass } from '@/features/plan/planStyles'
import { heroButtonClass } from '@/components/report'
import { cn } from '@/lib/utils'
import type { StudyCard } from './api'
import { CardHowTo } from './CardHowTo'
import { CardFront } from './CardFront'
import { useDeleteCard } from './useDeleteCard'

/**
 * "Cards" in the reader: this PDF's cards, each opening its page; and a typed card for the page she's on
 * (the way to make one on a scanned page, where nothing can be selected).
 */
export function CardsSheet({
  open,
  cards,
  page,
  hasText = true,
  onClose,
  onGo,
  onType,
  onShowMe,
  onEdit,
}: {
  open: boolean
  cards: StudyCard[]
  page: number
  /** false = this page is scanned (nothing to select) */
  hasText?: boolean
  onClose: () => void
  onGo: (page: number) => void
  /** in the reader: type a card for the page she's on (left out in the Study Room) */
  onType?: () => void
  /** in the reader: picks a line on the page so she can try Make a card */
  onShowMe?: () => void
  onEdit: (card: StudyCard) => void
}) {
  const sorted = [...cards].sort((a, b) => a.page - b.page || a.createdAt.localeCompare(b.createdAt))
  // In the reader with no cards yet: the empty list teaches how to make one.
  const teach = onType !== undefined && sorted.length === 0 && hasText
  return (
    // A list to look through, not a quick action: a centered window, its title and Close always in view,
    // and only the list scrolls inside (fixed header, scrollable body), however many cards there are.
    <Dialog open={open} onClose={onClose} labelledBy="cards-heading" variant="center" size="lg">
      <div className="space-y-4">
        <div>
          <div className="flex items-start justify-between gap-3">
            <h2 id="cards-heading" className="text-2xl font-bold">
              Your cards from this PDF
              {sorted.length > 0 && <span className="ml-2 align-middle text-base font-semibold text-muted-foreground tabular-nums">{sorted.length}</span>}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="-mt-1 -mr-1 flex size-10 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-secondary hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/40"
            >
              <X className="size-5" aria-hidden />
            </button>
          </div>
          <p className="text-muted-foreground">
            {teach
              ? 'None yet. Here’s how to make one:'
              : !onType
              ? 'Tap a card to open its page. Fix or remove one with its buttons. To make a card, select a sentence while reading.'
              : hasText
                ? 'Select a sentence on the page to make a card, or type one here.'
                : 'This page is scanned, so type the card here.'}
          </p>
        </div>
        {teach ? (
          <>
            <CardHowTo />
            <div className="grid gap-2.5 sm:grid-cols-2">
              <button type="button" onClick={onType} className={cn(quietButtonClass, 'h-12 max-sm:order-2')}>
                <Plus className="size-4" aria-hidden />
                Type a card for p. {page}
              </button>
              {onShowMe && (
                <button type="button" onClick={onShowMe} className={cn(heroButtonClass, 'h-12 w-full focus-visible:ring-ring/50 sm:w-full')}>
                  Show me on this page
                </button>
              )}
            </div>
          </>
        ) : (
          onType && (
            <button type="button" onClick={onType} className={cn(quietButtonClass, 'w-full justify-start')}>
              <Plus className="size-4" aria-hidden />
              Type a card for p. {page}
            </button>
          )
        )}
        {teach ? null : sorted.length === 0 ? (
          <p className="rounded-2xl bg-secondary/50 px-4 py-6 text-center text-muted-foreground">No cards yet.</p>
        ) : (
          <ul className="max-h-[min(26rem,55dvh)] divide-y divide-border overflow-y-auto overscroll-contain rounded-2xl border-2 border-ink/60">
            {sorted.map((card) => (
              <CardRow key={card.id} card={card} onGo={onGo} onEdit={onEdit} />
            ))}
          </ul>
        )}
      </div>
    </Dialog>
  )
}

/** A card on the page (she tapped its yellow mark): both sides, and Delete. */
export function CardViewDialog({ card, onClose, onEdit }: { card: StudyCard | null; onClose: () => void; onEdit: (card: StudyCard) => void }) {
  const del = useDeleteCard(() => onClose())

  return (
    <Dialog open={card !== null} onClose={onClose} labelledBy="card-view-heading" variant="bottom">
      {card && (
        <div className="space-y-4">
          <h2 id="card-view-heading" className="text-xl font-bold">
            Card from p. {card.page}
          </h2>
          <div className="space-y-2.5">
            <div className="rounded-2xl border-2 border-ink/60 bg-secondary/30 p-3.5">
              <p className="mb-1 text-xs font-bold tracking-wide text-muted-foreground uppercase">Front</p>
              <CardFront front={card.front} className="text-lg" />
            </div>
            <div className="rounded-2xl border-2 border-ink/60 bg-correct-soft p-3.5">
              <p className="mb-1 text-xs font-bold tracking-wide text-muted-foreground uppercase">Back</p>
              <p className="text-lg font-bold text-correct">{card.back}</p>
            </div>
          </div>
          {del.error && <p role="alert" className="text-sm font-semibold text-wrong">{del.error}</p>}
          {del.asking ? (
            <DeleteConfirm busy={del.busy} onYes={() => void del.remove(card.id)} onNo={del.cancel} />
          ) : (
            <div className="grid gap-2 sm:grid-cols-3">
              <button type="button" onClick={() => onEdit(card)} className={quietButtonClass}>
                <Pencil className="size-4" aria-hidden />
                Edit card
              </button>
              <button type="button" onClick={del.ask} className={cn(quietButtonClass, 'border-wrong text-wrong hover:bg-wrong-soft')}>
                <Trash2 className="size-4" aria-hidden />
                Delete card
              </button>
              <button type="button" onClick={onClose} className={quietButtonClass}>
                Close
              </button>
            </div>
          )}
        </div>
      )}
    </Dialog>
  )
}

/** One card in the list: tap to go to its page; the bin asks "Delete this card?" first. */
function CardRow({ card, onGo, onEdit }: { card: StudyCard; onGo: (page: number) => void; onEdit: (card: StudyCard) => void }) {
  const del = useDeleteCard()
  return (
    <li className={cn(del.asking && 'bg-wrong-soft/60')}>
      <div className="flex items-start gap-1 pr-2">
        <button type="button" onClick={() => onGo(card.page)} className="flex min-w-0 flex-1 items-start gap-3 px-3.5 py-3 text-left outline-none hover:bg-secondary/40 focus-visible:bg-secondary/60">
          <span className="mt-0.5 shrink-0 rounded-md bg-secondary px-1.5 text-xs font-bold text-muted-foreground tabular-nums">p. {card.page}</span>
          <span className="min-w-0 flex-1">
            <CardFront front={card.front} />
            <span className="mt-0.5 block text-sm font-semibold text-correct">{card.back}</span>
          </span>
        </button>
        {!del.asking && (
          <button type="button" onClick={() => onEdit(card)} aria-label="Edit this card" className="mt-2.5 rounded-lg p-2 text-muted-foreground outline-none hover:bg-secondary hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/40">
            <Pencil className="size-4" aria-hidden />
          </button>
        )}
        {!del.asking && (
          <button type="button" onClick={del.ask} aria-label="Delete this card" className="mt-2.5 rounded-lg p-2 text-muted-foreground outline-none hover:bg-wrong-soft hover:text-wrong focus-visible:ring-3 focus-visible:ring-ring/40">
            <Trash2 className="size-4" aria-hidden />
          </button>
        )}
      </div>
      {del.asking && (
        <div className="px-3.5 pb-3">
          <DeleteConfirm busy={del.busy} onYes={() => void del.remove(card.id)} onNo={del.cancel} />
        </div>
      )}
      {del.error && <p role="alert" className="px-3.5 pb-3 text-sm font-semibold text-wrong">{del.error}</p>}
    </li>
  )
}

/** "Delete this card?" with Delete / Keep it: a card is gone for good, so one more tap. */
export function DeleteConfirm({ busy, onYes, onNo }: { busy: boolean; onYes: () => void; onNo: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Delete this card?">
      <p className="mr-auto text-sm font-semibold">Delete this card? It can’t be undone.</p>
      <button type="button" onClick={onNo} disabled={busy} className="h-10 rounded-xl border-2 border-ink bg-card px-3.5 font-heading text-sm font-bold disabled:opacity-50">
        Keep it
      </button>
      <button type="button" onClick={onYes} disabled={busy} className="h-10 rounded-xl border-2 border-wrong bg-wrong px-3.5 font-heading text-sm font-bold text-white disabled:opacity-50">
        {busy ? 'Deleting…' : 'Delete'}
      </button>
    </div>
  )
}
