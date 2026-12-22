import type { PixBridge } from "../shared/types";

declare global {
  interface Window {
    pix: PixBridge;
  }
}

export {};
