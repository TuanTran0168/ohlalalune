import { recall, remember } from "./remembered";

const NAME_KEY = "displayName";
export const LONGEST_NAME = 24;

export const recallName = (): string => recall(NAME_KEY) ?? "";
export const rememberName = (displayName: string): void => remember(NAME_KEY, displayName);
