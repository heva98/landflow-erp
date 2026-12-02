from django.db import migrations

# Every staff role works tasks: sees what it's on, creates tasks in lists it
# belongs to, edits them, comments and ticks checklists. Which *rows* a user
# can see or edit is decided per request in apps/tasks/services.py.
STAFF_CODENAMES = [
    'view_tasklist',
    'view_task', 'add_task', 'change_task',
    'view_checklistitem', 'add_checklistitem', 'change_checklistitem', 'delete_checklistitem',
    'view_taskcomment', 'add_taskcomment', 'change_taskcomment', 'delete_taskcomment',
]

# Managers also create and run boards, hand out work to others, and delete tasks.
MANAGER_CODENAMES = STAFF_CODENAMES + [
    'add_tasklist', 'change_tasklist', 'delete_tasklist',
    'delete_task', 'assign_task',
]

STAFF_ROLES = [
    'Sales Agent', 'Surveyor', 'Legal Officer', 'CRM Officer', 'Receptionist', 'Marketing Officer',
    'Cashier', 'Accountant', 'Document Officer',
]
MANAGER_ROLES = ['Managing Director', 'Finance Manager', 'Sales Manager', 'Site Manager']
# Administrator (full access) and Auditor (read-only everything) need no grants;
# Customer gets none.

ROLE_CODENAMES = {
    **{role: STAFF_CODENAMES for role in STAFF_ROLES},
    **{role: MANAGER_CODENAMES for role in MANAGER_ROLES},
}


def grant_permissions(apps, schema_editor):
    # Model permissions are normally created by post_migrate, which hasn't
    # fired yet mid-migration — create them explicitly before granting.
    from django.apps import apps as global_apps
    from django.contrib.auth.management import create_permissions

    for app_config in global_apps.get_app_configs():
        create_permissions(app_config, verbosity=0)

    Role = apps.get_model('accounts', 'Role')
    Permission = apps.get_model('auth', 'Permission')

    for role_name, codenames in ROLE_CODENAMES.items():
        try:
            role = Role.objects.get(name=role_name)
        except Role.DoesNotExist:
            continue
        perms = Permission.objects.filter(content_type__app_label='tasks', codename__in=codenames)
        role.permissions.add(*perms)


def revoke_permissions(apps, schema_editor):
    Role = apps.get_model('accounts', 'Role')
    Permission = apps.get_model('auth', 'Permission')

    task_perms = Permission.objects.filter(content_type__app_label='tasks')
    for role_name in ROLE_CODENAMES:
        try:
            role = Role.objects.get(name=role_name)
        except Role.DoesNotExist:
            continue
        role.permissions.remove(*task_perms)


class Migration(migrations.Migration):

    dependencies = [
        ('tasks', '0001_initial'),
        ('accounts', '0002_seed_roles'),
    ]

    operations = [
        migrations.RunPython(grant_permissions, revoke_permissions),
    ]
