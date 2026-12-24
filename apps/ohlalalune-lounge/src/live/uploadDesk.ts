import { RefusedError } from "@/api/call";

import { Store } from "./store";

export interface UploadPart {
  partNumber: number;
  offsetBytes: number;
  sizeBytes: number;
  url: string;
}

/** The part of the Director that knows what has arrived. */
export interface UploadBook {
  /** Only the parts that are missing, with addresses that work for an hour. */
  signUploadParts(recordingId: string): Promise<{ parts: UploadPart[] }>;
  completeUpload(recordingId: string): Promise<unknown>;
}

export interface SendingOptions {
  signal: AbortSignal;
  onProgress(sentBytes: number): void;
}

export type SendPart = (url: string, bytes: Blob, options: SendingOptions) => Promise<void>;

export interface Upload {
  /** A stopped upload can go on: the desk still has the file. */
  status: "sending" | "stopped" | "sent";
  sentBytes: number;
  totalBytes: number;
}

/** For all files together: browsers open only a few connections to one address. */
const PARTS_AT_ONCE = 3;
/** Rounds in a row in which nothing arrived. With the pauses it is about ten minutes. */
const MAXIMUM_FAILURES = 24;
const SHORTEST_PAUSE = 1_000;
const LONGEST_PAUSE = 30_000;

const isFinal = (error: unknown) =>
  error instanceof RefusedError && error.status < 500 && error.status !== 429 && error.code !== "upload_incomplete";

const wait = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));

/**
 * Sends files to the object store, several parts at once. After every failure it
 * asks what is still missing, so a lost connection costs at most a few parts.
 */
export class UploadDesk {
  readonly store = new Store<{ uploads: Record<string, Upload> }>({ uploads: {} });
  private readonly files = new Map<string, Blob>();
  private readonly running = new Map<string, AbortController>();
  private readonly waitingForLane: (() => void)[] = [];
  private freeLanes = PARTS_AT_ONCE;

  constructor(
    private readonly book: UploadBook,
    private readonly sendPart: SendPart,
    private readonly pause: (milliseconds: number) => Promise<unknown> = wait,
  ) {}

  /** Resolves to whether the whole file has arrived. */
  async send(recordingId: string, file: Blob): Promise<boolean> {
    if (this.running.has(recordingId)) return false;
    this.files.set(recordingId, file);
    const controller = new AbortController();
    this.running.set(recordingId, controller);
    this.mark(recordingId, { status: "sending", sentBytes: 0, totalBytes: file.size });
    const isSent = await this.sendAll(recordingId, file, controller.signal);
    // Forgotten in the meantime when the recording was removed.
    if (this.running.get(recordingId) !== controller) return isSent;
    this.running.delete(recordingId);
    if (isSent) this.files.delete(recordingId);
    this.mark(recordingId, { ...this.upload(recordingId), status: isSent ? "sent" : "stopped" });
    return isSent;
  }

  /** Goes on with a file that was stopped. */
  async resume(recordingId: string): Promise<boolean> {
    const file = this.files.get(recordingId);
    return file ? this.send(recordingId, file) : false;
  }

  stopAll(): void {
    for (const controller of this.running.values()) controller.abort();
  }

  /** For a recording that was removed. */
  forget(recordingId: string): void {
    this.running.get(recordingId)?.abort();
    this.running.delete(recordingId);
    this.files.delete(recordingId);
    const uploads = Object.entries(this.store.read().uploads).filter(([id]) => id !== recordingId);
    this.store.change({ uploads: Object.fromEntries(uploads) });
  }

  private async sendAll(recordingId: string, file: Blob, signal: AbortSignal): Promise<boolean> {
    let failures = 0;
    while (!signal.aborted) {
      const before = this.upload(recordingId).sentBytes;
      try {
        const { parts } = await this.book.signUploadParts(recordingId);
        await this.sendParts(recordingId, file, parts, signal);
        await this.book.completeUpload(recordingId);
        return true;
      } catch (error) {
        failures = this.upload(recordingId).sentBytes > before ? 1 : failures + 1;
        if (signal.aborted || isFinal(error) || failures >= MAXIMUM_FAILURES) return false;
        await this.pause(Math.min(SHORTEST_PAUSE * 2 ** (failures - 1), LONGEST_PAUSE));
      }
    }
    return false;
  }

  private async sendParts(recordingId: string, file: Blob, parts: UploadPart[], signal: AbortSignal): Promise<void> {
    const missing = parts.reduce((total, part) => total + part.sizeBytes, 0);
    const sent = new Map<number, number>([[0, file.size - missing]]);
    const report = (partNumber: number, bytes: number) => {
      if (signal.aborted) return;
      sent.set(partNumber, bytes);
      const sentBytes = [...sent.values()].reduce((total, some) => total + some, 0);
      this.mark(recordingId, { ...this.upload(recordingId), sentBytes });
    };
    report(0, file.size - missing);
    const sendOne = async ({ offsetBytes, partNumber, sizeBytes, url }: UploadPart) => {
      await this.takeLane();
      try {
        signal.throwIfAborted();
        const bytes = file.slice(offsetBytes, offsetBytes + sizeBytes);
        await this.sendPart(url, bytes, { signal, onProgress: (some) => report(partNumber, some) });
        report(partNumber, sizeBytes);
      } catch (error) {
        report(partNumber, 0); // it has to be sent again as a whole
        throw error;
      } finally {
        this.leaveLane();
      }
    };
    // The others go on when one fails: whatever arrives need not be sent again.
    const results = await Promise.allSettled(parts.map(sendOne));
    const failed = results.find((result) => result.status === "rejected");
    if (failed) throw failed.reason;
  }

  private async takeLane(): Promise<void> {
    if (this.freeLanes > 0) this.freeLanes -= 1;
    else await new Promise<void>((resolve) => this.waitingForLane.push(resolve));
  }

  private leaveLane(): void {
    const next = this.waitingForLane.shift();
    if (next) next();
    else this.freeLanes += 1;
  }

  private upload(recordingId: string): Upload {
    return this.store.read().uploads[recordingId] ?? { status: "stopped", sentBytes: 0, totalBytes: 0 };
  }

  private mark(recordingId: string, upload: Upload): void {
    this.store.change({ uploads: { ...this.store.read().uploads, [recordingId]: upload } });
  }
}
