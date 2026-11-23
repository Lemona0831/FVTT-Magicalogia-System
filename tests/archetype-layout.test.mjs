import assert from "node:assert/strict";
globalThis.Hooks = { on() {}, once() {} };
const A = await import("../module/sheet-v3/archetype.js");

// 새 원형 토큰은 격자 1칸 × 2칸
assert.deepEqual(A.ARCH_SIZE, { width: 1, height: 2 });
// 예전 기본 크기(70×140px)만 맞춘다. 손으로 바꾼 크기는 그대로
assert.equal(A.isOldArchSize({ width: 0.7, height: 1.4 }, 100), true);
assert.equal(A.isOldArchSize({ width: 70 / 140, height: 1 }, 140), true);
assert.equal(A.isOldArchSize({ width: 1, height: 2 }, 100), false);
assert.equal(A.isOldArchSize({ width: 2, height: 3 }, 100), false);

// 마커: 토큰 바깥 오른쪽, 격자의 0.2~0.25, 토큰 높이 안에서 세로줄 → 넘치면 다음 줄
for (const g of [50, 100, 140, 200]) {
  const w = g, h = 2 * g;
  const spots = A.markerLayout(20, w, h, g);
  for (const s of spots) {
    assert.ok(s.x >= w, "카드 그림(토큰 안)과 겹치지 않는다");
    assert.ok(s.y >= 0 && s.y + s.size <= h, "토큰 높이 안 → 아래쪽 이름표와 겹치지 않는다");
    if (g >= 60) assert.ok(s.size >= g * 0.2 && s.size <= g * 0.25, `크기 ${s.size} @${g}`);
  }
  const rows = new Set(spots.map((s) => s.y)).size, cols = new Set(spots.map((s) => s.x)).size;
  assert.equal(cols, Math.ceil(20 / rows));
  // 서로 겹치지 않는다
  for (let i = 0; i < spots.length; i++) for (let j = i + 1; j < spots.length; j++) {
    const a = spots[i], b = spots[j];
    assert.ok(a.x + a.size <= b.x || b.x + b.size <= a.x || a.y + a.size <= b.y || b.y + b.size <= a.y);
  }
}
// 두 개면 한 줄, 위에서부터
assert.deepEqual(A.markerLayout(2, 100, 200, 100).map((s) => [s.x, s.y]), [[102, 0], [102, 24]]);
console.log("archetype-layout ok");
