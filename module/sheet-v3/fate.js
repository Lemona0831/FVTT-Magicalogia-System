/**
 * 앵커·부담·운명의 힘에서 쓰는 값과 순수 계산 (시트 동작은 actor-sheet-v3.js).
 *  - 앵커/부담 구분: bond 아이템의 플래그 burden (빈 값 = 앵커)
 *  - 소원: 플래그 wish. 의무 칸에 올라간 줄은 플래그 dutyLine 에 기억해 두고 함께 고치고 지운다
 */
export const FATE_ATTRS = ["혈연", "지배", "숙적", "연애", "흥미", "존경"];
export const BURDEN_KINDS = ["상흔", "회수한 단장", "봉서", "수집 마법", "성장한 원형", "기타 부담"];
export const RELATION_MAX = 10;
export const FATE_MAX = 5;

/** 계제에 따라 쓸 수 없는 운명의 힘 (제1계제: 부활·영체화, 제2계제: 부활) */
export function fatePowers(grade) {
  const g = Number(String(grade ?? "").match(/\d+/)?.[0]) || 3;
  return { revive: g >= 3, contract: true, spirit: g >= 2 };
}

/** 의무 칸은 줄 단위로 다루므로 소원에 줄바꿈이 있으면 한 줄로 편다 */
export const dutyLine = (name, wish) => `${name}: ${String(wish ?? "").replace(/\s*\n\s*/g, " ").trim()}`;

/** 의무 칸에서 한 줄을 바꾼다. to 가 빈 값이면 그 줄을 지운다. 없는 줄이면(손으로 지웠거나 고친 경우) to 를 새 줄로 덧붙인다 */
export function replaceDutyLine(duty, from, to = "") {
  const lines = String(duty ?? "").split("\n");
  const i = lines.indexOf(from);
  if (i < 0) return to ? addDutyLine(duty, to) : String(duty ?? "");
  if (to) lines[i] = to; else lines.splice(i, 1);
  return lines.join("\n");
}

export const addDutyLine = (duty, line) => (String(duty ?? "").trim() ? `${String(duty).replace(/\s+$/, "")}\n${line}` : line);
