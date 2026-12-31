import { useStore } from "@/components/common/useStore";
import type { Volumes } from "@/playback/soundDesk";
import type { Room } from "@/stage/room/room";
import { text } from "@/text/vi";

import { rememberVolume } from "./rememberedVolumes";
import { SleepChoice } from "./SleepChoice";

const PERCENT = 100;
const STEP_PERCENT = 5;
const NAMES: readonly (keyof Volumes)[] = ["music", "room"];

interface SoundPanelProps {
  room: Room;
  isAwake: boolean;
  onAwake(isAwake: boolean): void;
}

/** Some come for the singer alone, others for the rain on the roof. */
export function SoundPanel({ isAwake, onAwake, room }: SoundPanelProps) {
  const { volumes } = useStore(room.view);
  const change = (name: keyof Volumes, volume: number) => {
    room.setVolumes({ ...volumes, [name]: volume });
    rememberVolume(name, volume);
  };
  return (
    <div className="sound">
      {NAMES.map((name) => {
        const percent = Math.round(volumes[name] * PERCENT);
        return (
          <div key={name} className="volume">
            <label htmlFor={`volume-${name}`}>{text.sound[name]}</label>
            <span aria-hidden="true">{percent}%</span>
            <input
              id={`volume-${name}`}
              type="range"
              min={0}
              max={PERCENT}
              step={STEP_PERCENT}
              value={percent}
              aria-valuetext={`${percent}%`}
              onChange={(event) => change(name, Number(event.target.value) / PERCENT)}
            />
            <small>{text.sound.contents[name]}</small>
          </div>
        );
      })}
      <SleepChoice room={room} />
      <label className="choice">
        <input type="checkbox" checked={isAwake} onChange={(event) => onAwake(event.target.checked)} />
        {text.sound.keepAwake}
      </label>
    </div>
  );
}
