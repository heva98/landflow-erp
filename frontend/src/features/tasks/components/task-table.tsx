import { ListTree } from 'lucide-react'

import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { cn } from '@/lib/utils'

import { useTaskSheet } from '../hooks/use-task-sheet'
import { displayName } from '../lib/presentation'
import type { Task } from '../types'
import { DueDate, PriorityFlag, StatusBadge, UserAvatar } from './task-badges'

interface TaskTableProps {
  tasks: Task[] | undefined
  isLoading: boolean
  isError: boolean
  /** Show the board column (for cross-board views like My Tasks). */
  showBoard?: boolean
  /** Index offset for the SN column when paginated. */
  offset?: number
  emptyMessage?: string
}

export function TaskTable({
  tasks,
  isLoading,
  isError,
  showBoard = false,
  offset = 0,
  emptyMessage = 'No tasks.',
}: TaskTableProps) {
  const { openTask } = useTaskSheet()
  const columnCount = showBoard ? 8 : 7

  return (
    <div className="rounded-xl bg-card ring-1 ring-foreground/10">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-12">SN</TableHead>
            <TableHead className="w-32">Reference</TableHead>
            <TableHead>Task</TableHead>
            {showBoard && <TableHead>Board</TableHead>}
            <TableHead>Status</TableHead>
            <TableHead>Priority</TableHead>
            <TableHead>Assignee</TableHead>
            <TableHead>Due</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {isLoading && (
            <TableRow>
              <TableCell colSpan={columnCount} className="text-center text-muted-foreground">
                Loading tasks…
              </TableCell>
            </TableRow>
          )}
          {isError && (
            <TableRow>
              <TableCell colSpan={columnCount} className="text-center text-destructive">
                Failed to load tasks.
              </TableCell>
            </TableRow>
          )}
          {tasks && tasks.length === 0 && (
            <TableRow>
              <TableCell colSpan={columnCount} className="text-center text-muted-foreground">
                {emptyMessage}
              </TableCell>
            </TableRow>
          )}
          {tasks?.map((task, index) => (
            <TableRow
              key={task.id}
              tabIndex={0}
              className="cursor-pointer"
              onClick={() => openTask(task.id)}
              onKeyDown={(event) => event.key === 'Enter' && openTask(task.id)}
            >
              <TableCell className="text-muted-foreground">{offset + index + 1}</TableCell>
              <TableCell className="font-mono text-xs text-muted-foreground">{task.reference}</TableCell>
              <TableCell className="max-w-md">
                <div className="flex items-center gap-2">
                  {task.parent && <ListTree className="size-3.5 shrink-0 text-muted-foreground" aria-label="Subtask" />}
                  <span
                    className={cn(
                      'truncate font-medium text-foreground',
                      ['done', 'cancelled'].includes(task.status) && 'text-muted-foreground line-through',
                    )}
                  >
                    {task.title}
                  </span>
                  {task.subtask_count > 0 && (
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {task.subtask_done_count}/{task.subtask_count}
                    </span>
                  )}
                </div>
              </TableCell>
              {showBoard && <TableCell className="text-muted-foreground">{task.task_list_name}</TableCell>}
              <TableCell>
                <StatusBadge status={task.status} />
              </TableCell>
              <TableCell>
                <PriorityFlag priority={task.priority} withLabel />
              </TableCell>
              <TableCell>
                <span className="flex items-center gap-2">
                  <UserAvatar user={task.assignee_detail} size="sm" />
                  <span className="truncate">{displayName(task.assignee_detail)}</span>
                </span>
              </TableCell>
              <TableCell>
                <DueDate value={task.due_date} status={task.status} isOverdue={task.is_overdue} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}
