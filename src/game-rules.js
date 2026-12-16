export const POWERUP_DEFINITIONS = Object.freeze({
  shield: { label: 'SHIELD', color: '#62eaff', duration: 8 },
  slowmo: { label: 'SLOW FIELD', color: '#b28cff', duration: 6 },
  magnet: { label: 'STAR MAGNET', color: '#ffd16e', duration: 7 },
  invincible: { label: 'PHASE', color: '#ff8ed2', duration: 4.5 }
});

export function comboMultiplier(hitCount) {
  if (hitCount >= 11) return 10;
  if (hitCount >= 7) return 5;
  if (hitCount >= 4) return 3;
  if (hitCount >= 2) return 2;
  return 1;
}

export function comboExpired(hitCount, remainingTime) {
  return hitCount > 0 && remainingTime <= 0;
}

export function collectPowerup(active, kind) {
  const definition = POWERUP_DEFINITIONS[kind];
  return definition ? { ...active, [kind]: definition.duration } : { ...active };
}

export function powerupTimeScale(active) {
  return active.slowmo > 0 ? 0.56 : 1;
}

export function hazardProtection(active, graceTime) {
  if (active.shield > 0) return { protected: true, consumeShield: true };
  if (active.invincible > 0 || graceTime > 0) return { protected: true, consumeShield: false };
  return { protected: false, consumeShield: false };
}

export function difficultyAt(seconds) {
  const safeSeconds = Math.max(0, seconds);
  const ramp = Math.max(0, Math.min(1, safeSeconds / 100));
  return {
    stage: Math.floor(safeSeconds / 22) + 1,
    stageProgress: (safeSeconds % 22) / 22,
    ramp,
    sparkInterval: 0.92 - ramp * 0.36,
    hazardInterval: 2.55 - ramp * 1.2,
    enemySpeed: 0.22 + ramp * 0.46
  };
}

export function enemyPatterns(stage) {
  if (stage >= 3) return ['sweep', 'weave', 'dive'];
  if (stage >= 2) return ['sweep', 'weave'];
  return ['sweep'];
}

export function isNearMiss(distance, orbitRadius) {
  if (!Number.isFinite(distance) || !Number.isFinite(orbitRadius) || orbitRadius <= 0) return false;
  const safeDistance = Math.max(22, orbitRadius * 0.13);
  const nearDistance = Math.min(60, Math.max(36, orbitRadius * 0.34));
  return distance >= safeDistance && distance <= nearDistance;
}
