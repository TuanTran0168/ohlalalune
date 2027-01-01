import { recall, remember } from "@/components/common/remembered";

/** What a guest wants to see of the videos of other places. Nothing, until they say so. */
const KEYS = { buttons: "hasVideoButtons", captions: "hasVideoCaptions" } as const;

type VideoChoice = keyof typeof KEYS;

export const recallVideoChoice = (choice: VideoChoice): boolean => recall(KEYS[choice]) === "yes";

export const rememberVideoChoice = (choice: VideoChoice, isOn: boolean): void => remember(KEYS[choice], isOn ? "yes" : "no");
