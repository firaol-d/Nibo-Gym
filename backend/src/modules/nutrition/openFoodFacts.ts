import type { FoodItem } from "../../types/domain.js";

function mapOffProduct(p: any): FoodItem | null {
  const name = (p?.product_name || p?.product_name_en || "").trim();
  const n = p?.nutriments;
  if (!name || !n) return null;

  const kcal = Number(n["energy-kcal_100g"] ?? n["energy-kcal"] ?? 0);
  if (!Number.isFinite(kcal) || kcal <= 0) return null;

  const proteinG = Math.round((Number(n.proteins_100g ?? 0) || 0) * 10) / 10;
  const carbsG = Math.round((Number(n.carbohydrates_100g ?? 0) || 0) * 10) / 10;
  const fatG = Math.round((Number(n.fat_100g ?? 0) || 0) * 10) / 10;
  const code = String(p.code || p._id || Math.random().toString(36).slice(2, 10));

  return {
    id: `off-${code}`,
    name: p.brands ? `${name} (${String(p.brands).split(",")[0]?.trim()})` : name,
    brand: p.brands ? String(p.brands).split(",")[0]?.trim() : undefined,
    servingSize: 100,
    servingUnit: "g",
    calories: Math.round(kcal),
    proteinG,
    carbsG,
    fatG,
    isCustom: false,
  };
}

export async function searchOpenFoodFacts(query: string): Promise<FoodItem[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  try {
    const url =
      `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(trimmed)}` +
      `&search_simple=1&action=process&json=1&page_size=12&fields=code,product_name,product_name_en,brands,nutriments`;

    const res = await fetch(url, {
      headers: { "User-Agent": "NiboGym/1.0 (Telegram Mini App)" },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { products?: any[] };
    const products = Array.isArray(data.products) ? data.products : [];
    const mapped: FoodItem[] = [];
    for (const p of products) {
      const item = mapOffProduct(p);
      if (item) mapped.push(item);
      if (mapped.length >= 10) break;
    }
    return mapped;
  } catch {
    return [];
  }
}

export async function lookupOpenFoodFactsBarcode(barcode: string): Promise<FoodItem | null> {
  const cleaned = barcode.replace(/[^0-9]/g, "");
  if (cleaned.length < 6) return null;

  try {
    const url = `https://world.openfoodfacts.org/api/v2/product/${cleaned}.json?fields=code,product_name,product_name_en,brands,nutriments`;
    const res = await fetch(url, {
      headers: { "User-Agent": "NiboGym/1.0 (Telegram Mini App)" },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { status?: number; product?: any };
    if (data.status !== 1 || !data.product) return null;
    return mapOffProduct(data.product);
  } catch {
    return null;
  }
}
