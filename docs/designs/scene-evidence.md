# Scene evidence and metric interpretation

**Status:** Proposed - distinguish measured signals, scene evidence and powered comparisons in the scorecard and comparison reports.
**Validated:** 5146f198 (2026-12-12)
**Scheduled by:** [fair-chase.md](fair-chase.md) step 3 - audit the reporting path before the next tuning screen.
**Depends on:** [metric-noise.md](metric-noise.md), [metric-trust.md](metric-trust.md)

### Phase 1 - Separate evidence from sensitivity

**Targets:** none - reporting only. Preserve raw values, registry status, comparison verdicts and keep-rule guards.

[The scorecard](../../scripts/scene-scorecard.mjs) sets `reading.seen` when fewer than half the seeds are null
and any value is nonzero. A negative difference qualifies. A zero can mean successful departure from every depleted
patch. A nonzero animal count says nothing about a population cycle.
[headlineCandidates](../../js/evo/metric-registry/headlines.js) ranks eligible metrics by detectable change,
relative sensitivity and name. [metricStatus](../../js/evo/metric-registry/status.js) checks named tests,
liveness and power. Keep those statistics and expose the distinct questions below.

### Reference fixtures

Recompute from [E305](../../evals/power/defaults-floor-on-E305.json) with `reading(values, pooled)`.
The baseline has 128 floor-on seeds of 200000 ticks and rulesHash `4bd92a46255a3a43`.
These are regression fixtures for this report only. New rules require a new matching baseline.

| Observation                                                              | Expected display                                                                                                                                      |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Refuge occupancy contrast -0.002442, 115 negative, 12 positive, one zero | Negative association, about -0.244 percentage points. No inference that seeking shelter fails. Entering cover can remove the ray that defines threat. |
| Alarm response has two non-null seeds. Rally bite share has none.        | Show 2/128 and 0/128 readable. No estimate of response quality from missing opportunities.                                                            |
| Gap crossers has 118 positive seeds and ten zeros                        | Observed counts, unverified for decisions. Preserve World balance T105.                                                                               |
| Herd dodge 0.902 and settled catches 1.366 per 1000 hunter ticks         | Report both denominators. The second needs 64 matched seeds for a powered comparison under this registry.                                             |
| Carcass hunter share 0.8763                                              | Ratio of pooled sums. Retain exposure and number of contributing seeds.                                                                               |
| Speed gene SD has no readable seed. Edge share has 128 zeros.            | Disabled span and observed zero remain distinguishable.                                                                                               |

### Scene contracts

Add a per-scene binding table in `js/evo/metric-registry/scene-evidence.js`.
Key by exact scene and metric pair. Require a valid registry tag, measured unit, scope, inclusion window,
denominator text, evidence type (event, contrast, proxy), and an explicit limitation.
Fail validation on duplicate pairs or unknown names. Untyped secondary detectors remain diagnostic.
A new headline without a binding fails the contract test. The following bindings cover every current scene.

