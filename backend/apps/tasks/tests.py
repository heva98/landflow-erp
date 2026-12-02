import datetime
from decimal import Decimal

import pytest
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient

from apps.accounts.models import Role, User
from apps.core.models import AuditLog
from apps.hr.models import Department, Employee
from apps.notifications.models import InAppNotification
from apps.projects.models import Project

from . import services
from .models import ChecklistItem, Task, TaskActivity, TaskAssignment, TaskComment, TaskList, TaskWatcher
from .tasks import send_task_due_soon_reminders, send_task_overdue_alerts

TODAY = timezone.localdate()


# --------------------------------------------------------------------------
# Fixtures
# --------------------------------------------------------------------------

@pytest.fixture
def api_client():
    return APIClient()


def _user(email, role_name, first_name=''):
    return User.objects.create_user(
        email=email, password='s3cure-pass', first_name=first_name, role=Role.objects.get(name=role_name),
    )


@pytest.fixture
def manager(db):
    return _user('manager@landflow.co.tz', 'Sales Manager', 'Neema')


@pytest.fixture
def agent(db):
    return _user('agent@landflow.co.tz', 'Sales Agent', 'Juma')


@pytest.fixture
def surveyor(db):
    return _user('surveyor@landflow.co.tz', 'Surveyor', 'Baraka')


@pytest.fixture
def outsider(db):
    return _user('legal@landflow.co.tz', 'Legal Officer', 'Asha')


@pytest.fixture
def auditor(db):
    return _user('auditor@landflow.co.tz', 'Auditor')


@pytest.fixture
def customer(db):
    return _user('customer@example.com', 'Customer')


@pytest.fixture
def board(db, manager, agent):
    task_list = TaskList.objects.create(name='Buyuni Phase II — Sales', owner=manager)
    task_list.members.add(agent)
    return task_list


def _task(board, **kwargs):
    kwargs.setdefault('title', 'Call back Juma Hassan')
    return Task.objects.create(task_list=board, position=Task.objects.filter(task_list=board).count() * 1024, **kwargs)


def _as(client, user):
    client.force_authenticate(user=user)
    return client


# --------------------------------------------------------------------------
# Models
# --------------------------------------------------------------------------

@pytest.mark.django_db
def test_task_defaults_and_overdue(board):
    task = _task(board, due_date=TODAY - datetime.timedelta(days=1))
    assert task.reference.startswith('TSK-')
    assert task.status == Task.Status.TODO
    assert task.priority == Task.Priority.NORMAL
    assert task.is_overdue
    task.status = Task.Status.DONE
    assert not task.is_overdue


@pytest.mark.django_db
def test_assignment_and_activity_are_immutable(board, agent):
    task = _task(board)
    assignment = TaskAssignment.objects.create(task=task, assignee=agent)
    activity = TaskActivity.objects.create(task=task, action=TaskActivity.Action.CREATED)
    with pytest.raises(ValueError):
        assignment.note = 'x'
        assignment.save()
    with pytest.raises(ValueError):
        activity.delete()


# --------------------------------------------------------------------------
# Authentication & role permissions
# --------------------------------------------------------------------------

@pytest.mark.django_db
def test_list_requires_authentication(api_client):
    assert api_client.get(reverse('task-list')).status_code == status.HTTP_401_UNAUTHORIZED


@pytest.mark.django_db
def test_customer_role_gets_403(api_client, customer):
    assert _as(api_client, customer).get(reverse('task-list')).status_code == status.HTTP_403_FORBIDDEN


@pytest.mark.django_db
def test_manager_creates_list_and_becomes_owner(api_client, manager, agent):
    response = _as(api_client, manager).post(
        reverse('tasklist-list'), {'name': 'Legal — Q1', 'members': [str(agent.id)]}, format='json',
    )
    assert response.status_code == status.HTTP_201_CREATED
    task_list = TaskList.objects.get(id=response.data['id'])
    assert task_list.owner == manager
    assert list(task_list.members.all()) == [agent]


@pytest.mark.django_db
def test_staff_cannot_create_list(api_client, agent):
    response = _as(api_client, agent).post(reverse('tasklist-list'), {'name': 'Mine'}, format='json')
    assert response.status_code == status.HTTP_403_FORBIDDEN


