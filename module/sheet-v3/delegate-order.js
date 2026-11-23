/**
 * 집단전: 플레이어 대표를 라운드마다 순번대로 넘긴다 (계산만. 문서·화면은 plot-board.js 가 바꾼다).
 *  - 순번은 GM 이 한 번 정한다. 정하지 않았으면 플레이어 목록 순서
 *  - 다음 대표 = 지금 대표 다음 사람부터 차례로 보며, 나올 수 있는 첫 사람 (GM 이 직접 바꿨으면 그 사람 다음부터)
 *  - 나올 수 없는 사람: 접속하지 않은 플레이어, 캐릭터가 사망·소멸이거나 마력이 0 이 되어 탈락한 플레이어
 */

/** 저장된 순번 + 지금 플레이어 → 쓸 순번. 없어진 사람은 빼고, 새로 온 사람은 뒤에 붙인다 */
export function normalizeOrder(saved, playerIds) {
  const have = new Set(playerIds);
  const kept = (Array.isArray(saved) ? saved : []).filter((id, i, a) => have.has(id) && a.indexOf(id) === i);
  return [...kept, ...playerIds.filter((id) => !kept.includes(id))];
}

/** 순번에서 id 를 한 칸 위(-1)·아래(+1)로 옮긴 새 순번 */
export function moveInOrder(order, id, d) {
  const i = order.indexOf(id), j = i + d;
  if (i < 0 || j < 0 || j >= order.length) return [...order];
  const out = [...order];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

/**
 * 다음 대표. current 다음 사람부터 한 바퀴 돌며 canPlay 인 첫 사람. current 가 순번에 없으면 맨 앞부터.
 * 나올 수 있는 사람이 아무도 없으면 null (대표를 바꾸지 않는다)
 */
export function nextDelegate(order, current, canPlay = () => true) {
  if (!order.length) return null;
  const start = order.indexOf(current) + 1;   // 없으면 -1 + 1 = 0
  for (let k = 0; k < order.length; k++) {
    const id = order[(start + k) % order.length];
    if (canPlay(id)) return id;
  }
  return null;
}

/** 캐릭터가 전투에서 빠졌는가 (사망·소멸 표시, 또는 최대 마력이 있는데 마력이 0) */
export function isOut(actor) {
  const s = actor?.system;
  if (!s) return false;
  if (s.status?.death || s.status?.extinction) return true;
  return Number(s.mana?.max) > 0 && Number(s.mana?.value) <= 0;
}
