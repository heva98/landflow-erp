import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import {
  assignTask,
  createChecklistItem,
  createTask,
  createTaskComment,
  createTaskList,
  deleteChecklistItem,
  deleteTask,
  deleteTaskComment,
  fetchPeople,
  fetchTask,
  fetchTaskActivity,
  fetchTaskComments,
  fetchTaskList,
  fetchTaskLists,
  fetchTasks,
  moveTask,
  unwatchTask,
  updateChecklistItem,
  updateTask,
  updateTaskList,
  watchTask,
} from '../api/tasks-api'
import type { ChecklistItem, TaskInput, TaskListInput, TaskListParams, TaskMoveInput, TaskPatch } from '../types'

/**
 * Query keys. Everything task-related hangs off ['tasks'], so one
 * invalidation after a mutation refreshes lists, the open detail panel,
 * its activity feed and comments together.
 */
export const taskKeys = {
  all: ['tasks'] as const,
  list: (params: TaskListParams) => ['tasks', 'list', params] as const,
  detail: (id: string) => ['tasks', 'detail', id] as const,
  activity: (id: string) => ['tasks', 'activity', id] as const,
  comments: (id: string) => ['tasks', 'comments', id] as const,
  people: (search: string) => ['tasks', 'people', search] as const,
}

function useInvalidateTasks() {
  const queryClient = useQueryClient()
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: taskKeys.all }),
      queryClient.invalidateQueries({ queryKey: ['task-lists'] }),
      queryClient.invalidateQueries({ queryKey: ['inbox'] }),
    ])
}

// -- Task lists ------------------------------------------------------------------------

export function useTaskListsQuery(params: { is_archived?: boolean; search?: string } = {}) {
  return useQuery({ queryKey: ['task-lists', params], queryFn: () => fetchTaskLists(params) })
}

export function useTaskListQuery(id: string | undefined) {
  return useQuery({
    queryKey: ['task-lists', 'detail', id],
    queryFn: () => fetchTaskList(id as string),
    enabled: Boolean(id),
  })
}

export function useCreateTaskListMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: TaskListInput) => createTaskList(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['task-lists'] }),
  })
}

export function useUpdateTaskListMutation(id: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: Partial<TaskListInput>) => updateTaskList(id, input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['task-lists'] }),
  })
}

// -- Tasks -------------------------------------------------------------------------------

export function useTasksQuery(params: TaskListParams, options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: taskKeys.list(params),
    queryFn: () => fetchTasks(params),
    placeholderData: keepPreviousData,
    enabled: options.enabled ?? true,
  })
}

export function useTaskQuery(id: string | null) {
  return useQuery({
    queryKey: taskKeys.detail(id ?? ''),
    queryFn: () => fetchTask(id as string),
    enabled: Boolean(id),
  })
}

export function useTaskActivityQuery(id: string) {
  return useQuery({ queryKey: taskKeys.activity(id), queryFn: () => fetchTaskActivity(id) })
}

export function useTaskCommentsQuery(id: string) {
  return useQuery({ queryKey: taskKeys.comments(id), queryFn: () => fetchTaskComments(id) })
}

export function usePeopleQuery(search = '') {
  return useQuery({
    queryKey: taskKeys.people(search),
    queryFn: () => fetchPeople(search),
    staleTime: 5 * 60 * 1000,
  })
}

export function useCreateTaskMutation() {
  const invalidate = useInvalidateTasks()
  return useMutation({ mutationFn: (input: TaskInput) => createTask(input), onSuccess: invalidate })
}

export function useUpdateTaskMutation(id: string) {
  const invalidate = useInvalidateTasks()
  return useMutation({ mutationFn: (patch: TaskPatch) => updateTask(id, patch), onSettled: invalidate })
}

/** Patch any task by id — for rows in a list where each row isn't its own component instance. */
export function usePatchTaskMutation() {
  const invalidate = useInvalidateTasks()
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: TaskPatch }) => updateTask(id, patch),
    onSettled: invalidate,
  })
}

export function useDeleteTaskMutation() {
  const invalidate = useInvalidateTasks()
  return useMutation({ mutationFn: (id: string) => deleteTask(id), onSuccess: invalidate })
}

/** The board keeps its own optimistic column state; this just persists the drop and resyncs afterwards. */
export function useMoveTaskMutation() {
  const invalidate = useInvalidateTasks()
  return useMutation({
    mutationFn: ({ id, ...input }: TaskMoveInput & { id: string }) => moveTask(id, input),
    onSettled: invalidate,
  })
}

export function useAssignTaskMutation(id: string) {
  const invalidate = useInvalidateTasks()
  return useMutation({
    mutationFn: ({ assignee, note }: { assignee: string | null; note?: string }) => assignTask(id, assignee, note),
    onSuccess: invalidate,
  })
}

export function useWatchTaskMutation(id: string) {
  const invalidate = useInvalidateTasks()
  return useMutation({
    mutationFn: ({ watch, user }: { watch: boolean; user?: string }) =>
      watch ? watchTask(id, user) : unwatchTask(id, user),
    onSuccess: invalidate,
  })
}

// -- Checklist ----------------------------------------------------------------------------

export function useAddChecklistItemMutation(taskId: string) {
  const invalidate = useInvalidateTasks()
  return useMutation({ mutationFn: (text: string) => createChecklistItem(taskId, text), onSuccess: invalidate })
}

export function useUpdateChecklistItemMutation() {
  const invalidate = useInvalidateTasks()
  return useMutation({
    mutationFn: ({ id, ...patch }: { id: string } & Partial<Pick<ChecklistItem, 'text' | 'is_done'>>) =>
      updateChecklistItem(id, patch),
    onSettled: invalidate,
  })
}

export function useDeleteChecklistItemMutation() {
  const invalidate = useInvalidateTasks()
  return useMutation({ mutationFn: (id: string) => deleteChecklistItem(id), onSuccess: invalidate })
}

// -- Comments -----------------------------------------------------------------------------

export function useAddCommentMutation(taskId: string) {
  const invalidate = useInvalidateTasks()
  return useMutation({
    mutationFn: ({ body, mentions }: { body: string; mentions: string[] }) =>
      createTaskComment(taskId, body, mentions),
    onSuccess: invalidate,
  })
}

export function useDeleteCommentMutation() {
  const invalidate = useInvalidateTasks()
  return useMutation({ mutationFn: (id: string) => deleteTaskComment(id), onSuccess: invalidate })
}
