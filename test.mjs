import assert from "node:assert";
import { apply, makeLevel } from "./game.js";

assert.equal(apply(3, { t: "-", v: 10 }), 0);
assert.equal(apply(900, { t: "×", v: 2 }), 999);
for (let i = 0; i < 2000; i++) {
  const level = 1 + (i % 20);
  const { rows, boss } = makeLevel(level);
  const best = rows.reduce((n, r) => Math.max(apply(n, r.left), apply(n, r.right)), 1);
  assert(best >= boss, "every level must be winnable");
}
console.log("OK");
