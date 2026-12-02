import { zodResolver } from '@hookform/resolvers/zod'
import { ChevronDown, Loader2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { z } from 'zod'

import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { useAuth } from '@/features/auth/hooks/use-auth'

import { useCreateTaskMutation, usePeopleQuery, useTaskListsQuery } from '../hooks/use-tasks'
import { canAssignOthers } from '../lib/permissions'
import { displayName, extractError } from '../lib/presentation'
import { TASK_PRIORITIES, TASK_PRIORITY_LABELS, TASK_STATUS_LABELS, type Task, type TaskStatus } from '../types'
import { PersonPicker } from './person-picker'
import { UserAvatar } from './task-badges'

const OPEN_STATUSES = ['todo', 'in_progress', 'in_review', 'blocked'] as const

const taskFormSchema = z
  .object({
    title: z.string().trim().min(1, 'Give the task a title').max(255),
    task_list: z.string().min(1, 'Choose a board'),
    status: z.enum(OPEN_STATUSES),
    priority: z.enum(TASK_PRIORITIES),
    assignee: z.string().nullable(),
    start_date: z.string(),
    due_date: z.string(),
    estimated_hours: z
      .string()
      .refine((value) => value === '' || (!Number.isNaN(Number(value)) && Number(value) >= 0), 'Enter hours, e.g. 2.5'),
    description: z.string(),
  })
  .refine((values) => !values.start_date || !values.due_date || values.due_date >= values.start_date, {
    path: ['due_date'],
    message: 'Due date cannot be before the start date',
  })

type TaskFormValues = z.infer<typeof taskFormSchema>

interface TaskCreateDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Pre-selects (and locks) the board — e.g. when creating from a board page. */
  taskListId?: string
  defaultStatus?: TaskStatus
  /** Creates a subtask of this task (same board). */
  parent?: Pick<Task, 'id' | 'reference' | 'task_list'>
  onCreated?: (task: Task) => void
}

export function TaskCreateDialog({
  open,
  onOpenChange,
  taskListId,
  defaultStatus = 'todo',
  parent,
  onCreated,
}: TaskCreateDialogProps) {
  const { user } = useAuth()
  const selfOnly = !canAssignOthers(user?.permissions)
  const lockedListId = parent?.task_list ?? taskListId
  const { data: lists } = useTaskListsQuery({ is_archived: false })
  const { data: people } = usePeopleQuery()
  const createTask = useCreateTaskMutation()
  const [serverError, setServerError] = useState<string | null>(null)
  const [showMore, setShowMore] = useState(false)

  const defaults: TaskFormValues = {
    title: '',
    task_list: lockedListId ?? '',
    status: (OPEN_STATUSES as readonly string[]).includes(defaultStatus) ? (defaultStatus as TaskFormValues['status']) : 'todo',
    priority: 'normal',
    assignee: selfOnly ? (user?.id ?? null) : null,
    start_date: '',
    due_date: '',
    estimated_hours: '',
    description: '',
  }

  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<TaskFormValues>({ resolver: zodResolver(taskFormSchema), defaultValues: defaults })

  useEffect(() => {
    if (open) {
      reset(defaults)
      setServerError(null)
      setShowMore(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, lockedListId, defaultStatus])

  async function submit(values: TaskFormValues) {
    setServerError(null)
    try {
      const task = await createTask.mutateAsync({
        task_list: values.task_list,
        parent: parent?.id ?? null,
        title: values.title,
        status: values.status,
        priority: values.priority,
        assignee: values.assignee,
        start_date: values.start_date || null,
        due_date: values.due_date || null,
        estimated_hours: values.estimated_hours || null,
        description: values.description,
      })
      onOpenChange(false)
      onCreated?.(task)
    } catch (error) {
      setServerError(extractError(error))
    }
  }

  const peopleById = new Map((people?.results ?? []).map((person) => [person.id, person]))

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{parent ? `New subtask of ${parent.reference}` : 'New task'}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit(submit)} className="flex flex-col gap-4" noValidate>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="task-title">Title</Label>
            <Input
              id="task-title"
              autoFocus
              placeholder="e.g. Verify beacon coordinates for Block C"
              aria-invalid={Boolean(errors.title)}
              {...register('title')}
            />
            {errors.title && <p className="text-sm text-destructive">{errors.title.message}</p>}
          </div>

          <div className="grid grid-cols-2 gap-3">
            {!lockedListId && (
              <div className="col-span-2 flex flex-col gap-1.5">
                <Label>Board</Label>
                <Controller
                  control={control}
                  name="task_list"
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger aria-invalid={Boolean(errors.task_list)}>
                        <SelectValue placeholder="Choose a board" />
                      </SelectTrigger>
                      <SelectContent>
                        {lists?.results.map((list) => (
                          <SelectItem key={list.id} value={list.id}>
                            {list.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
                {errors.task_list && <p className="text-sm text-destructive">{errors.task_list.message}</p>}
                {lists && lists.results.length === 0 && (
                  <p className="text-sm text-muted-foreground">
                    You aren't on any board yet. Ask a manager to add you to one.
                  </p>
                )}
              </div>
            )}

            <div className="flex flex-col gap-1.5">
              <Label>Assignee</Label>
              <Controller
                control={control}
                name="assignee"
                render={({ field }) => {
                  const selected = field.value ? peopleById.get(field.value) : null
                  return (
                    <PersonPicker
                      selected={field.value ? [field.value] : []}
                      onSelect={(person) => field.onChange(person?.id ?? null)}
                      allowNone
                      selfOnly={selfOnly}
                    >
                      <Button type="button" variant="outline" className="justify-start font-normal">
                        <UserAvatar user={selected} size="sm" />
                        <span className="truncate">{field.value ? displayName(selected) : 'Unassigned'}</span>
                      </Button>
                    </PersonPicker>
                  )
                }}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="task-due">Due date</Label>
              <Input id="task-due" type="date" aria-invalid={Boolean(errors.due_date)} {...register('due_date')} />
              {errors.due_date && <p className="text-sm text-destructive">{errors.due_date.message}</p>}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label>Priority</Label>
              <Controller
                control={control}
                name="priority"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {TASK_PRIORITIES.map((priority) => (
                        <SelectItem key={priority} value={priority}>
                          {TASK_PRIORITY_LABELS[priority]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label>Status</Label>
              <Controller
                control={control}
                name="status"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {OPEN_STATUSES.map((status) => (
                        <SelectItem key={status} value={status}>
                          {TASK_STATUS_LABELS[status]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </div>
          </div>

          {showMore ? (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="task-start">Start date</Label>
                  <Input id="task-start" type="date" {...register('start_date')} />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="task-estimate">Estimate (hours)</Label>
                  <Input
                    id="task-estimate"
                    inputMode="decimal"
                    placeholder="e.g. 2.5"
                    aria-invalid={Boolean(errors.estimated_hours)}
                    {...register('estimated_hours')}
                  />
                  {errors.estimated_hours && (
                    <p className="text-sm text-destructive">{errors.estimated_hours.message}</p>
                  )}
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="task-description">Description</Label>
                <Textarea id="task-description" rows={4} {...register('description')} />
              </div>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setShowMore(true)}
              className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
            >
              <ChevronDown className="size-4" /> Description, start date, estimate
            </button>
          )}

          {serverError && <p className="text-sm text-destructive">{serverError}</p>}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting && <Loader2 className="animate-spin" />}
              Create task
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
