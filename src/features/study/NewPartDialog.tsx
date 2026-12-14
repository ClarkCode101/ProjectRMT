import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Dialog } from '@/components/Dialog'
import { heroButtonClass } from '@/components/report'
import { quietButtonClass } from '@/features/plan/planStyles'
import { chapterMap, pageRangeLabel, partIndexOf, renamePart, splitAt } from '@/lib/studyRoom/progress'
import { cn } from '@/lib/utils'
import { studyFilesOptions, updateStudyFileParts, type StudyFile } from './api'
import { ChapterMap } from './ChapterMap'
import { subjectColor } from './subjectColor'

/**
 * New part (reader): a part that starts on the page she is reading, with an optional name ("Coag factors").
 * If a part already starts on this page, it offers to rename that one instead. Saved to her account.
 */
export function NewPartDialog({ file, page, word = 'part', open, onClose }: { file: StudyFile; page: number; word?: 'chapter' | 'part'; open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} labelledBy="new-part-heading" variant="bottom" size="lg">
      {open && <NewPartForm key={page} file={file} page={page} word={word} onClose={onClose} />}
    </Dialog>
  )
}

function NewPartForm({ file, page, word, onClose }: { file: StudyFile; page: number; word: 'chapter' | 'part'; onClose: () => void }) {
  const queryClient = useQueryClient()
  const index = partIndexOf(file.parts, page)
  const part = file.parts[index]
  const startsHere = part.start === page
  const [name, setName] = useState(startsHere ? part.title : '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const next = startsHere ? renamePart(file.parts, index, name) : splitAt(file.parts, page, name)
  const preview = chapterMap(next, file.pagesRead, page)
  const newIndex = partIndexOf(next, page)

  async function save() {
    setSaving(true)
    setError(null)
    try {
      await updateStudyFileParts(file.id, next)
      await queryClient.invalidateQueries({ queryKey: studyFilesOptions.queryKey })
      onClose()
    } catch {
      setError('Couldn’t save. Check your internet connection, then try again.')
      setSaving(false)
    }
  }

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
    >
      <div>
        <h2 id="new-part-heading" className="text-2xl font-bold">
          {startsHere ? `Rename the ${word} on p. ${page}` : `New ${word} from p. ${page}`}
        </h2>
        {startsHere && <p className="text-muted-foreground">A {word} already starts on this page. You can give it a new name.</p>}
      </div>

      <div className="space-y-1.5">
        <label htmlFor="new-part-name" className="block text-xs font-bold tracking-wide text-muted-foreground uppercase">
          {startsHere ? 'Name' : 'Name it (optional)'}
        </label>
        <input
          id="new-part-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Coag factors"
          maxLength={120}
          className="w-full rounded-xl border-2 border-input bg-card px-3.5 py-3 text-lg font-semibold outline-none focus:border-primary"
        />
      </div>

      <div className="space-y-2.5">
        <ChapterMap segments={preview} color={subjectColor(file.subject)} />
        {!startsHere && (
          <div className="space-y-1.5 rounded-2xl border-2 border-ink/60 bg-secondary/30 p-3.5">
            <p className="flex justify-between gap-3">
              <span className="min-w-0 truncate">{next[newIndex - 1]?.title}</span>
              <span className="shrink-0 text-sm text-muted-foreground">{pageRangeLabel(part.start, page - 1)}</span>
            </p>
            <p className="flex justify-between gap-3 font-bold">
              <span className="min-w-0 truncate">{next[newIndex]?.title}</span>
              <span className="shrink-0 text-sm text-muted-foreground">
                {pageRangeLabel(page, part.end)} · {part.end - page + 1} {part.end - page + 1 === 1 ? 'page' : 'pages'}
              </span>
            </p>
          </div>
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
        <button type="submit" disabled={saving || (startsHere && name.trim() === part.title)} className={cn(heroButtonClass, 'focus-visible:ring-ring/50')}>
          {saving ? 'Saving…' : startsHere ? 'Save name' : `Start a new ${word}`}
        </button>
      </div>
    </form>
  )
}
