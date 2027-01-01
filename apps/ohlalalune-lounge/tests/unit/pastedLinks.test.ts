import { describe, expect, it } from "vitest";

import { type PastedLink, pastedLink, readLinks, songOf, statusesOf, statusOf } from "@/components/admin/pastedLinks";

const nobody = () => false;
const known = (trackId: string, changes: Partial<PastedLink> = {}): PastedLink => ({
  ...pastedLink(`https://youtu.be/${trackId}`),
  track: { provider: "youtube", isPlayable: true, trackId, title: "t", similar: [] },
  title: "Một bài",
  artist: "Một người",
  durationMilliseconds: 200_000,
  ...changes,
});

describe("links between other words", () => {
  it.each([
    ["one a line", "https://youtu.be/a\nhttps://vimeo.com/1", ["https://youtu.be/a", "https://vimeo.com/1"]],
    [
      "with numbers and names",
      "1. Bài hát: https://youtu.be/a\r\n2) Mr. T. (https://vimeo.com/1),",
      ["https://youtu.be/a", "https://vimeo.com/1"],
    ],
    ["without a scheme", "youtu.be/a www.youtube.com/watch?v=b", ["youtu.be/a", "www.youtube.com/watch?v=b"]],
    ["twice the same", "https://youtu.be/a https://youtu.be/a", ["https://youtu.be/a"]],
    ["none at all", " một bài hay lắm ", ["một bài hay lắm"]],
    ["nothing", " \n ", []],
  ])("%s", (_, pasted, links) => expect(readLinks(pasted)).toEqual(links));
});

describe("what a pasted link can be used for", () => {
  it.each([
    ["asking", pastedLink("https://youtu.be/a")],
    ["refused", known("a", { problem: "gone" })],
    ["elsewhere", known("a", { track: { provider: "spotify", isPlayable: false, title: "t", similar: [] } })],
    ["trying", known("a", { durationMilliseconds: 0 })],
    ["badLength", known("a", { durationMilliseconds: 9_000 })],
    ["badLength", known("a", { durationMilliseconds: 20 * 60_000 + 1_000 })],
    ["unnamed", known("a", { artist: " " })],
    ["ready", known("a")],
  ])("%s", (status, pasted) => expect(statusOf(pasted, nobody)).toBe(status));

  it("counts a song once, also against those that were chosen before", () => {
    expect(statusesOf([known("a"), known("b"), known("a")], (key) => key === "b")).toEqual(["ready", "taken", "taken"]);
  });

  it("becomes a song", () => {
    expect(songOf(known("a"))).toMatchObject({
      videoId: "a",
      title: "Một bài",
      artist: "Một người",
      durationMilliseconds: 200_000,
    });
    expect(songOf(pastedLink("https://youtu.be/a"))).toBeNull();
  });
});
