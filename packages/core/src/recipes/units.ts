/**
 * Unit conversion for ingredient amounts and oven temperatures.
 *
 * Metric (SI) is the default: weights in g/kg, volumes in ml/l, temperatures
 * in °C; teaspoons and tablespoons stay, as metric kitchens use them too.
 * US shows oz/lb, tsp/tbsp/cups and °F. "As written" keeps each
 * recipe's own units. Counts (cloves, tins, bunches…) never change.
 *
 * Spoons and cups are metric kitchen measures here: 1 tsp = 5 ml,
 * 1 tbsp = 15 ml, 1 cup = 250 ml. Cups of flour and the like convert by
 * volume, not weight, because weight depends on the ingredient.
 */
export type UnitSystem = "metric" | "us" | "original";

export const unitSystems: Array<{ id: UnitSystem; label: string; detail: string }> = [
  { id: "metric", label: "Metric (SI)", detail: "g, kg, ml, l, spoons and °C" },
  { id: "us", label: "US customary", detail: "oz, lb, tsp, tbsp, cups and °F" },
  { id: "original", label: "As written", detail: "Each recipe's own units" },
];

const grams: Record<string, number> = {
  mg: 0.001, g: 1, gm: 1, gms: 1, gram: 1, grams: 1,
  kg: 1000, kgs: 1000, kilo: 1000, kilos: 1000, kilogram: 1000, kilograms: 1000,
  oz: 28.3495, ounce: 28.3495, ounces: 28.3495, lb: 453.592, lbs: 453.592, pound: 453.592, pounds: 453.592,
};

const millilitres: Record<string, number> = {
  ml: 1, mls: 1, cl: 10, dl: 100, l: 1000, lt: 1000, ltr: 1000, litre: 1000, litres: 1000, liter: 1000, liters: 1000,
  tsp: 5, teaspoon: 5, teaspoons: 5, tbsp: 15, tbs: 15, tablespoon: 15, tablespoons: 15,
  cup: 250, cups: 250, "fl oz": 29.5735, pint: 473.176, pints: 473.176, quart: 946.353, quarts: 946.353,
};

export interface Amount {
  quantity: number | null;
  unit: string | null;
}

const roundTo = (value: number, step: number) => Math.round(value / step) * step;
const tidy = (value: number) => Math.round(value * 1000) / 1000;

/** Rounds metric amounts the way a kitchen scale or jug reads. */
function roundMetric(value: number) {
  if (value >= 50) return roundTo(value, 5);
  if (value >= 10) return roundTo(value, 1);
  return Math.max(0.5, roundTo(value, 0.5));
}

/** Rounds to quarters or thirds, whichever is closer, so amounts read as ¼, ⅓, ½, ⅔, ¾. */
function roundCups(value: number) {
  const quarters = roundTo(value, 0.25);
  const thirds = roundTo(value, 1 / 3);
  const best = Math.abs(quarters - value) <= Math.abs(thirds - value) ? quarters : thirds;
  return Math.max(0.25, best);
}

const spoons = new Set(["tsp", "teaspoon", "teaspoons", "tbsp", "tbs", "tablespoon", "tablespoons"]);

function toMetric(quantity: number, unit: string): Amount | null {
  if (spoons.has(unit)) return null;
  if (unit in grams) {
    const value = quantity * grams[unit];
    return value >= 1000 ? { quantity: tidy(roundTo(value / 1000, 0.01)), unit: "kg" } : { quantity: tidy(roundMetric(value)), unit: "g" };
  }
  if (unit in millilitres) {
    const value = quantity * millilitres[unit];
    return value >= 1000 ? { quantity: tidy(roundTo(value / 1000, 0.01)), unit: "l" } : { quantity: tidy(roundMetric(value)), unit: "ml" };
  }
  return null;
}

function toUs(quantity: number, unit: string): Amount | null {
  if (unit in grams) {
    const ounces = (quantity * grams[unit]) / grams.oz;
    if (ounces >= 16) return { quantity: tidy(roundTo(ounces / 16, 0.25)), unit: "lb" };
    return { quantity: tidy(Math.max(0.5, roundTo(ounces, 0.5))), unit: "oz" };
  }
  if (unit in millilitres) {
    const ml = quantity * millilitres[unit];
    if (ml < 15) return { quantity: tidy(Math.max(0.25, roundTo(ml / 5, 0.25))), unit: "tsp" };
    if (ml < 60) return { quantity: tidy(roundTo(ml / 15, 0.5)), unit: "tbsp" };
    const cups = tidy(roundCups(ml / 250));
    return { quantity: cups, unit: cups > 1 ? "cups" : "cup" };
  }
  return null;
}

/** Converts an amount to the preferred system; counts and unknown units pass through. */
export function convertAmount(amount: Amount, system: UnitSystem): Amount {
  if (system === "original" || amount.quantity === null || amount.unit === null) return amount;
  const unit = amount.unit.toLowerCase();
  return (system === "metric" ? toMetric(amount.quantity, unit) : toUs(amount.quantity, unit)) ?? amount;
}

const celsius = (fahrenheit: number) => roundTo(((fahrenheit - 32) * 5) / 9, 5);
const fahrenheit = (degrees: number) => roundTo((degrees * 9) / 5 + 32, 5);
const degree = String.raw`(\d{2,3})\s*(?:°|degrees\s*)?\s*([CF])\b`;

/**
 * Oven temperatures in method text, e.g. "Bake at 200°C" or "350°F (180°C)".
 * A pair keeps the preferred one; a single temperature is converted.
 */
export function convertTemperatures(text: string, system: UnitSystem) {
  if (system === "original") return text;
  const want = system === "metric" ? "C" : "F";
  const paired = new RegExp(`${degree}\\s*\\(\\s*${degree}\\s*\\)`, "gi");
  const single = new RegExp(degree, "gi");
  return text
    .replace(paired, (match, first, firstScale, second, secondScale) => {
      if (firstScale.toUpperCase() === want) return `${first}°${want}`;
      if (secondScale.toUpperCase() === want) return `${second}°${want}`;
      return match;
    })
    .replace(single, (match, value, scale) => {
      if (scale.toUpperCase() === want) return `${value}°${want}`;
      const number = Number(value);
      return `${want === "C" ? celsius(number) : fahrenheit(number)}°${want}`;
    });
}
