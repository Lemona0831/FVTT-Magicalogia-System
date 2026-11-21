/**
 * 아이템 고르기: 시트 관계 카드의 [아이템 고르기] 버튼 → 아이템을 검색해 시트에 넣는다.
 * 목록은 두 곳에서 온다.
 *  - 룰북 아이템·마법요리: data/items.json (룰북 문구라 저장소에는 없고 설치본에만 둔다 — .gitignore 참고). 파일이 없으면 건너뛴다
 *  - 월드 아이템 사이드바: GM 이 만들어 둔 '아이템'(type item) 중 지금 사용자가 볼 수 있는 것
 * 이미 같은 이름의 아이템을 가지고 있으면 새로 만들지 않고 개수를 1 늘린다. 관계 칸 수 제한(RELATION_MAX)은 그대로 지킨다.
 */
import { escapeHTML } from "./escape.js";
import { ensureFonts } from "./fonts.js";
import { RELATION_MAX } from "./fate.js";

const DATA_URL = "systems/magicalogia/data/items.json";
let _book = null;
async function loadBook() {
  if (_book) return _book;
  try { const r = await fetch(DATA_URL, { cache: "no-cache" }); if (!r.ok) throw new Error(String(r.status)); _book = (await r.json()).items ?? []; }
  catch (e) { return []; }   // 없으면 월드 아이템만 쓴다 (다음에 다시 시도한다)
  return _book;
}

const para = (s) => String(s ?? "").split(/\n+/).filter((l) => l.trim()).map((l) => `<p>${escapeHTML(l.trim())}</p>`).join("");

/** 룰북 목록의 한 건 → 시트에 넣을 아이템 데이터 (필드 이름은 아이템 시트의 사용 자격·필요 공적점·개수·소유 형식과 같다) */
export function bookItemData(b) {
  const extra = [b.mat && `재료: ${b.mat}`, b.talent && `지정특기: ${b.talent}`, b.max && `최대 개수: ${b.max}`].filter(Boolean);
  return {
    name: b.n, type: "item", img: "icons/svg/item-bag.svg",
    system: {
      requirement: b.need ?? "", require_exp: b.merit ?? "", quantity: 1, format: b.own ?? "",
      description: [para(b.effect), extra.length ? `<p>${extra.map(escapeHTML).join("<br>")}</p>` : "", b.note ? `<p class="mglg-item-note">해설: ${escapeHTML(b.note)}</p>` : ""].join("")
    }
  };
}

/** 룰북 목록 → 고르기 창의 행 */
export function bookEntries(book) {
  return book.map((b, i) => ({
    key: `b${i}`, name: b.n, folder: b.cat || "아이템", need: b.need && b.need !== "없음" ? b.need : "",
    meta: [b.merit !== undefined && b.merit !== "" && `공적점 ${b.merit}`, b.max, b.own, b.talent && `지정특기 ${b.talent}`].filter(Boolean).join(" · "),
    text: String(b.effect ?? "").replace(/\s+/g, " ").trim(), data: () => bookItemData(b)
  }));
}

const plain = (h) => { const d = document.createElement("div"); d.innerHTML = String(h ?? ""); return d.textContent.replace(/\s+/g, " ").trim(); };

/** 고를 수 있는 아이템 (사이드바 폴더 이름과 함께) */
export function pickableItems(items = game.items?.contents ?? []) {
  return items.filter((i) => i.type === "item" && i.visible !== false)
    .map((i) => ({
      key: `w${i.id}`, doc: i, name: i.name, folder: i.folder?.name ? `월드 · ${i.folder.name}` : "월드",
      text: plain(i.system?.description), need: String(i.system?.requirement ?? "").trim(),
      meta: [i.system?.require_exp !== undefined && i.system?.require_exp !== "" && `공적점 ${i.system.require_exp}`, i.system?.format].filter(Boolean).join(" · "),
      data: () => itemData(i)
    }))
    .sort((a, b) => a.folder.localeCompare(b.folder, "ko") || a.name.localeCompare(b.name, "ko"));
}

/** 검색어(공백 무시)가 이름·설명·사용 자격·폴더에 들어 있는지 */
export function matchItem(e, q) {
  const k = String(q ?? "").replace(/\s+/g, "").toLowerCase();
  if (!k) return true;
  return [e.name, e.text, e.need, e.folder].some((x) => String(x ?? "").replace(/\s+/g, "").toLowerCase().includes(k));
}

/** 사이드바 아이템 → 시트에 넣을 데이터 (어디서 왔는지 flags.core.sourceId 로 남긴다) */
export function itemData(doc) {
  const o = doc.toObject();
  delete o._id; delete o.folder; delete o.sort; delete o.ownership;
  o.system = { ...(o.system ?? {}), quantity: 1 };
  o.flags = foundry.utils.mergeObject(o.flags ?? {}, { core: { sourceId: doc.uuid } });
  return o;
}

