/**
 * 핸드아웃·에너미 정보 (세션 도우미 '핸드아웃' 탭, 시트 '핸드아웃' 탭).
 *
 * 저널 폴더 구조 (시나리오마다):
 *   시나리오 제목        ← 최상위 저널 폴더
 *     ├ HO              ← 핸드아웃들
 *     └ ENEMY           ← 공개용 에너미 데이터
 * 폴더는 세션 도우미에서 '새 시나리오'로 만들 수도 있고, 사이드바에서 직접 만든 'HO' / 'ENEMY' 폴더(이름 대소문자 무관)도 인식한다.
 * 폴더 안의 저널은 표시를 달지 않았어도 핸드아웃/에너미로 취급한다 (비밀 없는 공개 정보만).
 *
 *  - 핸드아웃 = 공개 정보(개요) + 비밀. 공개 정보를 지정 특기로 조사해 성공하면 비밀이 드러난다.
 *    둘은 따로 공개·숨김한다 (심연 엿보기처럼 개요 없이 비밀만 보는 경우가 있다).
 *    공개 정보 = 저널 1개 (flags.magicalogia.handout: {secretId, talent}), 비밀 = 별도 저널 1개 (flags.magicalogia.handoutSecret).
 *  - 에너미 = 공개 정보만 있는 저널 1개 (flags.magicalogia.enemy).
 * 공개 여부는 저널의 열람 권한으로 사람별로 정하므로, 공개하지 않은 플레이어에게는 이름·내용이 서버에서부터 전달되지 않는다.
 * 만들기·공개·삭제는 GM 만, 월드 데이터(폴더·저널)는 GM 이 버튼을 누를 때만 만들어진다.
 */
import { escapeHTML } from "./escape.js";

const OBS = () => CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER;
const NONE = () => CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE;

const KIND_RE = { ho: /^\s*(ho|핸드아웃)\s*$/i, info: /^\s*(info|정보)\s*$/i, enemy: /^\s*(enemy|에너미)\s*$/i };
/** 핸드아웃(HO) = 처음부터 배치하는 조사 대상, 정보 = 시나리오 중에 공개되는 정보 항목, 에너미 = 공개용 에너미 데이터 */
export const KINDS = [{ kind: "ho", label: "핸드아웃", folder: "HO" }, { kind: "info", label: "정보", folder: "INFO" }, { kind: "enemy", label: "에너미", folder: "ENEMY" }];

const folderKind = (f) => (f ? (KIND_RE.ho.test(f.name) ? "ho" : KIND_RE.info.test(f.name) ? "info" : KIND_RE.enemy.test(f.name) ? "enemy" : null) : null);
const isJournalFolder = (f) => f.type === "JournalEntry";

/** 이 저널의 종류: "ho" | "enemy" | null (비밀 저널은 목록에서 제외) */
export function kindOf(j) {
  if (j.getFlag("magicalogia", "handoutSecret")) return null;
  if (j.getFlag("magicalogia", "handout")) return j.getFlag("magicalogia", "handout")?.kind === "info" ? "info" : "ho";
  if (j.getFlag("magicalogia", "enemy")) return "enemy";
  return folderKind(j.folder);
}
/** 어느 시나리오(최상위 폴더 id)에 속하는가. 폴더 밖이면 "" */
export const scenarioOf = (j) => j.folder?.folder?.id ?? "";

export const info = (j) => j.getFlag("magicalogia", "handout") ?? {};
/** 비밀 저널. 플레이어에게는 '존재한다'가 아니라 '내가 볼 권한(열람)이 있는가'로 판단한다 — 없으면 undefined */
export const secretOf = (j) => {
  const s = info(j).secretId ? game.journal.get(info(j).secretId) : undefined;
  return s && (game.user.isGM || s.testUserPermission(game.user, "OBSERVER")) ? s : undefined;
};

