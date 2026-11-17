/**
 * 시트 v3 "각종 표".
 * - 내장 표: data/tables.json (룰북 문구라 저장소에는 올리지 않고 설치본에만 둔다. .gitignore 참고).
 *   파일이 없으면 내장 표 없이 월드 롤테이블만 쓴다.
 * - 월드 롤테이블: 이름으로 연결 (기존 방식).
 * - 어떤 표를 어떤 순서로 보여줄지는 월드 설정 v3Tables 에 저장한다: [{k:"b"|"w", n:"표 이름"}]
 *   null 이면 DEFAULT_TABLES.
 */

import { escapeHTML } from "./escape.js";

const DATA_URL = "systems/magicalogia/data/tables.json";
const PIPS = {
  1: [0,0,0,0,1,0,0,0,0], 2: [1,0,0,0,0,0,0,0,1], 3: [1,0,0,0,1,0,0,0,1],
  4: [1,0,1,0,0,0,1,0,1], 5: [1,0,1,0,1,0,1,0,1], 6: [1,0,1,1,0,1,1,0,1]
};

export const DEFAULT_TABLES = [
  { k: "b", n: "장면표 (기본)" }, { k: "b", n: "사건표" }, { k: "b", n: "소원표" },
  { k: "b", n: "운명 변전표 (기본)" }, { k: "b", n: "펌블표" }, { k: "b", n: "프라이즈표" },
  { k: "w", n: "무작위 특기" }, { k: "w", n: "랜덤 플롯" }
];

let _db = null;
export async function loadBuiltin() {
  if (_db) return _db;
  try {
    const r = await fetch(DATA_URL);
    if (!r.ok) throw new Error(String(r.status));
    _db = await r.json();
  } catch (e) {
    console.warn("magicalogia | data/tables.json 을 불러오지 못했습니다 (내장 표 없음)", e);
    _db = { groups: [], tables: [] };
  }
  return _db;
}

export function getConfig() {
  let v = null;
  try { v = game.settings.get("magicalogia", "v3Tables"); } catch (e) { /* 미등록 */ }
  return Array.isArray(v) ? v.filter((e) => e && (e.k === "b" || e.k === "w") && e.n) : DEFAULT_TABLES.map((e) => ({ ...e }));
}

/* ---------- 진행 중 장면표 ----------
 * 시나리오가 장마다 다른 장면표를 쓸 때: GM 이 표들을 세션 도우미에 등록해 두고 '지금 쓸 표'만 바꾼다.
 * 플레이어 화면에는 '장면표' 하나만 보이고, 굴리면 지금 표로 굴려 채팅에도 '장면표'라고만 나온다 (표 이름·내용은 드러나지 않는다).
 * 표 내용은 월드 설정 v3Session.sceneTables 에 있다 (롤테이블 문서가 아니라서 플레이어 목록에 나타나지 않는다). */
const sessionCfg = () => { try { return game.settings.get("magicalogia", "v3Session") ?? {}; } catch (e) { return {}; } };
export const getSceneTables = () => (Array.isArray(sessionCfg().sceneTables) ? sessionCfg().sceneTables : []);
export const activeSceneTable = () => { const l = getSceneTables(), id = sessionCfg().sceneTable; return l.find((t) => t.id === id) ?? l[0] ?? null; };

/** '■이름 / 1:본문 / 2:본문 …' 텍스트에서 표들을 뽑는다 (본문이 여러 줄이면 이어 붙인다) */
export function parseSceneTables(text) {
  const out = []; let cur = null, last = null;
  for (const raw of String(text ?? "").replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trim(); if (!line) continue;
    const h = line.match(/^[■◆●]\s*(.+)$/), e = line.match(/^(\d+)\s*[:：.]\s*(.*)$/);
    if (h) { cur = { name: h[1].trim(), entries: [] }; out.push(cur); last = null; continue; }
    if (e) { cur ??= (out[out.push({ name: "장면표", entries: [] }) - 1]); last = { roll: Number(e[1]), text: e[2].trim() }; cur.entries.push(last); continue; }
    if (last) last.text += (last.text ? " " : "") + line;
  }
  return out.filter((t) => t.entries.length);
}

/**
 * 월드 롤테이블을 진행 중 장면표 꼴로 바꾼다. 범위(예: 1~2)는 번호마다 같은 본문으로 펼친다.
 * 굴리는 주사위는 롤테이블의 공식을 그대로 쓴다. 본문의 HTML 태그는 떼고 글자만 남긴다.
 */