async function addTo(actor, e) {
  const have = actor.items.find((i) => i.type === "item" && i.name === e.name);
  if (have) {
    const n = (Number(have.system.quantity) || 1) + 1;
    await have.update({ "system.quantity": n });
    return ui.notifications.info(`'${e.name}' 개수를 ${n}개로 늘렸습니다.`);
  }
  const used = actor.items.filter((i) => i.type === "bond" || i.type === "item").length;
  if (used >= RELATION_MAX) return ui.notifications.warn(`관계 칸이 가득 찼습니다 (${RELATION_MAX}칸). 먼저 하나를 지워 주세요.`);
  await actor.createEmbeddedDocuments("Item", [e.data()]);
  ui.notifications.info(`'${e.name}' 을(를) 관계에 추가했습니다.`);
}

export async function openItemPicker(actor, theme = "rulebook") {
  ensureFonts();
  const all = [...bookEntries(await loadBook()), ...pickableItems()];
  if (!all.length) return ui.notifications.warn(game.user.isGM
    ? "고를 아이템이 없습니다. data/items.json 을 넣거나 아이템 사이드바에 '아이템' 종류의 아이템을 만들어 두세요."
    : "고를 수 있는 아이템이 없습니다. GM 에게 아이템 사이드바의 열람 권한을 요청하세요.");
  const folders = [...new Set(all.map((e) => e.folder).filter(Boolean))];
  let dlg = null;
  const content = `<div class="mglg-root theme-${escapeHTML(theme)}"><div class="mglg-sp">
    <div class="mglg-sp-bar">
      <input type="text" class="q" placeholder="이름·효과 검색" autofocus>
      ${folders.length ? `<select class="fld"><option value="">전체</option>${folders.map((f) => `<option>${escapeHTML(f)}</option>`).join("")}</select>` : ""}
    </div>
    <div class="mglg-sp-count"></div>
    <div class="mglg-sp-list"></div>
    <div class="mglg-sp-foot"><span class="mglg-note">행을 누르면 설명 전체가 펼쳐집니다. 이미 가진 아이템은 개수만 늘어납니다.</span><span class="mglg-grow"></span><button type="button" class="mglg-btn mglg-sp-close">닫기</button></div>
  </div></div>`;
  dlg = new Dialog({
    title: `아이템 고르기 — ${actor.name}`, content, buttons: {},
    render: (h) => {
      const q = h.find(".q"), fld = h.find(".fld"), list = h.find(".mglg-sp-list"), count = h.find(".mglg-sp-count");
      q[0].addEventListener("keydown", (e) => e.stopPropagation());
      h.find(".mglg-sp-close").on("click", () => dlg.close());
      list.on("click", ".mglg-sp-row", (ev) => { if (!ev.target.closest(".mglg-sp-add")) ev.currentTarget.classList.toggle("open"); });
      const rowHTML = (e) => {
        const has = actor.items.find((i) => i.type === "item" && i.name === e.name);
        return `<div class="mglg-sp-row${has ? " has" : ""}" data-key="${e.key}">
            <div class="mglg-sp-head"><b>${escapeHTML(e.name)}</b>${e.folder ? `<span class="tag">${escapeHTML(e.folder)}</span>` : ""}${has ? `<span class="tag own">보유 ${Number(has.system.quantity) || 1}</span>` : ""}</div>
            ${e.need || e.meta ? `<div class="mglg-sp-meta">${escapeHTML([e.need && `사용 자격 ${e.need}`, e.meta].filter(Boolean).join(" · "))}</div>` : ""}
            <div class="mglg-sp-eff">${escapeHTML(e.text) || "설명 없음"}</div>
            <button type="button" class="mglg-sp-add mglg-btn">+ 추가</button></div>`;
      };
      const draw = () => {
        const hit = all.filter((e) => (!fld.length || !fld.val() || e.folder === fld.val()) && matchItem(e, q.val()));
        list[0].scrollTop = 0;
        count.text(`${hit.length}개`);
        list.html(hit.length ? hit.map(rowHTML).join("") : `<p class="mglg-sp-none">맞는 아이템이 없습니다.</p>`);
      };
      q.on("input", draw); fld.on("change", draw);
      list.on("click", ".mglg-sp-add", async (ev) => {
        const row = ev.currentTarget.closest(".mglg-sp-row"), e = all.find((x) => x.key === row.dataset.key); if (!e) return;
        await addTo(actor, e);
        row.outerHTML = rowHTML(e);   // 그 행만 다시 그린다 (목록 스크롤 위치 유지)
      });
      draw();
    }
  }, { width: 560, height: 620, resizable: true, classes: ["mglg-sp-dialog", "mglg-sheet"] });
  dlg.render(true);
}
