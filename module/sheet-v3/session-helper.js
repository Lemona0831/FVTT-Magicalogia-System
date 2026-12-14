import { escapeHTML } from "./escape.js";
import { usesEnemySheet } from "./enemy-token.js";
import { createEnemyActor, scenarioEnemies, revealEnemy, seesEnemy } from "./enemy-reveal.js";
import { EnemyCardApp } from "./enemy-card.js";
import { ENEMY_KINDS } from "./enemy-sheet.js";
import { TYPES, baseEffects, summon, selectedArchetypes, editEffects, removeArchetypes, effectsToString, parseEffects } from "./archetype.js";
import { realmName, talentName, openResistDialog } from "./resist.js";
import { ZONES, hasZones, createZones, removeZones, addDie, clearMine, clearDice, revealAll, resolvePlot, observerAreas, assignObserver, getZones, getDelegate, setDelegate, myRole, getFirst, setFirst, relabelZones, SIDE, getRotation, setRotation, setRotationOrder, advanceDelegate, canDelegate, delegateLabel } from "./plot-board.js";
/**
 * 세션 도우미 (GM · PL 공용).
 *  - 장면 종류(드라마/전투/클라이맥스)와 현재 세계 법칙: GM 이 정하고 모두에게 동기화 (월드 설정 v3Session, 쓰기는 GM 만).
 *  - 표 굴리기, 내 저항 판정: 각자 자기 캐릭터로.
 * 세계 법칙의 본문은 설정에 저장하지 않고 이름만 저장한다. 본문은 data/tables.json 에서 이름으로 찾는다
 * (직접 입력한 법칙만 본문을 함께 저장).
 */
import { wordRuleOn } from "./spell-card.js";
import { openRuleBook } from "./rule-book.js";
import { variableRoll, scopeOptions, scopeRealms } from "./variable-roll.js";
import { moveInOrder } from "./delegate-order.js";
import { ensureFonts } from "./fonts.js";
import { applyPcTokens } from "./pc-status.js";
import { openChatLog } from "./chat-log.js";
import { scenarioActors } from "./shared-actor.js";
import { loadBuiltin, tableOptions, rollConfigured, getSceneTables, activeSceneTable, parseSceneTables, sceneTableFromRollTable } from "./tables.js";
import { resolveTheme } from "./actor-sheet-v3.js";
import { KINDS, visibleEntries, peekAbyss, abyssPool, scenarios, currentScenario, journalHTML, info as hoInfo, secretOf, isShown, shownToAll, createHandout, createEnemy, createScenario, editHandoutText, parseBlocks, importBlocks, whoSees, setShown, setShownAll, setShownActor, isShownActor, attendants, removeHandout, hoIsOpen, chipName, revealStatus } from "./handout.js";
import { MISSION, calcMerit, prefill, breakdown, settleActors, applyMerit } from "./settle.js";

export const SCENE_TYPES = [
  { id: "drama", label: "드라마 장면" },
  { id: "battle", label: "전투 장면" },
  { id: "climax", label: "클라이맥스" }
];
export const PHASES = [
  { id: "intro", label: "도입" },
  { id: "main", label: "메인", main: true },
  { id: "climax", label: "클라이맥스" }
];
// 핸드아웃 카드 스타일. Cloudflare 가 CSS 를 4시간 캐시하므로 바꿀 때마다 판 번호를 올린다
const HO_CARD_CSS_V = 3;
if (typeof document !== "undefined" && !document.getElementById("mglg-ho-card-css")) {
  const l = document.createElement("link");
  l.id = "mglg-ho-card-css"; l.rel = "stylesheet"; l.href = `systems/magicalogia/styles/handout-card.css?v=${HO_CARD_CSS_V}`;
  document.head.appendChild(l);
}

const DEFAULT_STATE = { sceneType: "drama", phase: "intro", cycle: 1, laws: [], scenario: "", npcs: [], sceneTables: [], sceneTable: "" };
const LAW_TABLE = "세계 법칙 (일람)";

export function getSessionState() {
  let v = null;
  try { v = game.settings.get("magicalogia", "v3Session"); } catch (e) { /* 미등록 */ }
  return { ...DEFAULT_STATE, ...(v && typeof v === "object" ? v : {}), laws: Array.isArray(v?.laws) ? v.laws : [] };
}

async function saveState(state) {
  if (!game.user.isGM) return;
  await game.settings.set("magicalogia", "v3Session", state);
}

/** 세계 법칙 일람에서 { 이름: 본문 } 사전을 만든다. "1. 불간섭. 본문" / "2. 지각 차단: 본문" 꼴. */
async function lawBook() {
  const db = await loadBuiltin();
  const t = db.tables.find((x) => x.name === LAW_TABLE);
  const book = new Map();
  for (const e of t?.entries ?? []) {
    const m = String(e.text).match(/^([^:.]+)[:.]\s*(.*)$/);
    if (m) book.set(m[1].trim(), m[2].trim());
  }
  return book;
}

function myActor() {
  return game.user.character ?? canvas?.tokens?.controlled?.[0]?.actor ?? null;
}

/** "놓을 구역" 드롭다운: 4구역(자동) + 같은 이름의 칸이 여러 개면 칸별로 */
function placeTargets() {
  const out = [];
  const zs = getZones();
  for (const z of ZONES.filter((z) => z.side === "B")) { // GM(에너미) 쪽 칸만

    out.push({ key: `${z.key}|`, label: z.label + (zs[z.key]?.length > 1 ? " (자동)" : "") });
    const list = [...(zs[z.key] ?? [])].sort((a, b) => a.y - b.y || a.x - b.x);
    if (list.length > 1) list.forEach((d, i) => out.push({ key: `${z.key}|${d.id}`, label: `${z.label} ${i + 1}` }));
  }
  // GM 이 플레이어 쪽 입회 칸에 배정돼 있으면(예: 플레이어 입회 3 = GM) 그 칸에도 놓을 수 있게 한다
  for (const o of observerAreas()) if (o.side === "A" && o.owner === game.user.id) out.push({ key: `A_observer|${o.id}`, label: `${o.label} (내 칸)` });
  return out;
}

