#!/usr/bin/env bash
# First-time deploy of LandFlow ERP to land.shoppy.co.tz.
# Clone as deployuser first, then run this as root:
#   sudo -u deployuser git clone https://github.com/heva98/landflow-erp /home/deployuser/landflow-erp
#   sudo bash /home/deployuser/landflow-erp/deploy/setup.sh
set -euo pipefail

DEPLOY_USER=deployuser
APP=/home/$DEPLOY_USER/landflow-erp
DOMAIN=land.shoppy.co.tz
PY=${PY:-python3.12}
as_user() { sudo -u "$DEPLOY_USER" -H bash -c "$*"; }

echo "==> System packages"
apt-get update -y
apt-get install -y nginx postgresql redis-server git certbot python3-certbot-nginx
if ! command -v "$PY" >/dev/null; then
  echo "    $PY not found - installing from deadsnakes (Django 6 needs Python 3.12+)"
  apt-get install -y software-properties-common
  add-apt-repository -y ppa:deadsnakes/ppa && apt-get update -y
  apt-get install -y python3.12 python3.12-venv python3.12-dev
fi
NODE_MAJOR=$(node -v 2>/dev/null | sed 's/v\([0-9]*\).*/\1/' || echo 0)
if [ "${NODE_MAJOR:-0}" -lt 22 ]; then
  echo "    Node >= 22 needed for Vite 8 - installing Node 22"
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi

echo "==> Database"
if [ ! -f "$APP/backend/.env" ]; then
  DB_PASSWORD=$(openssl rand -hex 16)
  sudo -u postgres psql -tc "SELECT 1 FROM pg_roles WHERE rolname='landflow'" | grep -q 1 \
    && sudo -u postgres psql -c "ALTER USER landflow WITH PASSWORD '$DB_PASSWORD';" \
    || sudo -u postgres psql -c "CREATE USER landflow WITH PASSWORD '$DB_PASSWORD';"
  sudo -u postgres psql -tc "SELECT 1 FROM pg_database WHERE datname='landflow'" | grep -q 1 \
    || sudo -u postgres psql -c "CREATE DATABASE landflow OWNER landflow;"

  SECRET_KEY=$(openssl rand -base64 48 | tr -d '\n/+=')
  sed -e "s|__SECRET_KEY__|$SECRET_KEY|" -e "s|__DB_PASSWORD__|$DB_PASSWORD|" \
      "$APP/deploy/backend.env.production" > "$APP/backend/.env"
  chown "$DEPLOY_USER:$DEPLOY_USER" "$APP/backend/.env"
  chmod 600 "$APP/backend/.env"
  echo "    wrote backend/.env"
fi

chown -R "$DEPLOY_USER:$DEPLOY_USER" "$APP"

echo "==> Backend (as $DEPLOY_USER)"
as_user "cd '$APP/backend' && { [ -d eva ] || $PY -m venv eva; } \
  && eva/bin/pip install -q --upgrade pip \
  && eva/bin/pip install -q -r requirements.txt \
  && eva/bin/python manage.py migrate --noinput \
  && eva/bin/python manage.py collectstatic --noinput && mkdir -p media"

echo "==> Frontend (as $DEPLOY_USER)"
as_user "cd '$APP/frontend' && echo 'VITE_API_BASE_URL=https://$DOMAIN/api/v1' > .env.production \
  && npm ci && npm run build"

echo "==> Let nginx read the build, static and media files"
chmod o+x "/home/$DEPLOY_USER" "$APP" "$APP/frontend" "$APP/backend"
chmod -R o+rX "$APP/frontend/dist" "$APP/backend/staticfiles" "$APP/backend/media"

echo "==> Services"
cp "$APP"/deploy/landflow-*.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now landflow-gunicorn landflow-celery landflow-celerybeat

echo "==> nginx"
cp "$APP/deploy/nginx-$DOMAIN.conf" "/etc/nginx/sites-available/$DOMAIN"
ln -sf "/etc/nginx/sites-available/$DOMAIN" "/etc/nginx/sites-enabled/$DOMAIN"
nginx -t && systemctl reload nginx

echo "==> HTTPS"
certbot --nginx -d "$DOMAIN" --non-interactive --agree-tos --redirect -m "${CERTBOT_EMAIL:-admin@shoppy.co.tz}" \
  || echo "    certbot failed - check the DNS A record for $DOMAIN, then re-run: certbot --nginx -d $DOMAIN"

echo
echo "Done. Create the first admin user (as $DEPLOY_USER):"
echo "  cd $APP/backend && source eva/bin/activate && python manage.py createsuperuser"
