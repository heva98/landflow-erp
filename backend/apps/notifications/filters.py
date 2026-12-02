import django_filters

from .models import InAppNotification


class InAppNotificationFilter(django_filters.FilterSet):
    unread = django_filters.BooleanFilter(field_name='read_at', lookup_expr='isnull')

    class Meta:
        model = InAppNotification
        fields = ['verb', 'unread']
