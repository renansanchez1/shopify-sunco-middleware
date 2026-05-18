import { describe, it, expect, vi, beforeEach } from 'vitest';
import axios, { AxiosError } from 'axios';
import { SuncoClient } from '../../src/services/sunco.client';

// Mock do axios em nível de módulo
vi.mock('axios');

describe('SuncoClient', () => {
  let client: SuncoClient;
  let mockHttp: { put: ReturnType<typeof vi.fn>; post: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    mockHttp = {
      put: vi.fn(),
      post: vi.fn(),
    };

    // Quando o SuncoClient instanciar via axios.create, retorna nosso mock
    (axios.create as any) = vi.fn(() => mockHttp);
    client = new SuncoClient();
  });

  describe('upsertUser', () => {
    it('faz PUT no endpoint correto com profile do usuário', async () => {
      mockHttp.put.mockResolvedValueOnce({
        data: { user: { id: 'user_abc123' } },
      });

      const result = await client.upsertUser({
        externalId: 'customer_999',
        phone: '+5511999999999',
        firstName: 'Maria',
        lastName: 'Silva',
      });

      expect(mockHttp.put).toHaveBeenCalledWith('/users/customer_999', {
        profile: {
          givenName: 'Maria',
          surname: 'Silva',
          locale: 'pt-BR',
        },
      });
      expect(result.userId).toBe('user_abc123');
    });

    it('aceita user sem lastName', async () => {
      mockHttp.put.mockResolvedValueOnce({
        data: { user: { id: 'user_xyz' } },
      });

      await client.upsertUser({
        externalId: 'customer_500',
        phone: '+5511888888888',
        firstName: 'João',
      });

      expect(mockHttp.put).toHaveBeenCalledWith(
        '/users/customer_500',
        expect.objectContaining({
          profile: expect.objectContaining({ surname: '' }),
        })
      );
    });

    it('propaga erro quando API do Sunco retorna 4xx', async () => {
      const error = new AxiosError('Bad Request');
      error.response = { status: 400, data: { error: 'invalid_phone' } } as any;
      mockHttp.put.mockRejectedValueOnce(error);

      await expect(
        client.upsertUser({
          externalId: 'customer_1',
          phone: 'numero_invalido',
          firstName: 'Test',
        })
      ).rejects.toThrow();
    });
  });

  describe('ensureConversation', () => {
    it('cria conversation personal com o user', async () => {
      mockHttp.post.mockResolvedValueOnce({
        data: { conversation: { id: 'conv_abc123' } },
      });

      const result = await client.ensureConversation({
        userExternalId: 'customer_999',
      });

      expect(mockHttp.post).toHaveBeenCalledWith('/conversations', {
        type: 'personal',
        participants: [
          {
            userExternalId: 'customer_999',
            subscribeSDKClient: false,
          },
        ],
      });
      expect(result.conversationId).toBe('conv_abc123');
    });
  });

  describe('sendWhatsAppTemplate', () => {
    it('envia template com componentes quando há parâmetros', async () => {
      mockHttp.post.mockResolvedValueOnce({ data: {} });

      await client.sendWhatsAppTemplate({
        conversationId: 'conv_abc',
        templateName: 'pedido_confirmado',
        templateParameters: ['Maria', '#1001', 'BRL 250.00'],
      });

      expect(mockHttp.post).toHaveBeenCalledWith(
        '/conversations/conv_abc/messages',
        expect.objectContaining({
          author: { role: 'appMaker' },
          content: { type: 'text', text: 'fallback' },
          override: {
            whatsapp: {
              payload: expect.objectContaining({
                type: 'template',
                template: expect.objectContaining({
                  name: 'pedido_confirmado',
                  language: {
                    policy: 'deterministic',
                    code: 'pt_BR',
                  },
                  components: [
                    {
                      type: 'body',
                      parameters: [
                        { type: 'text', text: 'Maria' },
                        { type: 'text', text: '#1001' },
                        { type: 'text', text: 'BRL 250.00' },
                      ],
                    },
                  ],
                }),
              }),
            },
          },
        })
      );
    });

    it('envia template sem componentes quando não há parâmetros', async () => {
      mockHttp.post.mockResolvedValueOnce({ data: {} });

      await client.sendWhatsAppTemplate({
        conversationId: 'conv_xyz',
        templateName: 'template_simples',
        templateParameters: [],
      });

      const callArgs = mockHttp.post.mock.calls[0][1];
      expect(callArgs.override.whatsapp.payload.template.components).toEqual([]);
    });

    it('propaga erro quando entrega falha', async () => {
      const error = new AxiosError('Server Error');
      error.response = { status: 500 } as any;
      mockHttp.post.mockRejectedValueOnce(error);

      await expect(
        client.sendWhatsAppTemplate({
          conversationId: 'conv_abc',
          templateName: 'template_x',
          templateParameters: [],
        })
      ).rejects.toThrow();
    });
  });
});
