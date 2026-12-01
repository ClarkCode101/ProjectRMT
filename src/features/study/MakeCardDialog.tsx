import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Dialog } from '@/components/Dialog'
import { heroButtonClass } from '@/components/report'
import { quietButtonClass } from '@/features/plan/planStyles'
import { clozeBack, clozeFront, hiddenFromFront, splitWords, type Rect } from '@/lib/studyRoom/cards'
import { cn } from '@/lib/utils'
import { createStudyCard, studyCardsOptions, updateStudyCard } from './api'
import { CardFront } from './CardFront'

export type CardDraft = {
  fileId: string
  fileName: string
  page: number
  /** the sentence she selected; null = a typed card (a scanned page, or she chose to type) */
  quote: string | null
  rects: Rect[]
  /** editing a card she made (Edit card): its id and what it says now */
  edit?: { id: string; front: string; back: string }
  /** the quote was grown to whole sentences; this is exactly what she selected (she can switch back to it) */
  selectionOnly?: { quote: string; rects: Rect[] }
}


/**
 * Make a card. From a selected sentence: tap the words to hide (no typing on a tablet), see both sides, save.
 * "Type my own question instead", or a scanned page with nothing to select: a plain front / back form.
 */
export function MakeCardDialog({ draft, onClose, onSaved }: { draft: CardDraft | null; onClose: () => void; onSaved: (card: { front: string; back: string }) => void }) {
  return (
    <Dialog open={draft !== null} onClose={onClose} labelledBy="make-card-heading" variant="bottom" size="lg">
      {draft && <MakeCardForm key={`${draft.edit?.id ?? 'new'}-${draft.page}-${draft.quote ?? ''}`} draft={draft} onClose={onClose} onSaved={onSaved} />}
    </Dialog>
  )
}

