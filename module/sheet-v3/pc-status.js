/**
 * PC 상태를 맵과 플레이어 목록에서 바로 보이게 한다.
 *  - 토큰: 이름과 마력 막대를 모두에게 항상 보이고, 막대 위에 '현재/최대' 숫자와 일시적 마력 '+N'(0 이면 생략)을 겹쳐 쓴다.
 *    숫자는 맵을 축소해도 읽히도록 확대 배율에 맞춰 크기를 보정한다
 *  - PC 토큰은 액터와 연결(actorLink)한다. 연결되지 않은 토큰은 자기 몫의 마력 값을 따로 가져서 시트와 막대가 어긋난다
 *  - 플레이어 목록(왼쪽 아래 / MRKB UI 위쪽 목록): GM 을 뺀 각 플레이어 행에 그 캐릭터의 마력·일시적 마력·켜진 상태 이상
 * 새 PC 토큰은 맵에 놓을 때 설정이 들어가고, 이미 놓인 토큰은 GM 이 세션 도우미의 'PC 토큰 표시 맞추기' 로 한 번에 맞춘다.
 * 에너미 토큰(enemy-token.js)과 장서·원형·맵시트 부품·플롯 주사위용 공용 액터(shared-actor.js)는 건드리지 않는다.
 */
import { usesEnemySheet } from "./enemy-token.js";
import { escapeHTML } from "./escape.js";
import { isSharedActor } from "./shared-actor.js";

export const STATUS_LABELS = { seal: "봉인", burn: "타짐", weakness: "허약", sickness: "병마", block: "차단", misfortune: "불운", death: "사망", extinction: "소멸" };

/** PC 인가 (플레이어가 소유한 캐릭터, 에너미·공용 액터 제외) */
export function isPC(actor) {
  if (!actor || actor.type !== "character") return false;
  if (isSharedActor(actor)) return false;   // 장서·원형·맵시트 부품·플롯 주사위용 공용 액터
  return !!actor.hasPlayerOwner && !usesEnemySheet(actor);
}

export function pcTokenData() {
  const ALWAYS = CONST.TOKEN_DISPLAY_MODES.ALWAYS;
  return { actorLink: true, displayName: ALWAYS, displayBars: ALWAYS, bar1: { attribute: "mana" }, bar2: { attribute: null } };
}

/** 플레이어 목록 한 줄에 붙일 내용 (값만 계산, 화면은 바꾸지 않는다) */
export function statusSummary(sys) {
  const mana = { value: Number(sys?.mana?.value) || 0, max: Number(sys?.mana?.max) || 0 };
  const tmp = Number(sys?.tmp_mana?.value) || 0;
  const on = Object.entries(STATUS_LABELS).filter(([k]) => sys?.status?.[k]).map(([, v]) => v);
  return { mana, tmp, on };
}

export function statusHTML(actor) {
  const s = statusSummary(actor.system);
  return `<span class="mglg-pl" title="${escapeHTML(actor.name)}">`
    + `<span class="mglg-pl-mana" title="마력">${s.mana.value}/${s.mana.max}</span>`
    + (s.tmp ? `<span class="mglg-pl-tmp" title="일시적 마력">+${s.tmp}</span>` : "")
    + s.on.map((t) => `<span class="mglg-pl-st">${t}</span>`).join("")
    + `</span>`;
}

/** 모든 PC 의 프로토타입 토큰과 장면에 놓인 토큰에 표시 설정을 적용한다 (GM). 바꾼 토큰 수를 돌려준다 */
export async function applyPcTokens() {
  const data = pcTokenData(), pcs = game.actors.filter(isPC);
  if (pcs.length) await Actor.updateDocuments(pcs.map((a) => ({ _id: a.id, prototypeToken: data })));
  const ids = new Set(pcs.map((a) => a.id));
  let n = 0;
  for (const scene of game.scenes) {
    const ups = scene.tokens.filter((t) => ids.has(t.actorId)).map((t) => ({ _id: t.id, ...data }));
    if (ups.length) { await scene.updateEmbeddedDocuments("Token", ups, { animate: false }); n += ups.length; }
  }
  return { actors: pcs.length, tokens: n };
}

/* ---------- 플롯 주사위 토큰 되돌리기 ---------- */
/** 플롯 주사위 액터를 PC 로 잘못 보던 때 놓인 주사위 토큰은 PC 토큰 설정(이름·막대 항상, 액터 연결)이 들어가 있다.
 *  주사위 토큰이면서 그 설정이 남아 있으면 원래(플롯 보드가 놓을 때의 값)로 되돌릴 내용을, 아니면 null */
