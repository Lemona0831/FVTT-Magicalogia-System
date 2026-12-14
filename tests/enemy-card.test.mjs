// 실행: node tests/enemy-card.test.mjs — 플레이어 공개용 에너미 카드: 공개한 것만 데이터에 들어가는가
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { buildCard, cardConfig, stripSecrets, manaStat, dots, CARD_PARTS } from "../module/sheet-v3/enemy-card-data.js";
// 마력은 데이터 수치(최대 마력) 하나. 현재 마력이 바뀌어도 카드는 그대로
assert.deepEqual(manaStat({ value: 3, max: 12 }), { text: "12", empty: false });
assert.deepEqual(manaStat({ value: 0, max: 12 }), { text: "12", empty: false });
assert.deepEqual(manaStat({ value: 5, max: 0 }), { text: "5", empty: false });
assert.deepEqual(manaStat({}), { text: "0", empty: true });

// 설정 기본값: 모두 감춤, 자동 공개 켬
const c0 = cardConfig(undefined);
assert.equal(Object.values(c0.show).some(Boolean), false);
assert.deepEqual(c0.spells, {});
assert.equal(c0.autoReveal, true);
assert.equal(cardConfig({ autoReveal: false }).autoReveal, false);
assert.deepEqual(cardConfig({ spells: { a: true, b: false, c: "yes" } }).spells, { a: true, b: false });
assert.deepEqual(CARD_PARTS.map((p) => p.key), ["kind", "mana", "stats", "talents", "soul", "trueLook", "anchor", "desc"]);

assert.equal(stripSecrets('<p>보임</p><section class="secret" id="s1"><p>GM 메모</p></section><p>끝</p>'), "<p>보임</p><p>끝</p>");
assert.equal(dots(3).length, 3); assert.equal(dots(-1).length, 0); assert.equal(dots(40).length, 12);

const SECRET = "비밀메모XYZ";
const src = (cfg) => ({
  name: "물거품의 금서", img: "a.webp", kindLabel: "서적경", allows: { soul: true, trueLook: true, anchor: false }, rank: "3",
  attack: 4, defence: 2, rootForce: 5, mana: { value: 6, max: 12, tmp: 2 },
  talents: ["물", "꿈"], spirit: "", trueLook: { name: "거품의 왕", effect: "모두 녹인다", img: "t.webp" }, anchors: ["누군가"],
  spells: [
    { id: "s1", name: "긴급 소환", type: "소환", talent: "물", cost: "2", desc: `<p>효과</p><section class="secret"><p>${SECRET}</p></section>` },
    { id: "s2", name: "숨은 마법", type: "주문", talent: "꿈", cost: "X", desc: "<p>비공개 효과</p>" }
  ],
  desc: `<p>해설</p><section class="secret"><p>${SECRET}</p></section>`, cfg: cardConfig(cfg)
});

// 아무것도 공개하지 않으면(장서도 모두 감춤): 이름·초상만, 나머지는 데이터에 없다
const none = buildCard(src({ spells: { s1: false, s2: false } }));
assert.equal(none.name, "물거품의 금서");
for (const k of ["kind", "mana", "stats", "talents", "soul", "trueLook", "anchor", "desc", "spells"]) assert.equal(none[k], null, k);
assert.equal(none.blank, true);
assert.doesNotMatch(JSON.stringify(none), /서적경|거품의 왕|긴급 소환|숨은 마법|해설|비밀/);

