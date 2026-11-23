/**
 * 플롯 보드: 맵 위 4구역(A/B 대표·입회) + 주사위 타일.
 *  - 구역 = 장면의 그리기(Drawing) 사각형. 플래그 magicalogia.zone 에 구역 키를 저장한다. (GM 이 버튼을 눌렀을 때만 만든다)
 *  - 주사위 = 장면의 토큰(Token, "플롯 주사위" 액터 사용 — 플레이어도 끌 수 있게). 플래그 magicalogia.die = { zone, kind, owner, revealed, face? }.
 *    공개 전에는 눈을 타일 데이터에 쓰지 않는다 → GM 브라우저(localStorage)에만 보관해 다른 플레이어에게 새지 않게 한다.
 *  - 플레이어는 타일을 직접 만들 수 없으므로 소켓으로 GM 에게 요청한다 (GM 이 접속해 있어야 한다).
 *  - 비교 계산은 plot-logic.js (룰북 기준). Roll20 match_dice 의 4구역 구성은 따르되, 공격/방어를 나눠서 계산한다.
 */
import { resolveClash } from "./plot-logic.js";
import { gmSummon } from "./archetype.js";
import { gmSlips } from "./slip.js";
import { escapeHTML } from "./escape.js";
import { normalizeOrder, nextDelegate, isOut } from "./delegate-order.js";

const IMG = "systems/magicalogia/assets/plot/dice";
// 구역은 고정: A = 플레이어 쪽, B = 에너미(마스터) 쪽. 선공/후공은 라운드마다 달라지므로 구역과 별개로 지정한다.
export const SIDE = { A: "플레이어", B: "에너미" };
export const ZONES = [
  { key: "A_delegate", side: "A", role: "delegate", label: "플레이어 대표", color: "#ff4f93" },
  { key: "A_observer", side: "A", role: "observer", label: "플레이어 입회", color: "#ff9ec4" },
  { key: "B_delegate", side: "B", role: "delegate", label: "에너미 대표", color: "#2f6fd0" },
  { key: "B_observer", side: "B", role: "observer", label: "에너미 입회", color: "#7fb0f0" }
];
const DIE_SIZE = 70;
const SECRET_KEY = "magicalogia.plotSecrets";
const faceImg = (f) => `${IMG}/${f}.png`;
const KIND_IMG = { back: `${IMG}/back.png`, random: `${IMG}/random.png`, focus: `${IMG}/focus.png` };

/* ---------- GM 쪽 비밀(공개 전 눈) 보관 ---------- */
const readSecrets = () => { try { return JSON.parse(localStorage.getItem(SECRET_KEY)) ?? {}; } catch (e) { return {}; } };
const writeSecrets = (o) => { try { localStorage.setItem(SECRET_KEY, JSON.stringify(o)); } catch (e) { /* 저장 불가 */ } };

const scene = () => canvas?.scene ?? game.scenes?.viewed ?? null;
const dieOf = (t) => t.getFlag("magicalogia", "die");
/** 토큰의 width/height 는 칸 단위 → 중심 좌표(px) */
const center = (t) => { const g = t.parent?.grid?.size || 100; return { cx: t.x + (t.width * g) / 2, cy: t.y + (t.height * g) / 2 }; };

/** 플롯 주사위 토큰이 쓰는 액터. 모든 플레이어가 소유자라서 누구나 주사위를 끌 수 있다. (GM 이 처음 쓸 때 한 번 만든다) */
async function ensureDiceActor() {
  let a = game.actors.find((x) => x.getFlag("magicalogia", "plotDiceActor"));
  if (a) return a;
  a = await Actor.create({
    name: "플롯 주사위", type: "character", img: KIND_IMG.back,
    ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER },
    flags: { magicalogia: { plotDiceActor: true } }
  });
  ui.notifications.info("'플롯 주사위' 액터를 만들었습니다 (플레이어가 주사위 토큰을 끌 수 있게 하는 용도). 지우지 마세요.");
  return a;
}

