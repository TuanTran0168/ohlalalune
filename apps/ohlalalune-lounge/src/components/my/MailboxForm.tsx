"use client";

import { type FormEvent, useCallback, useEffect, useState } from "react";

import { director, type Mailbox } from "@/api/director";
import { recallName } from "@/components/common/guestName";
import { explain } from "@/text/format";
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
  const [isBusy, setIsBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const refresh = useCallback(async () => {
    // Without an answer the rest of the page is still worth reading.
    await director.readMailbox().then(setMailbox, () => {});
  }, []);
  useEffect(() => {
    const first = setTimeout(refresh);
    return () => clearTimeout(first);
  }, [refresh]);

  const attempt = async (work: () => Promise<unknown>) => {
    setIsBusy(true);
    setProblem(null);
    try {
      await work();
    } catch (error) {
      setProblem(explain(error));
    }
    await refresh();
    setIsBusy(false);
  };
  const askForCode = (event: FormEvent) => {
    event.preventDefault();
    void attempt(async () => {
      await director.openGuestSession(recallName() || text.ticket.defaultName);
      setCode("");
      await director.putMailbox(address.trim(), timeZone());
    });
  };
  const confirm = (event: FormEvent) => {
    event.preventDefault();
    void attempt(() => director.confirmMailbox(code.trim()));
  };
  const remove = () => void attempt(director.removeMailbox);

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
