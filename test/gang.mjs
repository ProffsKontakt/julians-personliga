/** Samma slumptal varje gång. */
export function gang(n, fro = 7) {
  let s = fro;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647) - 0.5;
  let c = 100;
  return Array.from({ length: n }, (_, i) => {
    const o = c * (1 + r() * 0.01);
    c = o * (1 + r() * 0.05);
    return { t: i * 86_400_000, o, h: Math.max(o, c) * (1 + Math.abs(r()) * 0.02), l: Math.min(o, c) * (1 - Math.abs(r()) * 0.02), c, v: Math.round(1000 + r() * 900) };
  });
}
