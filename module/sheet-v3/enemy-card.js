/**
 * 플레이어 공개용 에너미 카드 (몬스터 스탯 블록처럼 한 장).
 *  - 플레이어가 에너미 액터에 '제한' 권한이면 에너미 시트가 전체 시트 대신 이 카드를 그린다 (enemy-sheet.js)
 *  - GM 은 에너미 시트 머리의 '공개 카드' 로 이 창을 열어 항목·마법별 공개를 고치고, 플레이어 화면을 미리 보고,
 *    '플레이어에게 공개' 로 기본 권한을 제한으로 올린다
 *  - 데이터는 에너미 액터 그대로 쓴다. 시트를 고치면 카드도 다시 그려진다 (actor.apps 에 등록)
 * 계산은 enemy-card-data.js (순수 함수).
 */
import { buildCard, cardConfig, CARD_FLAG, CARD_PARTS } from "./enemy-card-data.js";
import { resolveTheme } from "./actor-sheet-v3.js";
import { ensureFonts } from "./fonts.js";
import { revealEnemy, seesEnemy } from "./enemy-reveal.js";

export const CARD_TEMPLATE = "systems/magicalogia/templates/sheet-v3/enemy-card.html";
const CSS_V = 3;
const REALM_KEYS = ["A", "B", "C", "D", "E", "F"];

/** 카드 CSS (판 번호를 붙여 캐시를 피한다) */
export function ensureCardCss() {
  if (document.getElementById("mglg-ecard-css")) return;
  const l = document.createElement("link");
  l.id = "mglg-ecard-css"; l.rel = "stylesheet"; l.href = `systems/magicalogia/styles/enemy-card.css?v=${CSS_V}`;
  document.head.appendChild(l);
}

/** 창 바깥 틀에 붙일 클래스 (테마 색·글꼴은 sheet-v3.css 의 .mglg-themed.theme-* 변수) */
export const cardClasses = () => ["mglg-ecard-win", "mglg-themed", `theme-${resolveTheme()}`];

function talentLabel(key) {
  let t = "";
  try { t = game.settings.get("magicalogia", key); } catch (e) { /* 설정 미등록 */ }
  return t !== "" && t != null ? t : game.i18n.localize(key);
}
const enrich = (html, relativeTo) => TextEditor.enrichHTML(String(html ?? ""), { async: true, secrets: false, relativeTo });

/** 액터 → 카드 재료. 글은 secrets:false 로 먼저 걸러 둔다 */
export async function cardSource(actor, kinds = {}) {
  const sys = actor.system ?? {};
  const k = kinds[actor.getFlag("magicalogia", "sheetV3.enemyKind")] ?? Object.values(kinds)[0] ?? {};
  const table = sys.talent?.table ?? {}, talents = [];
  // 표가 배열이 아니라 {0:…} 객체로 저장된 액터도 있다
  for (let i = 0; i < 6; i++) for (let r = 0; r < 11; r++) if (table[i]?.[r]?.state) talents.push(talentLabel(`MAGICALOGIA.${REALM_KEYS[i]}${r + 2}`));
  const items = Array.from(actor.items).sort((a, b) => (a.sort || 0) - (b.sort || 0));
  return {
    name: actor.name, img: actor.img, kindLabel: k.label ?? "", allows: { soul: !!k.soul, trueLook: !!k.trueLook, anchor: !!k.anchor },
    rank: sys.details?.grade, attack: sys.details?.attack, defence: sys.details?.defence, rootForce: sys.details?.root_force,
    mana: { value: sys.mana?.value, max: sys.mana?.max },
    talents, spirit: sys.talent?.spirit_talent?.name ?? "",
    trueLook: { name: sys.true_look?.name, effect: sys.true_look?.effect, img: sys.true_look?.img },
    anchors: items.filter((i) => i.type === "bond" && !i.getFlag("magicalogia", "burden")).map((i) => i.name),
    spells: await Promise.all(items.filter((i) => i.type === "ability").map(async (i) => ({
      id: i.id, name: i.name, type: i.system.type, talent: i.system.talent, cost: i.system.cost, desc: await enrich(i.system.description, i)
    }))),
    desc: await enrich(sys.details?.biography, actor),
    cfg: cardConfig(actor.getFlag("magicalogia", CARD_FLAG))
  };
}

/** 템플릿에 넘길 값. open = 펼친 마법 id 들 */
export async function cardContext(actor, kinds, { edit = false, gm = false, preview = false, open = new Set() } = {}) {
  const card = buildCard(await cardSource(actor, kinds), { edit });
  if (card.spells) card.spells.list.forEach((s) => { s.open = open.has(s.id); });
  const base = game.actors.get(actor.id) ?? actor, ps = game.users.filter((u) => !u.isGM);
  const seen = ps.filter((u) => seesEnemy(base, u));
  const published = ps.length > 0 && seen.length === ps.length;
  const revealText = `공개: ${published ? "모두" : seen.map((u) => u.character?.name || u.name).join(", ") || "없음"}`;
  return { card, gm, preview, published, revealText };
}

/** 마법을 쓰면 공개 (설정이 켜져 있을 때만, GM·소유자만 저장할 수 있다) */
export async function revealSpell(actor, itemId) {
  if (!actor?.isOwner || !itemId) return;
  const cfg = cardConfig(actor.getFlag("magicalogia", CARD_FLAG));
  if (!cfg.autoReveal || cfg.spells[itemId] !== false) return;   // 기본 공개. 감춘 것만 쓰면 공개
  await actor.setFlag("magicalogia", `${CARD_FLAG}.spells.${itemId}`, true);
}

