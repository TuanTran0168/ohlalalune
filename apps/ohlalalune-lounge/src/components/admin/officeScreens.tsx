import type { ReactNode } from "react";

import type { Permission } from "@/api/staff";
import type { UploadDesk } from "@/live/uploadDesk";
import type { houseText } from "@/text/house";

import { ActionLog } from "./ActionLog";
import { Calendar } from "./Calendar";
import { Composer, type EveningDraft } from "./Composer";
import type { HouseIconName } from "./HouseIcon";
import { NoticeSwitches } from "./NoticeSwitches";
import { Recordings } from "./Recordings";
import { type RoomInHand, Rooms } from "./Rooms";
import { SeasonSwitches } from "./SeasonSwitches";
import { Statistics } from "./Statistics";
import { Themes } from "./Themes";
import { Vouchers } from "./Vouchers";

export type ScreenKey = keyof typeof houseText.tabs;

/** What the office lends to the screen that is open. */
export interface OfficeDesk {
  may(permission: Permission): boolean;
  uploads: UploadDesk;
  draft: EveningDraft;
  onDraft(draft: EveningDraft): void;
  room: RoomInHand;
  onRoom(room: RoomInHand): void;
  onSignedOut(): void;
}

interface OfficeScreen {
  key: ScreenKey;
  icon: HouseIconName;
  /** Without this permission the screen would be empty, so it is not offered. */
  needs?: Permission;
  open(desk: OfficeDesk): ReactNode;
}

interface ScreenGroup {
  key: keyof typeof houseText.tabGroups;
  screens: OfficeScreen[];
}

/** Every screen of the office. A new one is one more entry here and its words. */
export const SCREEN_GROUPS: ScreenGroup[] = [
  {
    key: "today",
    screens: [
      { key: "shows", icon: "shows", open: ({ may, onSignedOut }) => <Calendar may={may} onSignedOut={onSignedOut} /> },
      { key: "statistics", icon: "statistics", open: ({ onSignedOut }) => <Statistics onSignedOut={onSignedOut} /> },
    ],
  },
  {
    key: "music",
    screens: [
      {
        key: "rooms",
        icon: "rooms",
        needs: "schedule_shows",
        open: ({ may, onRoom, onSignedOut, room }) => <Rooms room={room} onRoom={onRoom} may={may} onSignedOut={onSignedOut} />,
      },
      {
        key: "composer",
        icon: "composer",
        needs: "schedule_shows",
        open: ({ draft, onDraft, onSignedOut }) => <Composer draft={draft} onDraft={onDraft} onSignedOut={onSignedOut} />,
      },
      {
        key: "recordings",
        icon: "recordings",
        needs: "manage_recordings",
        open: ({ onSignedOut, uploads }) => <Recordings desk={uploads} onSignedOut={onSignedOut} />,
      },
    ],
  },
  {
    key: "house",
    screens: [
      { key: "vouchers", icon: "vouchers", open: ({ may, onSignedOut }) => <Vouchers may={may} onSignedOut={onSignedOut} /> },
      {
        key: "notices",
        icon: "notices",
        needs: "switch_notices",
        open: ({ onSignedOut }) => <NoticeSwitches onSignedOut={onSignedOut} />,
      },
      {
        key: "themes",
        icon: "themes",
        needs: "decorate_house",
        open: ({ onSignedOut }) => <Themes onSignedOut={onSignedOut} />,
      },
      {
        key: "seasons",
        icon: "seasons",
        needs: "decorate_house",
        open: ({ onSignedOut }) => <SeasonSwitches onSignedOut={onSignedOut} />,
      },
      { key: "actions", icon: "actions", open: ({ onSignedOut }) => <ActionLog onSignedOut={onSignedOut} /> },
    ],
  },
];

/** The groups an account sees, without the screens it may not use. */
export const groupsFor = (may: OfficeDesk["may"]): ScreenGroup[] =>
  SCREEN_GROUPS.map((group) => ({ ...group, screens: group.screens.filter(({ needs }) => !needs || may(needs)) })).filter(
    ({ screens }) => screens.length > 0,
  );
