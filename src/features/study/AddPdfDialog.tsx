import { BookMarked, FileUp, Lock, Scissors } from 'lucide-react'
import { useRef, useState } from 'react'
import { Dialog } from '@/components/Dialog'
import { heroButtonClass } from '@/components/report'
import { quietButtonClass } from '@/features/plan/planStyles'
import { saveDeviceFile } from '@/lib/studyRoom/deviceFiles'
import { inspectPdf, UnreadablePdfError, type InspectedPdf } from '@/lib/studyRoom/pdf'
import { onePart, splitEvery, SUBJECTS, type Part, type Subject } from '@/lib/studyRoom/progress'
import { cn } from '@/lib/utils'
import { addStudyFile, type StudyFile } from './api'
import { subjectColor } from './subjectColor'
import { Cover } from './Cover'
import { PartsEditor } from './PartsEditor'
import { useOpenPdf } from './useOpenPdf'

const SUBJECT_LABEL: Record<Subject, string> = { CC: 'CC', MICRO: 'MICRO', HEMA: 'HEMA', BBIS: 'BBIS', CM: 'CM', HTMLE: 'HTMLE', MIXED: 'Mixed' }

type Stage = { name: 'pick' } | { name: 'reading' } | { name: 'ready'; pdf: InspectedPdf } | { name: 'saving'; pdf: InspectedPdf }

/**
 * Add a PDF: pick the file, say its subject, done. The file is saved on this device only; her account gets
 * its name, subject, pages and chapters, so the progress follows her to other devices.
 */
