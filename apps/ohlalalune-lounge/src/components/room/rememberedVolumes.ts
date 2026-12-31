import { recall, remember } from "@/components/common/remembered";
import { FULL_VOLUMES, type Volumes } from "@/playback/soundDesk";
import { clamp } from "@/stage/drawing/numbers";

const KEYS: Record<keyof Volumes, string> = { music: "musicVolume", room: "roomVolume" };

function recallVolume(name: keyof Volumes): number {
  const stored = Number.parseFloat(recall(KEYS[name]) ?? "");
  return Number.isNaN(stored) ? FULL_VOLUMES[name] : clamp(stored, 0, 1);
}

export const recallVolumes = (): Volumes => ({ music: recallVolume("music"), room: recallVolume("room") });

export const rememberVolume = (name: keyof Volumes, volume: number) => remember(KEYS[name], String(volume));
