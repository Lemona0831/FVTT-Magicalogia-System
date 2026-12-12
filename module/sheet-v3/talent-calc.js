/**
 * 특기 목표치 계산 (순수 함수, Foundry 전역 없음).
 * 예전 기본 시트의 MagicalogiaActor#_getTalentTable (2026-11-12 에 뺐다) 과 같은 규칙:
 *  - 습득(state)했고 불운(misfortune)이 아닌 칸 = 5
 *  - 같은 열 위아래 +1, 옆 영역 +2 (건너는 갭이 칠해져 있으면 +1)
 *  - 갭 n 은 n번 영역 열의 왼쪽 갭. 오른쪽으로 갈 때는 도착 열, 왼쪽으로 갈 때는 출발 열의 갭을 본다
 *  - overflowX 가 켜지면 별(0)과 어둠(5)이 이어지며 갭은 gap[0]
 *  - 상한 12
 * 저장된 num 에 의존하지 않고 state/misfortune/gap/overflowX 로 직접 계산한다.
 */

export const REALMS = 6;
export const ROWS = 11;
export const MAX_TARGET = 12;
export const BASE_TARGET = 5;

/** gap 은 {0:bool,...,5:bool} 또는 길이 6 배열 모두 허용 */
const gapAt = (gap, i) => !!(gap?.[i] ?? gap?.[String(i)]);

/**
 * @param {Array<Array<{state:boolean, misfortune:boolean}>>} table  table[영역 0..5][행 0..10]
 * @param {object|boolean[]} gap
 * @param {boolean} overflowX
 * @returns {number[][]} 같은 모양의 목표치 (5..12)
 */
export function computeTargets(table, gap, overflowX = false) {
  const num = Array.from({ length: REALMS }, () => Array(ROWS).fill(MAX_TARGET));
  const nodes = [];
  for (let i = 0; i < REALMS; i++) for (let j = 0; j < ROWS; j++) {
    const c = table?.[i]?.[j];
    if (c && c.state && !c.misfortune) { num[i][j] = BASE_TARGET; nodes.push({ x: i, y: j }); }
  }

  const dx = [0, 0, 1, -1];
  const dy = [1, -1, 0, 0];
  const move = [1, 1, 2, 2];
  for (const start of nodes) {
    const queue = [start];
    while (queue.length) {
      const now = queue.shift();
      if (num[now.x][now.y] === MAX_TARGET) continue;
      for (let d = 0; d < 4; d++) {
        let nx = now.x + dx[d];
        const ny = now.y + dy[d];
        let m = move[d];
        if (overflowX && (nx < 0 || nx >= REALMS)) nx = nx < 0 ? REALMS - 1 : 0;
        if (nx < 0 || nx >= REALMS || ny < 0 || ny >= ROWS) continue;
        const wrap = (now.x === 0 && nx === REALMS - 1) || (now.x === REALMS - 1 && nx === 0);
        const g = wrap ? gapAt(gap, 0) : gapAt(gap, nx > now.x ? nx : now.x);
        if (m === 2 && g) m = 1;
        if (num[nx][ny] > num[now.x][now.y] + m) {
          num[nx][ny] = num[now.x][now.y] + m;
          queue.push({ x: nx, y: ny });
        }
      }
    }
  }
  return num;
}

/** 영역별 불운 여부: 그 영역에 misfortune 칸이 하나라도 있으면 true (판정 -1) */
export function realmDebuff(table) {
  // 저장된 table 은 배열이거나 {"0":{"0":…}} 형태의 객체일 수 있으므로 인덱스로만 접근한다
  return Array.from({ length: REALMS }, (_, i) => {
    for (let j = 0; j < ROWS; j++) if (table?.[i]?.[j]?.misfortune) return true;
    return false;
  });
}

/**
 * 자기 영역(curiosity 1..6) → 칠할 갭. 0 이면 없음.
 * 룰북(기본 룰북 p.39, 1.09.01): 자기 영역의 좌우 갭을 칠한다.
 * 어둠(6)이면 어둠 왼쪽 갭과 "별의 왼쪽 갭"을 칠한다 (어둠과 별이 갭으로 이어지는 것은 아님).
 */
export function gapsForCuriosity(curiosity) {
  const c = Number(curiosity) || 0;
  const gap = { 0: false, 1: false, 2: false, 3: false, 4: false, 5: false };
  if (c >= 1 && c <= REALMS) {
    gap[c - 1] = true;                 // 자기 영역 왼쪽 갭
    gap[c <= 5 ? c : 0] = true;        // 오른쪽 갭 (어둠이면 별의 왼쪽 갭)
  }
  return gap;
}

/** 영역 제목의 번호 접두사 제거: "1. 별" → "별" */
export const stripRealmNumber = (s) => String(s ?? "").replace(/^\s*\d+\.\s*/, "");

