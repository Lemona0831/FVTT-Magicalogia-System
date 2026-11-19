/**
 * 에너미 토큰 표시.
 *  - 이름과 막대를 항상 보여 준다. 막대 1 = 마력, 막대 2 = 일시적 마력 (막대에는 숫자가 없어 길이로 대략만 보인다)
 *  - 마력이나 일시적 마력이 줄면 토큰 위에 숫자 없는 ▼ 를 띄운다
 * 월드 데이터는 토큰을 맵에 놓을 때(그 토큰만)와 시트의 '토큰 설정 적용' 버튼을 누를 때만 바뀐다.
 */
const SHEET = "MagicalogiaEnemySheetV3";

/** 에너미 시트를 쓰는 액터인가. 개별 지정이면 그대로, 시트 기본값으로 에너미 시트가 된 경우에는 플레이어 소유 캐릭터(PC)를 제외한다 */
export function usesEnemySheet(actor) {
  if (!actor || actor.getFlag("magicalogia", "slipActor") || actor.getFlag("magicalogia", "archetypeActor") || actor.getFlag("magicalogia", "tokenHub")) return false; // 장서·원형 토큰용 공용 액터, 맵시트 부품 토큰 액터
  if (actor._getSheetClass?.()?.name !== SHEET) return false;
  return !!actor.getFlag("core", "sheetClass") || !actor.hasPlayerOwner;
}

function enemyTokenData() {
  const ALWAYS = CONST.TOKEN_DISPLAY_MODES.ALWAYS;
  return { displayName: ALWAYS, displayBars: ALWAYS, bar1: { attribute: "mana" }, bar2: { attribute: "tmp_mana" } };
}

/** 프로토타입 토큰과 모든 장면에 이미 놓인 토큰에 표시 설정을 적용한다. 적용한 토큰 수를 돌려준다 */
export async function applyEnemyToken(actor) {
  const base = game.actors.get(actor.id) ?? actor; // 토큰에서 연 시트라도 원본 액터 기준으로
  const data = enemyTokenData();
  await base.update({ prototypeToken: data });
  let n = 0;
  for (const scene of game.scenes) {
    const ups = scene.tokens.filter((t) => t.actorId === base.id).map((t) => ({ _id: t.id, ...data }));
    if (!ups.length) continue;
    await scene.updateEmbeddedDocuments("Token", ups);
    n += ups.length;
  }
  return n;
}

function showDrop(token) {
  const h = token.h;
  canvas.interface?.createScrollingText(token.center, "▼", {
    anchor: CONST.TEXT_ANCHOR_POINTS.CENTER, direction: CONST.TEXT_ANCHOR_POINTS.TOP, distance: h,
    fontSize: Math.max(28, h * 0.4), fill: "#d9364a", stroke: 0x000000, strokeThickness: 4, jitter: 0.2
  });
}

export function initEnemyTokens() {
  // 일시적 마력은 최대값이 없어 토큰 설정 창의 막대 목록에 나오지 않는다 → 막대 후보로 직접 알려 준다 (최대값은 MagicalogiaActor.prepareData 의 계산값)
  CONFIG.Actor.trackableAttributes = { character: { bar: ["mana", "tmp_mana"], value: ["details.attack", "details.defence", "details.root_force"] } };

  Hooks.on("preCreateToken", (doc) => {
    if (usesEnemySheet(game.actors.get(doc.actorId))) doc.updateSource(enemyTokenData());
  });

  // 연결·비연결 토큰 모두, 모든 접속자에게서 도는 훅. 직전에 본 값과 비교한다 (처음 보는 토큰은 기록만)
  Hooks.on("refreshToken", (token) => {
    try {
      if (token.isPreview || !usesEnemySheet(token.actor)) return;
      const sys = token.actor.system;
      const now = { mana: Number(sys.mana?.value) || 0, tmp: Number(sys.tmp_mana?.value) || 0 };
      const prev = token._mglgSeen; token._mglgSeen = now;
      if (prev && (now.mana < prev.mana || now.tmp < prev.tmp) && token.isVisible) showDrop(token);
    } catch (e) { /* 표시만 못 할 뿐 */ }
  });
}
