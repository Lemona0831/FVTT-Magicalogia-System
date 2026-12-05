// 실행: node tests/chat-log-toc.test.mjs — 세션 로그의 단계 소제목과 장면 목차
import assert from "node:assert/strict";
import { phaseLabel, sceneLabel, buildToc, buildLogHTML, classify } from "../module/sheet-v3/chat-log.js";

assert.equal(phaseLabel("intro"), "도입");
assert.equal(phaseLabel("main", 3), "메인 3사이클");
assert.equal(phaseLabel("main", 0), "메인 1사이클");
assert.equal(phaseLabel("climax", 0), "클라이맥스");
assert.equal(phaseLabel(undefined), null);

assert.equal(sceneLabel({ title: "셰리의 장면", sub: "메인 2사이클 · 1번째 장면 · 옥상" }), "셰리의 장면 · 옥상");
assert.equal(sceneLabel({ title: "마스터 장면", sub: "메인 2사이클 · 셰리의 장면 안" }), "마스터 장면");
assert.equal(sceneLabel({ title: "마스터 장면", sub: "" }), "마스터 장면");

// 열기 카드 → classify 가 단계를 읽는다
const open = (title, sub, scene, t) => ({ style: 0, alias: title, timestamp: t,
  content: `<div class="csk-open-card"><span class="csk-open-label">장면 열기</span><span class="csk-open-title">${title}</span>${sub ? `<span class="csk-open-sub">${sub}</span>` : ""}</div>`,
  flags: { "chat-sidekick": { type: "open", scene } } });
const say = (who, text, t) => ({ style: 2, alias: who, content: text, flags: {}, timestamp: t });
const c = classify(open("셰리의 장면", "메인 1사이클 · 1번째 장면", { title: "셰리", master: false, phase: "main", cycle: 1 }, 1));
assert.deepEqual([c.kind, c.phase, c.cycle, c.master], ["scene", "main", 1, false]);

const items = [
  { kind: "scene", title: "예전 장면", sub: "", phase: null, time: 0 },                       // 단계 없음 + 맨 앞 → 소제목 없음
  { kind: "say", who: "가", parts: ["…"], time: 1 },
  { kind: "scene", title: "도입 장면", sub: "도입", phase: "intro", cycle: 0, time: 2 },
  { kind: "scene", title: "셰리의 장면", sub: "메인 1사이클 · 1번째 장면 · 옥상", phase: "main", cycle: 1, time: 3 },
  { kind: "scene", title: "마스터 장면", sub: "", phase: null, time: 4 },                      // 단계 없음 → 앞 소제목을 이어받는다
  { kind: "scene", title: "토와의 장면", sub: "", phase: "main", cycle: 1, time: 5 },
  { kind: "scene", title: "셰리의 장면", sub: "", phase: "main", cycle: 2, time: 6 },
  { kind: "scene", title: "결전", sub: "", phase: "climax", cycle: 0, time: 7 }
];
const toc = buildToc(items);
assert.deepEqual(toc.sections.map((s) => [s.label, s.id, s.scenes.map((x) => x.label)]), [
  [null, null, ["예전 장면"]],
  ["도입", "ph-1", ["도입 장면"]],
  ["메인 1사이클", "ph-2", ["셰리의 장면 · 옥상", "마스터 장면", "토와의 장면"]],
  ["메인 2사이클", "ph-3", ["셰리의 장면"]],
  ["클라이맥스", "ph-4", ["결전"]]
]);
assert.deepEqual(toc.anchors.get(0), { scene: "sc-1" });
assert.deepEqual(toc.anchors.get(2), { scene: "sc-2", phase: { id: "ph-1", label: "도입" } });
assert.deepEqual(toc.anchors.get(4), { scene: "sc-4" });
assert.equal(toc.anchors.has(1), false);
assert.deepEqual(buildToc([{ kind: "say", who: "가", parts: [], time: 0 }]).sections, []);

// 문서: 목차 링크와 본문 앵커가 맞고, 소제목은 단계가 바뀌는 장면 앞에만
const msgs = [
  open("셰리의 장면", "메인 1사이클 · 1번째 장면 · 옥상", { title: "셰리", master: false, phase: "main", cycle: 1 }, 1000),
  say("셰리", "안녕", 2000),
  open("마스터 장면", "메인 1사이클", { title: "", master: true, phase: "main", cycle: 1 }, 3000),
  open("토와의 장면", "메인 2사이클 · 1번째 장면", { title: "토와", master: false, phase: "main", cycle: 2 }, 4000)
];
const html = buildLogHTML(msgs);
assert.match(html, /<nav class="toc"[^>]*><h2>목차<\/h2><section><h3><a href="#ph-1">메인 1사이클<\/a><\/h3><ol><li><a href="#sc-1">셰리의 장면 · 옥상<\/a>/);
assert.match(html, /<h2 class="phase" id="ph-1">메인 1사이클<\/h2>\n<h2 class="scene" id="sc-1">/);
assert.match(html, /<h2 class="scene" id="sc-2">/);
assert.match(html, /<h2 class="phase" id="ph-2">메인 2사이클<\/h2>\n<h2 class="scene" id="sc-3">/);
assert.equal((html.match(/class="phase"/g) ?? []).length, 2);
// 장면 카드가 없으면 목차 없음, 귓속말은 여전히 빠진다
const plain = buildLogHTML([say("가", "말", 1), { ...open("비밀 장면", "", { phase: "main", cycle: 1 }, 2), whisper: ["x"] }]);
assert.doesNotMatch(plain, /class="toc"/);
assert.doesNotMatch(plain, /비밀 장면/);
console.log("chat-log-toc: ok");
