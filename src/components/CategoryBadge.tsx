import { iconFor } from '@/lib/icons'
import { cn } from '@/lib/cn'

export function CategoryIcon({ icon, color, size = 'md' }: { icon: string; color: string; size?: 'sm' | 'md' }) {
  const Icon = iconFor(icon)
  return (
    <span className={cn('inline-flex shrink-0 items-center justify-center rounded-xl', size === 'md' ? 'size-10' : 'size-8')} style={{ backgroundColor: `${color}22`, color }}>
      <Icon className={size === 'md' ? 'size-5' : 'size-4'} aria-hidden />
    </span>
  )
}
