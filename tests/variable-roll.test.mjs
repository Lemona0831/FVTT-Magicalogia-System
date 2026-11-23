import assert from "node:assert/strict";
// talentName/realmName 이 쓰는 Foundry 전역만 흉내 낸다
globalThis.game = { settings: { get: () => { throw new Error("unset"); } }, i18n: { localize: (k) => k } };
const V = await import("../module/sheet-v3/variable-roll.js");

// 전 영역: 1D6 → 영역 (1=별 … 6=어둠), 2D6 → 행 2D6−2
assert.deepEqual(V.randomSpot([], 1, 2), { realm: 0, row: 0 });
assert.deepEqual(V.randomSpot([], 6, 12), { realm: 5, row: 10 });
assert.deepEqual(V.randomSpot([], 3, 7), { realm: 2, row: 5 });
// 영역 하나: 영역 주사위는 쓰지 않는다
assert.deepEqual(V.randomSpot([4], undefined, 9), { realm: 4, row: 7 });
assert.deepEqual(V.randomSpot([4], 6, 9), { realm: 4, row: 7 });
// 영역 여럿 ('별·짐승 가변'): 1D(개수)로 그중 하나
assert.deepEqual(V.randomSpot([0, 1], 2, 5), { realm: 1, row: 3 });

// 모든 주사위 조합이 특기표 안의 칸을 가리키고, 그 칸의 이름이 영역·번호와 맞는다
const actor = { system: { talent: { table: [], gap: {}, overflowX: false } } };
const cells = V.actorCells(actor);
assert.equal(cells.length, 66);
for (let d1 = 1; d1 <= 6; d1++) for (let d2 = 2; d2 <= 12; d2++) {
  const s = V.randomSpot([], d1, d2);
  const c = cells.find((x) => x.realm === s.realm && x.row === s.row);
  assert.ok(c, `${d1},${d2}`);
  assert.equal(c.title, `MAGICALOGIA.${"ABCDEF"[d1 - 1]}${d2}`);   // 영역 키 + 특기 번호(2~12)
  assert.equal(typeof c.target, "number");
}
// 고르기 칸 값 → 영역
assert.deepEqual(V.scopeRealms(""), []);
assert.deepEqual(V.scopeRealms("3"), [3]);
assert.equal(V.scopeOptions().length, 7);
console.log("variable-roll ok");
