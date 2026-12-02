"""
Business rules for tasks: who can see / edit what, and every state change
(create, update, assign, move, watch, checklist, comment). Views and
serializers call into here so each change writes its TaskActivity rows and
in-app notifications in one place.
"""

from django.db import transaction
from django.db.models import Max, Q
from django.utils import timezone

from apps.hr.models import Employee
from apps.notifications.inapp import notify
from apps.notifications.models import InAppNotification

from .models import Task, TaskActivity, TaskAssignment, TaskList, TaskWatcher

POSITION_STEP = 1024.0
MIN_POSITION_GAP = 1e-6

# Fields whose changes are recorded field-by-field in the activity feed.
TRACKED_FIELDS = ['title', 'description', 'priority', 'start_date', 'due_date', 'estimated_hours']


class TaskRuleError(Exception):
    """A business-rule violation; views turn it into a 400."""


# --------------------------------------------------------------------------
# Visibility & authority
# --------------------------------------------------------------------------

def sees_everything(user):
    return bool(
        user.is_superuser
        or (user.role_id and (user.role.full_access or user.role.read_only_all))
    )


def has_full_access(user):
    return bool(user.is_superuser or (user.role_id and user.role.full_access))


def managed_user_ids(user):
    """
    User ids of everyone below `user` in the org chart: their direct and
    indirect reports (Employee.manager), plus everyone in a department they
    manage. Employees without a login account are skipped — they can't hold
    tasks.
    """
    employee = Employee.objects.filter(user=user).only('id').first()
    if employee is None:
        return set()

    seen = {employee.id}
    frontier = set(
        Employee.objects.filter(
            Q(manager_id=employee.id) | Q(department__manager_id=employee.id),
        ).values_list('id', flat=True)
    ) - seen
    while frontier:
        seen |= frontier
        frontier = set(
            Employee.objects.filter(manager_id__in=frontier).values_list('id', flat=True)
        ) - seen
    seen.discard(employee.id)
    return set(
        Employee.objects.filter(id__in=seen, user__isnull=False).values_list('user_id', flat=True)
    )


def _direct_visibility_q(user, managed_ids):
    return (
        Q(assignee=user)
        | Q(created_by=user)
        | Q(watchers__user=user)
        | Q(task_list__owner=user)
        | Q(task_list__members=user)
        | Q(assignee_id__in=managed_ids)
    )


def visible_tasks(user, queryset=None):
    """
    Tasks `user` may see. Everyone-seeing roles (Administrator, Auditor) see
    all; others see tasks they are on (assignee, creator, watcher), tasks in
    lists they own or belong to, tasks held by people who report to them, and
    the subtasks of any of those.
    """
    queryset = Task.objects.all() if queryset is None else queryset
    if sees_everything(user):
        return queryset
    managed_ids = managed_user_ids(user)
    direct = Task.objects.filter(_direct_visibility_q(user, managed_ids)).values('pk')
    return queryset.filter(Q(pk__in=direct) | Q(parent_id__in=direct))


def visible_task_lists(user, queryset=None):
    queryset = TaskList.objects.all() if queryset is None else queryset
    if sees_everything(user):
        return queryset
    list_ids = visible_tasks(user).values('task_list_id')
    return queryset.filter(
        Q(owner=user) | Q(members=user) | Q(pk__in=list_ids)
    ).distinct()


def is_list_insider(user, task_list):
    return task_list.owner_id == user.pk or task_list.members.filter(pk=user.pk).exists()


def can_edit_task(user, task):
    """Assignee, creator, list owner/member, a manager over the assignee, or full access."""
    if has_full_access(user):
        return True
    if user.pk in (task.assignee_id, task.created_by_id):
        return True
    if is_list_insider(user, task.task_list):
        return True
    return task.assignee_id is not None and task.assignee_id in managed_user_ids(user)


def can_delete_task(user, task):
    return has_full_access(user) or user.pk in (task.created_by_id, task.task_list.owner_id)


def can_add_to_list(user, task_list):
    return has_full_access(user) or is_list_insider(user, task_list)


def can_manage_list(user, task_list):
    return has_full_access(user) or task_list.owner_id == user.pk


def check_can_assign(actor, assignee):
    """Anyone who can edit may take a task themselves; handing it to someone else needs assign_task."""
    if assignee is None or assignee.pk == actor.pk:
        return
    if not actor.has_perm('tasks.assign_task'):
        raise TaskRuleError('You do not have permission to assign tasks to other people.')
    if not assignee.is_active:
        raise TaskRuleError('Tasks cannot be assigned to an inactive user.')


# --------------------------------------------------------------------------
# Internal helpers
# --------------------------------------------------------------------------