/** 시트용 보기: GM 이 시트를 열면 GM 권한(전부 보임) 대신 '이 시트의 플레이어가 실제로 보는 것'만 보여 준다. as = 그 플레이어들 */
/** NPC(입회자) 에게 공개한 저널: 플레이어 열람 권한과 별개로 저널 flag 에 NPC 액터 id 를 적는다 */
export const actorIdsOf = (j) => { const a = j?.getFlag("magicalogia", "shownActors"); return Array.isArray(a) ? a : []; };
export const isShownActor = (j, actorId) => !!j && actorIdsOf(j).includes(actorId);
const seen = (doc, as, actorId) => !!doc && ((as ? as.some((u) => doc.testUserPermission(u, "OBSERVER")) : game.user.isGM || doc.testUserPermission(game.user, "OBSERVER")) || (!!actorId && isShownActor(doc, actorId)));
/** 이번 세션에 플레이어 쪽으로 입회한 NPC 액터 id (세션 도우미에서 GM 이 정함, v3Session.npcs) */
export const attendants = () => { try { const n = game.settings.get("magicalogia", "v3Session")?.npcs; return Array.isArray(n) ? n : []; } catch (e) { return []; } };

/** 시나리오 목록: HO / ENEMY 하위 폴더를 가진 최상위 저널 폴더 */
export function scenarios() {
  const fs = game.folders.filter(isJournalFolder);
  return fs.filter((f) => !f.folder && fs.some((c) => c.folder?.id === f.id && folderKind(c))).sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name, "ko"));
}
/** 지금 진행 중인 시나리오 (GM 이 정함, 월드 설정 v3Session.scenario). 빈 값 = 구분 없이 전부 */
export const currentScenario = () => { try { return game.settings.get("magicalogia", "v3Session")?.scenario ?? ""; } catch (e) { return ""; } };

/** 내가 볼 수 있는 항목 (GM 은 전부). 지금 시나리오가 정해져 있으면 그 시나리오 것만 */
export function visibleItems(kind, as, actorId) {
  const cur = currentScenario();
  return game.journal.filter((j) => kindOf(j) === kind && seen(j, as, actorId) && (!cur || scenarioOf(j) === cur))
    .sort((a, b) => (a.getFlag("magicalogia", "handoutAt") ?? 0) - (b.getFlag("magicalogia", "handoutAt") ?? 0) || a.sort - b.sort);
}

/** 비밀 저널 이름에서 핸드아웃 이름: "이름 (비밀)" → "이름" */
export const secretTitle = (name) => String(name ?? "").replace(/\s*\(비밀\)\s*$/, "");

/**
 * 내가 볼 수 있는 핸드아웃 항목: 공개 정보 또는 비밀 중 하나라도 보이면 넣는다.
 * 비밀만 공개된 사람에게는 공개 정보 저널이 오지 않을 수 있으므로, 부모가 없는 비밀 저널도 항목으로 만든다(이름은 비밀 저널에서).
 * @returns {{id:string, name:string, j:JournalEntry|null, s:JournalEntry|undefined, pub:boolean, sec:boolean}[]}
 */
export function visibleEntries(kind, as, actorId) {
  const cur = currentScenario(), all = Array.from(game.journal), byId = new Map(all.map((d) => [d.id, d]));
  const inScn = (d) => !cur || scenarioOf(d) === cur;
  const claimed = new Set(all.map((d) => info(d).secretId).filter(Boolean));
  const out = [];
  for (const j of all) {
    if (kindOf(j) !== kind || !inScn(j)) continue;
    const s = info(j).secretId ? byId.get(info(j).secretId) : undefined;
    const pub = seen(j, as, actorId), sec = seen(s, as, actorId);
    if (pub || sec) out.push({ id: j.id, name: j.name, j, s, pub, sec, at: j.getFlag("magicalogia", "handoutAt") ?? 0, sort: j.sort ?? 0 });
  }
  if (!(game.user.isGM && !as)) {   // GM 은 공개 정보가 모두 보이므로 부모 없는 비밀은 넣지 않는다
    for (const s of all) {
      if (!s.getFlag("magicalogia", "handoutSecret") || claimed.has(s.id) || (folderKind(s.folder) ?? "ho") !== kind || !inScn(s) || !seen(s, as, actorId)) continue;
      out.push({ id: s.id, name: secretTitle(s.name), j: null, s, pub: false, sec: true, at: 0, sort: s.sort ?? 0 });
    }
  }
  return out.sort((a, b) => a.at - b.at || a.sort - b.sort).map(({ at, sort, ...e }) => e);
}

