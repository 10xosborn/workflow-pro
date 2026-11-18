"use client";

import { useEffect } from "react";

import { signOutIdle } from "@/app/actions";

// Signs an admin out after 30 minutes without a key, click, touch or scroll (PLAN.md section 13).
const idleMs = 30 * 60 * 1000;

export function IdleSignOut() {
  useEffect(() => {
    let timer = setTimeout(() => void signOutIdle(), idleMs);
    const active = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void signOutIdle(), idleMs);
    };
    const events = ["keydown", "pointerdown", "scroll", "touchstart"] as const;
    for (const event of events) window.addEventListener(event, active, { passive: true });
    return () => {
      clearTimeout(timer);
      for (const event of events) window.removeEventListener(event, active);
    };
  }, []);
  return null;
}
