import { describe, expect, it } from "vitest";

import { RefusedError } from "@/api/call";
import { type SendingOptions, UploadDesk, type UploadPart } from "@/live/uploadDesk";

const PART = 4;
const ID = "song";

/** An object store that forgets nothing, behind a connection that may break. */
class Shelf {
  readonly arrived = new Map<number, string>();
  readonly pauses: number[] = [];
  atOnce = 0;
  mostAtOnce = 0;
  isComplete = false;
  failures = 0;
  refusal: RefusedError | null = null;
  onPart: () => void = () => {};

  constructor(private readonly size: number) {}

  async signUploadParts(): Promise<{ parts: UploadPart[] }> {
    if (this.refusal) throw this.refusal;
    const parts = Array.from({ length: Math.ceil(this.size / PART) }, (_, index) => ({
      partNumber: index + 1,
      offsetBytes: index * PART,
      sizeBytes: Math.min(PART, this.size - index * PART),
      url: String(index + 1),
    }));
    return { parts: parts.filter(({ partNumber }) => !this.arrived.has(partNumber)) };
  }

  async completeUpload(): Promise<void> {
    if (this.arrived.size * PART < this.size) throw new RefusedError(409, "upload_incomplete");
    this.isComplete = true;
  }

  readonly send = async (url: string, bytes: Blob, { onProgress, signal }: SendingOptions) => {
    this.atOnce += 1;
    this.mostAtOnce = Math.max(this.mostAtOnce, this.atOnce);
    onProgress(1);
    this.onPart();
    const content = await bytes.text();
    this.atOnce -= 1;
    signal.throwIfAborted();
    if (this.failures > 0) {
      this.failures -= 1;
      throw new Error("the connection is gone");
    }
    this.arrived.set(Number(url), content);
  };

  desk() {
    return new UploadDesk(this, this.send, async (milliseconds) => void this.pauses.push(milliseconds));
  }

  get content() {
    return [...this.arrived.entries()]
      .sort(([one], [other]) => one - other)
      .map(([, part]) => part)
      .join("");
  }
}

const TEXT = "đêm nhung đỏ, một bài hát thật dài";
const file = () => new Blob([TEXT]);

describe("sending a file", () => {
  it("sends every part once, a few at a time", async () => {
    const shelf = new Shelf(file().size);
    const desk = shelf.desk();
    await desk.send(ID, file());
    expect(shelf.isComplete).toBe(true);
    expect(shelf.mostAtOnce).toBe(3);
    expect(desk.store.read().uploads[ID]).toEqual({ status: "sent", sentBytes: file().size, totalBytes: file().size });
  });

  it("carries on after the connection broke, without sending everything again", async () => {
    const shelf = new Shelf(12);
    shelf.failures = 2;
    await shelf.desk().send(ID, new Blob(["aaaabbbbcccc"]));
    expect(shelf.content).toBe("aaaabbbbcccc");
    expect(shelf.pauses).toEqual([1_000]);
  });

  it("gives up when nothing arrives any more, and can be asked again", async () => {
    const shelf = new Shelf(4);
    shelf.failures = 24;
    const desk = shelf.desk();
    expect(await desk.send(ID, new Blob(["aaaa"]))).toBe(false);
    expect(desk.store.read().uploads[ID]?.status).toBe("stopped");
    expect(shelf.pauses.slice(0, 7)).toEqual([1_000, 2_000, 4_000, 8_000, 16_000, 30_000, 30_000]);
    expect(await desk.resume(ID)).toBe(true); // the desk still has the file
    expect(shelf.content).toBe("aaaa");
  });

  it("does not argue when the Director says no", async () => {
    const shelf = new Shelf(4);
    shelf.refusal = new RefusedError(409, "upload_over");
    expect(await shelf.desk().send(ID, new Blob(["aaaa"]))).toBe(false);
    expect(shelf.pauses).toEqual([]);
  });

  it("shares its lanes between files", async () => {
    const shelf = new Shelf(24);
    const desk = shelf.desk();
    await Promise.all(["one", "two", "three"].map((id) => desk.send(id, new Blob(["a".repeat(24)]))));
    expect(shelf.mostAtOnce).toBe(3);
  });

  it("stops when it is told to, and forgets what was removed", async () => {
    const shelf = new Shelf(12);
    const desk = shelf.desk();
    shelf.onPart = () => desk.stopAll();
    expect(await desk.send(ID, new Blob(["aaaabbbbcccc"]))).toBe(false);
    expect(desk.store.read().uploads[ID]?.status).toBe("stopped");
    shelf.onPart = () => desk.forget(ID);
    expect(await desk.resume(ID)).toBe(false);
    expect(desk.store.read().uploads).toEqual({});
    expect(await desk.resume(ID)).toBe(false);
    expect(shelf.arrived.size).toBe(0);
  });

  it("waits when the Director is busy", async () => {
    const shelf = new Shelf(4);
    shelf.refusal = new RefusedError(503, "busy");
    const desk = shelf.desk();
    const sending = desk.send(ID, new Blob(["aaaa"]));
    await desk.send(ID, new Blob(["aaaa"])); // a second press changes nothing
    shelf.refusal = null;
    await sending;
    expect(shelf.isComplete).toBe(true);
  });
});
