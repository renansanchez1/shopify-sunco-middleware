/**
 * Setup global de testes.
 * Define variáveis de ambiente para que o config carregue sem erro.
 */
process.env.NODE_ENV = 'test';
process.env.SHOPIFY_WEBHOOK_SECRET = 'test_webhook_secret_123';
process.env.SHOPIFY_STORE_DOMAIN = 'loja-teste.myshopify.com';
process.env.SHOPIFY_ACCESS_TOKEN = 'shpat_test_token';
process.env.SUNCO_APP_ID = 'test_app_id';
process.env.SUNCO_KEY_ID = 'test_key_id';
process.env.SUNCO_KEY_SECRET = 'test_key_secret';
process.env.SUNCO_INTEGRATION_ID = 'test_integration_id';
process.env.TEMPLATE_PEDIDO_CONFIRMADO = 'pedido_confirmado';
process.env.TEMPLATE_PEDIDO_ENVIADO = 'pedido_enviado';
process.env.REDIS_HOST = 'localhost';
process.env.REDIS_PORT = '6379';
