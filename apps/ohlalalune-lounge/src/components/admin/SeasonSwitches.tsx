"use client";

import { house, type SeasonSwitch } from "@/api/staff";
import { PlacePoster } from "@/components/common/PlacePoster";
import type { SceneryKey } from "@/stage/sceneries/names";
import { USUAL_THEME } from "@/stage/themes/names";
import { formatDate } from "@/text/format";
import { houseText } from "@/text/house";

import { HOUSE_ACCENT } from "./PlacePicture";
import { useChange, useFresh } from "./useHouse";

const words = houseText.seasons;
const REFRESH_EVERY = 10_000;
const ONE_MILLISECOND = 1;
/** Each season is tried on in a place where it can be seen well. */
const SHOWN_IN: Record<SeasonSwitch["seasonKey"], SceneryKey> = {
  christmas: "pine_hill",
  tet: "lantern_porch",
  mid_autumn: "moonlit_wharf",
  valentine: "sunset_terrace",
  womens_day: "cloud_garden",
  summer: "beach_evening",
  halloween: "jazz_cellar",
  daisies: "lantern_porch",
};

/** One switch for each season, with a picture, so that nobody has to wait for the day. */
export function SeasonSwitches({ onSignedOut }: { onSignedOut(): void }) {
  const { answer, isUnavailable, refresh } = useFresh(house.listSeasonSwitches, REFRESH_EVERY, onSignedOut);
  const { change, isBusy, problem } = useChange(onSignedOut);
  const turn = (seasonKey: SeasonSwitch["seasonKey"], isOn: boolean) =>
    void change(async () => {
      await house.switchSeason({ seasonKey, isOn });
      await refresh();
    });
  return (
    <section>
      {isUnavailable && <p role="alert">{houseText.unavailable}</p>}
      {problem && <p role="alert">{problem}</p>}
      <p className="lead">{words.intro}</p>
      <div className="seasons">
        {answer?.switches.map(({ endsAtMilliseconds, isOn, seasonKey, startsAtMilliseconds }) => (
          <article className="slip seasonSlip" key={seasonKey}>
            <PlacePoster
              sceneryKey={SHOWN_IN[seasonKey]}
              accentColor={HOUSE_ACCENT}
              seasonKey={seasonKey}
              themeKey={USUAL_THEME}
            />
            <div className="fieldStack">
              <h3>{words.names[seasonKey]}</h3>
              <p>{words.lasts(formatDate(startsAtMilliseconds), formatDate(endsAtMilliseconds - ONE_MILLISECOND))}</p>
              <label className="seasonSwitch">
                <input
                  type="checkbox"
                  role="switch"
                  checked={isOn}
                  disabled={isBusy}
                  onChange={(event) => turn(seasonKey, event.target.checked)}
                  aria-label={words.switchFor(words.names[seasonKey])}
                />
                {words.decorate}
              </label>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
