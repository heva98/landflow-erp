import { apiClient } from '@/lib/api-client'

import type { InAppNotification, PaginatedResponse } from '../types'

export async function fetchInbox(params: { unread?: boolean; page_size?: number } = {}) {
  const response = await apiClient.get<PaginatedResponse<InAppNotification>>('/inbox/', { params })
  return response.data
}

export async function fetchUnreadCount() {
  const response = await apiClient.get<{ count: number }>('/inbox/unread_count/')
  return response.data.count
}

export async function markNotificationRead(id: string) {
  const response = await apiClient.post<InAppNotification>(`/inbox/${id}/mark_read/`)
  return response.data
}

export async function markAllNotificationsRead() {
  const response = await apiClient.post<{ updated: number }>('/inbox/mark_all_read/')
  return response.data
}
