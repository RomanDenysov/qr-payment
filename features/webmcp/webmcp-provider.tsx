"use client";

import { useEffect } from "react";

/**
 * Offers the QR tool to WebMCP agents. The API lives on `document`; earlier
 * drafts had it on `navigator`. Most browsers have neither, so the tool and its encoders load only where it exists.
 */
export function WebMcpProvider() {
  useEffect(() => {
    if (!("modelContext" in document || "modelContext" in navigator)) {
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