@pytest.mark.django_db
def test_auditor_sees_everything_but_cannot_create(api_client, auditor, board):
    _task(board)
    client = _as(api_client, auditor)
    assert client.get(reverse('task-list')).data['count'] == 1
    response = client.post(reverse('task-list'), {'task_list': str(board.id), 'title': 'x'}, format='json')
    assert response.status_code == status.HTTP_403_FORBIDDEN


# --------------------------------------------------------------------------
# Creating & assigning
# --------------------------------------------------------------------------

@pytest.mark.django_db
def test_member_creates_task_at_end_of_column(api_client, agent, board):
    _task(board)
    response = _as(api_client, agent).post(
        reverse('task-list'), {'task_list': str(board.id), 'title': 'Prepare site visit list'}, format='json',
    )
    assert response.status_code == status.HTTP_201_CREATED
    task = Task.objects.get(id=response.data['id'])
    assert task.created_by == agent
    assert task.position > 0
    assert task.activities.filter(action=TaskActivity.Action.CREATED).exists()
    # The audit log now records who did it.
    assert AuditLog.objects.filter(object_id=str(task.id), actor=agent).exists()


@pytest.mark.django_db
def test_non_member_cannot_add_to_list(api_client, outsider, board):
    response = _as(api_client, outsider).post(
        reverse('task-list'), {'task_list': str(board.id), 'title': 'Sneaky'}, format='json',
    )
    assert response.status_code == status.HTTP_400_BAD_REQUEST


@pytest.mark.django_db
def test_due_date_before_start_date_rejected(api_client, agent, board):
    response = _as(api_client, agent).post(reverse('task-list'), {
        'task_list': str(board.id), 'title': 'x', 'start_date': '2026-12-10', 'due_date': '2026-12-01',
    }, format='json')
    assert response.status_code == status.HTTP_400_BAD_REQUEST
    assert 'due_date' in response.data


@pytest.mark.django_db
def test_staff_can_self_assign_but_not_assign_others(api_client, agent, surveyor, board):
    client = _as(api_client, agent)
    own = client.post(reverse('task-list'), {
        'task_list': str(board.id), 'title': 'Mine', 'assignee': str(agent.id),
    }, format='json')
    assert own.status_code == status.HTTP_201_CREATED

    other = client.post(reverse('task-list'), {
        'task_list': str(board.id), 'title': 'Theirs', 'assignee': str(surveyor.id),
    }, format='json')
    assert other.status_code == status.HTTP_400_BAD_REQUEST


@pytest.mark.django_db
def test_manager_assigns_records_history_and_notifies(api_client, manager, agent, board):
    task = _task(board, created_by=manager)
    response = _as(api_client, manager).post(
        reverse('task-assign', args=[task.id]), {'assignee': str(agent.id), 'note': 'Urgent client'}, format='json',
    )
    assert response.status_code == status.HTTP_200_OK
    assert response.data['assignee'] == agent.id
    assignment = task.assignments.get()
    assert (assignment.assignee, assignment.assigned_by, assignment.note) == (agent, manager, 'Urgent client')
    note = InAppNotification.objects.get(recipient=agent)
    assert note.verb == InAppNotification.Verb.TASK_ASSIGNED
    assert note.actor == manager
    # Nobody is notified about their own action.
    assert not InAppNotification.objects.filter(recipient=manager).exists()


@pytest.mark.django_db
def test_reassigning_via_patch_also_records_history(api_client, manager, agent, surveyor, board):
    task = _task(board, assignee=agent)
    response = _as(api_client, manager).patch(
        reverse('task-detail', args=[task.id]), {'assignee': str(surveyor.id)}, format='json',
    )
    assert response.status_code == status.HTTP_200_OK
    assert task.assignments.get().assignee == surveyor


# --------------------------------------------------------------------------
# Visibility
# --------------------------------------------------------------------------

@pytest.mark.django_db
def test_staff_only_see_their_tasks(api_client, agent, outsider, board, manager):
    visible = _task(board)
    hidden_list = TaskList.objects.create(name='Legal', owner=manager)
    hidden = _task(hidden_list)
    client = _as(api_client, outsider)
    assert client.get(reverse('task-list')).data['count'] == 0
    assert client.get(reverse('task-detail', args=[hidden.id])).status_code == status.HTTP_404_NOT_FOUND

    # A member sees the board's tasks; being a watcher makes one visible too.
    assert _as(api_client, agent).get(reverse('task-list')).data['count'] == 1
    TaskWatcher.objects.create(task=hidden, user=outsider)
    ids = {row['id'] for row in _as(api_client, outsider).get(reverse('task-list')).data['results']}
    assert ids == {str(hidden.id)}
    assert str(visible.id) not in ids


