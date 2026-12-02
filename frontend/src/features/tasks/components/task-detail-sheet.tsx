import { CornerLeftUp, Eye, EyeOff, Link2, Loader2, MoreHorizontal, Trash2, X } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'

import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { Textarea } from '@/components/ui/textarea'
import { useAuth } from '@/features/auth/hooks/use-auth'

import {
  useAssignTaskMutation,
  useDeleteTaskMutation,
  useTaskQuery,
  useUpdateTaskMutation,
  useWatchTaskMutation,
} from '../hooks/use-tasks'
import { useTaskSheet } from '../hooks/use-task-sheet'
import { recordRoute, recordTypeLabel } from '../lib/activity'
import { canAssignOthers, canDeleteTasks } from '../lib/permissions'
import { displayName, extractError } from '../lib/presentation'
import {
  TASK_PRIORITIES,
  TASK_PRIORITY_LABELS,
  TASK_STATUSES,
  TASK_STATUS_LABELS,
  type TaskDetail,
  type TaskPatch,
  type TaskPriority,
  type TaskStatus,
} from '../types'
import { PersonPicker } from './person-picker'
import { PriorityFlag, StatusDot, UserAvatar } from './task-badges'
import { TaskChecklist } from './task-checklist'
import { TaskConversation } from './task-conversation'
import { TaskSubtasks } from './task-subtasks'

/**
 * Side panel for the task in ?task=<id>. Mount once per page; it opens and
 * closes itself from the URL.
 */
export function TaskDetailSheet() {
  const { openTaskId, closeTask } = useTaskSheet()
  const { data: task, isLoading, isError } = useTaskQuery(openTaskId)

  return (
    <Sheet open={Boolean(openTaskId)} onOpenChange={(open) => !open && closeTask()}>
      <SheetContent className="w-full gap-0 overflow-y-auto p-0 sm:max-w-2xl">
        {isLoading && (
          <div className="flex flex-1 items-center justify-center text-muted-foreground">
            <SheetTitle className="sr-only">Loading task</SheetTitle>
            <Loader2 className="size-5 animate-spin" />
          </div>
        )}
        {isError && (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
            <SheetTitle>Task not available</SheetTitle>
            <SheetDescription>It may have been deleted, or you no longer have access to it.</SheetDescription>
          </div>
        )}
        {task && <TaskDetailBody key={task.id} task={task} />}
      </SheetContent>
    </Sheet>
  )
}