export function sceneTableFromRollTable(table) {
  const plain = (h) => { const d = document.createElement("div"); d.innerHTML = String(h ?? ""); return d.textContent.replace(/\s+/g, " ").trim(); };
  const entries = [];
  for (const r of table.results.contents) {
    const [lo, hi] = r.range ?? [];
    const text = plain(r.text);
    for (let n = Number(lo); n <= Number(hi); n++) entries.push({ roll: n, text });
  }
  entries.sort((a, b) => a.roll - b.roll);
  const dice = String(table.formula || "").replace(/\s+/g, "").toUpperCase();
  return { name: table.name, entries, ...(dice ? { dice } : {}) };
}

async function rollScene(actor, theme) {
  const t = activeSceneTable();
  if (!t?.entries?.length) return ui.notifications.warn("장면표가 정해져 있지 않습니다. GM 에게 요청하세요.");
  // 2~12 로 번호가 매겨진 표(룰북 장면표)는 2D6, 그 밖에는 가장 큰 번호만큼의 면을 가진 주사위 하나
  const nums = t.entries.map((e) => e.roll), lo = Math.min(...nums), hi = Math.max(...nums);
  const dice = t.dice || (lo === 2 && hi === 12 ? "2D6" : `1D${hi}`);
  return rollBuiltin(actor, { name: "장면표", dice, entries: t.entries, note: "" }, theme);
}

/** 시트 드롭다운용 */
export async function tableOptions() {
  const db = await loadBuiltin();
  const scene = getSceneTables().length ? [{ value: "s:", name: "장면표", missing: false }] : [];
  return [...scene, ...getConfig().filter((e) => !(e.k === "b" && e.n === "장면표 (기본)" && scene.length)).map((e) => ({
    value: `${e.k}:${e.n}`,
    name: e.n,
    missing: e.k === "b" ? !db.tables.some((t) => t.name === e.n) : !game.tables?.getName(e.n)
  }))];
}

/** 드롭다운 값("b:이름" / "w:이름")으로 굴린다 */
export async function rollConfigured(actor, value, theme = "rulebook") {
  const k = value.slice(0, 1), name = value.slice(2);
  if (k === "s") return rollScene(actor, theme);
  if (k === "w") {
    const table = game.tables?.getName(name);
    if (!table) return ui.notifications.warn(`'${escapeHTML(name)}' 롤테이블이 없습니다. 같은 이름의 롤테이블을 만들어 주세요.`);
    return table.draw();
  }
  const db = await loadBuiltin();
  const table = db.tables.find((t) => t.name === name);
  if (!table) return ui.notifications.warn(`'${escapeHTML(name)}' 표를 찾지 못했습니다. data/tables.json 을 확인하세요.`);
  return rollBuiltin(actor, table, theme);
}

const diceNumbers = (roll) => (roll.dice[0]?.results ?? []).map((r) => r.result);

export async function rollBuiltin(actor, table, theme) {
  const grid = table.dice === "1D6x1D6";
  const roll = new Roll(grid ? "2d6" : table.dice.toLowerCase());
  await roll.evaluate();
  const nums = diceNumbers(roll);
  const d6 = /D6$/i.test(table.dice); // 눈 그림은 6면체만

  let text = "", total = roll.total, col = "", note = table.note ?? "", hideTotal = false, entryRoll = roll.total;
  if (grid) {
    const colIdx = nums[0] <= 3 ? 0 : 1;
    const row = table.entries.find((e) => e.roll === nums[1]);
    text = row?.cells?.[colIdx] ?? "";
    col = `${nums[0]} → ${table.cols?.[colIdx] ?? ""} · 행 ${nums[1]}`;
    hideTotal = true;
  } else {
    text = table.entries.find((e) => e.roll === entryRoll)?.text ?? "(해당 항목 없음)";
  }

  const content = await renderTemplate("systems/magicalogia/templates/sheet-v3/roll-table-card.html", {
    theme, actorName: actor?.name ?? "", title: table.name, formula: roll.formula,
    dice: d6 ? nums.map((n) => ({ pips: PIPS[n] })) : [], total, hideTotal, col, text, note
  });
  const chatData = {
    user: game.user.id,
    speaker: ChatMessage.getSpeaker({ actor }),
    content, rolls: [roll],
    flags: { magicalogia: { v3Roll: { title: table.name, total, outcome: "success" } } }
  };
  ChatMessage.applyRollMode(chatData, game.settings.get("core", "rollMode"));
  if (!game.dice3d) chatData.sound = CONFIG.sounds.dice;
  return ChatMessage.create(chatData);
}