@pytest.mark.django_db
def test_manager_sees_reports_tasks_down_the_chain(api_client, manager, agent, surveyor):
    boss = Employee.objects.create(full_name='Neema', user=manager)
    middle = Employee.objects.create(full_name='Juma', user=agent, manager=boss)
    Employee.objects.create(full_name='Baraka', user=surveyor, manager=middle)
    other_owner = _user('owner@landflow.co.tz', 'Managing Director')
    private = TaskList.objects.create(name='Private', owner=other_owner)
    _task(private, assignee=surveyor)

    assert _as(api_client, manager).get(reverse('task-list')).data['count'] == 1
    assert services.managed_user_ids(manager) == {agent.id, surveyor.id}


@pytest.mark.django_db
def test_department_manager_sees_department_tasks(manager, agent):
    boss = Employee.objects.create(full_name='Neema', user=manager)
    dept = Department.objects.create(name='Sales', manager=boss)
    Employee.objects.create(full_name='Juma', user=agent, department=dept)
    assert services.managed_user_ids(manager) == {agent.id}


@pytest.mark.django_db
def test_subtasks_of_visible_tasks_are_visible(api_client, outsider, board):
    parent = _task(board, assignee=outsider)
    _task(board, parent=parent, title='Subtask')
    assert _as(api_client, outsider).get(reverse('task-list')).data['count'] == 2


# --------------------------------------------------------------------------
# Editing, status & structure
# --------------------------------------------------------------------------

@pytest.mark.django_db
def test_watcher_can_view_but_not_edit(api_client, outsider, board):
    task = _task(board)
    TaskWatcher.objects.create(task=task, user=outsider)
    client = _as(api_client, outsider)
    assert client.get(reverse('task-detail', args=[task.id])).status_code == status.HTTP_200_OK
    response = client.patch(reverse('task-detail', args=[task.id]), {'title': 'Hijacked'}, format='json')
    assert response.status_code == status.HTTP_403_FORBIDDEN


@pytest.mark.django_db
def test_status_change_sets_completed_at_logs_and_notifies(api_client, agent, manager, board):
    task = _task(board, assignee=agent, created_by=manager)
    client = _as(api_client, agent)
    response = client.patch(reverse('task-detail', args=[task.id]), {'status': 'done'}, format='json')
    assert response.status_code == status.HTTP_200_OK
    task.refresh_from_db()
    assert task.completed_at is not None
    activity = task.activities.get(action=TaskActivity.Action.STATUS_CHANGED)
    assert (activity.old_value, activity.new_value, activity.actor) == ('todo', 'done', agent)
    assert InAppNotification.objects.filter(recipient=manager, verb=InAppNotification.Verb.TASK_STATUS_CHANGED).exists()

    client.patch(reverse('task-detail', args=[task.id]), {'status': 'in_progress'}, format='json')
    task.refresh_from_db()
    assert task.completed_at is None


@pytest.mark.django_db
def test_field_changes_are_logged(api_client, agent, board):
    task = _task(board, assignee=agent)
    _as(api_client, agent).patch(
        reverse('task-detail', args=[task.id]), {'priority': 'urgent', 'estimated_hours': '2.50'}, format='json',
    )
    fields = set(task.activities.filter(action=TaskActivity.Action.UPDATED).values_list('field', flat=True))
    assert fields == {'priority', 'estimated_hours'}


@pytest.mark.django_db
def test_cannot_close_with_open_subtasks(api_client, agent, board):
    parent = _task(board, assignee=agent)
    _task(board, parent=parent, title='Open subtask')
    response = _as(api_client, agent).patch(
        reverse('task-detail', args=[parent.id]), {'status': 'done'}, format='json',
    )
    assert response.status_code == status.HTTP_400_BAD_REQUEST
    parent.refresh_from_db()
    assert parent.status == Task.Status.TODO


@pytest.mark.django_db
def test_subtasks_are_one_level_deep(api_client, agent, board):
    parent = _task(board)
    child = _task(board, parent=parent)
    response = _as(api_client, agent).post(reverse('task-list'), {
        'task_list': str(board.id), 'parent': str(child.id), 'title': 'Grandchild',
    }, format='json')
    assert response.status_code == status.HTTP_400_BAD_REQUEST


