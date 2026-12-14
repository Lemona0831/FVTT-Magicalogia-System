/**
 * 원형 토큰 소환 / 이펙트 마커 (Roll20 magicalogia_summon 에 해당).
 *  - 소환: 「(특기)의 (타입)」 토큰을 현재 장면에 만든다. 기본 이펙트(룰북 데이터, data/archetypes.json 이 있을 때)와 추가 이펙트를 합산.
 *  - 이펙트 표시: 블록은 토큰 막대(system.mana 를 빌려 씀), 나머지는 숫자가 그려진 마커 이미지를 토큰 효과 아이콘으로 붙인다.
 *  - 토큰은 모든 플레이어가 소유자인 공용 액터 "원형" 을 쓴다 (누구나 끌 수 있게). 만드는 것은 GM 클라이언트(소켓).
 * 이미지는 assets/archetype/ (설치본에만 둔다 — .gitignore 참고).
 */
import { escapeHTML } from "./escape.js";
import { ownerLabel } from "./archetype-owner.js";

const ASSET = "systems/magicalogia/assets/archetype";
const DATA_URL = "systems/magicalogia/data/archetypes.json";

export const TYPES = [
  ["정령", "spirit"], ["마검", "blade"], ["악몽", "nightmare"], ["기사", "knight"], ["처녀", "maiden"],
  ["전차", "chariot"], ["마왕", "demonking"], ["군단", "legion"], ["왕국", "kingdom"], ["마신", "god"], ["나락문", "gate"]
].map(([name, img]) => ({ name, img }));

/** 이펙트 정의. kw: 입력 별칭, max/min: 마커 이미지가 있는 숫자 범위, bar: 토큰 막대 표시, noNum: 숫자 없음 */
export const EFFECTS = {
  block:      { label: "블록",       kw: ["block", "bl", "블록", "블"], bar: true },
  damage:     { label: "추가 대미지", kw: ["damage", "da", "추가대미지", "대미지", "추가데미지", "데미지", "추댐", "추뎀", "추"], min: 1, max: 9, color: false },
  boost:      { label: "부스트",     kw: ["boost", "bo", "부스트", "부슽", "부"], min: 1, max: 6, color: true },
  cast:       { label: "캐스트",     kw: ["cast", "ca", "캐스트", "캐슽", "캐"], noNum: true, color: true },
  mana:       { label: "마나",       kw: ["mana", "ma", "마나", "마"], min: 1, max: 4, color: false },
  word:       { label: "워드",       kw: ["word", "wo", "워드", "워"], min: 4, max: 7, color: true },
  minus:      { label: "마이너스",   kw: ["minus", "mi", "마이너스", "-"], min: 1, max: 6, color: true },
  plus:       { label: "플러스",     kw: ["plus", "pl", "플러스", "플", "+"], min: 1, max: 6, color: true },
  spellguard: { label: "스펠가드",   kw: ["spellguard", "sp", "스펠가드", "가드", "스", "가"], min: 1, max: 4, color: true }
};

/** "블록2, 추댐1 부스트" → { block:2, damage:1, boost:1 } (같은 이펙트는 합산, 숫자 없으면 1) */
export function parseEffects(str) {
  const out = {};
  for (const part of String(str ?? "").split(/[,，\s]+/).filter(Boolean)) {
    const m = part.match(/^(.*?)(\d*)$/);
    const word = m[1].toLowerCase(), num = m[2] ? Number(m[2]) : null;
    const key = Object.keys(EFFECTS).find((k) => EFFECTS[k].kw.includes(word) || k === word);
    if (!key) continue;
    const def = EFFECTS[key];
    out[key] = def.noNum ? 1 : (out[key] ?? 0) + (num ?? 1);
  }
  return out;
}
export const effectsToString = (fx) => Object.entries(fx).filter(([, n]) => n > 0)
  .map(([k, n]) => EFFECTS[k].label + (EFFECTS[k].noNum ? "" : n)).join(", ");