export function AddPdfDialog({ open, onClose, userId, onAdded }: { open: boolean; onClose: () => void; userId: string; onAdded: (file: StudyFile, existed: boolean) => void }) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [stage, setStage] = useState<Stage>({ name: 'pick' })
  const [subject, setSubject] = useState<Subject | null>(null)
  const [error, setError] = useState<string | null>(null)
  // While a PDF without bookmarks is searched for chapter headings: pages done, of how many.
  const [scan, setScan] = useState<{ done: number; total: number } | null>(null)
  // The chapters she will add (found, then maybe fixed), and for a PDF with none: 10-page parts or one part.
  const [parts, setParts] = useState<Part[]>([])
  const [plain, setPlain] = useState<'every10' | 'one' | null>(null)

  function close() {
    if (stage.name === 'reading' || stage.name === 'saving') return // finishing; closing now would lose it
    setStage({ name: 'pick' })
    setSubject(null)
    setError(null)
    setParts([])
    setPlain(null)
    onClose()
  }

  async function pick(file: File | undefined) {
    if (!file) return
    setError(null)
    setStage({ name: 'reading' })
    try {
      const inspected = await inspectPdf(file, (done, total) => setScan({ done, total }))
      setParts(inspected.parts)
      setPlain(inspected.source === 'none' ? (inspected.pageCount <= 10 ? 'one' : 'every10') : null)
      setStage({ name: 'ready', pdf: inspected })
    } catch (e) {
      setError(e instanceof UnreadablePdfError ? e.message : 'This file couldn’t be read. Try another PDF.')
      setStage({ name: 'pick' })
    } finally {
      setScan(null)
    }
  }

  async function add() {
    if (stage.name !== 'ready' || !subject) return
    const pdf = stage.pdf
    setStage({ name: 'saving', pdf })
    setError(null)
    try {
      await saveDeviceFile(userId, pdf.fingerprint, { data: new Blob([pdf.data], { type: 'application/pdf' }), cover: pdf.cover })
    } catch {
      setError('There isn’t enough space on this device to keep this PDF. Free up some space, then try again.')
      setStage({ name: 'ready', pdf })
      return
    }
    try {
      const { file, existed } = await addStudyFile({ fingerprint: pdf.fingerprint, name: pdf.name, subject, pageCount: pdf.pageCount, parts: chosenParts })
      setStage({ name: 'pick' })
      setSubject(null)
      onAdded(file, existed)
    } catch {
      setError('Couldn’t save it to your account. Check your internet connection, then try again.')
      setStage({ name: 'ready', pdf })
    }
  }

  const pdf = stage.name === 'ready' || stage.name === 'saving' ? stage.pdf : null
  // The parts that will be saved: her (fixed) chapters, or for a PDF with none, what she picked.
  const chosenParts = !pdf ? [] : plain === 'one' ? onePart(pdf.pageCount) : plain === 'every10' ? splitEvery(pdf.pageCount) : parts
  // Page pictures for Split at a page, from the file she picked.
  const openPdf = useOpenPdf(pdf ? async () => pdf.data : null, pdf?.fingerprint ?? '')

  return (
    <Dialog open={open} onClose={close} labelledBy="add-pdf-heading" variant="bottom" size="lg">
      <div className="space-y-5">
        <h2 id="add-pdf-heading" className="text-2xl font-bold">
          Add a PDF
        </h2>

        <input ref={inputRef} type="file" accept="application/pdf,.pdf" className="sr-only" tabIndex={-1} onChange={(e) => {
          void pick(e.target.files?.[0])
          e.target.value = '' // the same file can be picked again
        }} />

        {pdf ? (
          <div className="flex items-center gap-4 rounded-2xl border-2 border-dashed border-input bg-secondary/30 p-4">
            <Cover src={pdf.cover} name={pdf.name} color={subject ? subjectColor(subject) : 'var(--input)'} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="truncate font-heading text-lg font-bold">{pdf.name}</p>
              <p className="text-sm text-muted-foreground">
                {pdf.pageCount} {pdf.pageCount === 1 ? 'page' : 'pages'}
              </p>
            </div>
            <button type="button" disabled={stage.name === 'saving'} onClick={() => inputRef.current?.click()} className="rounded-lg px-2 py-1 font-semibold text-primary outline-none hover:bg-primary/10 focus-visible:ring-3 focus-visible:ring-ring/40 disabled:opacity-50">
              Change
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={stage.name === 'reading'}
            className="flex w-full flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-input bg-secondary/30 px-4 py-8 text-center outline-none hover:bg-secondary/60 focus-visible:ring-3 focus-visible:ring-ring/40 disabled:opacity-70"
          >
            <FileUp className="size-8 text-primary" aria-hidden />
            <span className="font-heading text-lg font-bold">{stage.name === 'reading' ? (scan ? 'Looking for chapters…' : 'Reading the PDF…') : 'Choose a PDF'}</span>
            <span className="text-sm text-muted-foreground">
              {stage.name === 'reading' && scan ? `Page ${scan.done} of ${scan.total}` : 'Your reviewer, book chapters or notes'}
            </span>
            {stage.name === 'reading' && scan && (
              <span className="mt-1 block h-1.5 w-48 overflow-hidden rounded-full bg-border" aria-hidden>
                <span className="block h-full bg-primary transition-[width]" style={{ width: `${(scan.done / scan.total) * 100}%` }} />
              </span>
            )}
          </button>
        )}

        {pdf && (
          <fieldset className="space-y-2">
            <legend className="mb-2 text-xs font-bold tracking-wide text-muted-foreground uppercase">What subject is this?</legend>
            <div className="flex flex-wrap gap-2">
              {SUBJECTS.map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={subject === s}
                  onClick={() => setSubject(s)}
                  className={cn(
                    'h-11 min-w-14 rounded-xl border-2 px-3 font-heading text-sm font-bold outline-none focus-visible:ring-3 focus-visible:ring-ring/40',
                    subject === s ? 'border-transparent text-white' : 'border-ink bg-card hover:bg-secondary/60',
                  )}
                  style={subject === s ? { background: subjectColor(s) } : undefined}
                >
                  {SUBJECT_LABEL[s]}
                </button>
              ))}
            </div>
          </fieldset>
        )}

        {pdf && (
          <ChaptersCheck
            source={pdf.source}
            pageCount={pdf.pageCount}
            parts={parts}
            onParts={setParts}
            plain={plain}
            onPlain={setPlain}
            pdf={openPdf}
            color={subject ? subjectColor(subject) : 'var(--primary)'}
          />
        )}

        <p className="flex gap-2.5 rounded-xl bg-secondary/60 px-3.5 py-3 text-sm leading-snug">
          <Lock className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
          <span>The file stays on this device and only you can see it. What you’ve read is saved to your account, so on another device you just add the same file again.</span>
        </p>

        {error && (
          <p role="alert" className="rounded-xl border-2 border-wrong bg-wrong-soft px-3.5 py-2.5 text-sm font-semibold text-wrong">
            {error}
          </p>
        )}

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" onClick={close} disabled={stage.name === 'reading' || stage.name === 'saving'} className={cn(quietButtonClass, 'h-12 disabled:opacity-50')}>
            Cancel
          </button>
          <button type="button" onClick={() => void add()} disabled={!pdf || !subject || stage.name === 'saving'} className={cn(heroButtonClass, 'focus-visible:ring-ring/50')}>
            {stage.name === 'saving' ? 'Adding…' : 'Add to Study Room'}
          </button>
        </div>
        {pdf && !subject && <p className="-mt-3 text-right text-xs text-muted-foreground">Pick the subject first.</p>}
      </div>
    </Dialog>
  )
}