| Scene                       | Current signal after the eval prefix | Meaning and required check                                                                                                                                        |
| --------------------------- | ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Leave a dying patch         | patch_stay_depleted                  | Proxy. Same patch after 300 ticks among surviving samples. Plant stay, departure, return and death. Separate successful arrival elsewhere.                        |
| A real chase                | herd_dodge_share                     | Proxy. Cleared over completed herd approaches. Show hunter pursuit catch, escape and give-up counts alongside it. A herd-only world supplies no hunting evidence. |
| Abort                       | chase_giveup_share                   | Event. Lapse over resolved approaches. Separate lost sight from voluntary intent. Dropped deaths stay outside the three-way sum.                                  |
| Call, or don't              | No verified headline                 | Show calls, eligible recipients and matched responses. A silent seed supplies no response estimate.                                                               |
| Pack, or loner              | pack_kills_per_eaten_death           | Event. Pack kills over eaten deaths. Plant accidental overlap and a coordinated arrival. Show available partners separately.                                      |
| Refuge                      | refuge_prey_use_under_threat         | Contrast. Threatened minus calm occupancy. Pair with entry episodes starting outside cover. Count opening-inside separately and retain deaths as misses.          |
| Scavenge                    | carcass_hunter_share_pooled          | Proxy. Hunter share of consumed carcass energy. A single nearby meal says nothing about attraction. Separate approach before first contact.                       |
| Condition changes the walk  | condition_gait_shift                 | Contrast. Within-body neutral versus condition movement. Count overlapping conditions and eligible bodies. Check a mechanically slowed body under fixed actions.  |
| Season changes the map      | migration_index                      | Proxy. Patch visits per mature death normalised by patch count. Compare the same route in a constant season and a changing one.                                   |
| Cross or stay               | No verified headline                 | Count gap approaches, completed crossings and unique crossers separately. A repeat crosser is one life.                                                           |
| Parent spends               | offspring_per_life                   | Proxy. Children per completed life ending after burn-in. Pair equal birth counts with unequal transfers and maturity outcomes.                                    |
| Same spec, different custom | motion_coverage                      | Proxy. Occupied motion grid cells among sampled mature deaths. Shuffle family labels while holding paths fixed.                                                   |
| Boom and bust               | herd_animals                         | Proxy. Mean checkpoint abundance. Compare constant and collapsing populations with identical means.                                                               |
| Other blobs are the climate | herd_grazed_share                    | Proxy. Herd share of grazing plus plant meals. Compare identical totals at different locations and report local depletion.                                        |
| Something unnamed           | No verified headline                 | Preserve unlabelled clips for [scene-review.md](scene-review.md). No reward or required novelty count.                                                            |

Use synthetic records for counterexamples. When a companion field is absent, print unavailable and its owning
plan. Do not reconstruct event counts from a rounded share. [Lineage outcomes](lineage-outcomes.md) owns
pedigree and basin counts. [Status effects](status-effects.md) owns the hearing funnel.
[Fair chase](fair-chase.md) owns the energy comparison. The reporting phase does not wait for those additions.

### Output and decisions

1. Preserve the existing detector table. Replace the ambiguous scene state heading with detector activity.
   Distinguish no verified detector, no readable values, sparse (at least half null), all zero and nonzero.
   Use separate columns for the selected metric's evidence type and observed sign. A signed contrast reports
   negative, zero or positive from the estimate and lists all three seed counts. Mixed signs with mean zero
   remain nonzero activity. For measures without a signed contrast display the value without a preference.
2. Show eligible seeds over attempted seeds, null reasons where recorded, measured unit, estimate, minimum
   seeds, false positive rate and detectable change at 64. Print percentage points for share differences.
   Use [mdeAgainstBar](../../js/evo/metric-registry/status.js) for the comparison scale.
   A relative detectable change of exactly 1 passes the inclusive cap. Fix the scorecard text and the
   inconsistent half-mean comment. Test 0.5, 1 and just above 1. Do not silently tighten the policy.
3. Preserve [splitHeadlines](../../scripts/lib/compare-headlines.mjs) and the four world headlines.
   Label food energy as total intake per 1000 agent ticks, births as mate plus split per 1000 agent ticks,
   fed lifespan as median among mature deaths with at least config.foodEnergy consumed, and settled catches
   as hunter kills per 1000 hunter ticks from burn-in. Display survival and exposure alongside conditional rates
   when available. A run ending with no hunters must not read as a zero catch rate without exposure.
4. Require seed identity, rules provenance, horizon and floor setting for new audit records. Allow intentional
   rule differences between arms. Flag mismatched measurement definitions, missing partners and stale power
   references. Keep the original comparison output machine-readable. Add a versioned companion section to text
   and a separate schema 1 JSON export. A proxy alone cannot support a scene improvement claim.
