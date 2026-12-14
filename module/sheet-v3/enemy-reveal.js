/**
 * 에너미 = 에너미 시트 액터 + 플레이어 공개 카드. 세션 도우미 '에너미' 탭과 공개 카드 창이 함께 쓴다.
 *  - 시나리오 연결: 액터 플래그 magicalogia.scenarioId (= 시나리오 저널 폴더 id) + 액터 사이드바의 '시나리오 이름 / ENEMY' 폴더.
 *    둘 중 하나만 맞아도 그 시나리오의 에너미로 본다 (사이드바에서 폴더로 옮긴 액터도). 시나리오가 없으면 최상위 'ENEMY' 폴더
 *  - 공개: 핸드아웃처럼 사람별. 그 사용자의 권한을 '제한'으로 올린다(이미 높으면 그대로). 숨기면 '없음'으로(관찰 이상은 그대로).
 *    '제한' 권한인 플레이어는 시트 대신 공개 카드만 본다 (enemy-sheet.js)
 */
import { escapeHTML } from "./escape.js";
import { usesEnemySheet, enemyTokenData } from "./enemy-token.js";
import { applyCreateType } from "./enemy-create.js";
import { inFolderNamed } from "./shared-actor.js";

const L = () => CONST.DOCUMENT_OWNERSHIP_LEVELS.LIMITED;
const N = () => CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE;
export const SCENARIO_FLAG = "scenarioId";

/**
 * 공개/숨김에 필요한 권한 변경 (순수 함수). 사용자 권한이 '상속'(-1 또는 없음)이면 기본 권한을 본다.
 * @param own actor.ownership @param players 플레이어 id 들 @param userId 한 명(없으면 전원) @param on 공개/숨김
 * @returns update 객체 (바꿀 게 없으면 빈 객체)
 */
export function revealUpdate(own = {}, players = [], userId = null, on = true, lim = 1, none = 0) {
  const u = {}, def = Number(own.default ?? none);
  const eff = (id) => (Number(own[id] ?? -1) >= 0 ? Number(own[id]) : def);
  for (const id of userId ? [userId] : players) {
    if (on && eff(id) < lim) u[`ownership.${id}`] = lim;
    if (!on && eff(id) <= lim && eff(id) !== none) u[`ownership.${id}`] = none;
  }
  if (!userId) {
    if (on && def < lim) u["ownership.default"] = lim;
    if (!on && def === lim) u["ownership.default"] = none;
  }
  return u;
}

const base = (actor) => game.actors.get(actor?.id) ?? actor;   // 토큰에서 열었어도 원본 액터
const players = () => game.users.filter((u) => !u.isGM);
/** 이 플레이어가 카드(또는 시트)를 볼 수 있는가 */
export const seesEnemy = (actor, user) => !!actor && actor.testUserPermission(user, "LIMITED");

/** 공개/숨김 + 채팅 알림 (전원이면 모두에게, 한 명이면 그 사람과 GM 에게만) */
export async function revealEnemy(actor, userId = null, on = true) {
  if (!game.user.isGM) return;
  const a = base(actor); if (!a) return;
  const u = revealUpdate(a.ownership ?? {}, players().map((p) => p.id), userId, on, L(), N());
  if (Object.keys(u).length) await a.update(u);
  if (!on) return;
  const name = userId ? (game.users.get(userId)?.character?.name || game.users.get(userId)?.name || "") : "전원";
  const gms = game.users.filter((x) => x.isGM).map((x) => x.id);
  ChatMessage.create({
    content: `<div class="mglg-sess-chat"><b>에너미 공개</b> · ${escapeHTML(a.name)}<br><span>→ ${escapeHTML(name)}</span></div>`,
    speaker: { alias: "세션" }, whisper: userId ? [...new Set([userId, ...gms])] : []
  });
}

/** 시나리오의 액터 폴더 '시나리오 이름 / ENEMY' (없으면 만든다). 시나리오가 없으면 최상위 'ENEMY' */
async function ensureActorFolder(scenarioId) {
  const scn = scenarioId ? game.folders.get(scenarioId) : null;
  const actorFolders = game.folders.filter((f) => f.type === "Actor");
  let parent = null;
  if (scn) {
    parent = actorFolders.find((f) => !f.folder && f.name.trim() === scn.name.trim())
      ?? await Folder.create({ name: scn.name, type: "Actor" });
  }
  const found = actorFolders.find((f) => (f.folder?.id ?? null) === (parent?.id ?? null) && /^\s*(enemy|에너미)\s*$/i.test(f.name));
  return (found ?? await Folder.create({ name: "ENEMY", type: "Actor", folder: parent?.id ?? null })).id;
}

/** 새 에너미 액터 (만들기 창의 '에너미' 와 같은 데이터) + 지금 시나리오에 묶고 시트를 연다 */
export async function createEnemyActor({ name, scenarioId }) {
  if (!game.user.isGM) return;
  const data = applyCreateType({ name: name || "에너미", type: "enemy", folder: await ensureActorFolder(scenarioId) }, enemyTokenData());
  if (scenarioId) data.flags = { ...data.flags, magicalogia: { ...data.flags?.magicalogia, [SCENARIO_FLAG]: scenarioId } };
  const a = await Actor.create(data);
  a?.sheet?.render(true);
  return a;
}

/** 이 시나리오의 에너미 액터들 (scenarioId 가 비면 전부). 플레이어에게는 공개된 것만 */
export function scenarioEnemies(scenarioId) {
  const scn = scenarioId ? game.folders.get(scenarioId) : null;
  return game.actors.filter((a) => usesEnemySheet(a)
    && (!scenarioId || a.getFlag("magicalogia", SCENARIO_FLAG) === scenarioId || (scn && inFolderNamed(a, scn.name)))
    && (game.user.isGM || seesEnemy(a, game.user)))
    .sort((x, y) => (x.sort || 0) - (y.sort || 0) || x.name.localeCompare(y.name, "ko"));
}
