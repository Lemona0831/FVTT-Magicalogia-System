/**
 * 에너미 시트. PC 시트(v3)와 같은 틀에 룰북 「23 마법사의 적」의 예외만 얹는다.
 * 액터 타입은 그대로 character 이고 시트 설정에서 이 시트를 고르면 된다. 종류는 플래그 sheetV3.enemyKind 에 저장한다.
 * 종류별 룰 요약 문구는 data/enemy-notes.json (룰북 내용이라 저장소에는 없고 설치본에만 둔다 — .gitignore 참고).
 *  - 무한한 마소: 마법을 쓸 때 마소가 필요 없다 → 장서의 충전 칸이 없고 코스트 확인·소비를 건너뛴다
 *  - 랭크는 계제로 취급한다 → system.details.grade 를 랭크 칸으로 쓴다
 * 플레이어가 '제한' 권한으로 열면 전체 시트 대신 공개 카드(enemy-card.js)를 그린다. GM 은 머리의 '공개 카드' 로 공개 설정을 고친다.
 */
import { MagicalogiaActorSheetV3 } from "./actor-sheet-v3.js";
import { escapeHTML } from "./escape.js";
import { applyEnemyToken } from "./enemy-token.js";
import { EnemyCardApp, cardContext, cardClasses, ensureCardCss, activateCardListeners, revealSpell, CARD_TEMPLATE } from "./enemy-card.js";
import { ensureFonts } from "./fonts.js";

const DATA_URL = "systems/magicalogia/data/enemy-notes.json";
export const ENEMY_KINDS = {
  fragment: { label: "단장", xCap: true, randomPlot: true, soul: false, trueLook: false, anchor: false },
  grimoire: { label: "금서", xCap: false, randomPlot: false, soul: false, trueLook: false, anchor: false },
  magus: { label: "서적경", xCap: false, randomPlot: false, soul: true, trueLook: true, anchor: true },
  golem: { label: "시전", xCap: true, randomPlot: false, soul: false, trueLook: false, anchor: false },
  outsider: { label: "월경자", xCap: false, randomPlot: false, soul: true, trueLook: true, anchor: true }
};

const num = (v) => Number(v) || 0;

let _notes = null;
/** 종류별 룰 요약. 파일이 없으면 빈 목록으로 두고 (다음에 다시 시도한다) 시트는 그대로 동작한다 */
async function loadNotes() {
  if (_notes) return _notes;
  try { const r = await fetch(DATA_URL, { cache: "no-cache" }); if (!r.ok) throw new Error(String(r.status)); _notes = (await r.json()).notes ?? {}; return _notes; }
  catch (e) { return {}; }
}

