/**
 * PC 상태를 맵과 플레이어 목록에서 바로 보이게 한다.
 *  - 토큰: 이름과 마력 막대를 모두에게 항상 보인다. 일시적 마력은 최대값이 없어 막대 대신 토큰 오른쪽 위에 '+N' 숫자로 (0 이면 숨김)
 *  - 플레이어 목록(왼쪽 아래 / MRKB UI 위쪽 목록): GM 을 뺀 각 플레이어 행에 그 캐릭터의 마력·일시적 마력·켜진 상태 이상
 * 새 PC 토큰은 맵에 놓을 때 설정이 들어가고, 이미 놓인 토큰은 GM 이 세션 도우미의 'PC 토큰 표시 맞추기' 로 한 번에 맞춘다.
 * 에너미 토큰(enemy-token.js)과 장서·원형·맵시트 부품용 공용 액터는 건드리지 않는다.
 */
import { usesEnemySheet } from "./enemy-token.js";
import { escapeHTML } from "./escape.js";

export const STATUS_LABELS = { seal: "봉인", burn: "타짐", weakness: "허약", sickness: "병마", block: "차단", misfortune: "불운", death: "사망", extinction: "소멸" };

/** PC 인가 (플레이어가 소유한 캐릭터, 에너미·공용 액터 제외) */
export function isPC(actor) {
  if (!actor || actor.type !== "character") return false;
  if (["slipActor", "archetypeActor", "tokenHub"].some((k) => actor.getFlag("magicalogia", k))) return false;
  return !!actor.hasPlayerOwner && !usesEnemySheet(actor);
}

export function pcTokenData() {
  const ALWAYS = CONST.TOKEN_DISPLAY_MODES.ALWAYS;
  return { displayName: ALWAYS, displayBars: ALWAYS, bar1: { attribute: "mana" }, bar2: { attribute: null } };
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

/* ---------- 토큰의 일시적 마력 숫자 ---------- */
function drawTmp(token) {
  const actor = token.actor;
  const tmp = isPC(actor) ? Number(actor.system.tmp_mana?.value) || 0 : 0;
  let t = token._mglgTmp;
  if (!tmp) { if (t) t.visible = false; return; }
  if (!t || t.destroyed) {
    const style = CONFIG.canvasTextStyle.clone();
    style.fontSize = Math.max(16, Math.round(token.h * 0.2));
    style.fill = "#ffffff"; style.stroke = "#000000"; style.strokeThickness = 4;
    t = token._mglgTmp = token.addChild(new PreciseText("", style));
    t.anchor.set(1, 0);
  }
  t.text = `+${tmp}`;
  t.position.set(token.w - 2, 2);
  t.visible = token.isVisible;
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
  Hooks.on("preCreateToken", (doc) => {
    if (isPC(game.actors.get(doc.actorId))) doc.updateSource(pcTokenData());
  });
  Hooks.on("refreshToken", (token) => { try { drawTmp(token); } catch (e) { /* 표시만 못 할 뿐 */ } });

  Hooks.on("renderPlayerList", (app, html) => {
    const root = html?.[0] ?? html;
    root?.querySelectorAll?.("li[data-user-id]").forEach(decorateRow);
  });
  // 마력·일시적 마력·상태가 바뀌면 그 플레이어 행만 다시 쓴다
  Hooks.on("updateActor", (actor, change) => {
    const s = change.system ?? {};
    if (!(s.mana || s.tmp_mana || s.status || "name" in change)) return;
    refreshRows(actor);
  });
}
