"use client";

import { type ChangeEvent, type FormEvent, type ReactNode, useState } from "react";

import { house, type Recording } from "@/api/staff";
import { ConfirmButton } from "@/components/common/ConfirmButton";
import { useStore } from "@/components/common/useStore";
import type { UploadDesk } from "@/live/uploadDesk";
import { formatBytes, formatLength } from "@/text/format";
import { houseText } from "@/text/house";

import { useChange, useFresh } from "./useHouse";

const words = houseText.recordings;
/** Often enough to see a song become ready. */
const REFRESH_EVERY = 2_000;
const ACCEPTED_FILES = "audio/*,video/*";
const LONGEST_TITLE = 120;

const suggestTitle = (file: File | null) => file?.name.replace(/\.[^.]+$/, "").slice(0, LONGEST_TITLE) ?? "";

interface RecordingsProps {
  desk: UploadDesk;
  onSignedOut(): void;
}

export function Recordings({ desk, onSignedOut }: RecordingsProps) {
  const { answer, isUnavailable, refresh } = useFresh(house.listRecordings, REFRESH_EVERY, onSignedOut);
  return (
    <div className="desk">
      <section aria-label={words.archive}>
        {isUnavailable && <p role="alert">{houseText.unavailable}</p>}
        {answer?.recordings.length === 0 && <p className="empty">{words.none}</p>}
        {answer?.recordings.map((recording) => (
          <RecordingSlip
            key={recording.recordingId}
            recording={recording}
            desk={desk}
            onChanged={refresh}
            onSignedOut={onSignedOut}
          />
        ))}
      </section>
      {answer && (
        <UploadForm
          desk={desk}
          freeBytes={Math.min(answer.maximumBytes, answer.limitBytes - answer.usedBytes)}
          onChanged={refresh}
          onSignedOut={onSignedOut}
        >
          <p className="quietWords">
            {words.space(formatBytes(answer.usedBytes), formatBytes(answer.limitBytes))}
            <progress max={answer.limitBytes} value={answer.usedBytes} aria-label={words.spaceLabel} />
          </p>
        </UploadForm>
      )}
    </div>
  );
}

interface UploadFormProps extends RecordingsProps {
  /** The largest file there is room for. */
  freeBytes: number;
  children: ReactNode;
  onChanged(): Promise<void>;
}

function UploadForm({ children, desk, freeBytes, onChanged, onSignedOut }: UploadFormProps) {
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const { change, isBusy, problem } = useChange(onSignedOut);
  const isTooLarge = file !== null && file.size > freeBytes;
  const choose = (event: ChangeEvent<HTMLInputElement>) => {
    const chosen = event.target.files?.[0] ?? null;
    // What somebody typed stays, what was only suggested changes with the file.
    if (title === suggestTitle(file)) setTitle(suggestTitle(chosen));
    setFile(chosen);
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!file) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    void change(async () => {
      const { recordingId } = await house.beginRecording({
        title,
        artist: String(fields.get("artist")),
        rightsNote: String(fields.get("rightsNote")),
        hasRights: fields.get("hasRights") !== null,
        sizeBytes: file.size,
      });
      // The slip of the recording shows how it goes, also when it goes wrong.
      void desk.send(recordingId, file).then(onChanged);
      form.reset();
      setFile(null);
      setTitle("");
      await onChanged();
    });
  };
  return (
    <form className="slip" onSubmit={submit}>
      <h2>{words.upload}</h2>
      {children}
      <label className="field">
        {words.file}
        <input type="file" accept={ACCEPTED_FILES} required onChange={choose} />
      </label>
      {isTooLarge && <p role="alert">{words.tooLarge(formatBytes(freeBytes))}</p>}
      <label className="field">
        {words.title}
        <input required maxLength={LONGEST_TITLE} value={title} onChange={(event) => setTitle(event.target.value)} />
      </label>
      <label className="field">
        {words.artist}
        <input name="artist" required maxLength={120} />
      </label>
      <label className="field">
        {words.rightsNote}
        <input name="rightsNote" required maxLength={300} placeholder={words.rightsExample} />
      </label>
      <label className="check">
        <input name="hasRights" type="checkbox" required />
        {words.hasRights}
      </label>
      {problem && <p role="alert">{problem}</p>}
      <button className="button primary" type="submit" disabled={isBusy || isTooLarge}>
        {words.submit}
      </button>
    </form>
  );
}

