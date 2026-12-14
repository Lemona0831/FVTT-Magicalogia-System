/**
 * 원형 토큰은 누구의 것인가 (순수 함수 — archetype.js 는 불러올 때 Hooks 를 걸어 resist.js 테스트에서 못 쓴다).
 * 토큰 플래그 magicalogia.archetype: ownerActor = 부른 캐릭터(액터 id), owner = 부른 사용자 id.
 * ownerActor 가 있으면 그것만 보고, 없는 예전 토큰은 사용자 id 로 본다.
 */
export function ownsArchetype(flag, actorId, userIds = []) {
  if (!flag) return false;
  if (flag.ownerActor) return flag.ownerActor === actorId;
  return !!flag.owner && userIds.includes(flag.owner);
}
