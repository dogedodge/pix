import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { createPreviewBridge } from "./preview-bridge";
import "./styles.css";

const preview = import.meta.env.VITE_PIX_PREVIEW === "1" || !window.pix;
const bridge = preview && !window.pix ? createPreviewBridge() : window.pix;

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App bridge={bridge} />
  </StrictMode>,
);
