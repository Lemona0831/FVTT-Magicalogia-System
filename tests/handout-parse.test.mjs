import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
globalThis.CONST = { DOCUMENT_OWNERSHIP_LEVELS: { NONE: 0, OBSERVER: 2 } };
globalThis.game = { user: { isGM: false } };
const { parseBlocks } = await import("../module/sheet-v3/handout.js");
const t = `●정보 「의뢰에 대하여」

하쿠오시에서는 괴물이 습격했다.

또한 단장이 발견되었다.
※이 정보에 【비밀】은 없다.

―――
●정보 「종말을 자아내는 성해」
금서.
※이 정보에 【비밀】은 없다.

―――
◆「도입2」
정보 「별을 쫓는 미티어」를 공개한다.
―――
●정보 「별을 쫓는 미티어」
SF풍 작품.

줄거리
소녀가 여행한다.
※이 정보에 【비밀】은 없다.
―――
●HO「상점가」
공개 문장
【비밀】
비밀 문장
★GM 메모는 제외`;
const b = parseBlocks(t);
assert.deepEqual(b.map((x) => [x.kind, x.title]), [["info", "의뢰에 대하여"], ["info", "종말을 자아내는 성해"], ["info", "별을 쫓는 미티어"], ["ho", "상점가"]]);
assert.equal(b[0].pub, "하쿠오시에서는 괴물이 습격했다.\n\n또한 단장이 발견되었다.");
assert.equal(b[0].secret, "");
assert.equal(b[2].pub, "SF풍 작품.\n\n줄거리\n소녀가 여행한다.");
assert.equal(b[3].pub, "공개 문장"); assert.equal(b[3].secret, "비밀 문장");
console.log("parse ok");
{
  const r = parseBlocks("●정보 「A」, 정보 「B」 공개\n본문\n―――\n●HO:연구소\n공개\n【비밀】\n비밀\n―――\n●HO「이세계」\n내용");
  assert.deepEqual(r.map((x) => [x.kind, x.title]), [["ho", "연구소"], ["ho", "이세계"]]);   // 목차식 한 줄은 제외, 콜론 형식도 인식
  console.log("parse2 ok");
}
