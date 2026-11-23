/**
 * 시스템이 만들어 쓰는 공용 액터 (PC·에너미가 아니다). 토큰 표시·진정한 모습·에너미 시트 판정에서 뺀다.
 *  slipActor: 장서 토큰 / archetypeActor: 원형 토큰 / tokenHub: 맵시트 부품 토큰 / plotDiceActor: 플롯 주사위 토큰
 */
export const SHARED_ACTOR_FLAGS = ["slipActor", "archetypeActor", "tokenHub", "plotDiceActor"];

export function isSharedActor(actor) {
  return !!actor && SHARED_ACTOR_FLAGS.some((k) => actor.getFlag?.("magicalogia", k));
}
