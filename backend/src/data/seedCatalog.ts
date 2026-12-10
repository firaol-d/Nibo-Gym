import type { Exercise, FoodItem, Routine } from "../types/domain.js";

export const SEEDED_EXERCISES: Exercise[] = [
  // Chest
  { id: "ex-bench-barbell", name: "Barbell Bench Press", muscleGroup: "Chest", equipment: "Barbell", instructions: "Retract shoulder blades, lower bar to mid-chest, press explosively.", isCustom: false },
  { id: "ex-incline-db", name: "Incline Dumbbell Press", muscleGroup: "Chest", equipment: "Dumbbell", instructions: "Set bench to 30 degrees, control eccentric, press above upper chest.", isCustom: false },
  { id: "ex-cable-fly", name: "Cable Chest Fly", muscleGroup: "Chest", equipment: "Cable", instructions: "Slight elbow bend, bring hands together at sternum height.", isCustom: false },
  { id: "ex-dips-chest", name: "Weighted Chest Dips", muscleGroup: "Chest", equipment: "Bodyweight", instructions: "Lean slightly forward, descend until shoulders pass elbows.", isCustom: false },
  { id: "ex-pec-deck", name: "Pec Deck Machine", muscleGroup: "Chest", equipment: "Machine", instructions: "Keep chest proud and squeeze inner pecs at peak contraction.", isCustom: false },

  // Back
  { id: "ex-deadlift", name: "Conventional Deadlift", muscleGroup: "Back", equipment: "Barbell", instructions: "Brace core, pull slack out of bar, drive through mid-foot.", isCustom: false },
  { id: "ex-pullup", name: "Pull-Ups", muscleGroup: "Back", equipment: "Bodyweight", instructions: "Full dead hang at bottom, pull chest toward bar.", isCustom: false },
  { id: "ex-lat-pulldown", name: "Lat Pulldown", muscleGroup: "Back", equipment: "Cable", instructions: "Drive elbows down toward hips without excessive swing.", isCustom: false },
  { id: "ex-barbell-row", name: "Barbell Bent-Over Row", muscleGroup: "Back", equipment: "Barbell", instructions: "Hinge at 45 degrees, row bar to lower ribs.", isCustom: false },
  { id: "ex-seated-cable-row", name: "Seated Cable Row", muscleGroup: "Back", equipment: "Cable", instructions: "Keep torso upright, squeeze shoulder blades together.", isCustom: false },
  { id: "ex-db-row", name: "Single-Arm Dumbbell Row", muscleGroup: "Back", equipment: "Dumbbell", instructions: "Pull dumbbell toward hip with full lat stretch at bottom.", isCustom: false },

  // Legs
  { id: "ex-squat", name: "Barbell Back Squat", muscleGroup: "Legs", equipment: "Barbell", instructions: "Brace core, break at hips and knees, reach parallel or below.", isCustom: false },
  { id: "ex-rdl", name: "Romanian Deadlift", muscleGroup: "Legs", equipment: "Barbell", instructions: "Push hips back with soft knees until deep hamstring stretch.", isCustom: false },
  { id: "ex-leg-press", name: "Leg Press", muscleGroup: "Legs", equipment: "Machine", instructions: "Keep lower back pinned to pad, drive evenly through feet.", isCustom: false },
  { id: "ex-bulgarian-split", name: "Bulgarian Split Squat", muscleGroup: "Legs", equipment: "Dumbbell", instructions: "Drop rear knee down under control, drive through front heel.", isCustom: false },
  { id: "ex-leg-curl", name: "Lying / Seated Leg Curl", muscleGroup: "Legs", equipment: "Machine", instructions: "Control the negative for 2 seconds on every rep.", isCustom: false },
  { id: "ex-leg-ext", name: "Leg Extension", muscleGroup: "Legs", equipment: "Machine", instructions: "Pause briefly at top lockout for maximal quad tension.", isCustom: false },
  { id: "ex-calf-raise", name: "Standing Calf Raise", muscleGroup: "Legs", equipment: "Machine", instructions: "Full stretch at bottom for 1 second before pressing onto toes.", isCustom: false },

  // Shoulders
  { id: "ex-ohp", name: "Overhead Barbell Press", muscleGroup: "Shoulders", equipment: "Barbell", instructions: "Squeeze glutes, press bar straight overhead in line with ears.", isCustom: false },
  { id: "ex-db-shoulder", name: "Seated Dumbbell Shoulder Press", muscleGroup: "Shoulders", equipment: "Dumbbell", instructions: "Lower dumbbells to ear level and press without locking out hard.", isCustom: false },
  { id: "ex-lateral-raise", name: "Dumbbell Lateral Raise", muscleGroup: "Shoulders", equipment: "Dumbbell", instructions: "Lead with elbows, raise to shoulder height with minimal momentum.", isCustom: false },
  { id: "ex-face-pull", name: "Cable Face Pull", muscleGroup: "Shoulders", equipment: "Cable", instructions: "Pull rope toward forehead while externally rotating shoulders.", isCustom: false },
  { id: "ex-rear-delt-fly", name: "Reverse Pec Deck / Rear Delt Fly", muscleGroup: "Shoulders", equipment: "Machine", instructions: "Sweep arms wide using rear delts rather than traps.", isCustom: false },

  // Arms
  { id: "ex-barbell-curl", name: "Barbell / EZ-Bar Curl", muscleGroup: "Arms", equipment: "Barbell", instructions: "Pin elbows to sides, curl smoothly without swinging torso.", isCustom: false },
  { id: "ex-hammer-curl", name: "Dumbbell Hammer Curl", muscleGroup: "Arms", equipment: "Dumbbell", instructions: "Neutral grip targeting brachialis and forearms.", isCustom: false },
  { id: "ex-incline-curl", name: "Incline Dumbbell Curl", muscleGroup: "Arms", equipment: "Dumbbell", instructions: "Let arms hang behind torso for deep bicep stretch.", isCustom: false },
  { id: "ex-tricep-pushdown", name: "Cable Tricep Pushdown", muscleGroup: "Arms", equipment: "Cable", instructions: "Keep elbows tucked, extend fully at bottom.", isCustom: false },
  { id: "ex-overhead-tricep", name: "Overhead Cable Tricep Extension", muscleGroup: "Arms", equipment: "Cable", instructions: "Maximize long-head stretch behind head before extending.", isCustom: false },
  { id: "ex-skullcrusher", name: "EZ-Bar Skullcrusher", muscleGroup: "Arms", equipment: "Barbell", instructions: "Lower bar slightly behind forehead, keep elbows stable.", isCustom: false },

  // Core
  { id: "ex-hanging-leg-raise", name: "Hanging Leg Raise", muscleGroup: "Core", equipment: "Bodyweight", instructions: "Curl pelvis upward at top to engage lower abs.", isCustom: false },
  { id: "ex-cable-crunch", name: "Kneeling Cable Crunch", muscleGroup: "Core", equipment: "Cable", instructions: "Flex spine downward using abs, keep hips stationary.", isCustom: false },
  { id: "ex-plank", name: "Weighted Plank (seconds)", muscleGroup: "Core", equipment: "Bodyweight", instructions: "Log duration in reps column (e.g. 60 = 60s). Brace core and glutes.", isCustom: false },

  // Cardio
  { id: "ex-treadmill-incline", name: "Incline Treadmill Walk (min)", muscleGroup: "Cardio", equipment: "Cardio", instructions: "Log duration in reps column and incline/speed in weight column.", isCustom: false },
  { id: "ex-stairmaster", name: "StairMaster Climb (min)", muscleGroup: "Cardio", equipment: "Cardio", instructions: "Log minutes in reps column and level in weight column.", isCustom: false },
];

