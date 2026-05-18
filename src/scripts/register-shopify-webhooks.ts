import axios from 'axios';
import { config } from '../config';
import { logger } from '../utils/logger';

/**
 * Registra os webhooks da Shopify via Admin API.
 *
 * Esse script é executado UMA VEZ na configuração inicial, ou sempre que
 * mudar a URL do middleware. O cliente não precisa entrar no painel da Shopify.
 *
 * Uso: npm run register-webhooks -- https://seu-middleware.com/webhooks/shopify
 */

const TOPICS = ['orders/paid', 'orders/create', 'fulfillments/create'];

async function registerWebhooks() {
  const webhookUrl = process.argv[2];
  if (!webhookUrl) {
    console.error('Uso: npm run register-webhooks -- <URL_DO_MIDDLEWARE>');
    process.exit(1);
  }

  const shopify = axios.create({
    baseURL: `https://${config.shopify.storeDomain}/admin/api/${config.shopify.apiVersion}`,
    headers: {
      'X-Shopify-Access-Token': config.shopify.accessToken,
      'Content-Type': 'application/json',
    },
  });

  // Lista webhooks existentes pra evitar duplicação
  const { data: existingData } = await shopify.get('/webhooks.json');
  const existing = existingData.webhooks ?? [];

  for (const topic of TOPICS) {
    const already = existing.find(
      (w: any) => w.topic === topic && w.address === webhookUrl
    );

    if (already) {
      logger.info({ topic }, 'Webhook já registrado, pulando');
      continue;
    }

    try {
      const { data } = await shopify.post('/webhooks.json', {
        webhook: {
          topic,
          address: webhookUrl,
          format: 'json',
        },
      });
      logger.info({ topic, id: data.webhook?.id }, 'Webhook registrado com sucesso');
    } catch (err: any) {
      logger.error(
        { topic, status: err.response?.status, data: err.response?.data },
        'Erro ao registrar webhook'
      );
    }
  }

  logger.info('Registro de webhooks concluído');
}

registerWebhooks().catch((err) => {
  logger.error({ err }, 'Erro fatal no registro');
  process.exit(1);
});