export async function journalHTML(j) {
  const html = j.pages.contents.filter((p) => p.type === "text").map((p) => p.text?.content ?? "").join("");
  return TextEditor.enrichHTML(html, { async: true });
}

async function rowFor(e, selId, as) {
  const f = e.j ? info(e.j) : {}, on = selId instanceof Set ? selId.has(e.id) : e.id === selId, gm = game.user.isGM && !as;
  const row = { id: e.id, name: e.name, hasSecret: !!(f.secretId || e.s), talent: f.talent, on, pubShown: e.pub, secretOnly: !e.pub };
  if (on) Object.assign(row, {
    html: e.pub ? await journalHTML(e.j) : "", secretShown: e.sec, secretHtml: e.sec ? await journalHTML(e.s) : "",
    pubWho: gm ? whoSees(e.j) : "", secretWho: gm ? whoSees(e.s) : "", gmNote: gm
  });
  return row;
}

/** 시트용: [{label, rows}] — 핸드아웃 / 에너미 묶음. 펼친 한 건에만 내용을 붙인다. 비어 있는 묶음은 뺀다 */
export async function sheetRows(selId, as, actorId) {
  const out = [];
  for (const k of KINDS) {
    const items = visibleEntries(k.kind, as, actorId);
    if (items.length) out.push({ kind: k.kind, label: k.label, rows: await Promise.all(items.map((e) => rowFor(e, selId, as))) });
  }
  return out;
}

export const isShown = (j, user) => !!j && j.testUserPermission(user, "OBSERVER");
/** 이 저널을 볼 수 있는 플레이어 이름들 (GM 화면의 공개 대상 표시용) */
export const whoSees = (j) => (j ? [...game.users.filter((u) => !u.isGM && j.testUserPermission(u, "OBSERVER")).map((u) => u.name), ...actorIdsOf(j).map((id) => game.actors.get(id)?.name && `${game.actors.get(id).name}(NPC)`)].filter(Boolean).join(", ") : "");
export const shownToAll = (j) => !!j && j.ownership?.default >= OBS();

const toHTML = (body) => String(body ?? "").split(/\n{2,}/).filter((t) => t.trim()).map((t) => `<p>${escapeHTML(t).replace(/\n/g, "<br>")}</p>`).join("");
const page = (name, body) => ({ name, type: "text", text: { content: toHTML(body), format: CONST.JOURNAL_ENTRY_PAGE_FORMATS?.HTML ?? 1 } });

/** 시나리오 아래의 HO / ENEMY 폴더 id (없으면 만든다). 시나리오가 없으면 폴더 없이 만든다 */
async function ensureFolder(scenarioId, kind) {
  if (!scenarioId) return null;
  const fs = game.folders.filter(isJournalFolder);
  const found = fs.find((c) => c.folder?.id === scenarioId && folderKind(c) === kind);
  if (found) return found.id;
  const f = await Folder.create({ name: KINDS.find((k) => k.kind === kind).folder, type: "JournalEntry", folder: scenarioId });
  return f.id;
}

/** 새 시나리오: 폴더 '제목' + 하위 'HO', 'ENEMY' */
export async function createScenario(title) {
  if (!game.user.isGM) return;
  const top = await Folder.create({ name: String(title || "새 시나리오").trim(), type: "JournalEntry" });
  await Folder.create({ name: "HO", type: "JournalEntry", folder: top.id });
  await Folder.create({ name: "INFO", type: "JournalEntry", folder: top.id });
  await Folder.create({ name: "ENEMY", type: "JournalEntry", folder: top.id });
  ui.notifications.info(`시나리오 폴더 '${escapeHTML(top.name)}' (HO, INFO, ENEMY)를 만들었습니다.`);
  return top;
}