interface RecordingSlipProps extends RecordingsProps {
  recording: Recording;
  onChanged(): Promise<void>;
}

function RecordingSlip({ desk, onChanged, onSignedOut, recording }: RecordingSlipProps) {
  const { change, isBusy, problem } = useChange(onSignedOut);
  const { failureReason, recordingId, status } = recording;
  const act = (work: () => Promise<unknown>) =>
    void change(async () => {
      await work();
      await onChanged();
    });
  return (
    <article className="slip" aria-label={recording.title}>
      <header>
        <h3>{recording.title}</h3>
        <p className="quietWords">
          {[
            recording.artist,
            recording.durationMilliseconds && formatLength(recording.durationMilliseconds),
            formatBytes(recording.sizeBytes),
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        <p className="slipState" data-state={status}>
          {words.states[status]}
        </p>
      </header>
      {status === "uploading" && <Sending recording={recording} desk={desk} onSent={onChanged} />}
      {status === "processing" && <p role="status">{words.processing}</p>}
      {failureReason && <p>{words.failures[failureReason]}</p>}
      {recording.playableUrl && <Preview url={recording.playableUrl} kind={recording.kind} title={recording.title} />}
      {problem && <p role="alert">{problem}</p>}
      <div className="choices">
        {recording.canRetry && (
          <button className="button" type="button" disabled={isBusy} onClick={() => act(() => house.retryRecording(recordingId))}>
            {words.retry}
          </button>
        )}
        {recording.isInUse ? (
          <p className="quietWords">{words.inUse}</p>
        ) : (
          <ConfirmButton
            className="button grave"
            question={words.confirmRemove}
            onConfirm={() =>
              act(async () => {
                await house.removeRecording(recordingId);
                desk.forget(recordingId);
              })
            }
          >
            {words.remove}
          </ConfirmButton>
        )}
      </div>
    </article>
  );
}

function Preview({ kind, title, url }: { url: string; kind: Recording["kind"]; title: string }) {
  if (kind === "video") return <video className="preview" src={url} controls preload="metadata" aria-label={title} />;
  return <audio className="preview" src={url} controls preload="none" aria-label={title} />;
}

interface SendingProps {
  recording: Recording;
  desk: UploadDesk;
  onSent(): Promise<void>;
}

function Sending({ desk, onSent, recording }: SendingProps) {
  const upload = useStore(desk.store).uploads[recording.recordingId];
  const [isWrongFile, setIsWrongFile] = useState(false);
  if (upload?.status === "sent") return <p role="status">{words.processing}</p>;
  if (upload?.status === "sending") {
    return (
      <label className="field">
        {words.sent(formatBytes(upload.sentBytes), formatBytes(upload.totalBytes))}
        <progress max={upload.totalBytes} value={upload.sentBytes} />
      </label>
    );
  }
  if (upload?.status === "stopped") {
    return (
      <div className="choices">
        <p role="alert">{words.stopped}</p>
        <button className="button" type="button" onClick={() => void desk.resume(recording.recordingId).then(onSent)}>
          {words.goOn}
        </button>
      </div>
    );
  }
  // Another page, or another day: the browser needs the file once more, and
  // the Director knows which parts of it are there.
  const resume = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setIsWrongFile(file.size !== recording.sizeBytes);
    if (file.size === recording.sizeBytes) void desk.send(recording.recordingId, file).then(onSent);
  };
  return (
    <label className="field">
      {words.resume}
      <input type="file" accept={ACCEPTED_FILES} onChange={resume} />
      {isWrongFile && <span role="alert">{words.wrongFile(formatBytes(recording.sizeBytes))}</span>}
    </label>
  );
}
