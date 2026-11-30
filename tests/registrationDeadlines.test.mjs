import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deadlineReached, rioBrancoInput } from '../src/lib/registrationDeadlines.ts';

test('closes at the exact deadline and opens when the deadline is removed', () => {
  const deadline = '2026-12-01T05:00:00Z';
  const instant = Date.parse(deadline);
  assert.equal(deadlineReached(deadline, instant - 1), false);
  assert.equal(deadlineReached(deadline, instant), true);
  assert.equal(deadlineReached(deadline, instant + 1), true);
  assert.equal(deadlineReached(null, instant + 1), false);
});

test('uses midnight and the correct local date in Rio Branco', () => {
  assert.equal(rioBrancoInput('2026-12-01T05:00:00Z'), '2026-12-01T00:00');
  assert.equal(rioBrancoInput('2026-12-01T03:30:00Z'), '2026-11-30T22:30');
  assert.equal(rioBrancoInput(null), '');
});