export function diceTokenFix(t) {
  const N = CONST.TOKEN_DISPLAY_MODES.NONE;
  if (!t?.flags?.magicalogia?.die) return null;
  if (!t.actorLink && t.displayName === N && t.displayBars === N && !t.bar1?.attribute) return null;
  return { _id: t._id ?? t.id, actorLink: false, displayName: N, displayBars: N, bar1: { attribute: null } };
}

/** 접속한 GM 한 명만, 바꿀 게 있을 때만 고친다 (바꿀 게 없으면 문서를 건드리지 않는다) */
async function cleanDiceTokens() {
  if (!game.user.isGM || game.users.activeGM?.id !== game.user.id) return;
  for (const scene of game.scenes) {
    const ups = scene.tokens.map(diceTokenFix).filter(Boolean);
    if (ups.length) await scene.updateEmbeddedDocuments("Token", ups, { animate: false });
  }
  const dice = game.actors.find((a) => a.getFlag("magicalogia", "plotDiceActor"));
  const p = dice?.prototypeToken, N = CONST.TOKEN_DISPLAY_MODES.NONE;
  if (p && (p.actorLink || p.displayName !== N || p.displayBars !== N)) await dice.update({ prototypeToken: { actorLink: false, displayName: N, displayBars: N, bar1: { attribute: null } } });
}

/* ---------- 토큰 위 마력 숫자 ---------- */
/** GM 이 시트에서 켠 '토큰에 마력 숫자 표시' (NPC·에너미용). 연결되지 않은 토큰도 원본 액터의 값을 따른다. 공용 액터는 제외 */
export const MANA_NUMS_FLAG = "showManaNums";
export function showsManaNums(actor) {
  if (!actor || actor.type !== "character" || isSharedActor(actor)) return false;
  const base = (actor.isToken && globalThis.game?.actors?.get(actor.id)) || actor;
  return !!(base.getFlag?.("magicalogia", MANA_NUMS_FLAG) ?? actor.getFlag?.("magicalogia", MANA_NUMS_FLAG));
}

/** 토큰에 쓸 글자 ("5/8 +2"). PC 이거나 숫자 표시를 켠 NPC·에너미가 아니면 null */
export function tokenLabel(actor) {
  if (!isPC(actor) && !showsManaNums(actor)) return null;
  const s = statusSummary(actor.system);
  return `${s.mana.value}/${s.mana.max}${s.tmp ? ` +${s.tmp}` : ""}`;
}

/** 맵을 축소해도 글자가 너무 작아지지 않게 (확대할 때는 그대로 커진다) */
const zoomScale = () => Math.max(1, 0.75 / (canvas.stage?.scale?.x || 1));

function drawNums(token) {
  const label = tokenLabel(token.actor);
  let t = token._mglgNum;
  const show = !!label && token.isVisible && token.document.displayBars !== CONST.TOKEN_DISPLAY_MODES.NONE;
  if (!show) { if (t && !t.destroyed) t.visible = false; return; }
  if (!t || t.destroyed) {
    const style = CONFIG.canvasTextStyle.clone();
    style.fontSize = Math.max(16, Math.round(canvas.dimensions.size * 0.32));
    style.fill = "#ffffff"; style.stroke = "#000000"; style.strokeThickness = 4; style.dropShadow = false; // 번지는 그림자 대신 또렷한 외곽선만
    t = token._mglgNum = token.addChild(new PreciseText("", style));
    t.anchor.set(0.5, 1);
    t.zIndex = 10;
  }
  t.text = label;
  t.scale.set(zoomScale());
  t.position.set(token.w / 2, token.h - 2);   // 아래쪽 막대 위에 겹친다
  t.visible = true;
}

/** 숫자를 켤 때: 막대 1 이 마력이 아니거나 막대가 꺼져 있으면 숫자가 안 보이므로, 그 액터의 프로토타입과 놓인 토큰만 맞춘다 */
async function ensureManaBar(actor) {
  const ALWAYS = CONST.TOKEN_DISPLAY_MODES.ALWAYS, need = (t) => t.bar1?.attribute !== "mana" || t.displayBars !== ALWAYS;
  const data = { displayBars: ALWAYS, bar1: { attribute: "mana" } };
  if (need(actor.prototypeToken)) await actor.update({ prototypeToken: data });
  for (const scene of game.scenes) {
    const ups = scene.tokens.filter((t) => t.actorId === actor.id && need(t)).map((t) => ({ _id: t.id, ...data }));
    if (ups.length) await scene.updateEmbeddedDocuments("Token", ups, { animate: false });
  }
}

