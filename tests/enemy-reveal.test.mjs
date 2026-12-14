// 실행: node tests/enemy-reveal.test.mjs — 에너미 공개: 사람별 권한을 '제한'으로, 높으면 그대로, 숨기면 '없음'
import assert from "node:assert/strict";
import { revealUpdate } from "../module/sheet-v3/enemy-reveal.js";
const P = ["u1", "u2"];
// 한 명 공개: 상속(-1·없음)이면 제한으로, 이미 관찰 이상이면 그대로
assert.deepEqual(revealUpdate({ default: 0 }, P, "u1", true), { "ownership.u1": 1 });
assert.deepEqual(revealUpdate({ default: 0, u1: 2 }, P, "u1", true), {});
assert.deepEqual(revealUpdate({ default: 0, u1: -1 }, P, "u1", true), { "ownership.u1": 1 });
// 한 명 숨김: 제한이면 없음으로, 관찰 이상은 그대로, 이미 없음이면 그대로
assert.deepEqual(revealUpdate({ default: 0, u1: 1 }, P, "u1", false), { "ownership.u1": 0 });
assert.deepEqual(revealUpdate({ default: 0, u1: 3 }, P, "u1", false), {});
assert.deepEqual(revealUpdate({ default: 0 }, P, "u1", false), {});
assert.deepEqual(revealUpdate({ default: 1 }, P, "u2", false), { "ownership.u2": 0 });   // 전원 공개 중 한 명만 숨김
// 전원: 사람별 + 기본 권한
assert.deepEqual(revealUpdate({ default: 0, u2: 2 }, P, null, true), { "ownership.u1": 1, "ownership.default": 1 });
assert.deepEqual(revealUpdate({ default: 1, u1: 1, u2: 2 }, P, null, false), { "ownership.u1": 0, "ownership.default": 0 });
assert.deepEqual(revealUpdate({ default: 2 }, P, null, true), {});
console.log("enemy-reveal: ok");
