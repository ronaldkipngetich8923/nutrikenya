# Real deliverable files

Drop a product's real file here named `<slug>.<ext>` (e.g. `keto-meal-plan.pdf`)
and `db/seed.js` will use it instead of the auto-generated placeholder the
next time the server boots -- no admin upload needed, and it survives
Render restarts/redeploys since it's committed to the repo (this repo is
private, so that's safe for paid content).

Current slugs still needing a real file:
- 20-kenyan-protein-meals
- 21-day-flat-tummy
- keto-meal-plan
- pregnancy-meal-plan
- 14-day-no-starch-no-sugar
- 90-day-kenya-body-reset

`30-day-calorie-deficit` is already filled in (the Maisha Foods PLR PDF).
`fitness-starter-bundle` doesn't need its own file -- it delivers its two
child products' files automatically.
