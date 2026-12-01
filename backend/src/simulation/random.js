// FNV-1a string seed + Mulberry32. Independent named streams prevent a change in
// one bus's dwell draws from perturbing another bus's fixed calibration.
export function seededRandom(seed) {
  let state = 2166136261;
  for (const character of String(seed)) {
    state ^= character.charCodeAt(0);
    state = Math.imul(state, 16777619);
  }
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let number = Math.imul(state ^ (state >>> 15), 1 | state);
    number ^= number + Math.imul(number ^ (number >>> 7), 61 | number);
    return ((number ^ (number >>> 14)) >>> 0) / 4294967296;
  };
}
export const uniform = (random, low, high) => low + random() * (high - low);
export const integer = (random, low, high) =>
  Math.floor(uniform(random, low, high + 1));