function MakeCardForm({ draft, onClose, onSaved }: { draft: CardDraft; onClose: () => void; onSaved: (card: { front: string; back: string }) => void }) {
  const queryClient = useQueryClient()
  // Grown to whole sentences by default; "Use only what I selected" switches back (and clears the tapped words).
  const [whole, setWhole] = useState(true)
  const quote = !whole && draft.selectionOnly ? draft.selectionOnly.quote : draft.quote
  const rects = !whole && draft.selectionOnly ? draft.selectionOnly.rects : draft.rects
  const words = quote ? splitWords(quote) : []
  // Editing: a cloze card comes back with the same words tapped; a typed card (or one that doesn't match its
  // sentence any more) comes back as front / back to type.
  const [startHidden] = useState(() => (draft.edit && draft.quote ? hiddenFromFront(words, draft.edit.front) : new Set<number>()))
  const [typed, setTyped] = useState(draft.quote === null || (draft.edit !== undefined && startHidden.size === 0))
  const [hidden, setHidden] = useState<ReadonlySet<number>>(startHidden)
  const [front, setFront] = useState(draft.edit && startHidden.size === 0 ? draft.edit.front : '')
  const [back, setBack] = useState(draft.edit && startHidden.size === 0 ? draft.edit.back : '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const cloze = { front: clozeFront(words, hidden), back: clozeBack(words, hidden) }
  const ready = typed ? front.trim() !== '' && back.trim() !== '' : hidden.size > 0 && hidden.size < words.length

  function toggle(i: number) {
    setHidden((h) => {
      const next = new Set(h)
      if (next.has(i)) next.delete(i)
      else next.add(i)
      return next
    })
  }

  async function save() {
    setSaving(true)
    setError(null)
    try {
      if (draft.edit) {
        const next = typed ? { front: front.trim().slice(0, 2000), back: back.trim().slice(0, 2000) } : cloze
        await updateStudyCard(draft.edit.id, next)
        await queryClient.invalidateQueries({ queryKey: studyCardsOptions.queryKey })
        onSaved(next)
        return
      }
      await createStudyCard({
        fileId: draft.fileId,
        page: draft.page,
        // A typed card keeps no quote and no mark (its words may not be on the page as written).
        quote: typed ? null : quote,
        front: typed ? front.trim().slice(0, 2000) : cloze.front,
        back: typed ? back.trim().slice(0, 2000) : cloze.back,
        rects: typed ? [] : rects,
      })
      await queryClient.invalidateQueries({ queryKey: studyCardsOptions.queryKey })
      onSaved(typed ? { front, back } : cloze)
    } catch {
      setError('Couldn’t save the card. Check your internet connection, then try again.')
      setSaving(false)
    }
  }

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault()
        if (ready && !saving) void save()
      }}
    >
      <div>
        <h2 id="make-card-heading" className="text-2xl font-bold">
          {draft.edit ? 'Edit card' : draft.quote ? 'Make a card' : `Make a card for p. ${draft.page}`}
        </h2>
        {!draft.quote && !draft.edit && <p className="text-muted-foreground">This page is a picture (scanned), so its text can’t be selected. Type the card instead.</p>}
      </div>

      {typed ? (
        <div className="space-y-3">
          <label className="block space-y-1.5">
            <span className="block text-xs font-bold tracking-wide text-muted-foreground uppercase">Front: the question</span>
            <textarea
              value={front}
              onChange={(e) => setFront(e.target.value)}
              rows={2}
              maxLength={2000}
              placeholder="e.g. What does a positive DAT show?"
              className="w-full resize-none rounded-xl border-2 border-input bg-card px-3.5 py-2.5 text-lg outline-none focus:border-primary"
            />
          </label>
          <label className="block space-y-1.5">
            <span className="block text-xs font-bold tracking-wide text-muted-foreground uppercase">Back: the answer</span>
            <textarea
              value={back}
              onChange={(e) => setBack(e.target.value)}
              rows={2}
              maxLength={2000}
              placeholder="e.g. Red cells coated in vivo with IgG or complement"
              className="w-full resize-none rounded-xl border-2 border-input bg-card px-3.5 py-2.5 text-lg outline-none focus:border-primary"
            />
          </label>
        </div>
      ) : (
        <div className="space-y-3">
          <div>
            <p className="mb-2 text-xs font-bold tracking-wide text-muted-foreground uppercase">Tap the words to hide</p>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Words of the sentence">
              {words.map((word, i) => (
                <button
                  key={i}
                  type="button"
                  aria-pressed={hidden.has(i)}
                  onClick={() => toggle(i)}
                  className={cn(
                    'rounded-lg border-2 px-2 py-1 text-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/40',
                    hidden.has(i) ? 'border-highlight bg-highlight-soft font-bold text-[#8A5A00]' : 'border-ink/60 bg-card',
                  )}
                >
                  {word}
                </button>
              ))}
            </div>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <div className="min-h-24 rounded-2xl border-2 border-ink/60 bg-secondary/30 p-3.5">
              <p className="mb-1 text-xs font-bold tracking-wide text-muted-foreground uppercase">Front</p>
              <CardFront front={hidden.size > 0 ? cloze.front : quote ?? ''} className="text-lg" />
            </div>
            <div className="min-h-24 rounded-2xl border-2 border-ink/60 bg-correct-soft p-3.5">
              <p className="mb-1 text-xs font-bold tracking-wide text-muted-foreground uppercase">Back</p>
              <p className="text-lg font-bold text-correct">{hidden.size > 0 ? cloze.back : 'Tap a word above'}</p>
              <p className="mt-1.5 text-xs text-muted-foreground">
                {draft.fileName} · p. {draft.page}
              </p>
            </div>
          </div>
        </div>
      )}

      {draft.selectionOnly && !typed && (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl bg-secondary/60 px-3.5 py-2.5 text-sm">
          <span>{whole ? 'Made from the whole sentence, so the card makes sense on its own.' : 'Made from only what you selected.'}</span>
          <button
            type="button"
            onClick={() => {
              setWhole((w) => !w)
              setHidden(new Set())
            }}
            className="font-bold text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/40"
          >
            {whole ? 'Use only what I selected' : 'Use the whole sentence'}
          </button>
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="text-muted-foreground">{draft.edit ? 'Its review schedule stays the same.' : 'First review: next time you review your cards'}</span>
        {draft.quote && (
          <button type="button" onClick={() => setTyped((t) => !t)} className="font-bold text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/40">
            {typed ? 'Hide words instead' : 'Type my own question instead'}
          </button>
        )}
      </div>

      {error && (
        <p role="alert" className="rounded-xl border-2 border-wrong bg-wrong-soft px-3.5 py-2.5 text-sm font-semibold text-wrong">
          {error}
        </p>
      )}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" onClick={onClose} disabled={saving} className={cn(quietButtonClass, 'h-12 disabled:opacity-50')}>
          Cancel
        </button>
        <button type="submit" disabled={!ready || saving} className={cn(heroButtonClass, 'focus-visible:ring-ring/50')}>
          {saving ? 'Saving…' : draft.edit ? 'Save changes' : 'Save card'}
        </button>
      </div>
    </form>
  )
}
