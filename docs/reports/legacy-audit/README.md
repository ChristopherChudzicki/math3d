# Legacy-scene migration audit

This checks that legacy math3d-react scenes migrate and display correctly in math3d-next before the math3d.org frontend cutover. It is temporary tooling: delete the code (listed below) a few months after the cutover. Keep this folder as the record of the method and results.

- **How many scenes migrated successfully:** [2026-12-29](2026-12-29-summary.md). Quote this rate, not pass 2's "clean", which counts some improvements as failures and some accepted losses as successes.
- Pass 1, rehydrated-vs-migrated comparison: [spec](2026-10-23-pass1-spec.md); reports [2026-10-23](2026-10-23-pass1.md), [2026-12-05](2026-12-05-pass1.md), [2026-12-08](2026-12-08-pass1.md), [2026-12-15](2026-12-15-pass1.md)
- Pass 2, expression evaluation in both apps: [spec](2026-10-29-pass2-spec.md); reports [2026-11-01](2026-11-01-pass2.md), [2026-11-05](2026-11-05-pass2.md), [2026-12-05](2026-12-05-pass2.md), [2026-12-08](2026-12-08-pass2.md), [2026-12-15](2026-12-15-pass2.md)
- Pass 3, screenshots of a sample in both apps: [below](#running-pass-3), [AI review spec](2026-11-12-pass3-ai-review-spec.md); report [2026-12-15](2026-12-15-pass3.md); tracked in witan project `wp-verify-legacy-scene-migration-before-math3d-org--63f4d1`.
- Pass 4, editing legacy LaTeX in the app's MathLive field: [spec](2026-12-08-pass4-spec.md); reports [2026-12-08](2026-12-08-pass4.md), [2026-12-15](2026-12-15-pass4.md)

## Data

Every generated file is production scene data. Write it under the main checkout's `db-snapshots/legacy-audit/` (gitignored) with absolute paths, and never commit it. Committed reports contain aggregates only. A scene key grants access to an unlisted scene, so reports never include keys.

| File                       | Written by                                                   | One line per legacy scene, in `LegacyScene.id` order                                                                                                                |
| -------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `legacy.jsonl`             | `export_legacy_audit`                                        | `{key, times_accessed, dehydrated, migrated: {items, item_order, title, creation_date} \| null, migrate_error: {type, message} \| null}`                            |
| `rehydrated.jsonl`         | math3d-react `client/src/legacyAudit/rehydrate.audit.js`     | `{key, mathGraphics, mathSymbols, folders, sortableTree, sliderValues, metadata, legacy_broken: [reason]}`                                                          |
| `pass1/findings.jsonl`     | `audit_legacy_migration`                                     | `{key, times_accessed, verdict, strict_clean, clusters, flags, mismatches, item_failures, order_failures}`                                                          |
| `pass1/manual_checks.json` | `audit_legacy_migration`                                     | Not per scene: `{overridden_by_blank_visibility: [{rank, key, items}]}`: among the 100 most-viewed scenes, those a policy changes; see below                        |
| `pass2/eval_next.jsonl`    | math3d-next `packages/legacy-audit/src/evaluateNext.spec.ts` | `{key, legacy_sha256, crashed, items: {<itemId>: {<field>: {status, message?, value?, elements?, deps, features}}}}`: the sha256 of the scene's `legacy.jsonl` line |
| `pass2/eval_react.jsonl`   | math3d-react `client/src/legacyAudit/evaluate.audit.js`      | The same, without `elements` and `features`                                                                                                                         |
| `pass2/replay_<c>.jsonl`   | math3d-next `evaluateNext.spec.ts` with a convention         | Only the scenes that use convention `<c>`'s triggers: the `eval_next` record plus `convention`                                                                      |
| `pass2/findings.jsonl`     | `audit_legacy_evaluation`                                    | `{key, times_accessed, pass1_verdict, verdict, strict_clean, verified_clean, clusters, pairs: [every non-equal pair]}`, or `{…, verdict: "excluded", reason}`       |
| `pass2/examples.json`      | `audit_legacy_evaluation`                                    | Not per scene: the most-viewed keys of each cluster, for filing tasks                                                                                               |

`react_defaults.json` (math3d-react's `defaultSettings` per type, plus `initialState`) is code-derived, not user data. A copy is checked in at `webserver/scenes/legacy_audit/fixtures/`.

## Running pass 1

From the main checkout, with the local database loaded (`pull_scenes`):

```bash
D=$PWD/db-snapshots/legacy-audit; mkdir -p $D
cd webserver
IS_DEPLOYMENT=False DATABASE_URL=postgresql://docker:docker@localhost:5431/math3d uv run python manage.py export_legacy_audit --out $D/legacy.jsonl # pragma: allowlist secret
(cd ../../math3d-react/client && CI=true LEGACY_AUDIT_DEFAULTS_OUT=$D/react_defaults.json LEGACY_AUDIT_IN=$D/legacy.jsonl LEGACY_AUDIT_OUT=$D/rehydrated.jsonl npm test -- --watchAll=false --testMatch '<rootDir>/src/legacyAudit/**/*.audit.js')
IS_DEPLOYMENT=False uv run python manage.py audit_legacy_migration --legacy $D/legacy.jsonl --rehydrated $D/rehydrated.jsonl --defaults $D/react_defaults.json --out-dir $D/pass1 --meta "Snapshot=prod, pulled <date>" --meta "math3d-next=$(git rev-parse --short HEAD)" --meta "math3d-react=<commit>"
```

Scenes created locally get ids of their own and would join the export. A pull rewrites every row it copies, so the local ones are those with the oldest `xmin` (`select id, key from scenes_legacyscene order by xmin::text::bigint`); skip their ids with `--exclude-ids START-END`.

From a worktree, run the worktree's code on the host as shown, not through `docker compose run`, which runs the main checkout's code.

After a translator fix, re-run only `export_legacy_audit` and `audit_legacy_migration`. math3d-react's output doesn't change.

## Running pass 2

Pass 2 needs pass 1's `legacy.jsonl`, `rehydrated.jsonl` and `pass1/findings.jsonl` from the same export, and math3d-react on branch `legacy-audit/rehydrate` (point `../math3d-react` at its worktree if that branch is checked out elsewhere). From the main checkout:

```bash
D=$PWD/db-snapshots/legacy-audit; mkdir -p $D/pass2
(cd packages/legacy-audit && LEGACY_EVAL_NEXT_IN=$D/legacy.jsonl LEGACY_EVAL_NEXT_OUT=$D/pass2/eval_next.jsonl yarn vitest --run src/evaluateNext.spec.ts)
(cd packages/legacy-audit && for c in round complex_add principal_pow; do LEGACY_EVAL_NEXT_CONVENTION=$c LEGACY_EVAL_NEXT_IN=$D/legacy.jsonl LEGACY_EVAL_NEXT_OUT=$D/pass2/replay_$c.jsonl yarn vitest --run src/evaluateNext.spec.ts; done)
(cd ../math3d-react/client && CI=true LEGACY_EVAL_IN=$D/rehydrated.jsonl LEGACY_EVAL_OUT=$D/pass2/eval_react.jsonl LEGACY_SAMPLE_POINTS=$OLDPWD/packages/legacy-audit/sample_points.json npm test -- --watchAll=false --testMatch '<rootDir>/src/legacyAudit/evaluate.audit.js')
cd webserver
IS_DEPLOYMENT=False uv run python manage.py audit_legacy_evaluation --legacy $D/legacy.jsonl --rehydrated $D/rehydrated.jsonl --pass1 $D/pass1/findings.jsonl --react $D/pass2/eval_react.jsonl --next $D/pass2/eval_next.jsonl --replay $D/pass2/replay_round.jsonl --replay $D/pass2/replay_complex_add.jsonl --replay $D/pass2/replay_principal_pow.jsonl --out-dir $D/pass2 --meta "Snapshot=prod, pulled <date>" --meta "math3d-next=$(git rev-parse --short HEAD)" --meta "math3d-react=<commit>"
```

Each evaluator takes about 15 minutes, the `round` replay about 7, `complex_add` about 13, and the join about 4. The join refuses inputs from different exports and an `--out-dir` git would track. After a translator fix, re-run `export_legacy_audit`, `audit_legacy_migration`, math3d-next's evaluator, the replays and the join; math3d-react's output doesn't change. After writing the report, `audit_legacy_evaluation` exits non-zero if a field either evaluator emits has no pairing and no known reason to be unpaired: add it to the expected table or to `KNOWN_UNPAIRED` (`legacy_audit/evaluation.py`).

The command writes the tables. Write the Short version and Findings (hypotheses confirmed or refuted, what the clusters are) by hand, under the metadata table.

Accepted differences go in `legacy_audit/pass2_allowlist.py`, each citing app code or an owner decision. Before trusting a change to either fingerprint, run math3d-react's conformance check (`client/src/legacyAudit/README.md`).

Accept a library convention (react's `round`, complex.js 2.0.4's addition) or an intended change to what an expression evaluates to (`principal_pow`, below) per pair, not in the allowlist: the replays re-evaluate math3d-next with it swapped in, and the join accepts a `differ` pair when the replay gives math3d-react's value, or a `differ` pair the allowlist accepts. A convention is a `CONVENTIONS` entry in `packages/legacy-audit/src/conventions.ts` plus a `REPLAYS` reason under the same key.

## Intended differences in evaluation

- **A negative base to an odd-denominator power takes its real root** (owner decision 2026-11-13, `tk-decision-needed-what-a-negative-base-to-a-fracti-368eb1`).
  - `(-8)^(1/3)`: math3d-react gives the principal root `1 + 1.73i`, which isn't drawn; math3d-next gives `-2` whenever the exponent's value is within rounding of `p/q` with `q` odd and below 100 (`packages/custom-mathjs/src/realRootSign.ts`). That includes decimal and variable exponents: `x^0.2`, and `x^a` with `a = 1/3`.
  - A legacy graph of `x^(1/3)` that stops at `x = 0` continues through negative `x`.
  - Stored scenes are not rewritten. An author who wants the old result can narrow the domain or make the base complex, `(x + 0I)^(1/3)`.
  - Size on the 2026-11-04 export: at most 488 of 101,142 scenes change in a drawn function (view weight 1,931 of 1,400,421). 453 only gain drawn values, 25 change a value or lose one (formulas that used the complex result, such as `abs(x*((1/y)^(1/n) - 1))`), and 10 change in ways not classified further. _Upper bounds_: counted at sample points that may lie outside an item's drawn domain.
  - Pass 2 accepts these pairs through the `principal_pow` replay. In a field that draws only real values the replay gives `NaN` where math3d-react gives a complex number, a pair the allowlist accepts. A point or vector whose coordinate changes this way is not accepted and shows as a `differ` to review.
- **A comparison written with MathQuill's `\le` or `\ge` evaluates** (owner decision 2026-12-06).
  - MathQuill wrote ≤ and ≥ as `\le` and `\ge`. math3d-react reads them as undefined names, an error; math3d-next parses them as `<=` and `>=` (`packages/parser/src/rules/relationRule.ts`).
  - Size in pass 2 (prod snapshot pulled 2026-10-22): 55 items in 36 scenes that use one go from an error to drawn. 54 are Explicit Surfaces that are a bare comparison, such as `y\ge0` or `x^2+3y^2\le18`, and draw a plateau of 0 and 1 rather than the region their authors likely meant. 1 Parametric Curve uses one as a factor, `(r\le1)\cdot r`, and draws as intended. No calculated-visibility condition changes.
  - Pass 3 will show these drawn in math3d-next and missing in math3d-react. Accept them.
- **A bad sample is not an error** (owner decisions 2026-12-06).
  - An item's function (a curve, surface, vector field, domain bound or color) has no value at an input where its expression gives the wrong shape, and draws everywhere else. Where it throws, the graphic draws the samples taken before that one (`toSafeFunction`, `packages/validators/src/validators.ts`). Validation checks only how many inputs it takes; the app shows the sample where it threw, or else its first wrong shape, on the field once the graphic is sampled.
  - So math3d-next's evaluator reports every such field as `ok`, with `NaN` at the fingerprint points where it has no value, including a function that is wrong at every point, which math3d-react reports as an error. The fingerprints reset a function before each point, so a field that throws at one point has values at later ones, which the app doesn't draw.
  - Size on the 2026-11-04 export: 651 fields in 447 of 101,142 scenes go from an error to a value (585 `expr`, 48 `domain`, 10 `colorExpr`, 8 `lhs` or `rhs`). 446 were evaluation errors and 205 were validation errors.
  - Before that, a function was still an error when it threw at every input a check tried. Size of that step alone, in pass 2 on the snapshot pulled 2026-10-22: 3 items (1 Implicit Surface, 2 Parametric Surfaces) go from an error to drawn, and 303 fields keep a value whose fingerprint points that threw are now NaN.
- **A real-only function of a complex number is NaN** (owner decision 2026-12-06, `tk-real-only-math-functions-give-nan-for-a-complex--1cc42e`).
  - `mod`, `%`, `max`, `min`, `atan2`, two-argument `arctan`, `root` and `nthRoot` take a complex argument as NaN, or as its real part when it is real up to rounding, the rule a shown value already uses (`isNearlyReal`, `packages/custom-mathjs/src/realValues.ts`). Comparisons, `==` and `!=` included, use the same rule. mathjs 15 throws for these; math3d-react's mathjs 3 is believed to throw too (not verified).
  - In math3d-next before #1631: `nthRoot(-4, 2)` and a 0th root threw, now NaN; `x^0.5 * x^0.5 < 0` at `x = -2.5` was false, now true; a plain value such as `a = max(sqrt(-1), 0)` showed an error, now "undefined", and as a Calculated Visibility condition it hides the item, where the error showed it.
  - Fingerprints: a Variable's function point that threw (`{error: true}`) is now NaN. An item's function is fingerprinted after `toSafeFunction`, so a thrown point was NaN already; a vector-valued one goes from `[NaN, NaN, NaN]` to `[t, NaN, 0]`. Pass 2 compares a Rainbow color's body without its `mod(…, 1)`, so those fields don't change.
  - A drawn graph changes where every sample threw (an error before; now no error, and a color is black, not the flat color), where a nearly real complex number meets these functions or a comparison, and where NaN meets something that doesn't pass it on: `mod(log(x), 1) < 0.5 ? 1 : 2` at `x < 0` was a gap, now 2. Not measured.
- **Pass 2 accepts a value where math3d-react threw, point by point** (owner decision 2026-12-08). A `differ` pair in which every differing fingerprint point is an error in math3d-react (`react_error_only`) is accepted, as `next_only_ok` accepts a whole field.
- **A function of a number is an error when called with a vector, for `cos`, `exp`, `log`, `sqrt` and the like** (owner decision 2026-12-08). mathjs 11.0.0 stopped applying them to a vector element by element; math3d-react's mathjs 3 did. Pass 2 retries a function with a vector for every argument when every scalar point errors, so a Variable such as `g(t) = \cos(t)` differs there even when the scene only calls it with numbers. Pass 2 accepts a Variable pair that differs only where math3d-next throws in those retries (`next_error_in_vector_retry`).
- **Math computes what it displays** (owner decision 2026-12-28). math3d-react displayed `\frac{a}{b}^n` as (a/b)ⁿ and computed a/bⁿ, and computed `\sin\frac{1}{x}` as sin(1)/x. math3d-next computes what is displayed, and the translator doesn't rewrite these scenes.
- **A scene with math outside the grammar for stored math doesn't open** ([ADR-0014](../../adr/0014-grammar-for-stored-math.md); owner decision 2026-12-29). First the translator writes a command the grammar doesn't have as a name, `\hbar` as `\operatorname{hbar}`, because math3d-react read it as one.
- **Some math inside the grammar is an error on purpose** (owner decisions 2026-12-22 and 2026-12-27): brackets that cross, `\sqrt{(x+1})`; a prime, `f^{\prime}\left(x\right)`; and `x^2.y`. The translator writes a legacy `x^2.y` as `x^{2.}y`, which is x²·y.
- **A Point with 4 or 5 coordinates keeps the first 3** when the extras are plain numbers (owner decision 2026-12-28), as math3d-react drew it. The translator does this. A list of 3-number points draws every point; any other count is an error.

## Running pass 3

Pass 3 screenshots a sample of scenes in math3d-react (`/<key>?frame`) and math3d-next (`/app/frame/<key>?renderer=…`), diffs each math3d-next target against math3d-react, and routes the pairs for review. The diff only orders the queue; a reviewer decides. Code: `packages/legacy-audit/src/pass3/`.

- **Targets:** `react` (the baseline), `next:threejs` (by default; with order-independent transparency and glossy shading on, as math3d-next will ship) and `next:mathbox` (opt-in).
- **Sample** (`sample.json`): the 200 most-viewed scenes, 300 drawn at random (seeded), the most-viewed scene for any item type, type pair, pass-1 flag or tag no other sampled scene has, and pass 2's examples of its 3 heaviest `differ` clusters. The seeded draw is over every scene, so a snapshot that gains scenes draws a different 300; `--keys-from <earlier sample.json>` keeps an earlier run's keys and groups instead, so two runs compare the same scenes.
- **Tags** (`tags.ts`), read from each scene's items:

  - the three.js renderer's intended differences (the `approximate` rows of `features/viewport/three/coverage.ts`, plus order-independent transparency and glossy shading);
  - math3d-react bugs that math3d-next doesn't copy, for every target.

  A differing pair with no tag is `unexpected` and is reviewed first.

- **Taken over:** a key whose `Scene` row has `is_legacy` false is served from a committed seed file, not translated, so its pair goes in its own section and out of the review queue.
- **Re-runs:** captures, diffs and verdicts are append-only JSONL in the output directory, and images are stored by content hash. A verdict holds until either image changes. `capture --targets` limits a run to some targets, and `--missing` skips what the current commits captured successfully.
- **Output directory:** it must be gitignored (the CLI refuses one git would track), since its files hold scene keys.

Three servers, all from checkouts at the commits under test:

- **math3d-react** with frame mode, from branch `legacy-audit/render-frame` of math3d-react, on `:3141`: `PORT=3141 NODE_OPTIONS=--openssl-legacy-provider REACT_APP_NEXT_API_RETRIEVE_URL=http://api.math3d.localhost:8001/v1/legacy_scenes/ REACT_APP_NEXT_API_CREATE_URL=<same> REACT_APP_DISABLE_LEGACY_SAVE=true npm start` in `client/`.
- **A math3d-next backend** on `:8001` that trusts it: `IS_DEPLOYMENT=False DATABASE_URL=<database on the compose db, localhost:5431> APP_BASE_URL=http://math3d.localhost:3008 CSRF_COOKIE_DOMAIN=math3d.localhost CORS_ALLOWED_ORIGINS=http://localhost:3141 SECRET_KEY=<any> uv run python manage.py runserver 8001` in `webserver/`.
- **A math3d-next frontend** on `:3008` that uses it: `APP_BASE_URL=http://math3d.localhost:3008 VITE_SITE_ORIGIN=http://math3d.localhost:3008 VITE_API_BASE_URL=http://api.math3d.localhost:8001 VITE_LEGACY_APP_BASE_URL=http://localhost:3141 yarn start`.

Write `$D/pass3/config.json` (the CLI prints an example when it's missing; `database` names the backend's database, `math3d` by default). `--real-root` takes `{"any_changed": [keys]}`: every key in `replay_principal_pow.jsonl` (which holds only scenes the replay touches) whose fields differ from its `eval_next.jsonl` record, ignoring each field's `deps` and `features`:

```bash
D=$PWD/db-snapshots/legacy-audit
python3 -c 'import json, sys
fields = lambda r: {i: {n: {k: v for k, v in x.items() if k not in ("deps", "features")} for n, x in fs.items()} for i, fs in r["items"].items()}
replay = {r["key"]: fields(r) for r in map(json.loads, open(sys.argv[2]))}
print(json.dumps({"any_changed": [r["key"] for r in map(json.loads, open(sys.argv[1])) if r["key"] in replay and fields(r) != replay[r["key"]]]}))' \
  $D/pass2/eval_next.jsonl $D/pass2/replay_principal_pow.jsonl > $D/real-pow/changed_keys.json
```

Then:

```bash
D=$PWD/db-snapshots/legacy-audit
cd packages/legacy-audit
yarn pass3 sample --dir $D/pass3 --legacy $D/legacy.jsonl --pass1 $D/pass1 --pass2 $D/pass2 \
  --real-root $D/real-pow/changed_keys.json   # scenes real roots change, for the `real_root` tag
yarn pass3 capture --dir $D/pass3 --missing
yarn pass3 review --dir $D/pass3      # writes $D/pass3/gallery.html; open it in a browser
yarn pass3 import-verdicts --dir $D/pass3 --file ~/Downloads/verdicts.json
yarn pass3 calibrate --dir $D/pass3   # score quantiles of untagged, pass-2-equal pairs
yarn pass3 verdict --dir $D/pass3 --target next:threejs --key <key> --verdict regression --note "…"
```

The gallery keeps verdicts given on the page in the browser until you download them; `verdict` records one from the command line. Verdicts are `regression`, `intended` (an intended difference), `fine` (no visible problem) and `react_wrong` (math3d-next is right).

`capture` records each key's `times_accessed` before its first capture (`access_counts.json`) and restores them when it finishes; `restore-counts` does it by hand after an interrupted run. Capture uses Playwright's full Chromium, which renders on the GPU, because the default headless shell has no WebGPU. Set a target's diff threshold under `thresholds` in `config.json` from `calibrate`'s quantiles.

## Manual checks

With calculated visibility on and a blank expression, a fresh load of math3d-react ignores the saved `visible`: it draws the item, or hides it for the `yz`/`zx` grids, which start hidden. The translation does the same, so it can differ from the saved `visible`. (The 2026-10-23 pass-1 report predates this policy, owner decision 2026-11-15.) `manual_checks.json` lists the affected items in the 100 most-viewed scenes. For each, open the scene in math3d-react (`math3d.org/<key>`) and in a local math3d-next (`/<key>`), and check that those items look the same. The local backend must run this branch, since it re-translates a legacy scene on every GET, and the frontend must include #1403 (grid `zIndex`). The keys stay in `db-snapshots/`; don't paste them anywhere public.

## Code to delete after the cutover

- `webserver/scenes/legacy_audit/`
- `webserver/scenes/management/commands/export_legacy_audit.py`
- `webserver/scenes/management/commands/audit_legacy_migration.py`
- `webserver/scenes/management/commands/audit_legacy_evaluation.py`
- `packages/legacy-audit/`
- math3d-react `client/src/legacyAudit/`
