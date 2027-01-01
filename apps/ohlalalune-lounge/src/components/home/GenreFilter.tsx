import { nameOfGenre } from "@/text/format";
import { text } from "@/text/vi";

interface GenreFilterProps {
  genreKeys: string[];
  chosen: string | null;
  onChoose(genreKey: string | null): void;
}

export function GenreFilter({ chosen, genreKeys, onChoose }: GenreFilterProps) {
  if (genreKeys.length === 0) return null;
  return (
    <div className="genreFilter" role="group" aria-label={text.home.genres}>
      {[null, ...genreKeys].map((key) => (
        <button key={key ?? ""} type="button" aria-pressed={key === chosen} onClick={() => onChoose(key)}>
          {key === null ? text.home.everyGenre : nameOfGenre(key)}
        </button>
      ))}
    </div>
  );
}