const plain = (s) => String(s ?? "").replace(/<[^>]+>/g, " ");
/** 소환 장서 → 원형 타입 후보: 이름 → 분류 → 설명 순으로 보고, 처음 찾은 곳의 타입들을 나온 순서대로 */
export function summonTypeCandidates({ name, cls, desc } = {}) {
  for (const src of [name, cls, desc]) {
    const t = plain(src);
    const hits = TYPES.map((x) => ({ n: x.name, i: t.indexOf(x.name) })).filter((h) => h.i >= 0).sort((a, b) => a.i - b.i).map((h) => h.n);
    if (hits.length) return hits;
  }
  return [];
}
/** 소환 장서 설명의 【…】 표기 중 이펙트로 읽히는 것 → "블록1, 부스트2" (없으면 "") */
export function summonEffectsText(desc) {
  const fx = parseEffects([...plain(desc).matchAll(/【([^】]+)】/g)].filter((m) => Object.keys(parseEffects(m[1])).length).map((m) => m[1].replace(/\s+/g, "")).join(","));
  return effectsToString(fx);
}
/** 원형을 놓을 자리: 캐릭터 토큰 오른쪽 옆. 이미 부른 원형이 n 개면 그만큼 더 오른쪽 (px) */
export function summonSpot(tok, g, n = 0, size = archSize(g)) {
  return { x: Math.round(tok.x + (Number(tok.width) || 1) * g + (n * size.width + 0.25) * g), y: Math.round(tok.y) };
}

let _db = null;
export async function loadArchetypes() {
  if (_db) return _db;
  try { const r = await fetch(DATA_URL); if (!r.ok) throw new Error(r.status); _db = await r.json(); }
  catch (e) { console.warn("magicalogia | data/archetypes.json 을 불러오지 못했습니다 (기본 이펙트 없음)", e); _db = { types: [] }; }
  return _db;
}
export const baseEffects = async (type) => (await loadArchetypes()).types.find((t) => t.name === type)?.effects ?? "";

function markerSrc(key, n, color) {
  const d = EFFECTS[key];
  const c = color === "b" ? "b" : "w";
  if (key === "cast") return `${ASSET}/m/cast-${c}.png`;
  if (key === "mana" || key === "damage") return `${ASSET}/m/${key}-${n}.png`;
  return `${ASSET}/m/${key}-${c}-${n}.png`;
}

/**
 * 원형 토큰 모양. 카드 이미지(440×440)는 가운데 304×440 만 카드이고 양옆이 투명하다.
 *  - 크기(칸): 월드 설정 '원형 토큰 크기'. 비워 두면 자동 = 화면에서 카드 높이가 약 140px 가 되는 칸 수.
 *    맵시트(35px 격자)에서는 3×4칸(105×140px) — 맵시트 Archetype 칸의 높이(140px)와 같다. 100px 격자면 1×1.5칸
 *  - 이미지는 카드가 토큰 안을 꽉 채우도록(넘치지 않게) 키운다 (cardRect 와 같은 계산)
 *  - 막대·이펙트 마커·이름 글자는 격자가 아니라 카드 크기를 기준으로 그린다 (격자가 작아도 읽히게)
 */
export const CARD_RATIO = 304 / 440;                    // 카드 폭 / 높이
const CARD_PX = 140;                                    // 자동 크기에서 카드 높이 목표 (px)
const half = (x) => Math.round(x * 2) / 2;

/** "3x4" "3×4" "3 4" → {width:3,height:4}. 비었거나 잘못되면 null (= 자동) */
export function parseArchSize(v) {
  const m = String(v ?? "").trim().match(/^(\d+(?:\.\d+)?)\s*[x×X*,\s]\s*(\d+(?:\.\d+)?)$/);
  if (!m) return null;
  const w = Number(m[1]), h = Number(m[2]);
  return w >= 0.5 && h >= 0.5 && w <= 20 && h <= 20 ? { width: w, height: h } : null;
}
/** 격자 크기 g(px)에서 자동 크기 (칸) */
export function autoArchSize(g = 100) {
  const height = Math.max(1.5, half(CARD_PX / g));
  return { width: Math.max(1, half(height * CARD_RATIO)), height };
}
function settingSize() { try { return parseArchSize(game.settings.get("magicalogia", "archetypeSize")); } catch (e) { return null; } }
export const archSize = (g = 100, set = settingSize()) => set ?? autoArchSize(g);

