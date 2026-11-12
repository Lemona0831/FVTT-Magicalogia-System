/**
 * Magicalogia 시스템 공통 초기화.
 * 캐릭터 시트는 module/sheet-v3 (시트 v3)가 맡는다. 예전 기본 시트, 예전 플롯 창·마법전 시작/종료 버튼,
 * 핸드아웃 아이템(맵에 놓는 핸드아웃 토큰 포함)은 2026-11-12 에 뺐다. 핸드아웃은 시트 v3 의 저널 핸드아웃을 쓴다.
 * 여기에는 시트 v3 도 함께 쓰는 것만 남아 있다: 액터 클래스, 아이템 시트, 특기 이름 설정, 판정 툴팁, 아이템 채팅 버튼.
 */

// Import Modules
import { MagicalogiaItemSheet } from "./sheet/item-sheet.js";
import { MagicalogiaActor } from "./document/actor.js";
import { MagicalogiaSettings } from "./settings.js";

/* -------------------------------------------- */
/*  Foundry VTT Initialization                  */
/* -------------------------------------------- */

Hooks.once("init", async function() {
    console.log(`Initializing Simple Magicalogia System`);

    Roll.TOOLTIP_TEMPLATE = "systems/magicalogia/templates/tooltip.html";

    CONFIG.Actor.documentClass = MagicalogiaActor;

    // Register sheet application classes (캐릭터 시트는 sheet-v3/init-v3.js 에서 등록한다)
    Actors.unregisterSheet("core", ActorSheet);
    Items.unregisterSheet("core", ItemSheet);
    Items.registerSheet("magicalogia", MagicalogiaItemSheet, {makeDefault: true});

    CONFIG.Combat.initiative.formula = "1d6";
    MagicalogiaSettings.init();
});

Hooks.on("renderChatLog", (app, html, data) => chatListeners(html));
Hooks.on("renderChatPopout", (app, html, data) => chatListeners(html));

// 아이템을 채팅에 올렸을 때 붙는 특기 버튼 (Actor#_echoItemDescription 의 .roll-talent)
async function chatListeners(html) {
    html.on('click', '.roll-talent', async event => {
        event.preventDefault();
        const data = event.currentTarget.dataset;
        const speaker = ChatMessage.getSpeaker();
        let actor = null;

        if (speaker.token != null)
            actor = canvas.tokens.objects.children.find(e => e.id == speaker.token).actor;
        else if (speaker.actor != null)
            actor = game.actors.get(speaker.actor);
        else {
            new Dialog({
                title: "alert",
                content: `You must use actor`,
                buttons: {}
            }).render(true);
            return;
        }

        let add = true;
        if (!event.ctrlKey && !game.settings.get("magicalogia", "rollAddon"))
          add = false;

        let secret = false;
        if (event.altKey)
          secret = true;

        let tmpTitle = data.talent.split(game.i18n.localize("MAGICALOGIA.Tmp"));
        if (tmpTitle.length == 2) {
            let name_id = (tmpTitle[0].trim() == '') ? Math.floor(Math.random() * 6) : null;
            if (name_id == null) {
                for (let i = 0; i < 6; ++i) {
                    let name = String.fromCharCode(65 + i);
                    let title = game.settings.get("magicalogia", `MAGICALOGIA.${name}1`);
                    title = (title !== "") ? title : game.i18n.localize(`MAGICALOGIA.${name}1`);
                    if (title == tmpTitle[0].trim())
                        name_id = i;
                }
            }
            let id = Math.floor(Math.random() * 11) + 2;

            let name = String.fromCharCode(65 + name_id);
            let title = game.settings.get("magicalogia", `MAGICALOGIA.${name}${id}`);
            title = (title !== "") ? title : game.i18n.localize(`MAGICALOGIA.${name}${id}`);
            let num = actor.system.talent.table[name_id][id - 2].num;
            return actor.rollTalent(title, num, add, secret);

        } else {
            for (var i = 2; i <= 12; ++i)
            for (var j = 0; j < 6; ++j) {
                let name = String.fromCharCode(65 + j);
                let title = game.settings.get("magicalogia", `MAGICALOGIA.${name}${i}`);
                title = (title !== "") ? title : game.i18n.localize(`MAGICALOGIA.${name}${i}`);

                if (title === data.talent) {
                    let num = actor.system.talent.table[j][i - 2].num;
                    return actor.rollTalent(title, num, add, secret);
                }
            }
        }
    });
}
