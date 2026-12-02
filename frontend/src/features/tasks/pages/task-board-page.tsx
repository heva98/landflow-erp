import { ArrowLeft, Archive, ArchiveRestore, Columns3, List, MoreHorizontal, Pencil, Plus, Search, X } from 'lucide-react'
import { useCallback, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'

import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useAuth } from '@/features/auth/hooks/use-auth'

import { UserAvatar } from '../components/task-badges'
import { TaskBoard } from '../components/task-board'
import { TaskCreateDialog } from '../components/task-create-dialog'
import { TaskDetailSheet } from '../components/task-detail-sheet'
import { TaskListDialog } from '../components/task-list-dialog'
import { TaskTable } from '../components/task-table'
import { useTaskListQuery, useTasksQuery, useUpdateTaskListMutation } from '../hooks/use-tasks'
import { useHotkey } from '../hooks/use-task-sheet'
import { canCreateTasks, canEditTasks } from '../lib/permissions'
import { displayName, extractError } from '../lib/presentation'
import { TASK_PRIORITIES, TASK_PRIORITY_LABELS, TASK_STATUSES, type TaskPriority, type TaskStatus } from '../types'

const BOARD_LIMIT = 200
const LIST_PAGE_SIZE = 50

export function TaskBoardPage() {
  const { id = '' } = useParams()
  const { user } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const view = searchParams.get('view') === 'list' ? 'list' : 'board'

  const [search, setSearch] = useState('')
  const [assignee, setAssignee] = useState('all')
  const [priority, setPriority] = useState<TaskPriority | 'all'>('all')
  const [showCancelled, setShowCancelled] = useState(false)
  const [page, setPage] = useState(1)
  const [creating, setCreating] = useState<{ status: TaskStatus } | null>(null)
  const [editing, setEditing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const { data: taskList, isError: listMissing } = useTaskListQuery(id)
  const updateList = useUpdateTaskListMutation(id)

  const filters = {
    task_list: id,
    top_level: true,
    search: search || undefined,
    assignee: assignee === 'all' ? undefined : assignee,
    priority: priority === 'all' ? undefined : [priority],
  }
  const boardQuery = useTasksQuery(
    { ...filters, ordering: 'position', page_size: BOARD_LIMIT },
    { enabled: Boolean(id) && view === 'board' },
  )
  const listQuery = useTasksQuery(
    { ...filters, ordering: 'due_date', page, page_size: LIST_PAGE_SIZE },
    { enabled: Boolean(id) && view === 'list' },
  )

  const canCreate = canCreateTasks(user?.permissions) && !taskList?.is_archived
  const canEdit = canEditTasks(user?.permissions) && !taskList?.is_archived
  const isOwner = Boolean(user && (taskList?.owner === user.id || user.permissions.includes('*')))
  const statuses = TASK_STATUSES.filter((status) => showCancelled || status !== 'cancelled')

  const openCreate = useCallback(() => setCreating({ status: 'todo' }), [])
  useHotkey('c', openCreate, canCreate)

  function setView(next: string) {
    setSearchParams((params) => {
      const updated = new URLSearchParams(params)
      if (next === 'list') updated.set('view', 'list')
      else updated.delete('view')
      return updated
    })
  }

  async function toggleArchived() {
    if (!taskList) return
    try {
      await updateList.mutateAsync({ is_archived: !taskList.is_archived })
    } catch (err) {
      setError(extractError(err))
    }
  }

  if (listMissing) {
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="text-foreground">This board doesn't exist or you don't have access to it.</p>
        <Button asChild variant="outline">
          <Link to="/tasks/boards">
            <ArrowLeft /> All boards
          </Link>
        </Button>
      </div>
    )
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <Link to="/tasks/boards" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
            <ArrowLeft className="size-3" /> Boards
          </Link>
          <h1 className="truncate text-2xl font-semibold text-foreground">
            {taskList?.name ?? ' '}
            {taskList?.is_archived && <span className="ml-2 align-middle text-sm font-normal text-muted-foreground">Archived</span>}
          </h1>
          {taskList && (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <UserAvatar user={taskList.owner_detail} size="sm" />
              {displayName(taskList.owner_detail)}
              {taskList.project_name && <>· {taskList.project_name}</>}
              <span>· {taskList.members.length} members</span>
            </p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Tabs value={view} onValueChange={setView}>
            <TabsList>
              <TabsTrigger value="board">
                <Columns3 /> Board
              </TabsTrigger>
              <TabsTrigger value="list">
                <List /> List
              </TabsTrigger>
            </TabsList>
          </Tabs>
          {isOwner && taskList && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" aria-label="Board settings">
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => setEditing(true)}>
                  <Pencil /> Edit board &amp; members
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={toggleArchived}>
                  {taskList.is_archived ? <ArchiveRestore /> : <Archive />}
                  {taskList.is_archived ? 'Restore board' : 'Archive board'}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          {canCreate && (
            <Button onClick={openCreate} title="New task (C)">
              <Plus /> New task
            </Button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-64">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search this board"
            className="pl-8"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value)
              setPage(1)
            }}
          />
        </div>
        <Select
          value={assignee}
          onValueChange={(value) => {
            setAssignee(value)
            setPage(1)
          }}
        >
          <SelectTrigger className="w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Everyone</SelectItem>
            <SelectItem value="me">Assigned to me</SelectItem>
            <SelectItem value="none">Unassigned</SelectItem>
          </SelectContent>
        </Select>
        <Select
          value={priority}
          onValueChange={(value) => {
            setPriority(value as TaskPriority | 'all')
            setPage(1)
          }}
        >
          <SelectTrigger className="w-36">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Any priority</SelectItem>
            {TASK_PRIORITIES.map((value) => (
              <SelectItem key={value} value={value}>
                {TASK_PRIORITY_LABELS[value]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {view === 'board' && (
          <div className="flex items-center gap-2">
            <Checkbox
              id="show-cancelled"
              checked={showCancelled}
              onCheckedChange={(checked) => setShowCancelled(checked === true)}
            />
            <Label htmlFor="show-cancelled" className="text-sm font-normal">
              Show cancelled
            </Label>
          </div>
        )}
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <span className="flex-1">{error}</span>
          <button type="button" aria-label="Dismiss" onClick={() => setError(null)}>
            <X className="size-4" />
          </button>
        </div>
      )}

      {view === 'board' ? (
        <>
          {boardQuery.isLoading && <p className="text-sm text-muted-foreground">Loading board…</p>}
          {boardQuery.isError && <p className="text-sm text-destructive">Failed to load tasks.</p>}
          {boardQuery.data && (
            <TaskBoard
              taskListId={id}
              tasks={boardQuery.data.results}
              statuses={statuses}
              editable={canEdit}
              onCreateInColumn={(status) => setCreating({ status })}
              onError={(err) => setError(extractError(err))}
            />
          )}
          {boardQuery.data && boardQuery.data.count > BOARD_LIMIT && (
            <p className="text-sm text-muted-foreground">
              Showing the first {BOARD_LIMIT} of {boardQuery.data.count} tasks — use the filters or the List view to see the rest.
            </p>
          )}
        </>
      ) : (
        <>
          <TaskTable
            tasks={listQuery.data?.results}
            isLoading={listQuery.isLoading}
            isError={listQuery.isError}
            offset={(page - 1) * LIST_PAGE_SIZE}
            emptyMessage="No tasks on this board match."
          />
          {listQuery.data && listQuery.data.count > LIST_PAGE_SIZE && (
            <div className="flex items-center justify-end gap-2 text-sm text-muted-foreground">
              <span>
                Page {page} of {Math.ceil(listQuery.data.count / LIST_PAGE_SIZE)}
              </span>
              <Button size="sm" variant="outline" disabled={!listQuery.data.previous} onClick={() => setPage((p) => p - 1)}>
                Previous
              </Button>
              <Button size="sm" variant="outline" disabled={!listQuery.data.next} onClick={() => setPage((p) => p + 1)}>
                Next
              </Button>
            </div>
          )}
        </>
      )}

      <TaskCreateDialog
        open={Boolean(creating)}
        onOpenChange={(open) => !open && setCreating(null)}
        taskListId={id}
        defaultStatus={creating?.status}
      />
      {taskList && <TaskListDialog open={editing} onOpenChange={setEditing} taskList={taskList} />}
      <TaskDetailSheet />
    </div>
  )
}