/** GM 용 설정 창: 보일 표 고르기 / 순서 바꾸기 / 월드 롤테이블 이름 추가 */
export class TablesConfigApp extends FormApplication {
  constructor(options = {}) {
    super(options);
    this.list = getConfig();
  }

  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      id: "mglg-tables-config",
      title: "시트 v3 · 각종 표 구성",
      template: "systems/magicalogia/templates/sheet-v3/tables-config.html",
      classes: ["mglg-tables-config"],
      width: 640, height: 640, resizable: true, closeOnSubmit: false, submitOnChange: false,
      scrollY: [".mglg-tc-col"]   // 체크·순서 바꾸기로 다시 그려도 목록 스크롤 위치를 지킨다
    });
  }

  /** 값은 저장 버튼에서 직접 설정에 쓴다. 폼 제출(Enter 등)은 아무것도 하지 않는다. */
  async _updateObject() {}

  async getData() {
    const db = await loadBuiltin();
    const has = new Set(this.list.map((e) => `${e.k}:${e.n}`));
    const groups = (db.groups ?? []).map((g) => ({
      name: g,
      tables: db.tables.filter((t) => t.group === g).map((t) => ({ name: t.name, dice: t.dice, on: has.has(`b:${t.name}`) }))
    })).filter((g) => g.tables.length);
    const worldTables = (game.tables?.contents ?? []).map((t) => t.name).sort((a, b) => a.localeCompare(b, "ko"))
      .map((name) => ({ name, on: has.has(`w:${name}`) }));
    return {
      list: this.list.map((e, i) => ({
        i, k: e.k, name: e.n, world: e.k === "w", first: i === 0, last: i === this.list.length - 1,
        missing: e.k === "b" ? !db.tables.some((t) => t.name === e.n) : !game.tables?.getName(e.n)
      })),
      groups, worldTables, hasBuiltin: db.tables.length > 0
    };
  }

  activateListeners(html) {
    super.activateListeners(html);
    const toggle = (k, n, on) => {
      const idx = this.list.findIndex((e) => e.k === k && e.n === n);
      if (on && idx < 0) this.list.push({ k, n });
      if (!on && idx >= 0) this.list.splice(idx, 1);
      this.render();
    };
    html.find("input.mglg-tc-toggle").on("change", (ev) => toggle(ev.currentTarget.dataset.k, ev.currentTarget.dataset.n, ev.currentTarget.checked));
    html.find(".mglg-tc-remove").on("click", (ev) => { this.list.splice(Number(ev.currentTarget.dataset.i), 1); this.render(); });
    html.find(".mglg-tc-up, .mglg-tc-down").on("click", (ev) => {
      const i = Number(ev.currentTarget.dataset.i), j = i + (ev.currentTarget.classList.contains("mglg-tc-up") ? -1 : 1);
      if (j < 0 || j >= this.list.length) return;
      [this.list[i], this.list[j]] = [this.list[j], this.list[i]];
      this.render();
    });
    html.find(".mglg-tc-add-name").on("click", () => {
      const n = String(html.find(".mglg-tc-input").val() || "").trim();
      if (!n) return;
      if (!this.list.some((e) => e.k === "w" && e.n === n)) this.list.push({ k: "w", n });
      this.render();
    });
    html.find(".mglg-tc-reset").on("click", () => { this.list = DEFAULT_TABLES.map((e) => ({ ...e })); this.render(); });
    html.find(".mglg-tc-all").on("click", async () => {
      const db = await loadBuiltin();
      this.list = [...this.list.filter((e) => e.k === "w"), ...db.tables.map((t) => ({ k: "b", n: t.name }))];
      this.render();
    });
    html.find(".mglg-tc-none").on("click", () => { this.list = this.list.filter((e) => e.k === "w"); this.render(); });
    html.find(".mglg-tc-save").on("click", async () => {
      await game.settings.set("magicalogia", "v3Tables", this.list);
      ui.notifications.info("각종 표 구성을 저장했습니다.");
      this.close();
    });
  }
}
