from django.conf import settings
from django.contrib.contenttypes.fields import GenericForeignKey
from django.contrib.contenttypes.models import ContentType
from django.db import models

from apps.core.models import BaseModel
from apps.crm.models import Customer


class Notification(BaseModel):
    class Channel(models.TextChoices):
        EMAIL = 'email', 'Email'
        SMS = 'sms', 'SMS'
        WHATSAPP = 'whatsapp', 'WhatsApp'

    class Type(models.TextChoices):
        INSTALLMENT_DUE_REMINDER = 'installment_due_reminder', 'Installment Due Reminder'
        INSTALLMENT_OVERDUE_ALERT = 'installment_overdue_alert', 'Installment Overdue Alert'
        OWNERSHIP_TRANSFER_COMPLETED = 'ownership_transfer_completed', 'Ownership Transfer Completed'

    class Status(models.TextChoices):
        PENDING = 'pending', 'Pending'
        SENT = 'sent', 'Sent'
        FAILED = 'failed', 'Failed'

    notification_type = models.CharField(max_length=50, choices=Type.choices)
    channel = models.CharField(max_length=20, choices=Channel.choices, default=Channel.EMAIL)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PENDING)

    # Generic link to the record that triggered this notification (an
    # Installment today; any future module's model without a new FK here).
    # Combined with the unique constraint below, this is also what stops the
    # daily beat tasks from sending the same reminder twice.
    content_type = models.ForeignKey(ContentType, on_delete=models.PROTECT, related_name='notifications')
    object_id = models.CharField(max_length=255)
    content_object = GenericForeignKey('content_type', 'object_id')

    recipient_customer = models.ForeignKey(
        Customer, null=True, blank=True, on_delete=models.SET_NULL, related_name='notifications',
    )
    recipient_email = models.EmailField()

    subject = models.CharField(max_length=255, blank=True)
    body = models.TextField(blank=True)

    sent_at = models.DateTimeField(null=True, blank=True)
    error_message = models.TextField(blank=True)

    class Meta:
        ordering = ['-created_at']
        constraints = [
            models.UniqueConstraint(
                fields=['notification_type', 'content_type', 'object_id'],
                name='unique_notification_per_source_and_type',
            ),
        ]

    def __str__(self):
        return f'{self.get_notification_type_display()} to {self.recipient_email} ({self.status})'


class InAppNotification(BaseModel):
    """
    A staff member's bell/inbox entry. Separate from Notification (outbound
    email/SMS/WhatsApp), whose one-row-per-(type, source) uniqueness is right
    for idempotent reminders but wrong here: the same task can legitimately
    notify the same person many times (reassigned, mentioned again, ...).
    """

    class Verb(models.TextChoices):
        TASK_ASSIGNED = 'task_assigned', 'Task Assigned'
        TASK_MENTIONED = 'task_mentioned', 'Mentioned in Task'
        TASK_COMMENTED = 'task_commented', 'New Comment on Task'
        TASK_STATUS_CHANGED = 'task_status_changed', 'Task Status Changed'
        TASK_DUE_SOON = 'task_due_soon', 'Task Due Soon'
        TASK_OVERDUE = 'task_overdue', 'Task Overdue'

    recipient = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='in_app_notifications',
    )
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True,
        on_delete=models.SET_NULL, related_name='+',
    )
    verb = models.CharField(max_length=50, choices=Verb.choices)
    title = models.CharField(max_length=255)
    body = models.TextField(blank=True)

    content_type = models.ForeignKey(ContentType, on_delete=models.PROTECT, related_name='+')
    object_id = models.CharField(max_length=255)
    target = GenericForeignKey('content_type', 'object_id')

    read_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['recipient', 'read_at', '-created_at']),
            models.Index(fields=['content_type', 'object_id']),
        ]

    def __str__(self):
        return f'{self.get_verb_display()} for {self.recipient}'
