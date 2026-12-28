import assert from 'node:assert/strict';
import test from 'node:test';
import { EMPTY_COUPON_FORM, couponCopy, couponFormFromCoupon, couponPayload, couponRows, formatCouponValue, matchesCoupon, validateCouponForm } from './coupons.mjs';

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

const coupon = (id, code, is_active, created_at, audience = 'public') => ({ id, code, name: code, audience, is_active, created_at, customers: [] });

test('coupons in force come first, then the newest', () => {
  const rows = couponRows([coupon(1, 'OLD', true, '2026-01-01'), coupon(2, 'OFF', false, '2026-12-01'), coupon(1, 'VIP', true, '2026-06-01', 'vip')], null);
  assert.deepEqual(rows.map((row) => row.code), ['VIP', 'OLD', 'OFF']);
  // Public and VIP coupons count their ids apart.
  assert.deepEqual(rows.map((row) => row.id), ['vip-1', 'public-1', 'public-2']);
});

test('a coupon switched off keeps its place until the page is opened again', () => {
  const before = couponRows([coupon(1, 'ONE', true, '2026-01-01'), coupon(2, 'TWO', true, '2026-02-01')], null);
  const after = [coupon(1, 'ONE', true, '2026-01-01'), coupon(2, 'TWO', false, '2026-02-01')];
  assert.deepEqual(couponRows(after, before).map((row) => row.code), ['TWO', 'ONE']);
  assert.deepEqual(couponRows(after, null).map((row) => row.code), ['ONE', 'TWO']);
});

test('the search reads the code, the name and the customer', () => {
  const vip = { ...coupon(1, 'LAYAN15', true, '2026-01-01', 'vip'), name: 'هدية لعميلة دائمة', customers: [{ id: 3, name: 'ليان الحسيني' }] };
  for (const typed of ['layan', 'هديه', 'الحسيني', '  ']) assert.equal(matchesCoupon(vip, typed), true, typed);
  assert.equal(matchesCoupon(vip, 'EID'), false);
});

test('a percentage is from 1 to 100, and a fixed discount is an amount of money', () => {
  const copy = couponCopy(false);
  const wrong = (type, value) => validateCouponForm({ ...EMPTY_COUPON_FORM, name: 'خصم', code: 'EID', type, value }, copy).value;
  for (const value of ['1', '12.5', '100']) assert.equal(wrong('percentage', value), undefined, value);
  for (const value of ['0', '0.5', '100.5']) assert.equal(wrong('percentage', value), copy.errors.percentageRange, value);
  assert.equal(wrong('fixed', '0.5'), undefined);
  for (const value of ['0', '-3', '5.555']) assert.equal(wrong('fixed', value), copy.errors.valuePositive, value);
  assert.equal(wrong('fixed', ''), copy.errors.valueRequired);
});
