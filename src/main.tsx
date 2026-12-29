import { createRoot } from "react-dom/client";
import "@fontsource/playfair-display/500-italic.css";
import "@fontsource/playfair-display/700-italic.css";
import "@fontsource/caveat/500.css";
import "@fontsource-variable/instrument-sans/index.css";
import "./styles/tokens.css";
import "./styles/loadout.css";
import "./styles/hud.css";
import "./styles/pause.css";
import "./styles/shop.css";
import "./styles/hud-meta.css";
import App from "./App";

const container = document.getElementById("root");
if (!container) throw new Error("Root element #root was not found.");

createRoot(container).render(<App />);
