"use client";

import { STAGE_LOOKS } from "@ohlalalune/contracts";
import { useState } from "react";

import { nameOfScenery, type SceneryKey } from "@/stage/sceneries/names";
import { isWeatherIn, type StageLook } from "@/stage/stageLook";
import { houseText } from "@/text/house";

import { PlacePicture } from "./PlacePicture";

const words = houseText.stageLook;

/** The part of a draft that says it. Nothing when the house decides everything. */
export const lookIn = (look: StageLook): { look?: StageLook } => (Object.keys(look).length > 0 ? { look } : {});

interface StageLookFieldsProps {
  look: StageLook;
  /** The places that this evening or room visits. */
  sceneryKeys: SceneryKey[];
  onChange(look: StageLook): void;
}

/** Who plays, what the singer wears and the weather, next to a picture of the result. */
export function StageLookFields({ look, onChange, sceneryKeys }: StageLookFieldsProps) {
  const [visited, setVisited] = useState<SceneryKey>();
  const shown = visited && sceneryKeys.includes(visited) ? visited : sceneryKeys[0];
  // What was chosen stays in the list, also after its only place was taken out.
  const weathers = STAGE_LOOKS.weathers.filter(
    ({ key }) => key === look.weatherKind || sceneryKeys.some((sceneryKey) => isWeatherIn(key, sceneryKey)),
  );
  const isWeatherHidden = shown && look.weatherKind && !isWeatherIn(look.weatherKind, shown);
  const field = (
    label: string,
    name: keyof StageLook,
    options: { key: string; name: string }[],
    usual: string = words.byHouse,
  ) => (
    <label className="field">
      {label}
      <select
        value={look[name] ?? ""}
        onChange={(event) => {
          const others = Object.entries(look).filter(([key]) => key !== name);
          const chosen = event.target.value ? [[name, event.target.value]] : [];
          const changed: StageLook = Object.fromEntries([...others, ...chosen]);
          onChange(changed);
        }}
      >
        <option value="">{usual}</option>
        {options.map((option) => (
          <option key={option.key} value={option.key}>
            {option.name}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <section className="stageLook" aria-labelledby="stageLook">
      <h3 id="stageLook">{words.title}</h3>
      <div className="stageLookBody">
        {shown && (
          <figure>
            <PlacePicture sceneryKey={shown} look={look} />
            <figcaption>
              {sceneryKeys.length > 1 ? (
                <select
                  aria-label={words.seenIn}
                  value={shown}
                  onChange={(event) => setVisited(event.target.value as SceneryKey)}
                >
                  {sceneryKeys.map((key) => (
                    <option key={key} value={key}>
                      {nameOfScenery(key)}
                    </option>
                  ))}
                </select>
              ) : (
                nameOfScenery(shown)
              )}
            </figcaption>
          </figure>
        )}
        <div className="fields">
          {field(words.band, "bandKey", STAGE_LOOKS.bands)}
          {field(words.costume, "costumeKey", STAGE_LOOKS.costumes, words.bySong)}
          {field(words.weather, "weatherKind", weathers)}
          {field(words.flower, "flowerKey", STAGE_LOOKS.flowers)}
          <p className="quietWords">{isWeatherHidden ? words.noSky : words.hint}</p>
        </div>
      </div>
    </section>
  );
}
