import { Plus } from 'lucide-react'
import { useState } from 'react'

import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { cn } from '@/lib/utils'

import { usePatchTaskMutation, useTasksQuery } from '../hooks/use-tasks'
import { useTaskSheet } from '../hooks/use-task-sheet'
import type { Task } from '../types'
import { DueDate, UserAvatar } from './task-badges'
import { TaskCreateDialog } from './task-create-dialog'

interface TaskSubtasksProps {
  task: Task
  onError: (error: unknown) => void
}

export function TaskSubtasks({ task, onError }: TaskSubtasksProps) {
  const [creating, setCreating] = useState(false)
  const { openTask } = useTaskSheet()
  const patchTask = usePatchTaskMutation()
  const { data } = useTasksQuery({ parent: task.id, ordering: 'position', page_size: 100 })
  const subtasks = data?.results ?? []
  const done = subtasks.filter((subtask) => subtask.status === 'done').length

  function toggle(subtask: Task, checked: boolean) {
    patchTask.mutate({ id: subtask.id, patch: { status: checked ? 'done' : 'todo' } }, { onError })
  }

  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold">Subtasks</h3>
        <div className="flex items-center gap-2">
          {subtasks.length > 0 && (
            <span className="text-xs text-muted-foreground">
              {done}/{subtasks.length}
            </span>
          )}
          {!task.parent && (
            <Button size="xs" variant="ghost" onClick={() => setCreating(true)}>
              <Plus /> Add
            </Button>
          )}
        </div>
      </div>
      {subtasks.length === 0 && <p className="text-sm text-muted-foreground">No subtasks.</p>}
      <ul className="flex flex-col">
        {subtasks.map((subtask) => (
          <li key={subtask.id} className="flex items-center gap-2 rounded-lg px-1 py-1 hover:bg-accent/50">
            <Checkbox
              checked={subtask.status === 'done'}
              disabled={subtask.status === 'cancelled'}
              onCheckedChange={(checked) => toggle(subtask, checked === true)}
              aria-label={`Mark ${subtask.title} done`}
            />
            <button
              type="button"
              onClick={() => openTask(subtask.id)}
              className={cn(
                'flex-1 truncate text-left text-sm hover:underline',
                ['done', 'cancelled'].includes(subtask.status) && 'text-muted-foreground line-through',
              )}
            >
              {subtask.title}
            </button>
            <DueDate value={subtask.due_date} status={subtask.status} isOverdue={subtask.is_overdue} />
            <UserAvatar user={subtask.assignee_detail} size="sm" />
          </li>
        ))}
      </ul>
      <TaskCreateDialog open={creating} onOpenChange={setCreating} parent={task} />
    </section>
  )
}
