import { useQuery, useQueryClient } from '@tanstack/react-query'
import { BookOpen, Check, FileSearch, Layers, Lock, Pencil, Play, Plus, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useNavigate } from 'react-router'
import { Dialog } from '@/components/Dialog'
import { FullPageMessage } from '@/components/FullPageMessage'
import { heroButtonClass } from '@/components/report'
import { useAuth } from '@/features/auth/authContext'
import { quietButtonClass } from '@/features/plan/planStyles'
import { useInstall } from '@/lib/install'
import { useStudyingIds } from '@/lib/presence'
import { deleteDeviceFile, deviceCovers, deviceFingerprints, saveDeviceFile } from '@/lib/studyRoom/deviceFiles'
import { inspectPdf, UnreadablePdfError } from '@/lib/studyRoom/pdf'
import {
  chapterMap,
  durationLabel,
  hasChapters,
  pageRangeLabel,
  partIndexOf,
  percentLabel,
  readInPart,
  resumePage,
  shareRead,
  partPosition,
} from '@/lib/studyRoom/progress'
import { cn } from '@/lib/utils'
import { AddPdfDialog } from './AddPdfDialog'
import { deleteStudyFile, studyFilesOptions, useStudyCards, useStudyFiles, type StudyFile } from './api'
import { ChapterMap } from './ChapterMap'
import { subjectColor } from './subjectColor'
import { Cover } from './Cover'
import { EditChaptersDialog } from './EditChaptersDialog'
import { SavedNote } from './SavedNote'
import { PAGE_GRID_MAX, PageGrid } from './PageGrid'
import { CardsSheet } from './CardsSheet'
import { editDraft } from './cardDraft'
import { MakeCardDialog, type CardDraft } from './MakeCardDialog'

/** "Last read yesterday", "Last read 3 days ago", "Not started yet". */
function lastReadLabel(file: StudyFile, now = new Date()): string {
  if (!file.lastReadAt) return 'Not started yet'
  const then = new Date(file.lastReadAt)
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const days = Math.round((startOfDay(now) - startOfDay(then)) / 86_400_000)
  if (days <= 0) return 'Last read today'
  if (days === 1) return 'Last read yesterday'
  return `Last read ${days} days ago`
}

