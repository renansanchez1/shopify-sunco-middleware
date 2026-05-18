# Middleware Shopify → Sunshine Conversations (WhatsApp/Zendesk)

Middleware Node.js + TypeScript que recebe eventos da Shopify via webhook,
processa a lógica de negócio, e dispara notificações WhatsApp via API do
Sunshine Conversations (Zendesk).

**Duas opções de deploy:**
- 🐳 **Docker Compose** (recomendado para infra própria) — `docker-compose.yml`
- ☁️ **ZIS / Zendesk Integration Services** (sem infra própria) — pasta `zis/`

## Arquitetura (versão Node.js)

```
┌──────────┐   webhook    ┌─────────────────┐   enqueue   ┌─────────────┐
│ Shopify  │ ───────────► │  Express API    │ ──────────► │   Redis     │
└──────────┘   (HMAC)     │  /webhooks/...  │             │   (BullMQ)  │
                          └─────────────────┘             └──────┬──────┘
                                                                 │
                                                                 ▼
                          ┌─────────────────┐   API calls  ┌──────────────┐
                          │  Sunco / Meta   │ ◄─────────── │   Worker     │
                          │   (WhatsApp)    │              │  (BullMQ)    │
                          └─────────────────┘              └──────────────┘
```

**Separação API ↔ Worker:**
- A **API** valida HMAC, parseia o payload, aplica filtros simples e enfileira o job.
  Responde 200 pra Shopify em milissegundos.
- O **Worker** processa de forma assíncrona, com retry e backoff. Se o Sunco estiver
  fora do ar, o job tenta de novo automaticamente.

## Setup local

### Opção A — Docker Compose (mais simples)

```bash
# 1. Configurar credenciais
cp .env.example .env
# Editar .env

# 2. Subir tudo (Redis + API + Worker)
docker compose up -d

# 3. Conferir logs
docker compose logs -f

# 4. Registrar webhooks na Shopify
docker compose exec api npm run register-webhooks -- https://seu-host.com/webhooks/shopify
```

Para escalar workers horizontalmente:

```bash
docker compose up -d --scale worker=3
```

### Opção B — Sem Docker (desenvolvimento)

```bash
# 1. Instalar deps
npm install

# 2. Configurar variáveis
cp .env.example .env

# 3. Subir Redis local
docker run -d -p 6379:6379 redis:7-alpine

# 4. Em terminais separados
npm run dev      # API
npm run worker   # Worker

# 5. Registrar webhooks
npm run register-webhooks -- https://seu-host.com/webhooks/shopify
```

### Opção C — ZIS (Zendesk Integration Services)

Sem infraestrutura própria, tudo roda dentro da Zendesk. Veja `zis/README.md`
para detalhes, limitações e trade-offs.

## Testes

```bash
# Rodar todos os testes
npm test

# Modo watch (rodar de novo a cada mudança)
npm run test:watch

# Com coverage
npm run test:coverage
```

Cobertura:
- ✅ **HMAC validation** (5 testes — incluindo timing-safe compare e body alterado)
- ✅ **SuncoClient** (8 testes — mock de axios, upsert, conversation, template, erros)
- ✅ **Webhook endpoint** (9 testes — supertest, idempotência, filtros, formatação)

## Fluxo de uma notificação

1. Cliente compra na loja Shopify
2. Shopify dispara webhook (`orders/paid`) pro endpoint `/webhooks/shopify`
3. Middleware valida HMAC (`X-Shopify-Hmac-Sha256`)
4. Middleware enfileira job com `jobId = X-Shopify-Webhook-Id` (idempotência)
5. Worker pega o job:
   - `PUT /v2/apps/{appId}/users/{externalId}` → upsert user
   - `POST /v2/apps/{appId}/conversations` → cria/recupera conversation
   - `POST /v2/apps/{appId}/conversations/{id}/messages` → envia template
6. Sunco entrega pro WhatsApp/Meta → cliente recebe mensagem

## Segurança

- **HMAC validation** em todo webhook (timing-safe compare)
- **Credenciais Sunco** ficam só no servidor, nunca expostas pro cliente
- **Idempotência por jobId** previne duplicatas em reenvios
- **Variáveis sensíveis** via `.env` (nunca commitar)
- **Container runtime** roda como usuário não-root
- **Imagens com multi-stage build** (não publica deps de dev)

## Estrutura

```
shopify-sunco-middleware/
├── src/
│   ├── index.ts                          # API Express
│   ├── config/index.ts                   # Config type-safe
│   ├── routes/webhook.ts                 # POST /webhooks/shopify
│   ├── services/
│   │   ├── queue.ts                      # BullMQ + Redis
│   │   └── sunco.client.ts               # HTTP client Sunco
│   ├── workers/
│   │   └── notification.worker.ts        # Processa fila
│   ├── scripts/
│   │   └── register-shopify-webhooks.ts  # Registra webhooks via API
│   └── utils/
│       ├── logger.ts                     # pino
│       └── shopify-hmac.ts               # Validação HMAC
├── tests/                                # Testes unitários (Vitest)
│   ├── setup.ts
│   ├── routes/webhook.test.ts
│   ├── services/sunco.client.test.ts
│   └── utils/shopify-hmac.test.ts
├── zis/                                  # Alternativa ZIS
│   ├── job-specs/
│   ├── flows/
│   ├── connections/
│   ├── install.sh
│   └── README.md
├── Dockerfile                            # Multi-stage build
├── docker-compose.yml                    # API + Worker + Redis
├── .dockerignore
├── .env.example
├── package.json
├── tsconfig.json
└── vitest.config.ts
```

## Tópicos Shopify suportados

| Tópico               | Template disparado    |
|----------------------|-----------------------|
| `orders/create`      | `pedido_confirmado`   |
| `orders/paid`        | `pedido_confirmado`   |
| `fulfillments/create`| `pedido_enviado`      |


