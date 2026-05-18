import { describe, it, expect } from 'vitest';
import crypto from 'crypto';
import { validateShopifyHmac } from '../../src/utils/shopify-hmac';

describe('validateShopifyHmac', () => {
  const SECRET = 'test_webhook_secret_123';

  function generateValidHmac(body: Buffer): string {
    return crypto.createHmac('sha256', SECRET).update(body).digest('base64');
  }

  it('aceita HMAC válido', () => {
    const body = Buffer.from(JSON.stringify({ id: 123, total_price: '100.00' }));
    const hmac = generateValidHmac(body);

    expect(validateShopifyHmac(body, hmac)).toBe(true);
  });

  it('rejeita HMAC inválido', () => {
    const body = Buffer.from(JSON.stringify({ id: 123 }));
    const hmacInvalido = 'invalido_hmac_123';

    expect(validateShopifyHmac(body, hmacInvalido)).toBe(false);
  });

  it('rejeita quando HMAC é undefined', () => {
    const body = Buffer.from('{}');
    expect(validateShopifyHmac(body, undefined)).toBe(false);
  });

  it('rejeita quando body foi alterado (HMAC original)', () => {
    const bodyOriginal = Buffer.from(JSON.stringify({ id: 123 }));
    const hmac = generateValidHmac(bodyOriginal);

    // Atacante tenta enviar payload alterado com o HMAC original
    const bodyAlterado = Buffer.from(JSON.stringify({ id: 999 }));

    expect(validateShopifyHmac(bodyAlterado, hmac)).toBe(false);
  });

  it('rejeita HMAC com tamanho diferente (timing-safe compare)', () => {
    const body = Buffer.from('{}');
    const hmacCurto = 'abc';

    expect(validateShopifyHmac(body, hmacCurto)).toBe(false);
  });
});
