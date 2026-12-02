"""
In-app (bell/inbox) notifications for staff. `notify` is the entry point
other apps call; unlike services.send_notification (outbound email) it is
not idempotent per source object — the same task may notify the same person
many times, once per event.
"""

from django.contrib.contenttypes.models import ContentType

from .models import InAppNotification


def notify(*, recipients, verb, target, title, actor=None, body=''):
    """
    Creates one InAppNotification per distinct recipient, skipping the actor
    (nobody is notified about their own action) and empty/None entries.
    Returns the number created.
    """
    actor_id = getattr(actor, 'pk', None)
    recipient_ids = {getattr(r, 'pk', r) for r in recipients if r is not None}
    recipient_ids.discard(None)
    recipient_ids.discard(actor_id)
    if not recipient_ids:
        return 0

    content_type = ContentType.objects.get_for_model(target)
    InAppNotification.objects.bulk_create([
        InAppNotification(
            recipient_id=recipient_id,
            actor_id=actor_id,
            verb=verb,
            title=title[:255],
            body=body,
            content_type=content_type,
            object_id=str(target.pk),
        )
        for recipient_id in recipient_ids
    ])
    return len(recipient_ids)
