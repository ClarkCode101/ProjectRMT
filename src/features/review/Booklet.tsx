import { SUBJECT_COLOR } from '@/lib/books'

/**
 * A small exam booklet (the Mock exam's cover, in miniature): the subject's band, which paper, its code.
 * Its height steps with the picker's stage (GamePicker: 220px phones, 268px tablets, 300px from lg), so it never pokes out the top.
 */
export function Booklet({ code, label }: { code: string; label: string }) {
  const color = SUBJECT_COLOR[code] ?? '#0B6382'
  return (
    <span className="flex h-52 w-40 flex-col overflow-hidden rounded-2xl border-[3px] border-ink bg-card shadow-toon md:h-64 md:w-48 lg:h-72 lg:w-56">
      <span className="h-4 shrink-0 border-b-[3px] border-ink" style={{ background: color }} />
      <span className="flex flex-1 flex-col gap-3 p-4">
        <span className="text-[11px] font-bold tracking-widest text-muted-foreground uppercase">{label}</span>
        <span className="font-heading text-4xl leading-none font-bold md:text-5xl lg:text-6xl" style={{ color }}>
          {code}
        </span>
        <span className="block h-2 rounded-full bg-border" />
        <span className="block h-2 w-3/4 rounded-full bg-border" />
        <span className="block h-2 w-5/6 rounded-full bg-border" />
        <span className="mt-auto block h-3 rounded-full border-2 border-ink" style={{ background: `linear-gradient(90deg, ${color} 40%, transparent 40%)` }} />
      </span>
    </span>
  )
}
