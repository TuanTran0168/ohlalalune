import type { SceneryKey } from "@/sceneries";

import { call } from "./call";

export type Permission = "view_house" | "schedule_shows" | "sell_tickets" | "cancel_shows" | "create_vouchers";

export interface StaffMember {
  username: string;
  role: "manager" | "usher";
  permissions: Permission[];
}

export interface SaleTerms {
  pricePoints: number;
  capacity: number;
  isOpen: boolean;
}

export interface HouseSale extends SaleTerms {
  /** Places that are taken, paid or not yet. */
  held: number;
  awaiting: number;
  issued: number;
  admitted: number;
  refunding: number;
}

export interface HouseShow {
  showId: string;
  title: string;
  mode: "once" | "loop";
  status: "scheduled" | "finished" | "cancelled";
  isOver: boolean;
  startsAtMilliseconds: number;
  durationMilliseconds: number;
  sceneryKey: SceneryKey;
  canSellTickets: boolean;
  ticketSale?: HouseSale;
}

export interface PlannedEvening {
  programmeKey: string;
  title: string;
  sceneryKeys: SceneryKey[];
  durationMilliseconds: number;
  songTitles: string[];
  canSellTickets: boolean;
}

export interface Voucher {
  code: string;
  points: number;
  maximumUses: number;
  used: number;
  expiresAtMilliseconds: number;
}

export interface StaffAction {
  username: string;
  action: "show_scheduled" | "ticket_sale_changed" | "show_cancelled" | "voucher_created";
  subject: string;
  details: { title?: string; points?: number; pricePoints?: number; capacity?: number; maximumUses?: number; isOpen?: boolean };
  createdAtMilliseconds: number;
}

const encode = encodeURIComponent;

/** What the Director offers to the people who run the house. */
export const house = {
  signIn: (username: string, password: string) => call<StaffMember>("POST", "/staff/session", { username, password }),
  whoAmI: () => call<StaffMember>("GET", "/staff/session"),
  signOut: () => call<undefined>("DELETE", "/staff/session"),
  listShows: () => call<{ serverTimeMilliseconds: number; shows: HouseShow[] }>("GET", "/staff/shows"),
  listProgrammes: () => call<{ programmes: PlannedEvening[] }>("GET", "/staff/programmes"),
  schedule: (programmeKey: string, startsAtMilliseconds: number, ticketSale?: SaleTerms) =>
    call<{ showId: string }>("POST", "/staff/shows", { programmeKey, startsAtMilliseconds, ...(ticketSale && { ticketSale }) }),
  sell: (showId: string, terms: SaleTerms) => call<undefined>("PUT", `/staff/shows/${encode(showId)}/ticket-sale`, terms),
  cancel: (showId: string) => call<undefined>("POST", `/staff/shows/${encode(showId)}/cancellation`),
  listVouchers: () => call<{ vouchers: Voucher[] }>("GET", "/staff/vouchers"),
  createVoucher: (points: number, maximumUses: number, expiresAtMilliseconds: number) =>
    call<Voucher>("POST", "/staff/vouchers", { points, maximumUses, expiresAtMilliseconds }),
  listActions: () => call<{ actions: StaffAction[] }>("GET", "/staff/actions"),
};
