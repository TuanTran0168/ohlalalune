"use client";

import { type CueSegment, GESTURES } from "@ohlalalune/contracts";

import type { GestureKey } from "@/live/visit";
import { text } from "@/text/vi";

import { Icon, type IconName } from "./Icon";

export type PanelName = keyof typeof text.room.panels;

interface ActionBarProps {
  segmentKind: CueSegment["kind"];
  hasTable: boolean;
  panels: readonly PanelName[];
  openPanel: PanelName | null;
  lit: { isPhoneLit: boolean; isSwaying: boolean };
  onGesture(key: GestureKey): void;
  onSip(): void;
  onPanel(name: PanelName): void;
}

/** What can be done now comes from the contracts, not from this component. */
function gesturesDuring(kind: CueSegment["kind"], hasTable: boolean): GestureKey[] {
  return GESTURES.filter((gesture) => {
    const isOnlyForTable = gesture.aggregations.every((aggregation) => aggregation === "table");
    return gesture.availableIn.includes(kind) && (hasTable || !isOnlyForTable);
  }).map((gesture) => gesture.key as GestureKey);
}

export function ActionBar({ hasTable, lit, onGesture, onPanel, onSip, openPanel, panels, segmentKind }: ActionBarProps) {
  const pressed: Partial<Record<GestureKey, boolean>> = { phone_light: lit.isPhoneLit, sway: lit.isSwaying };
  return (
    <div className="actions">
      <div className="actionRow">
        {gesturesDuring(segmentKind, hasTable).map((key) => (
          <Action key={key} icon={key} label={text.gestures[key]} isPressed={pressed[key]} onPress={() => onGesture(key)} />
        ))}
        <Action icon="sip" label={text.room.sip} onPress={onSip} />
        {panels.map((name) => (
          <Action
            key={name}
            icon={name}
            label={text.room.panels[name]}
            isPressed={openPanel === name}
            onPress={() => onPanel(name)}
          />
        ))}
      </div>
    </div>
  );
}

function Action({ icon, isPressed, label, onPress }: { icon: IconName; label: string; isPressed?: boolean; onPress(): void }) {
  return (
    <button type="button" className="action" aria-pressed={isPressed} onClick={onPress}>
      <Icon name={icon} />
      {label}
    </button>
  );
}
