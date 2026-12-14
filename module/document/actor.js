
import { createActorDialog } from "../sheet-v3/enemy-create.js";

export class MagicalogiaActor extends Actor {

  /** 만들기 창: 타입에 'PC (캐릭터)'·'에너미' (sheet-v3/enemy-create.js) */
  static async createDialog(data = {}, options = {}) {
    return createActorDialog(this, data, options);
  }

  prepareData() {
    super.prepareData();

    let table = this.system.talent.table;
    let misfortuneState = [false, false, false, false, false, false];
    for (var i = 0; i < 6; ++i)
    for (var j = 0; j < 11; ++j) {
        if (table[i][j].misfortune)
          misfortuneState[i] = true;
    }

    for (var i = 0; i < 6; ++i)
    for (var j = 0; j < 11; ++j)
        this.system.talent.table[i][j].debuf = misfortuneState[i];

    // 토큰 막대용 계산값 (저장되지 않음). 일시적 마력에는 최대값이 없어서 최대 마력 기준으로 그리고, 0 이면 막대를 숨긴다
    const tmp = this.system.tmp_mana;
    if (tmp) {
      const v = Number(tmp.value) || 0;
      tmp.max = v > 0 ? Math.max(Number(this.system.mana?.max) || 0, v) : 0;
    }
  }


  /** 마력·일시적 마력 범위: 0 이상, 마력은 최대치(0 보다 클 때)를 넘지 않는다. 최대치를 낮추면 현재 마력도 따라 내려간다 */
  async _preUpdate(changed, options, user) {
    const m = changed.system?.mana, t = changed.system?.tmp_mana;
    if (m && ("value" in m || "max" in m)) {
      const max = Math.max(0, Math.floor(Number("max" in m ? m.max : this.system.mana?.max) || 0));
      const val = Math.max(0, Math.floor(Number("value" in m ? m.value : this.system.mana?.value) || 0));
      if ("max" in m) m.max = max;
      const capped = max > 0 ? Math.min(val, max) : val;
      if ("value" in m || capped !== Number(this.system.mana?.value)) m.value = capped;
    }
    if (t && "value" in t) t.value = Math.max(0, Math.floor(Number(t.value) || 0));
    return super._preUpdate(changed, options, user);
  }

  async rollTalent(title, num, add, secret, debuf = false) {
    if (!add) {
      this._onRollDice(title, num, null, secret, debuf); 
      return;
    }
    
    new Dialog({
        title: "Please put the additional value",
        content: `<p><input type='text' id='add'></p><script>$("#add").focus()</script>`,
        buttons: {
          confirm: {
            icon: '<i class="fas fa-check"></i>',
            label: "Confirm",
            callback: () => this._onRollDice(title, num, $("#add").val(), secret, debuf)
          }
        },
        default: "confirm"
    }).render(true);
    
  }

  async _onRollDice(title, num, add, secret, debuf = false) {
    
    // GM rolls.
    let chatData = {
        user: game.user.id,
        speaker: ChatMessage.getSpeaker({ actor: this }),
        flavor: "<h2><b>" + title + "</b></h2>"
    };

    let rollMode = (secret) ? "gmroll" : game.settings.get("core", "rollMode");
    if (["gmroll", "blindroll"].includes(rollMode)) chatData["whisper"] = ChatMessage.getWhisperRecipients("GM");
    if (rollMode === "selfroll") chatData["whisper"] = [game.user.id];
    if (rollMode === "blindroll") chatData["blind"] = true;

    let formula = "2d6";
    const mod = Number(add); // 빈 칸이나 숫자가 아닌 값은 보정 없음 ("2d6+" 는 식 오류가 난다)
    if (add != null && add !== "" && Number.isFinite(mod) && mod !== 0)
      formula += (mod < 0) ? `${mod}` : `+${mod}`;
    if (debuf)
      formula += "-1";

    let roll = new Roll(formula);
    await roll.evaluate();
    let d = roll.terms[0].total;

    chatData.content = await renderTemplate("systems/magicalogia/templates/roll.html", {
        formula: roll.formula,
        flavor: null,
        user: game.user.id,
        tooltip: await roll.getTooltip(),
        total: Math.round(roll.total * 100) / 100,
        special: d == 12,
        fumble: d == 2,
        num: num
    });

    // 메시지를 바로 만들고 굴림을 붙인다 (Dice So Nice 는 메시지 생성 때 스스로 애니메이션한다)
    chatData.rolls = [roll];
    if (!game.dice3d) chatData.sound = CONFIG.sounds.dice;
    ChatMessage.create(chatData);
  }

  _echoItemDescription(itemId) {
    const item = this.items.get(itemId);

    let title = item.name;
    let description = item.system.description;

    if (item.type == 'ability') {
      title = `<img src="${item.img}" width="28" height="28">&nbsp&nbsp<b>${title}</b>`;
      description = `<table style="text-align: center;">
                      <tr>
                        <th>${game.i18n.localize("MAGICALOGIA.Type")}</th>
                        <th>${game.i18n.localize("MAGICALOGIA.Talent")}</th>
                        <th>${game.i18n.localize("MAGICALOGIA.Target")}</th>
                        <th>${game.i18n.localize("MAGICALOGIA.Cost")}</th>
                      </tr>

                      <tr>
                        <td>${item.system.type}</td>
                        <td>${item.system.talent}</td>
                        <td>${item.system.target}</td>
                        <td>${item.system.cost}</td>
                      </tr>
                    </table>${description}`

      if (item.system.talent != "")
        description += `<button type="button" class="roll-talent" data-talent="${item.system.talent}">${item.system.talent}</button>`

    }

    else if (item.type == 'bond') {
      title = `<img src="${item.img}" width="28" height="28">&nbsp&nbsp<b>${title}</b>`;
      description = `<table style="text-align: center;">
                      <tr>
                        <th>${game.i18n.localize("MAGICALOGIA.Destiny")}</th>
                        <th>${game.i18n.localize("MAGICALOGIA.Attribute")}</th>
                      </tr>

                      <tr>
                        <td>${item.system.destiny}</td>
                        <td>${item.system.attribute}</td>
                      </tr>
                    </table>${description}`
    }
    
    else if (item.type == "item") {
      title = `<img src="${item.img}" width="28" height="28">&nbsp&nbsp<b>${title}</b>`;
      description = `<table style="text-align: center;">
                      <tr>
                        <th>${game.i18n.localize("MAGICALOGIA.Requirement")}</th>
                        <th>${game.i18n.localize("MAGICALOGIA.RequireExp")}</th>
                        <th>${game.i18n.localize("MAGICALOGIA.Quantity")}</th>
                        <th>${game.i18n.localize("MAGICALOGIA.Format")}</th>
                      </tr>

                      <tr>
                        <td>${item.system.requirement}</td>
                        <td>${item.system.require_exp}</td>
                        <td>${item.system.quantity}</td>
                        <td>${item.system.format}</td>
                      </tr>
                    </table>${description}`
    }
    
    // GM rolls.
    let chatData = {
      user: game.user.id,
      speaker: ChatMessage.getSpeaker({ actor: this }),
      content: `<div class="" data-actor-id=${this.id} data-item-id=${itemId}>` + `<h2 style='display: flex; padding-bottom: 2px;'>` + title + "</h2>" + description + `</div>`
    };

    ChatMessage.create(chatData);

  }

}