export async function createHandout({ title, pub, secret, talent, scenarioId, kind = "ho" }) {
  if (!game.user.isGM) return;
  const label = KINDS.find((k) => k.kind === kind)?.label ?? "핸드아웃";
  const name = title || label;
  const folder = await ensureFolder(scenarioId, kind);
  let secretId = null;
  if (String(secret ?? "").trim()) {
    const s = await JournalEntry.create({
      name: `${name} (비밀)`, folder, ownership: { default: NONE() }, pages: [page(`${name} (비밀)`, secret)],
      flags: { magicalogia: { handoutSecret: true } }
    });
    secretId = s.id;
  }
  const j = await JournalEntry.create({
    name, folder, ownership: { default: NONE() }, pages: [page(name, pub)],
    flags: { magicalogia: { handout: { secretId, talent: String(talent ?? "").trim(), kind }, handoutAt: Date.now() } }
  });
  if (secretId) await game.journal.get(secretId)?.setFlag("magicalogia", "handoutSecret", j.id);
  ui.notifications.info(`${label}(저널)을 만들었습니다. 공개하기 전에는 GM 만 볼 수 있습니다.`);
  return j;
}

export async function createEnemy({ title, pub, scenarioId }) {
  if (!game.user.isGM) return;
  const name = title || "에너미";
  const j = await JournalEntry.create({
    name, folder: await ensureFolder(scenarioId, "enemy"), ownership: { default: NONE() }, pages: [page(name, pub)],
    flags: { magicalogia: { enemy: true, handoutAt: Date.now() } }
  });
  ui.notifications.info("에너미 정보(저널)를 만들었습니다. 공개하기 전에는 GM 만 볼 수 있습니다.");
  return j;
}

/** userIds 가 비어 있으면 전원 공개이므로 귓속말이 아니라 모두에게 보낸다 */
function announce(j, kind, userIds) {
  const names = userIds.map((id) => game.users.get(id)?.name).filter(Boolean);
  ChatMessage.create({
    content: `<div class="mglg-sess-chat"><b>${KINDS.find((k) => k.kind === kindOf(j))?.label ?? "핸드아웃"} ${kind}</b> · ${escapeHTML(j.name)}<br><span>→ ${escapeHTML(names.join(", ") || "전원")}</span></div>`,
    speaker: { alias: "세션" }, whisper: userIds.length ? [...new Set([...userIds, ...game.users.filter((u) => u.isGM).map((u) => u.id)])] : []
  });
}

/** 한 명에게 공개/숨김. kind: "pub"(공개 정보) | "secret"(비밀). 둘은 서로 건드리지 않는다 */
export async function setShown(j, kind, userId, on) {
  if (!game.user.isGM) return;
  const doc = kind === "secret" ? secretOf(j) : j; if (!doc) return;
  await doc.update({ [`ownership.${userId}`]: on ? OBS() : NONE() });
  if (on) announce(j, kind === "secret" ? "비밀 공개" : "공개", [userId]);
}

/** 입회 NPC 한 명에게 공개/숨김 (플레이어 권한은 건드리지 않고 저널 flag 만 바꾼다) */
export async function setShownActor(j, kind, actorId, on) {
  if (!game.user.isGM) return;
  const doc = kind === "secret" ? secretOf(j) : j; if (!doc) return;
  const a = new Set(actorIdsOf(doc)); on ? a.add(actorId) : a.delete(actorId);
  await doc.setFlag("magicalogia", "shownActors", [...a]);
  if (on) ChatMessage.create({ content: `<div class="mglg-sess-chat"><b>${KINDS.find((k) => k.kind === kindOf(j))?.label ?? "핸드아웃"} ${kind === "secret" ? "비밀 공개" : "공개"}</b> · ${escapeHTML(j.name)}<br><span>→ ${escapeHTML(game.actors.get(actorId)?.name ?? "")} (NPC)</span></div>`, speaker: { alias: "세션" }, whisper: game.users.filter((u) => u.isGM).map((u) => u.id) });
}

