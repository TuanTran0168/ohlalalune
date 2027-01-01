import { describe, expect, it } from "vitest";

import type { Point } from "@/stage/drawing/numbers";
import { cutOff, elbowAt } from "@/stage/performers/limbs";
import { AT_THE_SIDE, BEATS_IN_PHRASE, gestureAt } from "@/stage/performers/singingGestures";

const BONES = [0.16, 0.15] as const;
const apart = ([x, y]: Point, [otherX, otherY]: Point) => Math.hypot(otherX - x, otherY - y);

describe("arms", () => {
  it("keep the length of their bones wherever the hand goes", () => {
    for (let turn = 0; turn < 360; turn += 15) {
      for (const distance of [0.05, 0.15, 0.25, 0.3]) {
        const angle = (turn * Math.PI) / 180;
        const wrist: Point = [Math.cos(angle) * distance, Math.sin(angle) * distance];
        const elbow = elbowAt([0, 0], wrist, BONES, 1);
        expect(apart([0, 0], elbow)).toBeCloseTo(BONES[0]);
        expect(apart(elbow, wrist)).toBeCloseTo(BONES[1]);
      }
    }
  });

  it("have elbows that hang down, or point away from the body", () => {
    expect(elbowAt([0, 0], [0.2, 0], BONES, 1)[1]).toBeGreaterThan(0);
    expect(elbowAt([0, 0], [-0.2, 0], BONES, -1)[1]).toBeGreaterThan(0);
    expect(elbowAt([0, 0], [0, 0.2], BONES, 1)[0]).toBeGreaterThan(0);
    expect(elbowAt([0, 0], [-0.1, 0.1], BONES, -1, "out")[0]).toBeLessThan(-0.1);
  });

  it("end where their sleeve ends, before or after the elbow", () => {
    const arm = [
      [0, 0],
      [0, 0.1],
      [0.1, 0.1],
    ] as const satisfies readonly [Point, Point, Point];
    expect(apart(cutOff(arm, 0.25)[2], [0, 0.05])).toBeCloseTo(0);
    expect(apart(cutOff(arm, 0.75)[2], [0.05, 0.1])).toBeCloseTo(0);
    expect(cutOff(arm, 1)).toEqual(arm);
  });
});

/** Where the shoulders of the singers are, and the longest a bone of theirs may look. */
const SHOULDER: Point = [-0.1, -0.762];
const LONGEST_BONE = 0.185;

describe("the free arm of a singer", () => {
  it("never grows, whatever it does", () => {
    const moments = Array.from({ length: BEATS_IN_PHRASE * 8 }, (_, beat) => beat);
    for (const manner of ["heartfelt", "grand", "shy", "playful", "cool"] as const) {
      for (const { elbow, hand } of [AT_THE_SIDE, ...moments.map((beat) => gestureAt(beat, manner))]) {
        const joint: Point = [SHOULDER[0] - elbow[0], elbow[1]];
        expect(apart(SHOULDER, joint)).toBeLessThan(LONGEST_BONE);
        expect(apart(joint, hand), `the forearm of ${manner}, hand at ${hand.join(" ")}`).toBeLessThan(LONGEST_BONE);
      }
    }
  });
});
