import { cents, decimal, plan } from "./contract";
import { defaults, empty } from "./model";
import { run } from "./actions";
import { shift, weekStart, cycle } from "./dates";
export function sample(day: string) {
  const start = weekStart(day);
  const shoppingList = (
    [
      ["oats", "Rolled oats", "Pantry", 500, "g", 1, 26],
      ["banana", "Bananas", "Fruit and vegetables", 1, "kg", 1, 15.5],
      ["chicken", "Chicken breast", "Meat and poultry", 250, "g", 3, 24.5],
      ["rice", "Basmati rice", "Pantry", 1, "kg", 1, 32],
      ["avocado", "Avocado", "Fruit and vegetables", 1, "piece", 2, 9],
      ["tomato", "Tomatoes", "Fruit and vegetables", 1, "kg", 1, 12],
      ["cucumber", "Cucumber", "Fruit and vegetables", 1, "piece", 2, 4],
      ["feta", "Feta cheese", "Dairy and alternatives", 200, "g", 1, 38.5],
      ["honey", "Honey", "Pantry", 250, "g", 1, 49],
      ["lemon", "Lemons", "Fruit and vegetables", 500, "g", 1, 9],
      ["oil", "Olive oil", "Pantry", 500, "ml", 1, 68],
      ["bread", "Wholegrain bread", "Bakery", 1, "piece", 1, 14],
    ] as const
  ).map(
    ([
      productId,
      name,
      category,
      packageQuantity,
      packageUnit,
      packagesRequired,
      estimatedPricePerPackage,
    ]) => ({
      productId,
      name,
      category,
      packageQuantity,
      packageUnit,
      packagesRequired,
      estimatedPricePerPackage,
      estimatedTotal: decimal(cents(estimatedPricePerPackage) * packagesRequired),
    }),
  );
  function ingredient(productId: string, quantity: number, unit: string) {
    return {
      productId,
      name: shoppingList.find((p) => p.productId === productId)!.name,
      quantity,
      unit,
    };
  }
  const recipes = [
    {
      id: "oat-bowl",
      name: "Banana honey oats",
      description: "Warm oats with sliced banana and a drizzle of honey.",
      prepMinutes: 5,
      cookMinutes: 5,
      servings: 1,
      ingredients: [
        ingredient("oats", 50, "g"),
        ingredient("banana", 100, "g"),
        ingredient("honey", 10, "g"),
      ],
      instructions: [
        "Simmer the oats in 200 ml water until soft.",
        "Slice the banana over the oats and finish with honey.",
      ],
      dietaryTags: ["Dairy-free"],
    },
    {
      id: "rice-bowl",
      name: "Grilled chicken bowl",
      description: "Lemon chicken with rice, avocado and tomato.",
      prepMinutes: 10,
      cookMinutes: 20,
      servings: 1,
      ingredients: [
        ingredient("rice", 75, "g"),
        ingredient("chicken", 150, "g"),
        ingredient("avocado", 0.5, "piece"),
        ingredient("tomato", 80, "g"),
        ingredient("lemon", 30, "g"),
      ],
      instructions: [
        "Cook the rice following the pack instructions.",
        "Season chicken with lemon and grill until fully cooked.",
        "Slice the chicken and serve with rice, diced tomato and avocado.",
      ],
      dietaryTags: ["Dairy-free"],
    },
    {
      id: "salad",
      name: "Mediterranean salad",
      description: "A crisp salad with feta and lemon dressing.",
      cuisine: "Mediterranean",
      prepMinutes: 15,
      cookMinutes: 0,
      servings: 1,
      ingredients: [
        ingredient("tomato", 100, "g"),
        ingredient("cucumber", 1, "piece"),
        ingredient("feta", 50, "g"),
        ingredient("oil", 15, "ml"),
        ingredient("lemon", 30, "g"),
      ],
      instructions: [
        "Dice the tomato and cucumber.",
        "Whisk lemon juice with olive oil.",
        "Toss the vegetables in dressing and crumble feta on top.",
      ],
      dietaryTags: ["Vegetarian"],
    },
  ];
  return plan.parse({
    schemaVersion: "1.0",
    weekId: start,
    startDate: start,
    endDate: shift(start, 6),
    currency: "MAD",
    store: "Marjane Mohammedia",
    priceCheckedDate: start,
    budget: { groceries: 480, personalSpending: 320 },
    shoppingList,
    recipes,
    meals: recipes.map((r, i) => ({
      date: day,
      mealType: ["breakfast", "lunch", "dinner"][i],
      recipeId: r.id,
      servings: 1,
    })),
  });
}
export function demo(day: string) {
  const { start } = cycle(day, 25);
  let d = run(empty(), {
    type: "settings",
    profile: { ...defaults, name: "Sam" },
    budget: {
      start,
      opening: 960000,
      allocations: Object.entries({
        groceries: 195000,
        "personal-spending": 125000,
        fuel: 85000,
        "emergency-buffer": 100000,
        rent: 280000,
        utilities: 55000,
        gym: 30000,
        "internet-and-phone": 27000,
      }).map(([category, amount]) => ({ category, amount })),
    },
  });
  for (const [category, name, amount] of [
    ["rent", "Apartment", 280000],
    ["personal-spending", "Weekend outing", 47500],
    ["fuel", "Service station", 21000],
    ["groceries", "Market", 78450],
  ] as const)
    d = run(d, { type: "expense", date: start, category, name, amount });
  d = run(d, { type: "goal", name: "Summer getaway", target: 800000, due: shift(day, 150) });
  d = run(d, {
    type: "transfer",
    goal: d.goals[0].id,
    amount: 460000,
    withdraw: false,
    date: start,
    excluded: true,
  });
  for (const [category, name, amount, n] of [
    ["utilities", "Electricity & water", 42000, 3],
    ["internet-and-phone", "Internet & phone", 27000, 5],
    ["gym", "Gym membership", 30000, 8],
  ] as const)
    d = run(d, {
      type: "recurring",
      name,
      category,
      amount,
      day: Number(shift(day, n).slice(-2)),
      start: day,
      goal: null,
      excluded: false,
    });
  return run(d, { type: "import", plan: sample(day), filename: "sample-week.json" });
}
