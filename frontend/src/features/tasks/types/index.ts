export interface PaginatedResponse<T> {
  count: number
  next: string | null
  previous: string | null
  results: T[]
}

export const TASK_STATUSES = ['todo', 'in_progress', 'in_review', 'blocked', 'done', 'cancelled'] as const
export type TaskStatus = (typeof TASK_STATUSES)[number]
export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  todo: 'To Do',
  in_progress: 'In Progress',
  in_review: 'In Review',
  blocked: 'Blocked',
  done: 'Done',
  cancelled: 'Cancelled',
}
export const CLOSED_STATUSES: TaskStatus[] = ['done', 'cancelled']

export const TASK_PRIORITIES = ['urgent', 'high', 'normal', 'low'] as const
export type TaskPriority = (typeof TASK_PRIORITIES)[number]
export const TASK_PRIORITY_LABELS: Record<TaskPriority, string> = {
  urgent: 'Urgent',
  high: 'High',
  normal: 'Normal',
  low: 'Low',
}

export interface UserSummary {
  id: string
  email: string
  full_name: string
}

export interface TaskList {
  id: string
  name: string
  description: string
  project: string | null
  project_name: string | null
  department: string | null
  department_name: string | null
  owner: string | null
  owner_detail: UserSummary | null
  members: string[]
  is_archived: boolean
  open_task_count: number | null
  created_at: string
  updated_at: string
}

export interface TaskListInput {
  name: string
  description?: string
  project?: string | null
  department?: string | null
  members?: string[]
  is_archived?: boolean
}

export interface RelatedRecord {
  type: string
  id: string
  label: string | null
}

export interface Task {
  id: string
  reference: string
  task_list: string
  task_list_name: string
  parent: string | null
  title: string
  description: string
  status: TaskStatus
  priority: TaskPriority
  assignee: string | null
  assignee_detail: UserSummary | null
  created_by: string | null
  created_by_detail: UserSummary | null
  start_date: string | null
  due_date: string | null
  completed_at: string | null
  estimated_hours: string | null
  position: number
  related: RelatedRecord | null
  is_overdue: boolean
  subtask_count: number
  subtask_done_count: number
  checklist_total: number
  checklist_done: number
  comment_count: number
  is_watching: boolean
  created_at: string
  updated_at: string
}

export interface ChecklistItem {
  id: string
  task: string
  text: string
  is_done: boolean
  position: number
  completed_by: string | null
  completed_by_detail: UserSummary | null
  completed_at: string | null
  created_at: string
  updated_at: string
}

export interface TaskDetail extends Task {
  checklist_items: ChecklistItem[]
  watchers: UserSummary[]
}

export interface TaskInput {
  task_list: string
  parent?: string | null
  title: string
  description?: string
  status?: TaskStatus
  priority?: TaskPriority
  assignee?: string | null
  start_date?: string | null
  due_date?: string | null
  estimated_hours?: string | null
  related_type?: string
  related_id?: string
}

export type TaskPatch = Partial<Omit<TaskInput, 'task_list' | 'parent'>>

export interface TaskListParams {
  task_list?: string
  /** A user id, or 'me' / 'none'. */
  assignee?: string
  created_by?: string
  status?: TaskStatus[]
  priority?: TaskPriority[]
  is_open?: boolean
  overdue?: boolean
  top_level?: boolean
  watching?: boolean
  parent?: string
  search?: string
  ordering?: string
  related_type?: string
  related_id?: string
  page?: number
  page_size?: number
}

export interface TaskMoveInput {
  status?: TaskStatus
  task_list?: string
  before?: string | null
  after?: string | null
}

export interface TaskComment {
  id: string
  task: string
  author: string | null
  author_detail: UserSummary | null
  body: string
  mentions: string[]
  edited_at: string | null
  created_at: string
  updated_at: string
}

export interface TaskActivity {
  id: string
  task: string
  actor: string | null
  actor_detail: UserSummary | null
  action:
    | 'created'
    | 'updated'
    | 'status_changed'
    | 'assigned'
    | 'moved'
    | 'commented'
    | 'checklist_updated'
    | 'watcher_added'
    | 'watcher_removed'
  field: string
  old_value: string
  new_value: string
  created_at: string
}
