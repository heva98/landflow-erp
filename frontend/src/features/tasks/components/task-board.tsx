import {
  closestCorners,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  type UniqueIdentifier,
} from '@dnd-kit/core'
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { Plus } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

import { useCreateTaskMutation, useMoveTaskMutation } from '../hooks/use-tasks'
import { useTaskSheet } from '../hooks/use-task-sheet'
import { TASK_STATUS_LABELS, type Task, type TaskStatus } from '../types'
import { StatusDot } from './task-badges'
import { TaskCard } from './task-card'

type Columns = Record<TaskStatus, string[]>

function groupIntoColumns(tasks: Task[], statuses: TaskStatus[]): Columns {
  const columns = Object.fromEntries(statuses.map((status) => [status, [] as string[]])) as Columns
  const sorted = [...tasks].sort((a, b) => a.position - b.position)
  for (const task of sorted) columns[task.status]?.push(task.id)
  return columns
}

interface TaskBoardProps {
  taskListId: string
  tasks: Task[]
  statuses: TaskStatus[]
  /** Dragging/quick-add allowed (the server still decides per task). */
  editable: boolean
  onCreateInColumn: (status: TaskStatus) => void
  onError: (error: unknown) => void
}

/**
 * Kanban board. Column order is kept locally while dragging (and until the
 * server's answer arrives), so cards never jump; a rejected move snaps back.
 */
export function TaskBoard({ taskListId, tasks, statuses, editable, onCreateInColumn, onError }: TaskBoardProps) {
  const { openTask } = useTaskSheet()
  const moveTask = useMoveTaskMutation()
  const tasksById = useMemo(() => new Map(tasks.map((task) => [task.id, task])), [tasks])
  const [columns, setColumns] = useState<Columns>(() => groupIntoColumns(tasks, statuses))
  const [activeId, setActiveId] = useState<string | null>(null)
  const dragging = useRef(false)

  const resetColumns = useCallback(() => setColumns(groupIntoColumns(tasks, statuses)), [tasks, statuses])

  useEffect(() => {
    if (!dragging.current) resetColumns()
  }, [resetColumns])

  const sensors = useSensors(
    // A small drag distance keeps plain clicks opening the task.
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  function containerOf(id: UniqueIdentifier): TaskStatus | null {
    if ((statuses as UniqueIdentifier[]).includes(id)) return id as TaskStatus
    return (Object.keys(columns) as TaskStatus[]).find((status) => columns[status].includes(String(id))) ?? null
  }

  function onDragStart({ active }: DragStartEvent) {
    dragging.current = true
    setActiveId(String(active.id))
  }

  function onDragOver({ active, over }: DragOverEvent) {
    if (!over) return
    const from = containerOf(active.id)
    const to = containerOf(over.id)
    if (!from || !to || from === to) return
    setColumns((current) => {
      const source = current[from].filter((id) => id !== active.id)
      const target = [...current[to]]
      const overIndex = target.indexOf(String(over.id))
      target.splice(overIndex >= 0 ? overIndex : target.length, 0, String(active.id))
      return { ...current, [from]: source, [to]: target }
    })
  }

  function onDragEnd({ active, over }: DragEndEvent) {
    dragging.current = false
    setActiveId(null)
    const task = tasksById.get(String(active.id))
    const container = over ? containerOf(over.id) : null
    if (!task || !over || !container) return resetColumns()

    let order = columns[container]
    const from = order.indexOf(task.id)
    const to = order.indexOf(String(over.id))
    if (from !== -1 && to !== -1 && from !== to) {
      order = arrayMove(order, from, to)
      setColumns((current) => ({ ...current, [container]: order }))
    }

    const index = order.indexOf(task.id)
    const after = order[index - 1] ?? null
    const before = order[index + 1] ?? null
    const originalOrder = groupIntoColumns(tasks, statuses)[task.status]
    const unchanged =
      container === task.status &&
      originalOrder.indexOf(task.id) === index &&
      originalOrder[index - 1] === (after ?? undefined)
    if (unchanged) return

    moveTask.mutate(
      { id: task.id, status: container, after, before },
      {
        onError: (error) => {
          resetColumns()
          onError(error)
        },
      },
    )
  }

  function onDragCancel() {
    dragging.current = false
    setActiveId(null)
    resetColumns()
  }

  const activeTask = activeId ? tasksById.get(activeId) : undefined

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDragEnd={onDragEnd}
      onDragCancel={onDragCancel}
    >
      <div className="flex min-h-0 flex-1 gap-3 overflow-x-auto pb-2">
        {statuses.map((status) => (
          <BoardColumn
            key={status}
            status={status}
            taskIds={columns[status] ?? []}
            tasksById={tasksById}
            taskListId={taskListId}
            editable={editable}
            activeId={activeId}
            onOpen={openTask}
            onCreate={() => onCreateInColumn(status)}
            onError={onError}
          />
        ))}
      </div>
      <DragOverlay dropAnimation={{ duration: 150, easing: 'ease-out' }}>
        {activeTask ? <TaskCard task={activeTask} overlay /> : null}
      </DragOverlay>
    </DndContext>
  )
}

