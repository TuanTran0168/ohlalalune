"use client";

import { type FormEvent, useCallback, useEffect, useState } from "react";

import { director, type Mailbox } from "@/api/director";
import { recallName } from "@/components/common/guestName";
import { useAttempt } from "@/components/common/useAttempt";
import { text } from "@/text/vi";

const words = text.mailbox;
const LONGEST_ADDRESS = 254;
const CODE_LENGTH = 6;

const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

/** Letters are for those who ask for them, and only to an address that is theirs. */
export function MailboxForm() {
  const [mailbox, setMailbox] = useState<Mailbox | null>(null);
  const [address, setAddress] = useState("");
  const [code, setCode] = useState("");
  const { attempt, isBusy, problem } = useAttempt();
  const refresh = useCallback(async () => {
    // Without an answer the rest of the page is still worth reading.
    await director.readMailbox().then(setMailbox, () => {});
  }, []);
  useEffect(() => {
    const first = setTimeout(refresh);
    return () => clearTimeout(first);
  }, [refresh]);

  const change = (work: () => Promise<unknown>) => void attempt(() => work().finally(refresh));
  const askForCode = (event: FormEvent) => {
    event.preventDefault();
    change(async () => {
      await director.openGuestSession(recallName() || text.ticket.defaultName);
      setCode("");
      await director.putMailbox(address.trim(), timeZone());
    });
  };
  const confirm = (event: FormEvent) => {
    event.preventDefault();
    change(() => director.confirmMailbox(code.trim()));
  };
  const remove = () => change(director.removeMailbox);

  if (!mailbox?.isOffered) return null;
  return (
    <section>
      <h2>{words.title}</h2>
      {problem && <p role="alert">{problem}</p>}
      {!mailbox.address && (
        <>
          <p>{words.intro}</p>
          <form className="voucher" onSubmit={askForCode}>
            <input
              type="email"
              value={address}
              onChange={(event) => setAddress(event.target.value)}
              maxLength={LONGEST_ADDRESS}
              placeholder={words.placeholder}
              aria-label={words.address}
              autoComplete="email"
              required
            />
            <button className="button" type="submit" disabled={isBusy}>
              {words.sendCode}
            </button>
          </form>
        </>
      )}
      {mailbox.address && !mailbox.isConfirmed && (
        <>
          <p>{words.codeSent(mailbox.address)}</p>
          <form className="voucher" onSubmit={confirm}>
            <input
              value={code}
              onChange={(event) => setCode(event.target.value)}
              maxLength={CODE_LENGTH}
              placeholder={words.codePlaceholder}
              aria-label={words.code}
              inputMode="numeric"
              autoComplete="one-time-code"
              required
            />
            <button className="button primary" type="submit" disabled={isBusy}>
              {words.confirm}
            </button>
          </form>
          <div className="choices">
            <button type="button" disabled={isBusy} onClick={remove}>
              {words.otherAddress}
            </button>
          </div>
        </>
      )}
      {mailbox.address && mailbox.isConfirmed && (
        <>
          <p role="status">{words.isOn(mailbox.address)}</p>
          <div className="choices">
            <button type="button" disabled={isBusy} onClick={remove}>
              {words.turnOff}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