/** 토큰 안에서 카드가 차지하는 칸 (px, 토큰 왼쪽 위 기준) */
export function cardRect(width, height) {
  const h = Math.min(height, width / CARD_RATIO), w = h * CARD_RATIO;
  return { x: (width - w) / 2, y: (height - h) / 2, width: w, height: h };
}
/** 이미지 배율: contain 으로 정사각형(짧은 변)에 맞춘 뒤, 카드가 토큰을 채우도록 */
export function cardScale(width, height) {
  const side = Math.min(width, height), c = cardRect(width, height);
  return Math.round((c.height / side) * 1000) / 1000;
}
/** 토큰 데이터 (칸 크기·이미지 배율·이름 글자 크기). size 를 주지 않으면 설정 또는 자동 */
export function archTokenData(g = 100, size = archSize(g)) {
  const w = size.width * g, h = size.height * g, card = cardRect(w, h), k = cardScale(w, h);
  return {
    width: size.width, height: size.height, texture: { fit: "contain", scaleX: k, scaleY: k },
    fontSize: Math.max(11, Math.round(card.height * 0.11))   // 카드 높이 140px → 15px
  };
}
/** 막대 높이 (px): 카드 높이 기준 */
export const barHeight = (card) => Math.max(8, Math.round(card.height * 0.08));

/** 맞춰야 하는 예전 원형 토큰인가: 처음의 70×140px, 1×2칸(e5c25d4), 1×1.5칸(265695a). 그 밖의 크기는 GM 이 정한 것으로 보고 둔다 */
export function isOldArchSize(t, g) {
  const near = (a, b) => Math.abs(a - b) < 0.01;
  if (near(t.width, 70 / g) && near(t.height, 140 / g)) return true;
  if (near(t.width, 1) && near(t.height, 2) && near(t.texture?.scaleX ?? 1, 1)) return true;
  return near(t.width, 1) && near(t.height, 1.5) && near(t.texture?.scaleX ?? 1, 1.447);
}

/**
 * 이펙트 마커 배치: 카드 그림을 가리지 않게 카드 오른쪽 가장자리 바로 바깥에 위에서부터 세로줄로 붙인다.
 * 크기는 카드 높이의 0.16배(140px → 22px). 한 줄에 카드 높이만큼 들어가고, 넘치면 오른쪽에 줄을 하나 더 늘린다.
 * 막대·블록 숫자(카드 아래쪽 안)와 이름표(토큰 아래)와 겹치지 않는다
 * @returns {{x:number,y:number,size:number}[]} 토큰 왼쪽 위 기준 위치
 */
export function markerLayout(n, width, height) {
  const card = cardRect(width, height);
  const size = Math.max(14, Math.round(card.height * 0.16)), gap = 1, step = size + gap;
  const rows = Math.max(1, Math.floor((card.height + gap) / step));
  const x0 = card.x + card.width + gap;
  return Array.from({ length: n }, (_, i) => ({ x: x0 + Math.floor(i / rows) * step, y: card.y + (i % rows) * step, size }));
}

/** 원형 토큰을 지금 크기(설정 또는 자동)로 맞춘다 (왼쪽 위 위치는 그대로). 접속한 GM 한 명만, 바꿀 게 있을 때만
 *  all = false: 예전 기본 모양만 (손으로 바꾼 크기는 둔다) / true: 모두 (설정을 바꿨을 때) */