/**
 * "Check the chapters": what was found and where it came from, so she knows whether to look closer.
 * Chapters found: the list, ready to use or fix (rename, split, join), or "Use 10-page parts instead".
 * None found (most notes): every 10 pages or one part, and a pointer to New part while reading.
 */
function ChaptersCheck({
  source,
  pageCount,
  parts,
  onParts,
  plain,
  onPlain,
  pdf,
  color,
}: {
  source: InspectedPdf['source']
  pageCount: number
  parts: Part[]
  onParts: (next: Part[]) => void
  plain: 'every10' | 'one' | null
  onPlain: (next: 'every10' | 'one' | null) => void
  pdf: Parameters<typeof PartsEditor>[0]['pdf']
  color: string
}) {
  const found = source !== 'none'
  if (found && plain === null) {
    return (
      <section className="space-y-3" aria-labelledby="chapters-heading">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 id="chapters-heading" className="text-lg font-bold">
              {parts.length} chapters found
            </h3>
            <p className="text-sm text-muted-foreground">Check that they look right. Tap a name to change it.</p>
          </div>
          <span className="flex items-center gap-1.5 rounded-full bg-correct-soft px-2.5 py-1 text-xs font-bold text-correct">
            <BookMarked className="size-3.5" aria-hidden />
            {source === 'bookmarks' ? 'From the PDF’s bookmarks' : 'From the chapter headings'}
          </span>
        </div>
        <PartsEditor parts={parts} onChange={onParts} pdf={pdf} color={color} />
        <button type="button" onClick={() => onPlain('every10')} className="text-sm font-bold text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/40">
          Wrong chapters? Use 10-page parts instead
        </button>
      </section>
    )
  }
  return (
    <section className="space-y-3" aria-labelledby="chapters-heading">
      <div>
        <h3 id="chapters-heading" className="text-lg font-bold">
          {found ? 'Plain parts' : 'No chapters found'}
        </h3>
        <p className="text-sm text-muted-foreground">{found ? 'The chapters found are set aside. Pick how to split it.' : 'Notes often don’t have any. Pick how to split it.'}</p>
      </div>
      <div className="grid grid-cols-2 gap-1 rounded-2xl bg-secondary p-1" role="radiogroup" aria-labelledby="chapters-heading">
        {(
          [
            ['every10', 'Every 10 pages', `${splitEvery(pageCount).length} parts`],
            ['one', 'One part', 'the whole file'],
          ] as const
        ).map(([value, label, sub]) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={plain === value}
            onClick={() => onPlain(value)}
            className={cn('rounded-xl px-2 py-2 text-center outline-none focus-visible:ring-3 focus-visible:ring-ring/40', plain === value ? 'bg-card shadow-sm' : 'text-muted-foreground')}
          >
            <span className="block font-bold">{label}</span>
            <span className="block text-xs">{sub}</span>
          </button>
        ))}
      </div>
      <p className="flex gap-2.5 rounded-xl bg-secondary/60 px-3.5 py-3 text-sm leading-snug">
        <Scissors className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
        <span>
          Want your own parts, like “Coag factors”? While reading, tap <b>New part</b> on the page where it starts.
        </span>
      </p>
      {found && (
        <button type="button" onClick={() => onPlain(null)} className="text-sm font-bold text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/40">
          Use the {parts.length} chapters found
        </button>
      )}
    </section>
  )
}