@pytest.mark.django_db
def test_task_list_cannot_be_changed_by_patch(api_client, manager, board):
    other = TaskList.objects.create(name='Other', owner=manager)
    task = _task(board)
    response = _as(api_client, manager).patch(
        reverse('task-detail', args=[task.id]), {'task_list': str(other.id)}, format='json',
    )
    assert response.status_code == status.HTTP_400_BAD_REQUEST


@pytest.mark.django_db
def test_only_creator_or_owner_deletes(api_client, manager, board):
    creator = _user('creator@landflow.co.tz', 'Finance Manager')
    board.members.add(creator)
    task = _task(board, created_by=creator)
    stranger = _user('stranger@landflow.co.tz', 'Site Manager')
    TaskWatcher.objects.create(task=task, user=stranger)
    assert _as(api_client, stranger).delete(reverse('task-detail', args=[task.id])).status_code == 403
    assert _as(api_client, manager).delete(reverse('task-detail', args=[task.id])).status_code == 204


# --------------------------------------------------------------------------
# Board moves
# --------------------------------------------------------------------------

@pytest.mark.django_db
def test_move_between_neighbours_takes_midpoint(api_client, agent, board):
    a = _task(board, title='A')       # position 0
    b = _task(board, title='B')       # 1024
    c = _task(board, title='C')       # 2048
    response = _as(api_client, agent).post(
        reverse('task-move', args=[c.id]), {'after': str(a.id), 'before': str(b.id)}, format='json',
    )
    assert response.status_code == status.HTTP_200_OK
    c.refresh_from_db()
    assert c.position == 512
    ordered = list(Task.objects.filter(task_list=board).order_by('position').values_list('title', flat=True))
    assert ordered == ['A', 'C', 'B']


@pytest.mark.django_db
def test_move_to_another_column_changes_status(api_client, agent, board):
    task = _task(board)
    response = _as(api_client, agent).post(
        reverse('task-move', args=[task.id]), {'status': 'in_progress'}, format='json',
    )
    assert response.data['status'] == 'in_progress'
    assert task.activities.filter(action=TaskActivity.Action.STATUS_CHANGED).exists()


@pytest.mark.django_db
def test_move_respaces_column_when_gap_is_exhausted(agent, board):
    a = _task(board, title='A')
    b = _task(board, title='B')
    Task.objects.filter(pk=b.pk).update(position=a.position + 1e-9)
    b.refresh_from_db()
    c = _task(board, title='C')
    services.move_task(c, actor=agent, after=a, before=b)
    ordered = list(Task.objects.filter(task_list=board).order_by('position').values_list('title', flat=True))
    assert ordered == ['A', 'C', 'B']


@pytest.mark.django_db
def test_move_rejects_neighbour_from_other_column(api_client, agent, board):
    a = _task(board, status=Task.Status.IN_PROGRESS)
    b = _task(board)
    response = _as(api_client, agent).post(
        reverse('task-move', args=[b.id]), {'after': str(a.id)}, format='json',
    )
    assert response.status_code == status.HTTP_400_BAD_REQUEST


@pytest.mark.django_db
def test_move_to_another_list_brings_subtasks(api_client, manager, board):
    target = TaskList.objects.create(name='Next phase', owner=manager)
    parent = _task(board)
    child = _task(board, parent=parent)
    response = _as(api_client, manager).post(
        reverse('task-move', args=[parent.id]), {'task_list': str(target.id)}, format='json',
    )
    assert response.status_code == status.HTTP_200_OK
    child.refresh_from_db()
    assert child.task_list == target


# --------------------------------------------------------------------------
# Filters & linking
# --------------------------------------------------------------------------

@pytest.mark.django_db
def test_filters_my_tasks_and_overdue(api_client, agent, board):
    _task(board, assignee=agent, due_date=TODAY - datetime.timedelta(days=2))
    _task(board, assignee=agent, due_date=TODAY + datetime.timedelta(days=2))
    _task(board)
    client = _as(api_client, agent)
    assert client.get(reverse('task-list'), {'assignee': 'me'}).data['count'] == 2
    assert client.get(reverse('task-list'), {'assignee': 'me', 'overdue': 'true'}).data['count'] == 1
    assert client.get(reverse('task-list'), {'assignee': 'none'}).data['count'] == 1


