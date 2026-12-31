const BODY = "M-2.4 4.6C-2.4 2.1-1.5 1.7-.5 1.35L-.42.6H.42L.5 1.35C1.5 1.7 2.4 2.1 2.4 4.6Z";
const HEADS = [
  "M-.86-.1A.86 1.05 0 1 1 .86-.1C.86.7.45 1 0 1S-.86.7-.86-.1Z",
  "M-.88-.05A.88 1.05 0 1 1 .88-.05C.88.75.45 1 0 1S-.88.75-.88-.05ZM-.42-1.35A.42.42 0 1 1 .42-1.35A.42.42 0 1 1-.42-1.35Z",
  "M-.96-.05A.96 1.12 0 1 1 .96-.05C1 .9 1.12 1.7 1.05 2.5H-1.05C-1.12 1.7-1 .9-.96-.05Z",
  "M-1-.05A1 1.1 0 1 1 1-.05C1.05.5 1.1.9.95 1.2H-.95C-1.1.9-1.05.5-1-.05Z",
];

export const PERSON_SHAPES = HEADS.length;

interface PersonShape {
  whole: Path2D;
  body: Path2D;
  hair: Path2D;
}

let shapes: PersonShape[] | null = null;

/** Somebody seen from behind; the head is about two units wide. */
export function personShape(hair: number): PersonShape {
  shapes ??= HEADS.map((head) => ({ whole: new Path2D(BODY + head), body: new Path2D(BODY), hair: new Path2D(head) }));
  const shape = shapes[hair % shapes.length];
  if (!shape) throw new Error("there is no such person");
  return shape;
}
