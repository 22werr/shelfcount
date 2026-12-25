// Small fixes that make the page behave like an installed app on phones.
import { $, isVisible } from "./dom.js";

const DOUBLE_TAP_MS = 350;
const MOVE_TOLERANCE_PX = 10;

// The really visible height: on iPhone, 100vh also counts the area behind the browser bar.
function updateAppHeight() {
  // Keep the sign-in page still while the keyboard is open.
  if (isVisible("loginView") && document.activeElement.matches("#loginView input")) return;
  const height = Math.min(window.innerHeight, window.visualViewport ? window.visualViewport.height : Infinity);
  if (height > 0) document.documentElement.style.setProperty("--app-h", `${Math.round(height)}px`);
}

// Two quick taps would zoom. Stop that, but still press the button, so tapping + fast keeps counting.
function stopDoubleTapZoom() {
  let lastTap = 0;
  let start = { x: 0, y: 0 };
  let moved = false;
  document.addEventListener("touchstart", (event) => {
    const [touch] = event.touches;
    start = { x: touch.clientX, y: touch.clientY };
    moved = event.touches.length > 1;
  }, { passive: true });
  document.addEventListener("touchmove", (event) => {
    const [touch] = event.touches;
    if (Math.abs(touch.clientX - start.x) + Math.abs(touch.clientY - start.y) > MOVE_TOLERANCE_PX) moved = true;
  }, { passive: true });
  document.addEventListener("touchend", (event) => {
    if (moved) {
      lastTap = 0;
      return;
    }
    const quick = Date.now() - lastTap <= DOUBLE_TAP_MS;
    lastTap = Date.now();
    if (!quick || event.target.closest("input, textarea, select")) return;
    event.preventDefault();
    const target = event.target.closest("button, label, a");
    if (target) target.click();
  }, { passive: false });
}

export function bindTouch() {
  updateAppHeight();
  setTimeout(updateAppHeight, 300);
  window.addEventListener("resize", updateAppHeight);
  window.addEventListener("pageshow", updateAppHeight);
  window.addEventListener("orientationchange", () => setTimeout(updateAppHeight, 200));
  if (window.visualViewport) window.visualViewport.addEventListener("resize", updateAppHeight);
  $("loginView").addEventListener("focusout", () => setTimeout(updateAppHeight, 250));
  stopDoubleTapZoom();
}