export function buildStarterRoutines(telegramId: number): Routine[] {
  const now = new Date().toISOString();
  return [
    {
      id: `starter-push-${telegramId}`,
      telegramId,
      name: "Push Day (Chest, Shoulders, Triceps)",
      description: "Classic hypertrophy push split focused on compound pressing and lateral delts.",
      createdAt: now,
      updatedAt: now,
      exercises: [
        { exerciseId: "ex-bench-barbell", exerciseName: "Barbell Bench Press", muscleGroup: "Chest", targetSets: 4, targetReps: "6-8", restSeconds: 150 },
        { exerciseId: "ex-incline-db", exerciseName: "Incline Dumbbell Press", muscleGroup: "Chest", targetSets: 3, targetReps: "8-10", restSeconds: 120 },
        { exerciseId: "ex-db-shoulder", exerciseName: "Seated Dumbbell Shoulder Press", muscleGroup: "Shoulders", targetSets: 3, targetReps: "8-10", restSeconds: 120 },
        { exerciseId: "ex-lateral-raise", exerciseName: "Dumbbell Lateral Raise", muscleGroup: "Shoulders", targetSets: 4, targetReps: "12-15", restSeconds: 60 },
        { exerciseId: "ex-tricep-pushdown", exerciseName: "Cable Tricep Pushdown", muscleGroup: "Arms", targetSets: 3, targetReps: "10-12", restSeconds: 75 },
      ],
    },
    {
      id: `starter-pull-${telegramId}`,
      telegramId,
      name: "Pull Day (Back, Rear Delts, Biceps)",
      description: "Width and thickness back workout paired with rear delt and bicep isolation.",
      createdAt: now,
      updatedAt: now,
      exercises: [
        { exerciseId: "ex-lat-pulldown", exerciseName: "Lat Pulldown", muscleGroup: "Back", targetSets: 4, targetReps: "8-10", restSeconds: 120 },
        { exerciseId: "ex-barbell-row", exerciseName: "Barbell Bent-Over Row", muscleGroup: "Back", targetSets: 3, targetReps: "6-8", restSeconds: 150 },
        { exerciseId: "ex-seated-cable-row", exerciseName: "Seated Cable Row", muscleGroup: "Back", targetSets: 3, targetReps: "10-12", restSeconds: 90 },
        { exerciseId: "ex-face-pull", exerciseName: "Cable Face Pull", muscleGroup: "Shoulders", targetSets: 3, targetReps: "12-15", restSeconds: 60 },
        { exerciseId: "ex-barbell-curl", exerciseName: "Barbell / EZ-Bar Curl", muscleGroup: "Arms", targetSets: 3, targetReps: "8-12", restSeconds: 75 },
      ],
    },
    {
      id: `starter-legs-${telegramId}`,
      telegramId,
      name: "Leg Day (Quads, Hamstrings, Calves)",
      description: "Balanced lower-body strength and hypertrophy session.",
      createdAt: now,
      updatedAt: now,
      exercises: [
        { exerciseId: "ex-squat", exerciseName: "Barbell Back Squat", muscleGroup: "Legs", targetSets: 4, targetReps: "5-8", restSeconds: 180 },
        { exerciseId: "ex-rdl", exerciseName: "Romanian Deadlift", muscleGroup: "Legs", targetSets: 3, targetReps: "8-10", restSeconds: 150 },
        { exerciseId: "ex-leg-press", exerciseName: "Leg Press", muscleGroup: "Legs", targetSets: 3, targetReps: "10-12", restSeconds: 120 },
        { exerciseId: "ex-leg-curl", exerciseName: "Lying / Seated Leg Curl", muscleGroup: "Legs", targetSets: 3, targetReps: "10-12", restSeconds: 75 },
        { exerciseId: "ex-calf-raise", exerciseName: "Standing Calf Raise", muscleGroup: "Legs", targetSets: 4, targetReps: "12-15", restSeconds: 60 },
      ],
    },
  ];
}

