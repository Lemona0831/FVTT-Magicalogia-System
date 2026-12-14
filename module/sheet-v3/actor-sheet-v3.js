import { escapeHTML } from "./escape.js";
import { spawnSlips } from "./slip.js";
import { sheetRows, attendants } from "./handout.js";
import { openSpellPicker } from "./spell-picker.js";
import { openItemPicker } from "./item-picker.js";
import { toggleTrueLook, portraitOf } from "./true-look.js";
import { autogrow, fit } from "./autogrow.js";
import { ensureFonts } from "./fonts.js";
import { postSpellCard, spellReading, wordRuleOn, wordCount, WORD_MAX } from "./spell-card.js";
import { rollTalentCard, postCastCard } from "./roll-card.js";
import { rollRandomTalent, variableRoll, scopeOptions, scopeRealms } from "./variable-roll.js";
import { loadCreeds, careerCreedText, agencyNoteText } from "./creeds.js";
import { tableOptions, rollConfigured, loadBuiltin } from "./tables.js";
import { FATE_ATTRS, BURDEN_KINDS, RELATION_MAX, FATE_MAX, fatePowers, dutyLine, replaceDutyLine, addDutyLine } from "./fate.js";
import { openResistDialog, ownedArchetypes } from "./resist.js";
import { autoSummon, summonTypeField } from "./summon-auto.js";
import { computeTargets, realmDebuff, gapsForCuriosity, stripRealmNumber, castCandidates, REALMS, ROWS } from "./talent-calc.js";

const REALM_KEYS = ["A", "B", "C", "D", "E", "F"];
const STATUS_KEYS = [
  ["seal", "MAGICALOGIA.Seal"], ["burn", "MAGICALOGIA.Burn"], ["weakness", "MAGICALOGIA.Weakness"],
  ["sickness", "MAGICALOGIA.Sickness"], ["block", "MAGICALOGIA.Block"], ["misfortune", "MAGICALOGIA.Misfortune"],
  ["death", "MAGICALOGIA.Death"], ["extinction", "MAGICALOGIA.Extinction"]
];
// 영역 문장 아이콘 (시안 SheetV3.dc.html 의 SIG)
const SIGILS = [
  "M10 2 L12.4 7.4 L18.2 7.8 L13.8 11.6 L15.2 17.4 L10 14.3 L4.8 17.4 L6.2 11.6 L1.8 7.8 L7.6 7.4 Z",
  "M5 17 C7 12 7 7 5.5 3 M10 17 C12 11 12 7 10.5 2.5 M15 17 C16.5 12 16.5 7 14.5 3",
  "M11.5 2 L5 11 L9.5 11 L8.5 18 L15 9 L10.5 9 Z",
  "M6 14.5 m-2.5 0 a2.5 2.5 0 1 0 5 0 a2.5 2.5 0 1 0 -5 0 M8.5 14.5 V4 L16 6 V9 L8.5 7",
  "M13.5 2.5 A8 8 0 1 0 17 14 A6 6 0 0 1 13.5 2.5 Z",
  "M2 10 C5 5.5 15 5.5 18 10 C15 14.5 5 14.5 2 10 Z M10 10 m-2.3 0 a2.3 2.3 0 1 0 4.6 0 a2.3 2.3 0 1 0 -4.6 0"
];
const THEME_TEXT = {
  rulebook: { eyebrow: "마도서 대전 TRPG · 캐릭터 시트", legend: "검은 띠 = 칠한 갭 · 테두리 = 습득 특기" },
  academy: { eyebrow: "마법사 등록증", legend: "하늘색 띠 = 칠한 갭 · 남색 칸 = 습득 특기" },
  summer: { eyebrow: "마기카로기아 · 캐릭터 시트", legend: "파란 띠 = 칠한 갭 · 형광펜 = 습득 특기" },
  urban: { eyebrow: "마기카로기아 · 캐릭터 시트", legend: "청록 줄 = 칠한 갭 · 청록 테두리 = 습득 특기" }
};

const num = (v, d = 0) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
/** 칸 미리 보기: 가리킨 칸까지는 채워질 모습, 그 뒤의 채워진 칸은 비워질 모습으로 옅게 보인다 */
function previewPips(el, sel, clear = false) {
  const all = [...(el.closest(".mglg-pips")?.querySelectorAll(sel) ?? [])], upto = all.indexOf(el);
  all.forEach((p, k) => {
    p.classList.toggle("pv-on", !clear && k <= upto && !p.classList.contains("on"));
    p.classList.toggle("pv-off", !clear && k > upto && p.classList.contains("on"));
  });
}

const pips = (on, total) => Array.from({ length: Math.max(0, total) }, (_, i) => ({ on: i < on, n: i + 1 }));

/** 장서를 펼친 칸에서 바로 고치는 항목. editOnly 는 고칠 수 있을 때만 보인다 */
function spellFields(item) {
  const s = item.system ?? {}, type = String(s.type ?? "");
  const types = ["소환", "주문", "장비"]; if (type && !types.includes(type)) types.push(type);
  return [
    { label: "이름", field: "name", value: item.name, editOnly: true, wide: true },
    { label: "읽는 법", field: "flags.magicalogia.reading", value: spellReading(item), editOnly: true, wide: true },
    { label: "타입", field: "system.type", value: type, isSelect: true, opts: types.map((v) => ({ v, on: v === type })) },
    { label: "분류", field: "system.class", value: s.class ?? "" },
    { label: "지정특기", field: "system.talent", value: s.talent ?? "" },
    { label: "목표", field: "system.target", value: s.target ?? "" },
    { label: "코스트", field: "system.cost", value: s.cost ?? "" },
    summonTypeField(item)   // 소환 타입이면 자동 소환할 원형 타입 (summon-auto.js)
  ].filter(Boolean);
}

/** 월드 설정(특기 이름 덮어쓰기) → 언어 파일 순서로 이름을 구한다. 기존 localTalent 헬퍼와 같은 규칙. */
/**
 * 지정특기 글(빈칸·《》 제거)이 가변인지 읽는다. 가변이 아니면 null, '가변'이면 [] (전 영역),
 * '짐승가변' '2.짐승가변' '별·짐승가변' 이면 그 영역 번호들. 영역 이름이 아닌 말이 섞여 있으면 null.
 */
export function variableRealms(want, realmNames) {
  const m = /^(.*)가변$/.exec(String(want ?? ""));
  if (!m) return null;
  const parts = m[1].split(/[·ㆍ・,，、\/&+]|또는|혹은/).map((p) => p.replace(/^\d+\.?/, "").replace(/(영역|분야)?의?$/, "")).filter(Boolean);
  const idx = [...new Set(parts.map((p) => realmNames.indexOf(p)))];
  return idx.includes(-1) ? null : idx;
}

/**
 * 가변 장서의 지정특기를 어떻게 정할지. 가변이 아니면 null.
 * { realms } = 그 영역들에서 무작위([] 는 전 영역), { ask } = 글로는 정할 수 없어 물어봐야 함
 * (own: 자기 영역인데 시트에 영역이 없음, realm: 영역이 상황에 따라 다름, pick: 무작위가 아님, none: 효과가 비어 있음).
 * 지정특기 칸에 적힌 영역이 먼저이고, 없으면 효과 글을 읽는다. ownRealm 은 캐릭터의 영역 번호(0~5, 없으면 음수).
 */