/**
 * 저항판정 목표치 (룰북 16.03.02 / 19장).
 *  - 캐릭터: 자기 특기표에서 지정특기 칸의 목표치.
 *  - 원형: 특기를 1개만 가지며 그 영역의 존재로 간주되고, 자기 영역 좌우 갭이 칠해진 것으로 본다.
 *    즉 "원형의 특기 1칸만 습득 + 그 영역 갭(gapsForCuriosity)을 칠한 표"에서 지정특기 칸의 목표치.
 *  - [워드 n]: 자신 또는 자신이 사역하는 원형이 목표가 됐을 때 목표치를 n 으로 바꿀 수 있다.
 *    단, 지정특기가 워드 소유자의 영역에 속하는 주문뿐이다 → wardTarget 은 그때만 숫자, 아니면 null.
 * @param {object} o
 * @param {"actor"|"archetype"} o.kind
 * @param {number} o.realm  지정특기 영역 0..5
 * @param {number} o.row    지정특기 행 0..10
 * @param {Array} [o.table] kind=actor : 특기표
 * @param {object} [o.gap]  kind=actor : 갭
 * @param {boolean} [o.overflowX]
 * @param {number} [o.symRealm] kind=archetype : 원형 특기 영역 0..5
 * @param {number} [o.symRow]   kind=archetype : 원형 특기 행 0..10
 * @param {number|null} [o.ward] [워드 n] 의 n (없으면 null)
 * @param {number|null} [o.wardRealm] 워드 소유자의 영역 0..5 (없으면 null)
 * @returns {{target:number, wardTarget:number|null}}
 */
export function resistTargets(o) {
  let target;
  if (o.kind === "archetype") {
    const t = Array.from({ length: REALMS }, () => Array.from({ length: ROWS }, () => ({ state: false, misfortune: false })));
    t[o.symRealm][o.symRow].state = true;
    target = computeTargets(t, gapsForCuriosity(o.symRealm + 1), false)[o.realm][o.row];
  } else {
    target = computeTargets(o.table, o.gap, !!o.overflowX)[o.realm][o.row];
  }
  const w = o.ward != null && o.ward !== "" ? Number(o.ward) : null;
  const wardTarget = (w != null && Number.isFinite(w) && o.wardRealm != null && Number(o.wardRealm) === o.realm) ? w : null;
  return { target, wardTarget };
}

/**
 * 한 칸(from)에서 모든 칸까지의 거리 (상한 없음). computeTargets 와 같은 이동 규칙:
 * 위아래 1, 옆 영역 2 (건너는 갭이 칠해져 있으면 1), overflowX 면 별·어둠이 gap[0] 으로 이어진다.
 * @returns {number[][]} dist[영역][행]
 */
