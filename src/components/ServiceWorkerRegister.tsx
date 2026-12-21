"use client";

import { useEffect } from "react";

export function ServiceWorkerRegister() {
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // Ignorar errores en modo desarrollo o navegadores sin soporte
      });
    }
  }, []);

  return null;
}
