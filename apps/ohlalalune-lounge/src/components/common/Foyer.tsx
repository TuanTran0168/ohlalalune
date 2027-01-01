"use client";

import type { ReactNode } from "react";

import { useHouseTheme } from "./useTheme";

/** What surrounds every page outside the rooms. Its colours are those of the house. */
export function Foyer({ children }: { children: ReactNode }) {
  return (
    <div className="foyer" data-theme={useHouseTheme() ?? undefined}>
      {children}
    </div>
  );
}
