import pino from 'pino';
import { config } from '../config';

export const logger = pino({
  level: process.env.LOG_LEVEL ?? 'info',
  transport:
    config.server.env === 'development'
      ? { target: 'pino-pretty', options: { colorize: true } }
      : undefined,
});
