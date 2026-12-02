#!/usr/bin/env bash
# ═══════════════════════════════════════════════════════════════
# VDCD Production Watchdog (Backend Health + SSL Expiry Check)
# Runs every 5 minutes via cron
# ═══════════════════════════════════════════════════════════════
set -u

DEPLOY_DIR="/opt/vdcd"
DOMAIN="api.doimoisangtaogialai.vn"
HTTPS_PORT=$(grep -E '^HTTPS_HOST_PORT=' "$DEPLOY_DIR/.env" 2>/dev/null | cut -d'=' -f2- | tr -d '\r"' || echo "8443")
HTTPS_PORT="${HTTPS_PORT:-8443}"
LOG_FILE="$DEPLOY_DIR/logs/health-check.log"
ALERT_FILE="$DEPLOY_DIR/.health-alert-sent"

mkdir -p "$DEPLOY_DIR/logs"

# 1. Kiểm tra container backend nội bộ
BACKEND_OK=0
if docker exec vdcd-backend wget -qO- -T 5 http://localhost:3001/api/v1/health > /dev/null 2>&1; then
  BACKEND_OK=1
fi

# 2. Kiểm tra HTTPS qua Caddy + chứng chỉ SSL hợp lệ (không dùng -k)
HTTPS_CODE=$(curl -sS -o /dev/null -w '%{http_code}' --max-time 10 \
  --resolve "${DOMAIN}:${HTTPS_PORT}:127.0.0.1" \
  "https://${DOMAIN}:${HTTPS_PORT}/api/v1/health" 2>/dev/null || echo "000")

# 3. Kiểm tra chứng chỉ SSL còn tối thiểu 14 ngày (1209600 giây)
SSL_VALID_14D=1
if command -v openssl > /dev/null 2>&1; then
  if ! echo | openssl s_client -servername "$DOMAIN" -connect "127.0.0.1:${HTTPS_PORT}" 2>/dev/null \
    | openssl x509 -noout -checkend 1209600 > /dev/null 2>&1; then
    SSL_VALID_14D=0
  fi
fi

if [ "$BACKEND_OK" -eq 1 ] && [ "$HTTPS_CODE" = "200" ] && [ "$SSL_VALID_14D" -eq 1 ]; then
  if [ -f "$ALERT_FILE" ]; then
    rm -f "$ALERT_FILE"
    echo "[$(date -Is)] [RECOVERED] Backend & HTTPS ($DOMAIN) healthy — HTTP $HTTPS_CODE" >> "$LOG_FILE"
  fi
else
  echo "[$(date -Is)] [WARN] Health issue detected: backend_ok=$BACKEND_OK https_code=$HTTPS_CODE ssl_14d_ok=$SSL_VALID_14D" >> "$LOG_FILE"

  # Tự phục hồi nếu container vdcd-caddy bị dừng
  if ! docker ps --format '{{.Names}}' | grep -q '^vdcd-caddy$'; then
    echo "[$(date -Is)] [AUTO-HEAL] Starting vdcd-caddy container..." >> "$LOG_FILE"
    (cd "$DEPLOY_DIR" && docker compose -f docker-compose.prod.yml up -d caddy) >> "$LOG_FILE" 2>&1 || true
  fi

  if [ ! -f "$ALERT_FILE" ]; then
    touch "$ALERT_FILE"
    echo "[$(date -Is)] [ALERT] Active incident recorded (backend_ok=$BACKEND_OK https_code=$HTTPS_CODE ssl_14d_ok=$SSL_VALID_14D)" >> "$LOG_FILE"
  fi
fi
