"use client";

import { useState } from "react";

import { house, type Wardrobe } from "@/api/staff";
import { ownThemeAt, wornAt } from "@/live/themeCalendar";
import { nameOfScenery, SCENERY_KEYS, type SceneryKey } from "@/stage/sceneries/names";
import { isKnownTheme, type ThemeKey, USUAL_THEME } from "@/stage/themes/names";
import { formatTime } from "@/text/format";
import { houseText } from "@/text/house";

import { PlacePicture } from "./PlacePicture";
import { useChange, useFresh } from "./useHouse";

const words = houseText.themes;
const REFRESH_EVERY = 10_000;
/** Every theme is shown in the same place, so that only the theme differs. */
const SHOWN_IN: SceneryKey = "jazz_cellar";
const FOLLOWS_HOUSE = "";

/** What the house is drawn with, and which rooms look different. */
export function Themes({ onSignedOut }: { onSignedOut(): void }) {
  const { answer, isUnavailable, refresh } = useFresh(house.readWardrobe, REFRESH_EVERY, onSignedOut);
  const { change, isBusy, problem } = useChange(onSignedOut);
  const [triedOn, setTriedOn] = useState<ThemeKey | null>(null);
  const act = (action: () => Promise<unknown>) =>
    void change(async () => {
      await action();
      await refresh();
    });
  const choose = (chosen: Parameters<typeof house.chooseTheme>[0]) => act(() => house.chooseTheme(chosen));
  return (
    <section>
      {isUnavailable && <p role="alert">{houseText.unavailable}</p>}
      {problem && <p role="alert">{problem}</p>}
      <p className="lead">{words.intro}</p>
      {triedOn && <TryOn themeKey={triedOn} onClose={() => setTriedOn(null)} />}
      <div className="themes">
        {answer?.switches.map(({ isOn, themeKey }) =>
          // A theme that this page is too old to draw cannot be shown either.
          isKnownTheme(themeKey) ? (
            <ThemeSlip
              key={themeKey}
              themeKey={themeKey}
              isOn={isOn}
              isBusy={isBusy}
              {...standing(answer, themeKey)}
              onChoose={() => choose({ themeKey })}
              onSwitch={(turnedOn) => act(() => house.switchTheme({ themeKey, isOn: turnedOn }))}
              onTryOn={() => setTriedOn(themeKey)}
            />
          ) : null,
        )}
      </div>
      {answer && <RoomThemes wardrobe={answer} isBusy={isBusy} onChoose={choose} onSignedOut={onSignedOut} />}
    </section>
  );
}

interface Standing {
  isWorn: boolean;
  /** When the whole house changes to it, if that is still to come. */
  comesAtMilliseconds: number | undefined;
}

function standing({ changes, serverTimeMilliseconds }: Wardrobe, themeKey: ThemeKey): Standing {
  const next = changes.findLast(({ showId }) => showId === undefined);
  const isToCome = next !== undefined && next.startsAtMilliseconds > serverTimeMilliseconds && next.themeKey === themeKey;
  return {
    isWorn: (wornAt(changes, null, serverTimeMilliseconds) ?? USUAL_THEME) === themeKey,
    comesAtMilliseconds: isToCome ? next.startsAtMilliseconds : undefined,
  };
}

interface ThemeSlipProps extends Standing {
  themeKey: ThemeKey;
  isOn: boolean;
  isBusy: boolean;
  onChoose(): void;
  onSwitch(isOn: boolean): void;
  onTryOn(): void;
}

