import { Reminders } from "./prep";
import { useState } from "react";
import { Heart, Star, Clock3, ChefHat, BookOpen } from "lucide-react";
import {
  Card,
  Title,
  Button,
  Empty,
  Field,
  Select,
  Check,
  Form,
  Sheet,
  WeekNav,
  useApp,
  usePeriod,
  useSearch,
  portion,
  val,
  type Modal,
} from "./shared";
import { find, type Entity } from "@/lib/model";
import { fmt, shift } from "@/lib/dates";
import { deductions } from "@/lib/actions";
import { Plate } from "./art";
import { MealRow } from "./home";
export function Meals() {
  const { d, day, go } = useApp(),
    { start, end, w } = usePeriod();
  const days = [];
  for (let date = start; date <= end; date = shift(date, 1)) days.push(date);
  return (
    <div className="stack">
      <div className="row wrap">
        <WeekNav />
        <Button variant="outline" onClick={() => go("Recipe book")}>
          <BookOpen />
          Recipe book
        </Button>
      </div>
      {w && <Reminders week={w.id} />}
      {!w || !d.meals.some((m) => m.week === w.id) ? (
        <Card>
          <Empty>
            No meals in this period
            <Button onClick={() => go("Import & export")}>Import weekly plan</Button>
          </Empty>
        </Card>
      ) : (
        <div className="calendar">
          {days.map((date) => (
            <Card key={date} cls={date === day ? "today" : ""}>
              <Title>{fmt(date, { weekday: "long", month: "short", day: "numeric" })}</Title>
              {w && <Reminders week={w.id} date={date} />}
              {["breakfast", "lunch", "dinner", "snack"].map((type) => {
                const meals = d.meals.filter((m) => m.date === date && m.mealType === type);
                return meals.length ? (
                  meals.map((m) => <MealRow key={m.id} m={m} />)
                ) : type === "snack" ? null : (
                  <p className="line capitalize" key={type}>
                    {type} · No plan
                  </p>
                );
              })}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
export function Recipes() {
  const { d, open } = useApp(),
    [fav, set] = useState(false);
  const { search, results } = useSearch(
    d.recipes.filter((r) => !fav || d.reviews.some((x) => x.id === r.id && x.favorite)),
    (r) =>
      [
        r.name,
        r.cuisine,
        ...r.dietaryTags,
        ...d.ingredients.filter((i) => i.recipeId === r.id).map((i) => i.name),
      ].join(" "),
  );
  return (
    <div className="stack">
      <div className="row">
        {search}
        <Button variant={fav ? "default" : "outline"} onClick={() => set(!fav)}>
          <Heart />
          Favorites
        </Button>
      </div>
      {!results.length && <Empty>No matching recipes</Empty>}
      <div className="calendar">
        {results.map((r) => {
          const review = d.reviews.find((x) => x.id === r.id);
          return (
            <button
              key={r.id}
              className="card text-left stack"
              onClick={() => open("recipe", r.id)}
            >
              <div className="row">
                {r.imageUrl ? (
                  <span
                    className="plate"
                    style={{ backgroundImage: 'url("' + encodeURI(r.imageUrl) + '")' }}
                  />
                ) : (
                  <Plate id={r.id} />
                )}
                <span className="grow">
                  <h2>{r.name}</h2>
                  <small>
                    <Clock3 size={14} />
                    {r.prepMinutes + r.cookMinutes} min{" "}
                    {review?.rating && (
                      <>
                        <Star size={14} />
                        {review.rating}
                      </>
                    )}
                  </small>
                </span>
                {review?.favorite && <Heart />}
              </div>
              <p>{r.description}</p>
              <small>{[r.cuisine, ...r.dietaryTags].filter(Boolean).join(" • ")}</small>
            </button>
          );
        })}
      </div>
    </div>
  );
}
export function FoodDialog({ modal }: { modal: Modal }) {
  const { d } = useApp();
  return modal.kind === "meal" ? (
    <MealEditor m={find(d.meals, modal.id!)} />
  ) : (
    <Recipe r={find(d.recipes, modal.id!)} count={Number(modal.extra) || d.profiles[0].servings} />
  );
}
function MealEditor({ m }: { m: Entity<"meals"> }) {
  const { d, save, open } = useApp(),
    [recipe, select] = useState(m.recipeId),
    [servings, set] = useState(m.servings),
    [status, mark] = useState(m.status);
  const w = find(d.weeks, m.week),
    parts = deductions(d, recipe, servings);
  return (
    <Sheet title="Edit meal">
      <Form
        submit="Save meal"
        send={async (f) => {
          if (
            (await save(
              {
                type: "meal",
                id: m.id,
                date: val(f, "date"),
                recipeId: recipe,
                servings,
                status,
                notes: val(f, "notes"),
                deduct: f.has("deduct"),
              },
              "Meal saved",
            )) &&
            status === "completed"
          )
            open("recipe", recipe, undefined, String(servings));
        }}
      >
        <Select
          title="Recipe"
          disabled={m.consumed}
          value={recipe}
          onChange={(e) => {
            select(e.target.value);
            mark(e.target.value === m.originalRecipeId ? "planned" : "replaced");
          }}
        >
          {d.recipes.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </Select>
        <Button
          type="button"
          variant="outline"
          onClick={() => open("recipe", recipe, undefined, String(servings))}
        >
          <ChefHat />
          Open recipe
        </Button>
        <div className="pair">
          <Field
            title="Meal date"
            name="date"
            type="date"
            defaultValue={m.date}
            min={w.start}
            max={w.end}
          />
          <Field
            title="Servings"
            type="number"
            min={1}
            value={servings || ""}
            disabled={m.consumed}
            onChange={(e) => set(+e.target.value)}
          />
        </div>
        <Select
          title="Meal status"
          value={status}
          onChange={(e) => mark(e.target.value as typeof status)}
        >
          {[
            "planned",
            "completed",
            "skipped",
            ...(recipe !== m.originalRecipeId ? ["replaced"] : []),
          ].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </Select>
        <label>
          Meal notes
          <textarea name="notes" defaultValue={m.notes} />
        </label>
        {m.consumed ? (
          <p>Stock already deducted. Use Pantry for corrections.</p>
        ) : (
          status === "completed" &&
          (parts.length ? (
            <>
              <Check title="Deduct available ingredients from pantry" name="deduct" />
              {parts.map((p, i) => {
                const lot = find(d.inventory, p.stock);
                return (
                  <small key={i}>
                    {find(d.products, lot.productId).name} • {portion(p.quantity)} {lot.unit} from{" "}
                    {lot.location}
                  </small>
                );
              })}
            </>
          ) : (
            <p>No matching ingredients in stock.</p>
          ))
        )}
      </Form>
    </Sheet>
  );
}
function Recipe({ r, count }: { r: Entity<"recipes">; count: number }) {
  const { d, save } = useApp(),
    [servings, set] = useState(count),
    [cook, mode] = useState(false);
  const rev = d.reviews.find((x) => x.recipeId === r.id);
  const rate =
    !!rev?.rating || d.meals.some((m) => m.status === "completed" && m.recipeId === r.id);
  return (
    <Sheet title={r.name}>
      <div className={"stack " + (cook ? "cooking" : "")}>
        {!cook && (
          <>
            <p>{r.description}</p>
            <small>
              {r.cuisine} • Prep {r.prepMinutes} min • Cook {r.cookMinutes} min
            </small>
            <small>{r.dietaryTags.join(" / ")}</small>
            {r.nutrition && (
              <p>
                {Object.entries(r.nutrition)
                  .map(([k, v]) => k + " " + v)
                  .join(" • ")}
              </p>
            )}
          </>
        )}
        <Button variant="outline" onClick={() => mode(!cook)}>
          <ChefHat />
          {cook ? "Exit cooking mode" : "Cooking mode"}
        </Button>
        <Field
          title="Servings"
          type="number"
          min={1}
          value={servings || ""}
          onChange={(e) => set(+e.target.value)}
        />
        <h3>Ingredients</h3>
        {d.ingredients
          .filter((i) => i.recipeId === r.id)
          .sort((a, b) => a.position - b.position)
          .map((i) => (
            <div className="row" key={i.id}>
              <span>
                {i.name}
                <small>{i.preparationNotes}</small>
              </span>
              <b>
                {portion((i.quantity * servings) / r.servings)} {i.unit}
              </b>
            </div>
          ))}
        <Reminders recipeId={r.id} />
        <h3>Instructions</h3>
        {r.preparationNotes && <p>{r.preparationNotes}</p>}
        {r.instructions.map((s, i) => (
          <Check key={i} title={i + 1 + ". " + s} />
        ))}
        {!cook && (
          <Form
            submit="Save recipe preferences"
            send={(f) =>
              save({
                type: "review",
                recipeId: r.id,
                notes: val(f, "notes"),
                rating: +val(f, "rating") || null,
                favorite: f.has("favorite"),
              })
            }
          >
            <Check title="Favorite" name="favorite" defaultChecked={rev?.favorite} />
            {rate ? (
              <Select title="Your rating" name="rating" defaultValue={rev?.rating ?? 0}>
                <option value={0}>Unrated</option>
                {[1, 2, 3, 4, 5].map((i) => (
                  <option key={i} value={i}>
                    {"★".repeat(i)}
                  </option>
                ))}
              </Select>
            ) : (
              <p>Complete a meal to rate this recipe.</p>
            )}
            <label>
              Personal notes
              <textarea name="notes" defaultValue={rev?.notes} />
            </label>
          </Form>
        )}
      </div>
    </Sheet>
  );
}
