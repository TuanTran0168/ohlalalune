/** The signs on the doors of the office. */
const PATHS = {
  shows: "M4 6h16v14H4zM4 10.5h16M8 3.500v4M16 3.500v4M8.500 15l2.200 2.200L15.500 13",
  statistics: "M4 20h16M7 16.500V12M12 16.500V5M17 16.500V9",
  rooms: "M9 18V6l10-2v12M9 18a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0zM19 16a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0z",
  composer: "M4 6h10M4 11h10M4 16h6M13.500 19.500l1-3.500L20 10.500l2.500 2.500-5.500 5.500z",
  recordings: "M12 15V4M8 8l4-4 4 4M4 14v6h16v-6",
  vouchers:
    "M4 7h16v3.500a1.500 1.500 0 0 0 0 3V17H4v-3.500a1.500 1.500 0 0 0 0-3zM9.500 14.500l5-5M9.500 9.800h.01M14.500 14.300h.01",
  notices: "M6 16.500V11a6 6 0 0 1 12 0v5.500l1.500 1.500h-15zM10 21h4M12 5V3",
  themes:
    "M12 3a9 9 0 1 0 0 18c1.500 0 2-1 1.500-2.200-.600-1.500.200-2.800 1.800-2.800H18a3 3 0 0 0 3-3c0-5.500-4-10-9-10zM7.500 11h.01M11 7.500h.01M15.500 8.500h.01",
  seasons: "M12 3l1.800 5.200L19 10l-5.200 1.800L12 17l-1.800-5.200L5 10l5.200-1.800zM19 16v4M17 18h4",
  actions: "M12 7v5l3.500 2M12 21a9 9 0 1 0-9-9M3 7.500V12h4.500",
  leave: "M10 4H5v16h5M14 8l4 4-4 4M18 12H9",
};

export type HouseIconName = keyof typeof PATHS;

export function HouseIcon({ name }: { name: HouseIconName }) {
  return (
    <svg className="houseIcon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
