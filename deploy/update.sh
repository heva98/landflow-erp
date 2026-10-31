#!/usr/bin/env bash
# Pull the latest code and redeploy. Run as deployuser (sudo is used only for the restart):
#   bash ~/landflow-erp/deploy/update.sh
set -euo pipefail
APP=/home/deployuser/landflow-erp
cd "$APP" && git pull --ff-only
cd backend
eva/bin/pip install -q -r requirements.txt
eva/bin/python manage.py migrate --noinput
eva/bin/python manage.py collectstatic --noinput
cd ../frontend && npm ci && npm run build
chmod -R o+rX "$APP/frontend/dist" "$APP/backend/staticfiles" "$APP/backend/media"
sudo systemctl restart landflow-gunicorn landflow-celery landflow-celerybeat
echo "Updated."