export function getZones(sc = scene()) {
  // 같은 이름의 구역을 여러 개 둘 수 있다 (입회인마다 칸을 따로 까는 식). 키 → 드로잉 배열
  const map = {};
  for (const d of sc?.drawings?.contents ?? []) {
    const key = d.getFlag("magicalogia", "zone");
    if (key) (map[key] ??= []).push(d);
  }
  return map;
}
export const hasZones = (sc = scene()) => { const m = getZones(sc); return ZONES.every((z) => m[z.key]?.length); };

const zoneRect = (d) => ({ x: d.x, y: d.y, w: d.shape.width, h: d.shape.height });
const inside = (r, px, py) => px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;

/** GM: 현재 장면에 4구역을 만든다. 이미 있는 구역은 건드리지 않는다. */
export async function createZones() {
  if (!game.user.isGM) return ui.notifications.warn("GM 만 구역을 만들 수 있습니다.");
  const sc = scene();
  if (!sc) return ui.notifications.warn("보이는 장면이 없습니다.");
  const have = getZones(sc);
  const g = sc.grid.size || 100;
  const rect = sc.dimensions?.sceneRect ?? { x: 0, y: 0, width: sc.width, height: sc.height };
  const cx = rect.x + rect.width / 2, cy = rect.y + rect.height / 2;
  const W = 7 * g, H = { delegate: 3 * g, observer: 2 * g };
  const gap = g;
  const layout = {
    A_delegate: [cx - W - gap / 2, cy - H.delegate - gap / 2],
    A_observer: [cx - W - gap / 2, cy + gap / 2],
    B_delegate: [cx + gap / 2, cy - H.delegate - gap / 2],
    B_observer: [cx + gap / 2, cy + gap / 2]
  };
  const docs = ZONES.filter((z) => !have[z.key]?.length).map((z) => ({
    x: Math.round(layout[z.key][0]), y: Math.round(layout[z.key][1]),
    shape: { type: "r", width: W, height: H[z.role] },
    fillType: 1, fillColor: z.color, fillAlpha: 0.18,
    strokeWidth: 4, strokeColor: z.color, strokeAlpha: 0.9,
    text: z.label, fontSize: 28, textColor: "#ffffff", textAlpha: 0.8,
    flags: { magicalogia: { zone: z.key } }
  }));
  if (!docs.length) return ui.notifications.info("구역이 이미 있습니다.");
  await sc.createEmbeddedDocuments("Drawing", docs);
  ui.notifications.info("플롯 구역을 만들었습니다. 끌어서 위치와 크기를 바꿀 수 있습니다.");
}

/** GM: 구역과 주사위를 모두 지운다 */
export async function removeZones() {
  if (!game.user.isGM) return;
  const sc = scene(); if (!sc) return;
  const ids = sc.drawings.filter((d) => d.getFlag("magicalogia", "zone")).map((d) => d.id);
  if (ids.length) await sc.deleteEmbeddedDocuments("Drawing", ids);
  await clearDice();
}

/* ---------- 주사위 놓기 ---------- */
/** kind: "face"(눈 1~6 지정) | "random" | "focus" */
export function addDie({ zone, kind, face = null, areaId = null }) {
  if (!hasZones()) return ui.notifications.warn("이 장면에 플롯 구역이 없습니다. GM 에게 구역 만들기를 요청하세요.");
  if (!game.user.isGM) { zone = myZone(); areaId = null; } // 플레이어는 자기 역할의 구역에만 놓는다
  const data = { zone, kind, face, areaId, owner: game.user.id };
  if (game.user.isGM) return queueAddDie(data);
  const gm = game.users.activeGM;
  if (!gm) return ui.notifications.warn("GM 이 접속해 있어야 주사위를 놓을 수 있습니다.");
  game.socket.emit("system.magicalogia", { id: "v3plot", sender: game.user.id, receiver: gm.id, data: { op: "add", sceneId: scene().id, ...data } });
}