/** 공개 칩에 쓸 이름: 캐릭터 이름을 크게, 플레이어 이름은 작게. 캐릭터가 없으면 사용자 이름만 */
export const chipName = (u) => (u?.character?.name ? { main: u.character.name, sub: u.name } : { main: u?.name ?? "", sub: "" });

/** 카드 상태 한 줄: '공개: 없음' / '공개: 셰리, 토와' / '공개: 모두' */
export const revealStatus = (all, names) => `공개: ${all ? "모두" : (names ?? []).filter(Boolean).join(", ") || "없음"}`;

/** 모두에게 공개/숨김 */
export async function setShownAll(j, kind, on) {
  if (!game.user.isGM) return;
  const lv = on ? OBS() : NONE();
  const players = game.users.filter((x) => !x.isGM);
  const doc = kind === "secret" ? secretOf(j) : j; if (!doc) return;
  const u = { "ownership.default": lv }; for (const p of players) u[`ownership.${p.id}`] = lv;
  await doc.update(u);
  if (on) announce(j, kind === "secret" ? "비밀 공개" : "공개", []);
}

/** 심연 엿보기 후보 중 하나를 고른다. pool 이 비면 null */
export const pickRandom = (pool, rnd = Math.random) => (pool.length ? pool[Math.min(pool.length - 1, Math.floor(rnd() * pool.length))] : null);

/** 심연 엿보기: 이 사람이 아직 비밀을 보지 못한, 지금 시나리오의 핸드아웃(HO) 1장을 골라 비밀만 공개한다.
 *  알림은 그 사람과 GM 에게만 귓속말로. 고른 핸드아웃(없으면 null)을 돌려준다 */
export function abyssPool(userId) {
  const u = game.users.get(userId); if (!u) return [];
  return visibleItems("ho").filter((j) => { const s = secretOf(j); return !!s && !isShown(s, u); });
}
export async function peekAbyss(userId, rnd = Math.random) {
  if (!game.user.isGM) return null;
  const j = pickRandom(abyssPool(userId), rnd); if (!j) return null;
  await secretOf(j).update({ [`ownership.${userId}`]: OBS() });
  announce(j, "비밀 공개 · 심연 엿보기", [userId]);
  return j;
}

export async function removeHandout(j) {
  if (!game.user.isGM) return;
  const s = secretOf(j);
  await j.delete();
  if (s) await s.delete();
}

/** 루비 정리: 읽는 법(rt) 안에 끼어든 다른 글자·태그는 루비 바깥(뒤)으로 빼낸다. 붙여넣기·저장 때 구조가 깨진 루비를 고친다 */
export function cleanRuby(root) {
  for (const ruby of root.querySelectorAll("ruby")) {
    let after = ruby;
    for (const rt of ruby.querySelectorAll("rt")) {
      for (const el of [...rt.children]) { after.after(el); after = el; }
    }
  }
  return root;
}
const cleanHTML = (html) => { const d = document.createElement("div"); d.innerHTML = html; return cleanRuby(d).innerHTML; };

