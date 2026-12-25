export interface Figure {
  name: string;
  value: string;
  note?: string | undefined;
}

/** Single numbers, which need no chart. */
export function Figures({ figures }: { figures: Figure[] }) {
  return (
    <dl className="figures">
      {figures.map(({ name, note, value }) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd>{value}</dd>
          {note && <dd className="quietWords">{note}</dd>}
        </div>
      ))}
    </dl>
  );
}