/** Study Room: her own PDFs, one up front with its chapter map, the rest in a strip, then Continue. */
export default function StudyRoomPage() {
  const { session } = useAuth()
  const userId = session?.user.id ?? ''
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const files = useStudyFiles()
  const device = useQuery({
    queryKey: ['study-device', userId, (files.data ?? []).map((f) => f.fingerprint).join(',')],
    enabled: files.isSuccess && userId !== '',
    queryFn: async () => {
      const onDevice = await deviceFingerprints(userId)
      return { onDevice, covers: await deviceCovers(userId, [...onDevice]) }
    },
  })
  const studying = useStudyingIds()
  // Cards made from her PDFs, and how many are due (read once when the page opens).
  const cards = useStudyCards()
  const [openedAt] = useState(() => Date.now())
  const cardsOf = (id: string) => cards.filter((c) => c.fileId === id)
  const dueOf = (id: string) => cardsOf(id).filter((c) => new Date(c.review.due).getTime() <= openedAt).length
  const othersStudying = [...studying].filter((id) => id !== userId).length
  const { mode: installMode } = useInstall()

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [pickedPart, setPickedPart] = useState<number | null>(null)
  // A short PDF: the page she tapped to read from (null = where she left off).
  const [pickedPage, setPickedPage] = useState<number | null>(null)
  const [adding, setAdding] = useState(false)
  const [removing, setRemoving] = useState(false)
  const [editingChapters, setEditingChapters] = useState(false)
  // This PDF's cards (tap "N cards from this PDF"), and a card being edited from that list.
  const [cardsOpen, setCardsOpen] = useState(false)
  const [editingCard, setEditingCard] = useState<CardDraft | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const list = files.data ?? []
  const file = list.find((f) => f.id === selectedId) ?? list[0] ?? null

  function selectFile(id: string) {
    setSelectedId(id)
    setPickedPart(null)
    setPickedPage(null)
    setNotice(null)
  }

  function refresh() {
    void queryClient.invalidateQueries({ queryKey: studyFilesOptions.queryKey })
    void queryClient.invalidateQueries({ queryKey: ['study-device'] })
  }

  if (files.isPending) return <FullPageMessage>Opening the Study Room…</FullPageMessage>
  if (files.isError) return <FullPageMessage>Couldn’t load the Study Room. Check your internet connection, then refresh.</FullPageMessage>

  const addDialog = (
    <AddPdfDialog
      open={adding}
      onClose={() => setAdding(false)}
      userId={userId}
      onAdded={(added, existed) => {
        setAdding(false)
        selectFile(added.id)
        setNotice(existed ? 'You’ve added this PDF before, so your progress is back.' : null)
        refresh()
      }}
    />
  )

  // A file in the list: its cover (on this device), name and how much is read.
  const coverOf = (f: StudyFile) => device.data?.covers.get(f.fingerprint) ?? null
  const shareOf = (f: StudyFile) => shareRead(f.pagesRead, f.pageCount)

  return (
    // Tablet and computer: one screen tall, no page scroll (like Practice and Mock exam); only the chapter list
    // scrolls, inside its card, and Continue stays at the bottom. Phone: the page scrolls and Continue sticks.
    <div className="mx-auto flex max-w-5xl flex-col gap-3 max-md:pb-28 md:h-[calc(100dvh-2.5rem)] md:min-h-128">
      <SavedNote />
      <header className="flex shrink-0 flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Study Room</h1>
          <p className="text-muted-foreground">Read your own reviewers and notes.</p>
        </div>
        {othersStudying > 0 && (
          <p className="flex items-center gap-2 rounded-full border-2 border-ink bg-card px-3 py-1 text-sm font-semibold text-muted-foreground">
            <span className="size-2.5 rounded-full bg-[#2DBE6C] shadow-[0_0_0_3px_#2dbe6c33]" aria-hidden />
            {othersStudying} {othersStudying === 1 ? 'classmate' : 'classmates'} studying now
          </p>
        )}
      </header>

      {!file ? (
        <EmptyRoom onAdd={() => setAdding(true)} />
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-3 md:flex-row">
          {/* Tablet and up: her PDFs in a column on the left (like Discord's server list). Tap one to open it. */}
          <nav aria-label="Your PDFs" className="hidden w-18 shrink-0 flex-col items-center gap-3.5 overflow-y-auto rounded-3xl border-2 border-ink bg-card px-1.5 py-3.5 shadow-toon md:flex">
            {list.map((f) => {
              const open = f.id === file.id
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => selectFile(f.id)}
                  aria-current={open ? 'true' : undefined}
                  aria-label={`${f.name}, ${percentLabel(shareOf(f))} read`}
                  // Just the book (a name under each made the column wide); the name shows on hover with a mouse.
                  title={f.name}
                  className="group relative flex w-full flex-col items-center gap-1.5 rounded-xl px-1 py-1.5 outline-none hover:bg-secondary/50 focus-visible:ring-3 focus-visible:ring-ring/40"
                >
                  {/* the open one: a bar on the left edge, like Discord */}
                  {/* inside the column's edge, so it isn't cut off by the column's border */}
                  {open && <span className="absolute top-3 left-0 h-10 w-1 rounded-full bg-foreground" aria-hidden />}
                  {/* cards due in this PDF: a small gold dot on its cover */}
                  {dueOf(f.id) > 0 && <span className="absolute top-0.5 right-1.5 z-10 size-3 rounded-full border-2 border-card bg-highlight" aria-hidden />}
                  <Cover src={coverOf(f)} name={f.name} color={subjectColor(f.subject)} size="sm" className={cn('h-14 w-11', open && 'outline-3 outline-offset-2 outline-highlight')} />
                  <span className="block h-1 w-11 overflow-hidden rounded-full bg-[#E6EDF1]" aria-hidden>
                    <span className="block h-full" style={{ width: `${shareOf(f) * 100}%`, background: subjectColor(f.subject) }} />
                  </span>
                </button>
              )
            })}
            <span className="h-0.5 w-10 shrink-0 rounded-full bg-border" aria-hidden />
            <button
              type="button"
              onClick={() => setAdding(true)}
              aria-label="Add a PDF"
              className="flex size-12 shrink-0 items-center justify-center rounded-2xl border-2 border-dashed border-input text-primary outline-none hover:bg-primary/5 focus-visible:ring-3 focus-visible:ring-ring/40"
            >
              <Plus className="size-6" aria-hidden />
            </button>
          </nav>

          <FileHero
            key={file.id}
            file={file}
            userId={userId}
            cover={coverOf(file)}
            onDevice={device.data ? device.data.onDevice.has(file.fingerprint) : true}
            pickedPart={pickedPart}
            onPickPart={setPickedPart}
            pickedPage={pickedPage}
            onPickPage={setPickedPage}
            onRemove={() => setRemoving(true)}
            onEditChapters={() => setEditingChapters(true)}
            onReattached={refresh}
            notice={notice}
            cardCount={cardsOf(file.id).length}
            dueCount={dueOf(file.id)}
            onReview={() => navigate(`/study/cards?file=${file.id}`)}
            onCards={() => setCardsOpen(true)}
          />

          {/* Phone: no room for a column, so the other PDFs are a row under the open one. */}
          <div className="flex gap-2.5 overflow-x-auto pb-1 md:hidden" role="list" aria-label="Your other PDFs">
            {list
              .filter((f) => f.id !== file.id)
              .map((f) => (
                <button
                  key={f.id}
                  type="button"
                  role="listitem"
                  onClick={() => selectFile(f.id)}
                  className="flex w-52 shrink-0 items-center gap-2.5 rounded-2xl border-2 border-ink bg-card p-2.5 text-left shadow-toon-sm outline-none hover:bg-secondary/40 focus-visible:ring-3 focus-visible:ring-ring/40"
                >
                  <Cover src={coverOf(f)} name={f.name} color={subjectColor(f.subject)} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold">{f.name}</span>
                    <span className="block text-xs text-muted-foreground">
                      {f.pageCount} pages · {f.pagesRead.size === 0 ? 'new' : percentLabel(shareOf(f))}
                    </span>
                    <span className="mt-1 block h-1 overflow-hidden rounded-full bg-[#E6EDF1]">
                      <span className="block h-full" style={{ width: `${shareOf(f) * 100}%`, background: subjectColor(f.subject) }} />
                    </span>
                  </span>
                </button>
              ))}
            <button
              type="button"
              onClick={() => setAdding(true)}
              className="flex shrink-0 items-center gap-1.5 rounded-2xl border-2 border-dashed border-input px-4 font-heading font-bold text-primary outline-none hover:bg-primary/5 focus-visible:ring-3 focus-visible:ring-ring/40"
            >
              <Plus className="size-4" aria-hidden />
              Add a PDF
            </button>
          </div>
        </div>
      )}

      {file && installMode === 'ios' && (
        <p className="shrink-0 text-center text-xs text-muted-foreground">Tip: add ProjectRMT to your Home Screen, so this iPad keeps your PDFs even when you don’t open it for a while.</p>
      )}

      {file && (device.data?.onDevice.has(file.fingerprint) ?? true) && (
        <StartBar
          file={file}
          pickedPart={pickedPart}
          pickedPage={pickedPage}
          onStart={(page) => navigate(`/study/read/${file.id}?page=${page}`)}
        />
      )}

      {addDialog}

      {file && (
        <CardsSheet
          open={cardsOpen}
          cards={cardsOf(file.id)}
          page={resumePage(file.lastPage, file.pageCount)}
          onClose={() => setCardsOpen(false)}
          onGo={(p) => navigate(`/study/read/${file.id}?page=${p}`)}
          onEdit={(card) => {
            setCardsOpen(false)
            setEditingCard(editDraft(card, file.name))
          }}
        />
      )}
      <MakeCardDialog draft={editingCard} onClose={() => setEditingCard(null)} onSaved={() => setEditingCard(null)} />

      {file && (
        <EditChaptersDialog
          file={file}
          userId={userId}
          open={editingChapters}
          onClose={() => setEditingChapters(false)}
          onSaved={() => {
            setEditingChapters(false)
            setPickedPart(null)
            setPickedPage(null)
            refresh()
          }}
        />
      )}

      <Dialog open={removing} onClose={() => setRemoving(false)} labelledBy="remove-heading">
        {file && (
          <div className="space-y-4">
            <div className="space-y-1">
              <h2 id="remove-heading" className="text-xl font-bold">
                Remove “{file.name}”?
              </h2>
              <p className="text-muted-foreground">It is removed from this device and from your Study Room, with what you’ve read in it. This can’t be undone.</p>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <button type="button" className={cn(quietButtonClass, 'sm:order-2')} onClick={() => setRemoving(false)}>
                Keep it
              </button>
              <button
                type="button"
                className={cn(quietButtonClass, 'border-wrong text-wrong hover:bg-wrong-soft sm:order-1')}
                onClick={async () => {
                  try {
                    await deleteStudyFile(file.id)
                    await deleteDeviceFile(userId, file.fingerprint)
                    setRemoving(false)
                    setSelectedId(null)
                    setPickedPart(null)
                    setPickedPage(null)
                    refresh()
                  } catch {
                    setNotice('Couldn’t remove it. Check your internet connection, then try again.')
                    setRemoving(false)
                  }
                }}
              >
                <Trash2 className="size-4" aria-hidden />
                Remove
              </button>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  )
}

