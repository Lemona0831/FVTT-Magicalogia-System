/**
 * 세션 도우미 '룰' 탭. 내용은 일지 폴더 "룰 모음" 에 있는 일지들이다 (GM 이 일지를 추가·수정하면 그대로 반영).
 * 기본 항목은 data/rules.json (설치본에만 둔다 — .gitignore 참고) 에서 GM 이 버튼을 눌러 일지로 만든다.
 * 월드 데이터는 GM 이 버튼을 누를 때만 바뀐다.
 */
import { escapeHTML } from "./escape.js";

const DATA_URL = "systems/magicalogia/data/rules.json";
export const RULE_FOLDER = "룰 모음";

export const ruleFolder = () => game.folders.find((f) => f.type === "JournalEntry" && f.name === RULE_FOLDER) ?? null;

const pageHTML = (j) => j.pages.contents.filter((p) => p.type === "text").sort((a, b) => a.sort - b.sort).map((p) => p.text?.content ?? "").join("");
const enrich = (j, secrets) => TextEditor.enrichHTML(pageHTML(j), { async: true, secrets, relativeTo: j });

/** 지금 사용자가 볼 수 있는 룰 항목 (새로 추가한 일지는 sort 가 0 이라 맨 뒤로 보낸다) */
export async function ruleRows(open) {
  const f = ruleFolder(); if (!f) return [];
  const key = (j) => j.sort || Number.MAX_SAFE_INTEGER;
  const docs = game.journal.filter((j) => j.folder?.id === f.id && j.testUserPermission(game.user, "OBSERVER"))
    .sort((a, b) => key(a) - key(b) || a.name.localeCompare(b.name, "ko"));
  return Promise.all(docs.map(async (j) => ({ id: j.id, name: j.name, html: await enrich(j, j.isOwner), open: !!open?.has(j.id), canEdit: j.isOwner })));
}

const entryData = (name, html, folder, sort = 0) => ({
  name, folder, sort, ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER },
  pages: [{ name, type: "text", text: { content: html, format: CONST.JOURNAL_ENTRY_PAGE_FORMATS.HTML } }]
});

const ensureFolder = async () => ruleFolder() ?? Folder.create({ name: RULE_FOLDER, type: "JournalEntry" });

/** 기본 룰을 일지로 만든다. 이름이 같은 일지가 이미 있으면 건너뛴다 (수정한 내용을 덮어쓰지 않는다). 만든 개수를 돌려준다 */
export async function seedRules() {
  let db;
  try { const r = await fetch(DATA_URL, { cache: "no-cache" }); if (!r.ok) throw new Error(String(r.status)); db = await r.json(); }
  catch (e) { ui.notifications.warn("data/rules.json 을 불러오지 못했습니다."); return 0; }
  const folder = await ensureFolder();
  const have = new Set(game.journal.filter((j) => j.folder?.id === folder.id).map((j) => j.name));
  const add = (db.rules ?? []).map((r, i) => ({ r, i })).filter(({ r }) => !have.has(r.name)).map(({ r, i }) => entryData(r.name, r.html, folder.id, (i + 1) * 100000));
  if (add.length) await JournalEntry.createDocuments(add);
  return add.length;
}

export async function newRule() {
  const folder = await ensureFolder();
  const j = await JournalEntry.create(entryData("새 룰", "", folder.id));
  j?.sheet.render(true);
  return j;
}

export async function postRule(id) {
  const j = game.journal.get(id); if (!j) return;
  const html = await enrich(j, false);
  return ChatMessage.create({ speaker: { alias: "룰" }, content: `<div class="mglg-rule-chat"><h3>${escapeHTML(j.name)}</h3>${html}</div>` });
}

/** 공백을 무시하고 찾는다 ("집중방어" 로도 "집중 방어" 가 찾아지게) */
export const ruleMatches = (text, q) => String(text ?? "").replace(/\s+/g, "").toLowerCase().includes(String(q ?? "").replace(/\s+/g, "").toLowerCase());

/**
 * 룰 창에서 읽기 좋게 본문을 다듬는다 (일지 내용은 바꾸지 않는다).
 *  - <h2> 에 번호를 붙여 왼쪽 목차로 쓴다
 *  - "<li><b>용어</b> : 설명" 꼴의 목록은 용어를 윗줄로 분리한다
 */