def _log(task, actor, action, field='', old='', new=''):
    TaskActivity.objects.create(
        task=task, actor=actor, action=action, field=field,
        old_value='' if old is None else str(old),
        new_value='' if new is None else str(new),
    )


def _save(instance, actor, **kwargs):
    instance._audit_actor = actor
    instance.save(**kwargs)


def _stakeholder_ids(task):
    ids = set(task.watchers.values_list('user_id', flat=True))
    ids.update(i for i in (task.assignee_id, task.created_by_id) if i)
    return ids


def _end_of_column(task_list_id, status, exclude_pk=None):
    qs = Task.objects.filter(task_list_id=task_list_id, status=status)
    if exclude_pk:
        qs = qs.exclude(pk=exclude_pk)
    top = qs.aggregate(m=Max('position'))['m']
    return (top or 0) + POSITION_STEP


def _respace_column(task_list_id, status):
    tasks = list(Task.objects.filter(task_list_id=task_list_id, status=status).order_by('position', 'created_at'))
    for index, t in enumerate(tasks, start=1):
        t.position = index * POSITION_STEP
    Task.objects.bulk_update(tasks, ['position'])


def _apply_status(task, new_status, actor):
    """Validates a status change and sets its side effects; caller saves."""
    if new_status == task.status:
        return False
    if new_status == Task.Status.DONE and task.subtasks.exclude(status__in=Task.CLOSED_STATUSES).exists():
        raise TaskRuleError('Close or cancel all subtasks before marking this task done.')
    old_status = task.status
    task.status = new_status
    if new_status == Task.Status.DONE:
        task.completed_at = timezone.now()
    elif old_status == Task.Status.DONE:
        task.completed_at = None
    _log(task, actor, TaskActivity.Action.STATUS_CHANGED, 'status', old_status, new_status)
    notify(
        recipients=_stakeholder_ids(task),
        verb=InAppNotification.Verb.TASK_STATUS_CHANGED,
        target=task, actor=actor,
        title=f'{task.reference} moved to {Task.Status(new_status).label}',
        body=task.title,
    )
    return True


def _record_assignment(task, assignee, actor, note=''):
    assignment = TaskAssignment(task=task, assignee=assignee, assigned_by=actor, note=note)
    _save(assignment, actor)
    _log(task, actor, TaskActivity.Action.ASSIGNED, 'assignee', '', assignee.get_full_name() if assignee else '')
    if assignee is not None:
        notify(
            recipients=[assignee],
            verb=InAppNotification.Verb.TASK_ASSIGNED,
            target=task, actor=actor,
            title=f'{actor.get_full_name()} assigned you {task.reference}',
            body=task.title,
        )


# --------------------------------------------------------------------------
# Mutations
# --------------------------------------------------------------------------

def validate_parent(parent, task_list):
    if parent is None:
        return
    if parent.parent_id is not None:
        raise TaskRuleError('Subtasks can only be one level deep.')
    if parent.task_list_id != task_list.pk:
        raise TaskRuleError('A subtask must be in the same list as its parent.')


@transaction.atomic
def create_task(*, actor, data):
    task_list = data['task_list']
    if task_list.is_archived:
        raise TaskRuleError('This list is archived.')
    if not can_add_to_list(actor, task_list):
        raise TaskRuleError('You can only add tasks to lists you own or are a member of.')
    validate_parent(data.get('parent'), task_list)
    assignee = data.get('assignee')
    check_can_assign(actor, assignee)

    status = data.get('status', Task.Status.TODO)
    if status == Task.Status.DONE:
        raise TaskRuleError('A new task cannot start out done.')

    task = Task(**data, created_by=actor)
    task.position = _end_of_column(task_list.pk, task.status)
    _save(task, actor)
    _log(task, actor, TaskActivity.Action.CREATED)
    if assignee is not None:
        _record_assignment(task, assignee, actor)
    return task


@transaction.atomic
def update_task(task, *, actor, data):
    """Applies field changes, logging each one; status and assignee get their own rules."""
    if 'assignee' in data and data['assignee'] != task.assignee:
        check_can_assign(actor, data['assignee'])

    changed = []
    for field in TRACKED_FIELDS + ['content_type', 'object_id']:
        if field in data and data[field] != getattr(task, field):
            old = getattr(task, field)
            setattr(task, field, data[field])
            changed.append(field)
            if field in TRACKED_FIELDS:
                _log(task, actor, TaskActivity.Action.UPDATED, field, old, data[field])

    if 'status' in data and _apply_status(task, data['status'], actor):
        changed += ['status', 'completed_at']

    new_assignee = data.get('assignee', task.assignee)
    assignee_changed = 'assignee' in data and new_assignee != task.assignee
    if assignee_changed:
        task.assignee = new_assignee
        changed.append('assignee')

    if changed:
        if 'start_date' in changed or 'due_date' in changed:
            if task.start_date and task.due_date and task.due_date < task.start_date:
                raise TaskRuleError('Due date cannot be before the start date.')
        _save(task, actor)
    if assignee_changed:
        _record_assignment(task, new_assignee, actor)
    return task


