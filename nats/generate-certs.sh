#!/usr/bin/env bash
# ----------------------------------------------------------------------------
# Generates a local self-signed CA + server certificate so NATS can require
# TLS for every connection. This is sufficient for local/dev use.
#
# For production: replace these with certificates issued by your real CA
# (or an internal CA like Vault/step-ca), and set `verify: true` plus client
# certs in nats-server.conf for full mutual TLS.
# ----------------------------------------------------------------------------
set -euo pipefail

CERT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/certs"
mkdir -p "$CERT_DIR"
cd "$CERT_DIR"

echo "Generating CA..."
openssl genrsa -out ca-key.pem 4096
openssl req -x509 -new -nodes -key ca-key.pem -sha256 -days 825 \
  -out ca-cert.pem -subj "/CN=assignment-local-ca"

echo "Generating NATS server certificate..."
openssl genrsa -out server-key.pem 4096
openssl req -new -key server-key.pem -out server.csr \
  -subj "/CN=nats" \
  -addext "subjectAltName=DNS:nats,DNS:localhost,IP:127.0.0.1"

openssl x509 -req -in server.csr -CA ca-cert.pem -CAkey ca-key.pem \
  -CAcreateserial -out server-cert.pem -days 825 -sha256 \
  -extfile <(printf "subjectAltName=DNS:nats,DNS:localhost,IP:127.0.0.1")

rm -f server.csr
echo "Done. Certs written to: $CERT_DIR"