async function resizeArchetypes(all = false) {
  if (!game.user.isGM || game.users.activeGM?.id !== game.user.id) return;
  for (const sc of game.scenes) {
    const g = sc.grid.size || 100, want = archTokenData(g);
    const ups = sc.tokens.filter((t) => t.getFlag("magicalogia", "archetype") && (all || isOldArchSize(t, g)))
      .filter((t) => t.width !== want.width || t.height !== want.height || t.texture.scaleX !== want.texture.scaleX || t.fontSize !== want.fontSize)
      .map((t) => ({ _id: t.id, ...want }));
    if (ups.length) await sc.updateEmbeddedDocuments("Token", ups, { animate: false });
  }
}
Hooks.once("init", () => {
  game.settings.register("magicalogia", "archetypeSize", {
    name: "원형 토큰 크기",
    hint: "새로 소환하는 원형 토큰의 크기(칸 단위, 가로x세로, 예: 3x4). 비워 두면 격자에 맞춰 자동으로 정합니다 (35px 격자면 3x4, 100px 격자면 1x1.5). 바꾸면 이미 놓인 원형도 이 크기로 맞춥니다.",
    scope: "world", config: true, type: String, default: "",
    onChange: () => resizeArchetypes(true).catch((e) => console.warn("magicalogia | 원형 토큰 크기를 맞추지 못했습니다", e))
  });
});
Hooks.once("ready", () => resizeArchetypes(false).catch((e) => console.warn("magicalogia | 원형 토큰 크기를 맞추지 못했습니다", e)));

/* ---------- 공용 액터 ---------- */
async function ensureActor() {
  let a = game.actors.find((x) => x.getFlag("magicalogia", "archetypeActor"));
  if (a) return a;
  a = await Actor.create({
    name: "원형", type: "character", img: `${ASSET}/tokens/back.png`,
    ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER },
    flags: { magicalogia: { archetypeActor: true } }
  });
  ui.notifications.info("'원형' 액터를 만들었습니다 (원형 토큰이 쓰는 공용 액터). 지우지 마세요.");
  return a;
}

/* ---------- 이펙트 표시 ---------- */
export async function applyEffects(token, fx, color) {
  const actor = token.actor; if (!actor) return;
  const old = actor.effects.filter((e) => e.getFlag("magicalogia", "archetypeFx")).map((e) => e.id);
  if (old.length) await actor.deleteEmbeddedDocuments("ActiveEffect", old);
  const docs = [];
  for (const [key, n] of Object.entries(fx)) {
    const d = EFFECTS[key]; if (!d || d.bar || !(n > 0)) continue;
    if (!d.noNum && (n < d.min || n > d.max)) { ui.notifications.warn(`${d.label}${n}: 마커 이미지가 ${d.min}~${d.max} 범위만 있어 표시하지 않습니다.`); continue; }
    docs.push({ name: d.label + (d.noNum ? "" : n), img: markerSrc(key, n, color), statuses: [`mglg-${key}`], flags: { magicalogia: { archetypeFx: true } } });
  }
  if (docs.length) await actor.createEmbeddedDocuments("ActiveEffect", docs);
  const block = fx.block ?? 0;
  await token.update({
    "flags.magicalogia.archetype.effects": fx, "flags.magicalogia.archetype.color": color,
    "delta.system.mana.value": block, "delta.system.mana.max": block,
    displayBars: block > 0 ? CONST.TOKEN_DISPLAY_MODES.ALWAYS : CONST.TOKEN_DISPLAY_MODES.NONE
  });
}

/* ---------- 소환 ---------- */
/** 요청자(누구든) → GM 이 만든다. {skill,type,effects(문자열),color,x,y,ownerActor(부른 캐릭터 액터 id, 없어도 됨)} */
export function summon(req) {
  const data = { ...req, owner: game.user.id, sceneId: canvas.scene?.id };
  if (!data.sceneId) return ui.notifications.warn("보이는 장면이 없습니다.");
  const c = canvas.stage?.pivot;
  if (data.x == null && c) { data.x = c.x + (Math.random() - 0.5) * 200; data.y = c.y + (Math.random() - 0.5) * 200; }
  if (game.user.isGM) return gmSummon(data);
  const gm = game.users.activeGM;
  if (!gm) return ui.notifications.warn("GM 이 접속해 있어야 소환할 수 있습니다.");
  game.socket.emit("system.magicalogia", { id: "v3plot", sender: game.user.id, receiver: gm.id, data: { op: "summon", ...data } });
}