@transaction.atomic
def assign_task(task, *, actor, assignee, note=''):
    check_can_assign(actor, assignee)
    if assignee == task.assignee:
        return task
    task.assignee = assignee
    _save(task, actor, update_fields=['assignee', 'updated_at'])
    _record_assignment(task, assignee, actor, note)
    return task


@transaction.atomic
def move_task(task, *, actor, status=None, task_list=None, before=None, after=None):
    """
    Drops `task` into a (list, status) column between `after` (the card above)
    and `before` (the card below); either may be None for the column's ends.
    Only the moved task's position changes, unless its neighbours are too
    close together, in which case the column is re-spaced first.
    """
    target_list = task_list or task.task_list
    target_status = status or task.status

    if target_list.pk != task.task_list_id:
        if target_list.is_archived:
            raise TaskRuleError('This list is archived.')
        if task.parent_id is not None:
            raise TaskRuleError('Move the parent task instead; subtasks stay with their parent.')
        if not can_add_to_list(actor, target_list):
            raise TaskRuleError('You can only move tasks into lists you own or are a member of.')

    for neighbour in (before, after):
        if neighbour is not None and (
            neighbour.pk == task.pk
            or neighbour.task_list_id != target_list.pk
            or neighbour.status != target_status
        ):
            raise TaskRuleError('Neighbouring tasks must be in the destination column.')

    def compute():
        lo = after.position if after else None
        hi = before.position if before else None
        if lo is None and hi is None:
            return _end_of_column(target_list.pk, target_status, exclude_pk=task.pk), True
        if lo is None:
            return hi - POSITION_STEP, True
        if hi is None:
            return lo + POSITION_STEP, True
        return (lo + hi) / 2, (hi - lo) > MIN_POSITION_GAP

    position, ok = compute()
    if not ok:
        _respace_column(target_list.pk, target_status)
        if after:
            after.refresh_from_db(fields=['position'])
        if before:
            before.refresh_from_db(fields=['position'])
        position, _ = compute()

    if target_list.pk != task.task_list_id:
        _log(task, actor, TaskActivity.Action.MOVED, 'task_list', task.task_list.name, target_list.name)
        task.task_list = target_list
        task.subtasks.update(task_list=target_list)
    _apply_status(task, target_status, actor)
    task.position = position
    _save(task, actor)
    return task


def add_watcher(task, *, actor, user):
    watcher, created = TaskWatcher.objects.get_or_create(task=task, user=user)
    if created:
        _log(task, actor, TaskActivity.Action.WATCHER_ADDED, 'watcher', '', user.get_full_name())
    return created


def remove_watcher(task, *, actor, user):
    watcher = TaskWatcher.objects.filter(task=task, user=user).first()
    if watcher is None:
        return False
    watcher._audit_actor = actor
    watcher.delete()
    _log(task, actor, TaskActivity.Action.WATCHER_REMOVED, 'watcher', user.get_full_name(), '')
    return True


@transaction.atomic
def post_comment(comment, *, actor, mentions):
    """Saves a new comment, notifies mentioned people (adding them as watchers so they can open it) and stakeholders."""
    task = comment.task
    _save(comment, actor)
    mentions = [u for u in mentions if u.is_active]
    comment.mentions.set(mentions)
    for user in mentions:
        add_watcher(task, actor=actor, user=user)
    _log(task, actor, TaskActivity.Action.COMMENTED)

    snippet = comment.body[:200]
    mention_ids = {u.pk for u in mentions}
    notify(
        recipients=mention_ids, verb=InAppNotification.Verb.TASK_MENTIONED, target=task, actor=actor,
        title=f'{actor.get_full_name()} mentioned you on {task.reference}', body=snippet,
    )
    notify(
        recipients=_stakeholder_ids(task) - mention_ids, verb=InAppNotification.Verb.TASK_COMMENTED,
        target=task, actor=actor,
        title=f'{actor.get_full_name()} commented on {task.reference}', body=snippet,
    )
    return comment


def log_checklist_change(item, *, actor, description):
    _log(item.task, actor, TaskActivity.Action.CHECKLIST_UPDATED, 'checklist', '', description)
