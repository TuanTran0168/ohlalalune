"use client";

import { house } from "@/api/staff";
import { MemoryVisit } from "@/components/room/MemoryVisit";
import { houseText } from "@/text/house";

const WAY_BACK = { href: "/admin#statistics", label: houseText.tabs.statistics };

/** An evening relived by the staff, who need not have been there. */
export const MemoryReview = ({ showId }: { showId: string }) => (
  <MemoryVisit showId={showId} read={house.readMemory} wayBack={WAY_BACK} />
);
