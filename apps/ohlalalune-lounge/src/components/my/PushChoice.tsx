"use client";

import { useEffect, useState } from "react";

import { director } from "@/api/director";
import { recallName } from "@/components/common/guestName";
import { type PushState, readPushState, readSubscription, subscribe, unsubscribe } from "@/live/pushes";
import { explain } from "@/text/format";
import { text } from "@/text/vi";

const words = text.pushes;

/** Notices on this very phone or computer, also while the lounge is closed. */
export function PushChoice() {
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [state, setState] = useState<PushState>("impossible");
  const [isBusy, setIsBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let isGone = false;
    const look = async () => {
      const { publicKey: key } = await director.readPushKey();
      if (!key) return;
      if ((await readPushState()) === "on") {
        // The house may have forgotten this browser, or have another key by now.
        const device = await readSubscription(key);
        if (device) await tell(device);
      }
      const found = await readPushState();
      if (isGone) return;
      setPublicKey(key);
      setState(found);
    };
    // Without an answer the rest of the page is still worth reading.
    look().catch(() => {});
    return () => {
      isGone = true;
    };
  }, []);

  const attempt = async (work: () => Promise<void>) => {
    setIsBusy(true);
    setProblem(null);
    try {
      await work();
    } catch (error) {
      setProblem(explain(error));
    }
    setState(await readPushState());
    setIsBusy(false);
  };
  const turnOn = (key: string) =>
    void attempt(async () => {
      const device = await subscribe(key);
      if (!device) return;
      try {
        await tell(device);
      } catch (error) {
        // Otherwise this page would say that it is on.
        await unsubscribe();
        throw error;
      }
    });
  const turnOff = () =>
    void attempt(async () => {
      const endpoint = await unsubscribe();
      if (endpoint) await director.removePushDevice(endpoint);
    });

  if (!publicKey || state === "impossible") return null;
  return (
    <section>
      <h2>{words.title}</h2>
      {problem && <p role="alert">{problem}</p>}
      {state === "home_screen" && (
        <>
          <p>{words.homeScreen}</p>
          <ol className="steps">
            {words.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </>
      )}
      {state === "blocked" && <p>{words.blocked}</p>}
      {state === "off" && (
        <>
          <p>{words.intro}</p>
          <div className="choices">
            <button type="button" className="primary" disabled={isBusy} onClick={() => turnOn(publicKey)}>
              {words.turnOn}
            </button>
          </div>
        </>
      )}
      {state === "on" && (
        <>
          <p role="status">{words.isOn}</p>
          <div className="choices">
            <button type="button" disabled={isBusy} onClick={turnOff}>
              {words.turnOff}
            </button>
          </div>
        </>
      )}
    </section>
  );
}

async function tell(device: Parameters<typeof director.putPushDevice>[0]): Promise<void> {
  // Also for somebody who was never here: there has to be someone to tell.
  await director.openGuestSession(recallName() || text.ticket.defaultName);
  await director.putPushDevice(device);
}
