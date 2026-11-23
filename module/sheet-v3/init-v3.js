import { MagicalogiaActorSheetV3, resolveTheme } from "./actor-sheet-v3.js";
import { variableRoll } from "./variable-roll.js";
import { MagicalogiaEnemySheetV3 } from "./enemy-sheet.js";
import { TablesConfigApp } from "./tables.js";
import { openSessionHelper, refreshSessionHelper } from "./session-helper.js";
import { initBoard } from "./plot-board.js";
import { initTracker } from "./tracker.js";
import { initSlips } from "./slip.js";
import { initEnemyTokens } from "./enemy-token.js";
import { refreshRuleBook } from "./rule-book.js";
import { initTheatreFit } from "./theatre-fit.js";
import { initTrueLook } from "./true-look.js";
import { initPcStatus } from "./pc-status.js";
import "./fonts.js";

// 시트 v3 가 기본 캐릭터 시트다 (예전 기본 시트는 뺐다). 에너미 시트는 액터마다 시트 설정에서 고른다.
Hooks.once("init", () => {
  Actors.registerSheet("magicalogia", MagicalogiaActorSheetV3, {
    types: ["character"],
    makeDefault: true,
    label: "마기카로기아 시트 v3 (새 디자인)"
  });
  Actors.registerSheet("magicalogia", MagicalogiaEnemySheetV3, {
    types: ["character"],
    makeDefault: false,
    label: "마기카로기아 에너미 시트"
  });

  // GM이 정하는 기본 테마 (월드), 사용자별 선택 (클라이언트, inherit = 월드 기본값 따름)
  game.settings.register("magicalogia", "v3DefaultTheme", {
    name: "시트 v3 기본 테마",
    hint: "사용자가 따로 고르지 않았을 때 쓰는 테마입니다.",
    scope: "world", config: true, type: String, default: "rulebook",
    choices: { rulebook: "룰북 편집", academy: "학원 도시", summer: "여름 청춘", urban: "어반 판타지" }
  });
  game.settings.register("magicalogia", "v3Theme", {
    name: "시트 v3 테마 (내 설정)",
    hint: "'기본값 따름'이면 GM이 정한 기본 테마를 씁니다.",
    scope: "client", config: true, type: String, default: "inherit",
    choices: { inherit: "기본값 따름", rulebook: "룰북 편집", academy: "학원 도시", summer: "여름 청춘", urban: "어반 판타지" },
    onChange: () => refreshSheetsSoon()
  });

  initTracker();
  initTheatreFit();
  initTrueLook();
  initPcStatus();
  initSlips();
  initEnemyTokens();

  // 시트의 "각종 표" 구성 (GM). null = 기본 목록
  game.settings.register("magicalogia", "v3Tables", {
    scope: "world", config: false, type: Object, default: null,
    onChange: () => refreshSheetsSoon()
  });
  // 세션 도우미 상태 (장면 종류, 적용 중인 세계 법칙). 쓰기는 GM 만.
  game.settings.register("magicalogia", "v3Session", {
    scope: "world", config: false, type: Object, default: { sceneType: "drama", laws: [], scenario: "" },
    onChange: () => { refreshHelperSoon(); refreshSheetsSoon(); }
  });
  game.settings.registerMenu("magicalogia", "v3TablesMenu", {
    name: "시트 v3 · 각종 표 구성",
    label: "표 목록 편집",
    hint: "시트의 '각종 표' 드롭다운에 보일 표와 순서를 정합니다.",
    icon: "fas fa-dice", type: TablesConfigApp, restricted: true
  });
});

// 새로 만들어진 판정 카드만 연출을 재생한다 (짧게 떠오름 -> 합계 카운트 업 -> 결과 표시).
// Dice So Nice 가 메시지를 숨겨 두는 동안에는 재생하지 않고, 화면에 보이는 순간 시작한다.
// 카운트 업 시작 시점(ms). 결과 표시 지연(CSS .mglg-card-result 0.56s)과 맞춘다.
const POP_D = { success: 120, fail: 120, special: 120, fumble: 120 };

function countUp(el, to, startMs, lenMs) {
  const from = 2; // 2D6 최솟값부터 올라간다
  if (!Number.isFinite(to) || to <= from) return;
  el.textContent = String(from);
  const t0 = performance.now() + startMs;
  const tick = (now) => {
    const k = Math.min(1, Math.max(0, (now - t0) / lenMs));
    el.textContent = String(Math.round(from + (to - from) * (1 - Math.pow(1 - k, 2)))); // ease-out
    if (k < 1) requestAnimationFrame(tick); else el.textContent = String(to);
  };
  requestAnimationFrame(tick);
}