/** 구역 안에서 비어 있는 첫 칸 위치 (다른 주사위와 겹치지 않는 곳) */
function freeSlot(sc, zd, excludeId = null) {
  // 구역을 그리드 칸(한 칸 = 그리드 크기, 70px 보다 작으면 70px)으로 나눠 위→아래, 왼→오른 순으로 채운다.
  // 칸 안에서 주사위는 가운데에 둔다 → 맵 그림의 칸 표시(육각형 등)와 구역 왼쪽 위 모서리를 맞춰 두면 딱 맞는다.
  const size = DIE_SIZE, g = sc.grid.size || 100, cell = Math.max(g, size), r = zoneRect(zd);
  const cols = Math.max(1, Math.floor(r.w / cell));
  const off = (cell - size) / 2;
  const others = sc.tokens.filter((t) => dieOf(t) && t.id !== excludeId);
  for (let idx = 0; idx < 200; idx++) {
    const x = r.x + (idx % cols) * cell + off;
    const y = r.y + Math.floor(idx / cols) * cell + off;
    if (!others.some((t) => Math.abs(t.x - x) < size * 0.6 && Math.abs(t.y - y) < size * 0.6)) return { x, y };
  }
  return { x: r.x + off, y: r.y + off };
}

/* ---------- 대표 / 입회 역할 ----------
 * A 쪽은 플레이어 몫: GM 이 A 대표를 정하면 그 사람은 대표 구역, 나머지 플레이어는 입회 구역을 쓴다.
 * B 쪽은 GM 이 자유롭게 쓴다. 대표가 바뀌면 이미 놓인 주사위도 새 역할의 구역으로 옮긴다. */
export const getDelegate = (sc = scene()) => sc?.getFlag("magicalogia", "v3Delegate") || null;

/** 이번 라운드의 선공이 누구인지: "A"(플레이어) | "B"(에너미). 기본 플레이어. */
export const getFirst = (sc = scene()) => sc?.getFlag("magicalogia", "v3First") || "A";
export async function setFirst(side) {
  if (!game.user.isGM) return;
  const sc = scene(); if (!sc) return;
  await sc.setFlag("magicalogia", "v3First", side === "B" ? "B" : "A");
}

/** 이 사용자가 놓을 구역 키 (GM 은 null: 칸을 직접 고른다) */
export function myZone(userId = game.user.id) {
  if (game.users.get(userId)?.isGM) return null;
  const del = getDelegate();
  const side = "A";
  return !del || del === userId ? `${side}_delegate` : `${side}_observer`;
}
export function myRole(userId = game.user.id) {
  const z = myZone(userId);
  if (!z) return "GM";
  const name = SIDE.A;
  if (!getDelegate()) return `${name} 대표 (미지정)`;
  return `${name} ${z.endsWith("delegate") ? "대표" : "입회"}`;
}

/** 이미 놓인 플레이어 주사위를 현재 역할의 구역으로 옮긴다 */
async function relocatePlayers(sc) {
  const dice = sc.tokens.filter((t) => { const d = dieOf(t); return d && !game.users.get(d.owner)?.isGM; });
  for (const t of dice) {
    const d = dieOf(t), want = myZone(d.owner);
    if (!want || d.zone === want) continue;
    const zd = chooseArea(sc, want, d.owner);
    if (!zd) continue;
    const { x, y } = freeSlot(sc, zd, t.id);
    await t.update({ x, y, "flags.magicalogia.die.zone": want }, { mglgSnap: true });
  }
}

