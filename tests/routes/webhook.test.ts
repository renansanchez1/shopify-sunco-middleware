import { describe, it, expect, vi, beforeEach } from 'vitest';
import crypto from 'crypto';
import express from 'express';
import request from 'supertest';

// Mocka a fila ANTES de importar o router (evita conexão Redis nos testes)
vi.mock('../../src/services/queue', () => ({
  notificationQueue: {
    add: vi.fn().mockResolvedValue({ id: 'job_123' }),
  },
}));

import webhookRouter from '../../src/routes/webhook';
import { notificationQueue } from '../../src/services/queue';

const WEBHOOK_SECRET = 'test_webhook_secret_123';

/**
 * Helper: calcula HMAC sobre a string EXATA que vai pro corpo da requisição.
 * Importante usar string (não Buffer) para evitar reserialização pelo supertest.
 */
function signString(payload: string): string {
  return crypto.createHmac('sha256', WEBHOOK_SECRET).update(payload).digest('base64');
}

function buildApp() {
  const app = express();
  app.use(
    '/webhooks',
    express.raw({ type: 'application/json', limit: '5mb' }),
    webhookRouter
  );
  return app;
}

/**
 * Helper para enviar payload com HMAC válido.
 * Calcula o HMAC sobre a string serializada e envia essa mesma string.
 */
async function postWebhook(
  app: express.Express,
  payload: object,
  headers: Record<string, string> = {}
) {
  const body = JSON.stringify(payload);
  const req = request(app)
    .post('/webhooks/shopify')
    .set('Content-Type', 'application/json')
    .set('X-Shopify-Hmac-Sha256', signString(body));

  for (const [key, value] of Object.entries(headers)) {
    req.set(key, value);
  }

  return req.send(body);
}

describe('POST /webhooks/shopify', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const validOrderPayload = {
    id: 5001,
    name: '#1001',
    order_number: 1001,
    total_price: '250.00',
    currency: 'BRL',
    test: false,
    customer: {
      id: 9001,
      first_name: 'Maria',
      phone: '11999998888',
    },
  };

  it('rejeita webhook sem HMAC com 401', async () => {
    const app = buildApp();
    const response = await request(app)
      .post('/webhooks/shopify')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify(validOrderPayload));

    expect(response.status).toBe(401);
    expect(notificationQueue.add).not.toHaveBeenCalled();
  });

  it('rejeita webhook com HMAC inválido', async () => {
    const app = buildApp();
    const response = await request(app)
      .post('/webhooks/shopify')
      .set('Content-Type', 'application/json')
      .set('X-Shopify-Hmac-Sha256', 'assinatura_falsa')
      .set('X-Shopify-Topic', 'orders/paid')
      .send(JSON.stringify(validOrderPayload));

    expect(response.status).toBe(401);
    expect(notificationQueue.add).not.toHaveBeenCalled();
  });

  it('aceita webhook válido e enfileira job', async () => {
    const app = buildApp();

    const response = await postWebhook(app, validOrderPayload, {
      'X-Shopify-Topic': 'orders/paid',
      'X-Shopify-Webhook-Id': 'webhook_abc_123',
      'X-Shopify-Shop-Domain': 'loja-teste.myshopify.com',
    });

    expect(response.status).toBe(200);
    expect(notificationQueue.add).toHaveBeenCalledOnce();

    const [, jobData, jobOptions] = (notificationQueue.add as any).mock.calls[0];
    expect(jobData).toMatchObject({
      orderId: 5001,
      orderName: '#1001',
      customerName: 'Maria',
      customerPhone: '+5511999998888',
      customerExternalId: '9001',
      topic: 'orders/paid',
    });
    expect(jobOptions.jobId).toBe('webhook_abc_123');
  });

  it('ignora pedidos de teste (test: true)', async () => {
    const app = buildApp();
    const testOrder = { ...validOrderPayload, test: true };

    const response = await postWebhook(app, testOrder, {
      'X-Shopify-Topic': 'orders/paid',
    });

    expect(response.status).toBe(200);
    expect(response.text).toBe('Ignored');
    expect(notificationQueue.add).not.toHaveBeenCalled();
  });

  it('ignora tópicos não suportados', async () => {
    const app = buildApp();

    const response = await postWebhook(app, validOrderPayload, {
      'X-Shopify-Topic': 'products/update',
    });

    expect(response.status).toBe(200);
    expect(response.text).toBe('Ignored');
    expect(notificationQueue.add).not.toHaveBeenCalled();
  });

  it('ignora pedidos sem telefone', async () => {
    const app = buildApp();
    const sansPhone = {
      ...validOrderPayload,
      customer: { id: 9001, first_name: 'Maria', phone: null },
    };

    const response = await postWebhook(app, sansPhone, {
      'X-Shopify-Topic': 'orders/paid',
    });

    expect(response.status).toBe(200);
    expect(response.text).toBe('No phone');
    expect(notificationQueue.add).not.toHaveBeenCalled();
  });

  it('formata telefone BR (11 dígitos) para E.164', async () => {
    const app = buildApp();

    await postWebhook(app, validOrderPayload, {
      'X-Shopify-Topic': 'orders/paid',
    });

    const jobData = (notificationQueue.add as any).mock.calls[0][1];
    expect(jobData.customerPhone).toBe('+5511999998888');
  });

  it('usa X-Shopify-Webhook-Id como jobId para idempotência', async () => {
    const app = buildApp();

    await postWebhook(app, validOrderPayload, {
      'X-Shopify-Topic': 'orders/paid',
      'X-Shopify-Webhook-Id': 'unique_id_42',
    });

    const jobOptions = (notificationQueue.add as any).mock.calls[0][2];
    expect(jobOptions.jobId).toBe('unique_id_42');
  });

  it('extrai telefone do shipping_address quando customer não tem', async () => {
    const app = buildApp();
    const orderWithShippingPhone = {
      ...validOrderPayload,
      customer: { id: 9001, first_name: 'João', phone: null },
      shipping_address: { phone: '11977776666' },
    };

    await postWebhook(app, orderWithShippingPhone, {
      'X-Shopify-Topic': 'orders/paid',
    });

    const jobData = (notificationQueue.add as any).mock.calls[0][1];
    expect(jobData.customerPhone).toBe('+5511977776666');
  });
});