/** No PDFs yet: what the Study Room is, in three lines, and the one button. */
function EmptyRoom({ onAdd }: { onAdd: () => void }) {
  return (
    <section className="flex flex-col items-center gap-5 rounded-3xl border-2 border-ink bg-card px-6 py-10 text-center shadow-toon">
      <span className="flex size-16 items-center justify-center rounded-2xl bg-primary/10 text-primary">
        <BookOpen className="size-8" aria-hidden />
      </span>
      <div className="max-w-md space-y-2">
        <h2 className="text-2xl font-bold">Your reviewers, in one place</h2>
        <p className="text-muted-foreground">Add a PDF of your reviewer or notes. Read it here with no distractions, and see how much of each chapter you’ve covered.</p>
      </div>
      <ul className="space-y-1.5 text-left text-sm">
        <li className="flex items-center gap-2">
          <Check className="size-4 text-correct" aria-hidden /> Picks up where you left off, on any device
        </li>
        <li className="flex items-center gap-2">
          <Check className="size-4 text-correct" aria-hidden /> Chapters from the PDF, or every 10 pages for notes
        </li>
        <li className="flex items-center gap-2">
          <Lock className="size-4 text-primary" aria-hidden /> The file stays on your device, only you can see it
        </li>
      </ul>
      <button type="button" onClick={onAdd} className={cn(heroButtonClass, 'focus-visible:ring-ring/50')}>
        <Plus className="size-5" aria-hidden />
        Add a PDF
      </button>
    </section>
  )
}