export function distancesFrom(fromRealm, fromRow, gap, overflowX = false) {
  const dist = Array.from({ length: REALMS }, () => Array(ROWS).fill(Infinity));
  dist[fromRealm][fromRow] = 0;
  const queue = [{ x: fromRealm, y: fromRow }];
  while (queue.length) {
    const now = queue.shift();
    for (const [ddx, ddy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
      let nx = now.x + ddx;
      const ny = now.y + ddy;
      if (overflowX && (nx < 0 || nx >= REALMS)) nx = nx < 0 ? REALMS - 1 : 0;
      if (nx < 0 || nx >= REALMS || ny < 0 || ny >= ROWS) continue;
      let m = ddx ? 2 : 1;
      if (ddx) {
        const wrap = (now.x === 0 && nx === REALMS - 1) || (now.x === REALMS - 1 && nx === 0);
        if (wrap ? gapAt(gap, 0) : gapAt(gap, nx > now.x ? nx : now.x)) m = 1;
      }
      if (dist[nx][ny] > dist[now.x][now.y] + m) { dist[nx][ny] = dist[now.x][now.y] + m; queue.push({ x: nx, y: ny }); }
    }
  }
  return dist;
}

/**
 * 지정특기 칸에서 가장 가까운 습득 특기 (불운 칸 제외). 거리가 같으면 같은 영역, 그다음 표 순서가 앞인 것.
 * @returns {{realm:number,row:number,dist:number}|null} 습득 특기가 없으면 null
 */
export function nearestLearned(table, gap, overflowX, realm, row) {
  const d = distancesFrom(realm, row, gap, overflowX);   // 이동 비용은 방향에 상관없이 같다
  let best = null;
  for (let i = 0; i < REALMS; i++) for (let j = 0; j < ROWS; j++) {
    const c = table?.[i]?.[j];
    if (!c || !c.state || c.misfortune) continue;
    const cand = { realm: i, row: j, dist: d[i][j] };
    if (!best || cand.dist < best.dist || (cand.dist === best.dist && i === realm && best.realm !== realm)) best = cand;
  }
  return best;
}

/** 이 목표치·보정이면 6·6 스페셜로만 성공하는가 (합 12 가 필요) */
export const specialOnly = (target, mod = 0) => target - (Number(mod) || 0) >= MAX_TARGET;

const signed = (n) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");

/**
 * 저항 목표치 근거 한 줄. resistTargets 와 같은 입력 + 이름 함수 + 보정 목록.
 * @param {object} o resistTargets 입력
 * @param {(realm:number,row:number)=>string} name 특기 이름
 * @param {{label:string,value:number}[]} [mods] 보정 (0 은 빼고 보여 준다)
 * @returns {{text:string, target:number, useWard:boolean, specialOnly:boolean}}
 */
export function resistBasis(o, name, mods = []) {
  const { target, wardTarget } = resistTargets(o);
  const N = (r, w) => `《${name(r, w)}》`;
  const reach = (src, dist) => {
    const d = Number.isFinite(dist) ? dist : null;
    const where = src.realm === o.realm ? `같은 영역 ${d}칸` : `다른 영역 · 거리 ${d}`;
    return `${where} → 목표치 ${target}${d != null && BASE_TARGET + d > MAX_TARGET ? " (상한)" : ""}`;
  };
  let text;
  if (o.kind === "archetype") {
    const dist = distancesFrom(o.symRealm, o.symRow, gapsForCuriosity(o.symRealm + 1), false)[o.realm][o.row];
    text = dist === 0 ? `원형 특기 ${N(o.symRealm, o.symRow)} 그대로 → 목표치 ${target}`
      : `원형 특기 ${N(o.symRealm, o.symRow)} → ${N(o.realm, o.row)} · ${reach({ realm: o.symRealm }, dist)}`;
  } else {
    const near = nearestLearned(o.table, o.gap, !!o.overflowX, o.realm, o.row);
    text = !near ? `습득 특기 없음 → 목표치 ${target}`
      : near.dist === 0 ? `습득 특기 ${N(near.realm, near.row)} → 목표치 ${target}`
      : `가장 가까운 습득 특기 ${N(near.realm, near.row)}에서 ${reach(near, near.dist)}`;
  }
  const useWard = wardTarget != null && wardTarget < target;
  const wardN = o.ward != null && o.ward !== "" && Number.isFinite(Number(o.ward)) ? Number(o.ward) : null;
  if (wardTarget == null && wardN != null && o.wardRealm != null) text += ` · [워드 ${wardN}]는 다른 영역 주문이라 해당 없음`;
  if (wardTarget != null) text += useWard ? ` · [워드 ${wardTarget}] → 목표치 ${wardTarget}` : ` · [워드 ${wardTarget}]는 더 높아 쓰지 않음`;
  const final = useWard ? wardTarget : target;
  const ms = mods.filter((m) => Number(m.value));
  const mod = ms.reduce((a, m) => a + Number(m.value), 0);
  if (ms.length) text += ` · ${ms.map((m) => `${m.label} ${signed(Number(m.value))}`).join(", ")}`;
  const only = specialOnly(final, mod);
  if (only) text += " · 6·6 스페셜로만 성공";
  return { text, target: final, useWard, specialOnly: only };
}

/** 특기 이름 → {realm,row}. 공백은 무시한다. 없으면 null */
export function findTalent(skill, name) {
  const want = String(skill ?? "").replace(/\s+/g, "");
  if (!want) return null;
  for (let i = 0; i < REALMS; i++) for (let j = 0; j < ROWS; j++) if (String(name(i, j) ?? "").replace(/\s+/g, "") === want) return { realm: i, row: j };
  return null;
}

/**
 * 【캐스트】 두 번째 효과 (룰북): 소환·주문 타입 마법의 지정특기가 그 원형의 영역에 속하면 판정에 자동으로 성공할 수 있다.
 * 주사위를 굴리지 않으므로 마소·펌블·스페셜은 생기지 않는다. 드라마 장면에서도 쓸 수 있다.
 * @param {string} spellType 마법 타입 ("소환" | "주문" | "장비" …)
 * @param {number} realm     지정특기의 영역 0..5
 * @param {{name:string, realm:number, cast:boolean}[]} archs 사역 중인 원형
 * @returns 자동 성공에 쓸 수 있는 원형들
 */
export function castCandidates(spellType, realm, archs) {
  const t = String(spellType ?? "").trim();
  if (t !== "소환" && t !== "주문") return [];
  const r = Number(realm);
  if (!Number.isInteger(r) || r < 0 || r >= REALMS) return [];
  return (archs ?? []).filter((a) => a?.cast && Number(a.realm) === r);
}
