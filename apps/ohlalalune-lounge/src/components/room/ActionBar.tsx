"use client";

import { type CueSegment, GESTURES } from "@ohlalalune/contracts";
import { Fragment } from "react";

import type { GestureKey } from "@/live/evening";
import { text } from "@/text/vi";

import { Icon, type IconName } from "@/components/common/Icon";
import { NewsCount } from "@/components/common/NewsCount";

export type PanelName = keyof typeof text.room.panels;

interface ActionBarProps {
  segmentKind: CueSegment["kind"];
  hasTable: boolean;
  /** One more song was prepared, and the room may ask for it. */
  isEncorePossible: boolean;
  panels: readonly PanelName[];
  openPanel: PanelName | null;
  unreadCount: number;
  lit: { isPhoneLit: boolean; isSwaying: boolean; isAskingForEncore: boolean };
  /** Missing while nobody sings. */
  song: { isLiked: boolean; onLike(): void } | null;
  /** Missing in a room that plays no video. */
  singerView: { isOn: boolean; onTurn(): void } | null;
  onGesture(key: GestureKey): void;
  onSip(): void;
  onPanel(name: PanelName): void;
}

/**
 * What can be done now comes from the contracts, not from this component. The
 * encore is first: there are seconds to ask for it, and a phone shows five buttons.
 */
function gesturesDuring({ hasTable, isEncorePossible, segmentKind }: ActionBarProps): GestureKey[] {
  return GESTURES.filter((gesture) => {
    const isOnlyForTable = gesture.aggregations.every((aggregation) => aggregation === "table");
    return (
      gesture.availableIn.includes(segmentKind) && (hasTable || !isOnlyForTable) && (isEncorePossible || gesture.key !== "encore")
    );
  })
    .map((gesture) => gesture.key as GestureKey)
    .sort((one, other) => Number(other === "encore") - Number(one === "encore"));
}

export function ActionBar(props: ActionBarProps) {
  const { lit, onGesture, onPanel, onSip, openPanel, panels, singerView, song, unreadCount } = props;
  const pressed: Partial<Record<GestureKey, boolean>> = {
    phone_light: lit.isPhoneLit,
    sway: lit.isSwaying,
    encore: lit.isAskingForEncore,
  };
  return (
    <div className="actions">
      <div className="actionRow">
        <div className="actionGroup">
          {gesturesDuring(props).map((key) => (
            <Fragment key={key}>
              <Action icon={key} label={text.gestures[key]} isPressed={pressed[key]} onPress={() => onGesture(key)} />
              {/* After the clapping, which must not move under a finger when a song begins. */}
              {key === "clap" && song && (
                <Action
                  icon="favourite"
                  label={song.isLiked ? text.favourites.liked : text.favourites.like}
                  isPressed={song.isLiked}
                  onPress={song.onLike}
                />
              )}
            </Fragment>
          ))}
          <Action icon="sip" label={text.room.sip} onPress={onSip} />
        </div>
        <div className="actionGroup">
          {/* It names what a press brings: a lit "singer" would take the singer away. */}
          {singerView && (
            <Action
              icon={singerView.isOn ? "video" : "singer"}
              label={singerView.isOn ? text.room.videoView : text.room.singerView}
              onPress={singerView.onTurn}
            />
          )}
          {panels.map((name) => (
            <Action
              key={name}
              icon={name}
              label={text.room.shortPanels[name] ?? text.room.panels[name]}
              isPressed={openPanel === name}
              newsCount={name === "chat" ? unreadCount : 0}
              onPress={() => onPanel(name)}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

interface ActionProps {
  icon: IconName;
  label: string;
  isPressed?: boolean;
  newsCount?: number;
  onPress(): void;
}

function Action({ icon, isPressed, label, newsCount = 0, onPress }: ActionProps) {
  return (
    <button
      type="button"
      className="action"
      aria-pressed={isPressed}
      aria-label={newsCount > 0 ? `${label}, ${text.chat.unread(newsCount)}` : undefined}
      onClick={onPress}
    >
      <Icon name={icon} />
      {label}
      <NewsCount count={newsCount} />
    </button>
  );
}
