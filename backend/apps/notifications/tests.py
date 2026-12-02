import pytest
from django.contrib.contenttypes.models import ContentType
from django.db import IntegrityError, transaction

from apps.crm.models import Customer

from .models import Notification


@pytest.fixture
def customer(db):
    return Customer.objects.create(full_name='Juma Hassan', phone='+255700000000', email='juma@example.com')


@pytest.mark.django_db
def test_duplicate_notification_for_same_source_and_type_is_rejected(customer):
    content_type = ContentType.objects.get_for_model(Customer)
    Notification.objects.create(
        notification_type=Notification.Type.INSTALLMENT_DUE_REMINDER,
        content_type=content_type, object_id=str(customer.id), recipient_email=customer.email,
    )
    with pytest.raises(IntegrityError):
        with transaction.atomic():
            Notification.objects.create(
                notification_type=Notification.Type.INSTALLMENT_DUE_REMINDER,
                content_type=content_type, object_id=str(customer.id), recipient_email=customer.email,
            )


@pytest.mark.django_db
def test_different_notification_type_for_same_source_is_allowed(customer):
    content_type = ContentType.objects.get_for_model(Customer)
    Notification.objects.create(
        notification_type=Notification.Type.INSTALLMENT_DUE_REMINDER,
        content_type=content_type, object_id=str(customer.id), recipient_email=customer.email,
    )
    Notification.objects.create(
        notification_type=Notification.Type.INSTALLMENT_OVERDUE_ALERT,
        content_type=content_type, object_id=str(customer.id), recipient_email=customer.email,
    )
    assert Notification.objects.count() == 2


# --------------------------------------------------------------------------
# In-app inbox
# --------------------------------------------------------------------------

@pytest.fixture
def inbox_users(db):
    from apps.accounts.models import User
    return (
        User.objects.create_user(email='me@landflow.co.tz', password='s3cure-pass'),
        User.objects.create_user(email='them@landflow.co.tz', password='s3cure-pass'),
    )


@pytest.mark.django_db
def test_inbox_shows_only_own_notifications_and_marks_read(inbox_users):
    from django.urls import reverse
    from rest_framework.test import APIClient

    from apps.notifications.inapp import notify
    from apps.notifications.models import InAppNotification

    me, them = inbox_users
    notify(recipients=[me, them, None], verb=InAppNotification.Verb.TASK_ASSIGNED, target=them, title='One')
    notify(recipients=[me], verb=InAppNotification.Verb.TASK_OVERDUE, target=them, title='Two')
    # The actor is never notified about their own action.
    assert notify(recipients=[me], verb=InAppNotification.Verb.TASK_ASSIGNED, target=me, title='x', actor=me) == 0

    client = APIClient()
    client.force_authenticate(user=me)
    listing = client.get(reverse('inappnotification-list'))
    assert listing.data['count'] == 2
    assert client.get(reverse('inappnotification-unread-count')).data == {'count': 2}

    first = listing.data['results'][0]['id']
    client.post(reverse('inappnotification-mark-read', args=[first]))
    assert client.get(reverse('inappnotification-list'), {'unread': 'true'}).data['count'] == 1
    assert client.post(reverse('inappnotification-mark-all-read')).data == {'updated': 1}

    theirs = InAppNotification.objects.get(recipient=them)
    assert client.get(reverse('inappnotification-detail', args=[theirs.id])).status_code == 404
    assert client.get(reverse('inappnotification-list')).status_code == 200