/** 지금 시나리오의 NPC (입회 NPC·이미지 보여주기 목록 공용): 저널 시나리오와 같은 이름의 액터 폴더(하위 포함) 안만.
 *  시나리오가 없으면 플레이어가 소유하지 않은 액터 전부. 공용 액터는 늘 뺀다 (shared-actor.js 의 scenarioActors) */
function scenarioNpcs() {
  return scenarioActors(game.actors.contents, {
    scenarioName: currentScenario() ? game.folders.get(currentScenario())?.name ?? "" : "",
    playerOwned: (a) => game.users.some((u) => !u.isGM && a.testUserPermission(u, "OWNER"))
  }).sort((a, b) => a.name.localeCompare(b.name, "ko"));
}

/** 세션 도우미 '에너미' 탭의 줄: 지금 시나리오의 에너미 액터. GM 에게는 종류·공개 상태·사람별 공개 칩 */
function enemyRows() {
  const gm = game.user.isGM, ps = game.users.filter((u) => !u.isGM);
  return scenarioEnemies(currentScenario()).map((a) => {
    const users = gm ? ps.map((u) => ({ id: u.id, ...chipName(u), on: seesEnemy(a, u) })) : [];
    const all = users.length > 0 && users.every((u) => u.on);
    const k = ENEMY_KINDS[a.getFlag("magicalogia", "sheetV3.enemyKind")] ?? ENEMY_KINDS.fragment;
    return { id: a.id, name: a.name, img: a.img, kind: gm ? k.label : "", users, all, none: !users.some((u) => u.on), status: gm ? revealStatus(all, users.filter((u) => u.on).map((u) => u.main)) : "" };
  });
}

/** 수동 소환의 '누구의 원형': PC(사용자의 캐릭터), GM 에게는 현재 장면의 에너미도. 플레이어는 자기 캐릭터가 먼저 골라져 있다 */
function archOwnerOptions() {
  const mine = game.user.character?.id ?? "";
  const pcs = game.users.filter((u) => !u.isGM && u.character).map((u) => u.character);
  const enemies = game.user.isGM ? (canvas?.scene?.tokens ?? []).map((t) => t.actor).filter((a) => usesEnemySheet(a)) : [];
  const seen = new Set();
  return [...pcs, ...enemies].filter((a) => !seen.has(a.id) && seen.add(a.id)).map((a) => ({ id: a.id, name: a.name, sel: a.id === mine }));
}

