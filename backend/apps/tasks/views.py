from django.db.models import Count, Exists, IntegerField, OuterRef, Prefetch, Q, Subquery, Sum, Value
from django.db.models.deletion import ProtectedError
from django.db.models.functions import Coalesce
from django.utils import timezone
from django_filters.rest_framework import DjangoFilterBackend
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.filters import OrderingFilter, SearchFilter
from rest_framework.permissions import BasePermission, IsAuthenticated
from rest_framework.response import Response

from apps.accounts.models import User
from apps.accounts.permissions import RoleBasedModelPermissions
from apps.accounts.serializers import UserSummarySerializer

from . import services
from .filters import ChecklistItemFilter, TaskCommentFilter, TaskFilter, TaskListFilter
from .models import ChecklistItem, Task, TaskComment, TaskList, TaskWatcher
from .serializers import (
    ChecklistItemSerializer, TaskActivitySerializer, TaskAssignmentSerializer,
    TaskAssignSerializer, TaskCommentSerializer, TaskDetailSerializer, TaskListSerializer, TaskMoveSerializer,
    TaskSerializer, WatcherSerializer,
)


def _rule_error(exc):
    return ValidationError({'detail': str(exc)})


def _count(queryset, field='pk'):
    """A correlated COUNT subquery, so several counts don't multiply each other's joins."""
    return Coalesce(
        Subquery(
            queryset.order_by().values(field).annotate(c=Count('pk')).values('c')[:1],
            output_field=IntegerField(),
        ),
        Value(0),
    )


def _requires(codename):
    class _Perm(BasePermission):
        def has_permission(self, request, view):
            return request.user.has_perm(codename)
    return _Perm


# --------------------------------------------------------------------------
# Task lists
# --------------------------------------------------------------------------

class TaskListViewSet(viewsets.ModelViewSet):
    serializer_class = TaskListSerializer
    permission_classes = [IsAuthenticated, RoleBasedModelPermissions]
    filter_backends = [DjangoFilterBackend, SearchFilter, OrderingFilter]
    filterset_class = TaskListFilter
    search_fields = ['name', 'description']
    ordering_fields = ['name', 'created_at']

    def get_queryset(self):
        open_tasks = Task.objects.filter(task_list=OuterRef('pk')).exclude(status__in=Task.CLOSED_STATUSES)
        return services.visible_task_lists(self.request.user).select_related(
            'owner', 'project', 'department',
        ).prefetch_related('members').annotate(open_task_count=_count(open_tasks, 'task_list'))

    def perform_update(self, serializer):
        if not services.can_manage_list(self.request.user, serializer.instance):
            raise PermissionDenied('Only the list owner can change this list.')
        serializer.save()

    def perform_destroy(self, instance):
        if not services.can_manage_list(self.request.user, instance):
            raise PermissionDenied('Only the list owner can delete this list.')
        try:
            instance._audit_actor = self.request.user
            instance.delete()
        except ProtectedError:
            raise ValidationError({'detail': 'This list still has tasks. Archive it instead.'})


# --------------------------------------------------------------------------
# Tasks
# --------------------------------------------------------------------------

