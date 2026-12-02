import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { fetchInbox, fetchUnreadCount, markAllNotificationsRead, markNotificationRead } from '../api/inbox-api'

// No websockets yet: the badge polls. One minute keeps it fresh without load.
const UNREAD_POLL_MS = 60 * 1000

export function useUnreadCountQuery() {
  return useQuery({
    queryKey: ['inbox', 'unread-count'],
    queryFn: fetchUnreadCount,
    refetchInterval: UNREAD_POLL_MS,
    refetchIntervalInBackground: false,
  })
}

export function useInboxQuery(enabled: boolean) {
  return useQuery({
    queryKey: ['inbox', 'list'],
    queryFn: () => fetchInbox({ page_size: 30 }),
    enabled,
  })
}

export function useMarkReadMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => markNotificationRead(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['inbox'] }),
  })
}

export function useMarkAllReadMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: markAllNotificationsRead,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['inbox'] }),
  })
}
