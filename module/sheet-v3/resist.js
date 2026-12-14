import { escapeHTML } from "./escape.js";
/**
 * 저항판정 도우미.
 * 주문의 지정특기 + 대상(이 캐릭터 / 원형)으로 목표치를 계산하고, 판정 카드를 굴린다.
 * 계산 규칙은 talent-calc.js 의 resistTargets 참고 (룰북 16.03.02 / 19장).
 */
import { resistBasis, findTalent, stripRealmNumber } from "./talent-calc.js";
import { rollTalentCard } from "./roll-card.js";
import { ownsArchetype } from "./archetype-owner.js";

// archetype.js 의 selectedArchetypes 와 같다 (그 파일은 불러올 때 Hooks 를 걸어 테스트에서 못 쓴다)
const selectedArchetypes = () => (canvas.tokens?.controlled ?? []).map((t) => t.document).filter((d) => d.getFlag("magicalogia", "archetype"));

const REALM_KEYS = ["A", "B", "C", "D", "E", "F"];
const esc = (s) => escapeHTML(String(s ?? ""));

function label(key) {
  let title = "";
  try { title = game.settings.get("magicalogia", key); } catch (e) { /* 설정 미등록 */ }
  return title !== "" && title != null ? title : game.i18n.localize(key);
}
export const realmName = (i) => stripRealmNumber(label(`MAGICALOGIA.${REALM_KEYS[i]}1`));
export const talentName = (realm, row) => label(`MAGICALOGIA.${REALM_KEYS[realm]}${row + 2}`);

const realmOptions = (sel) => REALM_KEYS.map((_, i) => `<option value="${i}" ${i === sel ? "selected" : ""}>${esc(realmName(i))}</option>`).join("");
const talentOptions = (realm, sel) => Array.from({ length: 11 }, (_, r) => `<option value="${r}" ${r === sel ? "selected" : ""}>${r + 2} · ${esc(talentName(realm, r))}</option>`).join("");

/** 원형 토큰 문서 → {name, realm, row, ward, cast}. 특기를 특기표에서 못 찾으면 null */
function archInfo(d) {
  const a = d.getFlag("magicalogia", "archetype") ?? {};
  const at = findTalent(a.skill, talentName);
  const w = Number(a.effects?.word);
  return at ? { name: d.name, ...at, ward: w > 0 ? w : null, cast: Number(a.effects?.cast) > 0 } : null;
}
/** 현재 장면에서 이 캐릭터가 부른(사역하는) 원형들. 토큰에 부른 캐릭터(ownerActor)가 있으면 그것으로,
 *  없는 예전 토큰은 이 액터의 소유 사용자가 부른 것으로 본다 */
export function ownedArchetypes(actor) {
  const owners = game.users.filter((u) => !u.isGM && actor.testUserPermission(u, "OWNER")).map((u) => u.id);
  if (!owners.length) owners.push(game.user.id);
  return (canvas?.scene?.tokens ?? []).filter((t) => ownsArchetype(t.getFlag("magicalogia", "archetype"), actor.id, owners)).map(archInfo).filter(Boolean);
}
/**
 * 저항 창에 미리 채울 원형들: 컨트롤 중인 원형 토큰, 없으면 현재 장면에서 이 액터의 소유 사용자가 부른 원형.
 * @returns {{name:string, realm:number, row:number, ward:number|null, cast:boolean}[]} 특기를 특기표에서 찾은 것만
 */
function archetypeChoices(actor) {
  const docs = selectedArchetypes();
  return docs.length ? docs.map(archInfo).filter(Boolean) : ownedArchetypes(actor);
}

