import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatNaira,
  koboToNairaString,
  koboToSpokenNaira,
  nairaToKobo,
  parseBigIntKobo,
} from './money.ts';

test('exact naira <-> kobo integer conversions avoid floating point errors', () => {
  assert.equal(nairaToKobo('75500'), 7_550_000);
  assert.equal(nairaToKobo('128450.00'), 12_845_000);
  assert.equal(nairaToKobo('19.99'), 1999);
  assert.equal(nairaToKobo('₦2,500.50'), 250_050);
  assert.equal(koboToNairaString(250_050), '2500.50');
  assert.equal(formatNaira(7_550_000), '₦75,500.00');
});

test('parseBigIntKobo handles PostgreSQL BIGINT strings and guards overflow', () => {
  assert.equal(parseBigIntKobo('12845000'), 12_845_000);
  assert.equal(parseBigIntKobo(7550000n), 7_550_000);
  assert.throws(() => parseBigIntKobo('90071992547409920'), RangeError);
  assert.throws(() => parseBigIntKobo('12.50'), TypeError);
});

test('koboToSpokenNaira formats accessible Nigerian speech strings', () => {
  assert.equal(
    koboToSpokenNaira(7_550_000),
    'seventy-five thousand, five hundred naira',
  );
  assert.equal(
    koboToSpokenNaira(12_845_000),
    'one hundred twenty-eight thousand, four hundred fifty naira',
  );
  assert.equal(
    koboToSpokenNaira(250_050),
    'two thousand, five hundred naira and fifty kobo',
  );
});


import { lagosPeriodStart } from './period.ts';
test('Lagos midnight and Monday boundaries exclude prior calendar periods', () => {
  const now = Date.parse('2026-11-30T23:01:00Z');
  assert.equal(lagosPeriodStart('monthly',now),Date.parse('2026-11-30T23:00:00Z'));
  assert.equal(lagosPeriodStart('daily',now),Date.parse('2026-11-30T23:00:00Z'));
  assert.equal(lagosPeriodStart('weekly',now),Date.parse('2026-11-29T23:00:00Z'));
});