class TaskViewSet(viewsets.ModelViewSet):
    permission_classes = [IsAuthenticated, RoleBasedModelPermissions]
    filter_backends = [DjangoFilterBackend, SearchFilter, OrderingFilter]
    filterset_class = TaskFilter
    search_fields = ['reference', 'title', 'description']
    ordering_fields = ['position', 'due_date', 'priority', 'created_at', 'updated_at', 'status']
    ordering = ['position']

    def get_permissions(self):
        # Detail POST actions would otherwise map to add_task.
        if self.action in ('move', 'assign'):
            return [IsAuthenticated(), _requires('tasks.change_task')()]
        if self.action in ('watchers', 'activity', 'assignments', 'workload', 'people'):
            return [IsAuthenticated(), _requires('tasks.view_task')()]
        return super().get_permissions()

    def get_serializer_class(self):
        return TaskDetailSerializer if self.action == 'retrieve' else TaskSerializer

    def get_queryset(self):
        user = self.request.user
        subtasks = Task.objects.filter(parent=OuterRef('pk'))
        checklist = ChecklistItem.objects.filter(task=OuterRef('pk'))
        queryset = services.visible_tasks(user).select_related(
            'task_list', 'assignee', 'created_by', 'content_type',
        ).prefetch_related('related_object').annotate(
            subtask_count=_count(subtasks, 'parent'),
            subtask_done_count=_count(subtasks.filter(status=Task.Status.DONE), 'parent'),
            checklist_total=_count(checklist, 'task'),
            checklist_done=_count(checklist.filter(is_done=True), 'task'),
            comment_count=_count(TaskComment.objects.filter(task=OuterRef('pk')), 'task'),
            is_watching=Exists(TaskWatcher.objects.filter(task=OuterRef('pk'), user=user)),
        )
        if self.action == 'retrieve':
            queryset = queryset.prefetch_related(
                'checklist_items__completed_by',
                Prefetch('watchers', queryset=TaskWatcher.objects.select_related('user')),
            )
        return queryset

    def _fresh(self, task):
        return self.get_queryset().get(pk=task.pk)

    def _check_edit(self, task):
        if not services.can_edit_task(self.request.user, task):
            raise PermissionDenied('You cannot edit this task.')

    def perform_update(self, serializer):
        self._check_edit(serializer.instance)
        serializer.save()

    def update(self, request, *args, **kwargs):
        response = super().update(request, *args, **kwargs)
        response.data = TaskSerializer(self._fresh(self.get_object()), context=self.get_serializer_context()).data
        return response

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        task = serializer.save()
        data = TaskSerializer(self._fresh(task), context=self.get_serializer_context()).data
        return Response(data, status=status.HTTP_201_CREATED)

    def perform_destroy(self, instance):
        if not services.can_delete_task(self.request.user, instance):
            raise PermissionDenied('Only the creator or the list owner can delete this task.')
        instance._audit_actor = self.request.user
        instance.delete()

    @action(detail=True, methods=['post'])
    def move(self, request, pk=None):
        task = self.get_object()
        self._check_edit(task)
        serializer = TaskMoveSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            services.move_task(task, actor=request.user, **serializer.validated_data)
        except services.TaskRuleError as exc:
            raise _rule_error(exc)
        return Response(TaskSerializer(self._fresh(task), context=self.get_serializer_context()).data)

    @action(detail=True, methods=['post'])
    def assign(self, request, pk=None):
        task = self.get_object()
        self._check_edit(task)
        serializer = TaskAssignSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            services.assign_task(task, actor=request.user, **serializer.validated_data)
        except services.TaskRuleError as exc:
            raise _rule_error(exc)
        return Response(TaskSerializer(self._fresh(task), context=self.get_serializer_context()).data)

    @action(detail=True, methods=['post', 'delete'])
    def watchers(self, request, pk=None):
        """Watch/unwatch yourself (view access is enough); adding or removing someone else needs edit access."""
        task = self.get_object()
        serializer = WatcherSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.validated_data.get('user') or request.user
        if user != request.user:
            self._check_edit(task)
        if request.method == 'POST':
            services.add_watcher(task, actor=request.user, user=user)
        else:
            services.remove_watcher(task, actor=request.user, user=user)
        return Response(TaskDetailSerializer(
            self.get_queryset().prefetch_related(
                'checklist_items__completed_by',
                Prefetch('watchers', queryset=TaskWatcher.objects.select_related('user')),
            ).get(pk=task.pk),
            context=self.get_serializer_context(),
        ).data)

    @action(detail=True, methods=['get'])
    def activity(self, request, pk=None):
        task = self.get_object()
        queryset = task.activities.select_related('actor')
        page = self.paginate_queryset(queryset)
        return self.get_paginated_response(TaskActivitySerializer(page, many=True).data)

    @action(detail=True, methods=['get'])
    def assignments(self, request, pk=None):
        task = self.get_object()
        queryset = task.assignments.select_related('assignee', 'assigned_by')
        page = self.paginate_queryset(queryset)
        return self.get_paginated_response(TaskAssignmentSerializer(page, many=True).data)

    @action(detail=False, methods=['get'])
    def people(self, request):
        """
        Active staff to pick as assignee, watcher or @mention — name and email
        only. Exists so task pickers work for roles without accounts.view_user.
        """
        queryset = User.objects.filter(is_active=True).exclude(role__name='Customer').order_by('first_name', 'email')
        search = request.query_params.get('search', '').strip()
        if search:
            queryset = queryset.filter(
                Q(email__icontains=search) | Q(first_name__icontains=search) | Q(last_name__icontains=search)
            )
        page = self.paginate_queryset(queryset)
        return self.get_paginated_response(UserSummarySerializer(page, many=True).data)

    @action(detail=False, methods=['get'])
    def workload(self, request):
        """Open work per assignee across the tasks the caller can see (honours the list filters)."""
        today = timezone.localdate()
        queryset = self.filter_queryset(services.visible_tasks(request.user)).exclude(
            status__in=Task.CLOSED_STATUSES,
        ).filter(assignee__isnull=False)
        rows = queryset.order_by().values(
            'assignee', 'assignee__email', 'assignee__first_name', 'assignee__last_name',
        ).annotate(
            open_count=Count('pk'),
            overdue_count=Count('pk', filter=Q(due_date__lt=today)),
            in_progress_count=Count('pk', filter=Q(status=Task.Status.IN_PROGRESS)),
            estimated_hours=Sum('estimated_hours'),
        ).order_by('-open_count')
        return Response([
            {
                'assignee': row['assignee'],
                'email': row['assignee__email'],
                'full_name': f"{row['assignee__first_name']} {row['assignee__last_name']}".strip()
                or row['assignee__email'],
                'open_count': row['open_count'],
                'overdue_count': row['overdue_count'],
                'in_progress_count': row['in_progress_count'],
                'estimated_hours': row['estimated_hours'],
            }
            for row in rows
        ])