function TaskDetailBody({ task }: { task: TaskDetail }) {
  const { user } = useAuth()
  const { openTask, closeTask } = useTaskSheet()
  const updateTask = useUpdateTaskMutation(task.id)
  const assignTask = useAssignTaskMutation(task.id)
  const watchTask = useWatchTaskMutation(task.id)
  const deleteTask = useDeleteTaskMutation()
  const [error, setError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const onError = (err: unknown) => setError(extractError(err))

  function patch(values: TaskPatch) {
    setError(null)
    updateTask.mutate(values, { onError })
  }

  async function remove() {
    try {
      await deleteTask.mutateAsync(task.id)
      setConfirmDelete(false)
      closeTask()
    } catch (err) {
      setConfirmDelete(false)
      onError(err)
    }
  }

  const relatedRoute = task.related ? recordRoute(task.related.type, task.related.id) : null

  return (
    <div className="flex flex-col">
      {/* Header */}
      <div className="flex items-center gap-2 border-b border-border px-6 py-3 pr-12 text-xs text-muted-foreground">
        <span className="font-mono">{task.reference}</span>
        <span>·</span>
        <Link to={`/tasks/boards/${task.task_list}`} className="truncate hover:underline">
          {task.task_list_name}
        </Link>
        {task.parent && (
          <button type="button" onClick={() => openTask(task.parent as string)} className="flex items-center gap-1 hover:underline">
            <CornerLeftUp className="size-3" /> Parent task
          </button>
        )}
        <div className="ml-auto flex items-center gap-1">
          <Button
            size="sm"
            variant="ghost"
            onClick={() => watchTask.mutate({ watch: !task.is_watching }, { onError })}
            title={task.is_watching ? 'Stop watching' : 'Get notified about changes'}
          >
            {task.is_watching ? <EyeOff /> : <Eye />}
            {task.is_watching ? 'Unwatch' : 'Watch'}
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="icon-sm" variant="ghost" aria-label="More actions">
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => navigator.clipboard.writeText(window.location.href)}>
                <Link2 /> Copy link
              </DropdownMenuItem>
              {canDeleteTasks(user?.permissions) && (
                <DropdownMenuItem variant="destructive" onSelect={() => setConfirmDelete(true)}>
                  <Trash2 /> Delete task
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <div className="flex flex-col gap-6 px-6 py-5">
        <SheetTitle asChild>
          <div>
            <InlineTitle value={task.title} onSave={(title) => patch({ title })} />
          </div>
        </SheetTitle>
        <SheetDescription className="sr-only">Task details</SheetDescription>

        {error && (
          <div className="flex items-start gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
            <span className="flex-1">{error}</span>
            <button type="button" aria-label="Dismiss" onClick={() => setError(null)}>
              <X className="size-4" />
            </button>
          </div>
        )}

        {/* Properties */}
        <dl className="grid grid-cols-[8rem_1fr] items-center gap-x-4 gap-y-2.5 text-sm">
          <Property label="Status">
            <Select value={task.status} onValueChange={(status) => patch({ status: status as TaskStatus })}>
              <SelectTrigger className="w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TASK_STATUSES.map((status) => (
                  <SelectItem key={status} value={status}>
                    <StatusDot status={status} /> {TASK_STATUS_LABELS[status]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Property>

          <Property label="Assignee">
            <PersonPicker
              selected={task.assignee ? [task.assignee] : []}
              allowNone
              selfOnly={!canAssignOthers(user?.permissions)}
              onSelect={(person) => {
                setError(null)
                assignTask.mutate({ assignee: person?.id ?? null }, { onError })
              }}
            >
              <Button variant="ghost" size="sm" className="w-fit justify-start px-1.5 font-normal">
                <UserAvatar user={task.assignee_detail} size="sm" />
                {displayName(task.assignee_detail)}
              </Button>
            </PersonPicker>
          </Property>

          <Property label="Priority">
            <Select value={task.priority} onValueChange={(priority) => patch({ priority: priority as TaskPriority })}>
              <SelectTrigger className="w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TASK_PRIORITIES.map((priority) => (
                  <SelectItem key={priority} value={priority}>
                    <PriorityFlag priority={priority} /> {TASK_PRIORITY_LABELS[priority]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Property>

          <Property label="Dates">
            <div className="flex items-center gap-2">
              <Input
                type="date"
                className="w-40"
                aria-label="Start date"
                value={task.start_date ?? ''}
                onChange={(event) => patch({ start_date: event.target.value || null })}
              />
              <span className="text-muted-foreground">→</span>
              <Input
                type="date"
                className="w-40"
                aria-label="Due date"
                aria-invalid={task.is_overdue}
                value={task.due_date ?? ''}
                onChange={(event) => patch({ due_date: event.target.value || null })}
              />
            </div>
          </Property>

          <Property label="Estimate">
            <InlineNumber
              value={task.estimated_hours}
              onSave={(estimated_hours) => patch({ estimated_hours })}
            />
          </Property>

          {task.related && (
            <Property label={recordTypeLabel(task.related.type)}>
              {relatedRoute ? (
                <Link to={relatedRoute} className="text-info hover:underline">
                  {task.related.label ?? task.related.id}
                </Link>
              ) : (
                <span>{task.related.label ?? task.related.id}</span>
              )}
            </Property>
          )}

          <Property label="Watchers">
            <div className="flex items-center gap-1">
              {task.watchers.length === 0 && <span className="text-muted-foreground">No one</span>}
              {task.watchers.map((watcher) => (
                <UserAvatar key={watcher.id} user={watcher} size="sm" />
              ))}
            </div>
          </Property>

          <Property label="Created by">
            <span className="text-muted-foreground">
              {displayName(task.created_by_detail)} · {new Date(task.created_at).toLocaleDateString('en-GB')}
            </span>
          </Property>
        </dl>

        <InlineDescription value={task.description} onSave={(description) => patch({ description })} />

        {!task.parent && <TaskSubtasks task={task} onError={onError} />}
        <TaskChecklist taskId={task.id} items={task.checklist_items} onError={onError} />
        <TaskConversation taskId={task.id} onError={onError} />
      </div>

      <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete {task.reference}?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            This also deletes its subtasks, checklist and comments. This can't be undone.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmDelete(false)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={remove} disabled={deleteTask.isPending}>
              {deleteTask.isPending && <Loader2 className="animate-spin" />}
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function Property({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </>
  )
}

function InlineTitle({ value, onSave }: { value: string; onSave: (value: string) => void }) {
  const [draft, setDraft] = useState(value)
  useEffect(() => setDraft(value), [value])

  function commit() {
    const next = draft.trim()
    if (next && next !== value) onSave(next)
    else setDraft(value)
  }

  return (
    <input
      aria-label="Task title"
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur()
        if (event.key === 'Escape') {
          setDraft(value)
          event.currentTarget.blur()
        }
      }}
      className="w-full rounded-lg bg-transparent px-1 py-0.5 text-xl font-semibold text-foreground outline-none hover:bg-accent/50 focus:bg-accent/50"
    />
  )
}

function InlineDescription({ value, onSave }: { value: string; onSave: (value: string) => void }) {
  const [draft, setDraft] = useState(value)
  useEffect(() => setDraft(value), [value])
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">Description</h3>
      <Textarea
        rows={4}
        placeholder="Add details, links or instructions…"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => draft !== value && onSave(draft)}
      />
    </section>
  )
}

function InlineNumber({ value, onSave }: { value: string | null; onSave: (value: string | null) => void }) {
  const [draft, setDraft] = useState(value ?? '')
  useEffect(() => setDraft(value ?? ''), [value])
  const invalid = draft !== '' && (Number.isNaN(Number(draft)) || Number(draft) < 0)

  return (
    <div className="flex items-center gap-2">
      <Input
        inputMode="decimal"
        className="w-24"
        placeholder="—"
        aria-label="Estimated hours"
        aria-invalid={invalid}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => {
          if (invalid) return setDraft(value ?? '')
          const next = draft === '' ? null : draft
          if (next === value || (next !== null && value !== null && Number(next) === Number(value))) return
          onSave(next)
        }}
      />
      <span className="text-muted-foreground">hours</span>
    </div>
  )
}
