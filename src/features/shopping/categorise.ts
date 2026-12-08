import { findShoppingHistory } from "../../lib/shoppingHistory";
import type { ShoppingHistoryItem } from "../../lib/shoppingHistory";

type Category =
  | "Produce" | "Bakery" | "Dairy" | "Meat & seafood" | "Pantry" | "Frozen"
  | "Drinks" | "Household" | "Personal care" | "Baby" | "Pets";

/**
 * Keyword dictionary (singular forms; plurals are matched by stemming). Multi-word
 * phrases beat single words, so "peanut butter" is Pantry while "butter" is Dairy.
 * Australian, UK and US grocery words are all welcome here.
 */
const dictionary: Record<Category, string[]> = {
  Produce: [
    "apple", "apricot", "avocado", "banana", "berry", "blueberry", "strawberry", "raspberry", "blackberry",
    "cherry", "grape", "grapefruit", "kiwi", "kiwifruit", "lemon", "lime", "mandarin", "clementine", "satsuma",
    "mango", "melon", "watermelon", "rockmelon", "cantaloupe", "honeydew", "nectarine", "orange", "papaya",
    "pawpaw", "passionfruit", "peach", "pear", "pineapple", "plum", "pomegranate", "fruit", "rhubarb",
    "asparagus", "beetroot", "beet", "broccoli", "broccolini", "brussels sprout", "cabbage", "capsicum",
    "bell pepper", "carrot", "cauliflower", "celery", "chilli", "chili", "corn", "sweetcorn", "cucumber",
    "eggplant", "aubergine", "fennel", "garlic", "ginger", "kale", "leek", "lettuce", "iceberg", "cos",
    "romaine", "rocket", "arugula", "spinach", "mushroom", "onion", "shallot", "spring onion", "scallion",
    "parsnip", "pea", "snow pea", "sugar snap", "potato", "sweet potato", "pumpkin", "squash", "butternut",
    "radish", "salad", "salad mix", "silverbeet", "chard", "tomato", "cherry tomato", "turnip", "zucchini",
    "courgette", "bean sprout", "green bean", "herb", "basil", "coriander", "cilantro", "parsley", "mint",
    "rosemary", "thyme", "dill", "chive", "veg", "vegetable", "veggie", "bok choy", "pak choi", "lemongrass",
    "edamame", "okra", "artichoke", "yam", "swede", "rutabaga",
  ],
  Bakery: [
    "bread", "loaf", "sourdough", "baguette", "roll", "bread roll", "bun", "burger bun", "hot dog bun",
    "bagel", "croissant", "muffin", "english muffin", "crumpet", "wrap", "tortilla", "pita", "pitta",
    "naan", "flatbread", "brioche", "focaccia", "ciabatta", "scone", "danish", "doughnut", "donut", "cake",
    "pastry", "pie", "tart", "rye", "wholemeal", "multigrain", "teacake", "hot cross bun", "lavash",
  ],
  Dairy: [
    "milk", "butter", "cheese", "cheddar", "mozzarella", "parmesan", "feta", "halloumi", "brie", "camembert",
    "ricotta", "cottage cheese", "cream cheese", "mascarpone", "haloumi", "cream", "sour cream",
    "creme fraiche", "thickened cream", "double cream", "single cream", "yoghurt", "yogurt", "custard",
    "egg", "margarine", "spread", "oat milk", "almond milk", "soy milk", "kefir", "dip", "hummus",
    "houmous", "tzatziki", "buttermilk", "ghee", "quark", "skyr", "half and half", "fresh pasta",
  ],
  "Meat & seafood": [
    "beef", "steak", "mince", "ground beef", "ground turkey", "chicken", "chicken breast", "chicken thigh",
    "drumstick", "wing", "pork", "lamb", "veal", "turkey", "duck", "bacon", "ham", "prosciutto", "salami",
    "chorizo", "pepperoni", "sausage", "snag", "chipolata", "frankfurt", "frankfurter", "hot dog",
    "meatball", "rib", "brisket", "roast", "chop", "cutlet", "schnitzel", "fillet", "fish", "salmon",
    "tuna steak", "cod", "haddock", "hake", "barramundi", "snapper", "basa", "tilapia", "trout",
    "prawn", "shrimp", "scallop", "mussel", "oyster", "calamari", "squid", "crab", "lobster", "seafood",
    "deli meat", "cold cut", "pastrami", "kangaroo", "venison", "burger patty", "patty", "tofu", "tempeh",
  ],
  Pantry: [
    "pasta", "spaghetti", "penne", "fusilli", "macaroni", "lasagne", "lasagna", "noodle", "rice", "couscous",
    "quinoa", "oat", "porridge", "cereal", "muesli", "granola", "weetbix", "weet-bix", "cornflake",
    "flour", "plain flour", "self raising flour", "sugar", "brown sugar", "icing sugar", "honey", "jam",
    "marmalade", "peanut butter", "nutella", "vegemite", "marmite", "syrup", "maple syrup", "golden syrup",
    "oil", "olive oil", "vegetable oil", "canola oil", "coconut oil", "vinegar", "salt", "pepper", "spice",
    "paprika", "cumin", "cinnamon", "curry", "curry paste", "stock", "broth", "stock cube", "bouillon",
    "gravy", "sauce", "tomato sauce", "ketchup", "bbq sauce", "soy sauce", "fish sauce", "pesto",
    "mayonnaise", "mayo", "mustard", "relish", "chutney", "pickle", "salsa", "passata", "tinned tomato",
    "canned tomato", "chopped tomato", "tomato paste", "baked bean", "bean", "chickpea", "lentil",
    "kidney bean", "black bean", "tuna", "sardine", "coconut milk", "coconut cream", "can", "tin",
    "biscuit", "cookie", "cracker", "crisp", "chip", "pretzel", "popcorn", "nut", "almond", "cashew",
    "peanut", "walnut", "raisin", "sultana", "date", "dried fruit", "chocolate", "lolly", "lollies",
    "candy", "sweet", "muesli bar", "granola bar", "snack", "baking powder", "bicarb", "baking soda",
    "yeast", "vanilla", "cocoa", "breadcrumb", "panko", "cornflour", "cornstarch", "gelatine", "jelly",
    "taco", "taco shell", "tortilla chip", "rice cake", "seaweed", "nori", "sesame", "seed", "chia",
    "coffee", "coffee bean", "tea", "tea bag", "milo", "hot chocolate", "instant noodle", "soup",
  ],
  Frozen: [
    "frozen", "ice cream", "gelato", "sorbet", "ice block", "icy pole", "ice lolly", "popsicle", "ice",
    "fish finger", "fish stick", "chip", "oven chip", "fries", "hash brown", "frozen pea", "frozen veg",
    "frozen berry", "pizza", "frozen pizza", "dumpling", "gyoza", "spring roll", "pie", "puff pastry",
    "filo", "waffle", "nugget", "chicken nugget",
  ],
  Drinks: [
    "water", "sparkling water", "mineral water", "soda", "soda water", "juice", "orange juice",
    "apple juice", "cordial", "squash", "lemonade", "cola", "coke", "pepsi", "soft drink", "fizzy drink",
    "energy drink", "sports drink", "gatorade", "kombucha", "iced tea", "beer", "wine", "cider", "prosecco",
    "champagne", "spirit", "gin", "vodka", "whisky", "whiskey", "rum", "tonic", "ginger beer", "ginger ale",
    "smoothie", "drink", "coconut water", "cold brew",
  ],
  Household: [
    "toilet paper", "toilet roll", "loo roll", "paper towel", "kitchen roll", "tissue", "napkin",
    "serviette", "dishwashing liquid", "dish soap", "washing up liquid", "dishwasher tablet",
    "dishwasher tab", "detergent", "laundry", "laundry powder", "laundry liquid", "fabric softener",
    "softener", "bleach", "cleaner", "spray", "surface spray", "disinfectant", "wipe", "sponge",
    "scourer", "cloth", "bin bag", "bin liner", "garbage bag", "trash bag", "rubbish bag", "cling wrap",
    "cling film", "glad wrap", "plastic wrap", "foil", "aluminium foil", "aluminum foil", "baking paper",
    "parchment", "sandwich bag", "freezer bag", "zip lock", "ziplock", "battery", "light bulb", "lightbulb",
    "candle", "match", "lighter", "air freshener", "insect spray", "fly spray", "peg", "glove",
    "rubber glove", "toilet cleaner", "mop", "broom", "vacuum bag", "firelighter",
  ],
  "Personal care": [
    "shampoo", "conditioner", "soap", "body wash", "shower gel", "hand wash", "hand soap", "toothpaste",
    "toothbrush", "floss", "mouthwash", "deodorant", "antiperspirant", "razor", "shaving cream",
    "shaving foam", "moisturiser", "moisturizer", "lotion", "sunscreen", "sunblock", "lip balm",
    "makeup", "cotton bud", "cotton wool", "cotton pad", "tampon", "pad", "sanitary", "panty liner",
    "paracetamol", "ibuprofen", "panadol", "nurofen", "tylenol", "advil", "vitamin", "plaster",
    "band aid", "bandaid", "medicine", "hair gel", "hairspray", "hair tie", "nail polish", "contact lens",
    "hand sanitiser", "hand sanitizer", "face wash", "cleanser", "tissues",
  ],
  Baby: [
    "nappy", "nappies", "diaper", "baby wipe", "baby food", "formula", "infant formula", "baby formula",
    "baby cereal", "rusk", "teether", "dummy", "pacifier", "baby shampoo", "baby wash", "baby lotion",
    "nappy cream", "nappy bag", "pouch", "squeeze pouch", "sippy cup", "bib",
  ],
  Pets: [
    "dog food", "cat food", "pet food", "kibble", "dog treat", "cat treat", "treat", "cat litter",
    "kitty litter", "litter", "bird seed", "birdseed", "fish food", "dog biscuit", "flea treatment",
    "worming", "dog", "cat", "puppy", "kitten", "chew", "rawhide", "pet",
  ],
};

