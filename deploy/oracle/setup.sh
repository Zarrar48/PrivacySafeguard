#!/usr/bin/env bash
# Prepares a fresh Oracle Cloud Ubuntu VM: ports 80 and 443 open, then Docker.
set -euo pipefail

sudo apt-get update
sudo apt-get install -y git netfilter-persistent

open_port() {
  if ! sudo iptables -C INPUT -p "$1" --dport "$2" -m conntrack --ctstate NEW -j ACCEPT 2>/dev/null; then
    sudo iptables -I INPUT -p "$1" --dport "$2" -m conntrack --ctstate NEW -j ACCEPT
  fi
}
open_port tcp 80
open_port tcp 443
open_port udp 443
sudo netfilter-persistent save

sudo apt-get install -y docker.io docker-compose-v2
sudo systemctl enable --now docker
sudo usermod -aG docker "$USER"

echo "Done. Log out and back in once so docker works without sudo."
