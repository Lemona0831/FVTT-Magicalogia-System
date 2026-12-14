/**
 * 세션 로그를 읽기 좋은 인쇄용 문서로 연다 (브라우저의 'PDF로 저장' 으로 받는다).
 *  - 공개 메시지만: 귓속말·GM 전용(blind) 메시지는 넣지 않는다
 *  - 대본처럼: 장면 열기·끝은 구분선, 묘사는 명조 문단, 캐릭터 대사는 '이름 | 대사', PL 대화는 작고 흐리게,
 *    판정 카드는 한 줄 요약(결과·눈·목표치), 플롯은 공격/방어 눈, 마법 카드는 이름·타입·효과
 *  - 같은 사람이 이어서 한 말은 한 덩어리로 묶는다
 * 계산(분류·문서 만들기)은 문자열만 다뤄 Foundry 없이 테스트한다. 화면은 openChatLog 가 연다.
 */
import { escapeHTML } from "./escape.js";

const GAP_SESSION = 3 * 3600 * 1000;   // 이만큼 끊겼으면 다른 세션으로 본다
const GAP_GROUP = 5 * 60 * 1000;       // 같은 사람 말을 한 덩어리로 묶는 간격

/** 공개 메시지인가 (귓속말·GM 전용 굴림 제외) */
export const isPublic = (m) => !(m.whisper?.length) && !m.blind;

/** 마지막 세션의 시작 시각: 시간순 메시지에서 마지막으로 3시간 넘게 끊긴 뒤의 첫 메시지 */
export function lastSessionStart(times) {
  let start = times[0] ?? 0;
  for (let i = 1; i < times.length; i++) if (times[i] - times[i - 1] > GAP_SESSION) start = times[i];
  return start;
}

/* ---------- HTML 조각 다루기 (우리 시스템·chat-sidekick 이 만든 정해진 모양) ---------- */
const textOf = (html) => String(html ?? "")
  .replace(/<rp>[\s\S]*?<\/rp>|<rt>[\s\S]*?<\/rt>/gi, "")
  .replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, "")
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&#39;/g, "'").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&")
  .replace(/\s+/g, " ").trim();
const pick = (html, cls) => { const m = String(html).match(new RegExp(`<(\\w+)[^>]*class="[^"]*\\b${cls}\\b[^"]*"[^>]*>([\\s\\S]*?)</\\1>`)); return m ? m[2] : ""; };

/** 그대로 옮길 HTML: 그림·스크립트·인라인 스타일·이벤트 속성을 빼고 글자 꾸밈만 남긴다 */
export function cleanHTML(html) {
  return String(html ?? "")
    .replace(/<(script|style|iframe|object)[\s\S]*?<\/\1>/gi, "")
    .replace(/<img[^>]*>/gi, "")
    .replace(/\s(style|on\w+|class|id|data-[\w-]+)="[^"]*"/gi, "")
    .replace(/<h[1-6]>/gi, "<b>").replace(/<\/h[1-6]>/gi, "</b>")
    .replace(/<(\/?)div>/gi, (_, s) => (s ? "" : "<br>"))
    .replace(/^(\s*<br>)+/i, "").trim();
}

const OUTCOME = { success: "성공", fail: "실패", special: "스페셜", fumble: "펌블" };

/** 판정 카드 → 요약 */
export function parseCard(html) {
  const out = (String(html).match(/\bout-(\w+)/) || [])[1] ?? "";
  const dice = [...String(html).matchAll(/<div class="mglg-die">([\s\S]*?)<\/div>/g)].map((d) => (d[1].match(/mglg-pip on/g) || []).length);
  return {
    who: textOf(pick(html, "mglg-card-who")), title: textOf(pick(html, "mglg-card-title")),
    total: textOf(pick(html, "mglg-total")), dice, out,
    result: textOf(pick(html, "mglg-card-result")).replace(/[!！]+$/, "") || OUTCOME[out] || "",
    target: textOf(pick(html, "mglg-card-target")), text: textOf(pick(html, "mglg-card-text")),
    table: /\bmglg-tcard\b/.test(html)
  };
}

