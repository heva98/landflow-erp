import { isAxiosError } from 'axios'

import type { TaskPriority, TaskStatus, UserSummary } from '../types'

/** Column/dot colour per status — drawn from the design tokens. */
export const STATUS_COLOR: Record<TaskStatus, string> = {
  todo: '#5B6491',
  in_progress: '#2563EB',
  in_review: '#7C3AED',
  blocked: '#D32F2F',
  done: '#16A34A',
  cancelled: '#94A3B8',
}

export const PRIORITY_COLOR: Record<TaskPriority, string> = {
  urgent: '#D32F2F',
  high: '#FF8427',
  normal: '#2563EB',
  low: '#94A3B8',
}

export function displayName(user: UserSummary | null | undefined): string {
  if (!user) return 'Unassigned'
  return user.full_name || user.email
}

export function initialsOf(user: UserSummary | null | undefined): string {
  const name = displayName(user)
  const parts = name.replace(/@.*/, '').split(/[\s._-]+/).filter(Boolean)
  return (parts[0]?.[0] ?? '?').toUpperCase() + (parts[1]?.[0] ?? '').toUpperCase()
}

const AVATAR_COLORS = ['#17255A', '#FF8427', '#2563EB', '#16A34A', '#7C3AED', '#0E7490', '#B45309']
export function avatarColor(id: string): string {
  let hash = 0
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) | 0
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length]
}

/** Local calendar date as YYYY-MM-DD (what the API's DateFields use). */
export function isoDate(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function addDays(date: Date, days: number): Date {
  const next = new Date(date)
  next.setDate(next.getDate() + days)
  return next
}

const shortDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' })
const longDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

/** "Today", "Tomorrow", "Yesterday", "3 Dec" — or with the year when it isn't this year. */
export function formatDueDate(value: string | null): string {
  if (!value) return ''
  const today = isoDate(new Date())
  if (value === today) return 'Today'
  if (value === isoDate(addDays(new Date(), 1))) return 'Tomorrow'
  if (value === isoDate(addDays(new Date(), -1))) return 'Yesterday'
  const date = new Date(`${value}T00:00:00`)
  return date.getFullYear() === new Date().getFullYear() ? shortDate.format(date) : longDate.format(date)
}

const relativeFormat = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })
export function timeAgo(iso: string): string {
  const seconds = Math.round((new Date(iso).getTime() - Date.now()) / 1000)
  const abs = Math.abs(seconds)
  if (abs < 60) return 'just now'
  if (abs < 3600) return relativeFormat.format(Math.round(seconds / 60), 'minute')
  if (abs < 86_400) return relativeFormat.format(Math.round(seconds / 3600), 'hour')
  if (abs < 7 * 86_400) return relativeFormat.format(Math.round(seconds / 86_400), 'day')
  return longDate.format(new Date(iso))
}

export function extractError(error: unknown): string {
  if (isAxiosError(error) && error.response?.status === 403) {
    const detail = (error.response.data as { detail?: string } | undefined)?.detail
    return detail || "You don't have permission to do that."
  }
  if (isAxiosError(error) && error.response?.data) {
    const data = error.response.data
    const message = typeof data === 'object' && data ? Object.values(data).flat().join(' ') : String(data)
    if (message) return message
  }
  return 'Something went wrong. Please try again.'
}
