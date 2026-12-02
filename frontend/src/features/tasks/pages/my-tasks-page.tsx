import { Plus, Search } from 'lucide-react'
import { useCallback, useMemo, useState } from 'react'

import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useAuth } from '@/features/auth/hooks/use-auth'

import { TaskCreateDialog } from '../components/task-create-dialog'
import { TaskDetailSheet } from '../components/task-detail-sheet'
import { TaskTable } from '../components/task-table'
import { useTasksQuery } from '../hooks/use-tasks'
import { useHotkey } from '../hooks/use-task-sheet'
import { canCreateTasks } from '../lib/permissions'
import { addDays, isoDate } from '../lib/presentation'
import type { Task, TaskListParams } from '../types'

type Scope = 'assigned' | 'watching' | 'created'

const GROUPS = [
  { key: 'overdue', label: 'Overdue' },
  { key: 'today', label: 'Today' },
  { key: 'week', label: 'Next 7 days' },
  { key: 'later', label: 'Later' },
  { key: 'none', label: 'No due date' },
] as const
type GroupKey = (typeof GROUPS)[number]['key']

function groupOf(task: Task, today: string, weekEnd: string): GroupKey {
  if (!task.due_date) return 'none'
  if (task.due_date < today) return 'overdue'
  if (task.due_date === today) return 'today'
  if (task.due_date <= weekEnd) return 'week'
  return 'later'
}

export function MyTasksPage() {
  const { user } = useAuth()
  const [scope, setScope] = useState<Scope>('assigned')
  const [showClosed, setShowClosed] = useState(false)
  const [search, setSearch] = useState('')
  const [creating, setCreating] = useState(false)
  const canCreate = canCreateTasks(user?.permissions)

  const params: TaskListParams = {
    search: search || undefined,
    is_open: showClosed ? undefined : true,
    ordering: showClosed ? '-updated_at' : 'due_date',
    page_size: 200,
    ...(scope === 'assigned' && { assignee: 'me' }),
    ...(scope === 'watching' && { watching: true }),
    ...(scope === 'created' && { created_by: user?.id }),
  }
  const { data, isLoading, isError } = useTasksQuery(params, { enabled: Boolean(user) })

  const grouped = useMemo(() => {
    const today = isoDate(new Date())
    const weekEnd = isoDate(addDays(new Date(), 7))
    const groups = new Map<GroupKey, Task[]>(GROUPS.map((group) => [group.key, []]))
    for (const task of data?.results ?? []) groups.get(groupOf(task, today, weekEnd))?.push(task)
    return groups
  }, [data])

  const openCreate = useCallback(() => setCreating(true), [])
  useHotkey('c', openCreate, canCreate)

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">My Tasks</h1>
          <p className="text-sm text-muted-foreground">
            {data ? `${data.count} ${showClosed ? '' : 'open '}task${data.count === 1 ? '' : 's'}` : ' '}
          </p>
        </div>
        {canCreate && (
          <Button onClick={openCreate} title="New task (C)">
            <Plus /> New task
          </Button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Tabs value={scope} onValueChange={(value) => setScope(value as Scope)}>
          <TabsList>
            <TabsTrigger value="assigned">Assigned to me</TabsTrigger>
            <TabsTrigger value="watching">Watching</TabsTrigger>
            <TabsTrigger value="created">Created by me</TabsTrigger>
          </TabsList>
        </Tabs>
        <div className="relative w-64">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search tasks"
            className="pl-8"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <div className="flex items-center gap-2">
          <Checkbox id="show-closed" checked={showClosed} onCheckedChange={(checked) => setShowClosed(checked === true)} />
          <Label htmlFor="show-closed" className="text-sm font-normal">
            Include done &amp; cancelled
          </Label>
        </div>
      </div>

      {showClosed || isLoading || isError ? (
        <TaskTable
          tasks={data?.results}
          isLoading={isLoading}
          isError={isError}
          showBoard
          emptyMessage="Nothing here."
        />
      ) : data && data.results.length === 0 ? (
        <div className="rounded-xl bg-card p-10 text-center ring-1 ring-foreground/10">
          <p className="font-medium text-foreground">You're all caught up.</p>
          <p className="text-sm text-muted-foreground">No open tasks {scope === 'assigned' ? 'assigned to you' : 'here'}.</p>
        </div>
      ) : (
        GROUPS.map(({ key, label }) => {
          const tasks = grouped.get(key) ?? []
          if (tasks.length === 0) return null
          return (
            <section key={key} className="flex flex-col gap-2">
              <h2 className={key === 'overdue' ? 'text-sm font-semibold text-destructive' : 'text-sm font-semibold text-foreground'}>
                {label} <span className="font-normal text-muted-foreground">{tasks.length}</span>
              </h2>
              <TaskTable tasks={tasks} isLoading={false} isError={false} showBoard />
            </section>
          )
        })
      )}

      {data && data.count > data.results.length && (
        <p className="text-sm text-muted-foreground">
          Showing the first {data.results.length} of {data.count}. Narrow the search to find older tasks.
        </p>
      )}

      <TaskCreateDialog open={creating} onOpenChange={setCreating} />
      <TaskDetailSheet />
    </div>
  )
}
