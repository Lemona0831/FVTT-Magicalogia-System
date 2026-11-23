import assert from "node:assert/strict";
globalThis.Hooks = { on() {}, once() {} };
const A = await import("../module/sheet-v3/archetype.js");

// 새 원형 토큰: 1칸 × 1.5칸, 카드(이미지의 가운데 304×440)가 토큰 폭을 채우도록 확대. 높이 2칸 미만 → 코어 막대가 두꺼워지지 않는다
const d = A.archTokenData(100);
assert.equal(d.width, 1); assert.equal(d.height, 1.5); assert.ok(d.height < 2);
assert.equal(d.texture.fit, "contain");
const card = A.cardRect(100, 150);
assert.ok(Math.abs(card.width - 100) < 0.5, "카드가 토큰 폭을 채운다");
assert.ok(card.height / 150 > 0.95, "카드가 토큰 높이를 거의 채운다");
// contain 으로 100×100 정사각형 → 배율을 곱하면 카드 폭(304/440)이 토큰 폭과 같다
assert.ok(Math.abs(100 * d.texture.scaleX * 304 / 440 - 100) < 0.1);
assert.equal(d.fontSize, 16);

// 예전 모양만 맞춘다: 70×140px, 잠깐 쓰던 1×2칸(확대 없음). 손으로 바꾼 크기·이미 새 모양은 그대로
assert.equal(A.isOldArchSize({ width: 0.7, height: 1.4 }, 100), true);
assert.equal(A.isOldArchSize({ width: 70 / 140, height: 1 }, 140), true);
assert.equal(A.isOldArchSize({ width: 1, height: 2, texture: { scaleX: 1 } }, 100), true);
assert.equal(A.isOldArchSize({ width: 1, height: 2, texture: { scaleX: 1.447 } }, 100), false);
assert.equal(A.isOldArchSize({ width: 1, height: 1.5, texture: { scaleX: 1.447 } }, 100), false);
assert.equal(A.isOldArchSize({ width: 2, height: 3 }, 100), false);

// 마커: 카드 오른쪽 가장자리에 붙어서(1px), 카드 높이 안에서 세로줄 → 넘치면 다음 줄. 격자의 0.2~0.25
for (const g of [50, 100, 140, 200]) {
  const t = A.archTokenData(g), w = t.width * g, h = t.height * g, c = A.cardRect(w, h);
  const spots = A.markerLayout(20, w, h, g);
  assert.equal(spots[0].x, c.x + c.width + 1, "카드 가장자리에 붙는다");
  assert.equal(spots[0].y, c.y, "카드 위쪽부터");
  for (const s of spots) {
    assert.ok(s.x >= c.x + c.width, "카드 그림과 겹치지 않는다");
    assert.ok(s.y >= c.y && s.y + s.size <= c.y + c.height + 0.01, "카드 높이 안 → 아래쪽 이름표와 겹치지 않는다");
    if (g >= 60) assert.ok(s.size >= g * 0.2 && s.size <= g * 0.25, `크기 ${s.size} @${g}`);
  }
  const rows = new Set(spots.map((s) => s.y)).size;
  assert.equal(new Set(spots.map((s) => s.x)).size, Math.ceil(20 / rows));
  for (let i = 0; i < spots.length; i++) for (let j = i + 1; j < spots.length; j++) {
    const a = spots[i], b = spots[j];
    assert.ok(a.x + a.size <= b.x || b.x + b.size <= a.x || a.y + a.size <= b.y || b.y + b.size <= a.y);
  }
}
console.log("archetype-layout ok");