export async function setDelegate(userId) {
  if (!game.user.isGM) return;
  const sc = scene(); if (!sc) return;
  await sc.setFlag("magicalogia", "v3Delegate", userId || null);
  await relocatePlayers(sc);
}
/* ---------- 집단전: 플레이어 대표 자동 교대 ----------
 * 켜 두면 GM 의 '주사위 치우고 다음 라운드'(= 주사위 모두 치우기)를 라운드 경계로 삼아 순번의 다음 사람에게 대표를 넘긴다.
 * 순번·켜짐·라운드는 장면 플래그(v3DelegateOrder, v3Rotate, v3Round). 계산은 delegate-order.js. B(에너미) 쪽은 건드리지 않는다 */
const playerIds = () => game.users.filter((u) => !u.isGM).map((u) => u.id);
export function getRotation(sc = scene()) {
  return {
    on: !!sc?.getFlag("magicalogia", "v3Rotate"),
    order: normalizeOrder(sc?.getFlag("magicalogia", "v3DelegateOrder"), playerIds()),
    round: Math.max(1, Number(sc?.getFlag("magicalogia", "v3Round")) || 1)
  };
}
/** 대표로 나올 수 있는가: 접속해 있고, 캐릭터가 사망·소멸·마력 0(탈락)이 아니다 */
export const canDelegate = (id) => { const u = game.users.get(id); return !!u?.active && !u.isGM && !isOut(u.character); };
export const delegateLabel = (id) => { const u = game.users.get(id); return !u ? "" : u.character ? `${u.character.name} (${u.name})` : u.name; };

function announceDelegate(round, id) {
  return ChatMessage.create({ content: `<div class="mglg-sess-chat"><b>${round}라운드 대표</b> · ${escapeHTML(delegateLabel(id))}</div>`, speaker: { alias: "세션" } });
}

export async function setRotationOrder(order) {
  if (!game.user.isGM) return;
  const sc = scene(); if (!sc) return;
  await sc.setFlag("magicalogia", "v3DelegateOrder", normalizeOrder(order, playerIds()));
}

/** 자동 교대 켜기/끄기. 켜면 1라운드부터 세고, 지금 대표가 없거나 나올 수 없으면 순번의 첫 사람으로 정해 알린다 */
export async function setRotation(on) {
  if (!game.user.isGM) return;
  const sc = scene(); if (!sc) return;
  await sc.setFlag("magicalogia", "v3Rotate", !!on);
  if (!on) return;
  await sc.setFlag("magicalogia", "v3Round", 1);
  const { order } = getRotation(sc), cur = getDelegate(sc);
  const first = cur && canDelegate(cur) ? cur : nextDelegate(order, null, canDelegate);
  if (!first) return ui.notifications.warn("대표로 나올 수 있는 플레이어가 없습니다 (접속 중이고 탈락하지 않은 플레이어).");
  if (first !== cur) await setDelegate(first);
  await announceDelegate(1, first);
}

/** 다음 라운드로: 순번의 다음 사람에게 대표를 넘기고 채팅에 알린다 (자동 교대가 켜져 있을 때만) */
export async function advanceDelegate() {
  if (!game.user.isGM) return;
  const sc = scene(); if (!sc) return;
  const rot = getRotation(sc);
  if (!rot.on) return;
  const next = nextDelegate(rot.order, getDelegate(sc), canDelegate);
  if (!next) return ui.notifications.warn("대표로 나올 수 있는 플레이어가 없어 대표를 그대로 둡니다.");
  const round = rot.round + 1;
  await sc.setFlag("magicalogia", "v3Round", round);
  await setDelegate(next);   // 기존 흐름 그대로 (놓인 주사위가 있으면 새 역할 구역으로 옮긴다)
  await announceDelegate(round, next);
}

/** GM 의 '주사위 모두 치우기': 주사위를 치우고, 자동 교대가 켜져 있으면 다음 라운드 대표로 넘긴다 */
export async function nextRound() {
  await clearDice();
  await advanceDelegate();
}