Hooks.on("renderChatMessage", (message, html) => {
  if (!message.getFlag("magicalogia", "v3Roll")) return;
  if (Date.now() - (message.timestamp ?? 0) > 20000) return; // 오래된 메시지는 연출 없음
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  const card = html[0]?.querySelector?.(".mglg-card") ?? html.find?.(".mglg-card")?.[0];
  if (!card || card.dataset.mglgPlayed) return;
  card.dataset.mglgPlayed = "1";
  const outcome = message.getFlag("magicalogia", "v3Roll")?.outcome ?? "success";
  const d = POP_D[outcome] ?? 500;
  const io = new IntersectionObserver((entries) => {
    if (!entries.some((e) => e.isIntersecting)) return;
    io.disconnect();
    const total = card.querySelector(".mglg-total");
    if (total) countUp(total, Number(total.textContent), d, 400);
    card.classList.add("mglg-pop");
  });
  io.observe(card);
});

// 세션 도우미: 장면 컨트롤 버튼 (모든 사용자) + 콘솔/매크로용 game.magicalogia.openSession()
// 어떤 경로로든 열리게: 컨트롤 버튼, 단축키(기본 Alt+S), 채팅 명령(/세션, /session), 콘솔
const safeOpen = (tab) => {
  try { return openSessionHelper(typeof tab === "string" ? tab : undefined); }
  catch (e) { console.error("magicalogia | 세션 도우미를 열지 못했습니다", e); ui.notifications.error("세션 도우미를 열지 못했습니다. 콘솔(F12)을 확인하세요."); }
};
Hooks.once("ready", () => {
  game.magicalogia = game.magicalogia ?? {};
  game.magicalogia.openSession = safeOpen;
  // 매크로·바 버튼용: game.magicalogia.variableRoll(actor, [영역 번호 0~5], { secret, ask }) — 영역을 비우면 전 영역
  game.magicalogia.variableRoll = (actor = game.user.character ?? canvas?.tokens?.controlled?.[0]?.actor, realms = [], o = {}) => variableRoll(actor, realms, { theme: resolveTheme(), ...o });
  try { game.system.api = { ...(game.system.api ?? {}), variableRoll: game.magicalogia.variableRoll }; } catch (e) { /* 막혀 있으면 game.magicalogia 만 */ }
  try { initBoard(); } catch (e) { console.warn("magicalogia | 플롯 보드 소켓 등록 실패", e); }
});
Hooks.on("getSceneControlButtons", (controls) => {
  const group = controls.find((c) => c.name === "token") ?? controls[0];
  if (!group?.tools || group.tools.some((t) => t.name === "mglgSession")) return;
  group.tools.push({ name: "mglgSession", title: "세션 도우미", icon: "fas fa-wand-sparkles", button: true, onClick: safeOpen });
});
Hooks.once("init", () => {
  try {
    game.keybindings.register("magicalogia", "openSession", {
      name: "세션 도우미 열기", editable: [{ key: "KeyS", modifiers: ["Alt"] }], onDown: () => { safeOpen(); return true; }
    });
  } catch (e) { console.warn("magicalogia | 단축키 등록 실패", e); }
});
Hooks.on("chatMessage", (log, message) => {
  if (!/^\/(세션|session)\s*$/i.test(String(message).trim())) return true;
  safeOpen();
  return false;
});

// 문서나 설정이 한꺼번에 여러 번 바뀌어도(가져오기·드로잉 이동 등) 한 번만 다시 그린다 (위 설정 onChange 도 이 함수들을 쓴다)
const refreshHelperSoon = foundry.utils.debounce(() => refreshSessionHelper(), 200);
const refreshRulesSoon = foundry.utils.debounce(() => refreshRuleBook(), 200);
for (const h of ["createJournalEntry", "updateJournalEntry", "deleteJournalEntry", "createJournalEntryPage", "updateJournalEntryPage", "deleteJournalEntryPage", "createFolder", "updateFolder", "deleteFolder"]) Hooks.on(h, refreshRulesSoon);
const refreshSheetsSoon = foundry.utils.debounce(() => {
  Object.values(ui.windows).filter((w) => w instanceof MagicalogiaActorSheetV3 && w.rendered).forEach((w) => w.render());
}, 250);
for (const h of ["canvasReady", "createDrawing", "deleteDrawing", "updateDrawing", "updateScene", "createJournalEntry", "updateJournalEntry", "deleteJournalEntry", "createJournalEntryPage", "updateJournalEntryPage", "deleteJournalEntryPage", "createFolder", "updateFolder", "deleteFolder"]) Hooks.on(h, refreshHelperSoon);
// 핸드아웃(저널)이 바뀌면 열린 캐릭터 시트의 핸드아웃 탭도 갱신 (본문은 저널 페이지에 있으므로 페이지 훅도 받는다)
for (const h of ["createJournalEntry", "updateJournalEntry", "deleteJournalEntry", "createJournalEntryPage", "updateJournalEntryPage", "deleteJournalEntryPage", "createFolder", "updateFolder", "deleteFolder"]) Hooks.on(h, refreshSheetsSoon);
