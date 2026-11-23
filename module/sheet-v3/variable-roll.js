/**
 * 가변 판정: 무작위로 특기를 정하고 그 특기의 목표치로 판정한다.
 *  - 전 영역: 분야 1D6 + 특기 번호 2D6. 영역을 하나 정하면 그 영역 안에서 2D6 만, 여럿이면 그중 하나를 먼저 1D(개수)로 정한다
 *  - 정한 결과는 채팅에 한 줄로 남긴다 (장서의 가변과 같은 형식)
 *  - 장서(마법) 쪽은 rollRandomTalent 만 쓰고 판정은 마법 카드 버튼으로, 직접 가변 판정(variableRoll)은 바로 굴린다
 * 시트의 가변 판정 줄, 세션 도우미 판정 탭, game.magicalogia.variableRoll(매크로)에서 부른다.
 */
import { escapeHTML } from "./escape.js";
import { rollTalentCard } from "./roll-card.js";
import { computeTargets, realmDebuff, REALMS, ROWS } from "./talent-calc.js";
import { realmName, talentName } from "./resist.js";

export const ALL_REALMS = Array.from({ length: REALMS }, (_, i) => i);

/** 주사위 결과 → 특기 칸. d1 = 영역 주사위(영역이 하나면 쓰지 않는다), d2 = 2D6 합. 행은 2D6 − 2 (2 → 0행, 12 → 10행) */
export function randomSpot(realms, d1, d2) {
  const pool = realms?.length ? realms : ALL_REALMS;
  return { realm: pool[pool.length > 1 ? d1 - 1 : 0], row: d2 - 2 };
}

/** 액터의 특기표 칸 (시트를 열지 않아도 시트와 같은 목표치·영역 디버프) */
export function actorCells(actor) {
  const talent = actor?.system?.talent ?? {}, table = talent.table ?? [];
  const targets = computeTargets(table, talent.gap ?? {}, !!talent.overflowX), debuff = realmDebuff(table);
  const out = [];
  for (let i = 0; i < REALMS; i++) for (let r = 0; r < ROWS; r++) out.push({ realm: i, row: r, title: talentName(i, r), target: targets[i][r], debuff: !!debuff[i] });
  return out;
}

/** 영역 이름 (빈칸 없이, 채팅 문구용) */
export const realmNames = () => ALL_REALMS.map((i) => realmName(i).replace(/\s/g, ""));

/**
 * 무작위로 특기를 정해 채팅에 한 줄 남긴다. 정한 칸과 범위 문구를 돌려준다 (칸을 못 찾으면 null)
 * @param {Actor} actor
 * @param {number[]} realms 영역 번호들 ([] = 전 영역)
 * @param {{cells?: object[], label?: string, secret?: boolean}} o cells 는 시트에서 읽은 칸(없으면 actorCells), label 은 줄 맨 앞 이름
 */
export async function rollRandomTalent(actor, realms = [], { cells = actorCells(actor), label = "가변 판정", secret = false } = {}) {
  const names = realmNames(), pool = realms.length ? realms : ALL_REALMS;
  const r1 = pool.length > 1 ? await new Roll(`1d${pool.length}`).evaluate() : null, r2 = await new Roll("2d6").evaluate();
  const spot = randomSpot(realms, r1?.total, r2.total);
  const cell = cells.find((c) => Number(c.realm) === spot.realm && Number(c.row) === spot.row);
  if (!cell) return null;
  const scope = realms.length ? `${realms.map((i) => names[i]).join("·")} 가변` : "가변";
  const how = r1 ? `분야 1D${pool.length}=${r1.total} ${names[spot.realm]}, 2D6=${r2.total}` : `${names[spot.realm]} 영역 2D6=${r2.total}`;
  const data = { speaker: ChatMessage.getSpeaker({ actor }), rolls: r1 ? [r1, r2] : [r2], sound: game.dice3d ? undefined : CONFIG.sounds.dice,
    content: `<b>${escapeHTML(label)}</b> · 무작위 특기 (${escapeHTML(how)}) → <b>${escapeHTML(cell.title)}</b>` };
  if (secret) ChatMessage.applyRollMode(data, "gmroll");
  await ChatMessage.create(data);
  return { cell, scope };
}

/**
 * 장서 없이 바로 가변 판정. 무작위 특기를 정해 채팅에 남기고 이어서 그 목표치로 판정한다 (마법이 아니라 코스트 없음)
 * @param {Actor} actor
 * @param {number[]|number} [realms] 영역 번호(0 별 ~ 5 어둠) 하나 또는 여럿. 비우면 전 영역
 * @param {{ask?: boolean, secret?: boolean, theme?: string}} [o] ask = 보정값 창, secret = 비밀 굴림
 */
export async function variableRoll(actor, realms = [], { ask = null, secret = false, theme = "rulebook" } = {}) {
  if (!actor) return ui.notifications.warn("내 캐릭터가 없습니다. 캐릭터를 지정하거나 토큰을 선택하세요."), null;
  if (!actor.isOwner) return ui.notifications.warn("자기 캐릭터로만 판정할 수 있습니다."), null;
  const list = [realms].flat().map(Number).filter((i) => Number.isInteger(i) && i >= 0 && i < REALMS);
  const got = await rollRandomTalent(actor, [...new Set(list)], { secret });
  if (!got) return null;
  const { cell } = got;
  ask ??= !!game.settings.get("magicalogia", "rollAddon");
  return rollTalentCard(actor, { title: `가변 · ${cell.title}`, target: Number(cell.target), ask, secret, debuff: cell.debuff === true || cell.debuff === "true", realm: String(cell.realm), theme });
}

/** 범위 고르기 옵션 (값: "" = 전 영역, "0"~"5" = 그 영역) */
export const scopeOptions = () => [{ value: "", label: "전 영역 (1D6 + 2D6)" }, ...ALL_REALMS.map((i) => ({ value: String(i), label: `${realmName(i)} (2D6)` }))];

/** 고르기 칸의 값 → realms */
export const scopeRealms = (v) => (v === "" || v == null ? [] : [Number(v)]);
