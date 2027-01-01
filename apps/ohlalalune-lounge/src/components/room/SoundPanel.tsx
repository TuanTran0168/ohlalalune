import type { StageContent } from "@ohlalalune/contracts";

import { useStore } from "@/components/common/useStore";
import type { Volumes } from "@/playback/soundDesk";
import type { Room } from "@/stage/room/room";
import { text } from "@/text/vi";

import { rememberVideoChoice } from "./rememberedVideoChoices";
import { rememberVolume } from "./rememberedVolumes";
import { SleepChoice } from "./SleepChoice";

const PERCENT = 100;
const STEP_PERCENT = 5;
const NAMES: readonly (keyof Volumes)[] = ["music", "room"];

interface SoundPanelProps {
  room: Room;
  isAwake: boolean;
  onAwake(isAwake: boolean): void;
  /** A player of another place, with buttons of its own that come up under a mouse. */
  hasPlayer: boolean;
}

/** These songs are played by the place they come from, whichever it is. */
const KINDS_WITH_PLAYER = new Set(["youtube", "embedded"]);

export const needsPlayer = (content: StageContent | null): boolean =>
  Object.values(content?.performances ?? {}).some(({ source }) => KINDS_WITH_PLAYER.has(source.kind));

/** Some come for the singer alone, others for the rain on the roof. */
export function SoundPanel({ hasPlayer, isAwake, onAwake, room }: SoundPanelProps) {
  const { hasCaptions, isVideoPressable, volumes } = useStore(room.view);
  const change = (name: keyof Volumes, volume: number) => {
    room.setVolumes({ ...volumes, [name]: volume });
    rememberVolume(name, volume);
  };
  const turnVideoButtons = (isOn: boolean) => {
    room.setVideoPressable(isOn);
    rememberVideoChoice("buttons", isOn);
  };
  const turnCaptions = (isOn: boolean) => {
    room.setCaptions(isOn);
    rememberVideoChoice("captions", isOn);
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
      {hasPlayer && (
        <>
          <label className="choice">
            <input type="checkbox" checked={hasCaptions} onChange={(event) => turnCaptions(event.target.checked)} />
            {text.sound.captions}
          </label>
          <label className="choice">
            <input type="checkbox" checked={isVideoPressable} onChange={(event) => turnVideoButtons(event.target.checked)} />
            {text.sound.videoButtons}
          </label>
        </>
      )}
    </div>
  );
}
