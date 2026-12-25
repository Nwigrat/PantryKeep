# Weekly file contracts · 1.0 and 1.1

Use UTF-8 JSON with one object and no Markdown fences. Amounts are numeric MAD in major units with up to two decimal places. Calendar dates use YYYY-MM-DD in the configured household time zone (default Africa/Casablanca). The app accepts imports up to 1,000,000 bytes.

| Direction | JSON Schema 2020-12 | Complete file |
| --- | --- | --- |
| Planner to PantryKeep | [Import](import-1.0.schema.json) | [Sample plan](example-import.json) |
| PantryKeep to planner | [Export](export-1.0.schema.json) | [Sample results](example-export.json) |
| Planner to PantryKeep 1.1 | [Import](import-1.1.schema.json) | [Sample plan](example-import-1.1.json) |
| PantryKeep to planner 1.1 | [Export](export-1.1.schema.json) | [Sample results](example-export-1.1.json) |

## Instructions for a planner

Return one JSON object conforming to the import contract. Use the string `"1.1"` for plans with preparation or `"1.0"` for plans without it as `schemaVersion` and `"MAD"` for `currency`. Include a stable `weekId`, inclusive start and end dates, store, both weekly budgets, meals, recipes and shoppingList. Use Saturday to Friday by default. Shorter or custom periods of 1–31 days work. Do not overlap another week. A date such as `2027-03-06` works well as an ID.

1. Give each recipe and product a stable identifier of 1–180 letters, digits, underscores or hyphens. Reuse the same product identifier in ingredients and shopping items. Include every referenced recipe in the file, even if already in the library. Set servings to positive integers. Ingredient quantities refer to the recipe's base serving count.
2. Place each meal inside the inclusive dates. Use breakfast, lunch, dinner or snack. A date and type identify a slot unless you supply a unique `entryId`. Supply stable entry IDs for multiple snacks or when a meal must keep its identity across date changes.
3. Include one list entry per product. `packageQuantity` is the amount in one package. `packagesRequired` is a positive integer. `requiredQuantity` is optional and uses the package unit. If omitted the app displays the total packaged amount. Multiply price per package by package count to obtain the estimated total exactly. Use centimes during calculation. Estimates and budgets must be nonnegative. Set `priceCheckedDate` only when known.
4. Supported units are `g`, `kg`, `ml`, `cl`, `l`, `L`, `piece`, `pieces`, `unit`, `pcs`, `each`, `dozen`, `pack`, `can`, `bunch`, `tbsp`, `tsp`, `cup`, `slice`, `bottle`, `box` and `jar`. No density or cooking conversions are assumed. Use compatible units for automatic pantry deductions.
5. Optional fields include brand, barcode as a string, aliases, HTTPS priceSourceUrl, recipe cuisine, nutrition as a map of numbers or strings, preparationNotes, dietaryTags and HTTPS imageUrl. Omit unknown optional fields. Do not add properties outside the contract.
6. Account for available pantry stock once when preparing the list. The app leaves imported quantities intact. Do not create fictional confirmed purchases or include financial identifiers, passwords or credentials.

The JSON schemas describe the structure. The [runtime validator](../lib/contract.ts) additionally checks calendar ranges, references, uniqueness and exact totals. Import requires preview and confirmation. Repeating the current plan is rejected without writing. Updating the same week preserves edited and completed meals, reviews, checked cart entries, confirmed purchases and historical import snapshots. Shared recipes and catalogue metadata are updated by ID. Use a new recipe ID for a substantively different recipe.

## Preparation in 1.1

Add one required `postShoppingPlan` object. Include shoppingDate during the plan or one day before, a summary, storageGuidance, tasks and an array of HTTPS sourceUrls. Empty arrays are allowed for unused collections. Keep instructions in the planner and progress in PantryKeep.

- Provide at most one guide per shopping productId. Include high or normal priority, a location (refrigerator, freezer, pantry, room-temperature or mixed), nonempty instructions and optional portions. Each portion needs a unique id, quantity, unit, location and mealRef. Sum compatible portions against packageQuantity times packagesRequired. Mixed g/kg and ml/cl/L are allowed.
- A meal reference matches date, mealType and recipeId together. Portions cannot target meals before shopping. Tasks run from shoppingDate through endDate and no later than their linked meals. Use stable task IDs within a week. Reuse the ID for a correction and assign a new ID when the task changes meaning.
- Tasks include title, phase (store, prep, thaw or check), scheduledDate, timeOfDay (after-shopping, morning, evening or before-meal), priority, estimatedMinutes, productIds, mealRefs and instructions. All linked products must occur on the shopping list. Reimporting a week updates the instructions and keeps completion history by weekId and task id.

## Reading feedback

**Weekly feedback JSON** preserves the 1.0 format. **Feedback 1.1 · Prep & receipts** adds optional preparation status and timestamps, storage guidance and planned portions, actualPurchases and receiptTotals. A null plannedProductId means an extra product. A different productId indicates a substitution. Use the exact line total for accounting because effective package prices and normalized prices round to the nearest centime. Line discounts exclude basket adjustments. Receipt totals include other expense categories, fees and all discounts. They overlap the recorded expenses and must not be added again. Drafts, receipt numbers, raw OCR output and photographs are excluded.


- `groceries` contains the weekly limit, total list estimate and confirmed spend for trips linked to this week. `personalSpending` includes carryover in the allowance when enabled.
- `purchases` contains confirmed lines with package size, count, package price, actual total, estimated total for that count, store and purchase date. A missing estimate is null. `unpurchased` includes skipped and still-open products. Unplanned products without estimates have null prices.
- `pantry` is the current stock snapshot by lot, including expiry and location. Do not subtract purchased or consumed quantities from it again.
- `meals` includes planned, completed, skipped and replaced states, original and current recipe IDs, serving counts and notes. Compare the IDs to detect a replacement that has since been completed. `recipes` contains relevant saved ratings and notes.
- `financialSummary` includes each financial cycle touched by the week. Each entry reports the full cycle opening, expenses, net transfers affecting spending, remaining balance and category budgets. Positive savings impact reduces spending cash. A negative remaining amount indicates overspending.

Treat feedback as private. It contains no authentication tokens or account IDs. CSV downloads cover the account's full expense or purchase history. They are separate from the weekly JSON workflow.
