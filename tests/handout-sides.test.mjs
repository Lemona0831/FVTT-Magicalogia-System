// 실행: node tests/handout-sides.test.mjs — '[핸드아웃 앞면] / [핸드아웃 뒷면]' 형식 붙여넣기
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
globalThis.CONST = { DOCUMENT_OWNERSHIP_LEVELS: { NONE: 0, OBSERVER: 2 } };
globalThis.game = { user: { isGM: false } };
const { parseBlocks } = await import("../module/sheet-v3/handout.js");

const text = readFileSync(new URL("./fixtures/ho-sides.txt", import.meta.url), "utf8");
const b = parseBlocks(text);
assert.deepEqual(b.map((x) => x.title), ["PC1: 세상 끝의 용", "PC2: 찬란한 그대", "로빈", "성하 마을", "역참 마을"]);
assert.ok(b.every((x) => x.kind === "ho" && x.pub && x.secret));

const [pc1, pc2, robin, town, inn] = b;
// 권장은 공개 정보 첫 줄로
assert.ok(pc1.pub.startsWith("권장: 용종\n\n당신은 「햇살의 나라」"));
assert.ok(pc1.pub.includes("시나리오 앵커: PC2"));
assert.ok(pc1.secret.startsWith("눈앞의 인간은"));
assert.ok(pc1.secret.includes("단막극의 배역"));
// 다음 제목 줄이 앞 블록 비밀에 섞이지 않는다
assert.ok(!pc1.secret.includes("PC2: 찬란한 그대"));
assert.ok(!pc2.secret.includes("로빈\n") && !pc2.secret.endsWith("로빈"));
assert.ok(pc2.pub.startsWith("권장: 특별히 없음"));
assert.ok(pc2.secret.includes("※ 위의 두 핸드아웃은"));     // 블록 사이 메모는 앞 블록에 남는다
assert.ok(!pc2.secret.includes("[핸드아웃"));
// 로빈: 비밀 1·2 를 한 비밀에
assert.ok(robin.pub.startsWith("대법전의 마법사"));
assert.ok(robin.pub.includes("【비밀】이 2개"));
assert.ok(robin.secret.startsWith("비밀 1\n\nPC1은 기억해 낸다"));
assert.ok(robin.secret.includes("\n\n비밀 2\n\n지금의 로빈은"));
assert.ok(robin.secret.includes("마소가 1점 발생한다"));
assert.ok(!robin.secret.includes("성하 마을"));
assert.ok(town.pub.startsWith("햇살의 나라의 성하 마을") && town.secret.startsWith("단장 〈태양〉"));
assert.ok(!town.secret.includes("역참 마을"));
assert.ok(inn.secret.startsWith("유독 커다란 여관") && inn.secret.includes("어둠이 걷히"));

// 뒷면이 없거나 제목이 없는 경우, CRLF
const crlf = "가방\r\n[핸드아웃 앞면]\r\n공개만\r\n\r\n상자 (권장: 없음)\r\n[핸드아웃 앞면]\r\n앞\r\n[핸드아웃 뒷면]\r\n뒤\r\n";
assert.deepEqual(parseBlocks(crlf), [
  { kind: "ho", title: "가방", pub: "공개만", secret: "" },
  { kind: "ho", title: "상자", pub: "권장: 없음\n\n앞", secret: "뒤" }
]);
// 기존 형식은 그대로
assert.deepEqual(parseBlocks("●HO「열쇠」\n앞\n【비밀】\n뒤").map((x) => [x.title, x.pub, x.secret]), [["열쇠", "앞", "뒤"]]);
console.log("handout-sides: ok");
