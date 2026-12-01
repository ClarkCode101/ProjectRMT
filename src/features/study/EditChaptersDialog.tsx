import { useState } from 'react'
import { Dialog } from '@/components/Dialog'
import { heroButtonClass } from '@/components/report'
import { quietButtonClass } from '@/features/plan/planStyles'
import { getDeviceFile } from '@/lib/studyRoom/deviceFiles'
import { hasChapters, onePart, splitEvery, type Part } from '@/lib/studyRoom/progress'
import { cn } from '@/lib/utils'
import { updateStudyFileParts, type StudyFile } from './api'
import { PartsEditor } from './PartsEditor'
import { subjectColor } from './subjectColor'
import { useOpenPdf } from './useOpenPdf'

/**
 * Edit chapters (Study Room): the same list as when adding a PDF, for later. Renaming, splitting or joining
 * doesn't lose what she has read (that's kept per page). Saved to her account, so every device gets it.
 */
export function EditChaptersDialog({ file, userId, open, onClose, onSaved }: { file: StudyFile; userId: string; open: boolean; onClose: () => void; onSaved: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} labelledBy="edit-chapters-heading" variant="bottom" size="lg">
      {open && <EditForm file={file} userId={userId} onClose={onClose} onSaved={onSaved} />}
    </Dialog>
  )
}

function EditForm({ file, userId, onClose, onSaved }: { file: StudyFile; userId: string; onClose: () => void; onSaved: () => void }) {
  const [parts, setParts] = useState<Part[]>(file.parts)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const pdf = useOpenPdf(async () => {
    const saved = await getDeviceFile(userId, file.fingerprint)
    return saved ? saved.data.arrayBuffer() : null
  }, file.id)
  const chapters = hasChapters(parts)
  const changed = JSON.stringify(parts) !== JSON.stringify(file.parts)

  async function save() {
    setSaving(true)
    setError(null)
    try {
      await updateStudyFileParts(file.id, parts)
      onSaved()
    } catch {
      setError('Couldn’t save. Check your internet connection, then try again.')
      setSaving(false)
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 id="edit-chapters-heading" className="text-2xl font-bold">
          Edit chapters
        </h2>
        <p className="text-muted-foreground">
          {file.name} · {parts.length} {chapters ? 'chapters' : 'parts'}. Tap a name to change it. What you’ve read stays.
        </p>
      </div>
      <PartsEditor parts={parts} onChange={setParts} pdf={pdf} color={subjectColor(file.subject)} />
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        <button type="button" onClick={() => setParts(splitEvery(file.pageCount))} className="text-sm font-bold text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/40">
          Start over with 10-page parts
        </button>
        <button type="button" onClick={() => setParts(onePart(file.pageCount))} className="text-sm font-bold text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/40">
          Make it one part
        </button>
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
        <button type="button" onClick={() => void save()} disabled={!changed || saving} className={cn(heroButtonClass, 'focus-visible:ring-ring/50')}>
          {saving ? 'Saving…' : 'Save chapters'}
        </button>
      </div>
    </div>
  )
}