export class MagicalogiaEnemySheetV3 extends MagicalogiaActorSheetV3 {
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, { classes: ["mglg-sheet", "mglg-enemy", "sheet", "actor"], height: 820 });
  }

  get usesMana() { return false; }
  get hidesNumbers() { return true; }
  get gradeLabel() { return "랭크"; }
  get gradeMax() { return 99; }

  get _kindKey() { const k = this.actor.getFlag("magicalogia", "sheetV3.enemyKind"); return ENEMY_KINDS[k] ? k : "fragment"; }
  get _kind() { return ENEMY_KINDS[this._kindKey]; }

  /** 플레이어가 '제한' 권한이면 공개 카드만 보인다 (GM·관찰 이상은 전체 시트) */
  get _cardMode() { return !game.user.isGM && !!this.actor.limited; }
  get template() { return this._cardMode ? CARD_TEMPLATE : super.template; }

  async _render(force, options) {
    if (!this.rendered) {
      const card = this._cardMode;
      this._fullClasses ??= [...this.options.classes];
      this.options.classes = card ? cardClasses() : this._fullClasses;
      if (card !== !!this._outerCard) Object.assign(this.position, card ? { width: 340, height: "auto" } : { width: this.options.width, height: this.options.height });
      this._outerCard = card;
      if (card) ensureCardCss();
    }
    return super._render(force, options);
  }

  _getHeaderButtons() {
    const buttons = super._getHeaderButtons();
    if (game.user.isGM && !this._cardMode) buttons.unshift({ label: "공개 카드", class: "mglg-ecard-open", icon: "fas fa-id-card", onclick: () => EnemyCardApp.show(this.actor, ENEMY_KINDS) });
    return buttons;
  }

  async getData(options) {
    // 카드 모드에서는 시트 데이터를 만들지 않는다: 공개된 것만 담긴 카드 값만 넘긴다
    if (this._cardMode) return cardContext(this.actor, ENEMY_KINDS, { open: this._ecOpen ?? new Set() });
    const context = await super.getData(options);
    const k = this._kind, cur = this._kindKey, notes = await loadNotes();
    context.v3.enemy = {
      label: k.label, notes: notes[cur] ?? [], randomPlot: k.randomPlot,
      kinds: Object.entries(ENEMY_KINDS).map(([value, v]) => ({ value, label: v.label, selected: value === cur }))
    };
    context.v3.showSoul = k.soul; context.v3.showTrueLook = k.trueLook; context.v3.showAnchor = k.anchor;
    return context;
  }

  activateListeners(html) {
    if (this._cardMode) { ensureFonts(); activateCardListeners(html, this.actor, this); return; }
    super.activateListeners(html);
    if (!this.isEditable) return;
    html.find(".mglg-enemy-plot").on("click", (ev) => this._onRandomPlot(ev));
    html.find(".mglg-enemy-token").on("click", async () => {
      const n = await applyEnemyToken(this.actor);
      ui.notifications.info(`토큰 설정을 적용했습니다 (맵에 놓인 토큰 ${n}개).`);
    });
  }

  /** 마법을 쓰면(채팅 카드까지 올라가면) 공개 카드에 그 마법을 띄운다 (공개 설정의 '사용하면 자동 공개') */
  async _onRollSpell(ev) {
    const id = ev.currentTarget?.dataset?.itemId; // 창을 기다리는 사이 currentTarget 이 사라지므로 먼저 읽는다
    const r = await super._onRollSpell(ev);
    if (r && id) revealSpell(this.actor, id).catch((e) => console.warn("magicalogia | 마법 자동 공개 실패", e));
    return r;
  }

  /** 무한한 마소: 충전을 확인하지도 소비하지도 않는다. 코스트 X 는 효과의 크기를 정하므로 값만 물어 두었다가 확정할 때 채팅에 남긴다 */
  async _prepareCost(item) {
    const raw = String(item.system.cost ?? "").trim();
    if (!raw || /없음|^[-—]$/.test(raw) || /\d/.test(raw)) return async () => true;
    const root = num(this.actor.system.details?.root_force);
    const cap = this._kind.xCap && root > 0 ? Math.ceil(root / 2) : null;
    const n = await Dialog.prompt({
      title: `${item.name} — 코스트`, rejectClose: false, label: "확인",
      content: `<form><p>코스트가 '${escapeHTML(raw)}'입니다. 이번 값을 입력하세요 (마소는 소비하지 않습니다).${cap !== null ? ` 최대 ${cap} (근원력 ÷ 2, 올림)` : ""}</p><div class="form-group"><input type="number" name="n" value="1" min="0"${cap !== null ? ` max="${cap}"` : ""}></div></form>`,
      callback: (h) => Math.max(0, Number(h.find("[name=n]").val()) || 0)
    });
    if (n == null) return false;
    const x = cap !== null ? Math.min(n, cap) : n;
    return async () => {
      await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor: this.actor }), content: `<b>${escapeHTML(item.name)}</b> · 코스트 X = ${x}` });
      return true;
    };
  }

  /** 단장의 무작위 플롯: 공격력/방어력 수만큼 굴려 GM 에게만 귓속말로 보여 준다 (공개 전까지 비밀) */
  async _onRandomPlot(ev) {
    ev.preventDefault();
    const side = ev.currentTarget.dataset.side;
    const n = num(side === "attack" ? this.actor.system.details?.attack : this.actor.system.details?.defence);
    const label = side === "attack" ? "공격" : "방어";
    if (n <= 0) return ui.notifications.warn(`${label} 주사위 수가 0입니다. ${label}력을 먼저 적어 주세요.`);
    const roll = await new Roll(`${n}d6`).evaluate();
    const faces = roll.dice[0].results.map((r) => r.result).join(" · ");
    return ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: this.actor }), whisper: ChatMessage.getWhisperRecipients("GM").map((u) => u.id),
      content: `<b>${escapeHTML(this.actor.name)}</b> · 무작위 ${label} 플롯 (${n}개)<br><b>${faces}</b>`
    });
  }
}