export async function gmSummon({ skill, type, effects, color, x, y, sceneId, owner, ownerActor }) {
  const sc = game.scenes.get(sceneId); if (!sc) return;
  const t = TYPES.find((v) => v.name === type); if (!t) return ui.notifications.warn(`알 수 없는 원형 타입: ${escapeHTML(type)}`);
  const actor = await ensureActor();
  const g = sc.grid.size || 100;
  const fx = parseEffects(`${await baseEffects(type)},${effects ?? ""}`);
  const name = skill ? `${skill}의 ${type}` : type;
  const [tok] = await sc.createEmbeddedDocuments("Token", [{
    name, actorId: actor.id, actorLink: false, x: Math.round(x ?? 0), y: Math.round(y ?? 0), ...archTokenData(g),
    texture: { ...archTokenData(g).texture, src: `${ASSET}/tokens/${t.img}.png` }, displayName: CONST.TOKEN_DISPLAY_MODES.ALWAYS, disposition: 0, lockRotation: true,
    bar1: { attribute: "mana" }, sight: { enabled: false },
    flags: { magicalogia: { archetype: { skill: skill ?? "", type, effects: fx, color: color === "b" ? "b" : "w", owner, ...(ownerActor ? { ownerActor } : {}) } } }
  }]);
  if (tok) await applyEffects(tok, fx, color === "b" ? "b" : "w");
  ChatMessage.create({ content: `<div class="mglg-sess-chat"><b>원형 소환</b> · ${escapeHTML(name)}${Object.keys(fx).length ? `<br><span>${escapeHTML(effectsToString(fx))}</span>` : ""}</div>`, speaker: { alias: "세션" } });
}

/** 선택된(또는 지정) 원형 토큰들 */
export const selectedArchetypes = () => (canvas.tokens?.controlled ?? []).map((t) => t.document).filter((d) => d.getFlag("magicalogia", "archetype"));

/** GM: 선택한 원형의 이펙트를 입력한 내용으로 바꾼다 */
export async function editEffects(token, text) {
  if (!game.user.isGM) return;
  const a = token.getFlag("magicalogia", "archetype");
  await applyEffects(token, parseEffects(text), a?.color ?? "w");
}

export async function removeArchetypes(tokens) {
  if (!game.user.isGM || !tokens.length) return;
  await tokens[0].parent.deleteEmbeddedDocuments("Token", tokens.map((t) => t.id));
}

/* ---------- 블록 막대 위에 "현재/최대" 숫자 표시 ---------- */
Hooks.on("refreshToken", (token) => {
  try {
    const bars = token.bars; if (!bars) return;
    const old = bars.getChildByName?.("mglgBarText");
    const isArch = token.document.getFlag("magicalogia", "archetype");
    const bar = bars.bar1;
    if (!isArch || !bar || !bar.visible || !bars.visible) { if (old) old.visible = false; return; }
    const m = token.actor?.system?.mana; if (!m) return;
    // 코어 막대(격자 크기 기준)를 카드 아래쪽 안에 카드 폭·카드 기준 높이로 다시 그린다
    const { width, height } = token.getSize(), card = cardRect(width, height), bh = barHeight(card);
    const pct = Math.clamp(Number(m.value) || 0, 0, m.max) / (m.max || 1);
    bar.clear().lineStyle(1, 0x000000, 1).beginFill(0x000000, 0.5).drawRoundedRect(0, 0, card.width, bh, 3)
      .beginFill(Color.fromRGB([1 - pct / 2, pct, 0]), 1).drawRoundedRect(0, 0, pct * card.width, bh, 2).endFill();
    bar.position.set(card.x, card.y + card.height - bh);
    const txt = `${m.value}/${m.max}`;
    let t = old;
    if (!t) {
      t = new PIXI.Text(txt, new PIXI.TextStyle({ fontFamily: "Signika, sans-serif", fontWeight: "bold", fill: "#ffffff", stroke: "#000000", strokeThickness: 3 }));
      t.name = "mglgBarText"; t.anchor.set(0.5, 0.5);
      bars.addChild(t);
    }
    t.text = txt; t.visible = true;
    const b = bar.getLocalBounds();
    t.style.fontSize = Math.max(10, b.height * 0.95);
    t.position.set(bar.x + b.x + b.width / 2, bar.y + b.y + b.height / 2);
  } catch (e) { /* 표시만 못 할 뿐 */ }
});

