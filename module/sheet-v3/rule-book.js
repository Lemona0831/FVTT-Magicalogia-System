/**
 * 룰북 창. 왼쪽 목록과 검색, 오른쪽 본문으로 나눠 "룰 모음" 일지를 읽는다 (세션 도우미의 '룰' 버튼으로 연다).
 */
import { ruleRows, seedRules, newRule, postRule, ruleMatches, decorateRule, linkRules } from "./rules.js";
import { resolveTheme } from "./actor-sheet-v3.js";
import { ensureFonts } from "./fonts.js";

const SIZE_KEY = "mglg-rule-font-size", SIZE_MIN = 14, SIZE_MAX = 22, SIZE_BASE = 16;
const readSize = () => { try { const n = Number(localStorage.getItem(SIZE_KEY)); return n >= SIZE_MIN && n <= SIZE_MAX ? n : SIZE_BASE; } catch (e) { return SIZE_BASE; } };
const saveSize = (n) => { try { localStorage.setItem(SIZE_KEY, String(n)); } catch (e) { /* 저장 못 해도 이번 창에는 적용된다 */ } };

/** 공백을 무시하고 q 를 찾는 정규식 */
const searchRegex = (q) => new RegExp([...q.replace(/\s+/g, "")].map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s*"), "gi");

/** 본문의 글자 노드에서 검색어를 찾아 <mark> 로 감싼다 */
function markMatches(body, q) {
  body._orig ??= body.innerHTML;
  body.innerHTML = body._orig;
  if (!q.trim()) return;
  const re = searchRegex(q), nodes = [];
  const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const node of nodes) {
    const text = node.nodeValue; re.lastIndex = 0;
    if (!re.test(text)) continue;
    re.lastIndex = 0;
    const frag = document.createDocumentFragment();
    let last = 0;
    for (const m of text.matchAll(re)) {
      frag.append(text.slice(last, m.index));
      const mark = document.createElement("mark"); mark.textContent = m[0]; frag.append(mark);
      last = m.index + m[0].length;
    }
    frag.append(text.slice(last));
    node.replaceWith(frag);
  }
}

export class RuleBookApp extends Application {
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      id: "mglg-rule-book", classes: ["mglg-sheet", "mglg-rulebook"], title: "룰",
      template: "systems/magicalogia/templates/sheet-v3/rule-book.html",
      width: 900, height: 720, resizable: true, minimizable: true,
      scrollY: [".mglg-rb-list", ".mglg-rb-pane"]
    });
  }

  async getData() {
    const rows = await ruleRows();
    if (!rows.some((r) => r.id === this._sel)) this._sel = rows[0]?.id ?? null;
    return {
      theme: resolveTheme(), isGM: game.user.isGM, q: this._q ?? "", size: readSize(),
      rows: rows.map((r, i) => {
        const d = decorateRule(linkRules(r.html, r.id, rows));
        return { ...r, html: d.html, sections: d.sections, multi: d.sections.length > 1, on: r.id === this._sel, prev: rows[i - 1] ?? null, next: rows[i + 1] ?? null };
      })
    };
  }

  activateListeners(html) {
    ensureFonts();
    super.activateListeners(html);
    const root = html[0];
    const pane = root.querySelector(".mglg-rb-pane");
    const items = () => [...root.querySelectorAll(".mglg-rb-item")];
    const page = () => root.querySelector(".mglg-rb-page.on");
    const jump = (el) => { if (pane && el) pane.scrollTop += el.getBoundingClientRect().top - pane.getBoundingClientRect().top - 16; };

    const select = (id, top = true) => {
      this._sel = id;
      for (const el of root.querySelectorAll(".mglg-rb-item, .mglg-rb-toc, .mglg-rb-page")) el.classList.toggle("on", el.dataset.id === id);
      if (top && pane) pane.scrollTop = 0;
      for (const b of root.querySelectorAll(".mglg-rb-back")) b.hidden = true;
    };
    // 본문 링크로 옮겨 가면 돌아올 곳을 보여 준다 (본문은 검색 강조 때 다시 만들어지므로 위임으로 받는다)
    const nameOf = (id) => root.querySelector(`.mglg-rb-item[data-id="${id}"]`)?.textContent.trim() ?? "";
    html.find(".mglg-rb-body").on("click", "a.mglg-rb-link", (ev) => {
      ev.preventDefault();
      const from = this._sel, to = ev.currentTarget.dataset.go;
      select(to);
      const back = root.querySelector(`.mglg-rb-page[data-id="${to}"] .mglg-rb-back`);
      if (back) { back.dataset.go = from; back.textContent = `← ${nameOf(from)}`; back.hidden = false; }
    });
    html.find(".mglg-rb-back").on("click", (ev) => select(ev.currentTarget.dataset.go));

    const filter = (scroll) => {
      const q = this._q ?? "";
      const bodyOf = (b) => root.querySelector(`.mglg-rb-page[data-id="${b.dataset.id}"] .mglg-rb-body`);
      for (const b of items()) {
        const body = bodyOf(b);
        if (body) markMatches(body, q);
        b.hidden = !!q.trim() && !ruleMatches(`${b.textContent} ${body?.textContent ?? ""}`, q);
      }
      const shown = items().filter((b) => !b.hidden);
      const none = root.querySelector(".mglg-rb-none"); if (none) none.hidden = !q.trim() || shown.length > 0;
      if (shown.length && !shown.some((b) => b.dataset.id === this._sel)) select(shown[0].dataset.id);
      if (scroll && q.trim()) jump(page()?.querySelector("mark"));
    };

    html.find(".mglg-rb-item").on("click", (ev) => select(ev.currentTarget.dataset.id));
    html.find(".mglg-rb-go").on("click", (ev) => select(ev.currentTarget.dataset.go));
    html.find(".mglg-rb-sec").on("click", (ev) => jump(page()?.querySelector(`[data-sec="${ev.currentTarget.dataset.sec}"]`)));
    html.find(".mglg-rb-q").on("input", (ev) => { this._q = ev.currentTarget.value; filter(true); });
    filter(false);

    // 글자 크기 (보는 사람마다 따로 기억한다)
    const setSize = (n) => {
      root.querySelector(".mglg-rb")?.style.setProperty("--rb-size", `${n}px`);
      const label = root.querySelector(".mglg-rb-size"); if (label) label.textContent = n;
    };
    setSize(readSize());
    html.find(".mglg-rb-zoom").on("click", (ev) => {
      const n = Math.min(SIZE_MAX, Math.max(SIZE_MIN, readSize() + Number(ev.currentTarget.dataset.add)));
      saveSize(n); setSize(n);
    });

    const idOf = (ev) => ev.currentTarget.closest(".mglg-rb-page").dataset.id;
    html.find(".mglg-rb-share").on("click", (ev) => postRule(idOf(ev)));
    html.find(".mglg-rb-edit").on("click", (ev) => game.journal.get(idOf(ev))?.sheet.render(true));
    if (!game.user.isGM) return;
    html.find(".mglg-rb-new").on("click", () => newRule());
    html.find(".mglg-rb-seed").on("click", async () => {
      const n = await seedRules();
      ui.notifications.info(n ? `기본 룰 ${n}개를 "룰 모음" 일지 폴더에 넣었습니다.` : "새로 넣을 기본 룰이 없습니다 (이미 들어 있습니다).");
    });
  }
}

let _win = null;
export function openRuleBook() {
  _win ??= new RuleBookApp();
  _win.render(true);
  return _win;
}
export function refreshRuleBook() { if (_win?.rendered) _win.render(false); }
