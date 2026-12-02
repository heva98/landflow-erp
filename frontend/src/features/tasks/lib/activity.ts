import { TASK_PRIORITY_LABELS, TASK_STATUS_LABELS, type TaskActivity, type TaskPriority, type TaskStatus } from '../types'

const FIELD_LABELS: Record<string, string> = {
  title: 'title',
  description: 'description',
  priority: 'priority',
  start_date: 'start date',
  due_date: 'due date',
  estimated_hours: 'estimate',
}

function valueLabel(field: string, value: string): string {
  if (!value || value === 'None') return 'none'
  if (field === 'status') return TASK_STATUS_LABELS[value as TaskStatus] ?? value
  if (field === 'priority') return TASK_PRIORITY_LABELS[value as TaskPriority] ?? value
  return value
}

/** One-line description of an activity entry, without the actor ("moved this to Done"). */
export function describeActivity(entry: TaskActivity): string {
  switch (entry.action) {
    case 'created':
      return 'created this task'
    case 'status_changed':
      return `moved this from ${valueLabel('status', entry.old_value)} to ${valueLabel('status', entry.new_value)}`
    case 'assigned':
      return entry.new_value ? `assigned this to ${entry.new_value}` : 'unassigned this task'
    case 'moved':
      return `moved this from board ${entry.old_value} to ${entry.new_value}`
    case 'commented':
      return 'commented'
    case 'checklist_updated':
      return `updated the checklist: ${entry.new_value}`
    case 'watcher_added':
      return `added ${entry.new_value} as a watcher`
    case 'watcher_removed':
      return `removed ${entry.old_value} as a watcher`
    case 'updated': {
      const field = FIELD_LABELS[entry.field] ?? entry.field
      if (entry.field === 'description') return 'updated the description'
      if (entry.field === 'title') return `renamed this to "${entry.new_value}"`
      return `changed ${field} from ${valueLabel(entry.field, entry.old_value)} to ${valueLabel(entry.field, entry.new_value)}`
    }
    default:
      return 'updated this task'
  }
}

/** Front-end route for a linked ERP record, when one exists. */
const RECORD_ROUTES: Record<string, (id: string) => string> = {
  'projects.project': (id) => `/projects/${id}`,
  'plots.plot': (id) => `/plots/${id}`,
  'crm.lead': (id) => `/crm/leads/${id}`,
  'crm.customer': (id) => `/crm/customers/${id}`,
  'sales.sale': (id) => `/sales/${id}`,
  'acquisitions.landacquisition': (id) => `/acquisitions/${id}`,
  'surveys.survey': (id) => `/surveys/${id}`,
  'installments.paymentplan': (id) => `/installments/${id}`,
  'documents.document': (id) => `/documents/${id}`,
  'legal.ownershiptransfer': (id) => `/legal/ownership-transfers/${id}`,
}

export function recordRoute(type: string, id: string): string | null {
  return RECORD_ROUTES[type]?.(id) ?? null
}

export function recordTypeLabel(type: string): string {
  const model = type.split('.')[1] ?? type
  return model
    .replace(/^land/, 'land ')
    .replace(/plan$/, ' plan')
    .replace(/transfer$/, ' transfer')
    .replace(/^\w/, (char) => char.toUpperCase())
}