/** 기존 구역 이름표를 플레이어/에너미 이름으로 갱신 */
export async function relabelZones() {
  if (!game.user.isGM) return;
  const sc = scene(); if (!sc) return;
  const ups = [];
  for (const [key, list] of Object.entries(getZones(sc))) {
    const z = ZONES.find((x) => x.key === key); if (!z) continue;
    for (const d of list) {
      const o = d.getFlag("magicalogia", "owner");
      const nm = o ? game.users.get(o)?.name : "";
      ups.push({ _id: d.id, text: nm ? `${z.label} · ${nm}` : z.label });
    }
  }
  if (ups.length) await sc.updateEmbeddedDocuments("Drawing", ups);
}

/** 구역 키 안에서 이 사람이 쓸 칸을 고른다 */
function chooseArea(sc, zone, owner, areaId = null) {
  const areas = getZones(sc)[zone];
  if (!areas?.length) return null;
  // 구역이 여러 개면 사람마다 자기 칸을 쓴다: 지정한 칸 → 배정된 칸 → 이미 내 주사위가 있는 칸 → 비어 있는 칸
  const diceIn = (d) => { const rr = zoneRect(d); return sc.tokens.filter((t) => dieOf(t) && inside(rr, center(t).cx, center(t).cy)); };
  const ordered = [...areas].sort((a, b) => a.y - b.y || a.x - b.x);
  const ownerOf = (d) => d.getFlag("magicalogia", "owner") || null;
  const picked = areaId ? ordered.find((d) => d.id === areaId) : null;
  const assigned = ordered.find((d) => ownerOf(d) === owner);
  const mine = ordered.find((d) => diceIn(d).some((t) => dieOf(t).owner === owner));
  const freeAreas = ordered.filter((d) => !ownerOf(d));
  const pool = freeAreas.length ? freeAreas : ordered;
  return picked ?? assigned ?? mine ?? pool.map((d) => ({ d, n: diceIn(d).length })).sort((a, b) => a.n - b.n)[0].d;
}

// 여러 명이 동시에 주사위를 놓아도 하나씩 차례로 처리한다 (빈 칸 계산이 앞 주사위가 만들어진 뒤에 돌아야 겹치지 않는다)
let _addQueue = Promise.resolve();
const queueAddDie = (d) => (_addQueue = _addQueue.then(() => gmAddDie(d)).catch((e) => console.error("magicalogia | 플롯 주사위를 놓지 못했습니다", e)));

async function gmAddDie({ zone, kind, face, owner, sceneId, areaId }) {
  const sc = sceneId ? game.scenes.get(sceneId) : scene();
  if (!sc) return;
  const zd = chooseArea(sc, zone, owner, areaId);
  if (!zd) return;
  const size = DIE_SIZE; // 이미지 원본 크기(70px) 그대로
  const { x, y } = freeSlot(sc, zd);
  const actor = await ensureDiceActor();
  const g2 = sc.grid.size || 100;
  const [tile] = await sc.createEmbeddedDocuments("Token", [{
    name: "플롯 주사위", actorId: actor.id, actorLink: false, x, y, width: size / g2, height: size / g2,
    texture: { src: KIND_IMG.back }, displayName: 0, disposition: 0, lockRotation: true, sight: { enabled: false },
    flags: { magicalogia: { die: { zone, kind, owner, revealed: false } } }
  }]);
  if (kind === "face" && tile) { const s = readSecrets(); s[tile.id] = Number(face); writeSecrets(s); }
}

/** 내 주사위만 모두 거둔다 (GM 은 전부 지우는 clearDice 를 쓴다) */
export function clearMine() {
  if (game.user.isGM) return clearDice(game.user.id);
  const gm = game.users.activeGM;
  if (!gm) return ui.notifications.warn("GM 이 접속해 있어야 합니다.");
  const sc = scene(); if (!sc) return ui.notifications.warn("보이는 장면이 없습니다.");
  game.socket.emit("system.magicalogia", { id: "v3plot", sender: game.user.id, receiver: gm.id, data: { op: "clearMine", sceneId: sc.id, owner: game.user.id } });
}

