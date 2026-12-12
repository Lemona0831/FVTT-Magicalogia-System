// 실행: node tests/cast.test.mjs — 【캐스트】로 판정 자동 성공할 수 있는 원형
import assert from "node:assert/strict";
import { castCandidates } from "../module/sheet-v3/talent-calc.js";

const maiden = { name: "희망의 처녀", realm: 4, cast: true }, knight = { name: "검의 기사", realm: 4, cast: false }, kingdom = { name: "별의 왕국", realm: 0, cast: true };
const archs = [maiden, knight, kingdom];
assert.deepEqual(castCandidates("주문", 4, archs), [maiden]);                 // 같은 영역 + 캐스트
assert.deepEqual(castCandidates("소환", 0, archs), [kingdom]);
assert.deepEqual(castCandidates(" 소환 ", "0", archs), [kingdom]);           // 공백·문자열 영역도
assert.deepEqual(castCandidates("장비", 4, archs), []);                       // 장비 타입은 안 된다
assert.deepEqual(castCandidates("", 4, archs), []);
assert.deepEqual(castCandidates("주문", 2, archs), []);                       // 원형 영역이 아니면 안 된다
assert.deepEqual(castCandidates("주문", 4, [knight]), []);                    // 캐스트 없는 원형
assert.deepEqual(castCandidates("주문", NaN, archs), []);
assert.deepEqual(castCandidates("주문", 4, undefined), []);
assert.deepEqual(castCandidates("주문", 4, [maiden, { ...maiden, name: "희망의 마신" }]).map((a) => a.name), ["희망의 처녀", "희망의 마신"]);
console.log("cast: ok");
