// Resolves the virtual try-on category for a product. Categories created
// before the `tryOnCategory` feature default to NOT_SUPPORTED, which made every
// product show as "not supported". When the stored value is NOT_SUPPORTED (or
// missing) we fall back to a conservative name-based inference so the try-on
// page keeps working; an explicit admin value always wins.

export type TryOnCategoryValue =
  | "UPPER_BODY"
  | "LOWER_BODY"
  | "DRESSES"
  | "SHOES"
  | "ACCESSORIES"
  | "NOT_SUPPORTED";

const normalize = (value: string) =>
  ` ${value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()} `;

const unaccentedFirstMatch = (text: string): TryOnCategoryValue => {
  const haystack = normalize(text);
  const has = (...terms: string[]) =>
    terms.some((term) => haystack.includes(` ${term} `));

  if (has("do lot", "noi y", "do boi", "nuoc hoa", "vo", "tat")) {
    return "NOT_SUPPORTED";
  }
  if (has("chan vay")) return "LOWER_BODY";
  if (has("do bo", "set do", "do ngu")) return "DRESSES";
  if (has("vay", "dam")) return "DRESSES";
  if (has("quan")) return "LOWER_BODY";
  if (has("ao")) return "UPPER_BODY";
  if (has("giay", "dep", "sandal", "bot")) return "SHOES";
  if (
    has(
      "non",
      "mu",
      "phu kien",
      "tui",
      "balo",
      "khan",
      "kinh",
      "that lung",
      "du",
      "bao tay",
      "gang tay",
    )
  ) {
    return "ACCESSORIES";
  }
  return "NOT_SUPPORTED";
};

export const resolveTryOnCategory = (
  stored: TryOnCategoryValue | null | undefined,
  categoryName: string | null | undefined,
): TryOnCategoryValue => {
  if (stored && stored !== "NOT_SUPPORTED") return stored;
  if (!categoryName) return "NOT_SUPPORTED";
  return unaccentedFirstMatch(categoryName);
};