export async function clearDice(owner = null, sceneId = null) {
  if (!game.user.isGM) return;
  const sc = sceneId ? game.scenes.get(sceneId) : scene(); if (!sc) return;
  const ids = sc.tokens.filter((t) => { const d = dieOf(t); return d && (!owner || d.owner === owner); }).map((t) => t.id);
  if (ids.length) await sc.deleteEmbeddedDocuments("Token", ids);
  const s = readSecrets(); ids.forEach((id) => delete s[id]); writeSecrets(s);
  // 예전 버전에서 만든 타일형 주사위도 같이 치운다
  const old = sc.tiles.filter((t) => dieOf(t)).map((t) => t.id);
  if (old.length && !owner) await sc.deleteEmbeddedDocuments("Tile", old);
}

/* ---------- 공개 / 비교 ---------- */
export async function revealAll() {
  if (!game.user.isGM) return ui.notifications.warn("GM 만 공개할 수 있습니다.");
  const sc = scene(); if (!sc) return;
  const secrets = readSecrets();
  const updates = [];
  for (const t of sc.tokens) {
    const d = dieOf(t);
    if (!d || d.revealed) continue;
    let face = d.face ?? null, src;
    if (d.kind === "focus") src = KIND_IMG.focus;
    else {
      face = d.kind === "random" ? (await new Roll("1d6").evaluate()).total : secrets[t.id];
      if (!(face >= 1 && face <= 6)) { ui.notifications.warn("눈을 알 수 없는 주사위가 있습니다 (GM 브라우저 데이터가 지워졌을 수 있음). 지우고 다시 놓아 주세요."); continue; }
      src = faceImg(face);
    }
    updates.push({ _id: t.id, "texture.src": src, "flags.magicalogia.die": { ...d, revealed: true, face } });
  }
  if (!updates.length) return ui.notifications.info("공개할 주사위가 없습니다.");
  await sc.updateEmbeddedDocuments("Token", updates);
  ChatMessage.create({ content: `<div class="mglg-sess-chat"><b>플롯 공개</b> · 주사위 ${updates.length}개</div>`, speaker: { alias: "세션" } });
}

/** 구역별 눈 목록: 타일 중심이 들어간 구역, 없으면 놓았던 구역 플래그 */
function collect(sc) {
  const zones = getZones(sc);
  const rects = Object.fromEntries(Object.entries(zones).map(([k, ds]) => [k, ds.map(zoneRect)]));
  const out = Object.fromEntries(ZONES.map((z) => [z.key, { faces: [], tiles: [], focus: false, focusTiles: [] }]));
  for (const t of sc.tokens) {
    const d = dieOf(t); if (!d) continue;
    const { cx, cy } = center(t);
    const key = Object.keys(rects).find((k) => rects[k].some((r) => inside(r, cx, cy))) ?? d.zone;
    if (!out[key]) continue;
    if (d.kind === "focus") { out[key].focus = true; out[key].focusTiles.push(t.id); }
    else { out[key].faces.push(d.face); out[key].tiles.push(t.id); }
  }
  return out;
}

