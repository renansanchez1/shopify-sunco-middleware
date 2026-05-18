#!/bin/bash
#
# Script de instalação da integração no ZIS via zcli (Zendesk CLI).
#
# Pré-requisitos:
#   - zcli instalado (npm install -g @zendesk/zcli)
#   - Logado: zcli login -i (Interactive)
#   - Variáveis SUNCO_KEY_ID e SUNCO_KEY_SECRET exportadas no shell
#
# Uso:
#   chmod +x install.sh
#   ./install.sh

set -e

INTEGRATION_NAME="shopify_sunco_bridge"
SUBDOMAIN="${ZENDESK_SUBDOMAIN:-seu-subdomain}"

echo "==> Registrando integração ZIS: $INTEGRATION_NAME"

# 1. Cria a integração
zcli zis:integration:create -i "$INTEGRATION_NAME" \
  --description "Bridge Shopify → Sunco WhatsApp"

# 2. Sobe a connection do Sunco (com segredo)
echo "==> Criando connection Sunco"
zcli zis:connections:create \
  --integration "$INTEGRATION_NAME" \
  --file ./connections/sunco-connection.json

# 3. Sobe os flows
echo "==> Uploading flows"
zcli zis:flows:upload \
  --integration "$INTEGRATION_NAME" \
  --file ./flows/process-shopify-order.json

# 4. Sobe os job specs
echo "==> Uploading job specs"
zcli zis:job-specs:upload \
  --integration "$INTEGRATION_NAME" \
  --file ./job-specs/shopify-order-paid.json

# 5. Instala a integração no tenant
echo "==> Instalando integração no tenant"
zcli zis:integration:install -i "$INTEGRATION_NAME"

echo ""
echo "✅ Instalação concluída!"
echo ""
echo "URL do webhook inbound para configurar no Shopify:"
echo "https://${SUBDOMAIN}.zendesk.com/api/services/zis/inbound_webhooks/generic/ingest/${INTEGRATION_NAME}/shopify_order_paid_v1"
