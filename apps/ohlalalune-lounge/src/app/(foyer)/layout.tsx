import type { ReactNode } from "react";

import { SiteNavigation } from "@/components/common/SiteNavigation";

/** Every page outside the rooms. Inside a room there is only the stage. */
export default function FoyerLayout({ children }: { children: ReactNode }) {
  return (
    <div className="foyer">
      <SiteNavigation />
      {children}
    </div>
  );
}
