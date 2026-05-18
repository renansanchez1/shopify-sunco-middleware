import axios, { AxiosInstance, AxiosError } from 'axios';
import { config } from '../config';
import { logger } from '../utils/logger';

/**
 * Cliente do Sunshine Conversations (Sunco).
 *
 * Fluxo pra enviar template WhatsApp pra um usuário que ainda não existe:
 *   1. Upsert do user (PUT /apps/{appId}/users/{externalId})
 *   2. Criar ou buscar conversation (POST /apps/{appId}/conversations)
 *   3. Enviar mensagem com override.whatsapp.payload contendo o template
 */
export class SuncoClient {
  private http: AxiosInstance;

  constructor() {
    this.http = axios.create({
      baseURL: `${config.sunco.baseUrl}/v2/apps/${config.sunco.appId}`,
      auth: {
        username: config.sunco.keyId,
        password: config.sunco.keySecret,
      },
      timeout: 15000,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  /**
   * Cria ou atualiza um user no Sunco.
   * O externalId costuma ser o customer_id da Shopify, garantindo unicidade.
   */
  async upsertUser(params: {
    externalId: string;
    phone: string;
    firstName: string;
    lastName?: string;
  }): Promise<{ userId: string }> {
    const { externalId, phone, firstName, lastName } = params;

    try {
      const { data } = await this.http.put(`/users/${externalId}`, {
        profile: {
          givenName: firstName,
          surname: lastName ?? '',
          locale: 'pt-BR',
        },
      });

      logger.debug({ externalId, userId: data.user?.id }, 'User upserted no Sunco');
      return { userId: data.user.id };
    } catch (err) {
      this.handleError(err, 'upsertUser', { externalId, phone });
      throw err;
    }
  }

  /**
   * Cria uma conversation do tipo personal entre o cliente e o canal WhatsApp.
   * Se já existir, o Sunco retorna a existente.
   */
  async ensureConversation(params: {
    userExternalId: string;
  }): Promise<{ conversationId: string }> {
    try {
      const { data } = await this.http.post('/conversations', {
        type: 'personal',
        participants: [
          {
            userExternalId: params.userExternalId,
            subscribeSDKClient: false,
          },
        ],
      });

      logger.debug(
        { userExternalId: params.userExternalId, conversationId: data.conversation?.id },
        'Conversation criada/recuperada'
      );
      return { conversationId: data.conversation.id };
    } catch (err) {
      this.handleError(err, 'ensureConversation', { userExternalId: params.userExternalId });
      throw err;
    }
  }

  /**
   * Envia mensagem com template WhatsApp.
   *
   * O texto "fallback" no nível raiz é exigido pelo Sunco mas ignorado no canal WhatsApp,
   * que usa o override.whatsapp.payload pra disparar o template aprovado pela Meta.
   */
  async sendWhatsAppTemplate(params: {
    conversationId: string;
    templateName: string;
    templateParameters: string[];
  }): Promise<void> {
    const { conversationId, templateName, templateParameters } = params;

    const payload = {
      author: { role: 'appMaker' },
      content: {
        type: 'text',
        text: 'fallback',
      },
      override: {
        whatsapp: {
          payload: {
            type: 'template',
            template: {
              name: templateName,
              language: {
                policy: 'deterministic',
                code: config.templates.language,
              },
              components: templateParameters.length
                ? [
                    {
                      type: 'body',
                      parameters: templateParameters.map((value) => ({ type: 'text', text: value })),
                    },
                  ]
                : [],
            },
          },
        },
      },
    };

    try {
      await this.http.post(`/conversations/${conversationId}/messages`, payload);
      logger.info({ conversationId, templateName }, 'Template WhatsApp enviado com sucesso');
    } catch (err) {
      this.handleError(err, 'sendWhatsAppTemplate', { conversationId, templateName });
      throw err;
    }
  }

  private handleError(err: unknown, operation: string, context: Record<string, unknown>) {
    if (err instanceof AxiosError) {
      logger.error(
        {
          operation,
          context,
          status: err.response?.status,
          data: err.response?.data,
        },
        'Erro ao chamar Sunco API'
      );
    } else {
      logger.error({ operation, context, err }, 'Erro inesperado ao chamar Sunco');
    }
  }
}

export const suncoClient = new SuncoClient();
