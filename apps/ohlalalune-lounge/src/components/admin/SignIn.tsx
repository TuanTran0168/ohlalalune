"use client";

import { type FormEvent, useState } from "react";

import { house, type StaffMember } from "@/api/staff";
import { houseText } from "@/text/house";

import { PlacePicture } from "./PlacePicture";
import { explainToStaff } from "./useHouse";

const words = houseText.signIn;

export function SignIn({ onSignedIn }: { onSignedIn(member: StaffMember): void }) {
  const [isBusy, setIsBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    // Read from the form, so the password is never kept in the state of the page.
    const fields = new FormData(event.currentTarget);
    setIsBusy(true);
    setProblem(null);
    try {
      onSignedIn(await house.signIn(String(fields.get("username")), String(fields.get("password"))));
    } catch (error) {
      setProblem(explainToStaff(error));
      setIsBusy(false);
    }
  };
  return (
    <div className="signIn">
      <PlacePicture sceneryKey="velvet_room" />
      <form className="fieldStack" onSubmit={(event) => void submit(event)}>
        <h1 className="withLogo">{houseText.title}</h1>
        <p className="quietWords">{words.welcome}</p>
        <label className="field">
          {words.username}
          <input name="username" autoComplete="username" autoCapitalize="none" required />
        </label>
        <label className="field">
          {words.password}
          <input name="password" type="password" autoComplete="current-password" required />
        </label>
        {problem && <p role="alert">{problem}</p>}
        <button className="button primary" type="submit" disabled={isBusy}>
          {words.submit}
        </button>
        <p className="quietWords">{words.hint}</p>
      </form>
    </div>
  );
}
