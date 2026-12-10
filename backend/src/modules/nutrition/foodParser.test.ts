import { describe, it, expect } from "vitest";
import { SEEDED_FOODS } from "../../data/seedCatalog.js";
import { parseNaturalFoodInput } from "./foodParser.js";

describe("Natural-language /eat food parser", () => {
  it("parses quantities in grams and pieces accurately", () => {
    const res = parseNaturalFoodInput("lunch: 150g chicken breast and 200g white rice", SEEDED_FOODS);
    expect(res.mealType).toBe("lunch");
    expect(res.items.length).toBe(2);
    expect(res.items[0]?.food.id).toBe("food-chicken-breast");
    expect(res.items[0]?.calories).toBe(248);
    expect(res.items[1]?.food.id).toBe("food-white-rice");
    expect(res.items[1]?.calories).toBe(260);
  });

  it("handles piece counts like eggs and bananas", () => {
    const res = parseNaturalFoodInput("2 eggs and 1 banana", SEEDED_FOODS, 8);
    expect(res.mealType).toBe("breakfast");
    expect(res.items.length).toBe(2);
    expect(res.items[0]?.calories).toBe(144);
    expect(res.items[1]?.calories).toBe(105);
  });
});