@pytest.mark.django_db
def test_link_task_to_record_and_filter_by_it(api_client, agent, board):
    project = Project.objects.create(name='Buyuni Phase II', location='Buyuni', total_area_sqm=Decimal('5000.00'))
    client = _as(api_client, agent)
    response = client.post(reverse('task-list'), {
        'task_list': str(board.id), 'title': 'Check boundaries',
        'related_type': 'projects.project', 'related_id': str(project.id),
    }, format='json')
    assert response.status_code == status.HTTP_201_CREATED
    assert response.data['related'] == {'type': 'projects.project', 'id': str(project.id), 'label': str(project)}
    found = client.get(reverse('task-list'), {'related_type': 'projects.project', 'related_id': str(project.id)})
    assert found.data['count'] == 1


@pytest.mark.django_db
def test_cannot_link_record_types_you_cannot_view(api_client, agent, board):
    employee = Employee.objects.create(full_name='Somebody')
    response = _as(api_client, agent).post(reverse('task-list'), {
        'task_list': str(board.id), 'title': 'x', 'related_type': 'hr.employee', 'related_id': str(employee.id),
    }, format='json')
    assert response.status_code == status.HTTP_400_BAD_REQUEST


@pytest.mark.django_db
def test_list_annotations(api_client, agent, board):
    task = _task(board, assignee=agent)
    _task(board, parent=task, status=Task.Status.DONE)
    _task(board, parent=task)
    ChecklistItem.objects.create(task=task, text='a', is_done=True)
    ChecklistItem.objects.create(task=task, text='b')
    TaskComment.objects.create(task=task, author=agent, body='hi')
    row = _as(api_client, agent).get(reverse('task-detail', args=[task.id])).data
    assert (row['subtask_count'], row['subtask_done_count']) == (2, 1)
    assert (row['checklist_total'], row['checklist_done'], row['comment_count']) == (2, 1, 1)
    assert len(row['checklist_items']) == 2


# --------------------------------------------------------------------------
# Watchers, comments, checklist
# --------------------------------------------------------------------------

@pytest.mark.django_db
def test_watch_self_needs_only_view_but_adding_others_needs_edit(api_client, outsider, surveyor, board):
    task = _task(board, assignee=outsider)
    client = _as(api_client, outsider)
    assert client.post(reverse('task-watchers', args=[task.id]), {}, format='json').status_code == 200
    assert task.watchers.filter(user=outsider).exists()

    watcher_only = _user('w@landflow.co.tz', 'Cashier')
    TaskWatcher.objects.create(task=task, user=watcher_only)
    response = _as(api_client, watcher_only).post(
        reverse('task-watchers', args=[task.id]), {'user': str(surveyor.id)}, format='json',
    )
    assert response.status_code == status.HTTP_403_FORBIDDEN


@pytest.mark.django_db
def test_comment_mentions_notify_and_add_watchers(api_client, agent, manager, surveyor, board):
    task = _task(board, assignee=agent, created_by=manager)
    response = _as(api_client, agent).post(reverse('taskcomment-list'), {
        'task': str(task.id), 'body': '@Baraka please confirm beacons', 'mentions': [str(surveyor.id)],
    }, format='json')
    assert response.status_code == status.HTTP_201_CREATED
    assert task.watchers.filter(user=surveyor).exists()
    assert InAppNotification.objects.get(recipient=surveyor).verb == InAppNotification.Verb.TASK_MENTIONED
    assert InAppNotification.objects.get(recipient=manager).verb == InAppNotification.Verb.TASK_COMMENTED
    assert not InAppNotification.objects.filter(recipient=agent).exists()


@pytest.mark.django_db
def test_cannot_comment_on_invisible_task(api_client, outsider, board):
    task = _task(board)
    response = _as(api_client, outsider).post(
        reverse('taskcomment-list'), {'task': str(task.id), 'body': 'hi'}, format='json',
    )
    assert response.status_code == status.HTTP_403_FORBIDDEN


@pytest.mark.django_db
def test_only_author_edits_comment(api_client, agent, manager, board):
    task = _task(board)
    comment = TaskComment.objects.create(task=task, author=agent, body='original')
    url = reverse('taskcomment-detail', args=[comment.id])
    assert _as(api_client, manager).patch(url, {'body': 'changed'}, format='json').status_code == 403
    assert _as(api_client, agent).patch(url, {'body': 'fixed'}, format='json').status_code == 200
    comment.refresh_from_db()
    assert comment.body == 'fixed' and comment.edited_at is not None


