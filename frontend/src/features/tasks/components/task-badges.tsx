import { CalendarDays, Flag } from 'lucide-react'

import { cn } from '@/lib/utils'

import { avatarColor, displayName, formatDueDate, initialsOf, PRIORITY_COLOR, STATUS_COLOR } from '../lib/presentation'
import {
  CLOSED_STATUSES,
  TASK_PRIORITY_LABELS,
  TASK_STATUS_LABELS,
  type TaskPriority,
  type TaskStatus,
  type UserSummary,
} from '../types'

export function StatusDot({ status, className }: { status: TaskStatus; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn('inline-block size-2.5 shrink-0 rounded-full', className)}
      style={{ backgroundColor: STATUS_COLOR[status] }}
    />
  )
}

export function StatusBadge({ status }: { status: TaskStatus }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md bg-muted/60 px-2 py-0.5 text-xs font-medium whitespace-nowrap text-foreground">
      <StatusDot status={status} className="size-2" />
      {TASK_STATUS_LABELS[status]}
    </span>
  )
}

export function PriorityFlag({ priority, withLabel = false }: { priority: TaskPriority; withLabel?: boolean }) {
  if (priority === 'normal' && !withLabel) return null
  return (
    <span
      className="inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap"
      style={{ color: PRIORITY_COLOR[priority] }}
      title={`${TASK_PRIORITY_LABELS[priority]} priority`}
    >
      <Flag className="size-3.5" fill={priority === 'urgent' ? 'currentColor' : 'none'} />
      {withLabel && TASK_PRIORITY_LABELS[priority]}
    </span>
  )
}

export function DueDate({ value, status, isOverdue }: { value: string | null; status: TaskStatus; isOverdue: boolean }) {
  if (!value) return null
  const closed = CLOSED_STATUSES.includes(status)
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 text-xs whitespace-nowrap',
        isOverdue && !closed ? 'font-medium text-destructive' : 'text-muted-foreground',
      )}
      title={value}
    >
      <CalendarDays className="size-3.5" />
      {formatDueDate(value)}
    </span>
  )
}

export function UserAvatar({
  user,
  size = 'md',
  className,
}: {
  user: UserSummary | null | undefined
  size?: 'sm' | 'md'
  className?: string
}) {
  const dimension = size === 'sm' ? 'size-5 text-[9px]' : 'size-7 text-[11px]'
  if (!user) {
    return (
      <span
        title="Unassigned"
        className={cn(
          'inline-flex shrink-0 items-center justify-center rounded-full border border-dashed border-muted-foreground/50 text-muted-foreground',
          dimension,
          className,
        )}
      >
        ?
      </span>
    )
  }
  return (
    <span
      title={displayName(user)}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white',
        dimension,
        className,
      )}
      style={{ backgroundColor: avatarColor(user.id) }}
    >
      {initialsOf(user)}
    </span>
  )
}
