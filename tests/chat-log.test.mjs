import assert from "node:assert/strict";
import { isPublic, lastSessionStart, cleanHTML, parseCard, parsePlot, classify, group, buildLogHTML } from "../module/sheet-v3/chat-log.js";

// 공개 메시지만
assert.equal(isPublic({ whisper: [] }), true);
assert.equal(isPublic({ whisper: ["x"] }), false);
assert.equal(isPublic({ whisper: [], blind: true }), false);

// 마지막 세션: 3시간 넘게 끊긴 뒤부터
const H = 3600e3;
assert.equal(lastSessionStart([0, 1000, 5 * H, 5 * H + 10, 6 * H]), 5 * H);
assert.equal(lastSessionStart([0, 2 * H, 4 * H]), 0);
assert.equal(lastSessionStart([]), 0);

// 그림·스타일·스크립트를 뺀다
assert.equal(cleanHTML('<span class="csk-weird" style="transform:x">킥</span><img src="a.png"><script>x</script>'), "<span>킥</span>");
assert.equal(cleanHTML('<h2 class="csk-h">장면 전환!</h2>'), "<b>장면 전환!</b>");

// 판정 카드 요약: 눈, 합계, 결과, 목표치
const card = `<div title="2d6 ≥ 5" class="mglg-card theme-summer out-special">
  <div class="mglg-card-who">단장 &lt;은막&gt;</div><div class="mglg-card-title">정열</div>
  <div class="mglg-card-stage"><div class="mglg-die"><i class="mglg-pip on"></i><i class="mglg-pip on"></i><i class="mglg-pip"></i></div><div class="mglg-die"><i class="mglg-pip on"></i></div>
  <span class="mglg-eq">=</span><span class="mglg-total">12</span></div>
  <div class="mglg-card-result">스페셜!</div><div class="mglg-card-target">목표치 <b>5</b></div></div>`;
const c = parseCard(card);
assert.deepEqual([c.who, c.title, c.total, c.dice, c.result, c.target, c.out, c.table], ["단장 <은막>", "정열", "12", [2, 1], "스페셜", "목표치 5", "special", false]);

// 플롯: 줄마다 눈, 사라진 눈 표시
const plot = parsePlot(`<div class="mglg-plot"><div class="pvs"><b>선공</b> 공격</div><div class="pr"><span class="pl">공격</span><span class="pdice"><span class="pd atk"><img src="x" alt="4" /></span><span class="pd gone"><img src="y" alt="5" /></span></span></div></div>`);
assert.deepEqual(plot.rows, [{ label: "공격", dice: [{ n: "4", gone: false }, { n: "5", gone: true }] }]);

// 분류
const t = 1000;
assert.equal(classify({ style: 0, alias: "묘사", content: "출석체크", flags: { "chat-sidekick": { type: "desc" }, cgmp: { subType: 1 } }, timestamp: t }).kind, "desc");
assert.deepEqual((({ kind, who }) => ({ kind, who }))(classify({ style: 1, alias: "PM (PL)", content: "아 아", flags: { "chat-sidekick": { type: "pl" } }, timestamp: t })), { kind: "pl", who: "PM" });
assert.equal(classify({ style: 2, alias: "카나에", content: "\"아\"", flags: {}, timestamp: t }).kind, "say");
const sc = classify({ style: 0, alias: "유토의 장면", content: '<div class="csk-open-card"><span class="csk-open-label">장면 열기</span><span class="csk-open-title">유토의 장면</span><span class="csk-open-sub">메인 1사이클</span></div>', flags: {}, timestamp: t });
assert.deepEqual([sc.kind, sc.title, sc.sub], ["scene", "유토의 장면", "메인 1사이클"]);
const r = classify({ style: 0, alias: "GM", content: "6", flavor: "", rolls: [{ formula: "2d6 + 0", total: 6 }], flags: {}, timestamp: t });
assert.deepEqual([r.kind, r.card.total, r.card.target, r.card.title], ["roll", "6", "2d6", "굴림"]);
const n = classify({ style: 0, alias: "세션", content: '<div class="mglg-sess-chat"><b>정보 공개</b> · 의뢰</div>', flags: {}, timestamp: t });
assert.deepEqual([n.kind, n.who], ["note", ""]);

// 같은 사람이 5분 안에 이어서 한 말은 묶는다
const say = (who, time, html = "x") => ({ kind: "say", who, time, html });
const g = group([say("a", 0), say("a", 60e3), say("b", 70e3), say("b", 70e3 + 6 * 60e3)]);
assert.deepEqual(g.map((e) => [e.who, e.parts.length]), [["a", 2], ["b", 1], ["b", 1]]);

// 문서: 귓속말은 빠지고, 이름은 이스케이프
const html = buildLogHTML([
  { style: 2, alias: "<i>나</i>", content: "공개", flags: {}, timestamp: t, whisper: [] },
  { style: 2, alias: "GM", content: "비밀", flags: {}, timestamp: t + 1, whisper: ["u"] }
], { title: "제목" });
assert.ok(html.includes("공개") && !html.includes("비밀"));
assert.ok(html.includes("&lt;i&gt;나&lt;/i&gt;"));
console.log("chat-log ok");

// ':: ' 로 시작하는 줄은 지문, PC 이름에는 색
import { lineHTML } from "../module/sheet-v3/chat-log.js";
assert.equal(lineHTML(":: 고개를 든다"), '<p class="act">고개를 든다</p>');
assert.equal(lineHTML("\"안녕\""), "<p>\"안녕\"</p>");
const h2 = buildLogHTML([{ style: 2, alias: "카나에", content: "아", flags: {}, timestamp: 1, whisper: [] }, { style: 2, alias: "경비", content: "멈춰", flags: {}, timestamp: 2, whisper: [] }], { pcs: ["카나에"] });
assert.ok(/class="say pc"><div class="who" style="color:#[0-9a-f]{6}">카나에/.test(h2));
assert.ok(h2.includes('<div class="say"><div class="who">경비'));
console.log("chat-log lines ok");
