import { useEffect, useMemo, useState } from 'react';
import {
  Barcode,
  ChevronLeft,
  ChevronRight,
  Copy,
  Droplets,
  Flame,
  Globe,
  Loader2,
  Minus,
  Plus,
  Search,
  Trash2,
  UtensilsCrossed,
  X,
  Zap,
} from 'lucide-react';
import {
  api,
  type DailyNutritionResponse,
  type FoodItem,
  type MealType,
  type NutritionLog,
  type SavedMeal,
  type SavedMealIngredient,
} from '../lib/api';
import { triggerHaptic } from '../lib/telegram';

interface FuelViewProps {
  onNutritionUpdated: () => void;
}

const MEAL_SECTIONS: Array<{ id: MealType; label: string }> = [
  { id: 'breakfast', label: 'Breakfast' },
  { id: 'lunch', label: 'Lunch' },
  { id: 'dinner', label: 'Dinner' },
  { id: 'snack', label: 'Snacks' },
];

function shiftDate(dateStr: string, delta: number): string {
  const d = new Date(`${dateStr}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

export const FuelView: React.FC<FuelViewProps> = ({ onNutritionUpdated }) => {
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [daily, setDaily] = useState<DailyNutritionResponse | null>(null);
  const [foods, setFoods] = useState<FoodItem[]>([]);
  const [globalFoods, setGlobalFoods] = useState<FoodItem[]>([]);
  const [searchingGlobal, setSearchingGlobal] = useState(false);
  const [recent, setRecent] = useState<NutritionLog[]>([]);
  const [savedMeals, setSavedMeals] = useState<SavedMeal[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Add food sheet
  const [pickerMeal, setPickerMeal] = useState<MealType | null>(null);
  const [pickerTab, setPickerTab] = useState<'search' | 'recent' | 'meals' | 'custom'>('search');
  const [searchQ, setSearchQ] = useState('');
  const [barcodeInput, setBarcodeInput] = useState('');
  const [selectedFood, setSelectedFood] = useState<FoodItem | null>(null);
  const [servingsInput, setServingsInput] = useState('1');

  // Saved Meal Builder
  const [showMealBuilder, setShowMealBuilder] = useState(false);
  const [newMealName, setNewMealName] = useState('');
  const [newMealItems, setNewMealItems] = useState<SavedMealIngredient[]>([]);
  const [mealSearchQ, setMealSearchQ] = useState('');

  // Quick Add modal
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [quickMeal, setQuickMeal] = useState<MealType>('snack');
  const [quickName, setQuickName] = useState('');
  const [quickCal, setQuickCal] = useState('');
  const [quickProtein, setQuickProtein] = useState('');
  const [quickCarbs, setQuickCarbs] = useState('');
  const [quickFat, setQuickFat] = useState('');

  // Custom Food form
  const [customName, setCustomName] = useState('');
  const [customSize, setCustomSize] = useState('100');
  const [customUnit, setCustomUnit] = useState('g');
  const [customCal, setCustomCal] = useState('');
  const [customPro, setCustomPro] = useState('');
  const [customCarb, setCustomCarb] = useState('');
  const [customFat, setCustomFat] = useState('');

  const loadAll = async (targetDate = date) => {
    setLoading(true);
    try {
      const [dRes, fRes, rRes, mRes] = await Promise.all([
        api.getDailyNutrition(targetDate),
        api.getFoods(),
        api.getRecentFoods(),
        api.getSavedMeals(),
      ]);
      setDaily(dRes);
      setFoods(fRes.foods);
      setRecent(rRes.recent);
      setSavedMeals(mRes.meals);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll(date);
  }, [date]);

  const filteredFoods = useMemo(() => {
    const local = !searchQ.trim()
      ? foods
      : foods.filter((f) => f.name.toLowerCase().includes(searchQ.toLowerCase()));
    return [...local, ...globalFoods];
  }, [foods, globalFoods, searchQ]);

  const handleGlobalSearch = async () => {
    if (!searchQ.trim()) return;
    setSearchingGlobal(true);
    setErrorMsg(null);
    try {
      const res = await api.getFoods(searchQ.trim(), true);
      const localIds = new Set(foods.map((f) => f.id));
      setGlobalFoods(res.foods.filter((f) => !localIds.has(f.id)));
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setSearchingGlobal(false);
    }
  };

  const handleBarcodeLookup = async () => {
    if (!barcodeInput.trim()) return;
    setSearchingGlobal(true);
    setErrorMsg(null);
    try {
      const res = await api.lookupBarcode(barcodeInput.trim());
      setSelectedFood(res.food);
      setServingsInput('1');
      setBarcodeInput('');
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setSearchingGlobal(false);
    }
  };

  const parsedServingsNum = parseFloat(servingsInput);
  const effectiveServings =
    Number.isFinite(parsedServingsNum) && parsedServingsNum > 0 ? parsedServingsNum : 0;

  const handleLogFoodItem = async () => {
    if (!selectedFood || !pickerMeal) return;
    const finalServings = Math.max(
      0.05,
      Number.isFinite(parsedServingsNum) && parsedServingsNum > 0 ? parsedServingsNum : 1
    );
    await api.logFood({
      loggedDate: date,
      mealType: pickerMeal,
      foodId: selectedFood.id,
      name: selectedFood.name,
      servings: finalServings,
      servingLabel: `${Math.round(selectedFood.servingSize * finalServings * 10) / 10} ${selectedFood.servingUnit}`,
      calories: Math.round(selectedFood.calories * finalServings),
      proteinG: Math.round(selectedFood.proteinG * finalServings * 10) / 10,
      carbsG: Math.round(selectedFood.carbsG * finalServings * 10) / 10,
      fatG: Math.round(selectedFood.fatG * finalServings * 10) / 10,
    });
    triggerHaptic('success');
    setSelectedFood(null);
    setServingsInput('1');
    setPickerMeal(null);
    await loadAll(date);
    onNutritionUpdated();
  };

  const handleLogRecent = async (log: NutritionLog) => {
    if (!pickerMeal) return;
    await api.logFood({
      loggedDate: date,
      mealType: pickerMeal,
      foodId: log.foodId ?? null,
      name: log.name,
      servings: log.servings,
      servingLabel: log.servingLabel,
      calories: log.calories,
      proteinG: log.proteinG,
      carbsG: log.carbsG,
      fatG: log.fatG,
    });
    triggerHaptic('success');
    setPickerMeal(null);
    await loadAll(date);
    onNutritionUpdated();
  };

  const handleLogSavedMeal = async (meal: SavedMeal) => {
    if (!pickerMeal) return;
    await api.logFood({
      loggedDate: date,
      mealType: pickerMeal,
      name: meal.name,
      servings: 1,
      servingLabel: `${meal.items.length} items`,
      calories: meal.totalCalories,
      proteinG: meal.totalProteinG,
      carbsG: meal.totalCarbsG,
      fatG: meal.totalFatG,
    });
    triggerHaptic('success');
    setPickerMeal(null);
    await loadAll(date);
    onNutritionUpdated();
  };

  const handleSaveNewMeal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMealName.trim() || newMealItems.length === 0) return;
    setErrorMsg(null);
    try {
      await api.createSavedMeal({ name: newMealName.trim(), items: newMealItems });
      triggerHaptic('success');
      setShowMealBuilder(false);
      setNewMealName('');
      setNewMealItems([]);
      await loadAll(date);
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  const handleCreateCustomFood = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customName.trim()) return;
    const res = await api.createFood({
      name: customName.trim(),
      servingSize: parseFloat(customSize) || 100,
      servingUnit: customUnit.trim() || 'g',
      calories: parseFloat(customCal) || 0,
      proteinG: parseFloat(customPro) || 0,
      carbsG: parseFloat(customCarb) || 0,
      fatG: parseFloat(customFat) || 0,
    });
    setFoods((prev) => [res.food, ...prev]);
    setSelectedFood(res.food);
    setServingsInput('1');
    setPickerTab('search');
    setCustomName('');
    setCustomCal('');
    setCustomPro('');
    setCustomCarb('');
    setCustomFat('');
  };

  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    await api.logFood({
      loggedDate: date,
      mealType: quickMeal,
      name: quickName.trim() || 'Quick Calorie Entry',
      servings: 1,
      servingLabel: 'Quick Add',
      calories: parseFloat(quickCal) || 0,
      proteinG: parseFloat(quickProtein) || 0,
      carbsG: parseFloat(quickCarbs) || 0,
      fatG: parseFloat(quickFat) || 0,
    });
    triggerHaptic('success');
    setShowQuickAdd(false);
    setQuickName('');
    setQuickCal('');
    setQuickProtein('');
    setQuickCarbs('');
    setQuickFat('');
    await loadAll(date);
    onNutritionUpdated();
  };

  const handleCopyYesterday = async () => {
    triggerHaptic('medium');
    await api.copyYesterday(date);
    await loadAll(date);
    onNutritionUpdated();
  };

  const consumed = daily?.consumed ?? { calories: 0, proteinG: 0, carbsG: 0, fatG: 0, waterMl: 0 };
  const targets = daily?.targets ?? { calories: 2400, proteinG: 160, carbsG: 250, fatG: 75, waterMl: 2500 };

  return (
    <div className="space-y-4">
      <div className="apple-glass-card rounded-3xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setDate((d) => shiftDate(d, -1))}
            className="w-8 h-8 rounded-full apple-inset flex items-center justify-center"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <div className="text-center">
            <div className="text-sm font-bold text-[#1d1d1f] dark:text-[#f5f5f7]">
              {date === new Date().toISOString().slice(0, 10) ? 'Today' : date}
            </div>
            <div className="text-[11px] text-[#6e6e73] dark:text-[#a1a1a6]">
              {consumed.calories} / {targets.calories} kcal
            </div>
          </div>
          <button
            type="button"
            onClick={() => setDate((d) => shiftDate(d, 1))}
            className="w-8 h-8 rounded-full apple-inset flex items-center justify-center"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="apple-inset rounded-xl py-1.5">
            <div className="text-xs font-bold text-[#0071e3]">{Math.round(consumed.proteinG)}g</div>
            <div className="text-[10px] text-[#6e6e73]">of {targets.proteinG}g P</div>
          </div>
          <div className="apple-inset rounded-xl py-1.5">
            <div className="text-xs font-bold text-[#34c759]">{Math.round(consumed.carbsG)}g</div>
            <div className="text-[10px] text-[#6e6e73]">of {targets.carbsG}g C</div>
          </div>
          <div className="apple-inset rounded-xl py-1.5">
            <div className="text-xs font-bold text-amber-500">{Math.round(consumed.fatG)}g</div>
            <div className="text-[10px] text-[#6e6e73]">of {targets.fatG}g F</div>
          </div>
        </div>

        <div className="apple-inset rounded-2xl px-3 py-2 flex items-center justify-between gap-2">
          <div className="flex items-center space-x-1.5 text-xs font-semibold text-sky-600 dark:text-sky-400">
            <Droplets className="w-3.5 h-3.5" />
            <span>
              {consumed.waterMl} / {targets.waterMl} ml
            </span>
          </div>
          <div className="flex items-center space-x-1.5">
            <button
              type="button"
              disabled={consumed.waterMl <= 0}
              onClick={async () => {
                triggerHaptic('light');
                await api.addWater(-250, date);
                await loadAll(date);
                onNutritionUpdated();
              }}
              title="Reverse 250ml"
              className="px-2 py-1 rounded-lg bg-rose-500/10 text-rose-500 text-[11px] font-bold flex items-center space-x-0.5 apple-press disabled:opacity-40"
            >
              <Minus className="w-3 h-3" />
              <span>250</span>
            </button>
            <button
              type="button"
              onClick={async () => {
                triggerHaptic('light');
                await api.addWater(250, date);
                await loadAll(date);
                onNutritionUpdated();
              }}
              className="px-2 py-1 rounded-lg bg-sky-500/15 text-sky-600 dark:text-sky-400 text-[11px] font-bold flex items-center space-x-0.5 apple-press"
            >
              <Plus className="w-3 h-3" />
              <span>250</span>
            </button>
            <button
              type="button"
              onClick={async () => {
                triggerHaptic('light');
                await api.addWater(500, date);
                await loadAll(date);
                onNutritionUpdated();
              }}
              className="px-2 py-1 rounded-lg bg-sky-500/15 text-sky-600 dark:text-sky-400 text-[11px] font-bold flex items-center space-x-0.5 apple-press"
            >
              <Plus className="w-3 h-3" />
              <span>500</span>
            </button>
          </div>
        </div>

        <div className="flex items-center space-x-2">
          <button
            type="button"
            onClick={() => setShowQuickAdd(true)}
            className="flex-1 py-2 rounded-xl apple-button-primary text-xs font-semibold flex items-center justify-center space-x-1"
          >
            <Zap className="w-3.5 h-3.5" />
            <span>Quick Add</span>
          </button>
          <button
            type="button"
            onClick={handleCopyYesterday}
            className="flex-1 py-2 rounded-xl apple-inset text-xs font-semibold text-[#1d1d1f] dark:text-[#f5f5f7] flex items-center justify-center space-x-1 apple-press"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>Copy Yesterday</span>
          </button>
        </div>
      </div>

      {loading ? (
        <div className="apple-glass-card rounded-3xl p-6 text-center text-xs text-[#6e6e73]">
          Loading nutrition logs...
        </div>
      ) : (
        MEAL_SECTIONS.map((sec) => {
          const items = (daily?.logs || []).filter((l) => l.mealType === sec.id);
          const mealCalories = items.reduce((s, x) => s + x.calories, 0);
          return (
            <div key={sec.id} className="apple-glass-card rounded-3xl p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-[#1d1d1f] dark:text-[#f5f5f7]">{sec.label}</h3>
                  <span className="text-[11px] text-[#6e6e73] dark:text-[#a1a1a6]">{mealCalories} kcal</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    setPickerMeal(sec.id);
                    setSelectedFood(null);
                    setGlobalFoods([]);
                    setErrorMsg(null);
                    setPickerTab('search');
                  }}
                  className="px-3 py-1.5 rounded-full apple-button-primary text-xs font-semibold flex items-center space-x-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>
              </div>

              {items.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  {items.map((item) => (
                    <div
                      key={item.id}
                      className="apple-inset rounded-2xl px-3 py-2 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[#1d1d1f] dark:text-[#f5f5f7] truncate">
                          {item.name}
                        </div>
                        <div className="text-[10px] text-[#6e6e73] dark:text-[#a1a1a6]">
                          {item.servingLabel} · P {item.proteinG}g · C {item.carbsG}g · F {item.fatG}g
                        </div>
                      </div>
                      <div className="flex items-center space-x-2 shrink-0">
                        <span className="text-xs font-bold text-[#1d1d1f] dark:text-[#f5f5f7]">
                          {item.calories}
                        </span>
                        <button
                          type="button"
                          onClick={async () => {
                            await api.deleteFoodLog(item.id);
                            await loadAll(date);
                            onNutritionUpdated();
                          }}
                          className="text-[#86868b] hover:text-rose-500 p-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })
      )}

      {/* Food Picker Modal */}
      {pickerMeal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-3">
          <div className="w-full max-w-md apple-glass-card rounded-3xl p-4 max-h-[86vh] flex flex-col space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold capitalize">Add to {pickerMeal}</h3>
              <button
                type="button"
                onClick={() => setPickerMeal(null)}
                className="w-8 h-8 rounded-full apple-inset flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {errorMsg && (
              <div className="rounded-xl bg-rose-500/15 text-rose-600 dark:text-rose-400 px-3 py-2 text-[11px]">
                {errorMsg}
              </div>
            )}

            {selectedFood ? (
              <div className="space-y-3">
                <div className="apple-inset rounded-2xl p-3.5 space-y-2">
                  <div className="text-sm font-bold">{selectedFood.name}</div>
                  <div className="text-xs text-[#6e6e73]">
                    Base: {selectedFood.servingSize} {selectedFood.servingUnit} ({selectedFood.calories} kcal)
                  </div>
                  <div className="flex items-center space-x-2 pt-1">
                    <label className="text-xs font-semibold">Servings:</label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={servingsInput}
                      onChange={(e) => {
                        const raw = e.target.value.replace(',', '.');
                        if (/^\d*\.?\d*$/.test(raw)) {
                          setServingsInput(raw);
                        }
                      }}
                      onBlur={() => {
                        const n = parseFloat(servingsInput);
                        if (!servingsInput.trim() || !Number.isFinite(n) || n <= 0) {
                          setServingsInput('1');
                        }
                      }}
                      placeholder="1"
                      className="w-24 bg-white dark:bg-[#1c1c1e] rounded-xl px-3 py-1.5 text-xs font-bold border border-black/10 dark:border-white/10"
                    />
                  </div>
                  <div className="grid grid-cols-4 gap-2 pt-2 text-center">
                    <div className="bg-white dark:bg-[#1c1c1e] rounded-xl py-1.5">
                      <div className="text-xs font-bold">
                        {Math.round(selectedFood.calories * effectiveServings)}
                      </div>
                      <div className="text-[10px] text-[#6e6e73]">kcal</div>
                    </div>
                    <div className="bg-white dark:bg-[#1c1c1e] rounded-xl py-1.5">
                      <div className="text-xs font-bold text-[#0071e3]">
                        {Math.round(selectedFood.proteinG * effectiveServings * 10) / 10}g
                      </div>
                      <div className="text-[10px] text-[#6e6e73]">Protein</div>
                    </div>
                    <div className="bg-white dark:bg-[#1c1c1e] rounded-xl py-1.5">
                      <div className="text-xs font-bold text-[#34c759]">
                        {Math.round(selectedFood.carbsG * effectiveServings * 10) / 10}g
                      </div>
                      <div className="text-[10px] text-[#6e6e73]">Carbs</div>
                    </div>
                    <div className="bg-white dark:bg-[#1c1c1e] rounded-xl py-1.5">
                      <div className="text-xs font-bold text-amber-500">
                        {Math.round(selectedFood.fatG * effectiveServings * 10) / 10}g
                      </div>
                      <div className="text-[10px] text-[#6e6e73]">Fat</div>
                    </div>
                  </div>
                </div>
                <div className="flex space-x-2">
                  <button
                    type="button"
                    onClick={() => setSelectedFood(null)}
                    className="flex-1 py-2.5 rounded-xl apple-inset text-xs font-semibold"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    onClick={handleLogFoodItem}
                    className="flex-1 py-2.5 rounded-xl apple-button-primary text-xs font-bold"
                  >
                    Log Food
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="apple-segmented flex items-center">
                  {(['search', 'recent', 'meals', 'custom'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setPickerTab(t)}
                      className={`flex-1 py-1 rounded-full text-[11px] font-semibold capitalize ${
                        pickerTab === t ? 'bg-white dark:bg-[#323236] shadow-xs' : 'text-[#6e6e73]'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>

                {pickerTab === 'search' && (
                  <>
                    <div className="relative">
                      <Search className="w-4 h-4 text-[#86868b] absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={searchQ}
                        onChange={(e) => {
                          setSearchQ(e.target.value);
                          setGlobalFoods([]);
                        }}
                        placeholder="Search chicken, rice, injera, oats..."
                        className="w-full apple-inset rounded-xl pl-9 pr-3 py-2 text-xs focus:outline-none"
                      />
                    </div>

                    {/* Barcode Lookup Bar */}
                    <div className="flex items-center space-x-1.5">
                      <div className="relative flex-1">
                        <Barcode className="w-3.5 h-3.5 text-[#86868b] absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={barcodeInput}
                          onChange={(e) => setBarcodeInput(e.target.value)}
                          placeholder="Enter barcode # (Open Food Facts)"
                          className="w-full apple-inset rounded-xl pl-8 pr-2 py-1.5 text-[11px] focus:outline-none"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={searchingGlobal || !barcodeInput.trim()}
                        onClick={handleBarcodeLookup}
                        className="px-3 py-1.5 rounded-xl apple-inset text-[11px] font-semibold text-[#0071e3] disabled:opacity-50"
                      >
                        Lookup
                      </button>
                    </div>

                    <div className="flex-1 overflow-y-auto space-y-1.5">
                      {filteredFoods.map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => {
                            setSelectedFood(f);
                            setServingsInput('1');
                          }}
                          className="w-full text-left apple-inset rounded-2xl p-3 flex items-center justify-between apple-press"
                        >
                          <div className="min-w-0 pr-2">
                            <div className="text-xs font-bold text-[#1d1d1f] dark:text-[#f5f5f7] truncate">
                              {f.name}
                            </div>
                            <div className="text-[10px] text-[#6e6e73]">
                              {f.servingSize} {f.servingUnit} · P {f.proteinG}g · C {f.carbsG}g · F {f.fatG}g
                            </div>
                          </div>
                          <span className="text-xs font-bold text-[#0071e3] shrink-0">{f.calories}</span>
                        </button>
                      ))}

                      {searchQ.trim().length >= 2 && (
                        <button
                          type="button"
                          disabled={searchingGlobal}
                          onClick={handleGlobalSearch}
                          className="w-full py-2.5 rounded-2xl apple-inset text-xs font-semibold text-[#0071e3] flex items-center justify-center space-x-1.5"
                        >
                          {searchingGlobal ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Globe className="w-3.5 h-3.5" />
                          )}
                          <span>Search Global Foods (Open Food Facts)</span>
                        </button>
                      )}
                    </div>
                  </>
                )}

                {pickerTab === 'recent' && (
                  <div className="flex-1 overflow-y-auto space-y-1.5">
                    {recent.length === 0 ? (
                      <div className="text-center text-xs text-[#6e6e73] py-6">No recent foods yet.</div>
                    ) : (
                      recent.map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => handleLogRecent(r)}
                          className="w-full text-left apple-inset rounded-2xl p-3 flex items-center justify-between"
                        >
                          <div>
                            <div className="text-xs font-bold">{r.name}</div>
                            <div className="text-[10px] text-[#6e6e73]">{r.servingLabel}</div>
                          </div>
                          <span className="text-xs font-bold text-[#0071e3]">{r.calories} kcal</span>
                        </button>
                      ))
                    )}
                  </div>
                )}

                {pickerTab === 'meals' && (
                  <div className="flex-1 overflow-y-auto space-y-2">
                    <button
                      type="button"
                      onClick={() => {
                        setShowMealBuilder(true);
                        setNewMealName('');
                        setNewMealItems([]);
                      }}
                      className="w-full py-2 rounded-xl apple-button-primary text-xs font-bold flex items-center justify-center space-x-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Create Saved Meal</span>
                    </button>

                    {savedMeals.length === 0 ? (
                      <div className="text-center text-xs text-[#6e6e73] py-6">
                        Bundle frequent ingredients into 1-tap Saved Meals.
                      </div>
                    ) : (
                      savedMeals.map((m) => (
                        <div key={m.id} className="apple-inset rounded-2xl p-3 flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => handleLogSavedMeal(m)}
                            className="flex-1 text-left"
                          >
                            <div className="text-xs font-bold">{m.name}</div>
                            <div className="text-[10px] text-[#6e6e73]">
                              {m.totalCalories} kcal · P {m.totalProteinG}g · C {m.totalCarbsG}g · F {m.totalFatG}g
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await api.deleteSavedMeal(m.id);
                              await loadAll(date);
                            }}
                            className="text-[#86868b] hover:text-rose-500 p-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                )}

                {pickerTab === 'custom' && (
                  <form onSubmit={handleCreateCustomFood} className="space-y-2.5 overflow-y-auto">
                    <input
                      type="text"
                      required
                      value={customName}
                      onChange={(e) => setCustomName(e.target.value)}
                      placeholder="Food name"
                      className="w-full apple-inset rounded-xl px-3 py-2 text-xs"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="number"
                        required
                        value={customSize}
                        onChange={(e) => setCustomSize(e.target.value)}
                        placeholder="Serving size (100)"
                        className="apple-inset rounded-xl px-3 py-2 text-xs"
                      />
                      <input
                        type="text"
                        required
                        value={customUnit}
                        onChange={(e) => setCustomUnit(e.target.value)}
                        placeholder="Unit (g / scoop)"
                        className="apple-inset rounded-xl px-3 py-2 text-xs"
                      />
                    </div>
                    <div className="grid grid-cols-4 gap-2">
                      <input
                        type="number"
                        required
                        value={customCal}
                        onChange={(e) => setCustomCal(e.target.value)}
                        placeholder="kcal"
                        className="apple-inset rounded-xl px-2.5 py-2 text-xs"
                      />
                      <input
                        type="number"
                        step="0.1"
                        required
                        value={customPro}
                        onChange={(e) => setCustomPro(e.target.value)}
                        placeholder="P (g)"
                        className="apple-inset rounded-xl px-2.5 py-2 text-xs"
                      />
                      <input
                        type="number"
                        step="0.1"
                        required
                        value={customCarb}
                        onChange={(e) => setCustomCarb(e.target.value)}
                        placeholder="C (g)"
                        className="apple-inset rounded-xl px-2.5 py-2 text-xs"
                      />
                      <input
                        type="number"
                        step="0.1"
                        required
                        value={customFat}
                        onChange={(e) => setCustomFat(e.target.value)}
                        placeholder="F (g)"
                        className="apple-inset rounded-xl px-2.5 py-2 text-xs"
                      />
                    </div>
                    <button type="submit" className="w-full py-2.5 rounded-xl apple-button-primary text-xs font-bold">
                      Save & Select Custom Food
                    </button>
                  </form>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* Saved Meal Builder Modal */}
      {showMealBuilder && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-3">
          <form onSubmit={handleSaveNewMeal} className="w-full max-w-md apple-glass-card rounded-3xl p-5 max-h-[85vh] flex flex-col space-y-3">
            <div className="flex items-center justify-between">
              <div className="apple-inset rounded-2xl px-3 py-2 flex items-center justify-between gap-2">
          <div className="flex items-center space-x-1.5 text-xs font-semibold text-sky-600 dark:text-sky-400">
            <Droplets className="w-3.5 h-3.5" />
            <span>
              {consumed.waterMl} / {targets.waterMl} ml
            </span>
          </div>
          <div className="flex items-center space-x-1.5">
            <button
              type="button"
              disabled={consumed.waterMl <= 0}
              onClick={async () => {
                triggerHaptic('light');
                await api.addWater(-250, date);
                await loadAll(date);
                onNutritionUpdated();
              }}
              title="Reverse 250ml"
              className="px-2 py-1 rounded-lg bg-rose-500/10 text-rose-500 text-[11px] font-bold flex items-center space-x-0.5 apple-press disabled:opacity-40"
            >
              <Minus className="w-3 h-3" />
              <span>250</span>
            </button>
            <button
              type="button"
              onClick={async () => {
                triggerHaptic('light');
                await api.addWater(250, date);
                await loadAll(date);
                onNutritionUpdated();
              }}
              className="px-2 py-1 rounded-lg bg-sky-500/15 text-sky-600 dark:text-sky-400 text-[11px] font-bold flex items-center space-x-0.5 apple-press"
            >
              <Plus className="w-3 h-3" />
              <span>250</span>
            </button>
            <button
              type="button"
              onClick={async () => {
                triggerHaptic('light');
                await api.addWater(500, date);
                await loadAll(date);
                onNutritionUpdated();
              }}
              className="px-2 py-1 rounded-lg bg-sky-500/15 text-sky-600 dark:text-sky-400 text-[11px] font-bold flex items-center space-x-0.5 apple-press"
            >
              <Plus className="w-3 h-3" />
              <span>500</span>
            </button>
          </div>
        </div>

        <div className="flex items-center space-x-2">
                <UtensilsCrossed className="w-4 h-4 text-[#0071e3]" />
                <h3 className="text-sm font-bold">Build Saved Meal</h3>
              </div>
              <button type="button" onClick={() => setShowMealBuilder(false)}>
                <X className="w-4 h-4 text-[#86868b]" />
              </button>
            </div>
            <input
              type="text"
              required
              value={newMealName}
              onChange={(e) => setNewMealName(e.target.value)}
              placeholder="Meal Name (e.g. Morning Protein Oats)"
              className="w-full apple-inset rounded-xl px-3 py-2 text-xs"
            />
            {newMealItems.length > 0 && (
              <div className="apple-inset rounded-2xl p-2.5 space-y-1 max-h-32 overflow-y-auto">
                {newMealItems.map((it, idx) => (
                  <div key={idx} className="flex items-center justify-between text-xs">
                    <span className="truncate">{it.name} ({it.calories} kcal)</span>
                    <button
                      type="button"
                      onClick={() => setNewMealItems((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-rose-500 ml-2"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
                <div className="text-[11px] font-bold text-[#0071e3] pt-1 border-t border-black/5 dark:border-white/5">
                  Total: {Math.round(newMealItems.reduce((s, i) => s + i.calories, 0))} kcal ·{' '}
                  {Math.round(newMealItems.reduce((s, i) => s + i.proteinG, 0))}g P
                </div>
              </div>
            )}
            <input
              type="text"
              value={mealSearchQ}
              onChange={(e) => setMealSearchQ(e.target.value)}
              placeholder="Search ingredients to add..."
              className="w-full apple-inset rounded-xl px-3 py-2 text-xs"
            />
            <div className="flex-1 overflow-y-auto space-y-1.5">
              {foods
                .filter((f) => !mealSearchQ.trim() || f.name.toLowerCase().includes(mealSearchQ.toLowerCase()))
                .map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() =>
                      setNewMealItems((prev) => [
                        ...prev,
                        {
                          foodId: f.id,
                          name: f.name,
                          servings: 1,
                          calories: f.calories,
                          proteinG: f.proteinG,
                          carbsG: f.carbsG,
                          fatG: f.fatG,
                        },
                      ])
                    }
                    className="w-full text-left apple-inset rounded-xl px-3 py-2 text-xs flex items-center justify-between"
                  >
                    <span className="truncate">{f.name}</span>
                    <span className="text-[#0071e3] font-semibold shrink-0">+ {f.calories} kcal</span>
                  </button>
                ))}
            </div>
            <button
              type="submit"
              disabled={!newMealName.trim() || newMealItems.length === 0}
              className="w-full py-2.5 rounded-xl apple-button-primary text-xs font-bold disabled:opacity-50"
            >
              Save Meal
            </button>
          </form>
        </div>
      )}

      {/* Quick Add Modal */}
      {showQuickAdd && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={handleQuickAdd} className="w-full max-w-sm apple-glass-card rounded-3xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="apple-inset rounded-2xl px-3 py-2 flex items-center justify-between gap-2">
          <div className="flex items-center space-x-1.5 text-xs font-semibold text-sky-600 dark:text-sky-400">
            <Droplets className="w-3.5 h-3.5" />
            <span>
              {consumed.waterMl} / {targets.waterMl} ml
            </span>
          </div>
          <div className="flex items-center space-x-1.5">
            <button
              type="button"
              disabled={consumed.waterMl <= 0}
              onClick={async () => {
                triggerHaptic('light');
                await api.addWater(-250, date);
                await loadAll(date);
                onNutritionUpdated();
              }}
              title="Reverse 250ml"
              className="px-2 py-1 rounded-lg bg-rose-500/10 text-rose-500 text-[11px] font-bold flex items-center space-x-0.5 apple-press disabled:opacity-40"
            >
              <Minus className="w-3 h-3" />
              <span>250</span>
            </button>
            <button
              type="button"
              onClick={async () => {
                triggerHaptic('light');
                await api.addWater(250, date);
                await loadAll(date);
                onNutritionUpdated();
              }}
              className="px-2 py-1 rounded-lg bg-sky-500/15 text-sky-600 dark:text-sky-400 text-[11px] font-bold flex items-center space-x-0.5 apple-press"
            >
              <Plus className="w-3 h-3" />
              <span>250</span>
            </button>
            <button
              type="button"
              onClick={async () => {
                triggerHaptic('light');
                await api.addWater(500, date);
                await loadAll(date);
                onNutritionUpdated();
              }}
              className="px-2 py-1 rounded-lg bg-sky-500/15 text-sky-600 dark:text-sky-400 text-[11px] font-bold flex items-center space-x-0.5 apple-press"
            >
              <Plus className="w-3 h-3" />
              <span>500</span>
            </button>
          </div>
        </div>

        <div className="flex items-center space-x-2">
                <Flame className="w-4 h-4 text-[#0071e3]" />
                <h3 className="text-sm font-bold">Quick Add Calories</h3>
              </div>
              <button type="button" onClick={() => setShowQuickAdd(false)}>
                <X className="w-4 h-4 text-[#86868b]" />
              </button>
            </div>
            <select
              value={quickMeal}
              onChange={(e) => setQuickMeal(e.target.value as MealType)}
              className="w-full apple-inset rounded-xl px-3 py-2 text-xs capitalize"
            >
              {MEAL_SECTIONS.map((m) => (
                <option key={m.id} value={m.id}>{m.label}</option>
              ))}
            </select>
            <input
              type="text"
              value={quickName}
              onChange={(e) => setQuickName(e.target.value)}
              placeholder="Label (optional, e.g. Restaurant Lunch)"
              className="w-full apple-inset rounded-xl px-3 py-2 text-xs"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                required
                value={quickCal}
                onChange={(e) => setQuickCal(e.target.value)}
                placeholder="Calories (kcal)"
                className="apple-inset rounded-xl px-3 py-2 text-xs"
              />
              <input
                type="number"
                step="0.1"
                value={quickProtein}
                onChange={(e) => setQuickProtein(e.target.value)}
                placeholder="Protein (g)"
                className="apple-inset rounded-xl px-3 py-2 text-xs"
              />
              <input
                type="number"
                step="0.1"
                value={quickCarbs}
                onChange={(e) => setQuickCarbs(e.target.value)}
                placeholder="Carbs (g)"
                className="apple-inset rounded-xl px-3 py-2 text-xs"
              />
              <input
                type="number"
                step="0.1"
                value={quickFat}
                onChange={(e) => setQuickFat(e.target.value)}
                placeholder="Fat (g)"
                className="apple-inset rounded-xl px-3 py-2 text-xs"
              />
            </div>
            <button type="submit" className="w-full py-2.5 rounded-xl apple-button-primary text-xs font-bold">
              Add Entry
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