export const SEEDED_FOODS: FoodItem[] = [
  // Proteins
  { id: "food-chicken-breast", name: "Chicken Breast (Cooked)", servingSize: 100, servingUnit: "g", calories: 165, proteinG: 31, carbsG: 0, fatG: 3.6, isCustom: false },
  { id: "food-lean-beef", name: "Lean Beef / Steak (Cooked)", servingSize: 100, servingUnit: "g", calories: 217, proteinG: 26, carbsG: 0, fatG: 12, isCustom: false },
  { id: "food-eggs-whole", name: "Whole Egg (Large)", servingSize: 1, servingUnit: "egg (50g)", calories: 72, proteinG: 6.3, carbsG: 0.4, fatG: 4.8, isCustom: false },
  { id: "food-egg-whites", name: "Egg Whites", servingSize: 100, servingUnit: "g", calories: 52, proteinG: 11, carbsG: 0.7, fatG: 0.2, isCustom: false },
  { id: "food-whey-scoop", name: "Whey Protein Isolate", servingSize: 30, servingUnit: "g (1 scoop)", calories: 120, proteinG: 25, carbsG: 2, fatG: 1, isCustom: false },
  { id: "food-salmon", name: "Salmon Fillet (Cooked)", servingSize: 100, servingUnit: "g", calories: 206, proteinG: 22, carbsG: 0, fatG: 12.4, isCustom: false },
  { id: "food-tuna-can", name: "Tuna in Water (Drained)", servingSize: 100, servingUnit: "g", calories: 116, proteinG: 26, carbsG: 0, fatG: 1, isCustom: false },
  { id: "food-greek-yogurt", name: "Greek Yogurt (0% Fat)", servingSize: 170, servingUnit: "g (1 cup)", calories: 100, proteinG: 17, carbsG: 6, fatG: 0.4, isCustom: false },
  { id: "food-cottage-cheese", name: "Low-Fat Cottage Cheese", servingSize: 100, servingUnit: "g", calories: 82, proteinG: 11, carbsG: 4.3, fatG: 2.3, isCustom: false },
  { id: "food-tilapia", name: "Tilapia / White Fish", servingSize: 100, servingUnit: "g", calories: 128, proteinG: 26, carbsG: 0, fatG: 2.7, isCustom: false },
  { id: "food-lentils", name: "Cooked Lentils (Misir)", servingSize: 100, servingUnit: "g", calories: 116, proteinG: 9, carbsG: 20, fatG: 0.4, isCustom: false },

  // Carbs & Staples
  { id: "food-white-rice", name: "White Rice (Cooked)", servingSize: 100, servingUnit: "g", calories: 130, proteinG: 2.7, carbsG: 28, fatG: 0.3, isCustom: false },
  { id: "food-brown-rice", name: "Brown Rice (Cooked)", servingSize: 100, servingUnit: "g", calories: 123, proteinG: 2.7, carbsG: 25.6, fatG: 1, isCustom: false },
  { id: "food-oats", name: "Rolled Oats (Dry)", servingSize: 50, servingUnit: "g (1/2 cup)", calories: 190, proteinG: 6.5, carbsG: 34, fatG: 3.4, isCustom: false },
  { id: "food-sweet-potato", name: "Sweet Potato (Baked)", servingSize: 100, servingUnit: "g", calories: 90, proteinG: 2, carbsG: 21, fatG: 0.2, isCustom: false },
  { id: "food-pasta", name: "Pasta (Cooked)", servingSize: 100, servingUnit: "g", calories: 158, proteinG: 5.8, carbsG: 31, fatG: 0.9, isCustom: false },
  { id: "food-bread-slice", name: "Whole Wheat Bread", servingSize: 1, servingUnit: "slice (32g)", calories: 80, proteinG: 4, carbsG: 14, fatG: 1.1, isCustom: false },
  { id: "food-injera", name: "Teff Injera", servingSize: 100, servingUnit: "g (~1/3 piece)", calories: 156, proteinG: 4.9, carbsG: 31, fatG: 1, isCustom: false },
  { id: "food-shiro", name: "Shiro Wot", servingSize: 150, servingUnit: "g (1 bowl)", calories: 185, proteinG: 9, carbsG: 22, fatG: 6.5, isCustom: false },
  { id: "food-beef-tibs", name: "Beef Tibs (Pan-Seared)", servingSize: 150, servingUnit: "g", calories: 295, proteinG: 31, carbsG: 4, fatG: 17, isCustom: false },

  // Fruits & Veg
  { id: "food-banana", name: "Banana (Medium)", servingSize: 1, servingUnit: "banana (118g)", calories: 105, proteinG: 1.3, carbsG: 27, fatG: 0.4, isCustom: false },
  { id: "food-apple", name: "Apple (Medium)", servingSize: 1, servingUnit: "apple (182g)", calories: 95, proteinG: 0.5, carbsG: 25, fatG: 0.3, isCustom: false },
  { id: "food-blueberries", name: "Blueberries", servingSize: 100, servingUnit: "g", calories: 57, proteinG: 0.7, carbsG: 14.5, fatG: 0.3, isCustom: false },
  { id: "food-broccoli", name: "Steamed Broccoli", servingSize: 100, servingUnit: "g", calories: 35, proteinG: 2.4, carbsG: 7.2, fatG: 0.4, isCustom: false },
  { id: "food-avocado", name: "Avocado", servingSize: 100, servingUnit: "g (~1/2 medium)", calories: 160, proteinG: 2, carbsG: 8.5, fatG: 14.7, isCustom: false },

  // Fats, Dairy & Drinks
  { id: "food-peanut-butter", name: "Peanut Butter", servingSize: 32, servingUnit: "g (2 tbsp)", calories: 190, proteinG: 7, carbsG: 7, fatG: 16, isCustom: false },
  { id: "food-almonds", name: "Almonds", servingSize: 28, servingUnit: "g (~23 nuts)", calories: 164, proteinG: 6, carbsG: 6, fatG: 14, isCustom: false },
  { id: "food-olive-oil", name: "Extra Virgin Olive Oil", servingSize: 14, servingUnit: "g (1 tbsp)", calories: 119, proteinG: 0, carbsG: 0, fatG: 13.5, isCustom: false },
  { id: "food-milk-whole", name: "Whole Milk", servingSize: 240, servingUnit: "ml (1 cup)", calories: 149, proteinG: 8, carbsG: 12, fatG: 8, isCustom: false },
  { id: "food-milk-skim", name: "Skim / Low-Fat Milk", servingSize: 240, servingUnit: "ml (1 cup)", calories: 90, proteinG: 8.5, carbsG: 12, fatG: 0.5, isCustom: false },
  { id: "food-dark-chocolate", name: "Dark Chocolate (70%+)", servingSize: 28, servingUnit: "g", calories: 170, proteinG: 2.2, carbsG: 13, fatG: 12, isCustom: false },
  { id: "food-creatine-coffee", name: "Black Coffee / Espresso", servingSize: 1, servingUnit: "cup", calories: 5, proteinG: 0.3, carbsG: 0, fatG: 0, isCustom: false },
];
