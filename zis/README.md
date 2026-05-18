# Versão ZIS — Zendesk Integration Services

Implementação alternativa que **roda dentro do ecossistema Zendesk**, sem necessidade de
infraestrutura cloud própria (sem servidor, sem Redis, sem Docker). Toda a orquestração
é declarativa via Job Specs e Flows.

## Quando usar a versão ZIS vs. a versão Node.js

| Critério | ZIS | Node.js + BullMQ |
|---|---|---|
| Infra própria | ❌ Não precisa | ✅ Precisa |
| Custo recorrente | Incluso no plano Zendesk | VPS/Cloud (~$10-30/mês) |
| Lógica condicional | Limitada à DSL do ZIS | Ilimitada |
| Debug | Painel ZIS (limitado) | Logs estruturados próprios |
| Fila persistente / retry | Retry nativo do ZIS | BullMQ (mais robusto) |
| Validação HMAC | Não nativa (gera ressalva) | Nativa com timing-safe |
| Lógica de negócio complexa | Inviável | Tranquilo |
| Manutenção | Pelo painel da Zendesk | Deploy de código |
| Vendor lock-in | Alto (preso à Zendesk) | Baixo |

## Arquitetura

```
┌──────────┐    webhook     ┌─────────────────┐
│ Shopify  │ ─────────────► │  ZIS Inbound    │
└──────────┘                │   Webhook       │
                            └────────┬────────┘
                                     │
                                     ▼
                            ┌─────────────────┐
                            │  Flow ZIS       │
                            │  - extract data │
                            │  - validate     │
                            │  - upsert user  │
                            │  - create conv  │
                            │  - send template│
                            └────────┬────────┘
                                     │ HTTP (basic auth)
                                     ▼
                            ┌─────────────────┐
                            │  Sunco API      │
                            └─────────────────┘
```

## Componentes

```
zis/
├── job-specs/
│   └── shopify-order-paid.json     # Define o gatilho (inbound webhook)
├── flows/
│   └── process-shopify-order.json  # Orquestração: extract → upsert → conversation → template
├── connections/
│   └── sunco-connection.json       # Credenciais Sunco (Basic Auth)
├── install.sh                       # Script de deploy via zcli
└── README.md
```

## Instalação

### 1. Pré-requisitos

```bash
# Instalar zcli
npm install -g @zendesk/zcli

# Logar no tenant Zendesk
zcli login -i
```

### 2. Configurar variáveis sensíveis

```bash
export SUNCO_KEY_ID="app_xxxxxxxxxxxx"
export SUNCO_KEY_SECRET="xxxxxxxxxxxxxxxxxxxxxxx"
export ZENDESK_SUBDOMAIN="subdomain-do-cliente"
```

### 3. Rodar instalador

```bash
cd zis
./install.sh
```

### 4. URL do webhook inbound

O script imprime ao final a URL que deve ser registrada no Shopify:

```
https://{subdomain}.zendesk.com/api/services/zis/inbound_webhooks/generic/ingest/shopify_sunco_bridge/shopify_order_paid_v1
```

Use o script `register-shopify-webhooks.ts` da versão Node.js (passando essa URL) ou
cadastre manualmente no Shopify Admin.

## Limitações conhecidas do ZIS (sinceridade técnica)

São pontos que vale você comunicar pro cliente caso essa seja a opção escolhida:

### 1. Validação HMAC do Shopify não é nativa
O ZIS não tem uma forma simples de validar HMAC `X-Shopify-Hmac-Sha256` antes de
processar o webhook. Alternativas:
- Aceitar o risco (segurança baseada em URL secreta/obscure).
- Usar IP allowlist do Shopify (lista pública e mantida pelo Shopify).
- Adicionar um shared secret na query string da URL e validar no Flow.

### 2. Sem fila persistente própria
ZIS tem retry automático em steps HTTP, mas não é uma fila persistente como
BullMQ/SQS. Se o Sunco ficar fora por muito tempo, alguns eventos podem ser
perdidos depois das tentativas.

### 3. Logs limitados
O painel ZIS mostra execuções de flows, mas a granularidade é menor que logs
estruturados próprios (pino/datadog). Debugar problemas intermitentes é mais
difícil.

### 4. DSL declarativa restritiva
Lógicas como "se cliente é VIP envia template A, senão B + adicional baseado em
TAG da Zendesk" começam a ficar pesadas no Flow. Para regras complexas, a versão
Node.js continua sendo melhor.

### 5. Vendor lock-in
Toda a integração fica acoplada ao Zendesk. Mudança de plataforma no futuro
exige reescrever do zero.

## Quando a versão ZIS faz sentido

- Cliente quer **mínima infraestrutura** e já paga Zendesk.
- Volume baixo a médio (até ~10k notificações/mês).
- Regras de negócio simples e estáveis.
- Time não tem perfil de manutenção de aplicação Node.js própria.
- Decisão estratégica de manter tudo dentro da plataforma Zendesk.

## Quando NÃO usar ZIS

- Volume alto com necessidade de fila resiliente.
- Lógica de negócio condicional complexa.
- Necessidade de validação HMAC rigorosa.
- Necessidade de logs/observabilidade detalhados.
- Risco de futuro multi-canal (SMS, e-mail, push) ou multi-tenant.

## Observação final

Mesmo a versão ZIS continua precisando que o **cliente forneça credenciais** (Shopify
Access Token + Sunco keys). A diferença é só **onde o middleware roda** — dentro do
ZIS ao invés de em um servidor próprio.
