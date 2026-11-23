import assert from "node:assert/strict";
globalThis.Hooks = { on() {}, once() {} };
const A = await import("../module/sheet-v3/archetype.js");

// 자동 크기: 카드 높이 약 140px. 맵시트(35px 격자) = 3×4칸(105×140px, 예전 70×140 보다 작지 않다), 100px 격자 = 1×1.5칸
assert.deepEqual(A.autoArchSize(35), { width: 3, height: 4 });
assert.deepEqual(A.autoArchSize(100), { width: 1, height: 1.5 });
assert.deepEqual(A.autoArchSize(50), { width: 2, height: 3 });
for (const g of [35, 50, 70, 100]) {   // 흔한 격자 크기
  const s = A.autoArchSize(g), w = s.width * g, h = s.height * g, card = A.cardRect(w, h);
  assert.ok(card.height >= 120 && card.height <= 160, `격자 ${g}: 카드 높이 ${card.height}`);   // 격자가 달라도 화면에서 비슷한 크기
  if (g === 35) assert.ok(w >= 70 && h >= 140);
}
// 설정: "3x4" "2×5" "3 4", 비었거나 잘못되면 자동
assert.deepEqual(A.parseArchSize("3x4"), { width: 3, height: 4 });
assert.deepEqual(A.parseArchSize(" 2×5 "), { width: 2, height: 5 });
assert.deepEqual(A.parseArchSize("1.5 2"), { width: 1.5, height: 2 });
assert.equal(A.parseArchSize(""), null);
assert.equal(A.parseArchSize("big"), null);
assert.deepEqual(A.archSize(35, null), { width: 3, height: 4 });
assert.deepEqual(A.archSize(35, { width: 4, height: 6 }), { width: 4, height: 6 });

// 토큰 데이터: 이미지 배율로 카드가 토큰 안을 꽉 채운다 (넘치지 않게)
for (const [g, size] of [[35, null], [100, null], [35, { width: 4, height: 4 }], [35, { width: 2, height: 4 }]]) {
  const sz = size ?? A.autoArchSize(g), d = A.archTokenData(g, sz), w = sz.width * g, h = sz.height * g;
  const side = Math.min(w, h) * d.texture.scaleX, cardW = side * A.CARD_RATIO;
  assert.ok(cardW <= w + 0.5 && side <= h + 0.5, "카드가 토큰 밖으로 넘치지 않는다");
  assert.ok(Math.abs(cardW - w) < 0.5 || Math.abs(side - h) < 0.5, "가로나 세로 한쪽은 꽉 찬다");
}
const d35 = A.archTokenData(35);
assert.equal(d35.fontSize, 15);                                 // 카드 높이 기준 (격자 35 라서 작아지지 않는다)
assert.equal(A.barHeight(A.cardRect(105, 140)), 11);

// 맞출 예전 모양: 70×140px, 1×2칸(확대 없음), 1×1.5칸(1.447). GM 이 다른 크기로 바꾼 것은 그대로
assert.equal(A.isOldArchSize({ width: 2, height: 4 }, 35), true);                         // 70×140px @35
assert.equal(A.isOldArchSize({ width: 0.7, height: 1.4 }, 100), true);
assert.equal(A.isOldArchSize({ width: 1, height: 2, texture: { scaleX: 1 } }, 35), true);  // e5c25d4 (35×70px)
assert.equal(A.isOldArchSize({ width: 1, height: 1.5, texture: { scaleX: 1.447 } }, 35), true); // 265695a
assert.equal(A.isOldArchSize({ width: 3, height: 4, texture: { scaleX: 1.333 } }, 35), false);
assert.equal(A.isOldArchSize({ width: 5, height: 7 }, 35), false);

// 마커: 카드 오른쪽 가장자리에 붙어 위에서부터, 카드 높이 안, 크기는 카드 기준(140px 카드 → 22px)
for (const g of [35, 100]) {
  const s = A.autoArchSize(g), w = s.width * g, h = s.height * g, c = A.cardRect(w, h);
  const spots = A.markerLayout(20, w, h);
  assert.equal(spots[0].x, c.x + c.width + 1);
  assert.equal(spots[0].y, c.y);
  for (const p of spots) {
    assert.ok(p.x >= c.x + c.width, "카드 그림과 겹치지 않는다");
    assert.ok(p.y + p.size <= c.y + c.height + 0.01, "카드 높이 안");
    assert.ok(p.size >= 20 && p.size <= 26, `읽히는 크기 ${p.size}`);
  }
  for (let i = 0; i < spots.length; i++) for (let j = i + 1; j < spots.length; j++) {
    const a = spots[i], b = spots[j];
    assert.ok(a.x + a.size <= b.x || b.x + b.size <= a.x || a.y + a.size <= b.y || b.y + b.size <= a.y);
  }
}
console.log("archetype-layout ok");
