import { Check, Search, UserX } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'

import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useAuth } from '@/features/auth/hooks/use-auth'
import { cn } from '@/lib/utils'

import { usePeopleQuery } from '../hooks/use-tasks'
import { displayName } from '../lib/presentation'
import type { UserSummary } from '../types'
import { UserAvatar } from './task-badges'

interface PersonPickerProps {
  /** Selected user ids (one for single-select). */
  selected: string[]
  onSelect: (user: UserSummary | null) => void
  children: ReactNode
  /** Offer an "Unassigned" option that calls onSelect(null). */
  allowNone?: boolean
  /** Only the current user may be chosen (no tasks.assign_task permission). */
  selfOnly?: boolean
  /** Keep the popover open after a pick (multi-select). */
  multiple?: boolean
  align?: 'start' | 'center' | 'end'
}

/**
 * Searchable staff picker built on Popover. The list comes from
 * /tasks/people/ so it works for every role that can see tasks.
 */
export function PersonPicker({
  selected,
  onSelect,
  children,
  allowNone = false,
  selfOnly = false,
  multiple = false,
  align = 'start',
}: PersonPickerProps) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const { user } = useAuth()
  const { data, isLoading } = usePeopleQuery()

  const people = useMemo(() => {
    const all = data?.results ?? []
    const allowed = selfOnly ? all.filter((person) => person.id === user?.id) : all
    const term = search.trim().toLowerCase()
    if (!term) return allowed
    return allowed.filter(
      (person) => person.full_name.toLowerCase().includes(term) || person.email.toLowerCase().includes(term),
    )
  }, [data, search, selfOnly, user?.id])

  function pick(person: UserSummary | null) {
    onSelect(person)
    if (!multiple) {
      setOpen(false)
      setSearch('')
    }
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent align={align} className="w-64 p-2">
        <div className="relative mb-2">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            autoFocus
            placeholder="Search people"
            className="pl-8"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <div className="flex max-h-64 flex-col gap-0.5 overflow-y-auto" role="listbox">
          {allowNone && (
            <button
              type="button"
              onClick={() => pick(null)}
              className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-accent"
            >
              <UserX className="size-4 text-muted-foreground" />
              <span className="flex-1">Unassigned</span>
              {selected.length === 0 && <Check className="size-4 text-primary" />}
            </button>
          )}
          {isLoading && <p className="px-2 py-1.5 text-sm text-muted-foreground">Loading…</p>}
          {!isLoading && people.length === 0 && (
            <p className="px-2 py-1.5 text-sm text-muted-foreground">No one found.</p>
          )}
          {people.map((person) => (
            <button
              key={person.id}
              type="button"
              role="option"
              aria-selected={selected.includes(person.id)}
              onClick={() => pick(person)}
              className={cn(
                'flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-accent',
                selected.includes(person.id) && 'bg-accent/60',
              )}
            >
              <UserAvatar user={person} size="sm" />
              <span className="flex-1 truncate">
                {displayName(person)}
                {person.id === user?.id && <span className="text-muted-foreground"> (you)</span>}
              </span>
              {selected.includes(person.id) && <Check className="size-4 text-primary" />}
            </button>
          ))}
          {selfOnly && (
            <p className="px-2 pt-1 text-xs text-muted-foreground">Only managers can assign tasks to others.</p>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}
