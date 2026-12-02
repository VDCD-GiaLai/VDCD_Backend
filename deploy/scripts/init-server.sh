#!/usr/bin/env bash
# ═══════════════════════════════════════════════════════════════
# VDCD Backend — VPS Initial Setup Script (Caddy 2 Auto-SSL Edition)
# Run this ONCE on a fresh Ubuntu 22.04/24.04 VPS as root
# Usage: bash init-server.sh [ssh_port]
# ═══════════════════════════════════════════════════════════════
set -euo pipefail

DEPLOY_USER="deploy"
DEPLOY_DIR="/opt/vdcd"
SSH_PORT="${1:-22}"
DOMAIN="api.doimoisangtaogialai.vn"

echo "════════════════════════════════════════════════"
echo "  VDCD Backend — VPS Initial Setup (Caddy 2)"
echo "════════════════════════════════════════════════"

echo "[1/7] Updating system packages..."
apt-get update -qq
DEBIAN_FRONTEND=noninteractive apt-get upgrade -y -qq
apt-get install -y -qq curl wget git htop unzip fail2ban ufw openssl

echo "[2/7] Installing Docker & Compose v2..."
if ! command -v docker &> /dev/null; then
    curl -fsSL https://get.docker.com | sh
    systemctl enable docker
    systemctl start docker
fi
if ! docker compose version &> /dev/null; then
    apt-get install -y -qq docker-compose-plugin
fi

echo "[3/7] Ensuring deploy user '$DEPLOY_USER'..."
if ! id "$DEPLOY_USER" &> /dev/null; then
    adduser --disabled-password --gecos "" "$DEPLOY_USER"
    usermod -aG docker "$DEPLOY_USER"
    mkdir -p "/home/$DEPLOY_USER/.ssh"
    chmod 700 "/home/$DEPLOY_USER/.ssh"
    if [ -f /root/.ssh/authorized_keys ]; then
        cp /root/.ssh/authorized_keys "/home/$DEPLOY_USER/.ssh/authorized_keys"
    fi
    chown -R "$DEPLOY_USER:$DEPLOY_USER" "/home/$DEPLOY_USER/.ssh"
    chmod 600 "/home/$DEPLOY_USER/.ssh/authorized_keys" 2>/dev/null || true
fi

echo "[4/7] Configuring firewall (UFW)..."
ufw --force reset > /dev/null 2>&1
ufw default deny incoming
ufw default allow outgoing
ufw allow "$SSH_PORT/tcp" comment 'SSH'
ufw allow 80/tcp comment 'HTTP (ACME & Redirect)'
ufw allow 443/tcp comment 'HTTPS'
ufw --force enable

echo "[5/7] Hardening SSH..."
SSHD_CONFIG="/etc/ssh/sshd_config"
if [ "$SSH_PORT" != "22" ]; then
    sed -i "s/^#\?Port .*/Port $SSH_PORT/" "$SSHD_CONFIG"
fi
sed -i 's/^#\?PermitRootLogin .*/PermitRootLogin no/' "$SSHD_CONFIG"
sed -i 's/^#\?PasswordAuthentication .*/PasswordAuthentication no/' "$SSHD_CONFIG"
sed -i 's/^#\?ChallengeResponseAuthentication .*/ChallengeResponseAuthentication no/' "$SSHD_CONFIG"
sed -i 's/^#\?UsePAM .*/UsePAM no/' "$SSHD_CONFIG"
systemctl restart sshd

echo "[6/7] Configuring Fail2Ban..."
cat > /etc/fail2ban/jail.local << 'EOF'
[DEFAULT]
bantime  = 3600
findtime = 600
maxretry = 5

[sshd]
enabled = true
port    = ssh
logpath = /var/log/auth.log
EOF
systemctl enable fail2ban
systemctl restart fail2ban

echo "[7/7] Creating directory structure at $DEPLOY_DIR..."
mkdir -p "$DEPLOY_DIR"/{caddy,logs/{app,caddy,backup},backups,scripts}
chown -R "$DEPLOY_USER:$DEPLOY_USER" "$DEPLOY_DIR"

echo "════════════════════════════════════════════════"
echo "  VPS Setup Complete!"
echo "  1. Copy .env to $DEPLOY_DIR/.env"
echo "  2. Point DNS ($DOMAIN) -> VPS IP"
echo "  3. Trigger GitHub Actions 'Deploy to VPS' — Caddy handles SSL automatically!"
echo "════════════════════════════════════════════════"
