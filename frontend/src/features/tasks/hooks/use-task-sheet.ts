import { useCallback, useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'

/**
 * The open task lives in the URL (?task=<id>), so a task can be linked to,
 * survives a refresh, and Back closes it.
 */
export function useTaskSheet() {
  const [searchParams, setSearchParams] = useSearchParams()
  const openTaskId = searchParams.get('task')

  const openTask = useCallback(
    (id: string) =>
      setSearchParams((params) => {
        const next = new URLSearchParams(params)
        next.set('task', id)
        return next
      }),
    [setSearchParams],
  )

  const closeTask = useCallback(
    () =>
      setSearchParams((params) => {
        const next = new URLSearchParams(params)
        next.delete('task')
        return next
      }),
    [setSearchParams],
  )

  return { openTaskId, openTask, closeTask }
}

function isTyping(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
}

/** Single-key shortcut (e.g. "c" for create), ignored while typing or with modifiers held. */
export function useHotkey(key: string, handler: () => void, enabled = true) {
  useEffect(() => {
    if (!enabled) return
    function onKeyDown(event: KeyboardEvent) {
      if (event.key.toLowerCase() !== key || event.metaKey || event.ctrlKey || event.altKey) return
      if (isTyping(event.target) || document.querySelector('[role="dialog"]')) return
      event.preventDefault()
      handler()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [key, handler, enabled])
}
