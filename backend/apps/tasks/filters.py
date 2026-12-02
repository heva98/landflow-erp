import django_filters
from django.db.models import Q
from django.utils import timezone

from .models import ChecklistItem, Task, TaskComment, TaskList


class TaskListFilter(django_filters.FilterSet):
    class Meta:
        model = TaskList
        fields = ['project', 'department', 'owner', 'is_archived']


class TaskFilter(django_filters.FilterSet):
    # `?assignee=me` for "My Tasks"; otherwise a user id.
    assignee = django_filters.CharFilter(method='filter_assignee')
    status = django_filters.MultipleChoiceFilter(choices=Task.Status.choices)
    priority = django_filters.MultipleChoiceFilter(choices=Task.Priority.choices)
    is_open = django_filters.BooleanFilter(method='filter_is_open')
    overdue = django_filters.BooleanFilter(method='filter_overdue')
    top_level = django_filters.BooleanFilter(field_name='parent', lookup_expr='isnull')
    watching = django_filters.BooleanFilter(method='filter_watching')
    due_from = django_filters.DateFilter(field_name='due_date', lookup_expr='gte')
    due_to = django_filters.DateFilter(field_name='due_date', lookup_expr='lte')
    # `?related_type=plots.plot&related_id=<uuid>` — the Tasks tab on a record.
    related_type = django_filters.CharFilter(method='filter_related_type')
    related_id = django_filters.CharFilter(field_name='object_id')

    class Meta:
        model = Task
        fields = ['task_list', 'parent', 'created_by']

    def filter_assignee(self, queryset, name, value):
        if value == 'me':
            return queryset.filter(assignee=self.request.user)
        if value == 'none':
            return queryset.filter(assignee__isnull=True)
        return queryset.filter(assignee_id=value)

    def filter_is_open(self, queryset, name, value):
        if value:
            return queryset.exclude(status__in=Task.CLOSED_STATUSES)
        return queryset.filter(status__in=Task.CLOSED_STATUSES)

    def filter_overdue(self, queryset, name, value):
        overdue = Q(due_date__lt=timezone.localdate()) & ~Q(status__in=Task.CLOSED_STATUSES)
        return queryset.filter(overdue) if value else queryset.exclude(overdue)

    def filter_watching(self, queryset, name, value):
        watched = Q(watchers__user=self.request.user)
        return queryset.filter(watched).distinct() if value else queryset.exclude(watched)

    def filter_related_type(self, queryset, name, value):
        app_label, _, model = value.lower().partition('.')
        return queryset.filter(content_type__app_label=app_label, content_type__model=model)


class ChecklistItemFilter(django_filters.FilterSet):
    class Meta:
        model = ChecklistItem
        fields = ['task', 'is_done']


class TaskCommentFilter(django_filters.FilterSet):
    class Meta:
        model = TaskComment
        fields = ['task', 'author']
