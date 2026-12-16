import test from 'node:test';
import assert from 'node:assert/strict';
import {
  comboMultiplier,
  comboExpired,
  collectPowerup,
  difficultyAt,
  enemyPatterns,
  hazardProtection,
  isNearMiss,
  powerupTimeScale,
  POWERUP_DEFINITIONS
} from '../src/game-rules.js';

test('combo tiers advance at the intended consecutive pickup counts', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 6, 7, 10, 11, 40].map(comboMultiplier), [1, 1, 2, 2, 3, 3, 5, 5, 10, 10]);
  assert.equal(comboExpired(4, 0), true);
  assert.equal(comboExpired(4, 0.01), false);
  assert.equal(comboExpired(0, 0), false);
});

test('difficulty ramps smoothly and remains capped at its late-game values', () => {
  const early = difficultyAt(0);
  const mid = difficultyAt(50);
  const late = difficultyAt(100);
  const extended = difficultyAt(500);
  assert.equal(early.stage, 1);
  assert.equal(difficultyAt(22).stage, 2);
  assert.ok(difficultyAt(11).stageProgress > 0.49 && difficultyAt(11).stageProgress < 0.51);
  assert.equal(difficultyAt(22).stageProgress, 0);
  assert.ok(mid.sparkInterval < early.sparkInterval);
  assert.ok(mid.hazardInterval < early.hazardInterval);
  assert.ok(mid.enemySpeed > early.enemySpeed);
  assert.equal(extended.sparkInterval, late.sparkInterval);
  assert.equal(extended.hazardInterval, late.hazardInterval);
  assert.equal(extended.enemySpeed, late.enemySpeed);
});

test('enemy patterns unlock by stage rather than appearing before their warning stage', () => {
  assert.deepEqual(enemyPatterns(1), ['sweep']);
  assert.deepEqual(enemyPatterns(2), ['sweep', 'weave']);
  assert.deepEqual(enemyPatterns(3), ['sweep', 'weave', 'dive']);
});

test('near-miss range rewards close safe passes and rejects collisions or distant passes', () => {
  assert.equal(isNearMiss(21, 100), false);
  assert.equal(isNearMiss(28, 100), true);
  assert.equal(isNearMiss(37, 100), false);
  assert.equal(isNearMiss(42, 200), true);
  assert.equal(isNearMiss(61, 200), false);
  assert.equal(isNearMiss(Number.NaN, 100), false);
});

test('all four power-ups activate with their defined durations without mutating old state', () => {
  const initial = { shield: 0, slowmo: 0, magnet: 0, invincible: 0 };
  for (const [kind, definition] of Object.entries(POWERUP_DEFINITIONS)) {
    const active = collectPowerup(initial, kind);
    assert.equal(active[kind], definition.duration);
    assert.equal(initial[kind], 0);
  }
  assert.equal(powerupTimeScale(collectPowerup(initial, 'slowmo')), 0.56);
  assert.equal(powerupTimeScale(collectPowerup(initial, 'magnet')), 1);
  assert.deepEqual(collectPowerup(initial, 'unknown'), initial);
});

test('shield absorbs one hit; phase and spawn grace protect without consuming shield', () => {
  const shield = collectPowerup({ shield: 0, slowmo: 0, magnet: 0, invincible: 0 }, 'shield');
  assert.deepEqual(hazardProtection(shield, 0), { protected: true, consumeShield: true });
  assert.deepEqual(hazardProtection({ ...shield, shield: 0 }, 0), { protected: false, consumeShield: false });
  const phase = collectPowerup({ shield: 0, slowmo: 0, magnet: 0, invincible: 0 }, 'invincible');
  assert.deepEqual(hazardProtection(phase, 0), { protected: true, consumeShield: false });
  assert.deepEqual(hazardProtection({ ...phase, invincible: 0 }, 1), { protected: true, consumeShield: false });
});
