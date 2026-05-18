import express from 'express';
import pinoHttp from 'pino-http';
import webhookRouter from './routes/webhook';
import { config } from './config';
import { logger } from './utils/logger';

const app = express();

// Logging HTTP estruturado
app.use(pinoHttp({ logger }));

// Healthcheck (importante pra load balancer / k8s)
app.get('/health', (_req, res) => {
  res.status(200).json({ status: 'ok', uptime: process.uptime() });
});

// O endpoint de webhook precisa do body cru pra validar HMAC, por isso
// usamos express.raw aqui antes de qualquer outro parser JSON.
app.use(
  '/webhooks',
  express.raw({ type: 'application/json', limit: '5mb' }),
  webhookRouter
);

// Tratamento global de erro
app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  logger.error({ err }, 'Erro não tratado');
  res.status(500).json({ error: 'Internal server error' });
});

app.listen(config.server.port, () => {
  logger.info({ port: config.server.port, env: config.server.env }, 'Servidor iniciado');
});

// Graceful shutdown
process.on('SIGTERM', () => {
  logger.info('SIGTERM recebido - encerrando servidor');
  process.exit(0);
});
