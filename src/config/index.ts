import dotenv from 'dotenv';

dotenv.config();

function required(key: string): string {
  const value = process.env[key];
  if (!value) {
    throw new Error(`Variável de ambiente obrigatória não definida: ${key}`);
  }
  return value;
}

export const config = {
  server: {
    port: Number(process.env.PORT ?? 3000),
    env: process.env.NODE_ENV ?? 'development',
  },
  redis: {
    host: process.env.REDIS_HOST ?? 'localhost',
    port: Number(process.env.REDIS_PORT ?? 6379),
  },
  shopify: {
    webhookSecret: required('SHOPIFY_WEBHOOK_SECRET'),
    storeDomain: required('SHOPIFY_STORE_DOMAIN'),
    accessToken: required('SHOPIFY_ACCESS_TOKEN'),
    apiVersion: process.env.SHOPIFY_API_VERSION ?? '2024-10',
  },
  sunco: {
    baseUrl: process.env.SUNCO_API_BASE_URL ?? 'https://api.smooch.io',
    appId: required('SUNCO_APP_ID'),
    keyId: required('SUNCO_KEY_ID'),
    keySecret: required('SUNCO_KEY_SECRET'),
    integrationId: required('SUNCO_INTEGRATION_ID'),
  },
  templates: {
    pedidoConfirmado: process.env.TEMPLATE_PEDIDO_CONFIRMADO ?? 'pedido_confirmado',
    pedidoEnviado: process.env.TEMPLATE_PEDIDO_ENVIADO ?? 'pedido_enviado',
    language: process.env.TEMPLATE_LANGUAGE ?? 'pt_BR',
  },
  rules: {
    valorMinimo: Number(process.env.NOTIFICACAO_VALOR_MINIMO ?? 0),
  },
};