// 일부 공개: 공개한 항목·마법만, 비밀 블록은 빠진다
const cfg = { show: { kind: true, mana: true, stats: true, talents: true, soul: true, trueLook: false, anchor: true, desc: true }, spells: { s2: false } };
const some = buildCard(src(cfg));
assert.deepEqual([some.kind.text, some.kind.rank], ["서적경", "랭크 3"]);
assert.deepEqual(some.mana.stat, { text: "12", empty: false });
assert.deepEqual(some.stats.rows.map((r) => [r.label, r.dots.length]), [["공격력", 4], ["방어력", 2], ["근원력", 5]]);
assert.deepEqual(some.talents.list, ["물", "꿈"]);
assert.equal(some.soul, null);        // 공개했지만 비어 있으면 뺀다
assert.equal(some.trueLook, null);    // 감춤
assert.equal(some.anchor, null);      // 이 종류에는 앵커가 없다
assert.deepEqual(some.spells.list.map((s) => s.id), ["s1"]);
assert.equal(some.desc.html, "<p>해설</p>");
const json = JSON.stringify(some);
assert.doesNotMatch(json, new RegExp(SECRET));
assert.doesNotMatch(json, /숨은 마법|비공개 효과|거품의 왕|모두 녹인다/);
assert.equal(some.blank, false);

// GM 공개 설정 화면: 모두 들어 있고 on 으로 공개 여부를 표시 (종류에 없는 앵커는 빼고)
const ed = buildCard(src(cfg), { edit: true });
assert.equal(ed.trueLook.on, false); assert.equal(ed.trueLook.name, "거품의 왕");
assert.equal(ed.soul.on, true); assert.equal(ed.soul.empty, true);
assert.equal(ed.anchor, null);
assert.deepEqual(ed.spells.list.map((s) => [s.id, s.on]), [["s1", true], ["s2", false]]);
assert.equal(ed.spells.autoReveal, true);
assert.doesNotMatch(JSON.stringify(ed), new RegExp(SECRET)); // GM 화면도 '플레이어에게 보일 글' 기준

// 템플릿: 플레이어 화면에는 눈 버튼·도구줄이 없고, GM 화면에는 있다
const require = createRequire(import.meta.url);
let Handlebars;
try { Handlebars = require("C:/Program Files/Foundry Virtual Tabletop/resources/app/node_modules/handlebars"); } catch (e) { Handlebars = null; }
if (Handlebars) {
  const tpl = Handlebars.compile(readFileSync(new URL("../templates/sheet-v3/enemy-card.html", import.meta.url), "utf8"));
  const player = tpl({ card: some, gm: false });
  assert.doesNotMatch(player, /mglg-ec-eye|mglg-ec-tools|숨은 마법/);
  assert.match(player, /긴급 소환/);
  assert.match(player, /<span class="mglg-ec-num">12<\/span>/);
  assert.doesNotMatch(player, />\s*6\s*</);   // 마력 숫자는 나오지 않는다
  const gm = tpl({ card: ed, gm: true, published: false });
  assert.match(gm, /class="mglg-ec-eye" data-spell="s2" aria-pressed="false"/);
  assert.match(gm, /mglg-ec-publish/);
  assert.match(tpl({ card: none, gm: false }), /아직 공개된 정보가 없습니다/);
}
console.log("enemy-card: ok");

// 장서는 기본 공개, false 로 감춘 것만 빠진다. GM 이 고친 글은 시트 값 대신 (빈 칸은 무시, 종류는 고치지 않는다)
{
  const c = cardConfig({ spells: { a: false, b: true, c: "x" }, text: { mana: " 7-1 ", talents: "  ", kind: "x" } });
  assert.deepEqual(c.spells, { a: false, b: true });
  assert.equal(buildCard({ name: "x", spells: [{ id: "q", name: "q" }] }).spells.list.length, 1);   // 설정이 없으면 장서는 공개
  assert.deepEqual(c.text, { mana: "7-1" });
  const card = buildCard({ name: "태양", mana: { value: 6, max: 6 }, spells: [{ id: "a", name: "혜성" }, { id: "z", name: "폭탄 상자" }],
    cfg: cardConfig({ show: { mana: true, desc: true }, spells: { a: false }, text: { mana: "7-1", desc: "고친 해설" } }) });
  assert.equal(card.mana.custom, "7-1");
  assert.deepEqual(card.spells.list.map((s) => s.name), ["폭탄 상자"]);
  assert.equal(card.desc.custom, "고친 해설");   // 해설이 비어 있어도 고친 글이 있으면 보인다
}
console.log("enemy-card custom: ok");
