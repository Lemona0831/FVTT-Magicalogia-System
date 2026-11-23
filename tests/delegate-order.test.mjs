import assert from "node:assert/strict";
import { normalizeOrder, moveInOrder, nextDelegate, isOut } from "../module/sheet-v3/delegate-order.js";

// 순번: 기본은 플레이어 목록 순서, 저장된 순번이 있으면 그 순서 + 새로 온 사람은 뒤에, 없어진 사람은 뺀다
assert.deepEqual(normalizeOrder(undefined, ["a", "b", "c"]), ["a", "b", "c"]);
assert.deepEqual(normalizeOrder(["c", "a", "x", "c"], ["a", "b", "c"]), ["c", "a", "b"]);
// 위/아래 옮기기, 끝에서는 그대로
assert.deepEqual(moveInOrder(["a", "b", "c"], "c", -1), ["a", "c", "b"]);
assert.deepEqual(moveInOrder(["a", "b", "c"], "a", -1), ["a", "b", "c"]);
assert.deepEqual(moveInOrder(["a", "b", "c"], "a", 1), ["b", "a", "c"]);

const order = ["a", "b", "c", "d"], all = () => true;
// 다음 사람, 끝에서 처음으로
assert.equal(nextDelegate(order, "a", all), "b");
assert.equal(nextDelegate(order, "d", all), "a");
// 대표가 없으면(또는 순번에 없는 사람) 맨 앞부터
assert.equal(nextDelegate(order, null, all), "a");
assert.equal(nextDelegate(order, "zz", all), "a");
// 건너뛰기: b(접속 안 함), c(탈락) → a 다음은 d
const out = new Set(["b", "c"]), can = (id) => !out.has(id);
assert.equal(nextDelegate(order, "a", can), "d");
assert.equal(nextDelegate(order, "d", can), "a");
// 한 명만 남으면 그 사람이 계속
assert.equal(nextDelegate(order, "a", (id) => id === "a"), "a");
// 아무도 없으면 null (대표를 바꾸지 않는다)
assert.equal(nextDelegate(order, "a", () => false), null);
assert.equal(nextDelegate([], null, all), null);
// GM 이 직접 c 로 바꾼 뒤에는 c 다음(d)부터 이어진다
let cur = "a";
cur = nextDelegate(order, cur, all); assert.equal(cur, "b");
cur = "c";                                   // 덮어쓰기
cur = nextDelegate(order, cur, all); assert.equal(cur, "d");
cur = nextDelegate(order, cur, all); assert.equal(cur, "a");
// 라운드를 돌리면 모두가 한 번씩 (순서대로)
const seen = []; cur = null;
for (let i = 0; i < 4; i++) { cur = nextDelegate(order, cur, all); seen.push(cur); }
assert.deepEqual(seen, order);

// 탈락: 사망·소멸 표시, 최대 마력이 있는데 마력 0
assert.equal(isOut({ system: { status: { death: true }, mana: { value: 3, max: 5 } } }), true);
assert.equal(isOut({ system: { status: { extinction: true } } }), true);
assert.equal(isOut({ system: { status: {}, mana: { value: 0, max: 5 } } }), true);
assert.equal(isOut({ system: { status: {}, mana: { value: 2, max: 5 } } }), false);
assert.equal(isOut({ system: { status: {}, mana: { value: 0, max: 0 } } }), false);   // 마력을 안 쓰는 캐릭터
assert.equal(isOut(null), false);                                                    // 캐릭터 없는 플레이어
console.log("delegate-order ok");
