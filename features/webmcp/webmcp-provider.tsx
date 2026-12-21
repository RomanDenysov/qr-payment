"use client";

import { useEffect } from "react";

/**
 * Offers the QR tool to WebMCP agents. Most browsers have no
 * `navigator.modelContext`, so the tool and its encoders load only where it exists.
 */
export function WebMcpProvider() {
  useEffect(() => {
    if (!navigator.modelContext) {
      return;
    }
    let cleanup: (() => void) | undefined;
    let active = true;
    import("./register-webmcp-qr").then(({ registerWebMcpQr }) => {
      if (active) {
        cleanup = registerWebMcpQr();
      }
    }, console.error);
    return () => {
      active = false;
      cleanup?.();
    };
  }, []);
  return null;
}
