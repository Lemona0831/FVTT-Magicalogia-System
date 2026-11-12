/**
 * 마법 고르기: 시트 '장서' 카드의 [마법 고르기] 버튼 → 검색·분류로 마법을 찾아 장서(ability 아이템)로 추가한다.
 * 데이터는 data/spells.json (룰북 문구라 저장소에는 올리지 않고 설치본에만 둔다. .gitignore 참고).
 * 파일이 없으면 안내만 띄운다. 아이템은 사용자가 마법을 눌렀을 때만 만들어진다.
 */
import { escapeHTML } from "./escape.js";
import { rubyName } from "./spell-card.js";
import { ensureFonts } from "./fonts.js";

const DATA_URL = "systems/magicalogia/data/spells.json";
let _db = null;

async function loadSpells() {
  if (_db) return _db;
  try {
    const r = await fetch(DATA_URL);
    if (!r.ok) throw new Error(String(r.status));
    _db = (await r.json()).spells ?? [];
  } catch (e) {
    console.warn("magicalogia | data/spells.json 을 불러오지 못했습니다", e);
    _db = [];
  }
  return _db;
}

const html = (s) => String(s ?? "").split("\n").filter((l) => l.trim()).map((l) => `<p>${escapeHTML(l)}</p>`).join("");

/** 마법 한 건 → ability 아이템 데이터 */
export function spellToItem(sp) {
  return {
    // 이름은 한글 명칭(긴급 소환)으로 고정하고, 영어식 이름(콜링)은 읽는 법(루비)으로 flag 에 둔다
    name: sp.alias || sp.n, type: "ability", img: "icons/svg/book.svg",
    flags: { magicalogia: { reading: sp.alias ? sp.n : "" } },
    system: {
      type: sp.type, class: sp.cls, talent: sp.talent, target: sp.target, cost: sp.cost, word: sp.word,
      description: [sp.summary && `<p><i>${escapeHTML(sp.summary)}</i></p>`, html(sp.effect)].filter(Boolean).join("")
    }
  };
}

/** 이미 가진 장서 중 영어식 이름(콜링)으로 된 것을 한글 명칭(긴급 소환) + 읽는 법(루비)으로 바꾼다. 사용자가 버튼을 눌렀을 때만 실행 */
async function normalizeNames(actor, db) {
  const byName = new Map(db.filter((s) => s.alias).map((s) => [s.n, s]));
  const ups = actor.items.filter((i) => i.type === "ability" && byName.has(i.name) && !i.getFlag("magicalogia", "reading"))
    .map((i) => ({ _id: i.id, name: byName.get(i.name).alias, "flags.magicalogia.reading": i.name }));
  if (!ups.length) return ui.notifications.info("바꿀 장서가 없습니다.");
  await actor.updateEmbeddedDocuments("Item", ups);
  ui.notifications.info(`장서 ${ups.length}권의 이름을 한글 명칭 + 루비로 바꿨습니다.`);
}