/** 시트 머리줄 버튼 (GM, PC·공용 액터가 아닌 v3 시트·에너미 시트) */
const NUM_SHEETS = ["MagicalogiaActorSheetV3", "MagicalogiaEnemySheetV3"];
function manaNumsButton(sheet, buttons) {
  if (!game.user.isGM) return;
  const actor = game.actors.get(sheet.actor?.id) ?? sheet.actor;
  if (!actor || actor.type !== "character" || isSharedActor(actor) || isPC(actor)) return;
  if (!NUM_SHEETS.includes(sheet.constructor?.name)) return;
  const text = () => `토큰에 마력 숫자 표시: ${actor.getFlag("magicalogia", MANA_NUMS_FLAG) ? "켜짐" : "꺼짐"}`;
  buttons.unshift({
    label: text(), class: "mglg-mana-nums", icon: "fas fa-hashtag",
    onclick: async (ev) => {
      const on = !actor.getFlag("magicalogia", MANA_NUMS_FLAG);
      await actor.setFlag("magicalogia", MANA_NUMS_FLAG, on);
      if (on) await ensureManaBar(actor);
      const el = ev?.currentTarget; if (el) el.innerHTML = `<i class="fas fa-hashtag"></i>${text()}`;
      ui.notifications.info(on ? `${actor.name}의 토큰에 마력 숫자를 표시합니다.` : `${actor.name}의 토큰에서 마력 숫자를 숨깁니다.`);
    }
  });
}

/* ---------- 플레이어 목록 ---------- */
function decorateRow(li) {
  const user = game.users.get(li.dataset.userId);
  li.querySelector(".mglg-pl")?.remove();
  if (!user || user.isGM || !user.character) return;
  const name = li.querySelector(".player-name") ?? li;
  name.insertAdjacentHTML("afterend", statusHTML(user.character));
}

function refreshRows(actor) {
  for (const u of game.users) {
    if (u.isGM || u.character?.id !== actor.id) continue;
    const li = document.querySelector(`#players li[data-user-id="${u.id}"]`);
    if (li) decorateRow(li);
  }
}

export function initPcStatus() {
  Hooks.once("ready", () => cleanDiceTokens().catch((e) => console.warn("magicalogia | 플롯 주사위 토큰 표시를 되돌리지 못했습니다", e)));
  Hooks.on("preCreateToken", (doc) => {
    if (isPC(game.actors.get(doc.actorId))) doc.updateSource(pcTokenData());
  });
  Hooks.on("refreshToken", (token) => { try { drawNums(token); } catch (e) { /* 표시만 못 할 뿐 */ } });
  Hooks.on("canvasPan", () => {
    const k = zoomScale();
    for (const tk of canvas.tokens?.placeables ?? []) if (tk._mglgNum && !tk._mglgNum.destroyed) tk._mglgNum.scale.set(k);
  });

  Hooks.on("renderPlayerList", (app, html) => {
    const root = html?.[0] ?? html;
    root?.querySelectorAll?.("li[data-user-id]").forEach(decorateRow);
  });
  Hooks.on("getActorSheetHeaderButtons", manaNumsButton);
  // 숫자 표시를 켜고 끄면 그 액터의 놓인 토큰(연결·비연결)을 바로 다시 그린다
  Hooks.on("updateActor", (actor, change) => {
    if (!foundry.utils.hasProperty(change, `flags.magicalogia.${MANA_NUMS_FLAG}`) && !foundry.utils.hasProperty(change, `flags.magicalogia.-=${MANA_NUMS_FLAG}`)) return;
    for (const tk of canvas.tokens?.placeables ?? []) if (tk.document.actorId === actor.id) tk.renderFlags.set({ refreshBars: true });
  });
  // 마력·일시적 마력·상태가 바뀌면 그 플레이어 행만 다시 쓴다
  Hooks.on("updateActor", (actor, change) => {
    const s = change.system ?? {};
    if (!(s.mana || s.tmp_mana || s.status || "name" in change)) return;
    refreshRows(actor);
  });
}
