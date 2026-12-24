import type { SendPart } from "@/live/uploadDesk";

/** A slow connection is fine, one on which nothing moves is not. */
const STILL_FOR_MILLISECONDS = 60_000;

/** `fetch` cannot tell how much of a body has been sent, an XMLHttpRequest can. */
export const sendPart: SendPart = (url, bytes, { onProgress, signal }) =>
  new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    const giveUp = () => request.abort();
    let patience = setTimeout(giveUp, STILL_FOR_MILLISECONDS);
    request.upload.addEventListener("progress", (event) => {
      clearTimeout(patience);
      patience = setTimeout(giveUp, STILL_FOR_MILLISECONDS);
      onProgress(event.loaded);
    });
    // Comes last, however the request ended.
    request.addEventListener("loadend", () => {
      clearTimeout(patience);
      signal.removeEventListener("abort", giveUp);
      if (request.status === 200) resolve();
      else reject(new Error(`the part was not accepted: ${request.status}`));
    });
    signal.addEventListener("abort", giveUp);
    request.open("PUT", url);
    request.send(bytes);
  });
