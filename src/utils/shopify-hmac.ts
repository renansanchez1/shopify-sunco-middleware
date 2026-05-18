import crypto from 'crypto';
import { config } from '../config';

/**
 * Valida a assinatura HMAC enviada pela Shopify no header X-Shopify-Hmac-Sha256.
 * Sem essa validação, qualquer um pode enviar requisições falsas para o endpoint.
 *
 * Importante: a comparação tem que ser timing-safe pra evitar timing attacks.
 */
export function validateShopifyHmac(rawBody: Buffer, hmacHeader: string | undefined): boolean {
  if (!hmacHeader) return false;

  const computedHmac = crypto
    .createHmac('sha256', config.shopify.webhookSecret)
    .update(rawBody)
    .digest('base64');

  try {
    return crypto.timingSafeEqual(Buffer.from(computedHmac), Buffer.from(hmacHeader));
  } catch {
    return false;
  }
}
