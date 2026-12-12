// PROTOTYPE ONLY (#245, round 3). Owner decision 57: each period's figures equal the sum of
// its own rows, and the periods together hold every acceptance and every amount received.
// Run: node --test frontend/shared/specialRequestsPrototype/requestsLog.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildStandInRequests, collectedAmount } from './requestsModel.js';
import { allEvents, periodLog, periodsUpToNow } from './requestsLog.js';

const requests = buildStandInRequests();

for (const unit of ['week', 'month']) {
  test(`every ${unit}: figures are the sums of its rows`, () => {
    for (const period of periodsUpToNow(requests, unit)) {
      const log = periodLog(requests, period);
      const sum = (kind) => log.rows.filter((e) => e.kind === kind).reduce((total, e) => total + e.amount, 0);
      const count = (kind) => log.rows.filter((e) => e.kind === kind).length;
      assert.equal(log.collected, sum('collected'), period.key);
      assert.equal(log.agreed, sum('accepted'), period.key);
      assert.equal(log.accepted, count('accepted'), period.key);
      for (const kind of ['rejected', 'closed', 'cancelled']) assert.equal(log[kind], count(kind), `${period.key} ${kind}`);
      assert.equal(log.money.length + log.endings.length, log.rows.length, period.key);
    }
  });

  test(`all ${unit}s together hold every amount received and every acceptance once`, () => {
    const logs = periodsUpToNow(requests, unit).map((period) => periodLog(requests, period));
    const received = requests.reduce((total, r) => total + collectedAmount(r), 0);
    assert.equal(logs.reduce((total, log) => total + log.collected, 0), received);
    const accepted = requests.filter((r) => r.decision?.kind === 'accepted').length;
    assert.equal(logs.reduce((total, log) => total + log.accepted, 0), accepted);
    assert.equal(logs.reduce((total, log) => total + log.rows.length, 0), allEvents(requests).length);
  });
}

test('a request received in a later month than its acceptance shows in both months', () => {
  const split = requests.find((r) => r.payments?.length && r.decision.at.slice(0, 7) !== r.payments[0].at.slice(0, 7));
  assert.ok(split, 'the stand-in data has such a request');
  const months = periodsUpToNow(requests, 'month').filter((period) => periodLog(requests, period).rows.some((e) => e.request === split));
  assert.equal(months.length, 2);
});
