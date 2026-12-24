import type { SaleTerms } from "@/api/staff";
import { houseText } from "@/text/house";

import { NumberField } from "./NumberField";

const MAXIMUM_POINTS = 10_000;
const MAXIMUM_CAPACITY = 100_000;
/** The Director refuses anything outside; gateways take no smaller amounts. */
const MINIMUM_VND = 20_000;
const MAXIMUM_VND = 10_000_000;
const USUAL_VND = 100_000;
export const USUAL_TERMS: SaleTerms = { pricePoints: 50, capacity: 100, isOpen: true };

interface SaleFieldsProps {
  terms: SaleTerms;
  acceptsCards: boolean;
  onChange(terms: SaleTerms): void;
}

export function SaleFields({ acceptsCards, onChange, terms }: SaleFieldsProps) {
  const words = houseText.shows;
  const { priceVnd, ...onlyPoints } = terms;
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
      {acceptsCards && (
        <label className="check">
          <input
            type="checkbox"
            checked={priceVnd !== undefined}
            onChange={(event) => onChange(event.target.checked ? { ...terms, priceVnd: USUAL_VND } : onlyPoints)}
          />
          {words.takesCards}
        </label>
      )}
      {acceptsCards && priceVnd !== undefined && (
        <NumberField
          label={words.priceVnd}
          minimum={MINIMUM_VND}
          maximum={MAXIMUM_VND}
          value={priceVnd}
          onChange={(changed) => onChange({ ...terms, priceVnd: changed })}
        />
      )}
    </>
  );
}