export function variablePlan(want, description, realmNames, ownRealm) {
  const written = variableRealms(want, realmNames);
  if (!written) return null;
  if (written.length) return { realms: written };
  const text = String(description ?? "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
  if (!text) return { ask: "none" };
  const RANDOM = "[^.。]{0,15}?(?:무작위|랜덤)";
  const names = realmNames.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
  const fixed = new RegExp(`[「『《]?(${names})[」』》]?\\s*(?:영역|분야)\\s*(?:에서|중)${RANDOM}`).exec(text);
  if (fixed) return { realms: [realmNames.indexOf(fixed[1])] };
  if (new RegExp(`(?:자기|자신의)\\s*(?:영역|분야)\\s*(?:에서|중)${RANDOM}`).test(text)) return ownRealm >= 0 && ownRealm < realmNames.length ? { realms: [ownRealm] } : { ask: "own" };
  if (new RegExp(`(?:영역|분야)\\s*(?:에서|중)${RANDOM}`).test(text)) return { ask: "realm" };
  if (/(?:무작위로|랜덤으로)\s*특기/.test(text)) return { realms: [] };
  return { ask: "pick" };
}

function talentLabel(key) {
  let title = "";
  try { title = game.settings.get("magicalogia", key); } catch (e) { /* 설정 미등록 */ }
  return title !== "" && title != null ? title : game.i18n.localize(key);
}

/** 다시 그릴 때 스크롤 위치를 보존할 틀 (시트 전체 요소를 훑지 않는다) */
const SCROLLERS = ".window-content, .mglg-body, .editor-content, .prosemirror, textarea";

function caretToEnd(el) {
  const sel = window.getSelection(); if (!sel) return;
  const r = document.createRange(); r.selectNodeContents(el); r.collapse(false);
  sel.removeAllRanges(); sel.addRange(r);
}

export function resolveTheme() {
  let t = "inherit";
  try { t = game.settings.get("magicalogia", "v3Theme"); } catch (e) { /* 미등록 */ }
  if (t === "inherit" || !THEME_TEXT[t]) {
    try { t = game.settings.get("magicalogia", "v3DefaultTheme"); } catch (e) { t = "rulebook"; }
  }
  return THEME_TEXT[t] ? t : "rulebook";
}

/**
 * 마기카로기아 캐릭터 시트 v3 (기본 캐릭터 시트).
 * 루트 클래스는 `mglg-sheet` 만 쓰고 기존 CSS 가 걸리는 `magicalogia` 클래스는 쓰지 않는다.
 */
export class MagicalogiaActorSheetV3 extends ActorSheet {


  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      classes: ["mglg-sheet", "sheet", "actor"],
      template: "systems/magicalogia/templates/sheet-v3/character-sheet-v3.html",
      width: 940,
      height: 900,
      resizable: true,
      scrollY: [".mglg-body"],   // 다시 그려도 스크롤 위치 유지
      tabs: [{ navSelector: ".mglg-tabs", contentSelector: ".mglg-body", initial: "sheet" }]
    });
  }

  /** 다시 그리기 전후로 스크롤 위치를 보존한다. 어느 요소가 스크롤되는지 가정하지 않고 찾는다. */
  async _render(force = false, options = {}) {
    const root = this.element?.[0];
    const saved = [];
    if (root) {
      const els = [root, ...root.querySelectorAll(SCROLLERS)];
      els.forEach((el, i) => {
        if (el.scrollTop > 0 || el.scrollLeft > 0) saved.push({ i, top: el.scrollTop, left: el.scrollLeft, tag: el.tagName, cls: el.className });
      });
    }
    // 장서 칸을 고치는 중에 시트가 다시 그려져도 (다음 칸으로 넘어가며 앞 칸이 저장될 때 등) 입력 중이던 칸과 글자를 잃지 않게 한다
    const a = root ? document.activeElement : null;
    const typing = a?.dataset?.field && root.contains(a) ? { id: a.closest("[data-item-id]")?.dataset.itemId, field: a.dataset.field, isDiv: a.tagName === "DIV", value: a.tagName === "DIV" ? a.innerHTML : a.value, start: a.selectionStart, end: a.selectionEnd } : null;
    await super._render(force, options);
    const nroot = this.element?.[0];
    if (nroot && typing) {
      const el = [...nroot.querySelectorAll(`[data-item-id="${typing.id}"] [data-field]`)].find((e) => e.dataset.field === typing.field);
      if (el) {
        el.focus();
        if (typing.isDiv) { el.innerHTML = typing.value; caretToEnd(el); }
        else { el.value = typing.value; try { el.setSelectionRange(typing.start, typing.end); } catch (e) { /* select 등 */ } if (el.tagName === "TEXTAREA") fit(el); }
      }
    }
    if (!nroot || !saved.length) return;
    const els = [nroot, ...nroot.querySelectorAll(SCROLLERS)];
    for (const s of saved) {
      // 같은 위치의 같은 요소를 우선, 없으면 태그·클래스가 같은 첫 요소
      let el = els[s.i];
      if (!el || el.tagName !== s.tag || el.className !== s.cls) el = els.find((e) => e.tagName === s.tag && e.className === s.cls);
      if (el) { el.scrollTop = s.top; el.scrollLeft = s.left; }
    }
  }

  /** 메모 편집기(TinyMCE)는 iframe 이라 시트 CSS 가 닿지 않는다 → 어두운 테마에서는 글자색을 직접 넘긴다 */
  activateEditor(name, options = {}, initialContent = "") {
    if (resolveTheme() === "urban") options.content_style = `${CONFIG.TinyMCE?.content_style ?? ""} body { color: #E8ECF2 !important; background: #11151C; } a { color: #3EE6C8; }`;
    return super.activateEditor(name, options, initialContent);
  }

  /** 라이브 actor.system 을 건드리지 않고 복사본으로 화면용 데이터를 만든다. */
  /** GM 이 시트를 열 때: 이 캐릭터의 플레이어(없으면 모든 플레이어)가 보는 것만 보여 준다. 플레이어 본인은 undefined */
  _hoViewers() {
    if (!game.user.isGM) return undefined;
    const ps = game.users.filter((u) => !u.isGM);
    const own = ps.filter((u) => this.actor.testUserPermission(u, "OWNER"));
    if (own.length) return own;
    return attendants().includes(this.actor.id) ? [] : ps; // 입회 NPC 는 플레이어 시야가 아니라 자기에게 공개된 것만
  }

  async getData(options) {
    const context = await super.getData(options);
    const sys = foundry.utils.deepClone(this.actor.system);
    const talent = sys.talent ?? {};
    const table = talent.table ?? [];
    const gap = talent.gap ?? {};
    const overflowX = !!talent.overflowX;
    const curiosity = Number(talent.curiosity) || 0;      // 0 = 없음, 1..6 = 별..어둠
    const own = curiosity - 1;                            // 열 인덱스, 없으면 -1
    const theme = resolveTheme();

    // 저장된 num 을 쓰지 않고 직접 계산 (기존 _preUpdate 재계산이 도는지 불확실하므로)
    const targets = computeTargets(table, gap, overflowX);
    const debuff = realmDebuff(table);
    const gapOn = (i) => !!(gap[i] ?? gap[String(i)]);

    const realms = REALM_KEYS.map((k, i) => ({
      index: i, curiosity: i + 1, name: stripRealmNumber(talentLabel(`MAGICALOGIA.${k}1`)), sigil: SIGILS[i],
      own: i === own, debuff: debuff[i], gapBefore: gapOn(i)
    }));

    const rows = [];
    for (let r = 0; r < ROWS; r++) {
      const cells = [];
      for (let i = 0; i < REALMS; i++) {
        const c = table[i]?.[r] ?? {};
        cells.push({
          realm: i, row: r, gapBefore: gapOn(i),
          title: talentLabel(`MAGICALOGIA.${REALM_KEYS[i]}${r + 2}`),
          state: !!c.state, misfortune: !!c.misfortune, target: targets[i][r], debuff: debuff[i]
        });
      }
      rows.push({ number: r + 2, cells });
    }

    const items = Array.from(this.actor.items);
    const byType = (t) => items.filter((i) => i.type === t).sort((a, b) => (a.sort || 0) - (b.sort || 0));
    const mana = { value: num(sys.mana?.value), max: num(sys.mana?.max), tmp: num(sys.tmp_mana?.value) };
    const spiritMis = !!talent.spirit_talent?.misfortune;

    const creeds = await loadCreeds();
    context.v3 = {
      editable: this.isEditable,
      isGM: game.user.isGM,
      theme,
      isSummer: theme === "summer",
      themes: [["rulebook", "룰북 편집"], ["academy", "학원 도시"], ["summer", "여름 청춘"], ["urban", "어반 판타지"]]
        .map(([value, label]) => ({ value, label, selected: value === theme })),
      themeText: THEME_TEXT[theme],
      hideTargets: this.hidesNumbers && !game.user.isGM, // 에너미 시트를 플레이어가 볼 때는 특기 목표치 숫자를 숨긴다
      varScopes: scopeOptions().map((o) => ({ ...o, sel: o.value === (this._varScope ?? "") })),
      showSoul: true, showTrueLook: true, showAnchor: true, // 에너미 시트가 종류에 따라 끈다
      hero: {
        img: portraitOf(this.actor).img, imgEdit: portraitOf(this.actor).edit, imgTitle: portraitOf(this.actor).title, trueLook: portraitOf(this.actor).trueLook, tmpName: this.actor.name,
        magicName: sys.details?.magic_name ?? "", identify: sys.details?.identify ?? "",
        career: sys.details?.career ?? "", agency: sys.details?.agency ?? "",
        realmName: own >= 0 ? realms[own].name : "",
        grade: sys.details?.grade ?? "", gradeNumber: (String(sys.details?.grade ?? "").match(/\d+/) ?? [""])[0],
        exp: sys.details?.exp ?? "", expAbstruct: sys.details?.exp_abstruct ?? "",
        attack: sys.details?.attack, defence: sys.details?.defence, rootForce: sys.details?.root_force,
        mana, manaPips: pips(mana.value, mana.max)
      },
      statuses: STATUS_KEYS.map(([key, label]) => ({ key, label: game.i18n.localize(label), on: !!sys.status?.[key] })),
      talent: {
        realms, rows, overflowX, curiosity,
        spirit: { name: talent.spirit_talent?.name ?? "", misfortune: spiritMis, target: spiritMis ? 12 : 6 }
      },
      wordRule: wordRuleOn(), wordCount: wordCount(this.actor), wordMax: WORD_MAX,
      abilities: await Promise.all(byType("ability").map(async (i) => {
        const charge = num(i.system.charge);
        const desc = await TextEditor.enrichHTML(i.system.description ?? "", { async: true, secrets: this.actor.isOwner, relativeTo: i });
        return { id: i.id, name: i.name, reading: spellReading(i), system: i.system, charge, hasCharge: true, pips: pips(charge, Math.max(5, charge)), wordUsed: !!i.system.word_check, desc, fields: spellFields(i), open: !!this._spellOpen?.has(i.id) };
      })),
      relationMax: RELATION_MAX, relationCount: byType("bond").length + byType("item").length,
      relations: [
        ...(await Promise.all(byType("bond").map(async (i) => {
          const burden = String(i.getFlag("magicalogia", "burden") ?? ""), attr = String(i.system.attribute ?? "");
          return {
            id: i.id, kind: burden || "앵커", name: i.name, system: i.system, isBond: !burden, isBurden: !!burden,
            pips: pips(Math.min(num(i.system.destiny), FATE_MAX), FATE_MAX), used: !!i.system.check,
            wish: i.getFlag("magicalogia", "wish") ?? "", dutyLinked: !!i.getFlag("magicalogia", "dutyLine"),
            desc: await TextEditor.enrichHTML(i.system.description ?? "", { async: true, secrets: this.actor.isOwner, relativeTo: i }),
            open: !!this._relOpen?.has(i.id),
            attrOpts: [...FATE_ATTRS, ...(attr && !FATE_ATTRS.includes(attr) ? [attr] : [])].map((v) => ({ v, on: v === attr })),
            burdenOpts: [{ v: "", l: "앵커", on: !burden }, ...[...BURDEN_KINDS, ...(burden && !BURDEN_KINDS.includes(burden) ? [burden] : [])].map((v) => ({ v, l: v, on: v === burden }))]
          };
        }))),
        ...byType("item").map((i) => ({ id: i.id, kind: "아이템", name: i.name, system: i.system, isItem: true, qty: num(i.system.quantity, 1) }))
      ],
      ...(await (async () => { const g = await sheetRows(this._hoSel instanceof Set ? this._hoSel : (this._hoSel = new Set()), this._hoViewers(), this.actor.id); return { hoGroups: g.filter((x) => x.kind === "ho"), infoGroups: g.filter((x) => x.kind === "info"), enemyGroups: g.filter((x) => x.kind === "enemy") }; })()),
      tables: await tableOptions(),
      merits: ["의무", "승리", "생존", "신조", "롤플레이", "심금", "사명", "희생", "기타"].map((label, k) => ({
        label, key: ["duty", "victory", "survival", "creed", "roleplay", "heartstring", "mission", "sacrifice", "other"][k],
        on: !!this.actor.getFlag("magicalogia", `sheetV3.merits.${["duty", "victory", "survival", "creed", "roleplay", "heartstring", "mission", "sacrifice", "other"][k]}`)
      })),
      flags: {
        // 직접 적은 내용이 없으면 경력·기관 칸을 보고 채워서 보여 준다 (저장은 칸을 직접 고칠 때만)
        careerCreed: this.actor.getFlag("magicalogia", "sheetV3.careerCreed") || careerCreedText(creeds, sys.details?.career),
        agencyNote: this.actor.getFlag("magicalogia", "sheetV3.agencyNote") || agencyNoteText(creeds, sys.details?.agency),
        race: this.actor.getFlag("magicalogia", "sheetV3.race") ?? "",
        rank: this.actor.getFlag("magicalogia", "sheetV3.rank") ?? "",
        raceCreed: this.actor.getFlag("magicalogia", "sheetV3.raceCreed") ?? ""
      },
      trueLook: sys.true_look ?? {}
    };
    context.system = sys;
    context.enrichedBiography = await TextEditor.enrichHTML(sys.details?.biography ?? "", { async: true });
    return context;
  }

  /* -------------------------------------------- */

  activateListeners(html) {
    ensureFonts();
    super.activateListeners(html);
    autogrow(html[0]);   // 긴 글 칸을 글 길이에 맞춰 늘린다
    // 현재 마력 칸의 폭을 숫자 글자 수에 맞춘다 (평소 모양이 예전의 굵은 숫자와 같게, 입력해도 자리가 움직이지 않게)
    const fitNum = (el) => { el.style.width = `${Math.max(1, String(el.value).length)}ch`; };
    html.find("input.mglg-mana-val").each((i, el) => fitNum(el)).on("input", (ev) => fitNum(ev.currentTarget));
    // 마력·최대 마력·일시적 마력 숫자 칸: Enter 로 저장, Esc 로 원래 값으로 되돌리기
    html.find("input.mglg-mana-val, input.mglg-mana-max, input.mglg-mid").on("keydown", (ev) => {
      const el = ev.currentTarget;
      if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); el.value = el.defaultValue; if (el.classList.contains("mglg-mana-val")) fitNum(el); el.blur(); }
      else if (ev.key === "Enter") { ev.preventDefault(); el.blur(); }
    });
    // 읽기만 가능한 동작
    html.find(".mglg-theme-select").on("change", (ev) => game.settings.set("magicalogia", "v3Theme", ev.currentTarget.value));
    html.find(".mglg-item-edit").on("click", (ev) => this.actor.items.get(ev.currentTarget.dataset.itemId)?.sheet.render(true));
    // 장서 이름 칸을 누르면 그 자리에서 효과를 펼친다 (여러 개 열어도 되고, 시트가 다시 그려져도 유지)
    html.find(".mglg-spell-main").on("click", (ev) => {
      const row = ev.currentTarget.closest(".mglg-spell"), id = row.dataset.itemId;
      const open = row.classList.toggle("open");
      (this._spellOpen ??= new Set())[open ? "add" : "delete"](id);
      row.querySelector(".mglg-spell-toggle")?.setAttribute("aria-expanded", String(open));
    });
    html.find(".mglg-rel-toggle").on("click", (ev) => {
      const row = ev.currentTarget.closest(".mglg-rel"), open = row.classList.toggle("open");
      (this._relOpen ??= new Set())[open ? "add" : "delete"](row.dataset.itemId);
      ev.currentTarget.setAttribute("aria-expanded", String(open));
    });
    html.find(".mglg-echo").on("click", (ev) => { const it = this.actor.items.get(ev.currentTarget.dataset.itemId); return it?.type === "ability" ? postSpellCard(this.actor, it, null) : this.actor._echoItemDescription(ev.currentTarget.dataset.itemId); });

    if (!this.isEditable) return;

    html.find(".mglg-cell").on("click", this._onRollCell.bind(this));
    html.find(".mglg-spirit-roll").on("click", this._onRollSpirit.bind(this));
    html.find(".mglg-var-scope").on("change", (ev) => { this._varScope = ev.currentTarget.value; });
    html.find(".mglg-var-roll").on("click", (ev) => {
      ev.preventDefault();
      const v = html.find(".mglg-var-scope").val() ?? ""; this._varScope = v;
      return variableRoll(this.actor, scopeRealms(v), { ask: ev.ctrlKey || game.settings.get("magicalogia", "rollAddon"), secret: ev.altKey, theme: resolveTheme() });
    });
    html.find(".mglg-resist").on("click", (ev) => { ev.preventDefault(); openResistDialog(this.actor, resolveTheme()); });
    html.find(".mglg-cell").on("contextmenu", this._onToggleMisfortune.bind(this));
    html.find(".mglg-acquire").on("change", this._onToggleAcquire.bind(this));
    html.find(".mglg-gap").on("click", this._onToggleGap.bind(this));
    html.find(".mglg-realm-pick").on("click", this._onPickRealm.bind(this));
    html.find(".mglg-status").on("click", this._onToggleStatus.bind(this));
    html.find(".mglg-step").on("click", this._onStep.bind(this));
    html.find(".mglg-charge").on("click", this._onCharge.bind(this));
    // 충전 칸: 누르면 그 칸까지, 맨 끝 칸을 다시 누르면 하나 줄인다. 마우스를 올리거나 포커스하면 그 칸까지 미리 보여 준다
    html.find(".mglg-charge-pip").on("click", this._onChargePip.bind(this))
      .on("keydown", (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); this._onChargePip(ev); } })
      .on("mouseenter focus", (ev) => previewPips(ev.currentTarget, ".mglg-charge-pip"))
      .on("mouseleave blur", (ev) => previewPips(ev.currentTarget, ".mglg-charge-pip", true));
    html.find(".mglg-mana-roll").on("click", this._onRollMana.bind(this));
    html.find(".mglg-fate-pip").on("click", this._onFatePip.bind(this));
    html.find(".mglg-fate-pip").on("keydown", (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); this._onFatePip(ev); } });
    html.find(".mglg-attr-roll").on("click", this._onAttrRoll.bind(this));
    html.find(".mglg-wish-roll").on("click", this._onWishRoll.bind(this));
    html.find(".mglg-fate-use").on("click", this._onFateUse.bind(this));
    html.find(".mglg-fate-clear").on("click", (ev) => this.actor.items.get(ev.currentTarget.dataset.itemId)?.update({ "system.check": false }));
    html.find(".mglg-wish-done").on("click", this._onWishDone.bind(this));
    html.find(".mglg-wish-giveup").on("click", this._onWishGiveUp.bind(this));
    html.find(".mglg-grade-step").on("click", this._onGradeStep.bind(this));
    html.find(".mglg-mana-pip").on("click", this._onManaPip.bind(this));
    html.find(".mglg-mana-pip").on("keydown", (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); this._onManaPip(ev); } });
    html.find(".mglg-ho-open").on("click", (ev) => game.magicalogia?.openSession?.(ev.currentTarget.dataset.tab || "handout"));
    html.find(".mglg-img-zoom").on("click", (ev) => {
      ev.preventDefault(); ev.stopPropagation();
      new ImagePopout(this.actor.img, { title: this.actor.name, shareable: game.user.isGM, uuid: this.actor.uuid }).render(true);
    });
    html.find(".mglg-ho-pick").on("click", (ev) => { const id = ev.currentTarget.dataset.id; const s = (this._hoSel instanceof Set ? this._hoSel : (this._hoSel = new Set())); if (!s.delete(id)) s.add(id); this.render(); });
    html.find(".mglg-slip").on("click", (ev) => {
      spawnSlips([{ actorId: this.actor.id, itemId: ev.currentTarget.dataset.itemId }]);
    });
    html.find(".mglg-spell-roll").on("click", (ev) => this._onRollSpell(ev));
    // 펼친 장서 칸에서 바로 고치기: 칸을 벗어나면 저장
    const spellFieldEls = html.find(".mglg-spell-detail [data-field], .mglg-rel-detail [data-field]");
    spellFieldEls.filter("select").on("change", (ev) => this._saveSpellField(ev.currentTarget));
    spellFieldEls.not("select").on("blur", (ev) => this._saveSpellField(ev.currentTarget));
    spellFieldEls.filter("input").on("keydown", (ev) => { if (ev.key === "Enter") { ev.preventDefault(); ev.currentTarget.blur(); } });
    const spellDesc = spellFieldEls.filter("div");
    spellDesc.on("mousedown", (ev) => { if (ev.target.closest("a")) ev.preventDefault(); }); // 본문 속 링크는 수정이 아니라 열기
    spellDesc.on("focus", (ev) => this._beginDescEdit(ev.currentTarget));
    spellDesc.on("paste", (ev) => { ev.preventDefault(); document.execCommand("insertText", false, ev.originalEvent.clipboardData.getData("text/plain")); });
    html.find(".mglg-spell-pick").on("click", () => openSpellPicker(this.actor, resolveTheme()));
    html.find(".mglg-item-pick").on("click", () => openItemPicker(this.actor, resolveTheme()));
    html.find(".mglg-slip-all").on("click", () => spawnSlips(this.actor.items.filter((i) => i.type === "ability").map((i) => ({ actorId: this.actor.id, itemId: i.id }))));
    html.find(".mglg-word").on("click", this._onWord.bind(this));
    html.find(".mglg-item-create").on("click", this._onItemCreate.bind(this));
    html.find(".mglg-item-delete").on("click", this._onItemDelete.bind(this));
    html.find(".mglg-flag").on("change", (ev) => this.actor.setFlag("magicalogia", `sheetV3.${ev.currentTarget.dataset.flag}`, ev.currentTarget.type === "checkbox" ? ev.currentTarget.checked : ev.currentTarget.value));
    html.find(".mglg-table-roll").on("click", this._onRollTable.bind(this));
    html.find(".mglg-dice-roll").on("click", this._onRollDice.bind(this));
    html.find(".mglg-true-look").on("click", () => toggleTrueLook(this.actor));
    // 진정한 모습인 동안 초상화는 진정한 모습 그림을 고친다. data-edit 를 쓰면 같은 필드의 작은 그림(.mglg-tl-img)과 폼 값이 겹치므로 직접 저장한다
    html.find(".mglg-portrait[data-tl-edit]").css("cursor", "pointer").on("click", () => new FilePicker({
      current: this.actor.system.true_look?.img ?? "", type: "image",
      callback: (path) => this.actor.update({ "system.true_look.img": path }),
      top: this.position.top + 40, left: this.position.left + 10
    }).browse());
  }

  /* -------------------------------------------- */
  /* 판정: v3 채팅 카드 (roll-card.js). Ctrl=보정 입력, Alt=비밀 굴림 */

  async _onRollCell(ev) {
    if (ev.target.closest(".mglg-acquire")) return;
    ev.preventDefault();
    const d = ev.currentTarget.dataset;
    const ask = ev.ctrlKey || game.settings.get("magicalogia", "rollAddon");
    return rollTalentCard(this.actor, { title: d.title, target: Number(d.target), ask, secret: ev.altKey, debuff: d.debuff === "true", realm: d.realm ?? "", theme: resolveTheme() });
  }

  /** 효과 본문 수정 시작: 화면용(링크가 풀린) HTML 대신 저장된 원문을 고치게 한다 */
  _beginDescEdit(el) {
    if (el._editing) return;
    el._editing = true;
    const item = this.actor.items.get(el.closest("[data-item-id]")?.dataset.itemId);
    const t = document.createElement("div"); t.innerHTML = item?.system.description ?? "";
    el._shown = el.innerHTML; el._raw = t.innerHTML;
    if (el.innerHTML !== el._raw) { el.innerHTML = el._raw; caretToEnd(el); } // 같으면 그대로 두어 누른 위치의 커서를 지킨다
    try { document.execCommand("defaultParagraphSeparator", false, "p"); } catch (e) { /* 미지원 */ }
  }

  /** 펼친 장서 칸의 값 저장. 바뀐 게 없으면 아무것도 하지 않는다 */
  async _saveSpellField(el) {
    const item = this.actor.items.get(el.closest("[data-item-id]")?.dataset.itemId); if (!item) return;
    const field = el.dataset.field;
    if (el.tagName === "DIV") {
      el._editing = false;
      const v = !el.textContent.trim() && !el.querySelector("img") ? "" : el.innerHTML;
      if (v === (el._raw ?? "")) { if (el._shown != null) el.innerHTML = el._shown; return; }
      return item.update({ [field]: v });
    }
    const cur = String(foundry.utils.getProperty(item, field) ?? "");
    if (el.value === cur) return;
    if (field === "name" && !el.value.trim()) { el.value = cur; return; } // 이름은 비울 수 없다
    await item.update({ [field]: el.value });
    if (item.type === "bond" && (field === "name" || field === "flags.magicalogia.wish")) return this._syncDuty(item);
  }

  get gradeLabel() { return "계제"; }
  get gradeMax() { return 7; }

  /** 수치를 플레이어에게 숨기는가 (에너미 시트는 true) */
  get hidesNumbers() { return false; }

  /** 이 시트의 주인이 마소를 쓰는가 (에너미 시트는 false) */
  get usesMana() { return true; }

  /**
   * 코스트 확인만 한다 (X 같은 코스트는 값을 묻는다). 아직 아무것도 소비하지 않는다.
   * 쓸 수 없거나 취소했으면 false, 아니면 실제로 소비하는 함수(성공하면 true)를 돌려준다.
   * @param {number} [bonus] 소비하기 전에 이 마법에 더 충전될 수 있는 마소 (주구 낭독 '마소 1점')
   */
  async _prepareCost(item, { bonus = 0 } = {}) {
    const costRaw = String(item.system.cost ?? "").trim(), isGear = String(item.system.type ?? "").trim() === "장비";
    let need = !costRaw || /없음|^[-—]$/.test(costRaw) ? 0 : (costRaw.match(/(\d+)/) ? Number(costRaw.match(/(\d+)/)[1]) : null);
    if (need === null) { // 코스트가 X 처럼 수치가 정해지지 않은 마법: 이번에 낼 양을 묻는다
      need = await Dialog.prompt({ title: `${item.name} — 코스트`, rejectClose: false, label: "확인",
        content: `<form><p>코스트가 '${escapeHTML(costRaw)}'입니다. 이번에 소비할 마소 수를 입력하세요.</p><div class="form-group"><input type="number" name="n" value="1" min="0"></div></form>`,
        callback: (h) => Math.max(0, Number(h.find("[name=n]").val()) || 0) });
      if (need == null) return false;
    }
    const short = (have) => {
      if (need <= have) return false;
      ui.notifications.warn(`'${escapeHTML(item.name)}' 은(는) 충전된 마소가 부족합니다 (필요 ${need}, 충전 ${num(item.system.charge)}).`);
      return true;
    };
    if (short(num(item.system.charge) + bonus)) return false;
    return async () => {
      const have = num(item.system.charge); // 고르는 사이에 바뀌었을 수 있으니 다시 확인한다
      if (short(have)) return false;
      let costNote = "";
      if (need > 0 && !isGear) { await item.update({ "system.charge": have - need }); costNote = `코스트 ${need} 소비 (충전 ${have} → ${have - need})`; }
      else if (need > 0) costNote = `장비: 충전 ${have}/${need} — 소비 없음`;
      if (costNote) await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor: this.actor }), content: `<b>${escapeHTML(item.name)}</b> · ${escapeHTML(costNote)}` });
      return true;
    };
  }

  /** 코스트 확인·소비를 한 번에. 마법을 쓸 수 없거나 취소했으면 false */
  async _payCost(item) {
    const pay = await this._prepareCost(item);
    return pay ? pay() : false;
  }

  /** 장서(마법) 판정: 지정특기가 내 특기표에 있으면 그 칸의 목표치로 굴리고, '가변/습득' 처럼 정해지지 않았으면 특기를 고르게 한다. 지정특기가 '없음'이면 설명만 채팅에 올린다 */
  async _onRollSpell(ev) {
    ev.preventDefault(); ev.stopPropagation();
    const item = this.actor.items.get(ev.currentTarget.dataset.itemId); if (!item) return;
    const cells = [...this.element.find(".mglg-cell")].map((c) => ({ ...c.dataset })); // 창을 기다리는 사이 시트가 닫혀도 쓸 수 있게 먼저 읽어 둔다
    // 고르는 단계: 주구 낭독 효과 → 코스트(X 면 값) → 지정특기 → 보정값. 이 사이에 창을 닫으면 아무것도 바뀌지 않는다.
    // 룰북(주구 규칙, 선택): 소환·주문은 사용 선언 때 주구를 낭독하면 낭독 효과 하나를 쓸 수 있다. 같은 마법은 한 세션에 한 번, 낭독 효과는 한 세션에 최대 3회.
    let recite = null, wordMod = 0, wordNote = "";
    const type0 = String(item.system.type ?? "").trim();
    if (wordRuleOn() && String(item.system.word ?? "").trim() && type0 !== "장비" && !item.system.word_check && wordCount(this.actor) < WORD_MAX) {
      recite = await this._pickRecite(item);
      if (recite?.pick === "judge") wordMod = 1;
      if (recite?.pick === "resist") wordNote = "주구 낭독: 이 주문에 대한 저항 판정에 −1";
    }
    // 룰북(마법 사용 순서): 사용 선언 → 목표 → 코스트 소비 → 지정특기 판정 → 저항 → 효과. 코스트는 판정 전에 내고, 판정에 실패해도 돌려받지 못한다.
    // 소환·주문은 충전한 마소를 코스트만큼 소비하고, 장비는 충전만 되어 있으면 되고 소비하지 않는다.
    const pay = await this._prepareCost(item, { bonus: recite?.pick === "mana" ? 1 : 0 });
    if (!pay) return;
    // 확정 단계 (판정 직전에 한 번만): 주구 낭독을 기록하고 코스트를 소비한다
    let committed = null;
    const commit = () => (committed ??= (async () => {
      if (recite) await this._commitRecite(item, recite);
      return pay();
    })());
    const raw = String(item.system.talent ?? "").trim(), want = raw.replace(/[《》\s]/g, "");
    const ask = ev.ctrlKey || game.settings.get("magicalogia", "rollAddon");
    if (!want || want === "없음") {
      if ((await commit()) === false) return;
      return postSpellCard(this.actor, item, null, wordNote);
    }
    let cell = cells.find((c) => c.title === want);
    // 가변 = 무작위: 분야 1D6, 특기 번호 2D6. '짐승 가변'처럼 영역이 붙으면 그 영역 안에서 2D6 만 굴리고,
    // '별·짐승 가변'처럼 여럿이면 적힌 영역 중 하나를 먼저 주사위로 정한다. 영역 이름으로 읽히지 않는 말이 붙어 있으면 아래의 고르는 창으로 넘어간다
    const realmNames = REALM_KEYS.map((k) => stripRealmNumber(talentLabel(`MAGICALOGIA.${k}1`)).replace(/\s/g, ""));
    // 지정특기에 영역을 적지 않고 '가변'만 적어도, 효과 글("「짐승」 영역에서 무작위로…", "자신의 영역에서 무작위로…")을 읽어 영역을 정한다.
    // 글로 정할 수 없으면(목표의 상징이 지정특기가 되는 마법, 단장·상흔의 영역, 효과가 비어 있음) 어떻게 정할지 묻는다. 묻는 창을 닫으면 아무것도 바뀌지 않는다
    const plan = cell ? null : variablePlan(want, item.system.description, realmNames, num(this.actor.system.talent?.curiosity) - 1);
    let realms = plan?.realms ?? null;
    if (plan?.ask) {
      const why = { own: "효과는 '자신의 영역'에서 정하라고 하는데, 시트에 영역이 정해져 있지 않습니다.", realm: "효과에 적힌 영역을 자동으로 알 수 없습니다 (단장·상흔 등의 영역).", pick: "효과에 무작위로 정한다는 말이 없습니다. 목표의 상징처럼 정해진 특기라면 직접 고르세요.", none: "효과가 비어 있어 어느 범위에서 정할지 알 수 없습니다." }[plan.ask];
      const first = plan.ask === "pick" ? "pick" : plan.ask === "none" ? "all" : "0";
      const opt = (v, t) => `<option value="${v}"${v === first ? " selected" : ""}>${escapeHTML(t)}</option>`;
      const how = await Dialog.prompt({
        title: `${item.name} — 가변`, rejectClose: false, label: "정하기",
        content: `<form><p>${escapeHTML(why)}</p><div class="form-group"><label>지정특기 정하는 법</label><select name="how">${opt("pick", "특기를 직접 고른다")}${realmNames.map((n, i) => opt(String(i), `${n} 영역에서 무작위 (2D6)`)).join("")}${opt("all", "전 영역에서 무작위 (분야 1D6 + 2D6)")}</select></div></form>`,
        callback: (h) => String(h.find("[name=how]").val() ?? "")
      });
      if (!how) return;
      realms = how === "pick" ? null : how === "all" ? [] : [Number(how)];
    }
    if (realms) {
      if ((await commit()) === false) return; // 무작위로 정한 특기가 채팅에 남으므로 이때 확정한다
      const got = await rollRandomTalent(this.actor, realms, { cells, label: item.name });   // 직접 가변 판정과 같은 규칙 (variable-roll.js)
      cell = got?.cell;
      if (cell) {
        const { scope } = got;
        return postSpellCard(this.actor, item, { title: `${item.name} · ${cell.title}`, target: cell.target, realm: cell.realm, debuff: cell.debuff === "true", label: `《${cell.title}》로 판정하기`, modifier: wordMod, note: `지정특기 ${scope} → 무작위로 《${cell.title}》이(가) 정해졌습니다.${wordNote ? ` · ${wordNote}` : ""}` });
      }
    }
    if (!cell) {
      const opts = cells.map((c) => `<option value="${escapeHTML(c.title)}">${escapeHTML(c.title)} (${escapeHTML(stripRealmNumber(talentLabel(`MAGICALOGIA.${REALM_KEYS[Number(c.realm)]}1`)))} · 목표 ${escapeHTML(c.target)})</option>`).join("");
      const pick = await Dialog.prompt({
        title: `${item.name} — 지정특기`, rejectClose: false, label: "판정",
        content: `<form><p>지정특기가 '${escapeHTML(raw || "미정")}'입니다. 사용할 특기를 고르세요.</p><div class="form-group"><select name="t">${opts}</select></div></form>`,
        callback: (h) => String(h.find("[name=t]").val() ?? "")
      });
      cell = cells.find((c) => c.title === pick); if (!cell) return;
    }
    // 【캐스트】(룰북): 소환·주문 타입이고 지정특기가 사역 중인 【캐스트】 원형의 영역이면 판정에 자동 성공할 수 있다 (드라마 장면에서도)
    const casters = castCandidates(type0, Number(cell.realm), ownedArchetypes(this.actor));
    if (casters.length) {
      const how = await this._pickCast(item, cell, casters);
      if (how === null) return;
      if (how !== "roll") {
        const a = casters[Number(how)] ?? casters[0];
        if ((await commit()) === false) return;
        const realmName = stripRealmNumber(talentLabel(`MAGICALOGIA.${REALM_KEYS[Number(cell.realm)]}1`));
        await postCastCard(this.actor, {
          title: `${item.name} · ${cell.title}`, realm: cell.realm ?? "", theme: resolveTheme(), who: `${this.actor.name} · ${a.name}`,
          basis: `「${a.name}」의 【캐스트】 · 《${cell.title}》는 ${realmName} 영역 → 판정 자동 성공 (마소·펌블·스페셜 없음)`
        });
        const card = await postSpellCard(this.actor, item, null, wordNote);
        await autoSummon(this.actor, item, "cast", cell.title);   // 소환 마법이면 원형을 부른다
        return card;
      }
    }
    // 보정값 창까지 닫지 않고 넘어오면 굴리기 직전에 확정한다. 취소했거나 마소가 모자라면 굴리지도, 카드를 올리지도 않는다
    const msg = await rollTalentCard(this.actor, { title: `${item.name} · ${cell.title}`, target: Number(cell.target), ask: ask && !wordMod, modifier: wordMod || null, secret: ev.altKey, debuff: cell.debuff === "true", realm: cell.realm ?? "", theme: resolveTheme(), beforeRoll: commit });
    if (!msg) return;
    const card = await postSpellCard(this.actor, item, null, wordNote); // 굴린 뒤 마법의 정보(타입·지정특기·목표·코스트)와 효과를 채팅에 올린다
    await autoSummon(this.actor, item, msg.getFlag("magicalogia", "v3Roll")?.outcome, cell.title);   // 소환 마법이 성공하면 원형을 부른다
    return card;
  }

  /** 【캐스트】 쓸지 묻기: 원형 번호(문자열) | "roll"(그냥 굴린다) | null(닫음) */
  async _pickCast(item, cell, casters) {
    const opts = casters.map((a, i) => `<label class="r"><input type="radio" name="how" value="${i}"${i === 0 ? " checked" : ""}> 「${escapeHTML(a.name)}」의 【캐스트】로 자동 성공</label>`).join("");
    return Dialog.prompt({
      title: `${item.name} — 【캐스트】`, rejectClose: false, label: "확인",
      content: `<form class="mglg-resist"><p>지정특기 《${escapeHTML(cell.title)}》가 사역 중인 원형의 영역에 있어 【캐스트】로 판정에 자동 성공할 수 있습니다. 주사위를 굴리지 않으므로 마소·펌블·스페셜은 생기지 않습니다.</p>${opts}<label class="r"><input type="radio" name="how" value="roll"> 그냥 주사위를 굴린다 (목표 ${escapeHTML(cell.target)})</label></form>`,
      callback: (h) => String(h.find("[name=how]:checked").val() ?? "roll")
    });
  }

  /** 혼의 특기 (룰북 5.06): 주사위를 굴리기 전에 마력 1 감소. 일시적 마력이 있으면 그쪽부터 줄어든다 (1.10.01) */
  async _paySoulCost() {
    const tmp = num(this.actor.system.tmp_mana?.value), mana = num(this.actor.system.mana?.value);
    if (tmp > 0) { await this.actor.update({ "system.tmp_mana.value": tmp - 1 }); return true; }
    if (mana > 0) { await this.actor.update({ "system.mana.value": mana - 1 }); return true; }
    ui.notifications.warn("혼의 특기를 쓸 마력이 없습니다.");
    return false;
  }

  async _onRollSpirit(ev) {
    ev.preventDefault();
    const sp = this.actor.system.talent?.spirit_talent ?? {};
    const ask = ev.ctrlKey || game.settings.get("magicalogia", "rollAddon");
    return rollTalentCard(this.actor, { title: sp.name || game.i18n.localize("MAGICALOGIA.SpiritTalent"), target: sp.misfortune ? 12 : 6, ask, secret: ev.altKey, theme: resolveTheme(), beforeRoll: () => this._paySoulCost() });
  }

  async _onToggleMisfortune(ev) {
    ev.preventDefault();
    const { realm, row } = ev.currentTarget.dataset;
    const cur = !!this.actor.system.talent.table?.[realm]?.[row]?.misfortune;
    return this.actor.update({ [`system.talent.table.${realm}.${row}.misfortune`]: !cur });
  }

  /* 원클릭 편집 */
  async _onToggleAcquire(ev) {
    const { realm, row } = ev.currentTarget.dataset;
    return this.actor.update({ [`system.talent.table.${realm}.${row}.state`]: ev.currentTarget.checked });
  }

  async _onToggleGap(ev) {
    ev.preventDefault();
    const i = ev.currentTarget.dataset.gap;
    const cur = !!(this.actor.system.talent.gap?.[i]);
    return this.actor.update({ [`system.talent.gap.${i}`]: !cur });
  }

  /** 영역 선택 → 자기 영역 저장 + 갭 2칸 자동 칠하기 (기존 _preUpdate 에 기대지 않고 직접 저장) */
  async _onPickRealm(ev) {
    ev.preventDefault();
    const c = Number(ev.currentTarget.dataset.curiosity);
    const same = c === (Number(this.actor.system.talent.curiosity) || 0);
    if (same) return this.actor.update({ "system.talent.curiosity": 0 });
    return this.actor.update({ "system.talent.curiosity": c, "system.talent.gap": gapsForCuriosity(c) });
  }

  async _onToggleStatus(ev) {
    ev.preventDefault();
    const key = ev.currentTarget.dataset.status;
    return this.actor.update({ [`system.status.${key}`]: !this.actor.system.status?.[key] });
  }

  async _onStep(ev) {
    ev.preventDefault();
    const { path, add } = ev.currentTarget.dataset;
    const cur = num(foundry.utils.getProperty(this.actor, path));
    const next = cur + Number(add);
    if (next < 0) return;
    return this.actor.update({ [path]: next });
  }

  /** 계제(에너미는 랭크) 한 단계 변경. 공격력·방어력·근원력을 그 값으로 맞출지도 고른다. 값이 비어 있으면 3부터 시작한다 */
  async _onGradeStep(ev) {
    ev.preventDefault();
    const raw = String(this.actor.system.details?.grade ?? "").trim();
    const m = raw.match(/\d+/);
    const next = m ? Number(m[0]) + Number(ev.currentTarget.dataset.add) : 3;
    if (next < 1 || next > this.gradeMax) return;
    const label = this.gradeLabel;
    const stats = `공격력·방어력·근원력을 모두 ${next}(으)로 맞출까요?`;
    const pick = await new Promise((resolve) => new Dialog({
      title: `${this.actor.name} — ${label} ${next}`, close: () => resolve(null), default: "only",
      content: `<p>${label}을(를) ${m ? `${m[0]} → ` : ""}${next}(으)로 바꿉니다. ${stats}</p>`,
      buttons: {
        all: { label: "능력치도 맞추기", callback: () => resolve("all") },
        only: { label: `${label}만 바꾸기`, callback: () => resolve("only") },
        cancel: { label: "취소", callback: () => resolve(null) }
      }
    }).render(true));
    if (!pick) return;
    const data = { "system.details.grade": m ? raw.replace(/\d+/, String(next)) : String(next) };
    if (pick === "all") Object.assign(data, { "system.details.attack": next, "system.details.defence": next, "system.details.root_force": next });
    return this.actor.update(data);
  }

  /** 마력 결정·마력 리셋 (룰북 7.05, 12.02.01): 1D6 + 근원력 = 마력 최대치, 현재치도 그 값이 된다. 일시적 마력은 변하지 않는다 */
  async _onRollMana(ev) {
    ev.preventDefault();
    const cur = this.actor.system.mana ?? {};
    if (num(cur.value) > 0) {
      const ok = await Dialog.confirm({ title: `${this.actor.name} — 마력 결정`, rejectClose: false, defaultYes: true, content: `<p>현재 마력 ${num(cur.value)}/${num(cur.max)} 을(를) 1D6 + 근원력으로 다시 정합니다.</p>` });
      if (!ok) return;
    }
    const root = num(this.actor.system.details?.root_force);
    // 아방궁 특기사항 「희박한 존재」: 주사위 2개를 굴려 낮은 쪽을 쓴다
    const labo = /아방궁/.test(String(this.actor.system.details?.agency ?? ""));
    const roll = await new Roll(labo ? "2d6kl" : "1d6").evaluate();
    const total = roll.total + root;
    const dice = labo ? `2D6 낮은 쪽(${roll.dice[0].results.map((r) => r.result).join("·")} → ${roll.total})` : `1D6(${roll.total})`;
    await this.actor.update({ "system.mana.max": total, "system.mana.value": total }, { mglgSilent: true });
    const data = { speaker: ChatMessage.getSpeaker({ actor: this.actor }), rolls: [roll], sound: game.dice3d ? undefined : CONFIG.sounds.dice,
      content: `<b>${escapeHTML(this.actor.name)}</b> · 마력 결정<br>${dice} + 근원력 ${root} = <b>${total}</b>` };
    if (this.hidesNumbers) data.whisper = ChatMessage.getWhisperRecipients("GM").map((u) => u.id);
    return ChatMessage.create(data);
  }

  /** 마력 칸 클릭: 그 칸까지 채운다. 이미 맨 끝으로 채워진 칸을 다시 누르면 한 칸 줄인다 */
  async _onManaPip(ev) {
    ev.preventDefault();
    const n = Number(ev.currentTarget.dataset.n), cur = num(this.actor.system.mana?.value);
    const next = n === cur ? n - 1 : n;
    const box = ev.currentTarget.closest(".mglg-mana"); // 서버 응답을 기다리지 않고 먼저 바꿔 보여 준다
    if (box) {
      box.querySelectorAll(".mglg-mana-pip").forEach((p, k) => p.classList.toggle("on", k < next));
      const big = box.querySelector(".mglg-big"); if (big) big.textContent = next;
    }
    return this.actor.update({ "system.mana.value": next });
  }

  /** 충전 칸 클릭: 그 칸까지 채운다. 맨 끝 칸을 다시 누르면 하나 줄인다 */
  async _onChargePip(ev) {
    ev.preventDefault();
    const el = ev.currentTarget, item = this.actor.items.get(el.dataset.itemId); if (!item) return;
    const n = Number(el.dataset.n), next = n === num(item.system.charge) ? n - 1 : n;
    el.closest(".mglg-pips")?.querySelectorAll(".mglg-charge-pip").forEach((p, k) => { p.classList.toggle("on", k < next); p.classList.remove("pv-on", "pv-off"); });
    return item.update({ "system.charge": Math.max(0, next) });
  }

  async _onCharge(ev) {
    ev.preventDefault();
    const item = this.actor.items.get(ev.currentTarget.dataset.itemId);
    const next = num(item?.system.charge) + Number(ev.currentTarget.dataset.add);
    if (!item || next < 0) return;
    const row = ev.currentTarget.closest(".mglg-spell"); // 서버 응답을 기다리지 않고 칸을 먼저 바꿔 보여 준다
    if (row) row.querySelectorAll(".mglg-pip").forEach((p, k) => p.classList.toggle("on", k < next));
    return item.update({ "system.charge": next });
  }

  /**
   * 주구 낭독 (룰북 18.03 주구, 선택 규칙).
   * 타이밍: 소환·주문 = 사용 선언 때, 장비 = 그 PC가 등장한 드라마 장면에서.
   * 낭독 효과 중 하나: 그 마법의 판정 +1 / 그 주문에 대한 저항 판정 −1 / 자기 영역의 마소 1점 획득.
   * 같은 마법의 낭독 효과는 한 세션에 한 번(주구 칸 체크), 낭독 효과는 한 세션에 최대 3회.
   * 낭독 타이밍에 얻은 마소는 바로 충전해서 모자란 코스트를 메울 수 있다 (p94 옆주).
   * 【침묵】으로 걸린 「봉인」 동안은 낭독 효과를 쓸 수 없다.
   * @returns "judge" | "resist" | "mana" | null
   */
  async _recite(item) {
    const r = await this._pickRecite(item);
    return r ? this._commitRecite(item, r) : null;
  }

  /** 낭독 효과를 고르기만 한다 (아직 기록하지 않는다). 낭독하지 않으면 null */
  async _pickRecite(item) {
    const used = wordCount(this.actor);
    if (item.system.word_check) { ui.notifications.info(`'${escapeHTML(item.name)}' 의 주구는 이번 세션에 이미 낭독했습니다.`); return null; }
    if (used >= WORD_MAX) { ui.notifications.warn(`이번 세션의 주구 낭독 효과(${WORD_MAX}회)를 모두 사용했습니다.`); return null; }
    const type = String(item.system.type ?? "").trim(), isGear = type === "장비";
    const buttons = { judge: { label: "판정 +1", callback: () => "judge" } };
    if (type === "주문") buttons.resist = { label: "저항 판정 −1", callback: () => "resist" };
    if (this.usesMana) buttons.mana = { label: "자기 영역 마소 1점", callback: () => "mana" };
    buttons.none = { label: "낭독 안 함", callback: () => null };
    const seal = this.actor.system.status?.seal
      ? `<p class="mglg-warn">「봉인」 상태입니다. 【침묵】으로 걸린 봉인이라면 회복할 때까지 낭독 효과를 쓸 수 없습니다.</p>` : "";
    const when = isGear ? "장비의 주구는 이 PC가 등장한 드라마 장면에서 낭독합니다." : `${escapeHTML(type || "마법")}의 주구는 사용 선언 때 낭독합니다.`;
    const pick = await new Promise((resolve) => {
      for (const b of Object.values(buttons)) { const f = b.callback; b.callback = () => resolve(f()); }
      new Dialog({ title: `${item.name} — 주구 낭독`, close: () => resolve(null), buttons, default: "none",
        content: `<p><b>${escapeHTML(item.system.word ?? "")}</b></p><p>${when} 낭독 효과 하나를 고르세요 (이번 세션 ${used}/${WORD_MAX}회 사용, 같은 마법은 세션에 한 번).</p>${seal}` }).render(true);
    });
    return pick ? { pick, used, isGear } : null;
  }

  /** 고른 낭독 효과를 기록한다 (체크, 마소 충전, 채팅). 고른 효과를 돌려준다 */
  async _commitRecite(item, { pick, used, isGear }) {
    await item.update({ "system.word_check": true });
    const fx = { judge: isGear ? "이 마법을 사용하기 위한 판정에 +1" : "이 마법의 판정에 +1", resist: "이 주문에 대한 저항 판정에 −1", mana: "자기 영역의 마소 1점 획득" }[pick];
    let extra = "";
    if (pick === "mana") {
      const ok = await Dialog.confirm({ title: `${item.name} — 마소 1점`, rejectClose: false, defaultYes: true,
        content: `<p>얻은 마소 1점을 <b>${escapeHTML(item.name)}</b> 에 바로 충전할까요?</p><p class="mglg-note">코스트 속성이 자기 영역이거나 「전」인 마법에만 충전할 수 있습니다. '아니오'를 고르면 채팅에만 남기니, 다른 마법에 직접 충전하세요.</p>` });
      if (ok) { const c = num(item.system.charge) + 1; await item.update({ "system.charge": c }); extra = ` → ${escapeHTML(item.name)} 에 충전 (충전 ${c})`; }
    }
    await ChatMessage.create({ user: game.user.id, speaker: ChatMessage.getSpeaker({ actor: this.actor }),
      content: `<h3><b>${escapeHTML(item.name)}</b> · 주구 낭독</h3><b>${escapeHTML(item.system.word ?? "")}</b><p>낭독 효과: ${fx}${extra} <span class="mglg-note">(이번 세션 ${used + 1}/${WORD_MAX})</span></p>` });
    return pick;
  }

  async _onWord(ev) {
    ev.preventDefault();
    const item = this.actor.items.get(ev.currentTarget.dataset.itemId);
    if (!item) return;
    if (item.system.word_check) { ev.currentTarget.classList.remove("on"); return item.update({ "system.word_check": false }); } // 잘못 누른 체크는 그냥 푼다
    // 주구 규칙을 쓰면: 낭독 효과를 고르게 한다 (장비는 이 칸으로 드라마 장면에서 낭독한다)
    if (wordRuleOn()) return this._recite(item);
    ev.currentTarget.classList.add("on"); // 즉시 반응
    await item.update({ "system.word_check": true });
    return ChatMessage.create({
      user: game.user.id, speaker: ChatMessage.getSpeaker({ actor: this.actor }),
      content: `<h3><b>${escapeHTML(item.name)}</b></h3><b>${escapeHTML(item.system.word ?? "")}</b>`
    });
  }

  /* ---------- 앵커 · 부담 · 운명의 힘 ---------- */

  _fateChat(content, rolls) {
    const data = { speaker: ChatMessage.getSpeaker({ actor: this.actor }), content };
    if (rolls?.length) { data.rolls = rolls; data.sound = game.dice3d ? undefined : CONFIG.sounds.dice; }
    if (this.hidesNumbers) data.whisper = ChatMessage.getWhisperRecipients("GM").map((u) => u.id);
    return ChatMessage.create(data);
  }

  /** 운명 속성 표 (1D6) */
  async _rollFateAttr() {
    const roll = await new Roll("1d6").evaluate();
    return { roll, attr: FATE_ATTRS[roll.total - 1] };
  }

  /** 관계 칸은 앵커와 부담을 합쳐 10개까지 */
  get _relationCount() { return this.actor.items.filter((i) => i.type === "bond" || i.type === "item").length; }

  async _createRelation({ type, img, burden }) {
    const isAnchor = type === "bond" && !burden;
    if (this._relationCount >= RELATION_MAX) {
      if (!isAnchor) return ui.notifications.warn(`관계 칸이 가득 찼습니다 (${RELATION_MAX}칸). 먼저 하나를 지워 주세요.`);
      // 룰: 칸이 찼는데 새 【운명】을 맺으면 앵커 중 무작위로 하나를 지운다
      const anchors = this.actor.items.filter((i) => i.type === "bond" && !i.getFlag("magicalogia", "burden"));
      if (!anchors.length) return ui.notifications.warn("관계 칸이 부담으로 가득 차서 앵커를 지울 수 없습니다.");
      const ok = await Dialog.confirm({ title: "관계 칸이 가득 찼습니다", rejectClose: false, content: `<p>룰에 따라 앵커 중 하나를 무작위로 지우고 새 앵커를 추가합니다.</p>` });
      if (!ok) return;
      const out = anchors[Math.floor(Math.random() * anchors.length)];
      await out.delete();
      await this._fateChat(`<b>${escapeHTML(out.name)}</b> · 관계 칸이 가득 차 앵커에서 지워졌습니다.`);
    }
    const data = { type, img: `icons/svg/${img}.svg`, system: {} };
    if (isAnchor) {
      // 속성은 비워 둔다 (미정). 장면·사건 표가 정하는 경우가 많아서, 속성 칸에서 고르거나 옆의 주사위 버튼으로 굴린다
      Object.assign(data, { name: "새 앵커" }); data.system.attribute = "";
    } else if (type === "bond") {
      Object.assign(data, { name: "새 부담", flags: { magicalogia: { burden: "기타 부담" } } });
    } else data.name = `New ${type}`;
    const [doc] = await this.actor.createEmbeddedDocuments("Item", [data]);
    if (doc && type === "bond") (this._relOpen ??= new Set()).add(doc.id);
    return doc;
  }

  /** 운명 칸 클릭: 그 칸까지 채운다. 맨 끝 칸을 다시 누르면 한 칸 줄인다. 0 이 되면 룰대로 관계 칸에서 지울지 묻는다 */
  async _onFatePip(ev) {
    ev.preventDefault();
    const el = ev.currentTarget, item = this.actor.items.get(el.dataset.itemId); if (!item) return;
    const n = Number(el.dataset.n), next = n === num(item.system.destiny) ? n - 1 : n;
    if (next <= 0) {
      const ok = await Dialog.confirm({ title: `${item.name} — 운명 0`, rejectClose: false, content: `<p>【운명】이 0이 되면 앵커를 관계 칸에서 지웁니다. 지울까요?</p>` });
      return ok ? item.delete() : undefined;
    }
    el.closest(".mglg-pips")?.querySelectorAll(".mglg-fate-pip").forEach((p, k) => p.classList.toggle("on", k < next));
    return item.update({ "system.destiny": String(next) });
  }

  async _onAttrRoll(ev) {
    ev.preventDefault();
    const item = this.actor.items.get(ev.currentTarget.dataset.itemId); if (!item) return;
    const { roll, attr } = await this._rollFateAttr();
    await item.update({ "system.attribute": attr });
    return this._fateChat(`<b>${escapeHTML(item.name)}</b> · 운명 속성 표 1D6(${roll.total}) → <b>${attr}</b>`, [roll]);
  }

  /** 입력 중인 소원 (칸을 벗어나며 저장되는 중일 수 있어 화면 값을 먼저 본다) */
  _wishOf(el, item) {
    const box = el.closest(".mglg-rel")?.querySelector('[data-field="flags.magicalogia.wish"]');
    return String(box?.value ?? item.getFlag("magicalogia", "wish") ?? "").trim();
  }

  async _onWishRoll(ev) {
    ev.preventDefault();
    const item = this.actor.items.get(ev.currentTarget.dataset.itemId); if (!item) return;
    const table = (await loadBuiltin()).tables?.find((t) => t.name === "소원표");
    if (!table) return ui.notifications.warn("소원표 데이터가 없습니다.");
    const roll = await new Roll("1d6").evaluate();
    const wish = String(table.entries.find((e) => e.roll === roll.total)?.text ?? "").split(" ※")[0];
    await item.update({ "flags.magicalogia.wish": wish });
    await this._syncDuty(item);
    return this._fateChat(`<b>${escapeHTML(item.name)}</b> · 소원 표 1D6(${roll.total})<br>${escapeHTML(wish)}`, [roll]);
  }

  /** 앵커 이름이나 소원이 바뀌면 의무 칸의 줄도 함께 고친다 */
  async _syncDuty(item) {
    const old = item.getFlag("magicalogia", "dutyLine"); if (!old) return;
    const line = dutyLine(item.name, String(item.getFlag("magicalogia", "wish") ?? "").trim());
    if (line === old) return;
    await this.actor.update({ "system.duty": replaceDutyLine(this.actor.system.duty, old, line) });
    return item.update({ "flags.magicalogia.dutyLine": line });
  }

  /** 운명의 힘 (룰북 17.04~17.06): 앵커마다 세션에 한 번. 소원을 맹세해야 쓸 수 있고(지배 속성은 소원 없이), 소원은 의무 칸에 적힌다 */
  async _onFateUse(ev) {
    ev.preventDefault();
    const el = ev.currentTarget, item = this.actor.items.get(el.dataset.itemId); if (!item) return;
    if (item.system.check) return ui.notifications.info(`'${escapeHTML(item.name)}' 의 운명의 힘은 이번 세션에 이미 사용했습니다.`);
    const fate = num(item.system.destiny), free = item.system.attribute === "지배", wish = this._wishOf(el, item);
    if (fate < 1) return ui.notifications.warn("【운명】이 있어야 운명의 힘을 쓸 수 있습니다.");
    if (!free && !wish) return ui.notifications.warn("소원을 먼저 적어 주세요 (소원 표로 정할 수도 있습니다).");
    const can = fatePowers(this.actor.system.details?.grade);
    const buttons = {};
    const add = (k, label) => { buttons[k] = { label, callback: () => k }; };
    add("attack", "계약 (공격)"); add("defence", "계약 (방어)");
    if (can.revive) add("revive", "부활"); if (can.spirit) add("spirit", "영체화");
    add("cancel", "취소");
    const pick = await new Promise((resolve) => {
      for (const b of Object.values(buttons)) { const f = b.callback; b.callback = () => resolve(f()); }
      new Dialog({ title: `${item.name} — 운명의 힘 (운명 ${fate})`, close: () => resolve(null), buttons, default: "cancel",
        content: `${free ? `<p>속성이 「지배」라 소원 없이 힘을 빌립니다.</p>` : `<p>이 소원을 이루어 주겠다고 맹세합니다.</p><p class="wish">${escapeHTML(wish)}</p>`}<ul class="hint"><li><b>계약</b> 운명 +1, 플롯 공개 뒤 주사위 ${Math.min(FATE_MAX, fate + 1)}개 추가</li>${can.revive ? `<li><b>부활</b> 무작위 특기 판정 +${fate}, 성공하면 사망 무효</li>` : ""}${can.spirit ? `<li><b>영체화</b> 소환 스텝에 레벨 ${fate} 이하 원형 1개체</li>` : ""}</ul>` }, { classes: ["dialog", "mglg-fate-dialog"], width: 400 }).render(true);
    });
    if (!pick || pick === "cancel") return;

    const contract = pick === "attack" || pick === "defence";
    const now = contract ? Math.min(FATE_MAX, fate + 1) : fate;
    const ups = { "system.check": true, "flags.magicalogia.wish": wish };
    if (contract) ups["system.destiny"] = String(now);
    if (!free) {
      const line = dutyLine(item.name, wish), old = item.getFlag("magicalogia", "dutyLine");
      const duty = this.actor.system.duty;
      await this.actor.update({ "system.duty": old ? replaceDutyLine(duty, old, line) : addDutyLine(duty, line) });
      ups["flags.magicalogia.dutyLine"] = line;
    }
    await item.update(ups);
    const head = `<b>${escapeHTML(item.name)}</b> · 운명의 힘`;
    const vow = free ? "" : `<br>소원: ${escapeHTML(wish)}`;
    if (contract) {
      const roll = await new Roll(`${now}d6`).evaluate();
      const side = pick === "attack" ? "공격" : "방어", faces = roll.dice[0].results.map((r) => r.result).join(" · ");
      return this._fateChat(`${head} 「계약」 (운명 ${fate} → ${now})${vow}<br>추가 ${side} 주사위 ${now}개: <b>${faces}</b>`, [roll]);
    }
    if (pick === "spirit") return this._fateChat(`${head} 「영체화」${vow}<br>소환 스텝에 레벨 ${now} 이하의 원형 1개체를 소환합니다 (특기는 혼의 특기 외 임의).`);
    // 부활: 무작위 특기로 판정, 앵커의 운명만큼 플러스 수정
    const r1 = await new Roll("1d6").evaluate(), r2 = await new Roll("2d6").evaluate();
    const cell = [...this.element.find(".mglg-cell")].map((c) => ({ ...c.dataset })).find((c) => Number(c.realm) === r1.total - 1 && Number(c.row) === r2.total - 2);
    await this._fateChat(`${head} 「부활」${vow}<br>무작위 특기 (분야 1D6=${r1.total}, 2D6=${r2.total})${cell ? ` → <b>${escapeHTML(cell.title)}</b>` : ""}<br>성공하면 사망이 무효가 됩니다. '마력 결정'을 눌러 마력을 리셋하세요.`, [r1, r2]);
    if (cell) return rollTalentCard(this.actor, { title: `부활 · ${cell.title}`, target: Number(cell.target), modifier: now, debuff: cell.debuff === "true", realm: cell.realm ?? "", theme: resolveTheme() });
  }

  async _clearDuty(item) {
    const old = item.getFlag("magicalogia", "dutyLine");
    if (old) await this.actor.update({ "system.duty": replaceDutyLine(this.actor.system.duty, old) });
  }

  /** 세션 종료의 의무 확인: 소원을 이루면 의무에서 해방되고 그 세션 공적점이 1 오른다 */
  async _onWishDone(ev) {
    ev.preventDefault();
    const item = this.actor.items.get(ev.currentTarget.dataset.itemId); if (!item) return;
    const wish = String(item.getFlag("magicalogia", "wish") ?? "");
    await this._clearDuty(item);
    await item.update({ "flags.magicalogia.wish": "", "flags.magicalogia.dutyLine": "" });
    return this._fateChat(`<b>${escapeHTML(item.name)}</b> · 소원을 이루어 의무에서 해방되었습니다. 이번 세션 공적점 +1<br>${escapeHTML(wish)}`);
  }

  /** 소원 포기: 의무에서 해방되지만 앵커가 상흔이 된다. 이름 자리에 소원의 내용을 적는다 */
  async _onWishGiveUp(ev) {
    ev.preventDefault();
    const item = this.actor.items.get(ev.currentTarget.dataset.itemId); if (!item) return;
    const wish = String(item.getFlag("magicalogia", "wish") ?? "").trim();
    const ok = await Dialog.confirm({ title: `${item.name} — 소원 포기`, rejectClose: false, content: `<p>소원을 포기하면 의무에서 해방되지만, <b>${escapeHTML(item.name)}</b> 은(는) 상흔으로 바뀝니다.</p>` });
    if (!ok) return;
    const name = item.name;
    await this._clearDuty(item);
    await item.update({ name: wish || name, "system.check": false, "flags.magicalogia.burden": "상흔", "flags.magicalogia.wish": "", "flags.magicalogia.dutyLine": "" });
    return this._fateChat(`<b>${escapeHTML(name)}</b> · 소원을 포기해 상흔이 되었습니다.`);
  }

  async _onItemCreate(ev) {
    ev.preventDefault();
    const { type, img, burden } = ev.currentTarget.dataset;
    if (type === "bond" || type === "item") return this._createRelation({ type, img, burden });
    const data = { name: `New ${type}`, type, img: `icons/svg/${img}.svg`, system: {} };
    return this.actor.createEmbeddedDocuments("Item", [data]);
  }

  async _onItemDelete(ev) {
    ev.preventDefault();
    return this.actor.items.get(ev.currentTarget.dataset.itemId)?.delete();
  }

  async _onRollTable(ev) {
    ev.preventDefault();
    const value = this.element.find(".mglg-table-select").val();
    if (!value) return;
    return rollConfigured(this.actor, value, resolveTheme());
  }

  async _onRollDice(ev) {
    ev.preventDefault();
    const formula = String(this.element.find(".mglg-dice-input").val() || "2d6").trim();
    if (!Roll.validate(formula)) return ui.notifications.warn(`주사위 식이 올바르지 않습니다: ${escapeHTML(formula)}`);
    const roll = new Roll(formula);
    await roll.evaluate();
    return roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor: this.actor }), flavor: formula });
  }
}