/** 본문 편집기: 보이는 그대로 고치는(WYSIWYG) 창. 글자를 선택하고 도구 막대를 누르면 바로 적용된다 */
export function editHandoutText(doc) {
  if (!game.user.isGM || !doc) return;
  const pg = doc.pages.contents.find((p) => p.type === "text");
  if (!pg) return doc.sheet.render(true);
  const fonts = [...new Set([...Object.keys(CONFIG.fontDefinitions ?? {}), "serif", "sans-serif", "monospace", "cursive"])];
  const content = `<div class="mglg-hoed">
    <div class="form-group mglg-hoed-title"><label>제목</label><input type="text" class="ttl" value="${escapeHTML(doc.name)}"></div>
    <div class="mglg-hoed-bar">
      <select class="blk" title="머리글(문단 종류)"><option value="">문단</option><option value="p">본문</option><option value="h2">큰 머리글</option><option value="h3">머리글</option><option value="h4">작은 머리글</option></select>
      <button type="button" data-act="bold" title="굵게"><b>B</b></button>
      <button type="button" data-act="italic" title="기울임"><i>I</i></button>
      <button type="button" data-act="ruby" title="선택한 글자에 루비(읽는 법)">루비</button>
      <label title="글자색">색 <input type="color" class="clr" value="#c0392b"></label>
      <select class="fnt" title="글꼴"><option value="">글꼴</option>${fonts.map((f) => `<option value="${escapeHTML(f)}">${escapeHTML(f)}</option>`).join("")}</select>
      <select class="siz" title="크기"><option value="">크기</option><option value="2">작게</option><option value="3">보통</option><option value="5">크게</option><option value="6">아주 크게</option></select>
      <button type="button" data-act="clear" title="선택한 부분의 서식 지우기">서식 지움</button>
      <button type="button" data-act="html" class="mglg-hoed-htmlbtn" title="HTML 직접 보기/편집">HTML</button>
    </div>
    <div class="mglg-hoed-wys" contenteditable="true"></div>
    <textarea class="mglg-hoed-src" spellcheck="false" style="display:none"></textarea>
    <p class="notes">글자를 드래그로 선택한 뒤 위의 버튼을 누르세요. 결과가 그 자리에서 바로 보입니다.</p></div>`;
  let cleanup = null;
  new Dialog({
    title: `${doc.name} 편집`, content,
    buttons: {
      ok: { label: "저장", callback: async (h) => {
        const src = h.find(".mglg-hoed-src")[0], wys = h.find(".mglg-hoed-wys")[0];
        const nm = String(h.find(".ttl").val() ?? "").trim();
        if (nm && nm !== doc.name) await doc.update({ name: nm });
        await pg.update({ "text.content": cleanHTML(src.style.display === "none" ? wys.innerHTML : src.value), "text.format": CONST.JOURNAL_ENTRY_PAGE_FORMATS?.HTML ?? 1 });
      } },
      no: { label: "취소" }
    },
    default: "ok",
    close: () => cleanup?.(),
    render: (h) => {
      const wys = h.find(".mglg-hoed-wys")[0], src = h.find(".mglg-hoed-src")[0];
      wys.innerHTML = pg.text?.content ?? "";
      // 엔터·Esc 가 대화창의 저장/닫기로 번역되지 않게 한다 (엔터 = 줄바꿈)
      for (const el of [wys, src]) el.addEventListener("keydown", (e) => e.stopPropagation());
      h.find(".ttl")[0].addEventListener("keydown", (e) => e.stopPropagation());
      let saved = null;
      const keep = () => { const s = getSelection(); if (s.rangeCount && wys.contains(s.anchorNode)) saved = s.getRangeAt(0).cloneRange(); };
      const restore = () => { wys.focus(); if (saved) { const s = getSelection(); s.removeAllRanges(); s.addRange(saved); } };
      wys.addEventListener("paste", (e) => {
        const html = e.clipboardData?.getData("text/html"); if (!html) return;
        e.preventDefault(); document.execCommand("insertHTML", false, cleanHTML(html));
      });
      document.addEventListener("selectionchange", keep);
      wys.addEventListener("keyup", keep); wys.addEventListener("mouseup", keep);
      const exec = (cmd, val) => { restore(); document.execCommand("styleWithCSS", false, true); document.execCommand(cmd, false, val); keep(); };
      h.find(".mglg-hoed-bar button").on("mousedown", (e) => e.preventDefault());
      h.find(".mglg-hoed-bar button").on("click", async (ev) => {
        const act = ev.currentTarget.dataset.act;
        if (act === "bold" || act === "italic") return exec(act);
        if (act === "clear") return exec("removeFormat");
        if (act === "ruby") {
          const text = saved?.toString() ?? "";
          if (!text) return ui.notifications.warn("루비를 붙일 글자를 먼저 선택하세요.");
          const rt = await Dialog.prompt({ title: "루비", rejectClose: false, label: "넣기", content: `<form><div class="form-group"><label>'${escapeHTML(text)}' 읽는 법</label><input type="text" name="r" autofocus></div></form>`, callback: (d) => String(d.find("[name=r]").val() ?? "").trim() });
          if (rt && saved) {
            const el = document.createElement("ruby");
            el.append(text, Object.assign(document.createElement("rp"), { textContent: "(" }), Object.assign(document.createElement("rt"), { textContent: rt }), Object.assign(document.createElement("rp"), { textContent: ")" }));
            saved.deleteContents(); saved.insertNode(el); saved.setStartAfter(el); saved.collapse(true); restore();
          }
          return;
        }
        if (act === "html") {
          const showSrc = src.style.display === "none";
          if (showSrc) { src.value = wys.innerHTML; src.style.display = ""; wys.style.display = "none"; }
          else { wys.innerHTML = src.value; src.style.display = "none"; wys.style.display = ""; }
        }
      });
      h.find(".blk").on("change", (e) => { if (e.currentTarget.value) exec("formatBlock", e.currentTarget.value); e.currentTarget.selectedIndex = 0; });
      h.find(".clr").on("input", (e) => exec("foreColor", e.currentTarget.value));
      h.find(".fnt").on("change", (e) => { if (e.currentTarget.value) exec("fontName", e.currentTarget.value); e.currentTarget.selectedIndex = 0; });
      h.find(".siz").on("change", (e) => { if (e.currentTarget.value) exec("fontSize", e.currentTarget.value); e.currentTarget.selectedIndex = 0; });
      cleanup = () => document.removeEventListener("selectionchange", keep); // Application 은 jQuery close 이벤트를 쏘지 않는다 → Dialog close 콜백에서 제거
    }
  }, { width: 600 }).render(true);
}

