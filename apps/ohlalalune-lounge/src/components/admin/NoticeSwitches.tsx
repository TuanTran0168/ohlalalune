"use client";

import { house, type NoticeChannel, type NoticeSwitch } from "@/api/staff";
import { houseText } from "@/text/house";

import { useChange, useFresh } from "./useHouse";

const words = houseText.notices;
const REFRESH_EVERY = 10_000;

/** One switch for each kind of notice on each way to a guest. */
export function NoticeSwitches({ onSignedOut }: { onSignedOut(): void }) {
  const { answer, isUnavailable, refresh } = useFresh(house.listNoticeSwitches, REFRESH_EVERY, onSignedOut);
  const { change, isBusy, problem } = useChange(onSignedOut);
  const turn = (changed: NoticeSwitch) =>
    void change(async () => {
      await house.switchNotice(changed);
      await refresh();
    });
  const kinds = [...new Set(answer?.switches.map(({ kind }) => kind))];
  const isConnected: Record<NoticeChannel, boolean> = {
    site: true,
    mail: answer?.hasMailServer ?? false,
    push: answer?.isPushOn ?? false,
  };
  return (
    <section>
      {isUnavailable && <p role="alert">{houseText.unavailable}</p>}
      {problem && <p role="alert">{problem}</p>}
      <p className="lead">{words.intro}</p>
      {answer?.hasMailServer === false && <p>{words.noMailServer}</p>}
      {answer?.isPushOn === false && <p>{words.noPushKey}</p>}
      <ul className="switches">
        {kinds.map((kind) => (
          <li key={kind}>
            <div>
              <h3>{words.kinds[kind].title}</h3>
              <p className="quietWords">{words.kinds[kind].explanation}</p>
            </div>
            {answer?.switches
              .filter((shown) => shown.kind === kind)
              .map((shown) => (
                <label key={shown.channel}>
                  <input
                    type="checkbox"
                    role="switch"
                    checked={shown.isOn}
                    disabled={isBusy || !isConnected[shown.channel]}
                    onChange={(event) => turn({ ...shown, isOn: event.target.checked })}
                    aria-label={`${words.kinds[kind].title}: ${words.channels[shown.channel]}`}
                  />
                  {words.channels[shown.channel]}
                </label>
              ))}
          </li>
        ))}
      </ul>
    </section>
  );
}
