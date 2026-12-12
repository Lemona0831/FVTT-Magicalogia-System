/**
 * 시스템이 만들어 쓰는 공용 액터 (PC·에너미가 아니다). 토큰 표시·진정한 모습·에너미 시트 판정에서 뺀다.
 *  slipActor: 장서 토큰 / archetypeActor: 원형 토큰 / tokenHub: 맵시트 부품 토큰 / plotDiceActor: 플롯 주사위 토큰
 */
export const SHARED_ACTOR_FLAGS = ["slipActor", "archetypeActor", "tokenHub", "plotDiceActor"];

export function isSharedActor(actor) {
  return !!actor && SHARED_ACTOR_FLAGS.some((k) => actor.getFlag?.("magicalogia", k));
}

/** 액터가 이름이 name 인 폴더(하위 폴더 포함) 안에 있는가. 이름은 앞뒤 공백·대소문자 무시 */
export function inFolderNamed(actor, name) {
  const want = String(name ?? "").trim().toLowerCase();
  if (!want) return false;
  for (let f = actor?.folder; f; f = f.folder) if (String(f.name ?? "").trim().toLowerCase() === want) return true;
  return false;
}

/**
 * 세션 도우미의 NPC 후보 (입회 NPC·이미지 보여주기). 순수 함수.
 *  - 시스템 공용 액터(장서·원형·맵시트 부품·플롯 주사위)와 플레이어 소유 액터는 늘 뺀다
 *  - 시나리오 이름이 있으면 그 이름의 액터 폴더(하위 포함) 안의 액터만. 비어 있어도 다른 액터로 넓히지 않는다
 *  - 시나리오가 없으면(빈 값) 나머지 전부
 * @param {Actor[]} actors
 * @param {{scenarioName?: string, playerOwned: (a: Actor) => boolean}} o
 */
export function scenarioActors(actors, { scenarioName = "", playerOwned = () => false } = {}) {
  const base = [...actors].filter((a) => !isSharedActor(a) && !playerOwned(a));
  return String(scenarioName ?? "").trim() ? base.filter((a) => inFolderNamed(a, scenarioName)) : base;
}