const SIDE_FRONT = /^\s*\[\s*핸드아웃\s*앞면\s*\]\s*$/;
const SIDE_BACK = /^\s*\[\s*핸드아웃\s*뒷면\s*(\d*)\s*\]\s*$/;
const trimBlock = (a) => a.join("\n").replace(/^\s+|\s+$/g, "").replace(/\n{3,}/g, "\n\n");

/**
 * '[핸드아웃 앞면]' / '[핸드아웃 뒷면]' 형식. 제목은 [핸드아웃 앞면] 바로 위의 빈 줄 아닌 줄이고,
 * 앞면 아래는 공개 정보, 뒷면 아래는 비밀이다. '[핸드아웃 뒷면 1]' '[핸드아웃 뒷면 2]'처럼 여럿이면 '비밀 1' '비밀 2' 소제목으로 이어 붙인다.
 * 제목 끝의 '(권장: …)'는 공개 정보 첫 줄로 옮긴다. 블록 사이의 메모(※ …)는 앞 블록에 남는다. 종류는 모두 핸드아웃
 */
function parseSides(lines) {
  const heads = [];
  lines.forEach((l, i) => {
    if (!SIDE_FRONT.test(l)) return;
    let t = i - 1;
    while (t >= 0 && !lines[t].trim()) t--;
    heads.push({ front: i, title: t });
  });
  return heads.map((h, n) => {
    const end = n + 1 < heads.length ? heads[n + 1].title : lines.length;
    const pubL = [], secs = [];
    let cur = pubL;
    for (const l of lines.slice(h.front + 1, Math.max(h.front + 1, end))) {
      const b = l.match(SIDE_BACK);
      if (b) { secs.push({ no: b[1], lines: [] }); cur = secs[secs.length - 1].lines; continue; }
      cur.push(l);
    }
    let title = h.title >= 0 ? lines[h.title].trim() : "";
    const rec = title.match(/^(.*?)\s*[(（]\s*(권장\s*[:：].*?)\s*[)）]\s*$/);
    let pub = trimBlock(pubL);
    if (rec && rec[1]) { title = rec[1]; pub = pub ? `${rec[2]}\n\n${pub}` : rec[2]; }
    const many = secs.length > 1;
    const secret = secs.map((s, i) => {
      const body = trimBlock(s.lines);
      return many ? `비밀 ${s.no || i + 1}\n\n${body}` : body;
    }).filter(Boolean).join("\n\n");
    return { kind: "ho", title, pub, secret };
  });
}

