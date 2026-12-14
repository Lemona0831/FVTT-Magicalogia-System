// 실행: node tests/archetype-summon.test.mjs — 소환 마법 → 원형 자동 소환의 계산 (타입 찾기·이펙트·자리·소유)
import assert from "node:assert/strict";
globalThis.Hooks = { on() {}, once() {} };
const A = await import("../module/sheet-v3/archetype.js");
const { ownsArchetype } = await import("../module/sheet-v3/archetype-owner.js");

// 타입: 이름 → 분류 → 설명 순, 처음 찾은 곳의 것만 (나온 순서)
assert.deepEqual(A.summonTypeCandidates({ name: "정령 소환", cls: "", desc: "마검을 …" }), ["정령"]);
assert.deepEqual(A.summonTypeCandidates({ name: "긴급 소환", cls: "기사", desc: "정령" }), ["기사"]);
assert.deepEqual(A.summonTypeCandidates({ name: "긴급 소환", cls: "", desc: "<p>「특기의 <b>악몽</b>」 또는 「특기의 정령」을 부른다</p>" }), ["악몽", "정령"]);
assert.deepEqual(A.summonTypeCandidates({ name: "이름", cls: "", desc: "" }), []);
assert.deepEqual(A.summonTypeCandidates({ name: "나락문 개방" }), ["나락문"]);

// 이펙트: 설명의 【…】 중 이펙트로 읽히는 것만
assert.equal(A.summonEffectsText("<p>이 원형은 【블록2】와 【부스트1】을 가진다. 【추가 대미지1】</p>"), "블록2, 부스트1, 추가 대미지1");
assert.equal(A.summonEffectsText("【캐스트】"), "캐스트");
assert.equal(A.summonEffectsText("【마법전】 중에만 【봉인】 상태가 된다"), "");
assert.equal(A.summonEffectsText(""), "");

// 자리: 캐릭터 토큰 오른쪽, 이미 부른 원형 수만큼 더 오른쪽
const size = { width: 1, height: 1.5 };
assert.deepEqual(A.summonSpot({ x: 100, y: 200, width: 1 }, 100, 0, size), { x: 225, y: 200 });
assert.deepEqual(A.summonSpot({ x: 100, y: 200, width: 2 }, 100, 2, size), { x: 525, y: 200 });

// 소유: ownerActor 가 있으면 그것만, 없으면 예전처럼 사용자 id
assert.equal(ownsArchetype({ ownerActor: "a1", owner: "u1" }, "a1", []), true);
assert.equal(ownsArchetype({ ownerActor: "a2", owner: "u1" }, "a1", ["u1"]), false);  // 같은 사용자의 다른 캐릭터
assert.equal(ownsArchetype({ owner: "u1" }, "a1", ["u1"]), true);                     // 예전 토큰
assert.equal(ownsArchetype({ owner: "u2" }, "a1", ["u1"]), false);
assert.equal(ownsArchetype(undefined, "a1", ["u1"]), false);
console.log("archetype-summon: ok");

// 마우스를 올렸을 때 주인 표시
const { ownerLabel } = await import("../module/sheet-v3/archetype-owner.js");
assert.equal(ownerLabel({ ownerActor: "a1", owner: "u1" }, "모리타 나오기", "달빛"), "주인: 모리타 나오기");
assert.equal(ownerLabel({ owner: "u1" }, "", "달빛"), "주인: 달빛");                 // 예전 토큰
assert.equal(ownerLabel({ ownerActor: "gone", owner: "u1" }, "", "달빛"), "주인: 달빛"); // 지워진 액터
assert.equal(ownerLabel({}, "", ""), null);
assert.equal(ownerLabel(undefined), null);
console.log("archetype-owner-label: ok");