export function decorateRule(html) {
  const sections = [];
  const out = String(html ?? "")
    .replace(/<h2(\s[^>]*)?>([\s\S]*?)<\/h2>/gi, (m, attrs, inner) => {
      const i = sections.length;
      sections.push({ i, title: inner.replace(/<[^>]+>/g, "").trim() });
      return `<h2${attrs ?? ""} data-sec="${i}">${inner}</h2>`;
    })
    .replace(/<li>\s*<(b|strong)>([^<]+)<\/\1>\s*[:：]\s*/gi, (m, tag, term) => `<li class="mglg-rb-term"><${tag}>${term}</${tag}>`);
  return { html: out, sections };
}

/**
 * 룰 이름에서 본문 링크용 별칭을 만든다. 이름이 길어도("드라마 장면에서의 간단 마법(속주)") 본문의 짧은 말("속주")로 이어지게 한다.
 *  - 이름 전체, 괄호 안의 말, "와/과/및/·/," 로 나눈 토막, 끝의 "장면/효과/확정" 을 뗀 말
 */
export function ruleAliases(name) {
  const out = new Set();
  const add = (s) => { s = String(s ?? "").trim(); if ([...s.replace(/\s+/g, "")].length >= 2) out.add(s); };
  const full = String(name ?? "").trim();
  add(full);
  for (const piece of full.split(/[()（）]/)) {
    // "A와 B" 는 첫 접속어에서 한 번만 나눈다 (뒤쪽 이름 안의 "과" 에서 또 쪼개지지 않게)
    const m = /^(.+?)(?:와|과|및) (.+)$/.exec(piece.trim());
    for (const part of m ? [m[1], m[2]] : [piece]) {
      add(part);
      const cut = part.trim().replace(/\s*(장면|효과|확정)$/, "");
      if (cut !== part.trim()) add(cut);
    }
  }
  return [...out].sort((a, b) => b.length - a.length);
}

const escapeRe = (c) => c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** 공백이 있든 없든 맞는 정규식 조각 */
const looseRe = (s) => [...s.replace(/\s+/g, "")].map(escapeRe).join("\\s*");

/**
 * 본문에서 다른 룰 항목의 이름(별칭)이 나오면 그 항목으로 가는 링크로 감싼다. 같은 대상은 한 항목에서 처음 한 번만 건다.
 * 태그 안, 링크 안, 제목(h1~h6) 안은 건드리지 않는다. 일지 내용은 바꾸지 않고 보여 줄 때만 적용한다.
 * @param {string} html
 * @param {string} selfId  지금 항목 (자기 자신으로는 링크하지 않는다)
 * @param {{id:string,name:string}[]} targets
 */
export function linkRules(html, selfId, targets) {
  const map = new Map();   // 공백 없는 소문자 별칭 → 대상
  for (const t of targets) {
    if (t.id === selfId) continue;
    for (const a of ruleAliases(t.name)) { const k = a.replace(/\s+/g, "").toLowerCase(); if (!map.has(k)) map.set(k, t); }
  }
  if (!map.size) return String(html ?? "");
  const keys = [...map.keys()].sort((a, b) => b.length - a.length);
  const re = new RegExp(keys.map(looseRe).join("|"), "gi");
  const done = new Set();
  let skip = 0;
  return String(html ?? "").split(/(<[^>]+>)/).map((seg) => {
    if (seg.startsWith("<")) {
      const m = /^<(\/?)(a|h[1-6])[\s>/]/i.exec(seg);
      if (m) skip = Math.max(0, skip + (m[1] ? -1 : 1));
      return seg;
    }
    if (skip || !seg) return seg;
    return seg.replace(re, (hit) => {
      const t = map.get(hit.replace(/\s+/g, "").toLowerCase());
      if (!t || done.has(t.id)) return hit;
      done.add(t.id);
      return `<a href="#" class="mglg-rb-link" data-go="${t.id}" title="${escapeHTML(t.name)}">${hit}</a>`;
    });
  }).join("");
}
