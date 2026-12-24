import type { SaleTerms } from "@/api/staff";
import { houseText } from "@/text/house";

import { NumberField } from "./NumberField";

const MAXIMUM_POINTS = 10_000;
const MAXIMUM_CAPACITY = 100_000;
export const USUAL_TERMS: SaleTerms = { pricePoints: 50, capacity: 100, isOpen: true };

export function SaleFields({ onChange, terms }: { terms: SaleTerms; onChange(terms: SaleTerms): void }) {
  const words = houseText.shows;
  return (
    <>
      <NumberField
        label={words.price}
        maximum={MAXIMUM_POINTS}
        value={terms.pricePoints}
        onChange={(pricePoints) => onChange({ ...terms, pricePoints })}
      />
      <NumberField
        label={words.capacity}
        maximum={MAXIMUM_CAPACITY}
        value={terms.capacity}
        onChange={(capacity) => onChange({ ...terms, capacity })}
      />
    </>
  );
}