/** 플롯 결과 → 줄 목록 */
export function parsePlot(html) {
  const head = textOf(pick(html, "pvs"));
  const rows = [...String(html).matchAll(/<div class="pr">([\s\S]*?)<\/div>/g)].map((r) => ({
    label: textOf(pick(r[1], "pl")),
    dice: [...r[1].matchAll(/<span class="pd (\w+)"><img[^>]*alt="(\d+)"/g)].map((d) => ({ n: d[2], gone: d[1] === "gone" }))
  }));
  const notes = [...String(html).matchAll(/<li>([\s\S]*?)<\/li>/g)].map((l) => textOf(l[1]));
  return { head, rows, notes, result: textOf(pick(html, "pres")) };
}

/** 마법 카드 → 이름·타입 줄·효과 */
export function parseSpell(html) {
  const name = pick(html, "mglg-spellcard-head").replace(/<img[^>]*>/g, "").replace(/<\/?b>/g, "").trim();
  const cells = [...String(html).matchAll(/<td>([\s\S]*?)<\/td>/g)].map((c) => textOf(c[1]));
  const ths = [...String(html).matchAll(/<th>([\s\S]*?)<\/th>/g)].map((c) => textOf(c[1]));
  return { name: cleanHTML(name), meta: ths.map((h, i) => cells[i] ? `${h} ${cells[i]}` : "").filter(Boolean), body: cleanHTML(pick(html, "mglg-spellcard-body")) };
}

/**
 * 메시지 하나 → 로그 항목
 * @param m {style, alias, content, flags, timestamp}
 */
