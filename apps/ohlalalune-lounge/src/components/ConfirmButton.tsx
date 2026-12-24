"use client";

import { type MouseEvent, type ReactNode, useEffect, useRef, useState } from "react";

const PATIENCE_MILLISECONDS = 5_000;
/** Too short to have read the question: that was a double click. */
const READING_MILLISECONDS = 500;

/** For what cannot be undone: the first press only asks. */
export function ConfirmButton(props: {
  question: string;
  onConfirm(): void;
  children: ReactNode;
  className?: string;
  isDisabled?: boolean;
}) {
  const [isAsking, setIsAsking] = useState(false);
  const askedAt = useRef(0);
  useEffect(() => {
    if (!isAsking) return;
    const timer = setTimeout(() => setIsAsking(false), PATIENCE_MILLISECONDS);
    return () => clearTimeout(timer);
  }, [isAsking]);
  const press = (event: MouseEvent) => {
    if (!isAsking) {
      askedAt.current = event.timeStamp;
      setIsAsking(true);
      return;
    }
    if (event.timeStamp - askedAt.current < READING_MILLISECONDS) return;
    setIsAsking(false);
    props.onConfirm();
  };
  return (
    <button type="button" className={props.className} disabled={props.isDisabled} onClick={press} aria-live="polite">
      {isAsking ? props.question : props.children}
    </button>
  );
}
