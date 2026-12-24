import "./office.css";

import type { Metadata } from "next";

import { HouseOffice } from "@/components/admin/HouseOffice";
import { houseText } from "@/text/house";

export const metadata: Metadata = { title: houseText.title, robots: { index: false } };

export default function Page() {
  return <HouseOffice />;
}