/* ---------- 원형 토큰의 이름표 ---------- */
// 코어도 토큰 폭에서 줄을 바꾸지만 띄어쓰기가 없으면 바꾸지 못해 옆 원형 이름과 붙어 보인다. 글자 단위로도 바꾼다
Hooks.on("refreshToken", (token, flags) => {
  try {
    if (!(flags?.refreshNameplate || flags?.refreshSize) || !token.document.getFlag("magicalogia", "archetype") || !token.nameplate) return;
    const { width } = token.getSize();
    const st = token.nameplate.style;
    if (st.wordWrapWidth !== width || !st.breakWords) { st.wordWrap = true; st.breakWords = true; st.wordWrapWidth = width; }
  } catch (e) { /* 표시만 못 할 뿐 */ }
});

/* ---------- 마우스를 올리면 주인 표시 ---------- */
// 평소에는 아무것도 없고, 올린 동안만 카드 위쪽 바깥에 작게 "주인: 캐릭터" (ownerActor, 예전 토큰은 부른 사용자)
Hooks.on("hoverToken", (token, hovered) => {
  try {
    const a = token.document.getFlag("magicalogia", "archetype");
    let tag = token.getChildByName?.("mglgOwnerTag");
    if (!a || !hovered) { if (tag) tag.visible = false; return; }
    const text = ownerLabel(a, game.actors.get(a.ownerActor ?? "")?.name ?? "", game.users.get(a.owner ?? "")?.name ?? "");
    if (!text) { if (tag) tag.visible = false; return; }
    const { width, height } = token.getSize(), card = cardRect(width, height);
    if (!tag) {
      tag = new PIXI.Text(text, new PIXI.TextStyle({ fontFamily: "Signika, sans-serif", fill: "#ffffff", stroke: "#000000", strokeThickness: 3 }));
      tag.name = "mglgOwnerTag"; tag.anchor.set(0.5, 1); tag.zIndex = 10;
      token.addChild(tag);
    }
    tag.text = text; tag.visible = true;
    tag.style.fontSize = Math.max(11, Math.round(card.height * 0.09));
    tag.position.set(card.x + card.width / 2, card.y - 2);
  } catch (e) { /* 표시만 못 할 뿐 */ }
});

/* ---------- 원형 토큰의 이펙트 마커 위치 ---------- */
// 코어는 마커를 토큰 왼쪽 위 안쪽에 그려 카드 그림을 가린다. 원형 토큰은 바깥 오른쪽 세로줄로 옮긴다 (markerLayout)
Hooks.on("refreshToken", (token, flags) => {
  try {
    if (!flags?.refreshEffects || !token.document.getFlag("magicalogia", "archetype")) return;
    const fx = token.effects, bg = fx?.bg; if (!bg) return;
    const { width, height } = token.getSize();
    const icons = fx.children.filter((e) => e !== bg && e !== fx.overlay);
    const spots = markerLayout(icons.length, width, height);
    bg.clear().beginFill(0x000000, 0.4).lineStyle(1, 0x000000);
    icons.forEach((e, i) => {
      const { x, y, size } = spots[i];
      e.width = e.height = size; e.x = x; e.y = y;
      bg.drawRoundedRect(x, y, size, size, 2);
    });
    bg.endFill();
  } catch (e) { /* 표시만 못 할 뿐 */ }
});
