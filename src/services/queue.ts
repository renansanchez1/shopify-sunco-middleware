import { Queue } from 'bullmq';
import IORedis from 'ioredis';
import { config } from '../config';

export const redisConnection = new IORedis({
  host: config.redis.host,
  port: config.redis.port,
  maxRetriesPerRequest: null,
});

export interface NotificationJob {
  webhookId: string;
  topic: string;
  orderId: number;
  orderName: string;
  customerPhone: string;
  customerName: string;
  customerExternalId: string;
  totalPrice: string;
  currency: string;
  trackingNumber?: string;
}

/**
 * Fila de notificações WhatsApp.
 * - removeOnComplete: limpa jobs concluídos pra não inchar o Redis
 * - attempts: até 5 tentativas com backoff exponencial
 * - jobId baseado no webhookId garante idempotência
 */
export const notificationQueue = new Queue<NotificationJob>('whatsapp-notifications', {
  connection: redisConnection,
  defaultJobOptions: {
    attempts: 5,
    backoff: { type: 'exponential', delay: 2000 },
    removeOnComplete: { count: 1000, age: 24 * 3600 },
    removeOnFail: { count: 5000 },
  },
});
