/**
 * 시트 v3 테마 글꼴(Google Fonts)을 필요할 때 한 번만 불러온다.
 * 예전에는 sheet-v3.css 첫 줄 @import 로 모든 접속자가 접속하자마자 10종을 받았다.
 * 이제는 v3 시트·세션 도우미·마법 고르기를 처음 열 때, 또는 v3 채팅 카드가 처음 보일 때만 <link> 를 넣는다.
 */
const FONT_URL = "https://fonts.googleapis.com/css2?family=Hahmlet:wght@500;600&family=Gothic+A1:wght@400;500;600&family=Orbit&family=IBM+Plex+Sans+KR:wght@400;500;600&family=Chakra+Petch:wght@500;600&family=Jua&family=Gowun+Dodum&family=Nanum+Pen+Script&family=Black+Han+Sans&display=swap";
let loaded = false;

export function ensureFonts() {
  if (loaded) return;
  loaded = true;
  try {
    const l = document.createElement("link");
    l.rel = "stylesheet"; l.href = FONT_URL; l.dataset.mglg = "fonts";
    document.head.appendChild(l);
  } catch (e) { /* 글꼴이 없어도 기본 글꼴로 보인다 */ }
}

// v3 채팅 카드(판정·표·마법·세션 알림)가 처음 보일 때 불러온다
Hooks.on("renderChatMessage", (message, html) => {
  if (loaded) return;
  const el = html?.[0] ?? html;
  if (el?.querySelector?.(".mglg-card, .mglg-spellcard, .mglg-sess-chat, .mglg-plot")) ensureFonts();
});
