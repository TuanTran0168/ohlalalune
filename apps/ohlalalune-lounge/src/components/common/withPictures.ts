type Pictures = typeof import("@/stage/pictures");

/**
 * Draws as soon as the code for it is here. That is a third of the front page, and
 * nobody should wait for it before they can press a button. The returned function
 * takes the picture away again.
 */
export function withPictures(draw: (pictures: Pictures) => (() => void) | null): () => void {
  let isGone = false;
  let clear: (() => void) | null = null;
  import("@/stage/pictures").then(
    (pictures) => {
      if (!isGone) clear = draw(pictures);
    },
    () => {}, // the page says everything in words too
  );
  return () => {
    isGone = true;
    clear?.();
  };
}
