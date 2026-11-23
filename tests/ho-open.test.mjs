import assert from "node:assert/strict";
globalThis.CONST = { DOCUMENT_OWNERSHIP_LEVELS: { NONE: 0, OBSERVER: 2 } };
globalThis.game = { user: { isGM: false } };
const { hoIsOpen } = await import("../module/sheet-v3/handout.js");

/** 세션 도우미의 펼침 처리를 그대로 흉내 낸다: 머리줄 클릭(click)과 다시 그리기(open) */
export function helper(gm, isOpen = hoIsOpen) {
  const self = {};
  return {
    click: (id) => { self.t ??= new Set(); self.t.has(id) ? self.t.delete(id) : self.t.add(id); },
    open: (id) => isOpen(id, gm, self.t)
  };
}

// 플레이어: 처음엔 모두 펼침 → a 를 접음 → GM 이 c 를 새로 공개 → c 는 펼침, a 는 접힘, b 는 펼침
const p = helper(false);
assert.ok(p.open("a") && p.open("b"));
p.click("a");
assert.equal(p.open("a"), false);
assert.equal(p.open("b"), true);
assert.equal(p.open("c"), true, "나중에 공개된 핸드아웃은 펼쳐져 나와야 한다");
p.click("a");
assert.equal(p.open("a"), true);                  // 다시 누르면 펼침

// GM: 기본 접힘, 편 것은 다시 그려도 펼침, 새 항목은 접힘
const g = helper(true);
assert.equal(g.open("a"), false);
g.click("a");
assert.equal(g.open("a"), true);
assert.equal(g.open("a"), true);
assert.equal(g.open("c"), false);
console.log("ho-open ok");
