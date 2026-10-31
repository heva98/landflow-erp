from django.db import migrations

INITIAL_JOB_TITLES = ['Sales Officer', 'Marketing Officer', 'ICT Officer']

# Same "Managing Director owns HR configuration" pattern as Department and
# LeaveType in 0002_grant_role_permissions.
MANAGING_DIRECTOR_CODENAMES = ['view_jobtitle', 'add_jobtitle', 'change_jobtitle']


def seed_job_titles(apps, schema_editor):
    JobTitle = apps.get_model('hr', 'JobTitle')
    for name in INITIAL_JOB_TITLES:
        JobTitle.objects.get_or_create(name=name)


def unseed_job_titles(apps, schema_editor):
    JobTitle = apps.get_model('hr', 'JobTitle')
    JobTitle.objects.filter(name__in=INITIAL_JOB_TITLES).delete()


def grant_permissions(apps, schema_editor):
    # Custom/default model permissions are normally created by a post_migrate
    # signal, which hasn't fired yet mid-migration — create them explicitly
    # before granting them to a role.
    from django.apps import apps as global_apps
    from django.contrib.auth.management import create_permissions

    for app_config in global_apps.get_app_configs():
        create_permissions(app_config, verbosity=0)

    Role = apps.get_model('accounts', 'Role')
    Permission = apps.get_model('auth', 'Permission')

    try:
        role = Role.objects.get(name='Managing Director')
    except Role.DoesNotExist:
        return
    perms = Permission.objects.filter(content_type__app_label='hr', codename__in=MANAGING_DIRECTOR_CODENAMES)
    role.permissions.add(*perms)


def revoke_permissions(apps, schema_editor):
    Role = apps.get_model('accounts', 'Role')
    Permission = apps.get_model('auth', 'Permission')

    try:
        role = Role.objects.get(name='Managing Director')
    except Role.DoesNotExist:
        return
    perms = Permission.objects.filter(content_type__app_label='hr', codename__in=MANAGING_DIRECTOR_CODENAMES)
    role.permissions.remove(*perms)


class Migration(migrations.Migration):

    dependencies = [
        ('hr', '0003_jobtitle'),
    ]

    operations = [
        migrations.RunPython(seed_job_titles, unseed_job_titles),
        migrations.RunPython(grant_permissions, revoke_permissions),
    ]