export async function openSpellPicker(actor, theme = "rulebook") {
  ensureFonts();
  const db = await loadSpells();
  if (!db.length) return ui.notifications.warn("마법 데이터(data/spells.json)가 없습니다. 설치본의 data 폴더에 넣어 주세요.");
  const classes = [...new Set(db.map((s) => s.cls || "기타"))];
  let dlg = null;
  const content = `<div class="mglg-root theme-${escapeHTML(theme)}"><div class="mglg-sp">
    <div class="mglg-sp-bar">
      <input type="text" class="q" placeholder="이름·효과 검색 (예: 소환, 마력)" autofocus>
      <select class="cls"><option value="">전체 분류</option>${classes.map((c) => `<option>${escapeHTML(c)}</option>`).join("")}</select>
      <button type="button" class="norm mglg-btn" title="이미 가진 장서의 이름을 한글 명칭 + 루비로 정리합니다">이름 정리</button>
      <select class="typ"><option value="">전체 타입</option>${[...new Set(db.map((s) => s.type).filter(Boolean))].map((c) => `<option>${escapeHTML(c)}</option>`).join("")}</select>
    </div>
    <div class="mglg-sp-count"></div>
    <div class="mglg-sp-list"></div>
    <div class="mglg-sp-foot"><span class="mglg-note">행을 누르면 효과 전체가 펼쳐집니다.</span><span class="mglg-grow"></span><button type="button" class="mglg-btn mglg-sp-close">닫기</button></div>
  </div></div>`;
  dlg = new Dialog({
    title: `마법 고르기 — ${actor.name}`, content, buttons: {},
    render: (h) => {
      const q = h.find(".q"), cls = h.find(".cls"), typ = h.find(".typ"), list = h.find(".mglg-sp-list"), count = h.find(".mglg-sp-count");
      h.find(".q")[0].addEventListener("keydown", (e) => e.stopPropagation());
      h.find(".mglg-sp-close").on("click", () => dlg.close());
      h.find(".mglg-sp-list").on("click", ".mglg-sp-row", (ev) => { if (!ev.target.closest(".mglg-sp-add")) ev.currentTarget.classList.toggle("open"); });
      // 처음엔 일부만 그리고, 목록 맨 아래까지 내리면 5개씩 더 불러온다 (창이 커서 스크롤이 안 생기면 채워질 때까지 계속 불러온다)
      const STEP = 5, FIRST = 10;
      let hit = [], shown = 0;
      const rowHTML = (s) => {
        const i = db.indexOf(s), has = actor.items.some((it) => it.type === "ability" && it.name === (s.alias || s.n));
        return `<div class="mglg-sp-row${has ? " has" : ""}" data-i="${i}">
            <div class="mglg-sp-head"><b>${s.alias ? rubyName(s.alias, s.n) : escapeHTML(s.n)}</b><span class="tag">${escapeHTML(s.cls || "기타")}</span>${has ? `<span class="tag own">보유</span>` : ""}</div>
            <div class="mglg-sp-meta">${escapeHTML([s.type, s.talent, s.target, s.cost].filter(Boolean).join(" · "))}</div>
            <div class="mglg-sp-eff">${escapeHTML(String(s.effect ?? "").replace(/[\r\n]+/g, " "))}</div>
            <button type="button" class="mglg-sp-add mglg-btn">+ 장서에 추가</button></div>`;
      };
      const label = () => count.text(`${hit.length}개 중 ${shown}개 표시${shown < hit.length ? " — 아래로 내리면 더 불러옵니다" : ""}`);
      const more = (n) => {
        const part = hit.slice(shown, shown + n); if (!part.length) return;
        list.append(part.map(rowHTML).join("")); shown += part.length; label();
      };
      const fill = () => { while (shown < hit.length && list[0].scrollHeight <= list[0].clientHeight + 4) more(STEP); };
      const draw = () => {
        const t = q.val().trim().toLowerCase(), c = cls.val(), ty = typ.val();
        hit = db.filter((s) => (!c || (s.cls || "기타") === c) && (!ty || s.type === ty)
          && (!t || [s.n, s.alias, s.effect, s.summary, s.talent].some((x) => String(x ?? "").toLowerCase().includes(t))));
        shown = 0; list.empty(); list[0].scrollTop = 0;
        if (!hit.length) { list.html(`<p class="mglg-sp-none">맞는 마법이 없습니다.</p>`); count.text("0개"); return; }
        more(FIRST); fill();
      };
      list[0].addEventListener("scroll", () => { if (list[0].scrollTop + list[0].clientHeight >= list[0].scrollHeight - 40) more(STEP); });
      new ResizeObserver(() => fill()).observe(list[0]);
      h.find(".norm").on("click", () => normalizeNames(actor, db));
      q.on("input", draw); cls.on("change", draw); typ.on("change", draw);
      list.on("click", ".mglg-sp-add", async (ev) => {
        const sp = db[Number(ev.currentTarget.closest(".mglg-sp-row").dataset.i)]; if (!sp) return;
        await actor.createEmbeddedDocuments("Item", [spellToItem(sp)]);
        ui.notifications.info(`'${escapeHTML(sp.alias || sp.n)}' 을(를) 장서에 추가했습니다.`);
        ev.currentTarget.closest(".mglg-sp-row").classList.add("has");
      });
      draw();
    }
  }, { width: 600, height: 680, resizable: true, classes: ["mglg-sp-dialog", "mglg-sheet"] });
  dlg.render(true);
}