/** 시나리오 텍스트에서 '●정보 「제목」' / '●HO「제목」' 블록을 뽑는다. 【비밀】 줄 아래는 비밀, '※이 정보에 【비밀】은 없다' 줄은 버린다. ―――·◆·★·다음 ● 에서 블록이 끝난다.
 *  '[핸드아웃 앞면]' 줄이 있으면 앞면/뒷면 형식으로 읽는다 (parseSides) */
export function parseBlocks(text) {
  const all = String(text ?? "").replace(/\r\n?/g, "\n").split("\n");
  if (all.some((l) => SIDE_FRONT.test(l))) return parseSides(all);
  const out = [];
  let cur = null;
  const flush = () => {
    if (!cur) return;
    const pubL = [], secL = []; let sec = false;
    for (const l of cur.lines) {
      if (/^\s*【비밀】\s*$/.test(l)) { sec = true; continue; }
      if (/^\s*※\s*이 정보에 【비밀】은 없다/.test(l)) continue;
      (sec ? secL : pubL).push(l);
    }
    const j = (a) => a.join("\n").replace(/^\s+|\s+$/g, "").replace(/\n{3,}/g, "\n\n");
    out.push({ kind: cur.kind, title: cur.title, pub: j(pubL), secret: j(secL) });
    cur = null;
  };
  for (const line of String(text ?? "").replace(/\r\n?/g, "\n").split("\n")) {
    // 제목 줄: ●정보 「제목」 / ●HO「제목」 / ●HO:제목 (한 줄 전체가 제목일 때만 — 목차처럼 한 줄에 여러 개가 나열된 줄은 제외)
    const m = line.match(/^\s*●\s*(정보|HO|핸드아웃)\s*[「『]([^」』]+)[」』]\s*$/i) ?? line.match(/^\s*●\s*(정보|HO|핸드아웃)\s*[:：]\s*(.+?)\s*$/i);
    if (m) { flush(); cur = { kind: m[1] === "정보" ? "info" : "ho", title: m[2].trim(), lines: [] }; continue; }
    if (/^\s*(―{3,}|-{3,}|ー{3,}|◆|★|●)/.test(line)) { flush(); continue; }
    if (cur) cur.lines.push(line);
  }
  flush();
  return out;
}

/** 붙여넣은 시나리오 텍스트로 정보·핸드아웃을 한꺼번에 만든다 (GM 이 버튼을 눌렀을 때만) */
export async function importBlocks(text, scenarioId) {
  if (!game.user.isGM) return 0;
  const blocks = parseBlocks(text);
  for (const b of blocks) await createHandout({ title: b.title, pub: b.pub, secret: b.secret, talent: "", scenarioId, kind: b.kind });
  return blocks.length;
}

/** 세션 도우미 목록에서 이 항목이 펼쳐져 있는가.
 *  기본값(플레이어는 펼침, GM 은 접힘)에서 사용자가 직접 머리줄을 눌러 바꾼 항목(toggled)만 뒤집는다.
 *  그래서 나중에 공개된 항목은 플레이어에게 늘 펼쳐진 채로 나온다 */
export function hoIsOpen(id, gm, toggled) { return !gm !== !!toggled?.has(id); }
