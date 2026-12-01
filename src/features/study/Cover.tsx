import { cn } from '@/lib/utils'

/**
 * A PDF on the shelf: the picture of its first page (made when it was added on this device), with a thin
 * spine in the subject color and two pages stacked behind it, so it reads as "a book".
 * No picture (e.g. not on this device yet): a plain page with the name, so the shelf still looks right.
 */
export function Cover({ src, name, color, size = 'lg', className }: { src: string | null | undefined; name: string; color: string; size?: 'lg' | 'sm'; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        'relative block shrink-0 overflow-hidden rounded-[3px_8px_8px_3px] border border-ink/60 bg-card',
        size === 'lg' ? 'h-28 w-21 shadow-[3px_3px_0_#E3EAEE,6px_6px_0_#EEF3F6]' : 'h-12 w-9 shadow-[2px_2px_0_#E3EAEE]',
        className,
      )}
    >
      {src ? (
        <img src={src} alt="" className="absolute inset-0 size-full object-cover object-top" />
      ) : (
        <span className={cn('absolute inset-0 flex flex-col gap-1', size === 'lg' ? 'py-2.5 pr-2 pl-3.5' : 'py-1.5 pr-1 pl-2')}>
          <span className={cn('line-clamp-3 font-serif leading-tight font-bold text-foreground', size === 'lg' ? 'text-[11px]' : 'text-[5px]')}>{name}</span>
          <span className="h-0.5 w-4/5 rounded bg-border" />
          <span className="h-0.5 w-11/12 rounded bg-border" />
          <span className="h-0.5 w-3/5 rounded bg-border" />
        </span>
      )}
      <span className={cn('absolute inset-y-0 left-0', size === 'lg' ? 'w-1.5' : 'w-1')} style={{ background: color }} />
    </span>
  )
}