5. Keep arithmetic, planted discrimination, visible corroboration and statistical sensitivity as separate checks.
   For a replacement detector require a predeclared positive, near miss and null case, a naive count, clip review
   where visible, liveness and power on a matching baseline and a registry review. Keep weak measures diagnostic.
   Never select a winner by rescanning secondary metrics after a failed headline.

## Delivery requirements

| Concern                 | Names                                                                                                                                                                                              |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Architecture            | Pure binding and classification module under js/evo/metric-registry. scripts/scene-scorecard.mjs and scripts/lib/compare-headlines.mjs format results. No observer changes.                        |
| Unit tests              | test/evo/metric-registry/scene-evidence.test.js covers all bindings and counterexamples. test/scene-scorecard.test.js covers signed, missing and pooled fixtures.                                  |
| Headless e2e            | Run scripts/check.sh --only eval-smoke. Render the frozen E305 report twice and byte-compare.                                                                                                      |
| Performance budget      | N/A - offline render only. No changes to per-tick work, worker messages or drawing.                                                                                                                |
| Evolution metrics       | N/A - unchanged raw metrics, power thresholds and keep verdict. Compare all 16 headline estimates against E305 at full precision.                                                                  |
| Determinism             | No RNG. Stable scene order and seed pairing by identity. Sort missing ids before rendering.                                                                                                        |
| Config and persistence  | Schema 1 companion JSON with scene, metric, type, estimate, sign counts, exposure, provenance and warnings. No rule, saved world or IndexedDB change.                                              |
| Logging and diagnostics | CLI stderr evidence.invalid with report, scene, metric and reason on malformed bindings. Exit nonzero. Reproduce via node scripts/scene-scorecard.mjs --write against the pinned fixture in tests. |
| Browser compatibility   | N/A - Node 24 only.                                                                                                                                                                                |
| Docs                    | Regenerate docs/scene-scorecard.md through its script. Update docs/commands.md, docs/principles.md measurement note and this contract.                                                             |
| Verification            | scripts/check.sh --fix --quick and the tests below. Compare old and new outputs on the same stored reports.                                                                                        |

## Task breakdown

### Phase 1 - Separate evidence from sensitivity

| #   | Task                                                                                                                                                                                                                  | Nature       | Depends on |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ | ---------- |
| T1  | Start with failing negative refuge, cancelling signs, perfect departure and missing-value display fixtures. Implement separate activity and evidence fields while preserving reading and the existing detector tests. | [judgement]  | -          |
| T2  | Add the binding table and counterexamples above. Verify coverage of every scene and all four world metrics, including unknown and duplicate keys.                                                                     | [judgement]  | T1         |
| T3  | Add exposure and sensitivity columns. Pin the inclusive boundary in test/evo/metric-registry/headlines.test.js, pooled denominator imbalance and missing reason labels in test/scene-scorecard.test.js.               | [judgement]  | T2         |
| T4  | Extend the comparison text and add --evidence-json to scripts/eval-compare.mjs. Test shuffled seeds, rules changes, definition drift, sparse arms and unchanged keep decisions in test/compare-evidence.test.js.      | [judgement]  | T3         |
| T5  | Regenerate the scorecard and document the labels and CLI. Add a frozen-report integration test in test/scene-evidence.slow.test.js that checks the reference fixtures and unchanged estimates.                        | [mechanical] | T4         |
| T6  | Fresh conformance review against origin/main alongside scripts/check.sh. Attach the report diff, mark Phase 1 built, move Status to Implemented and regenerate the index.                                             | [judgement]  | T5         |

## Verification

Use a synthetic fixture with 99/100 and 0/1. The pooled share is 99/101 and the equally weighted mean is 0.495.
A baseline of four seeds with two nulls is sparse. Two negative and two positive readings of equal magnitude
have zero mean and four nonzero observations. A hunt with no elapsed hunter ticks has no rate.
Compare before and after values for all registered headlines, exact paired seed sets and unchanged keep-rule
verdicts. Decline a scene claim on an unverified detector even when its raw value is large.
