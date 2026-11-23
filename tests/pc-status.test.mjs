import assert from "node:assert/strict";
globalThis.CONST = { TOKEN_DISPLAY_MODES: { NONE: 0, ALWAYS: 50 } };
const P = await import("../module/sheet-v3/pc-status.js");
const actor = (flags = {}, o = {}) => ({ type: "character", hasPlayerOwner: true, getFlag: (_, k) => flags[k], _getSheetClass: () => ({ name: "MagicalogiaActorSheetV3" }), ...o });

// PC 로 보는 것: 플레이어가 소유한 캐릭터
assert.equal(P.isPC(actor()), true);
// 공용 액터는 PC 가 아니다 (플롯 주사위 액터는 type character + 모두 소유자)
assert.equal(P.isPC(actor({ plotDiceActor: true })), false);
for (const k of ["slipActor", "archetypeActor", "tokenHub"]) assert.equal(P.isPC(actor({ [k]: true })), false, k);
assert.equal(P.isPC(actor({}, { hasPlayerOwner: false })), false);
// 토큰 위 숫자도 그리지 않는다
assert.equal(P.tokenLabel(actor({ plotDiceActor: true }, { system: { mana: { value: 0, max: 0 } } })), null);
assert.equal(P.tokenLabel(actor({}, { system: { mana: { value: 5, max: 8 }, tmp_mana: { value: 2 } } })), "5/8 +2");

// 이미 놓인 주사위 토큰 되돌리기: PC 설정이 들어간 주사위만
const die = { magicalogia: { die: { zone: "A1" } } };
assert.deepEqual(P.diceTokenFix({ _id: "t1", flags: die, actorLink: true, displayName: 50, displayBars: 50, bar1: { attribute: "mana" } }),
  { _id: "t1", actorLink: false, displayName: 0, displayBars: 0, bar1: { attribute: null } });
assert.equal(P.diceTokenFix({ _id: "t2", flags: die, actorLink: false, displayName: 0, displayBars: 0, bar1: { attribute: null } }), null);   // 이미 깨끗
assert.equal(P.diceTokenFix({ _id: "t3", flags: {}, actorLink: true, displayName: 50, displayBars: 50, bar1: { attribute: "mana" } }), null); // PC 토큰은 그대로
console.log("pc-status ok");
