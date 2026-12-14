/**
 * 소환 마법 판정에 성공하면 그 캐릭터의 원형을 자동으로 부른다.
 *  - 시트에서 소환 타입 장서를 쓰고 지정특기 판정이 성공·스페셜(또는 【캐스트】 자동 성공)일 때만. 실패·펌블·취소면 부르지 않는다
 *  - 원형 특기 = 판정한 지정특기, 타입 = 장서 이름 → 분류 → 설명에서 찾는다. 못 찾거나 여럿이면 묻고 장서 플래그
 *    magicalogia.summonType 에 기억한다 (시트의 장서 칸 '원형' 에서 바꿀 수 있다. '자동' = 다시 찾기)
 *  - 추가 이펙트 = 설명의 【…】 중 이펙트로 읽히는 것. 기본 이펙트는 gmSummon 이 더한다
 *  - 토큰 플래그 archetype.ownerActor = 이 캐릭터. 마커 색은 에너미 시트면 흑, 아니면 백
 *  - 자리: 현재 장면에 이 캐릭터 토큰이 있으면 그 옆, 없으면 화면 가운데 근처
 * 월드 설정 autoSummon (기본 켬) 으로 끈다.
 */
import { TYPES, summon, summonTypeCandidates, summonEffectsText, summonSpot, archSize } from "./archetype.js";
import { ownsArchetype } from "./archetype-owner.js";
import { usesEnemySheet } from "./enemy-token.js";
import { escapeHTML } from "./escape.js";

export const SUMMON_TYPE_FLAG = "summonType";
export const AUTO = "자동";
const OK = ["success", "special", "cast"];

Hooks.once("init", () => {
  game.settings.register("magicalogia", "autoSummon", {
    name: "소환 판정 성공 시 원형 자동 소환",
    hint: "시트에서 소환 타입 장서를 써서 지정특기 판정에 성공하면(스페셜·【캐스트】 포함) 그 캐릭터의 원형 토큰을 캐릭터 옆에 만듭니다.",
    scope: "world", config: true, type: Boolean, default: true
  });
});
const enabled = () => { try { return game.settings.get("magicalogia", "autoSummon") !== false; } catch (e) { return true; } };

/** 장서가 부를 원형 타입. 기억한 값 → 하나만 찾으면 그것 → 묻기. 닫으면 null */
async function pickType(item) {
  const saved = String(item.getFlag("magicalogia", SUMMON_TYPE_FLAG) ?? "");
  if (saved && saved !== AUTO && TYPES.some((t) => t.name === saved)) return saved;
  const found = summonTypeCandidates({ name: item.name, cls: item.system?.class, desc: item.system?.description });
  if (found.length === 1) return found[0];
  const list = found.length ? found : TYPES.map((t) => t.name);
  const why = found.length ? `장서에서 원형 타입이 여럿 보입니다 (${found.join(", ")}).` : "장서 이름·분류·설명에서 원형 타입을 찾지 못했습니다.";
  const res = await Dialog.prompt({
    title: `${item.name} — 원형 타입`, rejectClose: false, label: "소환",
    content: `<form><p>${escapeHTML(why)} 부를 원형을 고르세요.</p><div class="form-group"><select name="t">${list.map((n) => `<option value="${escapeHTML(n)}">${escapeHTML(n)}</option>`).join("")}</select></div>`
      + `<div class="form-group"><label><input type="checkbox" name="keep" checked> 이 장서에 기억 (시트의 장서 칸 '원형'에서 바꿀 수 있습니다)</label></div></form>`,
    callback: (h) => ({ type: String(h.find("[name=t]").val() ?? ""), keep: h.find("[name=keep]").is(":checked") })
  });
  if (!res?.type) return null;
  if (res.keep && item.isOwner) await item.setFlag("magicalogia", SUMMON_TYPE_FLAG, res.type);
  return res.type;
}

/** 현재 장면에서 이 캐릭터의 토큰 (토큰에서 연 시트면 그 토큰) */
function actorToken(actor, sc) {
  if (actor.isToken && actor.token?.parent?.id === sc.id) return actor.token;
  return sc.tokens.find((t) => t.actorId === actor.id && !t.getFlag("magicalogia", "archetype")) ?? null;
}

/**
 * @param actor 마법을 쓴 캐릭터 @param item 장서 @param outcome success|special|fail|fumble|cast @param skill 판정한 지정특기
 */
export async function autoSummon(actor, item, outcome, skill) {
  try {
    if (!enabled() || !actor || !item || String(item.system?.type ?? "").trim() !== "소환" || !OK.includes(outcome)) return;
    const sc = canvas?.scene; if (!sc) return;
    const type = await pickType(item); if (!type) return;
    const tok = actorToken(actor, sc), g = sc.grid.size || 100;
    let spot = {};
    if (tok) {
      const mine = sc.tokens.filter((t) => ownsArchetype(t.getFlag("magicalogia", "archetype"), actor.id)).length;
      spot = summonSpot(tok, g, mine, archSize(g));
    }
    return summon({
      skill: String(skill ?? item.system?.talent ?? "").replace(/[《》]/g, "").trim(), type,
      effects: summonEffectsText(item.system?.description), color: usesEnemySheet(actor) ? "b" : "w",
      ownerActor: actor.id, ...spot
    });
  } catch (e) { console.warn("magicalogia | 원형 자동 소환 실패", e); }
}

/** 시트 장서 칸의 '원형' 고르기 (소환 타입일 때만) */
export function summonTypeField(item) {
  if (String(item.system?.type ?? "").trim() !== "소환") return null;
  const cur = String(item.getFlag?.("magicalogia", SUMMON_TYPE_FLAG) ?? "") || AUTO;
  return { label: "원형", field: `flags.magicalogia.${SUMMON_TYPE_FLAG}`, value: cur, isSelect: true, opts: [AUTO, ...TYPES.map((t) => t.name)].map((v) => ({ v, on: v === cur })) };
}