export async function resolvePlot(attackerSide) {
  if (!game.user.isGM) return ui.notifications.warn("GM 만 비교할 수 있습니다.");
  const sc = scene(); if (!sc) return;
  if (!hasZones(sc)) return ui.notifications.warn("이 장면에 플롯 구역이 없습니다.");
  if (sc.tokens.some((t) => dieOf(t) && !dieOf(t).revealed)) return ui.notifications.warn("공개되지 않은 주사위가 있습니다. 먼저 '공개'를 눌러 주세요.");
  const A = attackerSide, D = attackerSide === "A" ? "B" : "A";
  const z = collect(sc);
  if (z[`${A}_delegate`].faces.some((f) => f == null) || z[`${D}_delegate`].faces.some((f) => f == null)) return ui.notifications.warn("눈을 알 수 없는 주사위가 있습니다.");
  const res = resolveClash({
    attack: z[`${A}_delegate`].faces,
    defDelegate: z[`${D}_delegate`].faces,
    defObserver: z[`${D}_observer`].faces,
    focus: z[`${D}_delegate`].focus
  });

  // 제거된 주사위는 흐리게
  const updates = [];
  const mark = (list, tiles) => list.forEach((x) => { if (x.broken && tiles[x.i]) updates.push({ _id: tiles[x.i], alpha: 0.3 }); });
  mark(res.attack, z[`${A}_delegate`].tiles); mark(res.defDelegate, z[`${D}_delegate`].tiles); mark(res.defObserver, z[`${D}_observer`].tiles);
  if (updates.length) await sc.updateEmbeddedDocuments("Token", updates);

  // 공격 주사위: 남은 것(= 대미지)은 빨간 테두리 / 방어 주사위: 남은 것은 초록 테두리 / 제거된 것은 흐리게 + ✕
  const die = (x, kind) => `<span class="pd ${x.broken ? "gone" : kind}"><img src="${faceImg(x.face)}" alt="${x.face}"></span>`;
  const row = (label, list, kind) => `<div class="pr"><span class="pl">${label}</span><span class="pdice">${list.length ? list.map((x) => die(x, kind)).join("") : "<i>없음</i>"}</span></div>`;
  const firstSide = getFirst(sc);
  const aName = `${A === firstSide ? "선공" : "후공"}(${SIDE[A]})`, dName = `${D === firstSide ? "선공" : "후공"}(${SIDE[D]})`;
  // 대미지·방어 성공 여부는 계산해서 보여주지 않는다 (원호 등 다른 효과가 있을 수 있음). 무엇이 지워지고 무엇이 남았는지만 보여준다.
  const focusNote = res.focusDeclared ? `<div class="pn">집중 방어 · ${res.focusFaces.join("·")} 눈의 공격 주사위를 모두 제거</div>` : "";
  const content = `<div class="mglg-plot">
    <div class="pvs"><b>${aName}</b> 공격 <span>→</span> <b>${dName}</b> 방어</div>
    ${row("공격", res.attack, "atk")}
    ${row("방어 · 대표", res.defDelegate, "def")}
    ${res.defObserver.length ? row("방어 · 입회", res.defObserver, "def") : ""}
    ${focusNote}
  </div>`;
  ChatMessage.create({ content, speaker: { alias: "세션" } });
}

/* ---------- 끌어당기기: 누가 주사위를 놓든 (GM 화면에서) 가장 가까운 구역의 빈 칸으로 붙인다 ---------- */
Hooks.on("updateToken", async (tile, change, options, userId) => {
  if (game.users.activeGM?.id !== game.user.id || options?.mglgSnap) return; // 활성 GM 한 명만 처리 (플레이어가 끌어도 GM 화면에서 정렬)
  const d = dieOf(tile);
  if (!d || !("x" in change || "y" in change)) return;
  const sc = tile.parent; if (!sc) return;
  const { cx, cy } = center(tile);
  let best = null;
  for (const [key, list] of Object.entries(getZones(sc))) {
    for (const zd of list) {
      const r = zoneRect(zd);
      const dx = Math.max(r.x - cx, 0, cx - (r.x + r.w)), dy = Math.max(r.y - cy, 0, cy - (r.y + r.h));
      const dist = Math.hypot(dx, dy);
      if (!best || dist < best.dist) best = { key, zd, dist };
    }
  }
  if (!best || best.dist > (sc.grid.size || 100) * 4) return; // 구역에서 너무 멀면 그대로 둔다
  const { x, y } = freeSlot(sc, best.zd, tile.id);
  await tile.update({ x, y, "flags.magicalogia.die.zone": best.key }, { mglgSnap: true });
});

