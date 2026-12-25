/** Round axis values (0, 20, 40 … instead of 35.4, 50.4 …) that enclose all given numbers. */
export function axisTicks(values: number[], steps = 4): number[] {
  const all = values.filter(Number.isFinite);
  if (!all.length) return [0, 1];
  let low = Math.min(...all);
  let high = Math.max(...all);
  if (low === high) { const room = Math.abs(low) * 0.1 || 1; high += room; low = low >= 0 ? Math.max(0, low - room) : low - room; }
  const rough = (high - low) / steps;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((factor) => factor * power).find((size) => size >= rough - power * 1e-9) ?? 10 * power;
  const first = Math.floor(low / step + 1e-9);
  const last = Math.ceil(high / step - 1e-9);
  return Array.from({ length: last - first + 1 }, (_, index) => Number(((first + index) * step).toPrecision(12)));
}
