import { Router, Request, Response } from 'express';
import { validateShopifyHmac } from '../utils/shopify-hmac';
import { notificationQueue, NotificationJob } from '../services/queue';
import { config } from '../config';
import { logger } from '../utils/logger';

const router = Router();

/**
 * Endpoint que recebe webhooks da Shopify.
 *
 * Importante:
 *  - express.raw() é usado pra preservar o body cru, necessário pra validar HMAC.
 *  - Respondemos 200 o mais rápido possível. O processamento real vai pra fila.
 *  - Idempotência é garantida pelo jobId = X-Shopify-Webhook-Id (Shopify reenvia em caso de falha).
 */
router.post(
  '/shopify',
  (req: Request, res: Response): void => {
    const rawBody = req.body as Buffer;
    const hmacHeader = req.header('x-shopify-hmac-sha256');
    const topic = req.header('x-shopify-topic') ?? '';
    const webhookId = req.header('x-shopify-webhook-id') ?? '';
    const shopDomain = req.header('x-shopify-shop-domain') ?? '';

    // 1. Validação HMAC
    if (!validateShopifyHmac(rawBody, hmacHeader)) {
      logger.warn({ topic, shopDomain }, 'HMAC inválido - rejeitando webhook');
      res.status(401).send('Invalid HMAC');
      return;
    }

    // 2. Parse do payload
    let payload: any;
    try {
      payload = JSON.parse(rawBody.toString('utf-8'));
    } catch {
      logger.error('Payload Shopify não é JSON válido');
      res.status(400).send('Invalid JSON');
      return;
    }

    // 3. Filtros de negócio
    if (!shouldNotify(topic, payload)) {
      logger.info({ topic, orderId: payload.id }, 'Pedido ignorado pelos filtros de negócio');
      res.status(200).send('Ignored');
      return;
    }

    // 4. Extração de dados relevantes
    const phone = extractPhone(payload);
    if (!phone) {
      logger.warn({ orderId: payload.id }, 'Pedido sem telefone - ignorando');
      res.status(200).send('No phone');
      return;
    }

    const job: NotificationJob = {
      webhookId,
      topic,
      orderId: payload.id,
      orderName: payload.name ?? `#${payload.order_number}`,
      customerPhone: phone,
      customerName: payload.customer?.first_name ?? 'Cliente',
      customerExternalId: String(payload.customer?.id ?? `guest-${payload.id}`),
      totalPrice: payload.total_price ?? '0.00',
      currency: payload.currency ?? 'BRL',
      trackingNumber: payload.fulfillments?.[0]?.tracking_number,
    };

    // 5. Enfileira (jobId garante idempotência - Shopify pode reenviar o mesmo webhook)
    notificationQueue
      .add('send-notification', job, { jobId: webhookId || `${topic}-${payload.id}` })
      .then(() => {
        logger.info({ webhookId, topic, orderId: payload.id }, 'Job enfileirado');
        res.status(200).send('Queued');
      })
      .catch((err) => {
        logger.error({ err }, 'Falha ao enfileirar job');
        res.status(500).send('Queue error');
      });
  }
);

/**
 * Regras de negócio simples - pode crescer conforme necessidade.
 */
function shouldNotify(topic: string, payload: any): boolean {
  // Ignora pedidos de teste
  if (payload.test === true) return false;

  // Filtro de valor mínimo
  const total = Number(payload.total_price ?? 0);
  if (total < config.rules.valorMinimo) return false;

  // Só notifica em tópicos que nos interessam
  const allowedTopics = ['orders/paid', 'orders/create', 'fulfillments/create'];
  return allowedTopics.includes(topic);
}

/**
 * Extrai telefone do payload e formata pro padrão E.164 que a Meta exige.
 * Em produção, vale uma biblioteca tipo libphonenumber pra cobrir mais casos.
 */
function extractPhone(payload: any): string | null {
  const raw =
    payload.customer?.phone ??
    payload.shipping_address?.phone ??
    payload.billing_address?.phone;

  if (!raw) return null;

  // Remove tudo que não for dígito
  const digits = String(raw).replace(/\D/g, '');

  // Adiciona DDI Brasil se não tiver
  if (digits.length === 11) return `+55${digits}`;
  if (digits.length === 13 && digits.startsWith('55')) return `+${digits}`;
  if (digits.startsWith('+')) return digits;

  return digits.length >= 10 ? `+${digits}` : null;
}

export default router;
