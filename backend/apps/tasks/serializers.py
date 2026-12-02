from django.contrib.contenttypes.models import ContentType
from django.core.exceptions import ObjectDoesNotExist
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers

from apps.accounts.models import User
from apps.accounts.serializers import UserSummarySerializer

from . import services
from .models import ChecklistItem, Task, TaskActivity, TaskAssignment, TaskComment, TaskList


def _raise_rule(exc):
    raise serializers.ValidationError({'detail': str(exc)})


# --------------------------------------------------------------------------
# Task lists
# --------------------------------------------------------------------------

class TaskListSerializer(serializers.ModelSerializer):
    owner_detail = UserSummarySerializer(source='owner', read_only=True)
    members = serializers.PrimaryKeyRelatedField(
        many=True, queryset=User.objects.filter(is_active=True), required=False,
    )
    project_name = serializers.CharField(source='project.name', read_only=True, default=None)
    department_name = serializers.CharField(source='department.name', read_only=True, default=None)
    open_task_count = serializers.IntegerField(read_only=True, default=None)

    class Meta:
        model = TaskList
        fields = [
            'id', 'name', 'description', 'project', 'project_name', 'department', 'department_name',
            'owner', 'owner_detail', 'members', 'is_archived', 'open_task_count', 'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'owner', 'created_at', 'updated_at']

    def create(self, validated_data):
        members = validated_data.pop('members', [])
        actor = self.context['request'].user
        task_list = TaskList(**validated_data, owner=actor)
        task_list._audit_actor = actor
        task_list.save()
        task_list.members.set(members)
        return task_list

    def update(self, instance, validated_data):
        members = validated_data.pop('members', None)
        for field, value in validated_data.items():
            setattr(instance, field, value)
        instance._audit_actor = self.context['request'].user
        instance.save()
        if members is not None:
            instance.members.set(members)
        return instance


# --------------------------------------------------------------------------
# Tasks
# --------------------------------------------------------------------------

class ChecklistItemSerializer(serializers.ModelSerializer):
    completed_by_detail = UserSummarySerializer(source='completed_by', read_only=True)

    class Meta:
        model = ChecklistItem
        fields = [
            'id', 'task', 'text', 'is_done', 'position', 'completed_by', 'completed_by_detail',
            'completed_at', 'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'completed_by', 'completed_at', 'created_at', 'updated_at']

    def validate_task(self, task):
        if self.instance is not None and task != self.instance.task:
            raise serializers.ValidationError('A checklist item cannot be moved to another task.')
        return task


class TaskSerializer(serializers.ModelSerializer):
    task_list = serializers.PrimaryKeyRelatedField(queryset=TaskList.objects.all())
    parent = serializers.PrimaryKeyRelatedField(queryset=Task.objects.all(), required=False, allow_null=True)
    assignee = serializers.PrimaryKeyRelatedField(
        queryset=User.objects.filter(is_active=True), required=False, allow_null=True,
    )
    task_list_name = serializers.CharField(source='task_list.name', read_only=True)
    assignee_detail = UserSummarySerializer(source='assignee', read_only=True)
    created_by_detail = UserSummarySerializer(source='created_by', read_only=True)

    # Generic link to an ERP record, written as "app_label.model" + id.
    related_type = serializers.CharField(required=False, allow_blank=True, write_only=True)
    related_id = serializers.CharField(required=False, allow_blank=True, write_only=True)
    related = serializers.SerializerMethodField()

    is_overdue = serializers.BooleanField(read_only=True)
    subtask_count = serializers.IntegerField(read_only=True, default=0)
    subtask_done_count = serializers.IntegerField(read_only=True, default=0)
    checklist_total = serializers.IntegerField(read_only=True, default=0)
    checklist_done = serializers.IntegerField(read_only=True, default=0)
    comment_count = serializers.IntegerField(read_only=True, default=0)
    is_watching = serializers.BooleanField(read_only=True, default=False)

    class Meta:
        model = Task
        fields = [
            'id', 'reference', 'task_list', 'task_list_name', 'parent', 'title', 'description',
            'status', 'priority', 'assignee', 'assignee_detail', 'created_by', 'created_by_detail',
            'start_date', 'due_date', 'completed_at', 'estimated_hours', 'position',
            'related_type', 'related_id', 'related',
            'is_overdue', 'subtask_count', 'subtask_done_count', 'checklist_total', 'checklist_done',
            'comment_count', 'is_watching', 'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'reference', 'created_by', 'completed_at', 'position', 'created_at', 'updated_at']

    def get_related(self, task):
        if not task.content_type_id:
            return None
        obj = task.related_object
        return {
            'type': f'{task.content_type.app_label}.{task.content_type.model}',
            'id': task.object_id,
            'label': str(obj) if obj is not None else None,
        }

    def validate(self, attrs):
        if self.instance is not None:
            # List and parent are fixed after creation; moving goes through /move/.
            for field in ('task_list', 'parent'):
                if field in attrs and attrs[field] != getattr(self.instance, field):
                    raise serializers.ValidationError({field: 'Use the move action to change this.'})
                attrs.pop(field, None)

        start = attrs.get('start_date', getattr(self.instance, 'start_date', None))
        due = attrs.get('due_date', getattr(self.instance, 'due_date', None))
        if start and due and due < start:
            raise serializers.ValidationError({'due_date': 'Due date cannot be before the start date.'})

        related_type = attrs.pop('related_type', None)
        related_id = attrs.pop('related_id', None)
        if related_type is not None or related_id is not None:
            attrs.update(self._resolve_related(related_type or '', related_id or ''))
        return attrs

    def _resolve_related(self, related_type, related_id):
        if not related_type and not related_id:
            return {'content_type': None, 'object_id': ''}
        try:
            app_label, model = related_type.lower().split('.', 1)
            content_type = ContentType.objects.get(app_label=app_label, model=model)
        except (ValueError, ContentType.DoesNotExist):
            raise serializers.ValidationError({'related_type': 'Unknown record type; use "app_label.model".'})
        user = self.context['request'].user
        # You may only link records you are allowed to see, so a task can't
        # be used to peek at them.
        if not user.has_perm(f'{app_label}.view_{model}'):
            raise serializers.ValidationError({'related_type': 'You cannot link records of this type.'})
        try:
            content_type.get_object_for_this_type(pk=related_id)
        except (ObjectDoesNotExist, ValueError, DjangoValidationError):
            raise serializers.ValidationError({'related_id': 'Record not found.'})
        return {'content_type': content_type, 'object_id': str(related_id)}

    def create(self, validated_data):
        try:
            return services.create_task(actor=self.context['request'].user, data=validated_data)
        except services.TaskRuleError as exc:
            _raise_rule(exc)

    def update(self, instance, validated_data):
        try:
            return services.update_task(instance, actor=self.context['request'].user, data=validated_data)
        except services.TaskRuleError as exc:
            _raise_rule(exc)


class TaskDetailSerializer(TaskSerializer):
    checklist_items = ChecklistItemSerializer(many=True, read_only=True)
    watchers = serializers.SerializerMethodField()

    class Meta(TaskSerializer.Meta):
        fields = TaskSerializer.Meta.fields + ['checklist_items', 'watchers']

    def get_watchers(self, task):
        return UserSummarySerializer([w.user for w in task.watchers.all()], many=True).data


class TaskMoveSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=Task.Status.choices, required=False)
    task_list = serializers.PrimaryKeyRelatedField(queryset=TaskList.objects.all(), required=False)
    before = serializers.PrimaryKeyRelatedField(queryset=Task.objects.all(), required=False, allow_null=True)
    after = serializers.PrimaryKeyRelatedField(queryset=Task.objects.all(), required=False, allow_null=True)


class TaskAssignSerializer(serializers.Serializer):
    assignee = serializers.PrimaryKeyRelatedField(queryset=User.objects.all(), allow_null=True)
    note = serializers.CharField(max_length=255, required=False, allow_blank=True, default='')


class WatcherSerializer(serializers.Serializer):
    user = serializers.PrimaryKeyRelatedField(queryset=User.objects.filter(is_active=True), required=False)


class TaskAssignmentSerializer(serializers.ModelSerializer):
    assignee_detail = UserSummarySerializer(source='assignee', read_only=True)
    assigned_by_detail = UserSummarySerializer(source='assigned_by', read_only=True)

    class Meta:
        model = TaskAssignment
        fields = ['id', 'task', 'assignee', 'assignee_detail', 'assigned_by', 'assigned_by_detail', 'note', 'created_at']
        read_only_fields = fields


class TaskActivitySerializer(serializers.ModelSerializer):
    actor_detail = UserSummarySerializer(source='actor', read_only=True)

    class Meta:
        model = TaskActivity
        fields = ['id', 'task', 'actor', 'actor_detail', 'action', 'field', 'old_value', 'new_value', 'created_at']
        read_only_fields = fields


# --------------------------------------------------------------------------
# Comments
# --------------------------------------------------------------------------

class TaskCommentSerializer(serializers.ModelSerializer):
    author_detail = UserSummarySerializer(source='author', read_only=True)
    mentions = serializers.PrimaryKeyRelatedField(
        many=True, queryset=User.objects.filter(is_active=True), required=False,
    )

    class Meta:
        model = TaskComment
        fields = ['id', 'task', 'author', 'author_detail', 'body', 'mentions', 'edited_at', 'created_at', 'updated_at']
        read_only_fields = ['id', 'author', 'edited_at', 'created_at', 'updated_at']

    def validate(self, attrs):
        if self.instance is not None:
            if 'task' in attrs and attrs['task'] != self.instance.task:
                raise serializers.ValidationError({'task': 'A comment cannot be moved to another task.'})
            if 'mentions' in attrs:
                raise serializers.ValidationError({'mentions': 'Mentions cannot be changed after posting.'})
        return attrs

    def create(self, validated_data):
        mentions = validated_data.pop('mentions', [])
        actor = self.context['request'].user
        comment = TaskComment(**validated_data, author=actor)
        return services.post_comment(comment, actor=actor, mentions=mentions)
