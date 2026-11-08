/**
 * 에너미 시트. PC 시트(v3)와 같은 틀에 룰북 「23 마법사의 적」의 예외만 얹는다.
 * 액터 타입은 그대로 character 이고 시트 설정에서 이 시트를 고르면 된다. 종류는 플래그 sheetV3.enemyKind 에 저장한다.
 *  - 무한한 마소(p153, p164): 마법을 쓸 때 마소가 필요 없다 → 장서의 충전 칸이 없고 코스트 확인·소비를 건너뛴다
 *  - 랭크는 계제로 취급한다 → system.details.grade 를 랭크 칸으로 쓴다
 */
import { MagicalogiaActorSheetV3 } from "./actor-sheet-v3.js";
import { escapeHTML } from "./escape.js";
import { applyEnemyToken } from "./enemy-token.js";

const FREE = "마법을 쓸 때 마소가 필요 없습니다 (무한한 마소).";
export const ENEMY_KINDS = {
  fragment: { label: "단장", xCap: true, randomPlot: true, soul: false, trueLook: false, anchor: false, notes: [
    `${FREE} 코스트 X의 최대치는 근원력 ÷ 2(올림)입니다.`,
    "공격과 방어의 플롯은 주사위를 굴려 무작위로 정합니다 (집중 방어 불가). 금서 중독자에게 빙의했다면 마음대로 플롯합니다.",
    "혼의 특기와 진정한 모습이 없고, 운명의 힘을 쓸 수 없습니다.",
    "마력 0: 빙의가 풀리고 행동불능. 승리한 쪽이 프라이즈로 회수합니다."
  ] },
  grimoire: { label: "금서", xCap: false, randomPlot: false, soul: false, trueLook: false, anchor: false, notes: [
    `${FREE} 플롯은 마음대로 합니다.`,
    "주문은 라운드에 두 번 이상 쓸 수 있습니다. 두 번째부터는 쓸 때마다 마력 1을 소비하고, 같은 이름의 주문은 한 번씩만 씁니다.",
    "데이터: 마력 = 단장 초기 마력의 합 (마력 박탈은 절반 올림) · 공격/방어 = 단장 중 최고 · 단장의 특기와 마법 전부 (마법 박탈 제외)",
    "혼의 특기와 진정한 모습이 없고, 운명의 힘을 쓸 수 없습니다.",
    "마력 0: 행동불능이 되어 대법전에 봉인됩니다. 마법전에서 승리하면 봉인할 수 있습니다."
  ] },
  magus: { label: "서적경", xCap: false, randomPlot: false, soul: true, trueLook: true, anchor: true, notes: [
    `${FREE} 그 밖에는 PC와 똑같이 관리합니다 (앵커가 있으면 운명의 힘도 사용).`,
    "마력 0: 행동불능. 다음 장면 이후 한 장면이 지날 때마다 마력 1 회복, 1 이상이면 행동불능에서 회복합니다.",
    "마법전에서 승리하면 몽서에 봉인하거나, 최후의 일격을 선언해 사망시킬 수 있습니다."
  ] },
  golem: { label: "시전", xCap: true, randomPlot: false, soul: false, trueLook: false, anchor: false, notes: [
    `단장과 같은 데이터로 관리합니다. ${FREE} 코스트 X의 최대치는 근원력 ÷ 2(올림)입니다.`,
    "단장과 달리 플롯은 마음대로 합니다.",
    "회수할 수 없습니다. 마법전에서 승리하거나 마력이 0이 되면 소멸합니다. 앵커로 둔 PC에게 상흔이 생기지 않습니다.",
    "목 없는 자·죽음의 짐승·무지개 보옥의 특수 효과는 룰북 p165~166을 참조하세요."
  ] },
  outsider: { label: "월경자", xCap: false, randomPlot: false, soul: true, trueLook: true, anchor: true, notes: [
    "전용 마법에는 마소가 필요 없습니다. 이 시트는 모든 마법을 마소 없이 처리합니다.",
    "혼의 특기와 진정한 모습은 에너미 데이터에 있는 경우에만 적습니다."
  ] }
};

const num = (v) => Number(v) || 0;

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

  async getData(options) {
    const context = await super.getData(options);
    const k = this._kind, cur = this._kindKey;
    context.v3.enemy = {
      label: k.label, notes: k.notes, randomPlot: k.randomPlot,
      kinds: Object.entries(ENEMY_KINDS).map(([value, v]) => ({ value, label: v.label, selected: value === cur }))
    };
    context.v3.showSoul = k.soul; context.v3.showTrueLook = k.trueLook; context.v3.showAnchor = k.anchor;
    return context;
  }

  activateListeners(html) {
    super.activateListeners(html);
    if (!this.isEditable) return;
    html.find(".mglg-enemy-plot").on("click", (ev) => this._onRandomPlot(ev));
    html.find(".mglg-enemy-token").on("click", async () => {
      const n = await applyEnemyToken(this.actor);
      ui.notifications.info(`토큰 설정을 적용했습니다 (맵에 놓인 토큰 ${n}개).`);
    });
  }

  /** 무한한 마소: 충전을 확인하지도 소비하지도 않는다. 코스트 X 는 효과의 크기를 정하므로 값만 물어 채팅에 남긴다 */
  async _payCost(item) {
    const raw = String(item.system.cost ?? "").trim();
    if (!raw || /없음|^[-—]$/.test(raw) || /\d/.test(raw)) return true;
    const root = num(this.actor.system.details?.root_force);
    const cap = this._kind.xCap && root > 0 ? Math.ceil(root / 2) : null;
    const n = await Dialog.prompt({
      title: `${item.name} — 코스트`, rejectClose: false, label: "확인",
      content: `<form><p>코스트가 '${escapeHTML(raw)}'입니다. 이번 값을 입력하세요 (마소는 소비하지 않습니다).${cap !== null ? ` 최대 ${cap} (근원력 ÷ 2, 올림)` : ""}</p><div class="form-group"><input type="number" name="n" value="1" min="0"${cap !== null ? ` max="${cap}"` : ""}></div></form>`,
      callback: (h) => Math.max(0, Number(h.find("[name=n]").val()) || 0)
    });
    if (n == null) return false;
    const x = cap !== null ? Math.min(n, cap) : n;
    await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor: this.actor }), content: `<b>${escapeHTML(item.name)}</b> · 코스트 X = ${x}` });
    return true;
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
