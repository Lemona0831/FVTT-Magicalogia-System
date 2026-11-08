/**
 * 경력·기관별 신조와 기관 조건·특기사항.
 * 내용은 룰북에서 옮긴 data/creeds.json (설치본에만 둔다 — .gitignore 참고). 파일이 없으면 빈 값으로 동작한다.
 */
const URL = "systems/magicalogia/data/creeds.json";
let cache = null;
export const loadCreeds = () => (cache ??= fetch(URL).then((r) => (r.ok ? r.json() : {})).catch(() => ({})));

/** 칸에 자유롭게 적혀 있어도 이름이 들어 있으면 찾는다 (예: "서공/아티전") */
const lookup = (table, text) => {
  const t = String(text ?? "");
  const key = Object.keys(table ?? {}).find((k) => t.includes(k));
  return key ? table[key] : null;
};

export const careerCreedText = (db, career) => lookup(db?.careers, career) ?? "";

export function agencyNoteText(db, agency) {
  const a = lookup(db?.agencies, agency);
  if (!a) return "";
  const list = (xs) => (xs ?? []).map((x) => `- ${x}`).join("\n");
  return `신조: ${a.creed}\n\n조건\n${list(a.cond)}\n\n특기사항\n${list(a.rules)}`;
}
