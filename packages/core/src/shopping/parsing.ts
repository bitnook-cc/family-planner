export interface SharedShoppingLine {
  title: string;
  quantity: number | null;
  unit: string | null;
  note: string | null;
}

const unitWords = [
  "g", "gm", "gms", "gram", "grams", "kg", "kgs", "kilo", "kilos", "kilogram", "kilograms", "mg",
  "ml", "mls", "l", "lt", "ltr", "litre", "litres", "liter", "liters", "cl", "dl",
  "oz", "lb", "lbs", "pound", "pounds",
  "cup", "cups", "tbsp", "tbs", "tablespoon", "tablespoons", "tsp", "teaspoon", "teaspoons",
  "pack", "packs", "packet", "packets", "pkt", "pkts", "tin", "tins", "can", "cans", "bottle", "bottles",
  "jar", "jars", "bag", "bags", "box", "boxes", "bunch", "bunches", "dozen", "loaf", "loaves",
  "clove", "cloves", "slice", "slices", "pinch", "punnet", "punnets", "head", "heads", "sprig", "sprigs",
  "stick", "sticks", "carton", "cartons", "tub", "tubs", "roll", "rolls",
];
const unitPattern = unitWords.join("|");

const fractions: Record<string, number> = { "½": 0.5, "⅓": 1 / 3, "⅔": 2 / 3, "¼": 0.25, "¾": 0.75, "⅛": 0.125 };

function parseNumber(value: string): number | null {
  const trimmed = value.trim();
  const unicode = /^(\d+)?\s*([½⅓⅔¼¾⅛])$/.exec(trimmed);
  if (unicode) return Number(unicode[1] ?? 0) + fractions[unicode[2]];
  const mixed = /^(\d+)\s+(\d+)\/(\d+)$/.exec(trimmed);
  if (mixed) return Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3]);
  const fraction = /^(\d+)\/(\d+)$/.exec(trimmed);
  if (fraction) return Number(fraction[2]) ? Number(fraction[1]) / Number(fraction[2]) : null;
  const number = Number(trimmed.replace(",", "."));
  return Number.isFinite(number) && number > 0 ? number : null;
}

const numberPattern = String.raw`(\d+\s+\d+\/\d+|\d+\/\d+|\d*\s*[½⅓⅔¼¾⅛]|\d+(?:[.,]\d+)?)`;
const leadingAmount = new RegExp(String.raw`^${numberPattern}\s*(?:x\s*|×\s*)?(?:(${unitPattern})\.?(?=\s|$)\s*(?:of\s+)?)?(.+)$`, "i");
// "milk x 2" or "milk x2" (but not "Kleenex 3").
const trailingTimes = /^(.+?)(?:\s+[x×]\s*|\s*[x×])(\d+)$/i;
const timesFirst = new RegExp(String.raw`^(\d+)\s*[x×]\s+(.+)$`, "i");

function round(value: number) {
  return Math.round(value * 1000) / 1000;
}

/** Splits "2 x milk", "500g flour", "milk x2", "1 onion, chopped" into title, quantity, unit and note. */
export function parseShoppingLine(raw: string): SharedShoppingLine | null {
  let text = raw.trim().replace(/\s+/g, " ");
  if (!text) return null;
  let quantity: number | null = null;
  let unit: string | null = null;
  let note: string | null = null;

  const times = timesFirst.exec(text);
  const trailing = trailingTimes.exec(text);
  if (times) {
    quantity = Number(times[1]);
    text = times[2];
  } else if (trailing && !/\d\s*$/.test(trailing[1])) {
    quantity = Number(trailing[2]);
    text = trailing[1];
  } else {
    const amount = leadingAmount.exec(text);
    if (amount) {
      const parsed = parseNumber(amount[1]);
      if (parsed !== null) {
        quantity = round(parsed);
        unit = amount[2] ? amount[2].toLowerCase() : null;
        text = amount[3];
      }
    }
  }

  // Recipe style: "1 onion, finely chopped" → title "onion", note "finely chopped".
  const comma = text.indexOf(",");
  if (comma > 0) {
    note = text.slice(comma + 1).trim() || null;
    text = text.slice(0, comma);
  }
  const title = text.replace(/^of\s+/i, "").trim().slice(0, 160);
  if (!title || !/\p{L}/u.test(title)) return null;
  return { title, quantity: quantity && quantity > 0 ? quantity : null, unit, note: note?.slice(0, 2000) ?? null };
}

const bullet = /^\s*(?:[-*•·◦▪▫‣–—+]|\[\s?[xX ]?\s?\]|[☐☑✓✔▢□]|\d+[.)](?=\s))\s*/;

function isNoise(line: string) {
  if (!line) return true;
  if (/^https?:\/\//i.test(line)) return true;
  // Headings such as "Ingredients:" or "For the sauce:".
  return /:$/.test(line) && line.split(" ").length <= 5;
}

/**
 * Turns shared text (a recipe's ingredients, a note, a message) into shopping lines.
 * Splits on new lines and bullets; a single line is split on commas/semicolons when it looks like a list.
 */
export function parseSharedShoppingText({ title, text }: { title?: string | null; text?: string | null }): SharedShoppingLine[] {
  const body = (text ?? "").trim() || (title ?? "").trim();
  if (!body) return [];
  let lines = body
    .split(/\r?\n|(?=\s[•·]\s)/)
    .map((line) => line.replace(bullet, "").trim())
    .filter((line) => !isNoise(line));

  if (lines.length === 1) {
    const parts = lines[0].split(/\s*[,;]\s*/).filter(Boolean);
    const looksLikeList = parts.length > 1 && parts.every((part) => part.split(" ").length <= 5);
    if (looksLikeList) lines = parts.map((part) => part.replace(/^(?:and|&)\s+/i, ""));
  }

  const seen = new Set<string>();
  return lines
    .map(parseShoppingLine)
    .filter((line): line is SharedShoppingLine => line !== null)
    .filter((line) => {
      const key = line.title.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 100);
}
