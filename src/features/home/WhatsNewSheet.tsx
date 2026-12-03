import { BookOpen, Flame, Layers } from 'lucide-react'
import { useState } from 'react'
import { Dialog } from '@/components/Dialog'
import { heroButtonClass } from '@/components/report'
import { quietButtonClass } from '@/features/plan/planStyles'
import { cn } from '@/lib/utils'
import type { WhatsNew } from '@/lib/whatsNew'

const POINT_ICON = { book: BookOpen, cards: Layers, streak: Flame }

/**
 * "What's new": slides up on Home once per new feature (like the welcome sheet, buttons in thumb reach).
 * A picture of the feature first, three short points, then Try (goes there) or Later. Several news in one
 * update are pages of one sheet ("1 of 2", Next), never pop-ups one after another.
 */
export function WhatsNewSheet({ news, onLater, onTry }: { news: WhatsNew[]; onLater: () => void; onTry: (item: WhatsNew) => void }) {
  const [page, setPage] = useState(0)
  const item = news[Math.min(page, news.length - 1)]
  const last = page >= news.length - 1
  return (
    <Dialog open={news.length > 0} onClose={onLater} labelledBy="whats-new-heading" variant="bottom" size="lg">
      {item && (
        <div className="space-y-4">
          <p className="flex items-center gap-2 text-xs font-bold tracking-[0.12em] text-[#8A5A00] uppercase">
            <span className="rounded-full bg-highlight px-2 py-0.5 tracking-wide text-foreground">New</span>
            {news.length > 1 ? `${news.length} new things · ${page + 1} of ${news.length}` : 'In ProjectRMT'}
          </p>
          <div>
            <h2 id="whats-new-heading" className="text-2xl leading-tight font-bold sm:text-3xl">
              {item.title}
            </h2>
            <p className="mt-1 text-muted-foreground sm:text-lg">{item.line}</p>
          </div>

          {item.picture === 'study-room' && <StudyRoomPicture />}

          <ul className="space-y-3">
            {item.points.map((p) => {
              const Icon = POINT_ICON[p.icon]
              return (
                <li key={p.title} className="flex items-start gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-secondary text-primary">
                    <Icon className="size-5" aria-hidden />
                  </span>
                  <span>
                    <span className="block font-bold">{p.title}</span>
                    <span className="block text-sm text-muted-foreground">{p.text}</span>
                  </span>
                </li>
              )
            })}
          </ul>

          {news.length > 1 && (
            <div className="flex justify-center gap-1.5" aria-hidden>
              {news.map((n, i) => (
                <span key={n.id} className={cn('h-2 rounded-full', i === page ? 'w-5 bg-foreground' : 'w-2 bg-border')} />
              ))}
            </div>
          )}

          {/* Phones: one above the other, Try on top (side by side, its words break over two lines). */}
          <div className="grid gap-2.5 sm:grid-cols-[1fr_1.7fr]">
            <button type="button" onClick={onLater} className={cn(quietButtonClass, 'h-14 text-lg max-sm:order-2')}>
              {news.length > 1 ? 'Skip' : 'Later'}
            </button>
            {last ? (
              <button type="button" onClick={() => onTry(item)} className={cn(heroButtonClass, 'h-14 w-full focus-visible:ring-ring/50 sm:w-full')}>
                {item.cta}
              </button>
            ) : (
              <button type="button" onClick={() => setPage((p) => p + 1)} className={cn(heroButtonClass, 'h-14 w-full focus-visible:ring-ring/50 sm:w-full')}>
                Next: {news[page + 1].title.split(':')[0]} ›
              </button>
            )}
          </div>
        </div>
      )}
    </Dialog>
  )
}

/** A small, still picture of the Study Room: the rail of PDFs, the chapter map, and a card made from a sentence. */
function StudyRoomPicture() {
  const map = [17, 60, 48, 60, 68, 27, 198, 73, 176]
  return (
    <div aria-hidden className="relative flex h-48 gap-3 overflow-hidden rounded-2xl border-2 border-ink/60 bg-[linear-gradient(135deg,#EAF6FA,#FFF7E6)] p-3.5">
      <div className="flex w-12 shrink-0 flex-col items-center gap-2.5 rounded-xl border-2 border-ink/60 bg-card py-2.5">
        {['var(--primary)', '#9C3A68', '#A8303F'].map((c, i) => (
          <span key={c} className={cn('relative block h-8 w-6 overflow-hidden rounded-[2px_5px_5px_2px] border border-ink/70 bg-card', i === 0 && 'outline-2 outline-offset-2 outline-highlight')}>
            <span className="absolute inset-y-0 left-0 w-1" style={{ background: c }} />
          </span>
        ))}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2 rounded-xl border-2 border-ink/60 bg-card p-3">
        <p className="text-sm font-bold">
          HARR 5TH ED <span className="font-normal text-muted-foreground">· 13 chapters · 41% read</span>
        </p>
        <div className="flex h-2.5 gap-0.5">
          {map.map((w, i) => (
            <span key={i} className={cn('rounded-[3px]', i < 4 ? 'bg-primary' : 'bg-[#E6EDF1]', i === 3 && 'outline-2 outline-offset-1 outline-highlight')} style={{ flexGrow: w, flexBasis: 0 }} />
          ))}
        </div>
        <p className="flex justify-between border-t border-border pt-1.5 text-xs">
          Ch 2 · Hemostasis <span className="rounded-full bg-correct-soft px-2 font-bold text-correct">Done</span>
        </p>
        <p className="flex justify-between border-t border-border pt-1.5 text-xs font-bold">
          Ch 3 · Immunology <span className="text-[#8A5A00]">At p. 152</span>
        </p>
      </div>
      <div className="absolute right-5 bottom-4 w-40 rotate-3 sm:w-48 rounded-xl border-2 border-ink/60 bg-card px-3 py-2 shadow-toon">
        <p className="text-[10px] font-bold tracking-wide text-muted-foreground uppercase">My card · p. 201</p>
        <p className="text-xs leading-snug font-bold">
          The <span className="inline-block w-10 border-b-[3px] border-highlight align-baseline" /> antiglobulin test detects antibodies in the serum
        </p>
      </div>
    </div>
  )
}
