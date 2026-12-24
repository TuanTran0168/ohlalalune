export function NumberField(props: {
  label: string;
  value: number;
  minimum?: number;
  maximum: number;
  onChange(value: number): void;
}) {
  return (
    <label className="field">
      {props.label}
      <input
        type="number"
        inputMode="numeric"
        min={props.minimum ?? 1}
        max={props.maximum}
        required
        value={props.value || ""}
        onChange={(event) => props.onChange(event.target.valueAsNumber || 0)}
      />
    </label>
  );
}