/** Words that override everything else when present. */
const modifiers: Array<[string, Category]> = [["frozen", "Frozen"]];

const stopWords = new Set(["of", "a", "an", "the", "x", "and", "&", "for", "some", "pack", "packet", "bag", "box", "bottle", "jar", "tin", "can"]);

function stem(word: string) {
  if (word.length > 4 && word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (word.length > 4 && /(oes|ches|shes|sses|xes)$/.test(word)) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1);
  return word;
}

function tokens(value: string) {
  return value.toLowerCase()
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9&'\- ]+/g, " ")
    .split(/[\s-]+/)
    .map((word) => word.replace(/'s$|'/g, ""))
    .filter(Boolean)
    .map(stem);
}

interface Entry { words: string[]; category: Category }

const entries: Entry[] = Object.entries(dictionary).flatMap(([category, words]) =>
  words.map((word) => ({ words: tokens(word), category: category as Category })));

// Containers like "can"/"tin" only count when nothing else matches.
const containerWords = new Set(["can", "tin"]);

/** Guesses a category from the built-in dictionary; null when nothing matches. */
export function categoriseByKeyword(title: string): Category | null {
  const words = tokens(title);
  if (!words.length) return null;
  for (const [word, category] of modifiers) if (words.includes(word)) return category;

  let best: { length: number; end: number; category: Category } | null = null;
  for (const entry of entries) {
    const length = entry.words.length;
    if (length === 1 && (stopWords.has(entry.words[0]) && !containerWords.has(entry.words[0]))) continue;
    for (let start = 0; start + length <= words.length; start += 1) {
      if (!entry.words.every((word, index) => words[start + index] === word)) continue;
      const end = start + length;
      const weight = length === 1 && containerWords.has(entry.words[0]) ? 0 : length;
      // Longer phrases win; between equals the rightmost (the head noun: "chocolate milk" → milk) wins.
      if (!best || weight > best.length || (weight === best.length && end > best.end)) {
        best = { length: weight, end, category: entry.category };
      }
    }
  }
  return best?.category ?? null;
}

/**
 * Category for a new item without one: what the household filed it under before,
 * else the keyword dictionary, else "Uncategorised".
 */
export function categoriseShoppingItem(title: string, history: ShoppingHistoryItem[] = []) {
  const remembered = findShoppingHistory(history, title);
  if (remembered && remembered.category !== "Uncategorised") return remembered.category;
  return categoriseByKeyword(title) ?? "Uncategorised";
}
