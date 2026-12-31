import { useStore } from "@/components/common/useStore";
import { MILLISECONDS_PER_MINUTE, SLEEP_MINUTES } from "@/playback/sleepTimer";
import type { Room } from "@/stage/room/room";
import { formatTime } from "@/text/format";
import { text } from "@/text/vi";

import { rememberSleep } from "./rememberedSleep";

/** For whoever falls asleep to a room that never closes. */
export function SleepChoice({ room }: { room: Room }) {
  const { isAsleep, sleepsAtMilliseconds } = useStore(room.view);
  const words = text.sound.sleep;
  const choose = (atMilliseconds: number | null) => {
    room.sleepAt(atMilliseconds);
    rememberSleep(atMilliseconds);
  };
  return (
    <section className="sleep" aria-labelledby="sleep">
      <h3 id="sleep">{words.title}</h3>
      <p role="status">
        {isAsleep ? words.asleep : sleepsAtMilliseconds === null ? words.about : words.at(formatTime(sleepsAtMilliseconds))}
      </p>
      <div className="choices">
        {SLEEP_MINUTES.map((minutes) => (
          <button key={minutes} type="button" onClick={() => choose(Date.now() + minutes * MILLISECONDS_PER_MINUTE)}>
            {words.minutes(minutes)}
          </button>
        ))}
        {sleepsAtMilliseconds !== null && (
          <button type="button" onClick={() => choose(null)}>
            {words.cancel}
          </button>
        )}
      </div>
    </section>
  );
}
