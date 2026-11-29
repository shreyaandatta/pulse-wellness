import crypto from 'node:crypto';
import { beforeAll, describe, expect, it, vi } from 'vitest';

let rzp;
beforeAll(async () => {
  vi.stubEnv('RAZORPAY_KEY_SECRET', 'test-secret');
  vi.resetModules();
  rzp = await import('../server/razorpay.js');
});
const sign = (body, secret) => crypto.createHmac('sha256', secret).update(body).digest('hex');
const order = (over = {}) => ({ amount: 4900, currency: 'INR', notes: { user_id: 'u1', pack: 'pack-s' }, ...over });

describe('signatures', () => {
  it('accepts a genuine order payment and nothing else', () => {
    const s = sign('order_1|pay_1', 'test-secret');
    expect(rzp.verifyOrderPayment('order_1', 'pay_1', s)).toBe(true);
    expect(rzp.verifyOrderPayment('order_2', 'pay_1', s)).toBe(false);
    expect(rzp.verifyOrderPayment('order_1', 'pay_1', 'short')).toBe(false);
    expect(rzp.verifyOrderPayment('order_1', 'pay_1', undefined)).toBe(false);
  });
  it('rejects a webhook when no secret is configured', () => {
    expect(rzp.verifySignature('{}', sign('{}', ''), '')).toBe(false);
    expect(rzp.verifySignature('{}', sign('{}', 'w'), 'w')).toBe(true);
  });
});

describe('packForOrder', () => {
  it('returns the pack that was paid for', () => expect(rzp.packForOrder(order(), 'u1').sparks).toBe(500));
  it('refuses another account, so one payment cannot credit two wallets', () => expect(rzp.packForOrder(order(), 'u2')).toBeNull());
  it('refuses a small payment labelled as a large pack', () => {
    expect(rzp.packForOrder(order({ notes: { user_id: 'u1', pack: 'pack-xl' } }), 'u1')).toBeNull();
  });
  it('refuses unknown packs, other currencies and missing orders', () => {
    for (const pack of ['nope', 'constructor', undefined]) expect(rzp.packForOrder(order({ notes: { user_id: 'u1', pack } }), 'u1')).toBeNull();
    expect(rzp.packForOrder(order({ currency: 'USD' }), 'u1')).toBeNull();
    expect(rzp.packForOrder(undefined, 'u1')).toBeNull();
    expect(rzp.packForOrder(order({ notes: {} }), undefined)).toBeNull();
  });
});
