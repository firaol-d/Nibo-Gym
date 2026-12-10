import type { FoodItem, MealType } from "../../types/domain.js";

export interface ParsedFoodEntry {
  food: FoodItem;
  servings: number;
  servingLabel: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

export interface ParsedMealResult {
  mealType: MealType;
  items: ParsedFoodEntry[];
  unmatched: string[];
}

export function inferMealTypeByHour(hour = new Date().getHours()): MealType {
  if (hour < 11) return "breakfast";
  if (hour < 16) return "lunch";
  if (hour < 21) return "dinner";
  return "snack";
}

function scoreFoodMatch(query: string, food: FoodItem): number {
  const q = query.toLowerCase().trim();
  const name = food.name.toLowerCase();
  if (!q) return 0;
  if (name === q) return 100;
  if (name.startsWith(q)) return 85;
  if (name.includes(q)) return 70;

  const qTokens = q.split(/\s+/).filter((t) => t.length > 1);
  if (qTokens.length === 0) return 0;

  let hits = 0;
  for (const token of qTokens) {
    // Handle simple plurals like eggs -> egg, bananas -> banana
    const singular = token.endsWith("s") && token.length > 3 ? token.slice(0, -1) : token;
    if (name.includes(token) || name.includes(singular)) {
      hits++;
    }
  }
  return hits === 0 ? 0 : Math.round((hits / qTokens.length) * 60);
}

export function parseNaturalFoodInput(
  rawText: string,
  foods: FoodItem[],
  defaultHour = new Date().getHours()
): ParsedMealResult {
  let text = rawText.trim();
  let mealType: MealType = inferMealTypeByHour(defaultHour);

  const prefixMatch = text.match(/^(breakfast|lunch|dinner|snacks?)\s*:\s*(.+)$/i);
  if (prefixMatch && prefixMatch[1] && prefixMatch[2]) {
    const rawMeal = prefixMatch[1].toLowerCase();
    mealType = (rawMeal.startsWith("snack") ? "snack" : rawMeal) as MealType;
    text = prefixMatch[2].trim();
  }

  const clauses = text
    .split(/\s*(?:,|\+|&|\band\b)\s*/i)
    .map((c) => c.trim())
    .filter(Boolean);

  const items: ParsedFoodEntry[] = [];
  const unmatched: string[] = [];

  for (const clause of clauses) {
    // Match patterns like "150g chicken breast", "2 eggs", "1.5 scoops whey", "200 ml milk"
    const qtyMatch = clause.match(
      /^(\d+(?:\.\d+)?)\s*(g|grams?|ml|cups?|scoops?|slices?|pcs?|pieces?)?\s*(?:of\s+)?(.+)$/i
    );

    let qty = 1;
    let unit = "";
    let foodQuery = clause;

    if (qtyMatch && qtyMatch[1] && qtyMatch[3]) {
      qty = parseFloat(qtyMatch[1]) || 1;
      unit = (qtyMatch[2] || "").toLowerCase();
      foodQuery = qtyMatch[3].trim();
      // If user wrote "2 eggs", qtyMatch captures unit="eggs", foodQuery="" or something else—wait:
      // Actually "2 eggs": (\d+) matches 2, (eggs?) matches eggs, (.+) wouldn't match if nothing follows!
      // So if foodQuery is empty or unit is actually the food word (like "eggs"), keep clause without leading number:
    } else {
      const simpleQty = clause.match(/^(\d+(?:\.\d+)?)\s+(.+)$/);
      if (simpleQty && simpleQty[1] && simpleQty[2]) {
        qty = parseFloat(simpleQty[1]) || 1;
        foodQuery = simpleQty[2].trim();
      }
    }

    let bestFood: FoodItem | null = null;
    let bestScore = 0;
    for (const f of foods) {
      const score = scoreFoodMatch(foodQuery, f);
      if (score > bestScore) {
        bestScore = score;
        bestFood = f;
      }
    }

    if (!bestFood || bestScore < 25) {
      unmatched.push(clause);
      continue;
    }

    const baseUnit = bestFood.servingUnit.toLowerCase();
    const isGramOrMlInput = unit === "g" || unit.startsWith("gram") || unit === "ml";
    const baseIsGramOrMl = baseUnit === "g" || baseUnit === "ml" || baseUnit.startsWith("g ") || baseUnit.startsWith("ml ");

    const servings =
      isGramOrMlInput && baseIsGramOrMl && bestFood.servingSize > 1
        ? Math.round((qty / bestFood.servingSize) * 100) / 100
        : qty;

    const servingLabel = isGramOrMlInput
      ? `${qty}${unit.startsWith("gram") ? "g" : unit}`
      : `${qty} × ${bestFood.servingSize} ${bestFood.servingUnit}`;

    items.push({
      food: bestFood,
      servings,
      servingLabel,
      calories: Math.round(bestFood.calories * servings),
      proteinG: Math.round(bestFood.proteinG * servings * 10) / 10,
      carbsG: Math.round(bestFood.carbsG * servings * 10) / 10,
      fatG: Math.round(bestFood.fatG * servings * 10) / 10,
    });
  }

  return { mealType, items, unmatched };
}
