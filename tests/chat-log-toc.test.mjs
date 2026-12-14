// 실행: node tests/chat-log-toc.test.mjs — 세션 로그의 단계 소제목과 장면 목차
import assert from "node:assert/strict";
import { phaseLabel, phaseFromSub, sceneLabel, sceneParts, groupLabel, buildToc, buildLogHTML, classify } from "../module/sheet-v3/chat-log.js";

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
assert.deepEqual(toc.sections.map((s) => [s.label, s.href, s.scenes.map((x) => x.label)]), [
  [null, "sc-1", ["예전 장면"]],
  ["도입 페이즈", "ph-1", ["도입 장면"]],
  ["1사이클", "ph-2", ["셰리의 장면 · 옥상", "마스터 장면", "토와의 장면"]],
  ["2사이클", "ph-3", ["셰리의 장면"]],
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
assert.match(html, /<nav class="toc" id="toc" aria-label="목차"><div class="toc-h"><h2>목차<\/h2><span class="meta">3개 장면<\/span><\/div><div class="grp"><a class="ph" href="#ph-1">1사이클<\/a><ol><li class="pc"><a href="#sc-1"><i class="dot" style="--c:#8a857d"><\/i><span class="nm">셰리<\/span><span class="nt">옥상<\/span><span class="tm">/);
assert.match(html, /<li class="ms"><a href="#sc-2"><i class="dot"><\/i><span class="nm">마스터 장면<\/span><span class="tm">/);
assert.match(html, /<a class="tocl" href="#toc">목차로<\/a>/);
assert.doesNotMatch(html, /class="day/);   // 하루짜리 로그는 날짜 구분 없음
assert.match(html, /<h2 class="phase" id="ph-1">메인 1사이클<\/h2>\n<h2 class="scene" id="sc-1">/);
assert.match(html, /<h2 class="scene" id="sc-2">/);
assert.match(html, /<h2 class="phase" id="ph-2">메인 2사이클<\/h2>\n<h2 class="scene" id="sc-3">/);
assert.equal((html.match(/class="phase"/g) ?? []).length, 2);
// 장면 카드가 없으면 목차 없음, 귓속말은 여전히 빠진다
const plain = buildLogHTML([say("가", "말", 1), { ...open("비밀 장면", "", { phase: "main", cycle: 1 }, 2), whisper: ["x"] }]);
assert.doesNotMatch(plain, /class="toc"/);
assert.doesNotMatch(plain, /class="tocl"/);
assert.doesNotMatch(plain, /비밀 장면/);

// 부제에서 단계 읽기 (단계 플래그가 없는 예전 열기 카드)
assert.deepEqual(phaseFromSub("메인 3사이클 · 흑막"), { phase: "main", cycle: 3 });
assert.deepEqual(phaseFromSub("도입"), { phase: "intro", cycle: 0 });
assert.deepEqual(phaseFromSub("클라이맥스 페이즈"), { phase: "climax", cycle: 0 });
assert.deepEqual(phaseFromSub("옥상"), { phase: null, cycle: 0 });
assert.deepEqual(phaseFromSub(""), { phase: null, cycle: 0 });
assert.deepEqual(sceneParts({ title: "모리타 나오기의 장면", sub: "메인 1사이클" }), { name: "모리타 나오기", note: "", master: false });
assert.deepEqual(sceneParts({ title: "마스터 장면", sub: "메인 4사이클 · 흑막" }), { name: "마스터 장면", note: "흑막", master: true });
assert.equal(groupLabel("main:6"), "6사이클");
assert.equal(groupLabel("end"), "엔딩");
assert.equal(groupLabel(null), null);
const c2 = classify(open("셰리의 장면", "메인 2사이클 · 옥상", { title: "셰리" }, 1));
assert.deepEqual([c2.phase, c2.cycle], ["main", 2]);
const c3 = classify(open("셰리의 장면", "메인 2사이클", { title: "셰리", phase: "main", cycle: 5 }, 1));
assert.equal(c3.cycle, 5);   // 플래그가 있으면 플래그가 먼저

// 실제 로그 모양: 단계 플래그 없음, 묘사 속 '도입 페이즈'·'엔딩', 이틀에 걸침
const at = (d, h, m) => new Date(2026, 10, d, h, m).getTime();
const desc = (text, t) => ({ style: 0, alias: "GM", content: text, flags: { "chat-sidekick": { type: "desc" } }, timestamp: t });
const old = (title, sub, t) => open(title, sub, { title }, t);
const log = [
  desc("<p>「제목」</p><p>도입 페이즈</p>", at(24, 13, 48)),
  say("GM", "도서관", at(24, 13, 50)),
  old("모리타 나오기의 장면", "메인 1사이클", at(24, 15, 37)),
  old("마스터 장면", "메인 1사이클 · 종이비행기의 행방", at(24, 16, 12)),
  old("히나타 아오이의 장면", "메인 2사이클", at(24, 18, 57)),
  old("마스터 장면", "메인 2사이클 · 흑막", at(27, 13, 34)),
  old("히나타 아오이의 장면", "메인 3사이클", at(27, 17, 46)),
  desc("엔딩", at(27, 18, 20)),
  say("모리타 나오기", "잘가라", at(27, 18, 30))
];
const big = buildLogHTML(log, { pcs: ["모리타 나오기", "히나타 아오이"] });
const groups = [...big.matchAll(/<div class="grp( solo)?"><a class="ph" href="#([\w-]+)">([^<]+)<\/a>/g)].map((m) => [m[3], m[2], !!m[1]]);
assert.deepEqual(groups, [
  ["도입 페이즈", "ph-intro", true],
  ["1사이클", "ph-1", false],
  ["2사이클", "ph-2", false],
  ["3사이클", "ph-3", false],
  ["엔딩", "ph-end", true]
]);
assert.match(big, /<div class="desc" id="ph-intro">/);
assert.match(big, /<div class="desc" id="ph-end">/);
assert.match(big, /<span class="meta">5개 장면 · 11월 24일, 11월 27일<\/span>/);
// 날짜 구분: 첫날(.first)은 여러 날일 때만, 실제 날짜가 바뀌는 장면 앞에
assert.match(big, /<ol><li class="day first"><span>11월 24일<\/span><\/li><li class="pc"><a href="#sc-1">/);
assert.match(big, /<li class="day"><span>11월 27일<\/span><\/li><li class="ms"><a href="#sc-4">/);
assert.equal((big.match(/<li class="day/g) ?? []).length, 2);
// PC 색 점, 마스터는 속이 빈 네모(색 없음), 부제는 '· ' 뒤
assert.match(big, /<a href="#sc-1"><i class="dot" style="--c:#2f5f8f"><\/i><span class="nm">모리타 나오기<\/span><span class="tm">15:37<\/span>/);
assert.match(big, /<a href="#sc-3"><i class="dot" style="--c:#8f3a5c"><\/i><span class="nm">히나타 아오이<\/span>/);
assert.match(big, /<a href="#sc-4"><i class="dot"><\/i><span class="nm">마스터 장면<\/span><span class="nt">흑막<\/span>/);
// 본문 소제목도 부제에서 읽은 단계로
assert.match(big, /<h2 class="phase" id="ph-1">메인 1사이클<\/h2>\n<h2 class="scene" id="sc-1">/);
assert.match(big, /scroll-margin-top: 72px/);
assert.match(big, /@media print[\s\S]*\.toc \{ break-after: page; \}/);

// 표시 뒤에 같은 단계 장면이 오면 표시의 묶음에 들어간다 (엔딩 장면에 마지막 사이클 부제가 붙은 경우)
const t2 = buildToc([
  { kind: "scene", title: "가의 장면", sub: "", phase: "main", cycle: 6, time: 0 },
  { kind: "desc", who: "GM", parts: ["엔딩"], time: 1 },
  { kind: "scene", title: "나의 장면", sub: "", phase: "main", cycle: 6, time: 2 }
]);
assert.deepEqual(t2.sections.map((s) => [s.label, s.scenes.length]), [["6사이클", 1], ["엔딩", 1]]);
assert.deepEqual(t2.anchors.get(1), { mark: "ph-end" });
// 장면 없이 표시만 있으면 목차 없음
assert.deepEqual(buildToc([{ kind: "desc", who: "GM", parts: ["엔딩"], time: 1 }]).sections, []);
console.log("chat-log-toc: ok");