/** @param {Actor} actor 판정하는 캐릭터(시트의 주인) @param {string} theme */
export function openResistDialog(actor, theme = "rulebook") {
  const sys = actor.system;
  const talent = sys.talent ?? {};
  const archs = archetypeChoices(actor);
  const a0 = archs[0] ?? { realm: 0, row: 0, ward: null };
  const archPick = archs.length > 1
    ? `<div class="r arch" hidden><span>원형</span><select name="arch">${archs.map((a, i) => `<option value="${i}">${esc(a.name)}</option>`).join("")}</select></div>`
    : archs.length ? `<div class="r arch" hidden><span>원형</span><span>${esc(a0.name)}</span></div>` : "";
  const content = `
  <form class="mglg-resist">
    <fieldset><legend>주문의 지정특기</legend>
      <div class="r"><select name="realm">${realmOptions(0)}</select><select name="row">${talentOptions(0, 0)}</select></div>
    </fieldset>
    <fieldset><legend>저항하는 쪽</legend>
      <label class="r"><input type="radio" name="kind" value="actor" checked> 이 캐릭터 (${esc(actor.name)}) — 자기 특기표 기준</label>
      <label class="r"><input type="radio" name="kind" value="archetype"> 원형 — 원형의 특기 1개 기준</label>
      ${archPick}
      <div class="r arch" hidden>
        <span>원형의 특기</span><select name="symRealm">${realmOptions(a0.realm)}</select><select name="symRow">${talentOptions(a0.realm, a0.row)}</select>
      </div>
      <div class="r arch" hidden>
        <span>[워드 n]</span><input type="number" name="ward" min="0" max="12" step="1" placeholder="없으면 비움" value="${a0.ward ?? ""}" style="width:110px">
        <span class="hint">워드 소유자 영역 = 원형의 영역 (같은 영역 주문일 때만 적용)</span>
      </div>
    </fieldset>
    <fieldset><legend>보정</legend>
      <label class="r"><input type="checkbox" name="recite"> 상대가 주구를 낭독함 (−1)</label>
      <label class="r"><input type="checkbox" name="misfortune"> 불운 (−1)</label>
      <div class="r"><span>추가 수정</span><input type="number" name="extra" step="1" value="0" style="width:80px"></div>
    </fieldset>
    <p class="mglg-resist-out"></p>
  </form>`;

  const calc = (html) => {
    const f = (n) => html.find(`[name=${n}]`);
    const kind = html.find("[name=kind]:checked").val();
    const realm = Number(f("realm").val()), row = Number(f("row").val());
    const symRealm = Number(f("symRealm").val()), symRow = Number(f("symRow").val());
    const mods = [
      { label: "낭독", value: html.find("[name=recite]").is(":checked") ? -1 : 0 },
      { label: "불운", value: html.find("[name=misfortune]").is(":checked") ? -1 : 0 },
      { label: "추가", value: Number(f("extra").val()) || 0 }
    ];
    const b = resistBasis({
      kind, realm, row,
      table: talent.table, gap: talent.gap, overflowX: !!talent.overflowX,
      symRealm, symRow,
      ward: kind === "archetype" ? f("ward").val() : null, wardRealm: kind === "archetype" ? symRealm : null
    }, talentName, mods);
    // 고른 원형 특기가 미리 채운 원형과 같으면 그 원형 이름을 쓴다
    const arch = kind === "archetype" ? archs[Number(f("arch").val()) || 0] : null;
    const archName = arch && arch.realm === symRealm && arch.row === symRow ? arch.name : null;
    return { kind, realm, row, symRealm, archName, ...b, mod: mods.reduce((s, m) => s + m.value, 0) };
  };

  const refresh = (html) => {
    const c = calc(html);
    html.find(".arch").prop("hidden", c.kind !== "archetype");
    html.find(".mglg-resist-out").html(`목표치 <b>${c.target}</b><span class="basis">${esc(c.text)}</span>`);
  };

  const dlg = new Dialog({
    title: "저항 판정",
    content,
    buttons: {
      roll: {
        icon: '<i class="fas fa-dice"></i>', label: "굴리기",
        callback: async (html) => {
          const c = calc(html);
          const who = c.kind === "archetype" ? `${actor.name} · ${c.archName ?? `원형(${realmName(c.symRealm)})`}` : null;
          return rollTalentCard(actor, {
            title: `저항 · ${talentName(c.realm, c.row)}`, target: c.target, modifier: c.mod, who, realm: String(c.realm), theme, basis: c.text
          });
        }
      },
      cancel: { label: "닫기" }
    },
    default: "roll",
    render: (html) => {
      const syncTalents = (realmSel, rowSel) => html.find(`[name=${realmSel}]`).on("change", (ev) => {
        html.find(`[name=${rowSel}]`).html(talentOptions(Number(ev.currentTarget.value), 0));
        refresh(html);
      });
      syncTalents("realm", "row"); syncTalents("symRealm", "symRow");
      html.find("[name=arch]").on("change", (ev) => {
        const a = archs[Number(ev.currentTarget.value)]; if (!a) return;
        html.find("[name=symRealm]").val(String(a.realm));
        html.find("[name=symRow]").html(talentOptions(a.realm, a.row));
        html.find("[name=ward]").val(a.ward ?? "");
        refresh(html);
      });
      html.on("change input", "input, select", () => refresh(html));
      refresh(html);
    }
  }, { width: 440, classes: ["mglg-resist-dialog", "mglg-themed", `theme-${String(theme).replace(/[^a-z-]/g, "")}`] });
  dlg.render(true);
  return dlg;
}
