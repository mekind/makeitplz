import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { enableManualScrollRestoration } from "./lib/runnerScroll";
import "./styles/global.css";

enableManualScrollRestoration();

const root = document.getElementById("root");
if (!root) throw new Error("root가 없어요.");

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
