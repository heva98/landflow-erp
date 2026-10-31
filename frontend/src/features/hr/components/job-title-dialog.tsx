import { zodResolver } from '@hookform/resolvers/zod'
import { Loader2, Pencil, Plus } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

import { useCreateJobTitleMutation, useUpdateJobTitleMutation } from '../hooks/use-hr'
import type { JobTitle } from '../types'

const jobTitleSchema = z.object({
  name: z.string().min(1, 'Name is required').max(255),
})
type JobTitleValues = z.infer<typeof jobTitleSchema>

export function JobTitleDialog({ jobTitle }: { jobTitle?: JobTitle }) {
  const [open, setOpen] = useState(false)
  const createJobTitle = useCreateJobTitleMutation()
  const updateJobTitle = useUpdateJobTitleMutation(jobTitle?.id ?? '')

  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<JobTitleValues>({
    resolver: zodResolver(jobTitleSchema),
    defaultValues: { name: jobTitle?.name ?? '' },
  })

  async function submit(values: JobTitleValues) {
    if (jobTitle) {
      await updateJobTitle.mutateAsync(values)
    } else {
      await createJobTitle.mutateAsync(values)
    }
    setOpen(false)
    reset()
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {jobTitle ? (
          <Button size="icon" variant="ghost" aria-label="Edit job title">
            <Pencil className="size-4" />
          </Button>
        ) : (
          <Button size="sm">
            <Plus /> New job title
          </Button>
        )}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{jobTitle ? 'Edit job title' : 'New job title'}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit(submit)} className="flex flex-col gap-4" noValidate>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="name">Name</Label>
            <Input id="name" aria-invalid={Boolean(errors.name)} {...register('name')} />
            {errors.name && <p className="text-sm text-destructive">{errors.name.message}</p>}
          </div>
          <DialogFooter>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting && <Loader2 className="animate-spin" />}
              {jobTitle ? 'Save changes' : 'Create'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
