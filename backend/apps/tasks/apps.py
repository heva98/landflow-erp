from django.apps import AppConfig


class TasksConfig(AppConfig):
    default_auto_field = 'django.db.models.BigAutoField'
    name = 'apps.tasks'
    label = 'tasks'

    def ready(self):
        from apps.core.audit import register_for_audit

        from .models import ChecklistItem, Task, TaskAssignment, TaskComment, TaskList, TaskWatcher

        register_for_audit(TaskList)
        register_for_audit(Task)
        register_for_audit(TaskAssignment)
        register_for_audit(TaskWatcher)
        register_for_audit(ChecklistItem)
        register_for_audit(TaskComment)
        # TaskActivity is itself an immutable, user-facing change log; auditing
        # it would only duplicate every row.
