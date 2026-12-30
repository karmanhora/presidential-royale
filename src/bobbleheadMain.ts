import "./styles/bobblehead.css";
import { createBobbleStudioScene, type StudioView } from "./game/render/bobbleStudioScene";

const params = new URLSearchParams(window.location.search);
const canvas = document.getElementById("bobble-canvas") as HTMLCanvasElement | null;
const captionView = document.getElementById("caption-view");
const captionMeta = document.getElementById("caption-meta");
const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-view]"));

const VIEW_LABEL: Record<StudioView, string> = {
  front: "Front",
  side: "Side",
  threequarter: "Three-quarter",
  back: "Back",
};

if (!canvas) throw new Error("Bobblehead studio canvas is missing.");

const handle = createBobbleStudioScene(canvas);
const viewParam = params.get("view") as StudioView | null;
const initialView: StudioView = viewParam && viewParam in VIEW_LABEL ? viewParam : "threequarter";
const pose = params.get("pose") ?? "rest";
const time = Number(params.get("t") ?? "0.9");
if (params.get("ui") === "0") document.body.classList.add("is-clean");

function showView(next: StudioView): void {
  handle.setView(next);
  if (captionView) captionView.textContent = VIEW_LABEL[next];
  for (const button of buttons) button.classList.toggle("is-active", button.dataset.view === next);
}

for (const button of buttons) {
  button.addEventListener("click", () => {
    const next = button.dataset.view as StudioView | undefined;
    if (next && next in VIEW_LABEL) showView(next);
  });
}

void handle.ready.then((metrics) => {
  handle.setPose(Number.isFinite(time) ? pose : "idle");
  handle.setTime(Number.isFinite(time) ? time : 0.9);
  showView(initialView);
  if (captionMeta) {
    captionMeta.textContent = `height ${metrics.totalHeight.toFixed(2)} m · head ${(metrics.headFraction * 100).toFixed(0)}% of height`;
  }
  (window as unknown as { __BOBBLE_STUDIO__?: unknown }).__BOBBLE_STUDIO__ = {
    handle,
    metrics,
    setView: showView,
  };
});
