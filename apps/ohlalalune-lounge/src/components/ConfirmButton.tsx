"use client";

import { type ReactNode, useEffect, useState } from "react";

const PATIENCE_MILLISECONDS = 5_000;

/** For what cannot be undone: the first press only asks. */
export function ConfirmButton(props: { question: string; onConfirm(): void; children: ReactNode; className?: string }) {
  const [isAsking, setIsAsking] = useState(false);
  useEffect(() => {
    if (!isAsking) return;
    const timer = setTimeout(() => setIsAsking(false), PATIENCE_MILLISECONDS);
    return () => clearTimeout(timer);
  }, [isAsking]);
  const press = () => {
    if (isAsking) props.onConfirm();
    setIsAsking(!isAsking);
  };
  return (
    <button type="button" className={props.className} onClick={press} aria-live="polite">
      {isAsking ? props.question : props.children}
    </button>
  );
}