export function classify(m) {
  const c = String(m.content ?? ""), f = m.flags ?? {}, csk = f["chat-sidekick"] ?? {};
  const who = String(m.alias ?? "").replace(/\s*\(PL\)$/, "");
  const base = { who, time: m.timestamp };
  if (/class="csk-open-card"/.test(c)) {
    const sc = csk.scene ?? {};
    const sub = textOf(pick(c, "csk-open-sub")), ph = sc.phase ? { phase: sc.phase, cycle: Number(sc.cycle) || 0 } : phaseFromSub(sub);
    return { ...base, kind: "scene", title: textOf(pick(c, "csk-open-title")) || who, sub, master: !!sc.master, ...ph };
  }
  if (/class="csk-end-card"/.test(c)) return { ...base, kind: "end", text: textOf(c) };
  if (/class="mglg-card\b/.test(c)) return { ...base, kind: "roll", card: parseCard(c) };
  if (/class="mglg-plot"/.test(c)) return { ...base, kind: "plot", plot: parsePlot(c) };
  if (/class="mglg-spellcard"/.test(c)) return { ...base, kind: "spell", spell: parseSpell(c) };
  if (/class="mglg-sess-chat"/.test(c)) return { ...base, kind: "note", who: who === "세션" ? "" : who, html: cleanHTML(c) };
  // 일반 주사위 굴림 (/r 2d6 등): 내용이 결과 숫자뿐
  const roll = m.rolls?.[0];
  if (roll && !/</.test(c)) {
    return { ...base, kind: "roll", card: { who, title: m.flavor || "굴림", total: String(roll.total ?? textOf(c)), dice: [], out: "", result: "", target: roll.formula ? String(roll.formula).replace(/\s*\+\s*0$/, "") : "", text: "", table: true } };
  }
  if (csk.type === "desc" || (m.style === 0 && f.cgmp?.subType === 1 && !csk.type)) return { ...base, kind: "desc", html: cleanHTML(c) };
  if (csk.type === "pl" || m.style === 1) return { ...base, kind: "pl", html: cleanHTML(c) };
  if (m.style === 2 || m.style === 3) return { ...base, kind: "say", html: cleanHTML(c) };
  return { ...base, kind: "note", html: cleanHTML(c) };   // 그 밖의 시스템 메시지 (마력 결정 등)
}

/** 같은 사람이 이어서 한 말(대사·PL·묘사)을 묶는다 */
export function group(entries) {
  const out = [];
  for (const e of entries) {
    const prev = out.at(-1);
    if (prev && ["say", "pl", "desc"].includes(e.kind) && prev.kind === e.kind && prev.who === e.who && e.time - prev.lastTime <= GAP_GROUP) {
      prev.parts.push(e.html); prev.lastTime = e.time; continue;
    }
    out.push(["say", "pl", "desc"].includes(e.kind) ? { ...e, parts: [e.html], lastTime: e.time } : e);
  }
  return out;
}

/** 진행 단계 이름: 도입 / 메인 n사이클 / 클라이맥스. 모르면 null */
export function phaseLabel(phase, cycle) {
  if (phase === "intro") return "도입";
  if (phase === "main") return `메인 ${Math.max(1, Number(cycle) || 1)}사이클`;
  if (phase === "climax") return "클라이맥스";
  return null;
}
/** 단계 플래그가 없는 예전 열기 카드: 부제 맨 앞("메인 3사이클 · …")에서 단계를 읽는다 */
export function phaseFromSub(sub) {
  const head = String(sub ?? "").split(/\s*·\s*/)[0];
  const m = head.match(/^(?:메인 )?(\d+)사이클$/);
  if (m) return { phase: "main", cycle: Number(m[1]) };
  if (/^도입( 페이즈)?$/.test(head)) return { phase: "intro", cycle: 0 };
  if (/^클라이맥스( 페이즈)?$/.test(head)) return { phase: "climax", cycle: 0 };
  return { phase: null, cycle: 0 };
}
const SUB_SKIP = /^(도입|도입 페이즈|클라이맥스|메인 \d+사이클|\d+사이클|\d+번째 장면|.+의 장면 안)$/;
/** 목차 항목 이름: "셰리의 장면 · 옥상". 부제에서 단계·순번·'…의 장면 안'은 뺀다 (소제목이 이미 말한다) */
export function sceneLabel(e) {
  const extra = String(e.sub ?? "").split(/\s*·\s*/).filter((x) => x && !SUB_SKIP.test(x));
  return [e.title, ...extra].filter(Boolean).join(" · ");
}
/** 목차 한 줄의 조각: 이름("…의 장면" 뺌)·부제·마스터 장면인가 */
export function sceneParts(e) {
  const title = String(e.title ?? "");
  const master = !!e.master || /^마스터/.test(title);
  const note = String(e.sub ?? "").split(/\s*·\s*/).filter((x) => x && !SUB_SKIP.test(x)).join(" · ");
  return { name: master ? "마스터 장면" : title.replace(/\s*의 장면$/, ""), note, master };
}
/** 묘사 속 단계 표시("도입 페이즈", "클라이맥스", "엔딩")를 찾는다. 첫 것만 목차에 쓴다 */
const MARKS = [["intro", /^도입( 페이즈)?$/], ["climax", /^클라이맥스( 페이즈)?$/], ["end", /^엔딩( 페이즈)?$/]];
const markOf = (e) => e.kind === "desc" ? MARKS.find(([, re]) => (e.parts ?? []).some((p) => String(p).split(/<br\s*\/?>|<\/p>/i).some((l) => re.test(textOf(l)))))?.[0] ?? null : null;
const sceneKey = (e) => e.phase === "main" ? `main:${Math.max(1, Number(e.cycle) || 1)}` : (e.phase === "intro" || e.phase === "climax" ? e.phase : null);
const KEY_LABEL = { intro: "도입 페이즈", climax: "클라이맥스", end: "엔딩" };
/** 목차 묶음 이름: 도입 페이즈 / n사이클 / 클라이맥스 / 엔딩 */
export const groupLabel = (key) => key ? (KEY_LABEL[key] ?? `${key.split(":")[1]}사이클`) : null;
/**
 * 로그 항목 → 목차 (순수 함수).
 *  - 본문 소제목(h2.phase): 단계가 바뀌는 첫 장면 앞 (예전과 같다)
 *  - 목차 묶음: 장면의 단계가 바뀔 때, 그리고 묘사 속 '도입 페이즈'·'클라이맥스'·'엔딩' 표시에서 새로 연다.
 *    표시 뒤에 앞 묶음과 같은 단계(또는 단계 없음)의 장면이 오면 표시의 묶음에 넣는다
 *  - 묶음의 링크(href): 표시가 있으면 표시, 아니면 본문 소제목, 아니면 첫 장면
 * @returns {{sections: {key,label,href,marker:boolean,scenes:{id,label,name,note,master,time,idx}[],idx}[],
 *   anchors: Map<number,{scene?:string, phase?:{id,label}, mark?:string}>}}  idx = items 안의 위치
 */
export function buildToc(items) {
  const sections = [], anchors = new Map(), used = new Set();
  let cur = null, bodyLabel = null, nScene = 0, nPhase = 0, prevKey = null;
  items.forEach((e, idx) => {
    const mk = markOf(e);
    if (mk && !used.has(mk)) {
      used.add(mk);
      const id = `ph-${mk}`;
      anchors.set(idx, { mark: id });
      if (cur?.key === mk) return;
      prevKey = cur?.key ?? null;
      cur = { key: mk, label: groupLabel(mk), href: id, marker: true, scenes: [], idx };
      sections.push(cur);
      return;
    }
    if (e.kind !== "scene") return;
    const label = phaseLabel(e.phase, e.cycle), key = sceneKey(e);
    const id = `sc-${++nScene}`, mark = { scene: id };
    if (label && label !== bodyLabel) { mark.phase = { id: `ph-${++nPhase}`, label }; bodyLabel = label; }
    const join = cur && (!key || key === cur.key || (cur.marker && key === prevKey));
    if (!join) {
      prevKey = null;
      cur = { key, label: groupLabel(key), href: mark.phase?.id ?? id, marker: false, scenes: [], idx };
      sections.push(cur);
    }
    cur.scenes.push({ id, label: sceneLabel(e), ...sceneParts(e), time: e.time, idx });
    anchors.set(idx, mark);
  });
  return { sections: sections.some((s) => s.scenes.length) ? sections : [], anchors };
}
function tocHTML(sections, pcs = new Map()) {
  const E = escapeHTML;
  const all = sections.flatMap((s) => s.scenes);
  const days = [...new Set(all.map((c) => fmtDay(c.time)))];
  const multi = days.length > 1;
  let prevDay = null;
  const row = (c) => {
    const day = fmtDay(c.time);
    const div = day !== prevDay && (prevDay !== null || multi) ? `<li class="day${prevDay === null ? " first" : ""}"><span>${E(day)}</span></li>` : "";
    prevDay = day;
    const col = c.master ? "" : (pcs.get(c.name) ?? "#8a857d");
    return div + `<li class="${c.master ? "ms" : "pc"}"><a href="#${c.id}"><i class="dot"${col ? ` style="--c:${col}"` : ""}></i>`
      + `<span class="nm">${E(c.name)}</span>${c.note ? `<span class="nt">${E(c.note)}</span>` : ""}<span class="tm">${fmtTime(c.time)}</span></a></li>`;
  };
  const meta = `${all.length}개 장면` + (multi ? ` · ${days.join(", ")}` : "");
  return `<nav class="toc" id="toc" aria-label="목차"><div class="toc-h"><h2>목차</h2><span class="meta">${E(meta)}</span></div>`
    + sections.map((s) => {
      const ph = s.label ? `<a class="ph" href="#${s.href}">${E(s.label)}</a>` : `<span class="ph"></span>`;
      return s.scenes.length ? `<div class="grp">${ph}<ol>${s.scenes.map(row).join("")}</ol></div>` : `<div class="grp solo">${ph}</div>`;
    }).join("") + `</nav>`;
}

const fmtTime = (t) => { const d = new Date(t); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
const fmtDay = (t) => { const d = new Date(t); return `${d.getMonth() + 1}월 ${d.getDate()}일`; };
const fmtDate = (t) => { const d = new Date(t); return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일`; };

/** 한 줄: ':: ' 로 시작하는 줄은 지문(행동 묘사)으로 */
export function lineHTML(html) {
  const m = String(html).match(/^\s*::\s*([\s\S]*)$/);
  return m ? `<p class="act">${m[1]}</p>` : `<p>${html}</p>`;
}
/** PC 이름별 색 (이름 글자에만). NPC·GM 은 흐린 글자색 */
const PC_COLORS = ["#2f5f8f", "#8f3a5c", "#3a7550", "#8a5a24", "#5b4a8f", "#2f7a7a"];

function entryHTML(e, pcs = new Map()) {
  const E = escapeHTML;
  switch (e.kind) {
    case "scene": return `<h2 class="scene"${e.anchor ? ` id="${e.anchor}"` : ""}><span class="t">${E(e.title)}</span>${e.sub ? `<span class="s">${E(e.sub)}</span>` : ""}<span class="tm">${fmtTime(e.time)}</span></h2>`;
    case "end": return `<p class="end">${E(e.text)}</p>`;
    case "desc": return `<div class="desc"${e.anchor ? ` id="${e.anchor}"` : ""}>${e.parts.map((p) => `<p>${p}</p>`).join("")}</div>`;
    case "say": {
      const col = pcs.get(e.who);
      return `<div class="say${col ? " pc" : ""}"><div class="who"${col ? ` style="color:${col}"` : ""}>${E(e.who)}</div><div class="line">${e.parts.map(lineHTML).join("")}</div></div>`;
    }
    case "pl": return `<div class="pl"><div class="who">${E(e.who)}</div><div class="line">${e.parts.map((p) => `<p>${p}</p>`).join("")}</div></div>`;
    case "roll": {
      const c = e.card;
      const dice = c.dice.length ? `<span class="dice">${c.dice.join(" · ")}</span>` : "";
      return `<div class="roll ${c.out ? `out-${E(c.out)}` : ""}"><div class="rh"><span class="rw">${E(c.who || e.who)}</span><span class="rt">${E(c.title)}</span>`
        + `<span class="rv"><b>${E(c.total)}</b>${dice}</span>${c.table ? "" : `<span class="rr">${E(c.result)}</span>`}${c.target ? `<span class="rg">${E(c.target)}</span>` : ""}</div>`
        + (c.text ? `<p class="rx">${E(c.text)}</p>` : "") + `</div>`;
    }
    case "plot": {
      const p = e.plot;
      return `<div class="roll plot"><div class="rh"><span class="rw">플롯</span><span class="rt">${E(p.head)}</span></div>`
        + p.rows.map((r) => `<p class="pr"><span class="pl-l">${E(r.label)}</span>${r.dice.map((d) => `<span class="pd${d.gone ? " gone" : ""}">${E(d.n)}</span>`).join("")}</p>`).join("")
        + (p.result ? `<p class="rx">${E(p.result)}</p>` : "") + p.notes.map((n) => `<p class="rx">${E(n)}</p>`).join("") + `</div>`;
    }
    case "spell": {
      const s = e.spell;
      return `<div class="roll spell"><div class="rh"><span class="rw">${E(e.who)}</span><span class="rt">${s.name}</span>${s.meta.length ? `<span class="rg">${E(s.meta.join(" · "))}</span>` : ""}</div>${s.body ? `<div class="rx">${s.body}</div>` : ""}</div>`;
    }
    default: return `<p class="note">${e.who ? `<span class="nw">${E(e.who)}</span> · ` : ""}${e.html}</p>`;
  }
}

const CSS = `
:root { --ink:#1d1c1a; --sub:#5f5b55; --mute:#8a857d; --line:#dedad3; --paper:#ffffff; --tint:#f6f4f0; }
* { box-sizing: border-box; }
html { background: #ecebe8; }
body { margin: 0; color: var(--ink); font: 400 15px/1.75 "Gothic A1","Malgun Gothic",sans-serif; word-break: keep-all; overflow-wrap: anywhere; }
.bar { position: sticky; top: 0; z-index: 2; display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; padding: 12px 24px; background: #1f1e1c; color: #edebe7; font-size: 13px; }
.bar label { display: inline-flex; align-items: center; gap: 4px; cursor: pointer; }
.bar button { height: 32px; padding: 0 16px; border: 0; border-radius: 6px; background: #edebe7; color: #1f1e1c; font: 500 13px "Gothic A1","Malgun Gothic",sans-serif; cursor: pointer; }
.bar .hint { color: #b8b4ad; }
@media (max-width: 900px) { .bar .hint { display: none; } }
.bar button.ghost { background: transparent; color: #edebe7; box-shadow: inset 0 0 0 1px rgba(237,235,231,.24); }
.bar .sp { flex: 1; }
.page { max-width: 760px; margin: 24px auto; padding: 48px 56px; background: var(--paper); box-shadow: 0 1px 4px rgba(0,0,0,.12); }
header { margin-bottom: 32px; padding-bottom: 16px; border-bottom: 1px solid var(--ink); }
header h1 { margin: 0 0 4px; font: 600 26px/1.3 Hahmlet,"Batang",serif; }
header p { margin: 0; color: var(--sub); font-size: 13px; }
p { margin: 0; }
h2.scene { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 12px; margin: 40px 0 16px; padding: 12px 16px; background: var(--tint); border-left: 3px solid var(--ink); font: 600 19px/1.4 Hahmlet,"Batang",serif; break-after: avoid; }
main > h2.scene ~ h2.scene, main > h2.scene ~ h2.phase { break-before: page; }
main > h2.phase + h2.scene { break-before: auto; }
h2.phase { margin: 48px 0 0; padding-bottom: 8px; border-bottom: 1px solid var(--ink); font: 600 23px/1.3 Hahmlet,"Batang",serif; break-after: avoid; }
h2.phase + h2.scene { margin-top: 16px; }
.toc { margin: 0 0 40px; }
.toc-h { display: flex; align-items: baseline; gap: 12px; margin: 0 0 12px; padding-bottom: 8px; border-bottom: 1px solid var(--ink); }
.toc-h h2 { margin: 0; font: 600 17px/1.4 Hahmlet,"Batang",serif; }
.toc-h .meta { margin-left: auto; color: var(--mute); font-size: 12px; font-variant-numeric: tabular-nums; }
.toc .grp { display: grid; grid-template-columns: 6em 1fr; gap: 0 16px; padding: 8px 0; border-bottom: 1px solid var(--line); break-inside: avoid; }
.toc .grp.solo { padding: 6px 0; }
.toc .ph { color: var(--ink); font: 600 14px/28px Hahmlet,"Batang",serif; text-decoration: none; }
.toc a.ph:hover { text-decoration: underline; }
.toc ol { margin: 0; padding: 0; list-style: none; }
.toc li a { display: flex; align-items: center; gap: 8px; min-height: 28px; margin: 0 -8px; padding: 0 8px; border-radius: 4px; color: inherit; text-decoration: none; font-size: 13.5px; }
.toc li a:hover { background: var(--tint); }
.toc .dot { flex: none; width: 8px; height: 8px; border-radius: 50%; background: var(--c, transparent); box-shadow: inset 0 0 0 1px var(--c, var(--mute)); -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.toc li.ms .dot { border-radius: 2px; }
.toc .nm { font-weight: 500; white-space: nowrap; }
.toc li.ms .nm { color: var(--sub); }
.toc .nt { color: var(--sub); min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.toc .nt::before { content: "· "; color: var(--mute); }
.toc li .tm { margin-left: auto; padding-left: 12px; color: var(--mute); font-size: 12px; font-variant-numeric: tabular-nums; }
.toc li.day { display: flex; align-items: center; gap: 8px; height: 24px; color: var(--mute); font-size: 11.5px; }
.toc li.day::after { content: ""; flex: 1; border-top: 1px dashed var(--line); }
.toc li.day:not(.first) { margin-top: 4px; }
.bar .tocl { padding: 0 4px; color: #edebe7; text-decoration: none; }
.bar .tocl:hover { text-decoration: underline; }
h2.scene, h2.phase, .desc[id], .toc { scroll-margin-top: 72px; }
h2.scene .s { color: var(--sub); font: 400 12px "Gothic A1",sans-serif; }
h2.scene .tm { margin-left: auto; color: var(--mute); font: 400 12px "Gothic A1",sans-serif; font-variant-numeric: tabular-nums; }
.end { margin: 12px 0 0; color: var(--mute); font-size: 12px; text-align: center; }
.desc { margin: 16px 0; padding: 4px 0 4px 16px; border-left: 2px solid var(--line); font: 500 15px/1.9 Hahmlet,"Batang",serif; color: #2b2925; }
.desc p + p { margin-top: 4px; }
.say, .pl { display: grid; grid-template-columns: 8em 1fr; gap: 16px; margin: 10px 0; break-inside: avoid; }
.say .who { font-weight: 600; text-align: right; color: var(--sub); }
.say .line p + p, .pl .line p + p { margin-top: 3px; }
.say .act { color: var(--sub); font-size: 0.93em; }
.pl { font-size: 12px; line-height: 1.6; color: var(--mute); }
.pl .who { text-align: right; min-width: 0; overflow-wrap: anywhere; }
.pl .who::after { content: " · PL"; }
.roll { margin: 10px 0 10px 9em; padding: 6px 12px; background: var(--tint); border-left: 2px solid var(--line); border-radius: 0 4px 4px 0; font-size: 12.5px; line-height: 1.6; break-inside: avoid; }
.roll .rh { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 10px; }
.roll .rw { font-weight: 600; }
.roll .rt { color: var(--sub); }
.roll .rv b { font-size: 14px; font-weight: 600; font-variant-numeric: tabular-nums; }
.roll .dice { margin-left: 6px; color: var(--mute); font-variant-numeric: tabular-nums; }
.roll .rr { font-weight: 600; }
.roll .rg { color: var(--mute); }
.roll.out-fail .rr, .roll.out-fumble .rr { color: #9b3b2f; }
.roll .rx { margin-top: 2px; color: var(--sub); }
.roll .rx p + p { margin-top: 2px; }
i, em { font-style: normal; }
.roll .rx i { color: var(--mute); }
.roll .pr { display: flex; align-items: center; gap: 6px; margin-top: 2px; }
.roll .pl-l { width: 6em; color: var(--sub); }
.roll .pd { display: inline-block; min-width: 20px; padding: 0 4px; border: 1px solid var(--line); border-radius: 4px; background: #fff; text-align: center; font-variant-numeric: tabular-nums; }
.roll .pd.gone { color: var(--mute); text-decoration: line-through; }
.note { margin: 6px 0 6px 9em; color: var(--mute); font-size: 12.5px; }
.note .nw { color: var(--ink); }
body.no-pl .pl, body.no-roll .roll, body.no-roll .note { display: none; }
@page { size: A4; margin: 18mm 18mm 20mm; @bottom-center { content: counter(page); font: 9pt "Gothic A1",sans-serif; color: #8a857d; } }
@media print {
  html { background: none; }
  body { font-size: 10.5pt; line-height: 1.8; }
  .say, .pl { margin: 7pt 0; }
  .bar { display: none; }
  .page { max-width: none; margin: 0; padding: 0; box-shadow: none; }
  .desc { font-size: 11pt; }
  .toc { break-after: page; }
  .toc li a:hover { background: none; }
}
@media (max-width: 640px) {
  .page { margin: 0; padding: 24px 16px; }
  .say, .pl { grid-template-columns: 1fr; gap: 0; }
  .say .who, .pl .who { text-align: left; }
  .roll, .note { margin-left: 0; }
  .toc .grp { grid-template-columns: 1fr; }
  h2.scene, h2.phase, .desc[id], .toc { scroll-margin-top: 112px; }
}`;

/**
 * 로그 문서 전체 HTML
 * @param messages 시간순 {style, alias, content, flags, timestamp, whisper, blind}
 * @param opts {title, players: string[], fontUrl}
 */
export function buildLogHTML(messages, { title = "세션 로그", players = [], pcs = [], fontUrl = "", embedded = false } = {}) {
  const pcColor = new Map(pcs.map((n, i) => [n, PC_COLORS[i % PC_COLORS.length]]));
  const pub = messages.filter(isPublic);
  const items = group(pub.map(classify));
  const toc = buildToc(items);
  const body = items.map((e, i) => {
    const a = toc.anchors.get(i);
    const html = entryHTML(a ? { ...e, anchor: a.scene ?? a.mark } : e, pcColor);
    return a?.phase ? `<h2 class="phase" id="${a.phase.id}">${escapeHTML(a.phase.label)}</h2>\n${html}` : html;
  });
  const t0 = pub[0]?.timestamp, t1 = pub.at(-1)?.timestamp;
  const when = t0 ? `${fmtDate(t0)} ${fmtTime(t0)} – ${fmtDate(t1) === fmtDate(t0) ? "" : `${fmtDate(t1)} `}${fmtTime(t1)}` : "";
  const E = escapeHTML;
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">`
    + `<title>${E(title)} 로그</title>${fontUrl ? `<link rel="stylesheet" href="${E(fontUrl)}">` : ""}<style>${CSS}</style></head>`
    + `<body><div class="bar"><label><input type="checkbox" data-hide="no-pl" checked> PL 대화</label><label><input type="checkbox" data-hide="no-roll" checked> 판정·주사위·알림</label>`
    + (toc.sections.length ? `<a class="tocl" href="#toc">목차로</a>` : "") + `<span class="sp"></span><span class="hint">인쇄 창에서 'PDF로 저장' 또는 'Microsoft Print to PDF'</span>`
    + (embedded ? `<button type="button" id="download" class="ghost">HTML 파일로 받기</button>` : "")
    + `<button type="button" id="print">PDF로 저장</button>`
    + (embedded ? `<button type="button" id="close" class="ghost" aria-label="닫기">닫기</button>` : "") + `</div>`
    + `<main class="page"><header><h1>${E(title)}</h1><p>${E(when)}${players.length ? ` · ${E(players.join(", "))}` : ""}</p></header>`
    + (toc.sections.length ? tocHTML(toc.sections, pcColor) : "")
    + (items.length ? body.join("\n") : `<p class="note">공개된 메시지가 없습니다.</p>`)
    + `</main><script>document.getElementById("print").onclick=()=>print();document.querySelectorAll("[data-hide]").forEach(c=>c.onchange=()=>document.body.classList.toggle(c.dataset.hide,!c.checked));</script></body></html>`;
}

/* ---------- Foundry ---------- */
const FONT_URL = "https://fonts.googleapis.com/css2?family=Hahmlet:wght@500;600&family=Gothic+A1:wght@400;500;600&display=swap";

/**
 * 로그 문서를 Foundry 화면 위에 띄운다 (iframe). 새 창(window.open)은 Foundry 데스크톱 앱과 팝업 차단에서 막히므로 쓰지 않는다.
 * range: "session"(마지막 세션) | "all"
 */
export function openChatLog(range = "session") {
  const all = game.messages.contents.filter((m) => m.visible).sort((a, b) => a.timestamp - b.timestamp);
  const from = range === "all" ? 0 : lastSessionStart(all.filter(isPublic).map((m) => m.timestamp));
  const msgs = all.filter((m) => m.timestamp >= from).map((m) => ({
    style: m.style, alias: m.alias, content: m.content, flavor: m.flavor, flags: m.flags, timestamp: m.timestamp, whisper: m.whisper, blind: m.blind,
    rolls: (m.rolls ?? []).map((r) => ({ formula: r.formula, total: r.total }))
  }));
  const players = game.users.filter((u) => !u.isGM && u.character).map((u) => `${u.character.name} (${u.name})`);
  const pcs = game.users.filter((u) => !u.isGM && u.character).map((u) => u.character.name);
  const opts = { title: game.world.title, players, pcs, fontUrl: FONT_URL };
  const html = buildLogHTML(msgs, { ...opts, embedded: true });

  document.getElementById("mglg-log-view")?.remove();
  const wrap = document.createElement("div");
  wrap.id = "mglg-log-view";
  wrap.style.cssText = "position:fixed;inset:0;z-index:10000;background:#ecebe8;";
  const frame = document.createElement("iframe");
  frame.title = "세션 로그";
  frame.style.cssText = "display:block;width:100%;height:100%;border:0;";
  frame.srcdoc = html;
  wrap.appendChild(frame);
  document.body.appendChild(wrap);

  const close = () => { wrap.remove(); document.removeEventListener("keydown", onKey, true); };
  const onKey = (ev) => { if (ev.key === "Escape") { ev.stopPropagation(); close(); } };
  document.addEventListener("keydown", onKey, true);
  frame.addEventListener("load", () => {
    const d = frame.contentDocument;
    d.addEventListener("keydown", onKey, true);
    d.getElementById("close")?.addEventListener("click", close);
    d.getElementById("download")?.addEventListener("click", () => {
      const name = `${game.world.title} 로그 ${new Date().toLocaleDateString("sv")}.html`.replace(/[\\/:*?"<>|]/g, "_");
      saveDataToFile(buildLogHTML(msgs, opts), "text/html", name);
    });
    d.getElementById("print").onclick = async () => { try { await d.fonts.ready; } catch (e) { /* 기본 글꼴로 인쇄 */ } frame.contentWindow.print(); };
  });
}
