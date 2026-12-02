import { Plus, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'

import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

import {
  useAddChecklistItemMutation,
  useDeleteChecklistItemMutation,
  useUpdateChecklistItemMutation,
} from '../hooks/use-tasks'
import type { ChecklistItem } from '../types'

interface TaskChecklistProps {
  taskId: string
  items: ChecklistItem[]
  onError: (error: unknown) => void
}

export function TaskChecklist({ taskId, items, onError }: TaskChecklistProps) {
  const [draft, setDraft] = useState('')
  const addItem = useAddChecklistItemMutation(taskId)
  const updateItem = useUpdateChecklistItemMutation()
  const deleteItem = useDeleteChecklistItemMutation()
  const done = items.filter((item) => item.is_done).length

  async function add(event: FormEvent) {
    event.preventDefault()
    const text = draft.trim()
    if (!text) return
    try {
      await addItem.mutateAsync(text)
      setDraft('')
    } catch (error) {
      onError(error)
    }
  }

  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold">Checklist</h3>
        {items.length > 0 && (
          <span className="text-xs text-muted-foreground">
            {done}/{items.length}
          </span>
        )}
      </div>
      {items.length > 0 && (
        <div className="h-1 overflow-hidden rounded-full bg-muted">
          <div className="h-full bg-success transition-all" style={{ width: `${(done / items.length) * 100}%` }} />
        </div>
      )}
      <ul className="flex flex-col">
        {items.map((item) => (
          <li key={item.id} className="group flex items-center gap-2 rounded-lg px-1 py-1 hover:bg-accent/50">
            <Checkbox
              checked={item.is_done}
              onCheckedChange={(checked) =>
                updateItem.mutate({ id: item.id, is_done: checked === true }, { onError })
              }
              aria-label={item.text}
            />
            <span className={cn('flex-1 text-sm', item.is_done && 'text-muted-foreground line-through')}>
              {item.text}
            </span>
            <button
              type="button"
              aria-label="Remove item"
              onClick={() => deleteItem.mutate(item.id, { onError })}
              className="invisible rounded p-1 text-muted-foreground group-hover:visible hover:text-destructive"
            >
              <Trash2 className="size-3.5" />
            </button>
          </li>
        ))}
      </ul>
      <form onSubmit={add} className="flex gap-2">
        <Input placeholder="Add an item" value={draft} onChange={(event) => setDraft(event.target.value)} />
        <Button type="submit" size="icon" variant="outline" disabled={!draft.trim() || addItem.isPending} aria-label="Add item">
          <Plus />
        </Button>
      </form>
    </section>
  )
}
