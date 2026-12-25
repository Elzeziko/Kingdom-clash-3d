// منطق اللعبة (بدون رسوميات) باش يتجرب بوحدو
export const apply = (n, g) =>
  Math.max(0, Math.min(999, g.t === "+" ? n + g.v : g.t === "-" ? n - g.v : n * g.v));

export function makeLevel(level, rnd = Math.random) {
  const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  let best = 1;
  const rows = [];
  for (let i = 0; i < 6; i++) {
    const good = i > 1 && rnd() < 0.25 ? { t: "×", v: 2 } : { t: "+", v: int(3, 6 + level * 2) };
    const bad = i > 0 && rnd() < 0.7 ? { t: "-", v: int(2, 5 + level * 2) } : { t: "+", v: int(1, 2) };
    const pair = rnd() < 0.5 ? [good, bad] : [bad, good];
    rows.push({ at: 16 + i * 14, left: pair[0], right: pair[1] });
    best = Math.max(apply(best, good), apply(best, bad));
  }
  const boss = Math.max(3, Math.floor(best * Math.min(0.85, 0.5 + level * 0.05)));
  return { rows, boss, end: 108 };
}
