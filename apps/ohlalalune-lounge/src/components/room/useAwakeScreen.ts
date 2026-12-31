import { useEffect, useState } from "react";

import { recall, remember } from "@/components/common/remembered";

const SLEEPS_KEY = "mayScreenSleep";

/**
 * A phone turns its screen off while somebody only listens, and takes the sound
 * of many players with it. Returns the guest's choice and how to change it.
 */
export function useAwakeScreen(isShowRunning: boolean): [boolean, (isAwake: boolean) => void] {
  const [isAwake, setIsAwake] = useState(() => recall(SLEEPS_KEY) !== "yes");
  const isWanted = isAwake && isShowRunning;

  useEffect(() => {
    if (!isWanted || !("wakeLock" in navigator)) return;
    let isOver = false;
    let lock: WakeLockSentinel | null = null;
    // The browser takes the lock back whenever the page is hidden.
    const hold = async () => {
      if (document.visibilityState !== "visible" || (lock && !lock.released)) return;
      // Refused when the battery is low, for example. The show goes on.
      const held = await navigator.wakeLock.request("screen").catch(() => null);
      if (isOver) void held?.release();
      else lock = held;
    };
    const holdAgain = () => void hold();
    holdAgain();
    document.addEventListener("visibilitychange", holdAgain);
    return () => {
      isOver = true;
      document.removeEventListener("visibilitychange", holdAgain);
      void lock?.release();
    };
  }, [isWanted]);

  const choose = (choice: boolean) => {
    remember(SLEEPS_KEY, choice ? "no" : "yes");
    setIsAwake(choice);
  };
  return [isAwake, choose];
}
