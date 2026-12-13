// 실행: node tests/true-look-portrait.test.mjs — 진정한 모습일 때 시트 초상화
import assert from "node:assert/strict";
const { portraitOf } = await import("../module/sheet-v3/true-look.js");
const a = (tl) => ({ img: "a.webp", system: { true_look: tl } });
assert.deepEqual(portraitOf(a({ check: true, img: "t.webp" })), { img: "t.webp", edit: "system.true_look.img", title: "진정한 모습 그림 · 클릭하면 바꿉니다", trueLook: true });
assert.equal(portraitOf(a({ check: false, img: "t.webp" })).img, "a.webp");   // 꺼져 있으면 평소 그림
assert.equal(portraitOf(a({ check: true, img: "" })).img, "a.webp");          // 그림이 없으면 평소 그림
assert.equal(portraitOf(a({ check: true, img: "" })).edit, "img");
assert.equal(portraitOf(a(undefined)).trueLook, false);
assert.equal(portraitOf({ img: "b.webp", system: {} }).img, "b.webp");
console.log("true-look-portrait: ok");
