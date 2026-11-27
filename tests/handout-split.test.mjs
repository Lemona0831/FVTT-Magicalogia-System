// 실행: node tests/handout-split.test.mjs — 비밀과 공개 정보(개요)를 따로 공개한다
import assert from "node:assert/strict";
globalThis.CONST = { DOCUMENT_OWNERSHIP_LEVELS: { NONE: 0, OBSERVER: 2 } };
const top = { id: "s1", name: "시나리오", type: "JournalEntry", folder: null, sort: 0 };
const ho = { id: "h1", name: "HO", type: "JournalEntry", folder: top, sort: 0 };
const inf = { id: "i1", name: "INFO", type: "JournalEntry", folder: top, sort: 0 };
const P1 = { id: "p1", name: "가", isGM: false }, P2 = { id: "p2", name: "나", isGM: false }, GM = { id: "g", name: "GM", isGM: true };
/** 저널 목: ownership 을 실제로 들고, update/setFlag 를 기록한다 */
function J(id, name, folder, flags = {}, ownership = { default: 0 }) {
  const d = { id, name, folder, sort: 0, flags: { ...flags }, ownership: { ...ownership }, updates: [],
    getFlag: (_, k) => d.flags[k],
    setFlag: async (_, k, v) => { d.flags[k] = v; d.updates.push({ flag: k, v }); },
    testUserPermission: (u) => Math.max(d.ownership[u.id] ?? -1, d.ownership.default ?? 0) >= 2,
    update: async (u) => { d.updates.push(u); for (const [k, v] of Object.entries(u)) d.ownership[k.replace("ownership.", "")] = v; },
    pages: { contents: [] } };
  return d;
}
const chats = [];
function world(list) {
  const map = new Map(list.map((d) => [d.id, d]));
  globalThis.game = {
    user: P1, users: Object.assign([P1, P2, GM], { get: (id) => [P1, P2, GM].find((u) => u.id === id) }),
    journal: Object.assign([...list], { get: (id) => map.get(id) }), folders: [top, ho, inf],
    settings: { get: () => ({ scenario: "s1" }) }, actors: { get: () => undefined }
  };
  globalThis.ChatMessage = { create: (m) => chats.push(m) };
}
const H = await import("../module/sheet-v3/handout.js");

// --- 보이는 항목: 개요만 / 비밀만(부모 저널이 있으나 못 봄) / 비밀만(부모 저널이 안 옴) / 둘 다(예전 묶음 공개) ---
const A = J("A", "개요만", ho, { handout: { secretId: "As" } }, { default: 0, p1: 2 }), As = J("As", "개요만 (비밀)", ho, { handoutSecret: "A" });
const B = J("B", "비밀만", ho, { handout: { secretId: "Bs" }, handoutAt: 2 }), Bs = J("Bs", "비밀만 (비밀)", ho, { handoutSecret: "B" }, { default: 0, p1: 2 });
const Cs = J("Cs", "부모없음 (비밀)", ho, { handoutSecret: "C" }, { default: 0, p1: 2 });
const D = J("D", "둘다", ho, { handout: { secretId: "Ds" } }, { default: 0, p1: 2 }), Ds = J("Ds", "둘다 (비밀)", ho, { handoutSecret: "D" }, { default: 0, p1: 2 });
const E = J("E", "안보임", ho, { handout: { secretId: "Es" } }), Es = J("Es", "안보임 (비밀)", ho, { handoutSecret: "E" });
const Is = J("Is", "정보비밀 (비밀)", inf, { handoutSecret: "I" }, { default: 0, p1: 2 });
world([A, As, B, Bs, Cs, D, Ds, E, Es, Is]);
const v = (k = "ho") => H.visibleEntries(k).map((e) => [e.id, e.name, e.pub, e.sec, !!e.j]);
assert.deepEqual(v(), [
  ["A", "개요만", true, false, true], ["D", "둘다", true, true, true], ["Cs", "부모없음", false, true, false], ["B", "비밀만", false, true, true]
]);                                                                          // 순서는 handoutAt (B = 2)
assert.deepEqual(v("info"), [["Is", "정보비밀", false, true, false]]);       // 부모 없는 비밀은 비밀 저널의 폴더로 종류를 정한다
assert.deepEqual(H.visibleItems("ho").map((j) => j.id), ["A", "D"]);       // visibleItems 는 예전처럼 공개 정보만
assert.equal(H.secretTitle("이름 (비밀)"), "이름");
// GM 시트(as = 그 플레이어) 에서도 같은 판정, GM 자신은 부모 없는 비밀을 넣지 않는다
game.user = GM;
assert.deepEqual(H.visibleEntries("ho", [P1]).map((e) => e.id), ["A", "D", "Cs", "B"]);
assert.deepEqual(H.visibleEntries("ho").map((e) => e.id), ["A", "D", "E", "B"]);
assert.deepEqual(H.visibleEntries("ho", [P2]).map((e) => e.id), []);

