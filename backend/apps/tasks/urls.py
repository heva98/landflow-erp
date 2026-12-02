from rest_framework.routers import DefaultRouter

from .views import ChecklistItemViewSet, TaskCommentViewSet, TaskListViewSet, TaskViewSet

router = DefaultRouter()
router.register('task-lists', TaskListViewSet, basename='tasklist')
router.register('tasks', TaskViewSet, basename='task')
router.register('task-checklist-items', ChecklistItemViewSet, basename='checklistitem')
router.register('task-comments', TaskCommentViewSet, basename='taskcomment')

urlpatterns = router.urls
