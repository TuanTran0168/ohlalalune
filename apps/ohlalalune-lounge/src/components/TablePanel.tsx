"use client";

import type { TableView } from "@ohlalalune/contracts";
import { useState } from "react";

import { director, type TablePosition } from "@/api/director";
import { explain } from "@/text/format";
import { text } from "@/text/vi";

import { recall, remember } from "./remembered";

const CHAIRS = [1, 2, 3, 4] as const;
const POSITIONS = Object.keys(text.table.positions) as TablePosition[];
export const inviteKey = (tableId: string) => `invite.${tableId}`;

interface TablePanelProps {
  showId: string;
  guestId: string | null;
  table: TableView | null;
  onTable(table: TableView | null): void;
  onBlock(guestId: string, displayName: string): void;
}

export function TablePanel({ guestId, onBlock, onTable, showId, table }: TablePanelProps) {
  const [problem, setProblem] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [isCopied, setIsCopied] = useState(false);

  const attempt = async (action: () => Promise<void>) => {
    setProblem(null);
    try {
      await action();
    } catch (error) {
      setProblem(explain(error));
    }
  };
  const open = (position: TablePosition) =>
    attempt(async () => {
      const opened = await director.openTable(showId, position);
      remember(inviteKey(opened.tableId), opened.inviteCode);
      onTable(opened as unknown as TableView);
    });
  const leave = (tableId: string) =>
    attempt(async () => {
      await director.leaveSeat(tableId);
      onTable(null);
    });
  const move = (tableId: string, chairNumber: number) =>
    attempt(async () => {
      const inviteCode = recall(inviteKey(tableId));
      if (inviteCode) onTable((await director.takeSeat(tableId, inviteCode, chairNumber)) as unknown as TableView);
    });
  const invite = async (inviteCode: string) => {
    const url = `${location.origin}/tables/${inviteCode}`;
    try {
      await navigator.clipboard.writeText(url);
      setIsCopied(true);
    } catch {
      setLink(url); // the browser keeps the clipboard to itself
    }
  };

  if (!table) {
    return (
      <>
        <p>{text.table.none}</p>
        <p>{text.table.where}</p>
        <div className="choices">
          {POSITIONS.map((position) => (
            <button key={position} type="button" onClick={() => void open(position)}>
              {text.table.positions[position]}
            </button>
          ))}
        </div>
        {problem && <p role="alert">{problem}</p>}
      </>
    );
  }

  const inviteCode = recall(inviteKey(table.tableId));
  return (
    <>
      <p>
        <strong>{text.table.number(table.tableNumber)}</strong>, {text.table.positions[table.position].toLowerCase()}
      </p>
      <ul className="chairs">
        {CHAIRS.map((chairNumber) => {
          const seat = table.seats.find((candidate) => candidate.chairNumber === chairNumber);
          if (!seat) {
            return (
              <li key={chairNumber}>
                <span>{text.table.emptyChair(chairNumber)}</span>
                {inviteCode && (
                  <button type="button" onClick={() => void move(table.tableId, chairNumber)}>
                    {text.table.moveHere}
                  </button>
                )}
              </li>
            );
          }
          const isYou = seat.guestId === guestId;
          return (
            <li key={chairNumber}>
              <strong>
                {seat.displayName} {isYou && <small>({text.table.you})</small>}
              </strong>
              {!isYou && (
                <button type="button" onClick={() => onBlock(seat.guestId, seat.displayName)}>
                  {text.table.block}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {problem && <p role="alert">{problem}</p>}
      <div className="choices">
        {inviteCode && (
          <button type="button" className="primary" onClick={() => void invite(inviteCode)}>
            {isCopied ? text.table.copied : text.table.invite}
          </button>
        )}
        <button type="button" onClick={() => void leave(table.tableId)}>
          {text.table.leave}
        </button>
      </div>
      {link && (
        <label className="field">
          {text.table.copyByHand}
          <input readOnly value={link} onFocus={(event) => event.target.select()} />
        </label>
      )}
    </>
  );
}