interface BoardColumnProps {
  status: TaskStatus
  taskIds: string[]
  tasksById: Map<string, Task>
  taskListId: string
  editable: boolean
  activeId: string | null
  onOpen: (id: string) => void
  onCreate: () => void
  onError: (error: unknown) => void
}

function BoardColumn({ status, taskIds, tasksById, taskListId, editable, activeId, onOpen, onCreate, onError }: BoardColumnProps) {
  const { setNodeRef, isOver } = useDroppable({ id: status, disabled: !editable })

  return (
    <section className="flex w-72 shrink-0 flex-col rounded-2xl bg-accent/70" aria-label={TASK_STATUS_LABELS[status]}>
      <header className="flex items-center gap-2 px-3 pt-3 pb-2">
        <StatusDot status={status} />
        <h2 className="text-sm font-semibold">{TASK_STATUS_LABELS[status]}</h2>
        <span className="text-xs text-muted-foreground">{taskIds.length}</span>
        {editable && (
          <Button size="icon-xs" variant="ghost" className="ml-auto" aria-label={`New task in ${TASK_STATUS_LABELS[status]}`} onClick={onCreate}>
            <Plus />
          </Button>
        )}
      </header>
      <div
        ref={setNodeRef}
        className={cn(
          'flex min-h-24 flex-1 flex-col gap-2 overflow-y-auto px-2 pb-2 transition-colors',
          isOver && 'rounded-xl bg-primary/5',
        )}
      >
        <SortableContext items={taskIds} strategy={verticalListSortingStrategy}>
          {taskIds.map((id) => {
            const task = tasksById.get(id)
            return task ? (
              <SortableCard key={id} task={task} disabled={!editable} hidden={id === activeId} onOpen={onOpen} />
            ) : null
          })}
        </SortableContext>
        {editable && status !== 'done' && status !== 'cancelled' && (
          <QuickAdd taskListId={taskListId} status={status} onError={onError} />
        )}
      </div>
    </section>
  )
}

function SortableCard({ task, disabled, hidden, onOpen }: { task: Task; disabled: boolean; hidden: boolean; onOpen: (id: string) => void }) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({ id: task.id, disabled })
  return (
    <TaskCard
      ref={setNodeRef}
      task={task}
      dragging={hidden}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      onClick={() => onOpen(task.id)}
      onKeyDown={(event) => {
        // Space/arrow keys belong to dnd-kit's keyboard sensor; Enter opens.
        if (event.key === 'Enter') onOpen(task.id)
      }}
      {...attributes}
      {...listeners}
    />
  )
}

function QuickAdd({ taskListId, status, onError }: { taskListId: string; status: TaskStatus; onError: (error: unknown) => void }) {
  const [active, setActive] = useState(false)
  const [title, setTitle] = useState('')
  const createTask = useCreateTaskMutation()

  async function submit(event: FormEvent) {
    event.preventDefault()
    const value = title.trim()
    if (!value) return
    try {
      await createTask.mutateAsync({ task_list: taskListId, title: value, status })
      setTitle('')
    } catch (error) {
      onError(error)
    }
  }

  if (!active) {
    return (
      <button
        type="button"
        onClick={() => setActive(true)}
        className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm text-muted-foreground hover:bg-card hover:text-foreground"
      >
        <Plus className="size-4" /> Add task
      </button>
    )
  }

  return (
    <form onSubmit={submit}>
      <Input
        autoFocus
        placeholder="Task title, then Enter"
        value={title}
        disabled={createTask.isPending}
        onChange={(event) => setTitle(event.target.value)}
        onBlur={() => !title && setActive(false)}
        onKeyDown={(event) => event.key === 'Escape' && (setTitle(''), setActive(false))}
        className="bg-card"
      />
    </form>
  )
}
