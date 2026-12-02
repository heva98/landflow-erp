import { CheckSquare, ListTree, MessageSquare } from 'lucide-react'
import type { HTMLAttributes, Ref } from 'react'

import { cn } from '@/lib/utils'

import type { Task } from '../types'
import { DueDate, PriorityFlag, UserAvatar } from './task-badges'

interface TaskCardProps extends HTMLAttributes<HTMLDivElement> {
  task: Task
  dragging?: boolean
  overlay?: boolean
  ref?: Ref<HTMLDivElement>
}

export function TaskCard({ task, dragging = false, overlay = false, className, ref, ...props }: TaskCardProps) {
  const closed = task.status === 'done' || task.status === 'cancelled'
  return (
    <div
      ref={ref}
      {...props}
      className={cn(
        'flex cursor-pointer flex-col gap-2 rounded-xl border border-border bg-card p-3 text-left shadow-xs transition-shadow outline-none select-none hover:border-primary/40 hover:shadow-sm focus-visible:ring-3 focus-visible:ring-ring/50',
        dragging && 'opacity-40',
        overlay && 'rotate-1 cursor-grabbing shadow-lg ring-2 ring-primary/40',
        className,
      )}
    >
      <div className="flex items-start gap-2">
        <span className={cn('flex-1 text-sm leading-snug font-medium', closed && 'text-muted-foreground line-through')}>
          {task.title}
        </span>
        <PriorityFlag priority={task.priority} />
      </div>
      <div className="flex items-center gap-2.5 text-xs text-muted-foreground">
        <span className="font-mono text-[11px]">{task.reference.slice(-8)}</span>
        <DueDate value={task.due_date} status={task.status} isOverdue={task.is_overdue} />
        {task.subtask_count > 0 && (
          <span className="inline-flex items-center gap-1" title="Subtasks done">
            <ListTree className="size-3.5" />
            {task.subtask_done_count}/{task.subtask_count}
          </span>
        )}
        {task.checklist_total > 0 && (
          <span className="inline-flex items-center gap-1" title="Checklist">
            <CheckSquare className="size-3.5" />
            {task.checklist_done}/{task.checklist_total}
          </span>
        )}
        {task.comment_count > 0 && (
          <span className="inline-flex items-center gap-1" title="Comments">
            <MessageSquare className="size-3.5" />
            {task.comment_count}
          </span>
        )}
        <UserAvatar user={task.assignee_detail} size="sm" className="ml-auto" />
      </div>
    </div>
  )
}
