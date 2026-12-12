// 실행: node tests/scenario-actors.test.mjs — 세션 도우미 NPC 목록은 지금 시나리오 액터 폴더 안만
import assert from "node:assert/strict";
import { scenarioActors, inFolderNamed } from "../module/sheet-v3/shared-actor.js";

const F = (name, parent = null) => ({ name, folder: parent });
const scn = F(" 세상 끝의 용과 찬란한 그대 "), npc = F("NPC", scn), enemy = F("ENEMY", scn), other = F("탄산수와 물거품"), otherNpc = F("NPC", other);
const A = (id, folder, flags = {}) => ({ id, name: id, folder, getFlag: (_, k) => flags[k] });
const actors = [
  A("용", enemy), A("안내인", npc), A("시나리오직속", scn),
  A("카자마 토와", otherNpc), A("단장", other), A("떠도는 액터", null),
  A("PC", npc), A("원형", npc, { archetypeActor: true }), A("장서", null, { slipActor: true }), A("플롯", null, { plotDiceActor: true }), A("부품", null, { tokenHub: true })
];
const playerOwned = (a) => a.id === "PC";
const ids = (o) => scenarioActors(actors, { playerOwned, ...o }).map((a) => a.id);

assert.deepEqual(ids({ scenarioName: "세상 끝의 용과 찬란한 그대" }), ["용", "안내인", "시나리오직속"]);   // 하위 폴더 포함, 공백 무시
assert.deepEqual(ids({ scenarioName: "세상 끝의 용과 찬란한 그대".toUpperCase() }), ["용", "안내인", "시나리오직속"]);
assert.deepEqual(ids({ scenarioName: "아무도 없는 시나리오" }), []);                                         // 비어도 다른 액터로 넓히지 않는다
assert.deepEqual(scenarioActors([A("x", F("빈 시나리오")), A("y", null)], { scenarioName: "빈 시나리오" }).map((a) => a.id), ["x"]);
assert.deepEqual(scenarioActors([A("y", null)], { scenarioName: "빈 시나리오" }), []);
assert.deepEqual(ids({ scenarioName: "" }), ["용", "안내인", "시나리오직속", "카자마 토와", "단장", "떠도는 액터"]);  // 시나리오 없음: 공용·플레이어 소유만 빼고 전부
assert.deepEqual(ids({}), ids({ scenarioName: "" }));
assert.equal(inFolderNamed(A("z", otherNpc), "탄산수와 물거품"), true);
assert.equal(inFolderNamed(A("z", null), "탄산수와 물거품"), false);
assert.equal(inFolderNamed(A("z", otherNpc), ""), false);
console.log("scenario-actors: ok");