/** 마법 카드의 [판정] 버튼 (가변 등 특기가 정해진 뒤 눌러서 굴린다). 그 액터의 소유자만 누를 수 있다 */
Hooks.on("renderChatMessage", (message, html) => {
  html.find(".mglg-spell-judge").on("click", async (ev) => {
    ev.preventDefault();
    const d = ev.currentTarget.dataset, actor = game.actors.get(d.actor);
    if (!actor?.isOwner) return ui.notifications.warn("이 캐릭터의 소유자만 판정할 수 있습니다.");
    const ask = ev.ctrlKey || game.settings.get("magicalogia", "rollAddon");
    const mod = Number(d.mod) || 0;
    const msg = await rollTalentCard(actor, { title: d.title, target: Number(d.target), ask: ask && !mod, modifier: mod || null, secret: ev.altKey, debuff: d.debuff === "true", realm: d.realm ?? "", theme: resolveTheme() });
    // 소환 마법(가변 등으로 특기가 정해진 뒤 굴린 것)이 성공하면 원형을 부른다. 제목은 "마법 이름 · 특기"
    if (msg) await autoSummon(actor, actor.items.get(d.item), msg.getFlag("magicalogia", "v3Roll")?.outcome, String(d.title ?? "").split(" · ").at(-1));
    return msg;
  });
});
