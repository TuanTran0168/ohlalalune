import { type Director, RefusedError, type WalletBalance } from "@/api/director";

import { askUntil } from "./polling";
import { Store } from "./store";

export interface WalletState extends WalletBalance {
  isKnown: boolean;
  /** Nobody has told their name in this browser yet, so there is no wallet. */
  isStranger: boolean;
}

const ARRIVAL = { every: 500, within: 15_000 };

/** The guest's points. The backend counts; this only shows and asks. */
export class Wallet {
  readonly store = new Store<WalletState>({ points: 0, hasWelcomeGift: false, isKnown: false, isStranger: false });

  constructor(private readonly director: Director) {}

  async refresh(): Promise<void> {
    try {
      this.hold(await this.director.readWallet());
    } catch (error) {
      if (!(error instanceof RefusedError) || error.status !== 401) throw error;
      this.store.change({ isStranger: true });
    }
  }

  /** Tells the guest's name if needed, and takes the gift for new guests. */
  async welcome(displayName: string): Promise<void> {
    if (this.store.read().isStranger) {
      await this.director.openGuestSession(displayName);
      this.store.change({ isStranger: false });
      await this.refresh();
    }
    if (this.store.read().hasWelcomeGift) return;
    const { points } = this.store.read();
    await this.director.takeWelcomeGift();
    await this.waitForMoreThan(points);
  }

  async redeem(code: string): Promise<number> {
    const { points } = this.store.read();
    const gift = await this.director.redeemVoucher(code);
    await this.waitForMoreThan(points);
    return gift.points;
  }

  /** Gifts are added by another service, a moment after they were accepted. */
  private async waitForMoreThan(points: number): Promise<void> {
    this.hold(await askUntil(this.director.readWallet, (balance) => balance.points > points, ARRIVAL));
  }

  private hold(balance: WalletBalance): void {
    this.store.change({ ...balance, isKnown: true, isStranger: false });
  }
}
