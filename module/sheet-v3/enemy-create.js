/**
 * 액터 만들기 창에 '에너미' 타입을 보인다.
 * 액터 타입은 character 하나뿐이라 Foundry 기본 창에는 타입 목록이 없다. 이 창은 'PC (캐릭터)'·'에너미'를 고르게 하고,
 * 에너미는 type character + 에너미 시트 지정(flags.core.sheetClass) + 에너미 토큰 표시 설정으로 만든다 (기존 에너미 액터와 같은 데이터).
 * 이름이 ENEMY·에너미인 폴더를 고르면 타입을 에너미로 미리 고른다 (사용자가 타입을 직접 바꿨으면 그대로 둔다).
 */
import { enemyTokenData } from "./enemy-token.js";

export const ENEMY_SHEET_CLASS = "magicalogia.MagicalogiaEnemySheetV3";
export const CREATE_TYPES = [{ value: "character", label: "PC (캐릭터)" }, { value: "enemy", label: "에너미" }];

/** 에너미 폴더 이름인가 (대소문자 무시, 하위 폴더 표시의 ─ 는 무시) */
export const isEnemyFolderName = (name) => /enem(y|ies)|에너미/i.test(String(name ?? ""));

/** 창에서 고른 값 → 실제로 만들 데이터 (순수 함수). 'enemy' 는 character + 에너미 시트 + 토큰 표시 설정 */
export function applyCreateType(data, tokenData = {}) {
  const out = { ...data, type: "character" };
  if (data.type !== "enemy") return out;
  out.flags = { ...data.flags, core: { ...data.flags?.core, sheetClass: ENEMY_SHEET_CLASS } };
  out.prototypeToken = { ...data.prototypeToken, ...tokenData };
  return out;
}

/** Actor.createDialog 대신 쓰는 창 (Foundry v12 ClientDocumentMixin.createDialog 를 따라 만들었다) */
export async function createActorDialog(cls, data = {}, { parent = null, pack = null, types, ...options } = {}) {
  const collection = parent ? null : (pack ? game.packs.get(pack) : game.collections.get("Actor"));
  const folders = collection?._formatFolderSelectOptions() ?? [];
  const enemyFolder = (id) => isEnemyFolderName(folders.find((f) => f.id === id)?.name);
  const title = game.i18n.format("DOCUMENT.Create", { type: game.i18n.localize(cls.metadata.label) });
  const type = data.type === "enemy" || enemyFolder(data.folder) ? "enemy" : "character";

  const html = await renderTemplate("templates/sidebar/document-create.html", {
    folders, name: data.name || "", defaultName: cls.defaultName({ type: "character", parent, pack }),
    folder: data.folder, hasFolders: folders.length >= 1, hasTypes: true, type, types: CREATE_TYPES
  });

  return Dialog.prompt({
    title, content: html, label: title,
    render: (h) => {
      const typeSel = h[0].querySelector('[name="type"]'), folderSel = h[0].querySelector('[name="folder"]');
      let touched = false;
      typeSel?.addEventListener("change", () => { touched = true; });
      folderSel?.addEventListener("change", () => { if (!touched && typeSel) typeSel.value = enemyFolder(folderSel.value) ? "enemy" : "character"; });
    },
    callback: (h) => {
      const fd = new FormDataExtended(h[0].querySelector("form"));
      foundry.utils.mergeObject(data, fd.object, { inplace: true });
      if (!data.folder) delete data.folder;
      if (!data.name?.trim()) data.name = cls.defaultName({ type: "character", parent, pack });
      return cls.create(applyCreateType(data, enemyTokenData()), { parent, pack, renderSheet: true });
    },
    rejectClose: false,
    options
  });
}
