import { AlarmClock, AtSign, Bell, CheckCheck, CircleDot, MessageSquare, UserPlus } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'

import { useInboxQuery, useMarkAllReadMutation, useMarkReadMutation, useUnreadCountQuery } from '../hooks/use-inbox'
import type { InAppNotification, InAppNotificationVerb } from '../types'

const VERB_ICON: Record<InAppNotificationVerb, typeof Bell> = {
  task_assigned: UserPlus,
  task_mentioned: AtSign,
  task_commented: MessageSquare,
  task_status_changed: CircleDot,
  task_due_soon: AlarmClock,
  task_overdue: AlarmClock,
}

/** Where a notification's target opens. Tasks open in the side panel on My Tasks. */
function targetPath(notification: InAppNotification): string | null {
  if (notification.target_type === 'tasks.task') return `/tasks?task=${notification.object_id}`
  return null
}

const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })
function timeAgo(iso: string): string {
  const minutes = Math.round((new Date(iso).getTime() - Date.now()) / 60_000)
  if (Math.abs(minutes) < 1) return 'just now'
  if (Math.abs(minutes) < 60) return relative.format(minutes, 'minute')
  if (Math.abs(minutes) < 1440) return relative.format(Math.round(minutes / 60), 'hour')
  return relative.format(Math.round(minutes / 1440), 'day')
}

export function NotificationBell() {
  const [open, setOpen] = useState(false)
  const navigate = useNavigate()
  const { data: unread = 0 } = useUnreadCountQuery()
  const { data, isLoading } = useInboxQuery(open)
  const markRead = useMarkReadMutation()
  const markAllRead = useMarkAllReadMutation()

  function activate(notification: InAppNotification) {
    if (!notification.read_at) markRead.mutate(notification.id)
    const path = targetPath(notification)
    if (path) {
      setOpen(false)
      navigate(path)
    }
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label={`Notifications (${unread} unread)`}>
          <Bell className="size-4" />
          {unread > 0 && (
            <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground">
              {unread > 99 ? '99+' : unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-96 p-0">
        <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
          <h2 className="text-sm font-semibold">Notifications</h2>
          <Button
            size="xs"
            variant="ghost"
            disabled={unread === 0 || markAllRead.isPending}
            onClick={() => markAllRead.mutate()}
          >
            <CheckCheck /> Mark all read
          </Button>
        </div>
        <div className="max-h-[28rem] overflow-y-auto">
          {isLoading && <p className="px-4 py-6 text-center text-sm text-muted-foreground">Loading…</p>}
          {data?.results.length === 0 && (
            <p className="px-4 py-8 text-center text-sm text-muted-foreground">You're all caught up.</p>
          )}
          {data?.results.map((notification) => {
            const Icon = VERB_ICON[notification.verb] ?? Bell
            return (
              <button
                key={notification.id}
                type="button"
                onClick={() => activate(notification)}
                className={cn(
                  'flex w-full gap-3 border-b border-border/60 px-4 py-3 text-left last:border-0 hover:bg-accent/60',
                  !notification.read_at && 'bg-primary/5',
                )}
              >
                <Icon
                  className={cn(
                    'mt-0.5 size-4 shrink-0',
                    notification.verb === 'task_overdue' ? 'text-destructive' : 'text-muted-foreground',
                  )}
                />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className={cn('text-sm', !notification.read_at && 'font-medium')}>{notification.title}</span>
                  {notification.body && (
                    <span className="truncate text-xs text-muted-foreground">{notification.body}</span>
                  )}
                  <span className="text-xs text-muted-foreground">{timeAgo(notification.created_at)}</span>
                </span>
                {!notification.read_at && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" aria-label="Unread" />}
              </button>
            )
          })}
        </div>
      </PopoverContent>
    </Popover>
  )
}
