import type { Notice } from "@/api/director";

interface Board {
  listNotices(): Promise<{ notices: Notice[] }>;
}

export const countUnseen = (notices: Notice[]): number => notices.filter((notice) => !notice.isSeen).length;

/** Watches the notices and speaks of the ones that came since the first look. */
export class NoticeWatch {
  private known: Set<string> | null = null;

  constructor(
    private readonly board: Board,
    private readonly speak: (notice: Notice) => void,
  ) {}

  async look(): Promise<void> {
    const { notices } = await this.board.listNotices();
    // What was there before waits on the page of notices.
    const fresh = this.known ? notices.filter(({ noticeId }) => !this.known?.has(noticeId)) : [];
    this.known = new Set(notices.map(({ noticeId }) => noticeId));
    const newest = fresh[0];
    if (newest) this.speak(newest);
  }
}
