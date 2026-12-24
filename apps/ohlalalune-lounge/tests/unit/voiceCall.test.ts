import { beforeEach, describe, expect, it, vi } from "vitest";

import { VoiceCall } from "@/live/voiceCall";

const connected: string[] = [];
const disconnected: string[] = [];

vi.mock("livekit-client", () => ({
  RoomEvent: {},
  Room: class {
    remoteParticipants = new Map();
    on() {
      return this;
    }
    connect = (url: string) => Promise.resolve(void connected.push(url));
    disconnect = () => Promise.resolve(void disconnected.push("room"));
  },
}));

const access = { url: "voice", token: "token", expiresAtMilliseconds: 0 };

describe("VoiceCall", () => {
  beforeEach(() => {
    connected.length = 0;
    disconnected.length = 0;
  });

  it("does not enter the conversation after the guest has left", async () => {
    const answers: ((answer: typeof access) => void)[] = [];
    const requestAccess = vi.fn(() => new Promise<typeof access>((resolve) => void answers.push(resolve)));
    const call = new VoiceCall(requestAccess);
    const joining = call.join("table");
    await vi.waitFor(() => expect(requestAccess).toHaveBeenCalled());
    call.leave();
    answers[0]?.(access);
    await joining;
    expect(connected).toEqual([]);
    expect(call.store.read().status).toBe("idle");
  });

  it("can be tried again after a failure", async () => {
    const requestAccess = vi.fn().mockRejectedValueOnce(new Error("no answer")).mockResolvedValueOnce(access);
    const call = new VoiceCall(requestAccess);
    await expect(call.join("table")).rejects.toThrow("no answer");
    expect(call.store.read().status).toBe("failed");
    await call.join("table");
    expect(call.store.read().status).toBe("joined");
  });
});