# --------------------------------------------------------------------------
# Checklist items & comments
# --------------------------------------------------------------------------

class ChecklistItemViewSet(viewsets.ModelViewSet):
    serializer_class = ChecklistItemSerializer
    permission_classes = [IsAuthenticated, RoleBasedModelPermissions]
    filter_backends = [DjangoFilterBackend, OrderingFilter]
    filterset_class = ChecklistItemFilter
    ordering_fields = ['position', 'created_at']

    def get_queryset(self):
        visible = services.visible_tasks(self.request.user).values('pk')
        return ChecklistItem.objects.filter(task__in=visible).select_related('completed_by', 'task__task_list')

    def _check_edit(self, task):
        if not services.can_edit_task(self.request.user, task):
            raise PermissionDenied('You cannot edit this task.')

    def perform_create(self, serializer):
        task = serializer.validated_data['task']
        self._check_edit(task)
        item = ChecklistItem(**serializer.validated_data)
        if item.is_done:
            item.completed_by, item.completed_at = self.request.user, timezone.now()
        item._audit_actor = self.request.user
        item.save()
        serializer.instance = item
        services.log_checklist_change(item, actor=self.request.user, description=f'Added "{item.text}"')

    def perform_update(self, serializer):
        item = serializer.instance
        self._check_edit(item.task)
        was_done = item.is_done
        for field, value in serializer.validated_data.items():
            setattr(item, field, value)
        if item.is_done and not was_done:
            item.completed_by, item.completed_at = self.request.user, timezone.now()
            services.log_checklist_change(item, actor=self.request.user, description=f'Checked "{item.text}"')
        elif was_done and not item.is_done:
            item.completed_by, item.completed_at = None, None
            services.log_checklist_change(item, actor=self.request.user, description=f'Unchecked "{item.text}"')
        item._audit_actor = self.request.user
        item.save()

    def perform_destroy(self, instance):
        self._check_edit(instance.task)
        services.log_checklist_change(instance, actor=self.request.user, description=f'Removed "{instance.text}"')
        instance._audit_actor = self.request.user
        instance.delete()


class TaskCommentViewSet(viewsets.ModelViewSet):
    serializer_class = TaskCommentSerializer
    permission_classes = [IsAuthenticated, RoleBasedModelPermissions]
    filter_backends = [DjangoFilterBackend, OrderingFilter]
    filterset_class = TaskCommentFilter
    ordering_fields = ['created_at']

    def get_queryset(self):
        visible = services.visible_tasks(self.request.user).values('pk')
        return TaskComment.objects.filter(task__in=visible).select_related('author').prefetch_related('mentions')

    def perform_create(self, serializer):
        task = serializer.validated_data['task']
        if not services.visible_tasks(self.request.user).filter(pk=task.pk).exists():
            raise PermissionDenied('You cannot comment on this task.')
        serializer.save()

    def perform_update(self, serializer):
        if serializer.instance.author_id != self.request.user.pk:
            raise PermissionDenied('You can only edit your own comments.')
        comment = serializer.instance
        comment.body = serializer.validated_data.get('body', comment.body)
        comment.edited_at = timezone.now()
        comment._audit_actor = self.request.user
        comment.save()

    def perform_destroy(self, instance):
        if instance.author_id != self.request.user.pk and not services.has_full_access(self.request.user):
            raise PermissionDenied('You can only delete your own comments.')
        instance._audit_actor = self.request.user
        instance.delete()
