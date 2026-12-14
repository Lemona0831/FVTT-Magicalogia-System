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

/** 마우스를 올렸을 때 보일 글: "주인: 캐릭터" (예전 토큰은 부른 사용자 이름). 알 수 없으면 null
 *  @param actorName ownerActor 의 액터 이름 (없으면 "") @param userName owner 사용자 이름 (없으면 "") */
export function ownerLabel(flag, actorName = "", userName = "") {
  if (!flag) return null;
  const who = (flag.ownerActor && actorName) || (flag.owner && userName) || "";
  return who ? `주인: ${who}` : null;
}
