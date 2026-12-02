from rest_framework import serializers

from apps.accounts.serializers import UserSummarySerializer

from .models import InAppNotification


class InAppNotificationSerializer(serializers.ModelSerializer):
    actor_detail = UserSummarySerializer(source='actor', read_only=True)
    target_type = serializers.SerializerMethodField()

    class Meta:
        model = InAppNotification
        fields = [
            'id', 'verb', 'title', 'body', 'actor', 'actor_detail', 'target_type', 'object_id',
            'read_at', 'created_at',
        ]
        read_only_fields = fields

    def get_target_type(self, obj):
        return f'{obj.content_type.app_label}.{obj.content_type.model}'