/** 모든 플레이어에게 공개 (세션 도우미 '에너미' 탭의 '모두' 와 같은 함수: 사람별 권한을 '제한'으로, 이미 높으면 그대로) */
export async function publishToPlayers(actor) {
  return revealEnemy(actor, null, true);
}

/** 카드 안의 버튼 (시트의 카드 모드와 GM 창이 같이 쓴다) */
export function activateCardListeners(html, actor, app) {
  const root = html[0] ?? html;
  app._ecOpen ??= new Set();
  root.querySelectorAll(".mglg-ec-sp").forEach((b) => b.addEventListener("click", () => {
    const id = b.dataset.itemId, li = b.closest("li");
    if (app._ecOpen.has(id)) app._ecOpen.delete(id); else app._ecOpen.add(id);
    li?.classList.toggle("open", app._ecOpen.has(id)); b.setAttribute("aria-expanded", String(app._ecOpen.has(id)));
  }));
  if (!game.user.isGM || !actor.isOwner) return;
  root.querySelectorAll(".mglg-ec-eye").forEach((b) => b.addEventListener("click", (ev) => {
    ev.preventDefault(); ev.stopPropagation();
    const on = b.getAttribute("aria-pressed") !== "true";
    const path = b.dataset.part ? `${CARD_FLAG}.show.${b.dataset.part}` : `${CARD_FLAG}.spells.${b.dataset.spell}`;
    actor.setFlag("magicalogia", path, on);
  }));
  root.querySelectorAll(".mglg-ec-pen").forEach((b) => b.addEventListener("click", (ev) => { ev.preventDefault(); ev.stopPropagation(); editCardText(actor, b.dataset.part); }));
  root.querySelector(".mglg-ec-auto")?.addEventListener("change", (ev) => actor.setFlag("magicalogia", `${CARD_FLAG}.autoReveal`, ev.currentTarget.checked));
  root.querySelector(".mglg-ec-publish")?.addEventListener("click", () => publishToPlayers(actor));
  root.querySelector(".mglg-ec-mode")?.addEventListener("click", () => { app._ecPreview = !app._ecPreview; app.render(false); });
}

/** 카드에 보일 글을 직접 고친다 (예: 단장의 마력 '7-1'). 비우면 시트 값으로 돌아간다 */
async function editCardText(actor, key) {
  const p = CARD_PARTS.find((x) => x.key === key); if (!p) return;
  const cur = cardConfig(actor.getFlag("magicalogia", CARD_FLAG)).text[key] ?? "";
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const multi = key === "desc" || key === "trueLook";
  const v = await Dialog.prompt({
    title: `${actor.name} · ${p.label}`, label: "저장", rejectClose: false,
    content: `<form><div class="form-group stacked"><label>카드에 보일 글</label>${multi
      ? `<textarea name="t" rows="5" style="width:100%">${esc(cur)}</textarea>`
      : `<input type="text" name="t" value="${esc(cur)}" placeholder="예: 7-1" autofocus>`}</div>
      <p class="notes">시트 값 대신 이 글을 카드에 보여 줍니다. 비우고 저장하면 시트 값으로 돌아갑니다.</p></form>`,
    callback: (h) => String(h.find("[name=t]").val() ?? "").trim()
  });
  if (v == null) return;
  if (v) await actor.setFlag("magicalogia", `${CARD_FLAG}.text.${key}`, v);
  else await actor.update({ [`flags.magicalogia.${CARD_FLAG}.text.-=${key}`]: null });
}

/** GM 창: 공개 설정 + 플레이어 화면 미리보기 */
export class EnemyCardApp extends Application {
  static _open = new Map();
  /** 액터마다 창 하나 */
  static show(actor, kinds) {
    const key = actor.uuid;
    const app = EnemyCardApp._open.get(key) ?? new EnemyCardApp(actor, kinds);
    EnemyCardApp._open.set(key, app);
    return app.render(true);
  }

  constructor(actor, kinds, options = {}) {
    super(options);
    this.actor = actor; this.kinds = kinds; this._ecPreview = false; this._ecOpen = new Set();
    actor.apps[this.appId] = this; // 액터·장서가 바뀌면 같이 다시 그려진다
  }

  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, { template: CARD_TEMPLATE, width: 340, height: "auto", resizable: true, classes: ["mglg-ecard-win", "mglg-themed"] });
  }
  get id() { return `mglg-ecard-${this.actor.uuid.replace(/\./g, "-")}`; }
  get title() { return `${this.actor.name} · 공개 카드`; }

  async _render(force, options) {
    if (!this.rendered) { this.options.classes = cardClasses(); ensureCardCss(); ensureFonts(); }
    return super._render(force, options);
  }
  async getData() {
    return cardContext(this.actor, this.kinds, { edit: !this._ecPreview, gm: true, preview: this._ecPreview, open: this._ecOpen });
  }
  activateListeners(html) { super.activateListeners(html); activateCardListeners(html, this.actor, this); }
  async close(options) {
    delete this.actor.apps[this.appId];
    EnemyCardApp._open.delete(this.actor.uuid);
    return super.close(options);
  }
}
