import { FolderKanban, Plus, Search, Users } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAuth } from '@/features/auth/hooks/use-auth'

import { TaskListDialog } from '../components/task-list-dialog'
import { UserAvatar } from '../components/task-badges'
import { useTaskListsQuery } from '../hooks/use-tasks'
import { canManageTaskLists } from '../lib/permissions'
import { displayName } from '../lib/presentation'

export function TaskBoardsPage() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const [search, setSearch] = useState('')
  const [showArchived, setShowArchived] = useState(false)
  const [creating, setCreating] = useState(false)
  const canManage = canManageTaskLists(user?.permissions)

  const { data, isLoading, isError } = useTaskListsQuery({
    search: search || undefined,
    is_archived: showArchived ? undefined : false,
  })

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">Task boards</h1>
          <p className="text-sm text-muted-foreground">Boards you own, belong to, or have tasks on.</p>
        </div>
        {canManage && (
          <Button onClick={() => setCreating(true)}>
            <Plus /> New board
          </Button>
        )}
      </div>

      <div className="flex items-center gap-3">
        <div className="relative w-72">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search boards"
            className="pl-8"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <div className="flex items-center gap-2">
          <Checkbox id="show-archived" checked={showArchived} onCheckedChange={(checked) => setShowArchived(checked === true)} />
          <Label htmlFor="show-archived" className="text-sm font-normal">
            Show archived
          </Label>
        </div>
      </div>

      {isLoading && <p className="text-sm text-muted-foreground">Loading boards…</p>}
      {isError && <p className="text-sm text-destructive">Failed to load boards.</p>}
      {data && data.results.length === 0 && (
        <div className="rounded-2xl bg-card p-10 text-center ring-1 ring-foreground/10">
          <FolderKanban className="mx-auto mb-2 size-8 text-muted-foreground" />
          <p className="font-medium text-foreground">No boards yet</p>
          <p className="text-sm text-muted-foreground">
            {canManage ? 'Create a board for a project or a team to start assigning work.' : 'A manager needs to add you to a board.'}
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {data?.results.map((list) => (
          <Link
            key={list.id}
            to={`/tasks/boards/${list.id}`}
            className="flex flex-col gap-3 rounded-2xl bg-card p-4 ring-1 ring-foreground/10 transition-shadow hover:shadow-md hover:ring-primary/40"
          >
            <div className="flex items-start gap-2">
              <FolderKanban className="mt-0.5 size-4 shrink-0 text-primary" />
              <div className="min-w-0 flex-1">
                <h2 className="truncate font-semibold text-foreground">{list.name}</h2>
                <p className="truncate text-xs text-muted-foreground">
                  {[list.project_name, list.department_name].filter(Boolean).join(' · ') || 'General'}
                  {list.is_archived && ' · Archived'}
                </p>
              </div>
              <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                {list.open_task_count ?? 0} open
              </span>
            </div>
            {list.description && <p className="line-clamp-2 text-sm text-muted-foreground">{list.description}</p>}
            <div className="mt-auto flex items-center gap-2 text-xs text-muted-foreground">
              <UserAvatar user={list.owner_detail} size="sm" />
              <span className="truncate">{displayName(list.owner_detail)}</span>
              <span className="ml-auto inline-flex items-center gap-1">
                <Users className="size-3.5" /> {list.members.length}
              </span>
            </div>
          </Link>
        ))}
      </div>

      <TaskListDialog
        open={creating}
        onOpenChange={setCreating}
        onSaved={(list) => navigate(`/tasks/boards/${list.id}`)}
      />
    </div>
  )
}
