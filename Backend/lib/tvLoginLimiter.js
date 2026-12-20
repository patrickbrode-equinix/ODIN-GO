/* ------------------------------------------------ */
/* TV LOGIN RATE LIMIT                               */
/* Schutz gegen Passwort-Raten:                      */
/*  - pro IP: 5 Fehlversuche in 15 Min → 15 Min Sperre */
/*  - global: 30 Fehlversuche in 15 Min → 15 Min Sperre */
/* In-Memory: Zähler werden beim Neustart zurückgesetzt.*/
/* ------------------------------------------------ */

export const LIMITS = Object.freeze({
  windowMs: 15 * 60 * 1000,
  lockMs: 15 * 60 * 1000,
  perIpMaxFailures: 5,
  globalMaxFailures: 30,
});

export function createTvLoginLimiter({ now = () => Date.now(), limits = LIMITS } = {}) {
  const perIp = new Map(); // ip -> { failures: number[], lockedUntil: number }
  let globalFailures = [];
  let globalLockedUntil = 0;

  const prune = (list, t) => list.filter((ts) => t - ts < limits.windowMs);

  /** Liefert null, wenn ein Versuch erlaubt ist, sonst die Sekunden bis zur Entsperrung. */
  function check(ip) {
    const t = now();
    if (globalLockedUntil > t) return Math.ceil((globalLockedUntil - t) / 1000);
    const entry = perIp.get(ip);
    if (entry && entry.lockedUntil > t) return Math.ceil((entry.lockedUntil - t) / 1000);
    return null;
  }

  function recordFailure(ip) {
    const t = now();
    const entry = perIp.get(ip) || { failures: [], lockedUntil: 0 };
    entry.failures = prune(entry.failures, t);
    entry.failures.push(t);
    if (entry.failures.length >= limits.perIpMaxFailures) {
      entry.lockedUntil = t + limits.lockMs;
      entry.failures = [];
    }
    perIp.set(ip, entry);

    globalFailures = prune(globalFailures, t);
    globalFailures.push(t);
    if (globalFailures.length >= limits.globalMaxFailures) {
      globalLockedUntil = t + limits.lockMs;
      globalFailures = [];
    }
  }

  function recordSuccess(ip) {
    perIp.delete(ip);
  }

  return { check, recordFailure, recordSuccess };
}
