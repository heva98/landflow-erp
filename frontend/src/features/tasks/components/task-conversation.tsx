import { AtSign, Loader2, Send, Trash2, X } from 'lucide-react'
import { useState, type FormEvent, type KeyboardEvent } from 'react'

import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { useAuth } from '@/features/auth/hooks/use-auth'

import {
  useAddCommentMutation,
  useDeleteCommentMutation,
  useTaskActivityQuery,
  useTaskCommentsQuery,
} from '../hooks/use-tasks'
import { describeActivity } from '../lib/activity'
import { displayName, timeAgo } from '../lib/presentation'
import type { UserSummary } from '../types'
import { PersonPicker } from './person-picker'
import { UserAvatar } from './task-badges'

interface TaskConversationProps {
  taskId: string
  onError: (error: unknown) => void
}

/** Comments and the activity feed, side by side as tabs. */
export function TaskConversation({ taskId, onError }: TaskConversationProps) {
  return (
    <Tabs defaultValue="comments" className="flex flex-col gap-3">
      <TabsList className="w-fit">
        <TabsTrigger value="comments">Comments</TabsTrigger>
        <TabsTrigger value="activity">Activity</TabsTrigger>
      </TabsList>
      <TabsContent value="comments">
        <Comments taskId={taskId} onError={onError} />
      </TabsContent>
      <TabsContent value="activity">
        <ActivityFeed taskId={taskId} />
      </TabsContent>
    </Tabs>
  )
}

function Comments({ taskId, onError }: TaskConversationProps) {
  const { user } = useAuth()
  const { data, isLoading } = useTaskCommentsQuery(taskId)
  const addComment = useAddCommentMutation(taskId)
  const deleteComment = useDeleteCommentMutation()
  const [body, setBody] = useState('')
  const [mentions, setMentions] = useState<UserSummary[]>([])

  function mention(person: UserSummary | null) {
    if (!person || mentions.some((m) => m.id === person.id)) return
    setMentions((current) => [...current, person])
    setBody((current) => `${current}${current && !current.endsWith(' ') ? ' ' : ''}@${displayName(person)} `)
  }

  async function submit(event?: FormEvent) {
    event?.preventDefault()
    const text = body.trim()
    if (!text) return
    try {
      // Only keep mentions whose @name is still in the text.
      const kept = mentions.filter((person) => text.includes(`@${displayName(person)}`))
      await addComment.mutateAsync({ body: text, mentions: kept.map((person) => person.id) })
      setBody('')
      setMentions([])
    } catch (error) {
      onError(error)
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) submit()
  }

  return (
    <div className="flex flex-col gap-3">
      {isLoading && <p className="text-sm text-muted-foreground">Loading comments…</p>}
      {data?.results.length === 0 && <p className="text-sm text-muted-foreground">No comments yet.</p>}
      <ul className="flex flex-col gap-3">
        {data?.results.map((comment) => (
          <li key={comment.id} className="group flex gap-2.5">
            <UserAvatar user={comment.author_detail} />
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <div className="flex items-baseline gap-2">
                <span className="text-sm font-medium">{displayName(comment.author_detail)}</span>
                <span className="text-xs text-muted-foreground">
                  {timeAgo(comment.created_at)}
                  {comment.edited_at && ' · edited'}
                </span>
                {comment.author === user?.id && (
                  <button
                    type="button"
                    aria-label="Delete comment"
                    onClick={() => deleteComment.mutate(comment.id, { onError })}
                    className="invisible ml-auto rounded p-0.5 text-muted-foreground group-hover:visible hover:text-destructive"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                )}
              </div>
              <p className="text-sm break-words whitespace-pre-wrap">{comment.body}</p>
            </div>
          </li>
        ))}
      </ul>

      <form onSubmit={submit} className="flex flex-col gap-2 rounded-xl border border-border p-2">
        <Textarea
          rows={2}
          placeholder="Write a comment… (Ctrl+Enter to send)"
          className="resize-none border-0 shadow-none focus-visible:ring-0"
          value={body}
          onChange={(event) => setBody(event.target.value)}
          onKeyDown={onKeyDown}
        />
        <div className="flex items-center gap-1.5">
          <PersonPicker selected={mentions.map((m) => m.id)} onSelect={mention} align="start">
            <Button type="button" size="sm" variant="ghost">
              <AtSign /> Mention
            </Button>
          </PersonPicker>
          {mentions.map((person) => (
            <span key={person.id} className="inline-flex items-center gap-1 rounded-full bg-accent px-2 py-0.5 text-xs">
              @{displayName(person)}
              <button
                type="button"
                aria-label="Remove mention"
                onClick={() => setMentions((current) => current.filter((m) => m.id !== person.id))}
              >
                <X className="size-3" />
              </button>
            </span>
          ))}
          <Button type="submit" size="sm" className="ml-auto" disabled={!body.trim() || addComment.isPending}>
            {addComment.isPending ? <Loader2 className="animate-spin" /> : <Send />}
            Send
          </Button>
        </div>
      </form>
    </div>
  )
}

function ActivityFeed({ taskId }: { taskId: string }) {
  const { data, isLoading } = useTaskActivityQuery(taskId)
  if (isLoading) return <p className="text-sm text-muted-foreground">Loading activity…</p>
  return (
    <ol className="flex flex-col gap-2.5 border-l border-border pl-4">
      {data?.results.map((entry) => (
        <li key={entry.id} className="relative text-sm">
          <span className="absolute top-1.5 -left-[21px] size-2 rounded-full bg-border" aria-hidden />
          <span className="font-medium">{entry.actor_detail ? displayName(entry.actor_detail) : 'System'}</span>{' '}
          <span className="text-muted-foreground">{describeActivity(entry)}</span>
          <div className="text-xs text-muted-foreground">{timeAgo(entry.created_at)}</div>
        </li>
      ))}
    </ol>
  )
}
