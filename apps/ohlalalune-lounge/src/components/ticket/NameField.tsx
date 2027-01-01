import { LONGEST_NAME } from "@/components/common/guestName";
import { text } from "@/text/vi";

export function NameField({ name, onChange }: { name: string; onChange(name: string): void }) {
  return (
    <label>
      {text.ticket.yourName}
      <input
        value={name}
        onChange={(event) => onChange(event.target.value)}
        maxLength={LONGEST_NAME}
        placeholder={text.ticket.defaultName}
        autoComplete="nickname"
      />
    </label>
  );
}
