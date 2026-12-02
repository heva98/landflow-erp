"""Celery beat jobs for task due-date reminders (in-app)."""

import datetime

from celery import shared_task
from django.contrib.contenttypes.models import ContentType
from django.utils import timezone

from apps.notifications.inapp import notify
from apps.notifications.models import InAppNotification

from .models import Task


def _already_notified(task, verb, content_type, since):
    """True if this task's assignee already got `verb` for it on/after `since` (a date)."""
    return InAppNotification.objects.filter(
        recipient_id=task.assignee_id, verb=verb, content_type=content_type,
        object_id=str(task.pk), created_at__date__gte=since,
    ).exists()


def _remind(tasks, verb, title_fn, since_fn):
    content_type = ContentType.objects.get_for_model(Task)
    sent = 0
    for task in tasks:
        # The `since` window makes this safe to re-run daily, yet still fires
        # again if the due date is moved and the task comes due a second time.
        if _already_notified(task, verb, content_type, since_fn(task)):
            continue
        sent += notify(recipients=[task.assignee_id], verb=verb, target=task, title=title_fn(task), body=task.title)
    return sent


def _open_assigned():
    return Task.objects.exclude(status__in=Task.CLOSED_STATUSES).filter(assignee__isnull=False)


@shared_task
def send_task_due_soon_reminders():
    """Tells assignees about open tasks due tomorrow."""
    tomorrow = timezone.localdate() + datetime.timedelta(days=1)
    return _remind(
        _open_assigned().filter(due_date=tomorrow),
        InAppNotification.Verb.TASK_DUE_SOON,
        lambda t: f'{t.reference} is due tomorrow',
        lambda t: t.due_date - datetime.timedelta(days=1),
    )


@shared_task
def send_task_overdue_alerts():
    """Tells assignees, once per due date, that an open task has passed it."""
    return _remind(
        _open_assigned().filter(due_date__lt=timezone.localdate()),
        InAppNotification.Verb.TASK_OVERDUE,
        lambda t: f'{t.reference} is overdue',
        lambda t: t.due_date + datetime.timedelta(days=1),
    )
