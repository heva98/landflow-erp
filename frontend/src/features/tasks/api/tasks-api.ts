import { apiClient } from '@/lib/api-client'

import type {
  ChecklistItem,
  PaginatedResponse,
  Task,
  TaskActivity,
  TaskComment,
  TaskDetail,
  TaskInput,
  TaskList,
  TaskListInput,
  TaskListParams,
  TaskMoveInput,
  TaskPatch,
  UserSummary,
} from '../types'

// -- Task lists (boards) -----------------------------------------------------------

export async function fetchTaskLists(params: { is_archived?: boolean; search?: string } = {}) {
  const response = await apiClient.get<PaginatedResponse<TaskList>>('/task-lists/', {
    params: { page_size: 200, ...params },
  })
  return response.data
}

export async function fetchTaskList(id: string) {
  const response = await apiClient.get<TaskList>(`/task-lists/${id}/`)
  return response.data
}

export async function createTaskList(input: TaskListInput) {
  const response = await apiClient.post<TaskList>('/task-lists/', input)
  return response.data
}

export async function updateTaskList(id: string, input: Partial<TaskListInput>) {
  const response = await apiClient.patch<TaskList>(`/task-lists/${id}/`, input)
  return response.data
}

// -- Tasks ---------------------------------------------------------------------------

export async function fetchTasks(params: TaskListParams = {}) {
  const response = await apiClient.get<PaginatedResponse<Task>>('/tasks/', {
    params,
    // status/priority are multi-value filters: ?status=todo&status=blocked
    paramsSerializer: { indexes: null },
  })
  return response.data
}

export async function fetchTask(id: string) {
  const response = await apiClient.get<TaskDetail>(`/tasks/${id}/`)
  return response.data
}

export async function createTask(input: TaskInput) {
  const response = await apiClient.post<Task>('/tasks/', input)
  return response.data
}

export async function updateTask(id: string, patch: TaskPatch) {
  const response = await apiClient.patch<Task>(`/tasks/${id}/`, patch)
  return response.data
}

export async function deleteTask(id: string) {
  await apiClient.delete(`/tasks/${id}/`)
}

export async function moveTask(id: string, input: TaskMoveInput) {
  const response = await apiClient.post<Task>(`/tasks/${id}/move/`, input)
  return response.data
}

export async function assignTask(id: string, assignee: string | null, note = '') {
  const response = await apiClient.post<Task>(`/tasks/${id}/assign/`, { assignee, note })
  return response.data
}

export async function watchTask(id: string, user?: string) {
  const response = await apiClient.post<TaskDetail>(`/tasks/${id}/watchers/`, user ? { user } : {})
  return response.data
}

export async function unwatchTask(id: string, user?: string) {
  const response = await apiClient.delete<TaskDetail>(`/tasks/${id}/watchers/`, { data: user ? { user } : {} })
  return response.data
}

export async function fetchTaskActivity(id: string) {
  const response = await apiClient.get<PaginatedResponse<TaskActivity>>(`/tasks/${id}/activity/`, {
    params: { page_size: 100 },
  })
  return response.data
}

export async function fetchPeople(search = '') {
  const response = await apiClient.get<PaginatedResponse<UserSummary>>('/tasks/people/', {
    params: { search: search || undefined, page_size: 200 },
  })
  return response.data
}

// -- Checklist -----------------------------------------------------------------------

export async function createChecklistItem(task: string, text: string) {
  const response = await apiClient.post<ChecklistItem>('/task-checklist-items/', { task, text })
  return response.data
}

export async function updateChecklistItem(id: string, patch: Partial<Pick<ChecklistItem, 'text' | 'is_done'>>) {
  const response = await apiClient.patch<ChecklistItem>(`/task-checklist-items/${id}/`, patch)
  return response.data
}

export async function deleteChecklistItem(id: string) {
  await apiClient.delete(`/task-checklist-items/${id}/`)
}

// -- Comments ------------------------------------------------------------------------

export async function fetchTaskComments(task: string) {
  const response = await apiClient.get<PaginatedResponse<TaskComment>>('/task-comments/', {
    params: { task, page_size: 200, ordering: 'created_at' },
  })
  return response.data
}

export async function createTaskComment(task: string, body: string, mentions: string[]) {
  const response = await apiClient.post<TaskComment>('/task-comments/', { task, body, mentions })
  return response.data
}

export async function deleteTaskComment(id: string) {
  await apiClient.delete(`/task-comments/${id}/`)
}
