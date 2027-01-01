import type { GestureKey } from "@/live/evening";

export type IconName =
  | GestureKey
  | "sip"
  | "request"
  | "table"
  | "chat"
  | "stub"
  | "rooms"
  | "sound"
  | "favourite"
  | "singer"
  | "video"
  | "songs"
  | "home"
  | "wallet"
  | "notices";

const PATHS: Record<IconName, string> = {
  clap: "M8 13 4.5 9.5a1.5 1.5 0 0 1 2.2-2.2L11 11.5M9 9.5 6.5 7a1.5 1.5 0 0 1 2.2-2.2L14 10M11 7.5l-1-1a1.5 1.5 0 0 1 2.2-2.2l5.3 5.2c3 3 3 6.5.5 9s-6.5 2.5-9-.5L6.5 15.5M17 2v2.5M21 4l-1.7 1.7",
  cheer: "M4 10v4l9 4V6zM13 8.5a4 4 0 0 1 0 7M7 15.5V20h3v-3M17 6l2-2M18.5 12H21M17 18l2 2",
  phone_light:
    "M9.5 7h5a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2zM12 11h.01M12 4.5V2M6.5 5 5 3.5M17.5 5 19 3.5",
  sway: "M12 5a2 2 0 1 0 0-.01M9 21l2-7-2-4 5-1 3 3M11 14l4 3v4M3 9c1.5 2 1.5 4 0 6M21 9c-1.5 2-1.5 4 0 6",
  encore: "M17 3l3 3-3 3M20 6H9a5 5 0 0 0-5 5v1M7 21l-3-3 3-3M4 18h11a5 5 0 0 0 5-5v-1",
  toss_flower:
    "M12 11a2.5 2.5 0 1 0 0-.01M12 8.5C10 5 13 3 14 5.500M14.500 11c3.500-2 5.500 1 3 2.500M12 13.500c2 3.500-1 5.500-2.500 3M9.500 11C6 13 4 10 6.500 8.500M11 15l-1 7",
  raise_glass: "M7 3h10l-1 7a4 4 0 0 1-8 0zM12 14v6M8.500 21h7M7.600 7h8.800",
  clink_glass:
    "M3 6l6-2 1.500 6a3 3 0 0 1-5.800 1.700zM21 6l-6-2-1.500 6a3 3 0 0 0 5.800 1.700zM8 13l1.500 6.500M16 13l-1.500 6.500M6.500 20.500l5-1M17.500 20.500l-5-1M12 2v2",
  sip: "M6 3h12l-1.500 18h-9zM6.700 11h10.600M10 3l1.500 8",
  request: "M5 3h10l4 4v14H5zM8.500 10h7M8.500 14h7M8.500 18h4",
  table: "M3 9h18M5 9v2a7 4 0 0 0 14 0V9M12 15v6M8 21h8M8 9V5M16 9V6",
  chat: "M4 4h16v12H10l-5 4v-4H4zM8 9h8M8 12h5",
  sound: "M4 10v4h3l5 4V6l-5 4zM15.500 9a4.500 4.500 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11",
  favourite: "M12 20.5C5 15.5 3 12 3 8.8A4.8 4.8 0 0 1 12 6.7a4.8 4.8 0 0 1 9 2.1C21 12 19 15.5 12 20.5z",
  rooms: "M4 21h16M6 21V4l8-1.500v20M14 5h4v16M11 12h.01M20.500 9.500l2 2-2 2",
  singer:
    "M12 6.500a2.500 2.500 0 1 0 0-.01M8.500 21l1-6-1.500-3 2-2.500h4l3-2M14 9.500l1.500 5.500-1 6M12 15v6M17.500 7l1.500-2.500",
  video: "M3 5h18v12H3zM10 8.500v5l4.500-2.500zM8.500 21h7M12 17v4",
  songs: "M4 6h10M4 11h7M4 16h5M18 17V6.500l3 1.500M18 17a2.200 2.200 0 1 1-4.400 0 2.200 2.200 0 0 1 4.400 0",
  home: "M4 11l8-7 8 7M6 9.500V20h12V9.500M10 20v-5.500h4V20",
  wallet: "M4 7.500V18a2 2 0 0 0 2 2h14V8H5.500a1.500 1.500 0 0 1 0-3.500H18V8M16 14h.01",
  notices: "M6 17v-6a6 6 0 0 1 12 0v6l1.500 1.500h-15zM10 21h4M12 5V3",
  stub: "M4 6h16v4a2 2 0 0 0 0 4v4H4v-4a2 2 0 0 0 0-4zM14 6v2M14 11v2M14 16v2",
};

export function Icon({ name }: { name: IconName }) {
  return (
    <svg viewBox="0 0 24 24" data-icon={name} aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
