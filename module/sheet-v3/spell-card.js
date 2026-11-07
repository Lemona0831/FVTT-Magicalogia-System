/**
 * 마법 사용 채팅 카드. 이름은 한글 명칭(예: 긴급 소환)을 고정으로 쓰고, 영어식 이름(콜링)은 루비로 얹는다.
 * 카드의 [판정] 버튼은 actor-sheet-v3.js 의 renderChatMessage 훅이 처리한다.
 */
import { escapeHTML } from "./escape.js";

export const spellReading = (item) => String(item?.getFlag?.("magicalogia", "reading") ?? "").trim();

/** 이름 + 읽는 법(루비) HTML */
export const rubyName = (name, reading) => (reading
  ? `<ruby>${escapeHTML(name)}<rp>(</rp><rt>${escapeHTML(reading)}</rt><rp>)</rp></ruby>`
  : escapeHTML(name));

/**
 * @param judge  { title, target, realm, debuff, label, note } | null — 있으면 카드에 판정 버튼을 단다
 */
export async function postSpellCard(actor, item, judge = null) {
  const s = item.system ?? {};
  const row = (k, v) => `<tr><th>${k}</th><td>${escapeHTML(v ?? "") || "—"}</td></tr>`;
  const btn = judge
    ? `<div class="mglg-spellcard-judge">${judge.note ? `<p class="note">${escapeHTML(judge.note)}</p>` : ""}<button type="button" class="mglg-spell-judge" data-actor="${actor.id}" data-item="${item.id}" data-title="${escapeHTML(judge.title)}" data-target="${Number(judge.target)}" data-realm="${escapeHTML(String(judge.realm ?? ""))}" data-debuff="${judge.debuff ? "true" : "false"}">${escapeHTML(judge.label ?? `${judge.title} 판정`)}</button></div>`
    : "";
  const content = `<div class="mglg-spellcard">
    <div class="mglg-spellcard-head"><img src="${escapeHTML(item.img)}" width="26" height="26"><b>${rubyName(item.name, spellReading(item))}</b></div>
    <table class="mglg-spellcard-tbl"><tbody>
      <tr><th>타입</th><th>지정특기</th><th>목표</th><th>코스트</th></tr>
      <tr><td>${escapeHTML(s.type) || "—"}</td><td>${escapeHTML(s.talent) || "—"}</td><td>${escapeHTML(s.target) || "—"}</td><td>${escapeHTML(s.cost) || "—"}</td></tr>
    </tbody></table>
    <div class="mglg-spellcard-body">${s.description ?? ""}</div>${btn}</div>`;
  return ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content });
}
