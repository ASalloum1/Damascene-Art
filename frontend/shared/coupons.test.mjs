import assert from 'node:assert/strict';
import test from 'node:test';
import { couponFormFromCoupon, couponPayload, formatCouponValue } from './coupons.mjs';

test('a fixed discount reads like every other staff amount', () => {
  assert.equal(formatCouponValue({ type: 'fixed', value: 5 }), '$5');
  assert.equal(formatCouponValue({ type: 'fixed', value: '12.5' }), '$12.50');
  assert.equal(formatCouponValue({ type: 'fixed', value: '1000.00' }), '$1,000');
  assert.equal(formatCouponValue({ type: 'fixed', value: 1250.5 }), '$1,250.50');
});

test('a percentage keeps its sign after the number', () => {
  assert.equal(formatCouponValue({ type: 'percentage', value: '10.00' }), '10%');
  assert.equal(formatCouponValue({ type: 'percentage', value: 12.5 }), '12.50%');
});

test('the form and the request keep the plain number', () => {
  const form = couponFormFromCoupon({ name: 'خصم', code: 'EID', type: 'fixed', value: '1250.50', audience: 'public', is_active: true });
  assert.equal(form.value, '1250.50');
  assert.equal(couponPayload(form).value, 1250.5);
});
