import type { Room, RoomView } from "@/stage/room/room";
import { text } from "@/text/vi";

/** What the guest can do when their player does not follow the show. It stays below the player. */
export function PlaybackHint({ room, view: { isFollowingShow, isWaitingForGuest, screen } }: { room: Room; view: RoomView }) {
  if (!screen) {
    return isWaitingForGuest || !isFollowingShow ? (
      <button type="button" className="primary startSound" onClick={() => room.returnToShow()}>
        {isWaitingForGuest ? text.room.startSound : text.room.returnToShow}
      </button>
    ) : null;
  }
  if (!isWaitingForGuest && isFollowingShow) return null;
  return (
    <div className="underScreen" style={{ top: screen.y + screen.height + 10, left: screen.x, width: screen.width }}>
      {isWaitingForGuest ? (
        <p role="status">{text.room.pressPlay}</p>
      ) : (
        <button type="button" className="primary" onClick={() => room.returnToShow()}>
          {text.room.returnToShow}
        </button>
      )}
    </div>
  );
}
