/**
 * 진정한 모습 ↔ 평소 모습 전환. 시트의 전환 버튼과 토큰 HUD 버튼에서 부른다.
 *  - 켜면 토큰 그림·이름을 진정한 모습(system.true_look.img / name)으로 바꾸고, 끄면 원래대로 돌린다
 *  - 원래 그림·이름은 토큰마다 flags.magicalogia.normalLook 에, 프로토타입 토큰 것은 액터의 같은 플래그에 둔다
 *  - 연결 토큰은 모든 장면에서 함께 바꾸고, 비연결 토큰은 그 토큰만 바꾼다 (비연결 토큰은 액터 데이터도 따로라서)
 *  - 토큰 크기·위치는 건드리지 않는다 (맵시트 칸 맞추기와 부딪치지 않게)
 *  - 플레이어는 자기 캐릭터만 바꿀 수 있다 (액터 소유자면 그 토큰도 바꿀 수 있으므로 GM 대행이 필요 없다)
 */
import { escapeHTML } from "./escape.js";
import { isSharedActor } from "./shared-actor.js";

const FLAG = "normalLook";

/** 전환 대상이 아닌 공용 액터 (장서·원형 토큰, 맵시트 부품 토큰) */
export function canSwitch(actor) {
  if (!actor || actor.type !== "character") return false;
  return !isSharedActor(actor);
}

/** 토큰 한 개에 대한 바꿀 내용. 바꿀 게 없으면 null */
export function lookUpdate(tokenData, on, tl) {
  const cur = { img: tokenData.texture?.src ?? "", name: tokenData.name ?? "" };
  const saved = tokenData.flags?.magicalogia?.[FLAG];
  if (on) {
    const img = tl?.img || cur.img, name = tl?.name || cur.name;
    const normal = saved ?? cur;   // 이미 진정한 모습이면 처음 저장한 평소 모습을 지킨다
    if (img === cur.img && name === cur.name && saved) return null;
    return { "texture.src": img, name, [`flags.magicalogia.${FLAG}`]: normal };
  }
  if (!saved) return null;
  return { "texture.src": saved.img || cur.img, name: saved.name || cur.name, [`flags.magicalogia.-=${FLAG}`]: null };
}

/**
 * 시트 초상화: 진정한 모습이 켜져 있고 그림이 있으면 그 그림을 보이고, 누르면 그 그림을 고친다.
 * 표시만 바꾼다 — actor.img(사이드바·채팅·맵시트 PC 칸)는 그대로
 */
export function portraitOf(actor) {
  const tl = actor?.system?.true_look ?? {};
  if (tl.check && tl.img) return { img: tl.img, edit: "system.true_look.img", title: "진정한 모습 그림 · 클릭하면 바꿉니다", trueLook: true };
  return { img: actor?.img ?? "", edit: "img", title: "클릭하면 이미지를 바꿉니다", trueLook: false };
}

/** 지금 상태(on)에 맞춰 토큰을 맞춘다 */
export async function syncLook(actor, on = !!actor.system.true_look?.check) {
  const tl = actor.system.true_look ?? {};
  if (actor.isToken) {   // 비연결 토큰: 그 토큰만
    const u = lookUpdate(actor.token.toObject(), on, tl);
    if (u) await actor.token.update(u, { animate: false });
    return;
  }
  for (const scene of game.scenes) {
    const ups = scene.tokens.filter((t) => t.actorLink && t.actorId === actor.id && t.isOwner)
      .map((t) => { const u = lookUpdate(t.toObject(), on, tl); return u && { _id: t.id, ...u }; }).filter(Boolean);
    if (ups.length) await scene.updateEmbeddedDocuments("Token", ups, { animate: false });
  }
  // 앞으로 놓을 토큰도 같은 모습으로 (프로토타입 토큰)
  const p = actor.prototypeToken;
  const pu = lookUpdate({ texture: { src: p.texture.src }, name: p.name, flags: { magicalogia: { [FLAG]: actor.getFlag("magicalogia", FLAG) } } }, on, tl);
  if (pu) await actor.update({
    "prototypeToken.texture.src": pu["texture.src"], "prototypeToken.name": pu.name,
    ...(on ? { [`flags.magicalogia.${FLAG}`]: pu[`flags.magicalogia.${FLAG}`] } : { [`flags.magicalogia.-=${FLAG}`]: null })
  }, { mglgLook: true });
}

/** 전환 (시트 버튼·토큰 HUD 버튼) */
export async function toggleTrueLook(actor) {
  if (!canSwitch(actor)) return;
  if (!actor.isOwner) return ui.notifications.warn("자기 캐릭터만 바꿀 수 있습니다.");
  const tl = actor.system.true_look ?? {}, on = !tl.check;
  if (on && !tl.img && !tl.name) ui.notifications.info("진정한 모습의 그림과 이름이 비어 있어 토큰은 그대로입니다. 시트에서 그림을 정해 주세요.");
  await actor.update({ "system.true_look.check": on }, { mglgLook: true });
  await syncLook(actor, on);
  const who = actor.isToken ? actor.token.name : actor.name;
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: on ? `<b>${escapeHTML(who)}</b> · 진정한 모습${tl.name ? ` 「${escapeHTML(tl.name)}」` : ""}을 드러냈습니다.` : `<b>${escapeHTML(who)}</b> · 평소 모습으로 돌아왔습니다.`
  });
}

export function initTrueLook() {
  // 진정한 모습인 동안 시트에서 그림·이름을 고치면 토큰도 바로 따라간다 (바꾼 사람의 화면에서 한 번만)
  Hooks.on("updateActor", (actor, change, opts, userId) => {
    if (userId !== game.user.id || opts?.mglgLook || !canSwitch(actor)) return;
    const t = change.system?.true_look;
    if (!t || !actor.system.true_look?.check) return;
    if ("img" in t || "name" in t) syncLook(actor, true);
  });

  // 토큰 HUD 왼쪽 줄에 전환 버튼
  Hooks.on("renderTokenHUD", (hud, html) => {
    const actor = hud.object?.actor;
    if (!canSwitch(actor) || !actor.isOwner) return;
    const on = !!actor.system.true_look?.check;
    const btn = $(`<div class="control-icon mglg-tl-hud${on ? " active" : ""}" title="${on ? "평소 모습으로" : "진정한 모습으로"}"><i class="fas fa-masks-theater"></i></div>`);
    btn.on("click", async (ev) => { ev.preventDefault(); await toggleTrueLook(actor); hud.render(); });
    (html.find ? html : $(html)).find(".col.left").append(btn);
  });
}
