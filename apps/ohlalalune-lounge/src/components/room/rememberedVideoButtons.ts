import { recall, remember } from "@/components/common/remembered";

const KEY = "hasVideoButtons";

export const recallVideoButtons = (): boolean => recall(KEY) === "yes";

export const rememberVideoButtons = (isOn: boolean): void => remember(KEY, isOn ? "yes" : "no");
