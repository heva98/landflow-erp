export interface PaginatedResponse<T> {
  count: number
  next: string | null
  previous: string | null
  results: T[]
}

export type InAppNotificationVerb =
  | 'task_assigned'
  | 'task_mentioned'
  | 'task_commented'
  | 'task_status_changed'
  | 'task_due_soon'
  | 'task_overdue'

export interface InAppNotification {
  id: string
  verb: InAppNotificationVerb
  title: string
  body: string
  actor: string | null
  actor_detail: { id: string; email: string; full_name: string } | null
  /** "app_label.model" of the record this is about, e.g. "tasks.task". */
  target_type: string
  object_id: string
  read_at: string | null
  created_at: string
}