/* ---------- 소켓 (GM 쪽) ---------- */
// 요청에 적힌 owner·sender 는 믿지 않는다. 서버가 붙여 주는 실제 보낸 사람(senderId)으로 다시 채운다.
// (메시지 내용은 플레이어가 콘솔로 마음대로 만들 수 있으므로, 남의 주사위를 지우거나 남의 장서 토큰을 놓지 못하게 한다)
const KINDS = new Set(["face", "random", "focus"]);
export function initBoard() {
  game.socket.on("system.magicalogia", (msg, senderId) => {
    if (msg?.id !== "v3plot" || msg.receiver !== game.user.id || !game.user.isGM) return;
    const user = game.users.get(senderId);
    if (!user?.active) return;
    const d = msg.data ?? {};
    if (d.op === "add") {
      if (!KINDS.has(d.kind)) return;
      const face = d.kind === "face" ? Math.trunc(Number(d.face)) : null;
      if (d.kind === "face" && !(face >= 1 && face <= 6)) return;
      // 플레이어는 자기 역할의 구역에만 놓는다 (addDie 와 같은 규칙을 GM 쪽에서 다시 적용)
      queueAddDie({ sceneId: d.sceneId, kind: d.kind, face, owner: senderId, zone: user.isGM ? d.zone : myZone(senderId), areaId: user.isGM ? d.areaId : null });
    }
    else if (d.op === "clearMine") clearDice(senderId, d.sceneId);
    else if (d.op === "summon") gmSummon({ ...d, owner: senderId });
    else if (d.op === "slip") gmSlips({ ...d, owner: senderId });
  });
}

/* ---------- 창의 주사위 버튼을 맵으로 끌어다 놓기 ---------- */
Hooks.on("dropCanvasData", (cv, data) => {
  if (data?.type !== "MglgDie") return;
  const sc = cv.scene; if (!sc) return false;
  if (!game.user.isGM) { addDie({ kind: data.kind, face: data.face ?? null }); return false; }
  let best = null;
  for (const [key, list] of Object.entries(getZones(sc))) {
    for (const zd of list) {
      const r = zoneRect(zd);
      const dx = Math.max(r.x - data.x, 0, data.x - (r.x + r.w)), dy = Math.max(r.y - data.y, 0, data.y - (r.y + r.h));
      const dist = Math.hypot(dx, dy);
      if (!best || dist < best.dist) best = { key, zd, dist };
    }
  }
  if (!best) { ui.notifications.warn("이 장면에 플롯 구역이 없습니다."); return false; }
  if (best.dist > (sc.grid.size || 100) * 4) { ui.notifications.warn("구역 근처에 놓아 주세요."); return false; }
  addDie({ zone: best.key, kind: data.kind, face: data.face ?? null, areaId: best.zd.id });
  return false;
});

/** 입회 칸 목록 (배정 UI 용) */
export function observerAreas(sc = scene()) {
  const out = [];
  for (const side of ["A", "B"]) {
    (getZones(sc)[`${side}_observer`] ?? []).sort((a, b) => a.y - b.y || a.x - b.x)
      .forEach((d, i) => out.push({ id: d.id, side, label: `${SIDE[side]} 입회 ${i + 1}`, owner: d.getFlag("magicalogia", "owner") || "" }));
  }
  return out;
}

/** GM: 입회 칸을 한 사람에게 배정 (빈 문자열이면 해제). 칸 이름표도 같이 바꾼다. */
export async function assignObserver(areaId, userId) {
  if (!game.user.isGM) return;
  const sc = scene(); const d = sc?.drawings.get(areaId); if (!d) return;
  const side = d.getFlag("magicalogia", "zone")?.[0] ?? "";
  const name = userId ? (game.users.get(userId)?.name ?? "") : "";
  await d.update({ "flags.magicalogia.owner": userId || null, text: name ? `${SIDE[side]} 입회 · ${name}` : `${SIDE[side]} 입회` });
}
