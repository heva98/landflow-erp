import uuid

from django.conf import settings
from django.contrib.contenttypes.fields import GenericForeignKey
from django.contrib.contenttypes.models import ContentType
from django.db import models
from django.db.models import F, Q
from django.utils import timezone

from apps.core.models import BaseModel
from apps.hr.models import Department
from apps.projects.models import Project


def _generate_task_reference():
    return f'TSK-{timezone.now():%Y%m}-{uuid.uuid4().hex[:8].upper()}'


class TaskList(BaseModel):
    """
    A board of tasks. Flat on purpose: ClickUp's Workspace › Space › Folder ›
    List hierarchy collapses to one level here, optionally scoped to a Project
    (e.g. "Buyuni Phase II — Survey") or a Department (e.g. "Legal — Q1").
    """

    name = models.CharField(max_length=255)
    description = models.TextField(blank=True)
    project = models.ForeignKey(
        Project, null=True, blank=True, on_delete=models.SET_NULL, related_name='task_lists',
    )
    department = models.ForeignKey(
        Department, null=True, blank=True, on_delete=models.SET_NULL, related_name='task_lists',
    )
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True,
        on_delete=models.SET_NULL, related_name='owned_task_lists',
    )
    # Members can see every task in the list, not just ones they are on.
    members = models.ManyToManyField(settings.AUTH_USER_MODEL, blank=True, related_name='task_lists')
    is_archived = models.BooleanField(default=False)

    class Meta:
        ordering = ['name']

    def __str__(self):
        return self.name


class Task(BaseModel):
    class Status(models.TextChoices):
        TODO = 'todo', 'To Do'
        IN_PROGRESS = 'in_progress', 'In Progress'
        IN_REVIEW = 'in_review', 'In Review'
        BLOCKED = 'blocked', 'Blocked'
        DONE = 'done', 'Done'
        CANCELLED = 'cancelled', 'Cancelled'

    class Priority(models.TextChoices):
        URGENT = 'urgent', 'Urgent'
        HIGH = 'high', 'High'
        NORMAL = 'normal', 'Normal'
        LOW = 'low', 'Low'

    CLOSED_STATUSES = (Status.DONE, Status.CANCELLED)

    reference = models.CharField(max_length=32, unique=True, default=_generate_task_reference, editable=False)
    task_list = models.ForeignKey(TaskList, on_delete=models.PROTECT, related_name='tasks')
    # Subtasks are one level deep; a subtask's parent must itself have no
    # parent (enforced in the serializer, since a DB constraint can't see
    # another row).
    parent = models.ForeignKey(
        'self', null=True, blank=True, on_delete=models.CASCADE, related_name='subtasks',
    )

    title = models.CharField(max_length=255)
    description = models.TextField(blank=True)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.TODO)
    priority = models.CharField(max_length=20, choices=Priority.choices, default=Priority.NORMAL)

    # Single accountable owner. Others follow along as watchers (TaskWatcher).
    # The full hand-off history lives in TaskAssignment.
    assignee = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True,
        on_delete=models.SET_NULL, related_name='assigned_tasks',
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True,
        on_delete=models.SET_NULL, related_name='created_tasks',
    )

    start_date = models.DateField(null=True, blank=True)
    due_date = models.DateField(null=True, blank=True)
    completed_at = models.DateTimeField(null=True, blank=True)
    estimated_hours = models.DecimalField(max_digits=6, decimal_places=2, null=True, blank=True)

    # Sort rank within a (task_list, status) column. Dropping a card between
    # two others takes the midpoint, so a move rewrites one row; the move
    # service re-spaces a column when neighbours get too close.
    position = models.FloatField(default=0)

    # Optional link to the ERP record this task is about (a Plot, Acquisition,
    # Lead, SaleAgreement, ...) — the same generic pattern as documents.Document.
    content_type = models.ForeignKey(
        ContentType, null=True, blank=True, on_delete=models.PROTECT, related_name='+',
    )
    object_id = models.CharField(max_length=255, blank=True, default='')
    related_object = GenericForeignKey('content_type', 'object_id')

    class Meta:
        ordering = ['task_list', 'status', 'position']
        permissions = [
            ('assign_task', 'Can assign or reassign tasks to other users'),
        ]
        indexes = [
            models.Index(fields=['task_list', 'status', 'position']),
            models.Index(fields=['assignee', 'status']),
            models.Index(fields=['due_date']),
            models.Index(fields=['content_type', 'object_id']),
        ]
        constraints = [
            models.CheckConstraint(
                condition=Q(start_date__isnull=True) | Q(due_date__isnull=True) | Q(due_date__gte=F('start_date')),
                name='task_due_date_not_before_start_date',
            ),
            models.CheckConstraint(
                condition=Q(estimated_hours__isnull=True) | Q(estimated_hours__gte=0),
                name='task_estimated_hours_non_negative',
            ),
        ]

    def __str__(self):
        return f'{self.reference} {self.title}'

    @property
    def is_closed(self):
        return self.status in self.CLOSED_STATUSES

    @property
    def is_overdue(self):
        return bool(self.due_date) and not self.is_closed and self.due_date < timezone.localdate()


