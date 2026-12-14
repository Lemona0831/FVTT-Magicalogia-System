/**
 * 플레이어 공개용 에너미 카드의 계산 (Foundry 없이 테스트한다).
 * 공개 설정은 액터 플래그 magicalogia.enemyCard 에 둔다:
 *   show.<항목>     항목별 공개 (기본 꺼짐). 이름·초상은 늘 공개
 *   spells.<아이템 id>  장서의 마법별 공개 (기본 공개, false 면 감춤)
 *   autoReveal      감춘 마법을 쓰면 자동 공개 (기본 켜짐)
 *   text.<항목>     카드에 보일 글을 GM 이 직접 고친 것 (예: 마력 '7-1'). 비우면 시트 값
 * 플레이어 화면(edit 아님)에는 공개된 것만 넣는다. 감춘 항목은 데이터에서 빠지므로 화면에 나올 수 없다.
 */

export const CARD_FLAG = "enemyCard";
/** 공개 토글 항목. need 가 있으면 그 종류(ENEMY_KINDS 의 soul·trueLook·anchor)일 때만 */
export const CARD_PARTS = [
  { key: "kind", label: "종류·랭크" },
  { key: "mana", label: "마력" },
  { key: "stats", label: "공격력·방어력·근원력" },
  { key: "talents", label: "특기" },
  { key: "soul", label: "혼의 특기", need: "soul" },
  { key: "trueLook", label: "진정한 모습", need: "trueLook" },
  { key: "anchor", label: "앵커", need: "anchor" },
  { key: "desc", label: "설명" }
];

/** 플래그 → 공개 설정 (빠진 값은 기본값) */
export function cardConfig(raw) {
  const r = raw && typeof raw === "object" ? raw : {};
  const show = {};
  for (const p of CARD_PARTS) show[p.key] = r.show?.[p.key] === true;
  const spells = {};
  for (const [id, on] of Object.entries(r.spells ?? {})) if (typeof on === "boolean") spells[id] = on;
  const text = {};
  for (const p of CARD_PARTS) { const t = String(r.text?.[p.key] ?? "").trim(); if (t && p.key !== "kind") text[p.key] = t; }
  return { show, spells, text, autoReveal: r.autoReveal !== false };
}

/** GM 전용 글(비밀 블록)을 뺀다. Foundry 의 enrichHTML(secrets:false) 과 함께 두 번 거른다 */
export const stripSecrets = (html) => String(html ?? "").replace(/<section\b[^>]*class="[^"]*\bsecret\b[^"]*"[^>]*>[\s\S]*?<\/section>/gi, "");

const num = (v) => Math.max(0, Number(v) || 0);
/** 주사위 수만큼 점 (최대 12) */
export const dots = (n) => Array.from({ length: Math.min(12, Math.floor(num(n))) }, (_, i) => i);

/** 마력: 에너미 데이터의 수치(최대 마력) 하나. 전투 중 바뀌는 현재 마력·일시적 마력은 카드에 싣지 않는다 (최대가 0 이면 현재 값) */
export function manaStat({ value, max } = {}) {
  const n = num(max) > 0 ? num(max) : num(value);
  return { text: String(n), empty: n <= 0 };
}

const rankText = (g) => { const s = String(g ?? "").trim(); return /^\d+$/.test(s) ? `랭크 ${s}` : s; };

/**
 * 카드 데이터
 * @param src { name, img, kindLabel, allows:{soul,trueLook,anchor}, rank, attack, defence, rootForce, mana:{value,max,tmp},
 *              talents:string[], spirit:string, trueLook:{name,effect,img}, anchors:string[],
 *              spells:{id,name,type,talent,cost,desc}[], desc:string(html), cfg }
 * @param opts.edit  GM 이 공개 설정을 고치는 화면: 모든 항목을 넣고 on 으로 공개 여부를 표시한다
 */
export function buildCard(src, { edit = false } = {}) {
  const cfg = src.cfg ?? cardConfig(null), allows = src.allows ?? {};
  const part = (key, data, has = true) => {
    const p = CARD_PARTS.find((x) => x.key === key);
    if (p.need && !allows[p.need]) return null;
    const on = !!cfg.show[key], custom = cfg.text?.[key] ?? "";
    if (custom) has = true;
    if (!edit && (!on || !has)) return null;
    return { key, label: p.label, on, empty: !has, custom, ...data };
  };
  const talents = (src.talents ?? []).filter(Boolean), anchors = (src.anchors ?? []).filter(Boolean);
  const tl = src.trueLook ?? {}, spirit = String(src.spirit ?? "").trim(), desc = stripSecrets(src.desc).trim();
  const spells = (src.spells ?? []).map((s) => ({
    id: s.id, name: s.name, type: s.type || "", talent: s.talent || "", cost: s.cost || "", desc: stripSecrets(s.desc), on: cfg.spells[s.id] !== false
  })).filter((s) => edit || s.on);
  const card = {
    edit, name: src.name ?? "", img: src.img ?? "",
    kind: part("kind", { text: src.kindLabel ?? "", rank: rankText(src.rank) }),
    mana: part("mana", { stat: manaStat(src.mana) }),
    stats: part("stats", { rows: [["공격력", "공격", src.attack], ["방어력", "방어", src.defence], ["근원력", "근원", src.rootForce]].map(([label, short, n]) => ({ label, short, dots: dots(n) })) }),
    talents: part("talents", { list: talents }, talents.length > 0),
    soul: part("soul", { text: spirit }, !!spirit),
    trueLook: part("trueLook", { name: String(tl.name ?? "").trim(), effect: String(tl.effect ?? "").trim(), img: tl.img || "" }, !!(String(tl.name ?? "").trim() || String(tl.effect ?? "").trim())),
    anchor: part("anchor", { list: anchors }, anchors.length > 0),
    desc: part("desc", { html: desc }, !!desc.replace(/<[^>]+>|&nbsp;|\s/g, "")),
    spells: (edit || spells.length) ? { list: spells, autoReveal: cfg.autoReveal, empty: !spells.length } : null
  };
  card.blank = !edit && !["kind", "mana", "stats", "talents", "soul", "trueLook", "anchor", "desc", "spells"].some((k) => card[k]);
  return card;
}
