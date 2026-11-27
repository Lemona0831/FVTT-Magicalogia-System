// 실행: node tests/resist-basis.test.mjs
import assert from "node:assert/strict";
import { computeTargets, distancesFrom, nearestLearned, resistBasis, resistTargets, specialOnly, findTalent } from "../module/sheet-v3/talent-calc.js";

const name = (r, w) => `${r}-${w}`;
const empty = () => Array.from({ length: 6 }, () => Array.from({ length: 11 }, () => ({ state: false, misfortune: false })));
const noGap = { 0: false, 1: false, 2: false, 3: false, 4: false, 5: false };

// 원형: 같은 영역 7칸 → 12, 스페셜로만 성공 (mglg-1122 의 희망 → 거짓 사례와 같은 모양)
{
  const o = { kind: "archetype", realm: 4, row: 9, symRealm: 4, symRow: 2 };
  const b = resistBasis(o, name);
  assert.equal(b.target, 12);
  assert.equal(b.target, resistTargets(o).target);
  assert.equal(b.text, "원형 특기 《4-2》 → 《4-9》 · 같은 영역 7칸 → 목표치 12 · 6·6 스페셜로만 성공");
  assert.equal(b.specialOnly, true);
}
// 원형: 자기 영역 갭이 칠해져 옆 영역이 1 로
{
  const b = resistBasis({ kind: "archetype", realm: 3, row: 2, symRealm: 2, symRow: 2 }, name);
  assert.equal(b.target, 6);
  assert.match(b.text, /다른 영역 · 거리 1 → 목표치 6$/);
}
// 원형 특기 그대로
assert.equal(resistBasis({ kind: "archetype", realm: 1, row: 5, symRealm: 1, symRow: 5 }, name).text, "원형 특기 《1-5》 그대로 → 목표치 5");

// 캐릭터: 가장 가까운 습득 특기, 갭 반영
{
  const t = empty(); t[0][0].state = true; t[5][10].state = true;
  const gap = { ...noGap, 1: true };
  assert.equal(nearestLearned(t, gap, false, 1, 0).dist, 1);
  assert.equal(nearestLearned(t, noGap, false, 1, 0).dist, 2);
  const b = resistBasis({ kind: "actor", realm: 1, row: 0, table: t, gap }, name);
  assert.equal(b.text, "가장 가까운 습득 특기 《0-0》에서 다른 영역 · 거리 1 → 목표치 6");
  // overflowX: 별(0)과 어둠(5)이 이어진다
  assert.equal(nearestLearned(t, noGap, true, 5, 0).realm, 0);
  assert.equal(nearestLearned(t, noGap, true, 5, 0).dist, 2);
}
// 같은 거리면 같은 영역을 먼저 고른다
{
  const t = empty(); t[0][5].state = true; t[1][3].state = true;
  const n = nearestLearned(t, noGap, false, 1, 5);
  assert.deepEqual([n.realm, n.row, n.dist], [1, 3, 2]);
}
// 불운 칸은 습득 특기로 치지 않는다, 습득 특기가 없으면 12
{
  const t = empty(); t[2][2].state = true; t[2][2].misfortune = true;
  assert.equal(nearestLearned(t, noGap, false, 2, 2), null);
  assert.equal(resistBasis({ kind: "actor", realm: 2, row: 2, table: t, gap: noGap }, name).text, "습득 특기 없음 → 목표치 12 · 6·6 스페셜로만 성공");
}
// 상한 12
{
  const t = empty(); t[0][0].state = true;
  assert.equal(resistBasis({ kind: "actor", realm: 0, row: 10, table: t, gap: noGap }, name).text, "가장 가까운 습득 특기 《0-0》에서 같은 영역 10칸 → 목표치 12 (상한) · 6·6 스페셜로만 성공");
  assert.equal(resistBasis({ kind: "actor", realm: 0, row: 0, table: t, gap: noGap }, name).text, "습득 특기 《0-0》 → 목표치 5");
}
// computeTargets 와 같은 값: 목표치 = min(12, 5 + 가장 가까운 습득 특기 거리)
{
  let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let k = 0; k < 300; k++) {
    const t = empty(); const gap = {};
    for (let i = 0; i < 6; i++) { gap[i] = rnd() < 0.3; for (let j = 0; j < 11; j++) { t[i][j].state = rnd() < 0.08; t[i][j].misfortune = rnd() < 0.1; } }
    const ox = rnd() < 0.5, num = computeTargets(t, gap, ox);
    for (let i = 0; i < 6; i++) for (let j = 0; j < 11; j++) {
      const n = nearestLearned(t, gap, ox, i, j);
      assert.equal(num[i][j], n ? Math.min(12, 5 + n.dist) : 12, `case ${k} ${i},${j}`);
    }
  }
}
// distancesFrom 는 상한이 없다
assert.equal(distancesFrom(0, 0, noGap)[5][10], 20);

// [워드 n]
{
  const base = { kind: "archetype", realm: 2, row: 9, symRealm: 2, symRow: 1, wardRealm: 2 };
  assert.equal(resistBasis({ ...base, ward: 5 }, name).text, "원형 특기 《2-1》 → 《2-9》 · 같은 영역 8칸 → 목표치 12 (상한) · [워드 5] → 목표치 5");
  assert.equal(resistBasis({ ...base, ward: 5 }, name).target, 5);
  const easy = { ...base, row: 2 };
  assert.match(resistBasis({ ...easy, ward: 7 }, name).text, /\[워드 7\]는 더 높아 쓰지 않음$/);
  assert.equal(resistBasis({ ...easy, ward: 7 }, name).target, 6);
  assert.match(resistBasis({ ...base, realm: 3, ward: 5 }, name).text, /\[워드 5\]는 다른 영역 주문이라 해당 없음/);
  assert.doesNotMatch(resistBasis({ ...base, ward: "" }, name).text, /워드/);
}
// 보정과 스페셜 안내
{
  const t = empty(); t[0][0].state = true;
  const o = { kind: "actor", realm: 0, row: 6, table: t, gap: noGap };  // 11
  const mods = [{ label: "낭독", value: -1 }, { label: "불운", value: 0 }, { label: "추가", value: 0 }];
  assert.equal(resistBasis(o, name, mods).text, "가장 가까운 습득 특기 《0-0》에서 같은 영역 6칸 → 목표치 11 · 낭독 −1 · 6·6 스페셜로만 성공");
  assert.equal(resistBasis(o, name).specialOnly, false);
  assert.equal(resistBasis({ ...o, row: 7 }, name, [{ label: "추가", value: 1 }]).specialOnly, false);
  assert.match(resistBasis({ ...o, row: 7 }, name, [{ label: "추가", value: 1 }]).text, /추가 \+1$/);
  assert.equal(specialOnly(12, 0), true); assert.equal(specialOnly(10, -1), false);
}
// 특기 이름 찾기
assert.deepEqual(findTalent("4-9", name), { realm: 4, row: 9 });
assert.deepEqual(findTalent(" 4 -9 ", name), { realm: 4, row: 9 });
assert.equal(findTalent("", name), null);
assert.equal(findTalent("없음", name), null);

console.log("resist-basis: ok");
