import { Worker, Job } from 'bullmq';
import { redisConnection, NotificationJob } from '../services/queue';
import { suncoClient } from '../services/sunco.client';
import { config } from '../config';
import { logger } from '../utils/logger';

/**
 * Worker que processa a fila de notificações.
 *
 * Orquestração:
 *   1. Upsert do user no Sunco (idempotente)
 *   2. Garante que existe conversation aberta
 *   3. Dispara template WhatsApp via override.whatsapp.payload
 *
 * Em caso de falha, BullMQ aplica backoff exponencial (até 5 tentativas).
 * Se todas falharem, job vai pra fila de "failed" pra análise manual.
 */
const worker = new Worker<NotificationJob>(
  'whatsapp-notifications',
  async (job: Job<NotificationJob>) => {
    const data = job.data;
    const log = logger.child({ jobId: job.id, orderId: data.orderId, topic: data.topic });

    log.info('Processando notificação');

    // 1. Upsert user
    const [firstName, ...rest] = data.customerName.split(' ');
    await suncoClient.upsertUser({
      externalId: data.customerExternalId,
      phone: data.customerPhone,
      firstName: firstName ?? 'Cliente',
      lastName: rest.join(' '),
    });

    // 2. Ensure conversation
    const { conversationId } = await suncoClient.ensureConversation({
      userExternalId: data.customerExternalId,
    });

    // 3. Dispara template apropriado
    const { templateName, params } = buildTemplate(data);

    await suncoClient.sendWhatsAppTemplate({
      conversationId,
      templateName,
      templateParameters: params,
    });

    log.info({ templateName }, 'Notificação enviada com sucesso');
  },
  {
    connection: redisConnection,
    concurrency: 10,
  }
);

/**
 * Mapeia evento Shopify → template WhatsApp + parâmetros.
 * Aqui fica a "lógica de negócio" que diferenciaria as notificações.
 */
function buildTemplate(data: NotificationJob): { templateName: string; params: string[] } {
  switch (data.topic) {
    case 'orders/paid':
    case 'orders/create':
      return {
        templateName: config.templates.pedidoConfirmado,
        params: [
          data.customerName,
          data.orderName,
          `${data.currency} ${data.totalPrice}`,
        ],
      };

    case 'fulfillments/create':
      return {
        templateName: config.templates.pedidoEnviado,
        params: [
          data.customerName,
          data.orderName,
          data.trackingNumber ?? 'em breve disponível',
        ],
      };

    default:
      throw new Error(`Tópico não suportado: ${data.topic}`);
  }
}

worker.on('completed', (job) => {
  logger.info({ jobId: job.id }, 'Job concluído');
});

worker.on('failed', (job, err) => {
  logger.error(
    { jobId: job?.id, attempts: job?.attemptsMade, err: err.message },
    'Job falhou'
  );
});

logger.info('Worker de notificações iniciado');

// Graceful shutdown
process.on('SIGTERM', async () => {
  logger.info('SIGTERM recebido - encerrando worker');
  await worker.close();
  process.exit(0);
});