export class SessionHelper extends Application {
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      id: "mglg-session",
      title: "세션 도우미",
      template: "systems/magicalogia/templates/sheet-v3/session-helper.html",
      classes: ["mglg-session-window"],
      scrollY: [".mglg-sess"],
      width: 430, height: 620, resizable: true, minimizable: true
    });
  }

  /** Foundry 는 다시 그린 뒤 새 내용(html) '안쪽'에서만 scrollY 대상을 찾는다.
   *  이 창의 스크롤 칸(.mglg-sess)은 템플릿 맨 바깥 요소라 못 찾아 맨 위로 돌아갔다. 창 전체에서 찾게 한다 */
  _restoreScrollPositions(html) { super._restoreScrollPositions(this.element?.length ? this.element : html); }

  _settleState(a) { this._st ??= {}; return (this._st[a.id] ??= prefill(a)); }
  _settleRows() {
    return settleActors().map((a) => {
      const v = this._settleState(a), d = Number(v.duty) || 0;
      return {
        note: [a.getFlag("magicalogia", "sheetV3.agencyNote") && `기관: ${a.getFlag("magicalogia", "sheetV3.agencyNote")}`, a.getFlag("magicalogia", "sheetV3.race") && `종족: ${a.getFlag("magicalogia", "sheetV3.race")}`].filter(Boolean).join(" · "),
        id: a.id, name: a.name, exp: a.system.details?.exp || 0, v, total: calcMerit(v),
        anchorMode: v.mission === "anchor",
        missionOpts: Object.entries(MISSION).map(([value, label]) => ({ value, label, sel: v.mission === value })),
        dutyNone: d === 0, dutyUp: d > 0, dutyDown: d < 0,
        bonds: a.items.filter((i) => i.type === "bond" && !i.getFlag("magicalogia", "burden")).map((i) => ({ name: i.name, fate: Number(i.system.destiny) || 0 }))
      };
    });
  }

  /** 입회 중인 NPC 액터들 */
  _attendNpcs() { return attendants().map((id) => game.actors.get(id)).filter(Boolean); }

  async _handoutRows(only) {
    const players = game.users.filter((u) => !u.isGM), gm = game.user.isGM;
    const npcs = this._attendNpcs();
    const out = [];
    for (const k of KINDS.filter((x) => !only || x.kind === only)) {
      const items = visibleEntries(k.kind);
      if (!items.length && !gm) continue;
      const rows = await Promise.all(items.map(async (e) => {
        // 플레이어는 비밀만 공개된 항목도 받는다 (e.j 가 없거나 e.pub 가 false). GM 은 늘 e.j·e.pub 가 있다
        const j = e.j, f = j ? hoInfo(j) : {}, sj = j ? secretOf(j) : e.s;
        const open = hoIsOpen(e.id, gm, this._hoToggled);
        const owner = gm && j ? game.users.get(f.owner ?? "") : null;
        const chips = (doc) => players.map((u) => ({ id: u.id, ...chipName(u), on: isShown(doc, u) }));
        const status = (doc, users, nps) => revealStatus(shownToAll(doc), [...users.filter((c) => c.on).map((c) => c.main), ...nps.filter((n) => n.on).map((n) => n.name)]);
        const pubUsers = gm ? chips(j) : [], secUsers = gm && sj ? chips(sj) : [];
        const pubNpcs = gm ? npcs.map((a) => ({ id: a.id, name: a.name, on: isShownActor(j, a.id) })) : [];
        const secNpcs = gm && sj ? npcs.map((a) => ({ id: a.id, name: a.name, on: isShownActor(sj, a.id) })) : [];
        return {
          id: e.id, name: e.name, open, talent: f.talent, hasSecret: !!(f.secretId || sj), pubShown: e.pub, secretOnly: !e.pub,
          html: open && e.pub ? await journalHTML(j) : "",
          secretShown: !!sj && open, secretHtml: sj && open ? await journalHTML(sj) : "",
          pubWho: gm ? whoSees(j) : "", secretWho: gm ? whoSees(sj) : "",
          pubAll: shownToAll(j), secAll: shownToAll(sj),
          pubUsers, secUsers, pubNpcs, secNpcs,
          pubStatus: gm ? status(j, pubUsers, pubNpcs) : "", secStatus: gm && sj ? status(sj, secUsers, secNpcs) : "",
          pubNone: gm && !shownToAll(j) && !pubUsers.some((c) => c.on) && !pubNpcs.some((n) => n.on),
          secNone: gm && !!sj && !shownToAll(sj) && !secUsers.some((c) => c.on) && !secNpcs.some((n) => n.on),
          // 주인 PC: GM 이 고른 사용자. 정해지면 머리줄에 '주인에게 전부 공개'
          owner: owner ? { id: owner.id, name: chipName(owner).main, all: isShown(j, owner) && (!sj || isShown(sj, owner)) } : null,
          ownerOpts: gm ? players.map((u) => ({ id: u.id, label: u.character ? `${u.character.name} · ${u.name}` : u.name, on: u.id === owner?.id })) : []
        };
      }));
      out.push({ kind: k.kind, label: k.label, rows });
    }
    return out;
  }

  async getData() {
    const st = getSessionState();
    const book = await lawBook();
    const cur = SCENE_TYPES.find((s) => s.id === st.sceneType) ?? SCENE_TYPES[0];
    const inUse = new Set(st.laws.map((l) => l.name));
    const actor = myActor();
    const ph = PHASES.find((p) => p.id === st.phase) ?? PHASES[0];
    if ((this._tab === "gm" || this._tab === "settle") && !game.user.isGM) this._tab = "status";
    const tab = this._tab ?? "status";
    return {
      tab: { status: tab === "status", roll: tab === "roll", plot: tab === "plot", arch: tab === "arch", gm: tab === "gm", settle: tab === "settle", handout: tab === "handout", info: tab === "info", enemy: tab === "enemy" },
      hoTab: tab === "handout" || tab === "info" || tab === "enemy",
      settle: tab === "settle" ? this._settleRows() : [],
      // 에너미 탭: 위는 에너미 액터(공개 카드), 아래는 예전 에너미 저널을 '메모' 로 (없으면 묶음째 뺀다)
      hoGroups: tab === "handout" || tab === "info" ? await this._handoutRows(tab === "info" ? "info" : "ho")
        : tab === "enemy" ? (await this._handoutRows("enemy")).filter((g) => g.rows.length).map((g) => ({ ...g, label: "메모" })) : [],
      enemyCards: tab === "enemy" ? enemyRows() : [],
      scenarios: tab === "handout" || tab === "info" || tab === "enemy" ? scenarios().map((f) => ({ id: f.id, name: f.name, on: f.id === currentScenario() })) : [],
      scenario: currentScenario(),
      wordRule: wordRuleOn(),
      npcs: this._attendNpcs().map((a) => ({ id: a.id, name: a.name })),
      abyssUsers: game.user.isGM && tab === "handout" ? game.users.filter((u) => !u.isGM).map((u) => ({ id: u.id, name: u.character ? `${u.character.name} (${u.name})` : u.name, left: abyssPool(u.id).length })) : [],
      ...(() => {
        if (!game.user.isGM || !(tab === "handout" || tab === "info" || tab === "enemy")) return { imgOpts: [], npcOpts: [], npcEmpty: "" };
        const all = scenarioNpcs(), att = attendants();
        const empty = currentScenario() ? "이 시나리오 액터 폴더에 NPC가 없습니다" : "NPC가 없습니다";
        return {
          imgOpts: all.filter((a) => a.img).map((a) => ({ id: a.id, name: a.name })),
          npcOpts: all.filter((a) => !att.includes(a.id)).map((a) => ({ id: a.id, name: a.name })),
          npcEmpty: all.length ? "" : empty
        };
      })(),
      skills: tab === "arch" ? Array.from({ length: 6 }, (_, r) => ({ realm: realmName(r), items: Array.from({ length: 11 }, (_, row) => ({ no: row + 2, name: talentName(r, row) })) })) : [],
      archOwners: tab === "arch" ? archOwnerOptions() : [],
      types: tab === "arch" ? await Promise.all(TYPES.map(async (t) => ({ name: t.name, base: effectsToString(parseEffects(await baseEffects(t.name))) }))) : [],
      zones: placeTargets(), myRole: myRole(), firstA: getFirst() === "A", firstB: getFirst() === "B", firstSide: getFirst(), secondSide: getFirst() === "A" ? "B" : "A", firstName: SIDE[getFirst()], secondName: SIDE[getFirst() === "A" ? "B" : "A"], delegates: game.users.filter((u) => !u.isGM).map((u) => ({ id: u.id, name: u.name, sel: u.id === getDelegate() })), faces: [1, 2, 3, 4, 5, 6], hasZones: hasZones(),
      rotate: tab === "plot" && game.user.isGM ? (() => {
        const r = getRotation(), cur = getDelegate();
        return { on: r.on, round: r.round, list: r.order.map((id, i) => {
          const u = game.users.get(id);
          return { id, no: i + 1, name: delegateLabel(id), cur: id === cur, first: i === 0, last: i === r.order.length - 1,
            note: !u?.active ? "접속 안 함 · 건너뜀" : !canDelegate(id) ? "탈락 · 건너뜀" : "" };
        }) };
      })() : null,
      observers: observerAreas().map((o) => ({ ...o, users: game.users.map((u) => ({ id: u.id, name: u.name, sel: u.id === o.owner })), auto: !o.owner })),
      theme: resolveTheme(),
      isGM: game.user.isGM,
      phase: { ...ph, types: PHASES.map((p) => ({ ...p, on: p.id === ph.id })) },
      cycle: Math.max(1, Number(st.cycle) || 1),
      scene: { ...cur, types: SCENE_TYPES.map((s) => ({ ...s, on: s.id === cur.id })) },
      laws: st.laws.map((l, i) => ({ i, name: l.name, text: l.text ?? book.get(l.name) ?? "" })),
      lawOptions: [...book.keys()].filter((n) => !inUse.has(n)),
      tables: await tableOptions(),
      sceneTables: getSceneTables().map((t, i) => ({ id: t.id, no: i + 1, name: t.name, n: t.entries.length, on: t.id === activeSceneTable()?.id })),
      varScopes: tab === "roll" ? scopeOptions().map((o) => ({ ...o, sel: o.value === (this._varScope ?? "") })) : [],
      actorName: actor?.name ?? ""
    };
  }

  activateListeners(html) {
    ensureFonts();
    super.activateListeners(html);
    const gmOnly = (fn) => (...a) => { if (!game.user.isGM) return ui.notifications.warn("GM 만 바꿀 수 있습니다."); return fn(...a); };

    html.find(".mglg-plot-add").on("click", (ev) => {
      const b = ev.currentTarget;
      const [zone, areaId] = String(html.find(".mglg-plot-zone").val() ?? "").split("|");
      addDie({ zone, areaId: areaId || null, kind: b.dataset.kind, face: b.dataset.face ?? null });
    });
    html.find(".mglg-plot-add").attr("draggable", "true").on("dragstart", (ev) => {
      const b = ev.currentTarget;
      ev.originalEvent.dataTransfer.setData("text/plain", JSON.stringify({ type: "MglgDie", kind: b.dataset.kind, face: b.dataset.face ?? null }));
    });
    html.find(".mglg-plot-assign").on("change", gmOnly(async (ev) => { await assignObserver(ev.currentTarget.dataset.id, ev.currentTarget.value); this.render(); }));
    html.find(".mglg-plot-delegate").on("change", gmOnly(async (ev) => { await setDelegate(ev.currentTarget.value); this.render(); }));
    html.find(".mglg-plot-first").on("change", gmOnly(async (ev) => { await setFirst(ev.currentTarget.value); this.render(); }));
    html.find(".mglg-plot-relabel").on("click", gmOnly(() => relabelZones()));
    const showBase = () => html.find(".mglg-arch-base").text(html.find(".mglg-arch-type option:selected").data("base") || "없음");
    html.find(".mglg-arch-type").on("change", showBase); showBase();
    html.find(".mglg-arch-go").on("click", () => summon({
      skill: html.find(".mglg-arch-skill").val(), type: html.find(".mglg-arch-type").val(),
      effects: html.find(".mglg-arch-fx").val(), color: html.find(".mglg-arch-color").val(),
      ownerActor: html.find(".mglg-arch-owner").val() || undefined
    }));
    html.find(".mglg-arch-edit").on("click", gmOnly(async () => {
      const toks = selectedArchetypes();
      if (!toks.length) return ui.notifications.warn("맵에서 원형 토큰을 먼저 선택하세요.");
      const cur = effectsToString(toks[0].getFlag("magicalogia", "archetype").effects ?? {});
      new Dialog({
        title: "원형 이펙트 수정",
        content: `<p>선택한 원형 ${toks.length}개의 이펙트를 아래 내용으로 바꿉니다.</p><input type="text" id="mglg-fx" value="${escapeHTML(cur)}" style="width:100%" placeholder="예: 블록2, 부스트1">`,
        buttons: { ok: { label: "적용", callback: async (h) => { for (const t of toks) await editEffects(t, h.find("#mglg-fx").val()); } }, cancel: { label: "취소" } },
        default: "ok"
      }).render(true);
    }));
    html.find(".mglg-arch-del").on("click", gmOnly(async () => {
      const toks = selectedArchetypes();
      if (!toks.length) return ui.notifications.warn("맵에서 원형 토큰을 먼저 선택하세요.");
      await removeArchetypes(toks);
    }));
    html.find(".mglg-plot-mine").on("click", () => clearMine());
    html.find(".mglg-plot-make").on("click", gmOnly(async () => { await createZones(); this.render(); }));
    html.find(".mglg-plot-unmake").on("click", gmOnly(async () => { await removeZones(); this.render(); }));
    html.find(".mglg-plot-reveal").on("click", gmOnly(() => revealAll()));
    html.find(".mglg-plot-resolve").on("click", gmOnly((ev) => resolvePlot(ev.currentTarget.dataset.side)));
    html.find(".mglg-plot-clear").on("click", gmOnly(async () => { await clearDice(); this.render(); }));
    html.find(".mglg-plot-next").on("click", gmOnly(async () => { await advanceDelegate(); this.render(); }));
    html.find(".mglg-plot-rotate").on("change", gmOnly(async (ev) => { await setRotation(ev.currentTarget.checked); this.render(); }));
    html.find(".mglg-rot-move").on("click", gmOnly(async (ev) => {
      const b = ev.currentTarget;
      await setRotationOrder(moveInOrder(getRotation().order, b.dataset.id, Number(b.dataset.d))); this.render();
    }));
    const stCard = (el) => game.actors.get($(el).closest(".mglg-st-card").data("id"));
    html.find(".mglg-st").on("change", gmOnly((ev) => {
      const el = ev.currentTarget, a = stCard(el); if (!a) return;
      const v = this._settleState(a);
      v[el.dataset.k] = el.type === "checkbox" ? el.checked : (el.tagName === "SELECT" ? el.value : Number(el.value) || 0);
      if (el.dataset.k === "mission") return this.render();
      $(el).closest(".mglg-st-card").find(".mglg-st-total").text(calcMerit(v));
    }));
    html.find(".mglg-st-anchor").on("change", gmOnly((ev) => {
      const el = ev.currentTarget, a = stCard(el); if (!a || el.value === "") return;
      this._settleState(a).anchorFate = Number(el.value) || 0; this.render();
    }));
    const applyOne = async (a) => {
      const v = this._settleState(a), r = await applyMerit(a, v); if (!r) return;
      ChatMessage.create({ content: `<div class="mglg-sess-chat"><b>공적점 정산</b> · ${escapeHTML(a.name)}<br>${escapeHTML(breakdown(v) || "획득 없음")}<br><b>${r.before} → ${r.after}</b> (+${r.gain})</div>`, speaker: { alias: "세션" } });
      delete this._st[a.id];
    };
    html.find(".mglg-st-apply").on("click", gmOnly(async (ev) => {
      const a = stCard(ev.currentTarget); if (!a) return;
      await applyOne(a); this.render();
    }));
    html.find(".mglg-st-apply-all").on("click", gmOnly(async () => {
      if (!(await Dialog.confirm({ title: "공적점 정산", content: "<p>표시된 모든 캐릭터의 공적점에 이번 획득분을 더합니다. 계속할까요?</p>" }))) return;
      for (const a of settleActors()) await applyOne(a);
      this.render();
    }));
    html.find(".mglg-ho-new, .mglg-ho-newinfo").on("click", gmOnly(async (ev) => {
      const kind = ev.currentTarget.classList.contains("mglg-ho-newinfo") ? "info" : "ho", kl = kind === "info" ? "정보" : "핸드아웃";
      const r = await Dialog.prompt({
        title: `새 ${kl}`, rejectClose: false, label: "만들기",
        content: `<form>
          <div class="form-group"><label>제목</label><input type="text" name="t" placeholder="예: 하루카의 일기장 / 정보 항목 이름"></div>
          <div class="form-group"><label>공개 정보</label><textarea name="p" rows="4" style="width:100%"></textarea></div>
          <div class="form-group"><label>조사 특기</label><input type="text" name="k" placeholder="예: 기억 / 비밀을 알아내는 특기"></div>
          <div class="form-group"><label>비밀</label><textarea name="s" rows="4" style="width:100%" placeholder="비워 두면 비밀 없는 항목"></textarea></div>
          <p class="notes">빈 줄로 문단을 나눕니다. 이미지·서식은 만든 뒤 '편집'에서 넣을 수 있습니다. 공개하기 전에는 GM 만 볼 수 있고, 비밀은 조사에 성공한 사람에게만 따로 공개합니다.</p></form>`,
        callback: (h) => ({ title: String(h.find("[name=t]").val() ?? "").trim(), pub: h.find("[name=p]").val(), talent: h.find("[name=k]").val(), secret: h.find("[name=s]").val() })
      });
      if (!r) return;
      await createHandout({ ...r, kind, scenarioId: currentScenario() }); this.render();
    }));
    html.find(".mglg-ho-import").on("click", gmOnly(async () => {
      const text = await Dialog.prompt({
        title: "시나리오 텍스트로 가져오기", rejectClose: false, label: "가져오기",
        content: `<form><div class="form-group"><label>붙여넣기</label><textarea name="t" rows="14" style="width:100%" placeholder="●정보 「제목」 … / ●HO「제목」 … 또는 [핸드아웃 앞면] / [핸드아웃 뒷면] 형식의 시나리오 텍스트"></textarea></div>
          <p class="notes">'●정보 「제목」'은 정보로, '●HO「제목」'은 핸드아웃으로 만듭니다. 【비밀】 줄 아래는 비밀, ―――·◆·★ 줄에서 한 항목이 끝납니다. '[핸드아웃 앞면]' / '[핸드아웃 뒷면]' 형식도 받습니다. 앞면 바로 위 줄이 제목, 앞면 아래가 공개 정보, 뒷면 아래가 비밀이며, '뒷면 1' '뒷면 2'처럼 여럿이면 한 비밀에 이어 붙입니다. 지금 시나리오의 폴더에 저널이 만들어지며, 공개하기 전에는 GM 만 볼 수 있습니다.</p></form>`,
        callback: (h) => String(h.find("[name=t]").val() ?? "")
      });
      if (!text) return;
      const found = parseBlocks(text);
      if (!found.length) return ui.notifications.warn("가져올 항목('●정보 「제목」', '●HO「제목」' 또는 '[핸드아웃 앞면]')을 찾지 못했습니다.");
      const ok = await Dialog.confirm({ title: "가져오기 확인", content: `<p>${found.length}개를 만듭니다:</p><ul>${found.map((b) => `<li>${b.kind === "info" ? "정보" : "핸드아웃"} · ${escapeHTML(b.title)}${b.secret ? " (비밀 있음)" : ""}</li>`).join("")}</ul>` });
      if (!ok) return;
      const n = await importBlocks(text, currentScenario());
      ui.notifications.info(`${n}개를 만들었습니다.`); this.render();
    }));
    html.find(".mglg-ho-newenemy").on("click", gmOnly(async () => {
      const name = await Dialog.prompt({
        title: "새 에너미", rejectClose: false, label: "만들기",
        content: `<form><div class="form-group"><label>이름</label><input type="text" name="t" placeholder="예: 폐교의 그림자" autofocus></div>
          <p class="notes">에너미 시트 액터를 만들어 지금 시나리오에 묶고 시트를 엽니다. 종류·능력치·장서는 시트에서 적고, 플레이어에게는 공개한 항목만 담긴 공개 카드가 보입니다.</p></form>`,
        callback: (h) => String(h.find("[name=t]").val() ?? "").trim()
      });
      if (name == null) return;
      await createEnemyActor({ name, scenarioId: currentScenario() }); this.render();
    }));
    // 에너미 카드 줄: 카드 보기(GM 은 공개 설정 창, 플레이어는 공개 카드) · 시트 · 공개 칩
    const enemyOf = (ev) => game.actors.get(ev.currentTarget.closest("[data-actor]")?.dataset.actor ?? "");
    html.find(".mglg-en-card").on("click", (ev) => { const a = enemyOf(ev); if (!a) return; if (game.user.isGM) EnemyCardApp.show(a, ENEMY_KINDS); else a.sheet?.render(true); });
    html.find(".mglg-en-sheet").on("click", gmOnly((ev) => enemyOf(ev)?.sheet?.render(true)));
    html.find(".mglg-en-all").on("click", gmOnly(async (ev) => { const a = enemyOf(ev); if (!a) return; await revealEnemy(a, null, ev.currentTarget.getAttribute("aria-pressed") !== "true"); this.render(); }));
    html.find(".mglg-en-user").on("click", gmOnly(async (ev) => { const a = enemyOf(ev); if (!a) return; await revealEnemy(a, ev.currentTarget.dataset.user, ev.currentTarget.getAttribute("aria-pressed") !== "true"); this.render(); }));
    html.find(".mglg-ho-newscn").on("click", gmOnly(async () => {
      const name = await Dialog.prompt({
        title: "새 시나리오", rejectClose: false, label: "만들기",
        content: `<form><div class="form-group"><label>시나리오 제목</label><input type="text" name="t"></div><p class="notes">저널 폴더 '제목' 아래에 HO, ENEMY 폴더를 만들고, 지금 시나리오로 정합니다.</p></form>`,
        callback: (h) => String(h.find("[name=t]").val() ?? "").trim()
      });
      if (!name) return;
      const f = await createScenario(name);
      if (f) await saveState({ ...getSessionState(), scenario: f.id });
      this.render();
    }));
    html.find(".mglg-ho-scn").on("change", gmOnly(async (ev) => { await saveState({ ...getSessionState(), scenario: ev.currentTarget.value }); }));
    const hoOf = (el) => game.journal.get($(el).closest(".mglg-ho").data("id"));
    html.find(".mglg-ho-abyss").on("click", gmOnly(async () => {
      const uid = String(html.find(".mglg-ho-abyss-user").val() || ""); if (!uid) return ui.notifications.warn("비밀을 보여 줄 사람을 고르세요.");
      const j = await peekAbyss(uid);
      if (!j) return ui.notifications.warn("그 사람이 아직 비밀을 보지 못한 핸드아웃이 없습니다.");
      ui.notifications.info(`심연 엿보기: '${escapeHTML(j.name)}'의 비밀을 공개했습니다 (그 사람과 GM에게만 알림).`);
      this.render();
    }));
    html.find(".mglg-ho-npc-add").on("change", gmOnly(async (ev) => {
      const id = ev.currentTarget.value; if (!id) return;
      const st = getSessionState(); await saveState({ ...st, npcs: [...new Set([...(st.npcs ?? []), id])] }); this.render();
    }));
    html.find(".mglg-ho-npc-img, .mglg-ho-img-pick").on("click change", gmOnly((ev) => {
      const id = ev.currentTarget.dataset.actor ?? ev.currentTarget.value; if (ev.type === "click" && !ev.currentTarget.dataset.actor) return;
      const a = game.actors.get(id); if (ev.currentTarget.tagName === "SELECT") ev.currentTarget.selectedIndex = 0; if (!a?.img) return;
      const p = new ImagePopout(a.img, { title: a.name, shareable: true, uuid: a.uuid });
      p.render(true); p.shareImage(); // 모든 플레이어 화면에 크게 띄운다
    }));
    html.find(".mglg-ho-npc-del").on("click", gmOnly(async (ev) => {
      const id = ev.currentTarget.dataset.actor, st = getSessionState();
      await saveState({ ...st, npcs: (st.npcs ?? []).filter((x) => x !== id) }); this.render();
    }));
    html.find(".mglg-ho-toggle").on("click", gmOnly(async (ev) => {
      const el = ev.currentTarget, j = hoOf(el);
      if (j && el.dataset.actor) { const t = el.dataset.kind === "secret" ? secretOf(j) : j; await setShownActor(j, el.dataset.kind, el.dataset.actor, !isShownActor(t, el.dataset.actor)); this.render(); return; }
      const u = game.users.get(el.dataset.user); if (!j || !u) return;
      const target = el.dataset.kind === "secret" ? secretOf(j) : j;
      await setShown(j, el.dataset.kind, u.id, !isShown(target, u));
    }));
    html.find(".mglg-ho-all").on("click", gmOnly(async (ev) => {
      ev.stopPropagation();
      const el = ev.currentTarget, j = hoOf(el); if (!j) return;
      const target = el.dataset.kind === "secret" ? secretOf(j) : j;
      await setShownAll(j, el.dataset.kind, !shownToAll(target));
    }));
    html.find(".mglg-ho-owner").on("change", gmOnly(async (ev) => {
      const j = hoOf(ev.currentTarget); if (!j) return;
      const v = ev.currentTarget.value;
      await (v ? j.setFlag("magicalogia", "handout.owner", v) : j.unsetFlag("magicalogia", "handout.owner"));
      this.render();
    }));
    // 주인에게 전부 공개 (개요 + 비밀). 이미 둘 다 보이면 둘 다 숨긴다
    html.find(".mglg-ho-owner-all").on("click", gmOnly(async (ev) => {
      ev.stopPropagation();
      const j = hoOf(ev.currentTarget), u = game.users.get(ev.currentTarget.dataset.user); if (!j || !u) return;
      const s = secretOf(j), on = !(isShown(j, u) && (!s || isShown(s, u)));
      if (isShown(j, u) !== on) await setShown(j, "pub", u.id, on);
      if (s && isShown(s, u) !== on) await setShown(j, "secret", u.id, on);
    }));
    html.find(".mglg-ho-edit").on("click", gmOnly((ev) => {
      const j = hoOf(ev.currentTarget); if (!j) return;
      editHandoutText(ev.currentTarget.dataset.kind === "secret" ? secretOf(j) : j);
    }));
    html.find(".mglg-ho-del").on("click", gmOnly(async (ev) => {
      const j = hoOf(ev.currentTarget); if (!j) return;
      if (await Dialog.confirm({ title: "핸드아웃 삭제", content: `<p>'${escapeHTML(j.name)}' 핸드아웃(공개 정보와 비밀 저널)을 삭제합니다. 되돌릴 수 없습니다.</p>` })) { await removeHandout(j); }
    }));
    html.find(".mglg-ho-head").on("click", (ev) => {
      const id = $(ev.currentTarget).closest(".mglg-ho").data("id");
      this._hoToggled ??= new Set();   // 사용자가 직접 접거나 편 항목만 기억한다 (hoIsOpen 참고)
      this._hoToggled.has(id) ? this._hoToggled.delete(id) : this._hoToggled.add(id);
      this.render();
    });
    html.find(".mglg-sess-tab").on("click", (ev) => { const t = ev.currentTarget.dataset.tab; if (t === "rules") return openRuleBook(); this._tab = t; this.render(); });
    const say = (head, body) => ChatMessage.create({
      content: `<div class="mglg-sess-chat"><b>${head}</b> · ${escapeHTML(body)}</div>`, speaker: { alias: "세션" }
    });
    html.find(".mglg-sess-phase").on("click", gmOnly(async (ev) => {
      const st = getSessionState();
      const next = ev.currentTarget.dataset.id;
      if (st.phase === next) return;
      await saveState({ ...st, phase: next });
      const p = PHASES.find((x) => x.id === next);
      say("진행 단계", p.main ? `${p.label} ${Math.max(1, Number(st.cycle) || 1)}사이클` : p.label);
    }));
    html.find(".mglg-sess-cycle").on("click", gmOnly(async (ev) => {
      const st = getSessionState();
      const cycle = Math.max(1, (Number(st.cycle) || 1) + Number(ev.currentTarget.dataset.d));
      if (cycle === st.cycle) return;
      await saveState({ ...st, cycle });
    }));

    html.find(".mglg-sess-scene").on("click", gmOnly(async (ev) => {
      const st = getSessionState();
      const next = ev.currentTarget.dataset.id;
      if (st.sceneType === next) return;
      await saveState({ ...st, sceneType: next });
      const label = SCENE_TYPES.find((s) => s.id === next)?.label;
      ChatMessage.create({ content: `<div class="mglg-sess-chat"><b>장면 전환</b> · ${escapeHTML(label)}</div>`, speaker: { alias: "세션" } });
    }));

    const announce = (name, text) => ChatMessage.create({
      content: `<div class="mglg-sess-chat"><b>세계 법칙</b> · ${escapeHTML(name)}${text ? `<br><span>${escapeHTML(text)}</span>` : ""}</div>`,
      speaker: { alias: "세션" }
    });

    html.find(".mglg-sess-law-add").on("click", gmOnly(async () => {
      const name = String(html.find(".mglg-sess-law-pick").val() || "").trim();
      if (!name) return;
      const st = getSessionState();
      if (st.laws.some((l) => l.name === name)) return;
      await saveState({ ...st, laws: [...st.laws, { name }] });
      announce(name, (await lawBook()).get(name));
    }));
    html.find(".mglg-sess-law-custom").on("click", gmOnly(async () => {
      const name = String(html.find(".mglg-sess-custom-name").val() || "").trim();
      const text = String(html.find(".mglg-sess-custom-text").val() || "").trim();
      if (!name) return;
      const st = getSessionState();
      await saveState({ ...st, laws: [...st.laws, { name, text }] });
      announce(name, text);
    }));
    html.find(".mglg-sess-law-del").on("click", gmOnly(async (ev) => {
      const i = Number(ev.currentTarget.dataset.i);
      const st = getSessionState();
      await saveState({ ...st, laws: st.laws.filter((_, k) => k !== i) });
    }));
    html.find(".mglg-sess-law-clear").on("click", gmOnly(async () => saveState({ ...getSessionState(), laws: [] })));

    html.find(".mglg-log-pdf").on("click", gmOnly(() => openChatLog(String(html.find(".mglg-log-range").val() || "session"))));
    html.find(".mglg-fate-reset").on("click", gmOnly(async () => {
      const used = (a) => a.items.filter((i) => i.type === "bond" && i.system.check);
      const pcs = game.actors.filter((a) => a.hasPlayerOwner && used(a).length);
      if (!pcs.length) return ui.notifications.info("사용 표시된 앵커가 없습니다.");
      const ok = await Dialog.confirm({ title: "운명의 힘 사용 표시 비우기", content: `<p>플레이어 캐릭터 ${pcs.length}명의 운명의 힘 사용 표시를 비웁니다. (새 세션을 시작할 때)</p>`, rejectClose: false });
      if (!ok) return;
      for (const a of pcs) await a.updateEmbeddedDocuments("Item", used(a).map((i) => ({ _id: i.id, "system.check": false })));
      ui.notifications.info("운명의 힘 사용 표시를 비웠습니다.");
    }));
    html.find(".mglg-word-reset").on("click", gmOnly(async () => {
      const pcs = game.actors.filter((a) => a.hasPlayerOwner && a.items.some((i) => i.type === "ability" && i.system.word_check));
      const n = pcs.reduce((k, a) => k + a.items.filter((i) => i.type === "ability" && i.system.word_check).length, 0);
      if (!n) return ui.notifications.info("체크된 주구 칸이 없습니다.");
      const ok = await Dialog.confirm({ title: "주구 칸 비우기", content: `<p>플레이어 캐릭터 ${pcs.length}명의 주구 칸 ${n}개를 비웁니다. (새 세션을 시작할 때)</p>`, rejectClose: false });
      if (!ok) return;
      for (const a of pcs) await a.updateEmbeddedDocuments("Item", a.items.filter((i) => i.type === "ability" && i.system.word_check).map((i) => ({ _id: i.id, "system.word_check": false })));
      ui.notifications.info(`주구 칸 ${n}개를 비웠습니다.`);
    }));
    html.find(".mglg-pc-tokens").on("click", gmOnly(async () => {
      const r = await applyPcTokens();
      ui.notifications.info(r.actors ? `PC ${r.actors}명, 맵에 놓인 토큰 ${r.tokens}개에 이름·마력 표시를 맞추고 캐릭터와 연결했습니다.` : "플레이어가 소유한 캐릭터가 없습니다.");
    }));
    html.find(".mglg-wordrule").on("change", gmOnly(async (ev) => { await saveState({ ...getSessionState(), wordRule: ev.currentTarget.checked }); this.render(); }));
    html.find(".mglg-sc-active").on("change", gmOnly(async (ev) => { await saveState({ ...getSessionState(), sceneTable: ev.currentTarget.value }); this.render(); }));
    html.find(".mglg-sc-del").on("click", gmOnly(async () => {
      const t = activeSceneTable(); if (!t) return;
      if (!(await Dialog.confirm({ title: "장면표 삭제", content: `<p>'${escapeHTML(t.name)}' 장면표를 목록에서 지웁니다.</p>` }))) return;
      const st = getSessionState(); await saveState({ ...st, sceneTables: getSceneTables().filter((x) => x.id !== t.id), sceneTable: "" }); this.render();
    }));
    // 다음 표로 (마지막이면 그대로). 플레이어에게는 아무것도 알리지 않는다
    html.find(".mglg-sc-next").on("click", gmOnly(async () => {
      const l = getSceneTables(), i = l.findIndex((x) => x.id === activeSceneTable()?.id);
      if (i < 0 || i >= l.length - 1) return ui.notifications.info("마지막 장면표입니다.");
      await saveState({ ...getSessionState(), sceneTable: l[i + 1].id });
      ui.notifications.info(`지금 장면표: ${l[i + 1].name}`); this.render();
    }));
    // 지금 고른 표의 순서를 한 칸 올리거나 내린다
    html.find(".mglg-sc-up, .mglg-sc-down").on("click", gmOnly(async (ev) => {
      const l = [...getSceneTables()], i = l.findIndex((x) => x.id === activeSceneTable()?.id);
      const j = i + (ev.currentTarget.classList.contains("mglg-sc-up") ? -1 : 1);
      if (i < 0 || j < 0 || j >= l.length) return;
      [l[i], l[j]] = [l[j], l[i]];
      await saveState({ ...getSessionState(), sceneTables: l }); this.render();
    }));
    // 월드 롤테이블을 골라 장면표로 가져온다 (롤테이블 문서는 그대로 두고 내용만 복사한다)
    html.find(".mglg-sc-import").on("click", gmOnly(async () => {
      const tables = (game.tables?.contents ?? []).filter((t) => t.results.size);
      if (!tables.length) return ui.notifications.warn("결과가 들어 있는 월드 롤테이블이 없습니다.");
      const have = new Set(getSceneTables().map((t) => t.name));
      const ids = await Dialog.prompt({
        title: "롤테이블에서 장면표 가져오기", rejectClose: false, label: "가져오기",
        content: `<form><p class="notes">고른 순서가 아니라 아래 목록 순서로 들어갑니다. 들어간 뒤 위아래 버튼으로 순서를 바꾸세요. 이미 있는 이름은 흐리게 표시됩니다.</p>
          ${tables.map((t) => `<div class="form-group"><label${have.has(t.name) ? ' style="opacity:.5"' : ""}><input type="checkbox" name="t" value="${t.id}"> ${escapeHTML(t.name)} <span class="notes">(${t.results.size}항목${t.formula ? ` · ${escapeHTML(t.formula)}` : ""})</span></label></div>`).join("")}</form>`,
        callback: (h) => h.find("[name=t]:checked").map((i, el) => el.value).get()
      });
      if (!ids?.length) return;
      const add = ids.map((id) => game.tables.get(id)).filter(Boolean).map((t) => ({ id: foundry.utils.randomID(), ...sceneTableFromRollTable(t) })).filter((t) => t.entries.length);
      if (!add.length) return ui.notifications.warn("가져올 항목이 없습니다.");
      const st = getSessionState();
      await saveState({ ...st, sceneTables: [...getSceneTables(), ...add], sceneTable: st.sceneTable || add[0].id });
      ui.notifications.info(`장면표 ${add.length}개를 가져왔습니다.`); this.render();
    }));
    html.find(".mglg-sc-add").on("click", gmOnly(async () => {
      const text = await Dialog.prompt({
        title: "장면표 추가", rejectClose: false, label: "추가",
        content: `<form><div class="form-group"><label>붙여넣기</label><textarea name="t" rows="14" style="width:100%" placeholder="■해 질 녘의 학생들&#10;1:방과 후. …&#10;2:…"></textarea></div>
          <p class="notes">'■표 이름' 줄 아래에 '1:내용' '2:내용' … 형식입니다. 여러 표를 한꺼번에 붙여넣어도 됩니다. 플레이어에게는 '장면표' 하나로만 보이고, 지금 쓸 표는 GM 이 위에서 고릅니다.</p></form>`,
        callback: (h) => String(h.find("[name=t]").val() ?? "")
      });
      const found = parseSceneTables(text);
      if (!found.length) return text ? ui.notifications.warn("표를 찾지 못했습니다. '■이름' 과 '1:내용' 형식을 확인하세요.") : undefined;
      const st = getSessionState(), cur = getSceneTables();
      const add = found.map((t) => ({ id: foundry.utils.randomID(), name: t.name, entries: t.entries }));
      await saveState({ ...st, sceneTables: [...cur, ...add], sceneTable: st.sceneTable || add[0].id });
      ui.notifications.info(`장면표 ${add.length}개를 추가했습니다.`); this.render();
    }));
    html.find(".mglg-sess-roll-table").on("click", async () => {
      const value = html.find(".mglg-sess-table").val();
      if (value) rollConfigured(myActor(), value, resolveTheme());
    });
    html.find(".mglg-sess-var-scope").on("change", (ev) => { this._varScope = ev.currentTarget.value; });
    html.find(".mglg-sess-var-roll").on("click", (ev) => {
      const v = html.find(".mglg-sess-var-scope").val() ?? ""; this._varScope = v;
      variableRoll(myActor(), scopeRealms(v), { ask: ev.ctrlKey || game.settings.get("magicalogia", "rollAddon"), secret: ev.altKey, theme: resolveTheme() });
    });
    html.find(".mglg-sess-resist").on("click", () => {
      const actor = myActor();
      if (!actor) return ui.notifications.warn("내 캐릭터가 없습니다. 캐릭터를 지정하거나 토큰을 선택하세요.");
      openResistDialog(actor, resolveTheme());
    });
  }
}

let _win = null;
export function openSessionHelper(tab) {
  if (!_win) _win = new SessionHelper();
  if (typeof tab === "string") _win._tab = tab;
  _win.render(true);
  return _win;
}

/** 설정이 바뀌면 열려 있는 창만 다시 그린다 */
export function refreshSessionHelper() {
  if (_win?.rendered) _win.render();
}