/** Tablets and computers: the Study Room is one screen tall, so the page grid fits its box; phones scroll. */
const TABLET_UP = '(min-width: 768px)'
function useTabletUp() {
  return useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia(TABLET_UP)
      query.addEventListener('change', onChange)
      return () => query.removeEventListener('change', onChange)
    },
    () => window.matchMedia(TABLET_UP).matches,
  )
}

/**
 * The PDF up front, like a book's page in a bookstore app (redesigned 2026-12-14: a short PDF left most of a
 * one-screen card blank). From 1024px: a big cover on the left, the facts on the right. Narrower: a small
 * cover beside the title. Then the % read and its bar; the pages themselves for a short PDF (PageGrid), the
 * chapter map and list for a longer one; three small facts; Edit chapters and Remove (away from the %).
 */
function FileHero({
  file,
  userId,
  cover,
  onDevice,
  pickedPart,
  onPickPart,
  pickedPage,
  onPickPage,
  onRemove,
  onEditChapters,
  onReattached,
  notice,
  cardCount,
  dueCount,
  onReview,
  onCards,
}: {
  file: StudyFile
  userId: string
  cover: string | null
  onDevice: boolean
  pickedPart: number | null
  onPickPart: (index: number) => void
  pickedPage: number | null
  onPickPage: (page: number) => void
  onRemove: () => void
  onEditChapters: () => void
  onReattached: () => void
  notice: string | null
  cardCount: number
  dueCount: number
  onReview: () => void
  onCards: () => void
}) {
  const color = subjectColor(file.subject)
  const resume = resumePage(file.lastPage, file.pageCount)
  const segments = useMemo(() => chapterMap(file.parts, file.pagesRead, resume), [file, resume])
  const currentIndex = partIndexOf(file.parts, resume)
  const chapters = hasChapters(file.parts)
  const listRef = useRef<HTMLOListElement>(null)
  const tabletUp = useTabletUp()
  const short = file.pageCount <= PAGE_GRID_MAX

  // Show where she is in a long chapter list.
  useEffect(() => {
    const row = listRef.current?.querySelector<HTMLElement>('[data-current="true"]')
    if (row && listRef.current) listRef.current.scrollTop = row.offsetTop - listRef.current.offsetTop - 8
  }, [file.id])

  const selected = pickedPart ?? currentIndex
  const unit = chapters ? 'chapters' : file.parts.length === 1 ? 'part' : 'parts'
  const readCount = Math.min(file.pagesRead.size, file.pageCount)
  const left = file.pageCount - readCount
  const factClass = 'rounded-2xl border-2 border-ink/60 px-3 py-2 text-left lg:py-1.5'

  // Three small facts (time spent, pages to go, her cards from this PDF: tap to see them), then Edit chapters
  // and Remove (away from the %). From 1024px they stand under the big cover, so the pages get the height.
  const footer = (
    <>
      {/* Three small facts: time spent, pages to go, and her cards from this PDF (tap: see them). */}
      <div className="grid shrink-0 grid-cols-3 gap-2 lg:grid-cols-1">
        <div className={factClass}>
          <span className="block font-heading text-lg leading-tight font-bold tabular-nums sm:text-xl">{file.readingSeconds < 60 ? (file.readingSeconds === 0 ? '0 min' : '<1 min') : durationLabel(file.readingSeconds)}</span>
          <span className="block text-xs text-muted-foreground">reading time</span>
        </div>
        <div className={factClass}>
          <span className="block font-heading text-lg leading-tight font-bold tabular-nums sm:text-xl">{left === 0 ? 'All read' : left}</span>
          <span className="block text-xs text-muted-foreground">{left === 0 ? 'every page' : left === 1 ? 'page left' : 'pages left'}</span>
        </div>
        <button type="button" onClick={onCards} className={cn(factClass, 'outline-none hover:bg-secondary/40 focus-visible:ring-3 focus-visible:ring-ring/40')}>
          <span className="block font-heading text-lg leading-tight font-bold tabular-nums sm:text-xl">{cardCount}</span>
          <span className="block text-xs text-muted-foreground">{cardCount === 1 ? 'card made' : 'cards made'}</span>
        </button>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-x-5 gap-y-2">
        <button type="button" onClick={onEditChapters} className="flex items-center gap-1.5 text-sm font-bold text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/40">
          <Pencil className="size-3.5" aria-hidden />
          {chapters ? 'Edit chapters' : 'Split into your own parts'}
        </button>
        <button type="button" onClick={onRemove} className="flex items-center gap-1.5 text-sm font-bold text-wrong outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/40">
          <Trash2 className="size-3.5" aria-hidden />
          Remove
        </button>
      </div>
    </>
  )

  return (
    // md:overflow-y-auto: the last resort on a very short window (or zoomed far in): the card scrolls inside
    // instead of spilling over Continue.
    <section aria-labelledby="file-heading" className="flex min-w-0 flex-col gap-4 rounded-3xl border-2 border-ink bg-card p-4 shadow-toon sm:p-5 md:min-h-0 md:flex-1 md:overflow-y-auto lg:flex-row lg:gap-6">
      {/* From 1024px: the cover, big, on the left (it fills the height a short PDF would leave blank). */}
      {/* The cover takes what the facts under it leave: on a short screen (or zoomed in) it gets shorter (its top
          stays in view) instead of pushing Remove out of the card. */}
      <div className="hidden min-h-0 w-44 shrink-0 flex-col gap-3 lg:flex xl:w-52">
        <div className="min-h-16 flex-1">
          <Cover src={cover} name={file.name} color={color} className="aspect-[3/4] h-auto max-h-full w-full" />
        </div>
        <div className="flex shrink-0 flex-col gap-2.5">{footer}</div>
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-4 md:min-h-0">
        <div className="flex items-start gap-4">
          <Cover src={cover} name={file.name} color={color} className="max-sm:h-24 max-sm:w-18 lg:hidden" />
          <div className="min-w-0 flex-1">
            <h2 id="file-heading" className="text-lg leading-tight font-bold break-words hyphens-auto sm:text-xl lg:text-2xl">
              {file.name}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              <span className="mr-1.5 rounded-md px-1.5 py-px text-xs font-bold text-white" style={{ background: color }}>
                {file.subject === 'MIXED' ? 'Mixed' : file.subject}
              </span>
              {file.pageCount} pages{file.parts.length > 1 ? ` · ${file.parts.length} ${unit}` : ''} · {lastReadLabel(file).replace(/^Last read/, 'last read').replace(/^Not started yet/, 'not started yet')}
            </p>
            <p className="mt-3 flex flex-wrap items-baseline gap-x-2.5">
              <span className="font-heading text-4xl leading-none font-bold tabular-nums sm:text-5xl">{percentLabel(shareRead(file.pagesRead, file.pageCount))}</span>
              <span className="text-sm font-semibold text-muted-foreground">
                read · {readCount} of {file.pageCount} pages
              </span>
            </p>
            <span className="mt-2 block h-2.5 overflow-hidden rounded-full bg-[#E6EDF1]" aria-hidden>
              <span className="block h-full rounded-full" style={{ width: `${shareRead(file.pagesRead, file.pageCount) * 100}%`, background: color }} />
            </span>
          </div>
        </div>

        {notice && <p className="rounded-xl bg-correct-soft px-3.5 py-2.5 text-sm font-semibold text-correct">{notice}</p>}

        {/* Cards from this PDF that are due: Review (white, so Continue stays the main action). */}
        {dueCount > 0 && (
          <div className="flex shrink-0 items-center gap-3 rounded-2xl border-2 border-ink/60 bg-highlight-soft px-3.5 py-2.5">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-highlight font-heading font-bold tabular-nums">{dueCount}</span>
            <span className="min-w-0 flex-1 font-bold">
              {dueCount} {dueCount === 1 ? 'card' : 'cards'} due from this PDF
            </span>
            <button type="button" onClick={onReview} className={cn(quietButtonClass, 'shrink-0')}>
              <Layers className="size-4" aria-hidden />
              Review {dueCount}
            </button>
          </div>
        )}

        {!onDevice && <Reattach file={file} userId={userId} onDone={onReattached} />}

        {short ? (
          // A short PDF: its pages, to see what's read and tap where to start.
          <div className="flex flex-col gap-1 md:min-h-0 md:flex-1">
            <p className="flex justify-between gap-3 text-xs font-bold tracking-wide text-muted-foreground uppercase">
              Pages
              <span className="tracking-normal text-primary normal-case">Tap a page to read from it</span>
            </p>
            <PageGrid file={file} userId={userId} onDevice={onDevice} resume={resume} selected={pickedPage ?? resume} bounded={tabletUp} onPick={onPickPage} />
          </div>
        ) : (
          <>
            {file.parts.length > 1 && (
              <div className="space-y-2">
                <ChapterMap segments={segments} color={color} onPick={onPickPart} />
                <p className="flex justify-between gap-3 text-sm text-muted-foreground">
                  <span className="min-w-0 truncate">
                    <span className="font-bold text-foreground">{file.parts[currentIndex]?.title}</span> · {percentLabel(segments[currentIndex]?.read ?? 0)}
                  </span>
                  <span className="shrink-0">{partPosition(file.parts, currentIndex, chapters)}</span>
                </p>
              </div>
            )}
            {file.parts.length > 1 ? (
              <ol ref={listRef} className="max-h-64 divide-y divide-border overflow-y-auto rounded-2xl border-2 border-ink/60 md:max-h-none md:min-h-0 md:flex-1" aria-label={chapters ? 'Chapters' : 'Parts'}>
                {file.parts.map((part, i) => {
                  const pages = part.end - part.start + 1
                  const read = readInPart(part, file.pagesRead)
                  const done = read === pages
                  const isCurrent = i === currentIndex
                  return (
                    <li key={i} data-current={isCurrent}>
                      <button
                        type="button"
                        onClick={() => onPickPart(i)}
                        aria-pressed={selected === i}
                        className={cn('flex w-full items-center gap-3 px-3.5 py-2.5 text-left outline-none hover:bg-secondary/40 focus-visible:bg-secondary/60', selected === i && 'bg-highlight-soft')}
                      >
                        <span className="w-7 shrink-0 text-sm font-bold text-muted-foreground tabular-nums">{i + 1}</span>
                        <span className={cn('min-w-0 flex-1 truncate', isCurrent && 'font-bold')}>{part.title}</span>
                        <span
                          className={cn(
                            'shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums',
                            done ? 'bg-correct-soft text-correct' : isCurrent ? 'bg-highlight-soft text-[#8A5A00]' : 'bg-secondary text-muted-foreground',
                          )}
                        >
                          {done ? 'Done' : isCurrent ? `At p. ${resume}` : read > 0 ? `${Math.floor((read / pages) * 100)}% read` : `${pages} ${pages === 1 ? 'page' : 'pages'}`}
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ol>
            ) : (
              // A long PDF in one part (no chapters found): nothing to list; the space goes to the facts below.
              <div className="hidden md:block md:flex-1" />
            )}
          </>
        )}

        <div className="contents lg:hidden">{footer}</div>
      </div>
    </section>
  )
}

/** On a device that doesn't have the PDF yet: pick the same file again (checked by its fingerprint). */
function Reattach({ file, userId, onDone }: { file: StudyFile; userId: string; onDone: () => void }) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function pick(picked: File | undefined) {
    if (!picked) return
    setBusy(true)
    setError(null)
    try {
      const pdf = await inspectPdf(picked, undefined, { findParts: false })
      if (pdf.fingerprint !== file.fingerprint) {
        setError('That’s a different PDF. Pick the same file you added before.')
        return
      }
      await saveDeviceFile(userId, pdf.fingerprint, { data: new Blob([pdf.data], { type: 'application/pdf' }), cover: pdf.cover })
      onDone()
    } catch (e) {
      setError(e instanceof UnreadablePdfError ? e.message : 'Couldn’t keep the file on this device. Free up some space, then try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-2 rounded-2xl border-2 border-dashed border-highlight bg-highlight-soft p-4">
      <p className="font-semibold">This PDF isn’t on this device yet.</p>
      <p className="text-sm text-muted-foreground">Your progress is saved. Add the same file here to keep reading.</p>
      <input ref={inputRef} type="file" accept="application/pdf,.pdf" className="sr-only" tabIndex={-1} onChange={(e) => {
        void pick(e.target.files?.[0])
        e.target.value = ''
      }} />
      <button type="button" disabled={busy} onClick={() => inputRef.current?.click()} className={cn(quietButtonClass, 'disabled:opacity-60')}>
        <FileSearch className="size-4" aria-hidden />
        {busy ? 'Checking the file…' : 'Find the file'}
      </button>
      {error && <p role="alert" className="text-sm font-semibold text-wrong">{error}</p>}
    </div>
  )
}

/**
 * Bottom of the page, in thumb reach on an iPad: the gold button, straight to reading. No goal to set first
 * (a "When do you want to stop?" picker was dropped: an extra decision before reading); she stops when she wants.
 */
function StartBar({ file, pickedPart, pickedPage, onStart }: { file: StudyFile; pickedPart: number | null; pickedPage: number | null; onStart: (page: number) => void }) {
  const resume = resumePage(file.lastPage, file.pageCount)
  const currentIndex = partIndexOf(file.parts, resume)
  // A chapter picked before the list changed (edited, another file) may not exist anymore: back to where she is.
  const target = pickedPart !== null && pickedPart < file.parts.length ? pickedPart : currentIndex
  const part = file.parts[target]
  // In the part she is in: go back to her page. Another part: its first page.
  // A page tapped in a short PDF's pages wins (only one of the two is ever picked).
  const page = pickedPage !== null && pickedPage <= file.pageCount ? pickedPage : null
  const startPage = page ?? (target === currentIndex ? resume : part.start)
  const fresh = file.pagesRead.size === 0 && resume === 1
  const label = startPage === resume ? (fresh ? 'Start reading' : `Continue at p. ${startPage}`) : `Read from p. ${startPage}`
  return (
    // Phone: sticks above the tab bar. Tablet and up: the last row of the one-screen page.
    <div className="z-[5] shrink-0 space-y-2 max-md:sticky max-md:bottom-[calc(5.5rem+env(safe-area-inset-bottom))] max-md:-mx-1 max-md:rounded-3xl max-md:bg-background/95 max-md:px-1 max-md:pt-2 max-md:pb-1 max-md:backdrop-blur">
      {page === null && target !== currentIndex && (
        <p className="truncate px-1 text-sm text-muted-foreground">
          {part.title} · {pageRangeLabel(part.start, part.end)}
        </p>
      )}
      <button type="button" onClick={() => onStart(startPage)} className={cn(heroButtonClass, 'h-14 w-full text-xl focus-visible:ring-ring/50 sm:w-full')}>
        <Play className="size-5 fill-current" aria-hidden />
        {label}
      </button>
    </div>
  )
}
