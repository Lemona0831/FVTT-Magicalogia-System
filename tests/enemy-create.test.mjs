// 실행: node tests/enemy-create.test.mjs — 액터 만들기 창의 '에너미' 타입
import assert from "node:assert/strict";
import { applyCreateType, isEnemyFolderName, CREATE_TYPES, ENEMY_SHEET_CLASS } from "../module/sheet-v3/enemy-create.js";

assert.deepEqual(CREATE_TYPES.map((t) => [t.value, t.label]), [["character", "PC (캐릭터)"], ["enemy", "에너미"]]);
assert.equal(ENEMY_SHEET_CLASS, "magicalogia.MagicalogiaEnemySheetV3");

// 폴더 이름
for (const n of ["ENEMY", "enemy", "Enemies", "─ ENEMY", "보스 에너미"]) assert.equal(isEnemyFolderName(n), true, n);
for (const n of ["PC", "NPC", "", undefined, null]) assert.equal(isEnemyFolderName(n), false, String(n));

// PC: type 만 character 로
const tok = { displayName: 50, displayBars: 50, bar1: { attribute: "mana" }, bar2: { attribute: "tmp_mana" } };
assert.deepEqual(applyCreateType({ name: "가", type: "character", folder: "f1" }, tok), { name: "가", type: "character", folder: "f1" });

// 에너미: character + 에너미 시트 + 토큰 표시 설정, 기존 flags·prototypeToken 은 유지
const e = applyCreateType({ name: "나", type: "enemy", flags: { x: { a: 1 }, core: { b: 2 } }, prototypeToken: { width: 2 } }, tok);
assert.equal(e.type, "character");
assert.deepEqual(e.flags, { x: { a: 1 }, core: { b: 2, sheetClass: "magicalogia.MagicalogiaEnemySheetV3" } });
assert.deepEqual(e.prototypeToken, { width: 2, ...tok });
assert.equal(applyCreateType({ type: "enemy" }).flags.core.sheetClass, ENEMY_SHEET_CLASS);
console.log("enemy-create: ok");
