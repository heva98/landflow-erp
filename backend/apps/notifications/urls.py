from rest_framework.routers import DefaultRouter

from .views import InAppNotificationViewSet

router = DefaultRouter()
router.register('inbox', InAppNotificationViewSet, basename='inappnotification')

urlpatterns = router.urls
