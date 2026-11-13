/**
 * Theatre Inserts 무대 폭을 채팅창(사이드바) 폭에 맞춘다.
 * Theatre 는 창 크기가 바뀌거나 사이드바를 접을 때만 무대 폭을 다시 재므로,
 * sidebar-resizer 로 채팅창을 끌어 넓히면 무대 칸이 예전 폭에 머문다.
 * 사이드바 폭이 바뀔 때마다 Theatre 자신의 재배치(handleWindowResize)를 불러 준다. 다른 모듈 파일은 건드리지 않는다.
 * Theatre 가 꺼져 있으면 아무 일도 하지 않는다.
 */
export function initTheatreFit() {
  Hooks.once("ready", () => {
    const sidebar = document.getElementById("sidebar");
    if (!sidebar || typeof ResizeObserver === "undefined") return;
    let last = -1, timer = null;
    const fit = () => {
      const t = window.Theatre?.instance;
      if (!t?.theatreBar || typeof t.handleWindowResize !== "function") return;
      try { t.handleWindowResize(); } catch (e) { console.warn("magicalogia | 무대 폭 맞추기 실패", e); }
    };
    new ResizeObserver(() => {
      const w = sidebar.offsetWidth;
      if (w === last) return;
      last = w;
      clearTimeout(timer);
      timer = setTimeout(fit, 120);   // 끄는 동안 매 프레임 다시 그리지 않게, 손을 멈추면 맞춘다
    }).observe(sidebar);
  });
}
