#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
install -d -m 0750 /opt/naprodej
install -m 0644 compose.yaml deploy/{tunnel.yaml,update.sh} /opt/naprodej/
install -m 0644 deploy/naprodej.{service,timer} /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now naprodej.timer
systemctl start naprodej.service
