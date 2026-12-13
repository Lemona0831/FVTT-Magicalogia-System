// 실행: node tests/mana-nums.test.mjs — NPC·에너미 토큰에 마력 숫자 표시 (flags.magicalogia.showManaNums)
import assert from "node:assert/strict";
globalThis.CONST = { TOKEN_DISPLAY_MODES: { NONE: 0, ALWAYS: 50 } };
const P = await import("../module/sheet-v3/pc-status.js");
const sys = { mana: { value: 3, max: 7 }, tmp_mana: { value: 0 } };
const actor = (flags = {}, o = {}) => ({ id: "a1", type: "character", hasPlayerOwner: false, system: sys, getFlag: (_, k) => flags[k], _getSheetClass: () => ({ name: "MagicalogiaActorSheetV3" }), ...o });

assert.equal(P.tokenLabel(actor()), null);                                         // NPC 기본: 숫자 없음
assert.equal(P.tokenLabel(actor({ showManaNums: true })), "3/7");                  // 켜면 PC 와 같은 글자
assert.equal(P.tokenLabel(actor({ showManaNums: true }, { _getSheetClass: () => ({ name: "MagicalogiaEnemySheetV3" }) })), "3/7"); // 에너미도
assert.equal(P.tokenLabel(actor({ showManaNums: false })), null);
assert.equal(P.tokenLabel(actor({ showManaNums: true, plotDiceActor: true })), null); // 공용 액터는 제외
assert.equal(P.tokenLabel(actor({ showManaNums: true }, { type: "item" })), null);
assert.equal(P.tokenLabel(actor({}, { hasPlayerOwner: true, system: { ...sys, tmp_mana: { value: 1 } } })), "3/7 +1"); // PC 는 그대로

// 비연결 토큰: 원본 액터의 값을 따른다
const base = actor({ showManaNums: true });
globalThis.game = { actors: { get: (id) => (id === "a1" ? base : undefined) } };
assert.equal(P.tokenLabel(actor({}, { isToken: true })), "3/7");
base.getFlag = () => undefined;
assert.equal(P.tokenLabel(actor({}, { isToken: true })), null);
console.log("mana-nums: ok");
