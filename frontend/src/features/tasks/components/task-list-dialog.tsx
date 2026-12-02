import { zodResolver } from '@hookform/resolvers/zod'
import { Loader2, UserPlus, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { z } from 'zod'

import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { useProjectsQuery } from '@/features/projects/hooks/use-projects'

import { useCreateTaskListMutation, usePeopleQuery, useUpdateTaskListMutation } from '../hooks/use-tasks'
import { displayName, extractError } from '../lib/presentation'
import type { TaskList } from '../types'
import { PersonPicker } from './person-picker'
import { UserAvatar } from './task-badges'

const NO_PROJECT = 'none'

const taskListSchema = z.object({
  name: z.string().trim().min(1, 'Give the board a name').max(255),
  description: z.string(),
  project: z.string(),
  members: z.array(z.string()),
})
type TaskListFormValues = z.infer<typeof taskListSchema>

interface TaskListDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Edit this board; omit to create a new one. */
  taskList?: TaskList
  onSaved?: (taskList: TaskList) => void
}

export function TaskListDialog({ open, onOpenChange, taskList, onSaved }: TaskListDialogProps) {
  const createList = useCreateTaskListMutation()
  const updateList = useUpdateTaskListMutation(taskList?.id ?? '')
  // Project names are a convenience; roles without projects.view_project just don't get the picker.
  const { data: projects, isError: projectsUnavailable } = useProjectsQuery()
  const { data: people } = usePeopleQuery()
  const [serverError, setServerError] = useState<string | null>(null)

  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<TaskListFormValues>({
    resolver: zodResolver(taskListSchema),
    defaultValues: { name: '', description: '', project: NO_PROJECT, members: [] },
  })

  useEffect(() => {
    if (!open) return
    setServerError(null)
    reset({
      name: taskList?.name ?? '',
      description: taskList?.description ?? '',
      project: taskList?.project ?? NO_PROJECT,
      members: taskList?.members ?? [],
    })
  }, [open, taskList, reset])

  async function submit(values: TaskListFormValues) {
    setServerError(null)
    const input = {
      name: values.name,
      description: values.description,
      project: values.project === NO_PROJECT ? null : values.project,
      members: values.members,
    }
    try {
      const saved = taskList ? await updateList.mutateAsync(input) : await createList.mutateAsync(input)
      onOpenChange(false)
      onSaved?.(saved)
    } catch (error) {
      setServerError(extractError(error))
    }
  }

  const peopleById = new Map((people?.results ?? []).map((person) => [person.id, person]))

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{taskList ? 'Edit board' : 'New board'}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit(submit)} className="flex flex-col gap-4" noValidate>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="list-name">Name</Label>
            <Input
              id="list-name"
              autoFocus
              placeholder="e.g. Buyuni Phase II — Survey"
              aria-invalid={Boolean(errors.name)}
              {...register('name')}
            />
            {errors.name && <p className="text-sm text-destructive">{errors.name.message}</p>}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="list-description">Description</Label>
            <Textarea id="list-description" rows={2} {...register('description')} />
          </div>

          {!projectsUnavailable && (
            <div className="flex flex-col gap-1.5">
              <Label>Project (optional)</Label>
              <Controller
                control={control}
                name="project"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NO_PROJECT}>No project</SelectItem>
                      {projects?.results.map((project) => (
                        <SelectItem key={project.id} value={project.id}>
                          {project.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <Label>Members</Label>
            <p className="text-xs text-muted-foreground">Members see every task on the board and can add their own.</p>
            <Controller
              control={control}
              name="members"
              render={({ field }) => (
                <div className="flex flex-wrap items-center gap-1.5">
                  {field.value.map((id) => (
                    <span key={id} className="inline-flex items-center gap-1 rounded-full bg-accent py-0.5 pr-1 pl-0.5 text-xs">
                      <UserAvatar user={peopleById.get(id)} size="sm" />
                      {displayName(peopleById.get(id))}
                      <button
                        type="button"
                        aria-label="Remove member"
                        onClick={() => field.onChange(field.value.filter((value) => value !== id))}
                        className="rounded-full p-0.5 hover:bg-muted"
                      >
                        <X className="size-3" />
                      </button>
                    </span>
                  ))}
                  <PersonPicker
                    multiple
                    selected={field.value}
                    onSelect={(person) => {
                      if (!person) return
                      field.onChange(
                        field.value.includes(person.id)
                          ? field.value.filter((value) => value !== person.id)
                          : [...field.value, person.id],
                      )
                    }}
                  >
                    <Button type="button" size="sm" variant="outline">
                      <UserPlus /> Add
                    </Button>
                  </PersonPicker>
                </div>
              )}
            />
          </div>

          {serverError && <p className="text-sm text-destructive">{serverError}</p>}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting && <Loader2 className="animate-spin" />}
              {taskList ? 'Save' : 'Create board'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
