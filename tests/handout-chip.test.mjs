// 실행: node tests/handout-chip.test.mjs — 핸드아웃 카드의 공개 칩 이름과 상태 한 줄
import assert from "node:assert/strict";
globalThis.CONST = { DOCUMENT_OWNERSHIP_LEVELS: { NONE: 0, OBSERVER: 2 } };
globalThis.game = { user: { isGM: false } };
const { chipName, revealStatus } = await import("../module/sheet-v3/handout.js");

assert.deepEqual(chipName({ name: "Player1", character: { name: "셰리" } }), { main: "셰리", sub: "Player1" });
assert.deepEqual(chipName({ name: "Player2", character: null }), { main: "Player2", sub: "" });
assert.deepEqual(chipName(undefined), { main: "", sub: "" });
assert.equal(revealStatus(false, []), "공개: 없음");
assert.equal(revealStatus(false, ["셰리", "", "토와"]), "공개: 셰리, 토와");
assert.equal(revealStatus(true, ["셰리"]), "공개: 모두");
assert.equal(revealStatus(false, undefined), "공개: 없음");
console.log("handout-chip: ok");
