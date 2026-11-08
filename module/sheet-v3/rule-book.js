/**
 * 룰북 창. 왼쪽 목록과 검색, 오른쪽 본문으로 나눠 "룰 모음" 일지를 읽는다 (세션 도우미의 '룰' 버튼으로 연다).
 */
import { ruleRows, seedRules, newRule, postRule, ruleMatches } from "./rules.js";
import { resolveTheme } from "./actor-sheet-v3.js";
import { ensureFonts } from "./fonts.js";

export class RuleBookApp extends Application {
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      id: "mglg-rule-book", classes: ["mglg-sheet", "mglg-rulebook"], title: "룰",
      template: "systems/magicalogia/templates/sheet-v3/rule-book.html",
      width: 860, height: 700, resizable: true, minimizable: true,
      scrollY: [".mglg-rb-list", ".mglg-rb-pane"]
    });
  }

  async getData() {
    const rows = await ruleRows();
    if (!rows.some((r) => r.id === this._sel)) this._sel = rows[0]?.id ?? null;
    return { theme: resolveTheme(), isGM: game.user.isGM, q: this._q ?? "", rows: rows.map((r) => ({ ...r, on: r.id === this._sel })) };
  }

  activateListeners(html) {
    ensureFonts();
    super.activateListeners(html);
    const root = html[0];
    const items = () => [...root.querySelectorAll(".mglg-rb-item")];
    const select = (id, top = true) => {
      this._sel = id;
      items().forEach((b) => b.classList.toggle("on", b.dataset.id === id));
      root.querySelectorAll(".mglg-rb-page").forEach((p) => p.classList.toggle("on", p.dataset.id === id));
      if (top) { const pane = root.querySelector(".mglg-rb-pane"); if (pane) pane.scrollTop = 0; }
    };
    const filter = () => {
      const q = this._q ?? "";
      const text = (b) => `${b.textContent} ${root.querySelector(`.mglg-rb-page[data-id="${b.dataset.id}"] .mglg-rb-body`)?.textContent ?? ""}`;
      for (const b of items()) b.hidden = !!q && !ruleMatches(text(b), q);
      const shown = items().filter((b) => !b.hidden);
      const none = root.querySelector(".mglg-rb-none"); if (none) none.hidden = !q || shown.length > 0;
      if (shown.length && !shown.some((b) => b.dataset.id === this._sel)) select(shown[0].dataset.id);
    };
    html.find(".mglg-rb-item").on("click", (ev) => select(ev.currentTarget.dataset.id));
    html.find(".mglg-rb-q").on("input", (ev) => { this._q = ev.currentTarget.value; filter(); });
    filter();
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