class TaskAssignment(BaseModel):
    """Immutable record of each (re)assignment: who handed the task to whom."""

    task = models.ForeignKey(Task, on_delete=models.CASCADE, related_name='assignments')
    # Null records an un-assignment.
    assignee = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True,
        on_delete=models.SET_NULL, related_name='task_assignments_received',
    )
    assigned_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True,
        on_delete=models.SET_NULL, related_name='task_assignments_made',
    )
    note = models.CharField(max_length=255, blank=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f'{self.task.reference} → {self.assignee or "unassigned"}'

    def save(self, *args, **kwargs):
        if not self._state.adding:
            raise ValueError('TaskAssignment entries are immutable and cannot be updated.')
        super().save(*args, **kwargs)


class TaskWatcher(BaseModel):
    task = models.ForeignKey(Task, on_delete=models.CASCADE, related_name='watchers')
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='watched_tasks')

    class Meta:
        ordering = ['created_at']
        constraints = [
            models.UniqueConstraint(fields=['task', 'user'], name='unique_task_watcher'),
        ]

    def __str__(self):
        return f'{self.user} watching {self.task.reference}'


class ChecklistItem(BaseModel):
    task = models.ForeignKey(Task, on_delete=models.CASCADE, related_name='checklist_items')
    text = models.CharField(max_length=500)
    is_done = models.BooleanField(default=False)
    position = models.PositiveIntegerField(default=0)
    completed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True,
        on_delete=models.SET_NULL, related_name='completed_checklist_items',
    )
    completed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['task', 'position', 'created_at']

    def __str__(self):
        return self.text


class TaskComment(BaseModel):
    task = models.ForeignKey(Task, on_delete=models.CASCADE, related_name='comments')
    author = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True,
        on_delete=models.SET_NULL, related_name='task_comments',
    )
    body = models.TextField()
    # Parsed from @mentions on save by the serializer; drives notifications.
    mentions = models.ManyToManyField(settings.AUTH_USER_MODEL, blank=True, related_name='task_mentions')
    edited_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['created_at']

    def __str__(self):
        return f'Comment on {self.task.reference} by {self.author}'


class TaskActivity(BaseModel):
    """
    User-facing, field-level change feed for one task ("Juma moved this from
    In Progress → In Review"). Separate from core.AuditLog, which stores whole
    snapshots for compliance and can't render a readable diff. Immutable.
    """

    class Action(models.TextChoices):
        CREATED = 'created', 'Created'
        UPDATED = 'updated', 'Updated'
        STATUS_CHANGED = 'status_changed', 'Status Changed'
        ASSIGNED = 'assigned', 'Assigned'
        MOVED = 'moved', 'Moved'
        COMMENTED = 'commented', 'Commented'
        CHECKLIST_UPDATED = 'checklist_updated', 'Checklist Updated'
        WATCHER_ADDED = 'watcher_added', 'Watcher Added'
        WATCHER_REMOVED = 'watcher_removed', 'Watcher Removed'

    task = models.ForeignKey(Task, on_delete=models.CASCADE, related_name='activities')
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True,
        on_delete=models.SET_NULL, related_name='task_activities',
    )
    action = models.CharField(max_length=30, choices=Action.choices)
    field = models.CharField(max_length=50, blank=True)
    old_value = models.TextField(blank=True)
    new_value = models.TextField(blank=True)

    class Meta:
        ordering = ['-created_at']
        verbose_name_plural = 'Task activities'
        indexes = [models.Index(fields=['task', '-created_at'])]

    def __str__(self):
        return f'{self.get_action_display()} {self.task.reference}'

    def save(self, *args, **kwargs):
        if not self._state.adding:
            raise ValueError('TaskActivity entries are immutable and cannot be updated.')
        super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise ValueError('TaskActivity entries are immutable and cannot be deleted.')
