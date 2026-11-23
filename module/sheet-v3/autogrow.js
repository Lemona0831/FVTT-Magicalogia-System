/**
 * 긴 글 칸(textarea)을 글 길이에 맞춰 늘린다. 칸 안에 스크롤이 생기지 않게 한다.
 * CSS field-sizing: content 를 지원하는 브라우저(Chrome 123+)는 CSS 만으로 되고,
 * 지원하지 않는 곳(Foundry 12 데스크톱 앱은 Chrome 122)에서는 여기서 높이를 맞춘다.
 *  - 글을 칠 때마다, 칸 너비가 바뀔 때(창 크기 변경), 숨은 탭에서 보이게 될 때 다시 잰다
 *  - 최소 높이는 CSS 의 min-height 를 따른다
 */
export const NATIVE = typeof CSS !== "undefined" && CSS.supports?.("field-sizing", "content");

export function fit(el) {
  if (!el || !el.isConnected || !el.offsetWidth) return;   // 숨은 탭: 보이게 될 때 다시 잰다
  el.style.height = "auto";
  el.style.height = `${el.scrollHeight + (el.offsetHeight - el.clientHeight)}px`;
}

const widths = new WeakMap();
let ro = null;

/** root 안의 textarea 를 모두 맞춘다. 시트를 다시 그릴 때마다 부른다 */
export function autogrow(root) {
  if (NATIVE || !root) return;
  ro ??= typeof ResizeObserver === "undefined" ? null : new ResizeObserver((entries) => {
    for (const e of entries) {
      const w = Math.round(e.contentRect.width);
      if (widths.get(e.target) === w) continue;   // 높이만 바뀐 건(우리가 바꾼 것) 다시 재지 않는다
      widths.set(e.target, w);
      fit(e.target);
    }
  });
  for (const el of root.querySelectorAll("textarea")) {
    if (el.dataset.mglgGrow) continue;
    el.dataset.mglgGrow = "1";
    el.addEventListener("input", () => fit(el));
    ro?.observe(el);
    fit(el);
  }
}