@pytest.mark.django_db
def test_checklist_toggle_records_who_and_logs(api_client, agent, board):
    task = _task(board, assignee=agent)
    item = ChecklistItem.objects.create(task=task, text='Collect title deed copy')
    response = _as(api_client, agent).patch(
        reverse('checklistitem-detail', args=[item.id]), {'is_done': True}, format='json',
    )
    assert response.status_code == status.HTTP_200_OK
    item.refresh_from_db()
    assert item.completed_by == agent and item.completed_at is not None
    assert task.activities.filter(action=TaskActivity.Action.CHECKLIST_UPDATED).exists()


@pytest.mark.django_db
def test_checklist_requires_edit_access(api_client, outsider, board):
    task = _task(board)
    TaskWatcher.objects.create(task=task, user=outsider)
    response = _as(api_client, outsider).post(
        reverse('checklistitem-list'), {'task': str(task.id), 'text': 'x'}, format='json',
    )
    assert response.status_code == status.HTTP_403_FORBIDDEN


# --------------------------------------------------------------------------
# Lists & workload
# --------------------------------------------------------------------------

@pytest.mark.django_db
def test_list_with_tasks_cannot_be_deleted(api_client, manager, board):
    _task(board)
    response = _as(api_client, manager).delete(reverse('tasklist-detail', args=[board.id]))
    assert response.status_code == status.HTTP_400_BAD_REQUEST


@pytest.mark.django_db
def test_only_owner_changes_list(api_client, board):
    other_manager = _user('m2@landflow.co.tz', 'Finance Manager')
    board.members.add(other_manager)
    response = _as(api_client, other_manager).patch(
        reverse('tasklist-detail', args=[board.id]), {'name': 'Renamed'}, format='json',
    )
    assert response.status_code == status.HTTP_403_FORBIDDEN


@pytest.mark.django_db
def test_task_list_open_count(api_client, agent, board):
    _task(board)
    _task(board, status=Task.Status.DONE)
    row = _as(api_client, agent).get(reverse('tasklist-list')).data['results'][0]
    assert row['open_task_count'] == 1


@pytest.mark.django_db
def test_workload(api_client, manager, agent, board):
    _task(board, assignee=agent, due_date=TODAY - datetime.timedelta(days=1), estimated_hours=Decimal('3'))
    _task(board, assignee=agent, status=Task.Status.IN_PROGRESS, estimated_hours=Decimal('2'))
    _task(board, assignee=agent, status=Task.Status.DONE)
    rows = _as(api_client, manager).get(reverse('task-workload')).data
    assert len(rows) == 1
    row = rows[0]
    assert (row['open_count'], row['overdue_count'], row['in_progress_count']) == (2, 1, 1)
    assert row['estimated_hours'] == Decimal('5')


# --------------------------------------------------------------------------
# Scheduled reminders
# --------------------------------------------------------------------------

@pytest.mark.django_db
def test_due_soon_reminder_sent_once(board, agent):
    _task(board, assignee=agent, due_date=TODAY + datetime.timedelta(days=1))
    _task(board, assignee=agent, due_date=TODAY + datetime.timedelta(days=5))
    assert send_task_due_soon_reminders() == 1
    assert send_task_due_soon_reminders() == 0


@pytest.mark.django_db
def test_overdue_alert_sent_once_and_skips_closed(board, agent):
    _task(board, assignee=agent, due_date=TODAY - datetime.timedelta(days=3))
    _task(board, assignee=agent, due_date=TODAY - datetime.timedelta(days=3), status=Task.Status.DONE)
    assert send_task_overdue_alerts() == 1
    assert send_task_overdue_alerts() == 0


@pytest.mark.django_db
def test_people_picker_lists_active_staff_only(api_client, agent, manager, customer):
    inactive = _user('gone@landflow.co.tz', 'Surveyor')
    inactive.is_active = False
    inactive.save()
    response = _as(api_client, agent).get(reverse('task-people'))
    assert response.status_code == status.HTTP_200_OK
    emails = {row['email'] for row in response.data['results']}
    assert emails == {agent.email, manager.email}
    assert set(response.data['results'][0]) == {'id', 'email', 'full_name'}
    searched = _as(api_client, agent).get(reverse('task-people'), {'search': 'Neema'})
    assert [row['email'] for row in searched.data['results']] == [manager.email]