function ThemeSlip({ comesAtMilliseconds, isBusy, isOn, isWorn, onChoose, onSwitch, onTryOn, themeKey }: ThemeSlipProps) {
  const { about, name } = words.kinds[themeKey];
  const isComing = comesAtMilliseconds !== undefined;
  return (
    <article className="slip themeSlip" aria-label={name} data-is-worn={isWorn}>
      <PlacePicture sceneryKey={SHOWN_IN} themeKey={themeKey} />
      <header>
        <h3>{name}</h3>
        {(isWorn || isComing) && (
          <p className="slipState" data-state={isWorn ? "open" : "processing"}>
            {isComing ? words.comes(formatTime(comesAtMilliseconds)) : words.worn}
          </p>
        )}
      </header>
      <p>{about}</p>
      <div className="choices">
        {!isWorn && !isComing && (
          <button
            className="button primary"
            type="button"
            disabled={isBusy || !isOn}
            aria-label={words.chooseOne(name)}
            onClick={onChoose}
          >
            {words.choose}
          </button>
        )}
        <button className="button" type="button" aria-label={words.tryOnOne(name)} onClick={onTryOn}>
          {words.tryOn}
        </button>
      </div>
      {themeKey !== USUAL_THEME && (
        <label className="seasonSwitch">
          <input
            type="checkbox"
            role="switch"
            checked={isOn}
            disabled={isBusy}
            aria-label={words.switchFor(name)}
            onChange={(event) => onSwitch(event.target.checked)}
          />
          {words.isOffered}
        </label>
      )}
    </article>
  );
}

/** One large picture, in any place, and nobody else sees it. */
function TryOn({ onClose, themeKey }: { themeKey: ThemeKey; onClose(): void }) {
  const [sceneryKey, setSceneryKey] = useState<SceneryKey>(SHOWN_IN);
  const { name } = words.kinds[themeKey];
  return (
    <section
      className="slip tryOn"
      aria-label={words.tryOnOne(name)}
      ref={(element) => element?.scrollIntoView({ block: "nearest" })}
    >
      <PlacePicture sceneryKey={sceneryKey} themeKey={themeKey} />
      <div className="tryOnFoot">
        <label className="field">
          {words.tryOnIn(name)}
          <select value={sceneryKey} onChange={(event) => setSceneryKey(event.target.value as SceneryKey)}>
            {SCENERY_KEYS.map((key) => (
              <option key={key} value={key}>
                {nameOfScenery(key)}
              </option>
            ))}
          </select>
        </label>
        <button className="button" type="button" onClick={onClose}>
          {words.closeTryOn}
        </button>
      </div>
    </section>
  );
}

interface RoomThemesProps {
  wardrobe: Wardrobe;
  isBusy: boolean;
  onChoose(chosen: { showId: string; themeKey?: string }): void;
  onSignedOut(): void;
}

function RoomThemes({ isBusy, onChoose, onSignedOut, wardrobe: { changes, switches } }: RoomThemesProps) {
  const rooms = useFresh(house.listRooms, REFRESH_EVERY, onSignedOut).answer?.rooms ?? [];
  if (rooms.length === 0) return null;
  // What was chosen last, also when it has not begun.
  const chosenFor = (showId: string) => ownThemeAt(changes, showId, Number.POSITIVE_INFINITY) ?? FOLLOWS_HOUSE;
  const offered = switches.filter(({ isOn, themeKey }) => isOn && isKnownTheme(themeKey));
  return (
    <section className="slip roomThemes" aria-labelledby="roomThemes">
      <h2 id="roomThemes">{words.perRoom}</h2>
      <p className="quietWords">{words.perRoomHint}</p>
      {rooms.map(({ showId, title }) => (
        <label className="field" key={showId}>
          {title}
          <select
            value={chosenFor(showId)}
            disabled={isBusy}
            onChange={({ target: { value } }) => onChoose(value === FOLLOWS_HOUSE ? { showId } : { showId, themeKey: value })}
          >
            <option value={FOLLOWS_HOUSE}>{words.followsHouse}</option>
            {offered.map(({ themeKey }) => (
              <option key={themeKey} value={themeKey}>
                {isKnownTheme(themeKey) ? words.kinds[themeKey].name : themeKey}
              </option>
            ))}
          </select>
        </label>
      ))}
    </section>
  );
}