// --- 시트 행: 비밀만이면 개요 내용 없이 이름과 비밀 ---
globalThis.TextEditor = { enrichHTML: async (h) => h };
game.user = P1;
{
  const g = await H.sheetRows(new Set(["B", "Cs", "D"]));
  const rows = Object.fromEntries(g.find((x) => x.kind === "ho").rows.map((r) => [r.id, r]));
  assert.equal(rows.B.secretOnly, true); assert.equal(rows.B.pubShown, false); assert.equal(rows.B.secretShown, true); assert.equal(rows.B.html, "");
  assert.equal(rows.Cs.name, "부모없음"); assert.equal(rows.Cs.hasSecret, true); assert.equal(rows.Cs.secretShown, true);
  assert.equal(rows.D.secretOnly, false); assert.equal(rows.D.secretShown, true);
  assert.equal(rows.A.secretOnly, false); assert.equal(rows.A.hasSecret, true);
}

// --- 공개·숨김은 서로 건드리지 않는다 ---
game.user = GM;
await H.setShown(E, "secret", "p2", true);
assert.equal(Es.ownership.p2, 2); assert.equal(E.ownership.p2, undefined);     // 비밀만 열고 개요 권한은 그대로
await H.setShown(E, "pub", "p2", true); await H.setShown(E, "pub", "p2", false);
assert.equal(E.ownership.p2, 0); assert.equal(Es.ownership.p2, 2);              // 개요를 숨겨도 비밀은 그대로
await H.setShown(E, "secret", "p2", false);
assert.equal(Es.ownership.p2, 0);
await H.setShownAll(E, "secret", true);
assert.equal(Es.ownership.default, 2); assert.equal(E.ownership.default, 0);
await H.setShownAll(E, "pub", true); await H.setShownAll(E, "pub", false);
assert.equal(E.ownership.default, 0); assert.equal(Es.ownership.default, 2);
await H.setShownActor(E, "secret", "npc1", true);
assert.deepEqual(Es.flags.shownActors, ["npc1"]); assert.equal(E.flags.shownActors, undefined);
await H.setShownActor(E, "pub", "npc1", true); await H.setShownActor(E, "pub", "npc1", false);
assert.deepEqual(E.flags.shownActors, []); assert.deepEqual(Es.flags.shownActors, ["npc1"]);
// 예전 묶음 공개(둘 다 OBSERVER)는 개요를 숨기면 비밀만 남는다
await H.setShown(D, "pub", "p1", false);
game.user = P1;
assert.deepEqual(H.visibleEntries("ho").find((e) => e.id === "D").pub, false);
assert.deepEqual(H.visibleEntries("ho").find((e) => e.id === "D").sec, true);

// --- 심연 엿보기 ---
assert.equal(H.pickRandom([], () => 0.5), null);
assert.equal(H.pickRandom(["a", "b", "c"], () => 0), "a");
assert.equal(H.pickRandom(["a", "b", "c"], () => 0.999999), "c");
{
  const X = J("X", "엑스", ho, { handout: { secretId: "Xs" } }), Xs = J("Xs", "엑스 (비밀)", ho, { handoutSecret: "X" }, { default: 0, p1: 2 });
  const Y = J("Y", "와이", ho, { handout: { secretId: "Ys" } }), Ys = J("Ys", "와이 (비밀)", ho, { handoutSecret: "Y" });
  const N = J("N", "비밀없음", ho, { handout: { secretId: null } });
  const Z = J("Z", "정보", inf, { handout: { secretId: "Zs", kind: "info" } }), Zs = J("Zs", "정보 (비밀)", inf, { handoutSecret: "Z" });
  world([X, Xs, Y, Ys, N, Z, Zs]);
  game.user = GM;
  assert.deepEqual(H.abyssPool("p1").map((j) => j.id), ["Y"]);                 // 이미 본 X, 비밀 없는 N, 정보(INFO) Z 는 제외
  assert.deepEqual(H.abyssPool("p2").map((j) => j.id), ["X", "Y"]);
  chats.length = 0;
  const got = await H.peekAbyss("p1", () => 0);
  assert.equal(got.id, "Y");
  assert.equal(Ys.ownership.p1, 2); assert.equal(Y.ownership.p1, undefined);   // 개요는 열지 않는다
  assert.equal(chats.length, 1); assert.deepEqual(chats[0].whisper.sort(), ["g", "p1"]);   // 그 사람과 GM 에게만
  assert.equal(await H.peekAbyss("p1"), null);                                   // 남은 것이 없으면 null
  assert.equal(chats.length, 1);
  game.user = P1;
  assert.equal(await H.peekAbyss("p2"), null);                                   // GM 만
}
console.log("handout-split: ok");
