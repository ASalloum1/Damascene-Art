import assert from 'node:assert/strict';
import test from 'node:test';
import {
  managementMovementMeta,
  treasuryDirectionLabel,
  treasuryMovementLabel,
  treasurySourceLabel,
} from './treasuryMovementLabels.mjs';

test('site cash funding uses the owner-approved name in both languages', () => {
  assert.equal(treasuryMovementLabel('site_cash_funding', 'ar'), 'تغذية من خزينة الإدارة');
  assert.equal(treasuryMovementLabel('site_cash_funding', 'en'), 'Funding from Management Treasury');
});

test('management legs and reversal legs resolve to their operation label', () => {
  assert.equal(treasuryMovementLabel('management_treasury_receipt', 'ar'), 'سحب إلى خزينة الإدارة');
  assert.equal(treasuryMovementLabel('management_treasury_site_funding', 'en'), 'Funding from Management Treasury');
  assert.equal(treasuryMovementLabel('treasury_movement_reversal', 'ar'), 'عكس حركة');
  assert.equal(managementMovementMeta('treasury_movement_reversal').tone, 'danger');
  assert.equal(managementMovementMeta('pos_sale'), null);
});

test('site movements and sources are readable, and unknown keys stay visible', () => {
  assert.equal(treasuryMovementLabel('pos_sale', 'en'), 'Confirmed in-store POS invoice');
  assert.equal(treasuryMovementLabel('store_expense_reversal', 'ar'), 'عكس مصروف المتجر');
  assert.equal(treasuryMovementLabel('store_expense_reversal', 'en'), 'Store expense reversal');
  assert.equal(treasurySourceLabel('in_store_sale', 'ar'), 'بيع حضوري');
  assert.equal(treasurySourceLabel('treasury_withdrawal', 'en'), 'Management treasury');
  assert.equal(treasuryMovementLabel('future_type', 'ar'), 'future_type');
  assert.equal(treasurySourceLabel(null, 'en'), '—');
});

test('direction labels follow the viewer language', () => {
  assert.equal(treasuryDirectionLabel('incoming', 'en'), 'Incoming');
  assert.equal(treasuryDirectionLabel('outgoing', 'ar'), 'خارج');
});
