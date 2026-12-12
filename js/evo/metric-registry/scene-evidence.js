// What each headline measures, and what it does not show (docs/designs/scene-evidence.md): one binding per scene and
// metric pair, the scenes with no verified headline, and the four world headlines. A binding is a label on a reading;
// it changes no value, status or verdict. Pure: no clock, no files.

/** An event counts the thing itself, a contrast compares two conditions, a proxy stands in for it. */
export const EVIDENCE_TYPES = Object.freeze(/** @type {const} */ (['event', 'contrast', 'proxy']));

/**
 * @typedef {object} Companion a reading the binding's required check needs beside the metric
 * @property {string} label what it shows
 * @property {string | null} metric the registry metric that holds it, `null` when no report field does
 * @property {string} [owner] for a `null` metric, the plan that would add it
 */

/**
 * @typedef {object} Binding one metric as evidence
 * @property {string} metric the registry metric
 * @property {string} [scene] the scene (absent for a world headline)
 * @property {typeof EVIDENCE_TYPES[number]} type the evidence type
 * @property {string} unit the registry's measured unit
 * @property {string} scope who is counted
 * @property {string} inclusion the ticks or samples included
 * @property {string} denominator what the value is divided by
 * @property {string} limitation what the reading does not show
 * @property {readonly string[]} definitionKeys config keys that change what is counted
 * @property {readonly Companion[]} companions the required check
 */

/** @typedef {{ note: string, companions: readonly Companion[] }} Gap a scene with no verified headline */

const NO_PLAN = 'no owning plan';
const BURN_IN = 'from tick 10000 (burn-in) on';

/**
 * @param {string} label what it shows
 * @param {string} metric the registry metric
 * @returns {Companion} a companion the report holds
 */
const has = (label, metric) => ({ label, metric });

/**
 * @param {string} label what it shows
 * @param {string} [owner] the plan that would add it
 * @returns {Companion} a companion no report field holds
 */
const lacks = (label, owner = NO_PLAN) => ({ label, metric: null, owner });

/**
 * @param {Omit<Binding, 'definitionKeys' | 'companions'> & Partial<Pick<Binding, 'definitionKeys' | 'companions'>>} fields
 *   the binding
 * @returns {Readonly<Binding>} it, with the empty lists filled in
 */
const bind = (fields) => Object.freeze({ definitionKeys: [], companions: [], ...fields });

/** @type {readonly Readonly<Binding>[]} */
export const SCENE_BINDINGS = Object.freeze([
    bind({
        scene: 'Leave a dying patch',
        metric: 'eval.patch_stay_depleted',
        type: 'proxy',
        unit: 'share',
        scope: 'sampled agents inside a patch under half stock',
        inclusion: `${BURN_IN}, one sample each 100 ticks, read 300 ticks later`,
        denominator: 'surviving samples',
        limitation: 'Deaths are left out, and leaving says nothing about arriving anywhere better.',
        definitionKeys: ['foodPatchCapacity'],
        companions: [
            has('departure share', 'eval.patch_leave_depleted'),
            lacks('returns and deaths'),
            lacks('arrival at another patch'),
        ],
    }),
    bind({
        scene: 'A real chase',
        metric: 'eval.herd_dodge_share',
        type: 'proxy',
        unit: 'share',
        scope: 'herd animals approached by a hunter',
        inclusion: BURN_IN,
        denominator: 'completed herd approaches (clear plus hit)',
        limitation: 'A herd-only world gives no evidence about hunting.',
        companions: [
            has('hunter pursuit kill share', 'eval.pursuit_kill_share'),
            has('escape share', 'eval.escape_share'),
            has('give-up share', 'eval.chase_giveup_share'),
            lacks('catch, escape and give-up counts', 'fair-chase.md'),
        ],
    }),
    bind({
        scene: 'Abort',
        metric: 'eval.chase_giveup_share',
        type: 'event',
        unit: 'share',
        scope: 'hunter approaches',
        inclusion: BURN_IN,
        denominator: 'resolved approaches (dropped deaths are outside the three-way sum)',
        limitation: 'A lapse does not tell lost sight from a choice to stop.',
        companions: [lacks('lapses by lost sight and by choice', 'fair-chase.md')],
    }),
    bind({
        scene: 'Pack, or loner',
        metric: 'eval.pack_kills_per_eaten_death',
        type: 'event',
        unit: 'share',
        scope: 'eaten deaths',
        inclusion: BURN_IN,
        denominator: 'all eaten deaths, not hunter kills',
        limitation: 'Two hunters overlapping by accident count the same as a coordinated arrival.',
        definitionKeys: ['packWindow'],
        companions: [has('deliberate arrivals', 'eval.pack_convergence'), lacks('partners available to each hunter')],
    }),
    bind({
        scene: 'Refuge',
        metric: 'eval.refuge_prey_use_under_threat',
        type: 'contrast',
        unit: 'share difference',
        scope: 'alive non-hunters',
        inclusion: `${BURN_IN}, every 10 ticks`,
        denominator: 'threatened samples and calm samples, each its own share',
        limitation:
            'Entering cover can remove the ray that defines the threat, so a negative value does not show that cover is not sought.',
        companions: [
            has('entry episodes against calm controls', 'eval.refuge_episode_entry'),
            lacks('episodes opening inside cover, and deaths as misses'),
        ],
    }),
    bind({
        scene: 'Scavenge',
        metric: 'eval.carcass_hunter_share_pooled',
        type: 'proxy',
        unit: 'share',
        scope: 'carcass energy eaten by agents',
        inclusion: BURN_IN,
        denominator: 'all carcass energy eaten, pooled over seeds',
        limitation: 'One meal that was near says nothing about being drawn to it.',
        companions: [has('approach before first contact', 'eval.scavenge_approach_share')],
    }),
    bind({
        scene: 'Condition changes the walk',
        metric: 'eval.condition_gait_shift',
        type: 'contrast',
        unit: 'share',
        scope: 'agents sampled both neutral and in a condition',
        inclusion: `${BURN_IN}, every 100 ticks`,
        denominator: 'eligible agents, each against its own neutral samples',
        limitation: 'A body that is mechanically slowed moves the value without any change of choice.',
        companions: [lacks('overlapping conditions and eligible bodies'), lacks('a slowed body under fixed actions')],
    }),
    bind({
        scene: 'Season changes the map',
        metric: 'eval.migration_index',
        type: 'proxy',
        unit: 'share',
        scope: 'mature deaths',
        inclusion: `${BURN_IN}, positions sampled along each life`,
        denominator: 'the patch count, one value per death',
        limitation: 'Visiting more patches does not show that the season moved anyone.',
        companions: [lacks('the same route in a constant season')],
    }),
    bind({
        scene: 'Parent spends',
        metric: 'eval.offspring_per_life',
        type: 'proxy',
        unit: 'children',
        scope: 'completed lives, immature deaths included',
        inclusion: 'lives ending at or after tick 10000 (burn-in)',
        denominator: 'completed lives',
        limitation: 'Equal birth counts can hide unequal transfers and unequal maturity.',
        companions: [lacks('transfer per birth and maturity outcomes', 'lineage-outcomes.md')],
    }),
    bind({
        scene: 'Same spec, different custom',
        metric: 'eval.motion_coverage',
        type: 'proxy',
        unit: 'share',
        scope: 'sampled mature deaths',
        inclusion: 'sampled lives of the run',
        denominator: 'the 100 cells of the motion grid',
        limitation: 'Covered cells need not belong to different families.',
        companions: [lacks('family labels shuffled over fixed paths')],
    }),
    bind({
        scene: 'Boom and bust',
        metric: 'eval.herd_animals',
        type: 'proxy',
        unit: 'animals',
        scope: 'alive herd animals',
        inclusion: `${BURN_IN}, at herd checkpoints`,
        denominator: 'checkpoints',
        limitation: 'A mean abundance says nothing about a cycle: a constant and a collapsing population can share it.',
        companions: [
            has('boom and bust count', 'eval.boom_bust_count'),
            has('mean population', 'eval.population_mean'),
        ],
    }),
    bind({
        scene: 'Other blobs are the climate',
        metric: 'eval.herd_grazed_share',
        type: 'proxy',
        unit: 'share',
        scope: 'herd grazing and blob plant meals',
        inclusion: BURN_IN,
        denominator: 'herd grazing plus blob plant meal energy',
        limitation: 'The same totals at different places read the same.',
        companions: [lacks('local depletion where the herd grazed')],
    }),
]);

/** @type {Readonly<Record<string, Gap>>} */
export const SCENE_GAPS = Object.freeze({
    "Call, or don't": {
        note: 'No verified headline. A silent seed gives no estimate of a response.',
        companions: [
            has('alarm calls per 1000 agent-ticks', 'eval.alarm_rate'),
            lacks('eligible recipients', 'status-effects.md'),
            has('matched responses', 'eval.alarm_response'),
        ],
    },
    'Cross or stay': {
        note: 'No verified headline. A repeat crosser is one life (world-balance.md T105).',
        companions: [
            lacks('gap approaches', 'world-balance.md'),
            has('herd crossings per 100000 ticks', 'eval.herd_gap_crossings'),
            has('crossings per lineage', 'eval.gap_crossers_pooled'),
        ],
    },
    'Something unnamed': {
        note: 'No verified headline. Unlabelled clips stay for review; no reward or required novelty count.',
        companions: [],
    },
});

/** @type {readonly Readonly<Binding>[]} in the order of `WORLD_HEADLINES` */
export const WORLD_BINDINGS = Object.freeze([
    bind({
        metric: 'eval.food_energy_per_1k',
        type: 'event',
        unit: 'energy per 1k agent-ticks',
        scope: 'total food intake of all agents, dead and alive',
        inclusion: 'the whole run',
        denominator: 'per 1000 agent-ticks',
        limitation: 'Total intake says nothing about who ate or how.',
    }),
    bind({
        metric: 'eval.births_per_1k',
        type: 'event',
        unit: 'births per 1k agent-ticks',
        scope: 'mate plus split births',
        inclusion: 'the whole run',
        denominator: 'per 1000 agent-ticks',
        limitation: 'Births say nothing about the young reaching maturity.',
    }),
    bind({
        metric: 'eval.fed_median_lifespan',
        type: 'proxy',
        unit: 'ticks',
        scope: 'median among mature deaths with at least config.foodEnergy consumed',
        inclusion: 'the whole run',
        denominator: 'mature fed deaths',
        limitation: 'Those still alive, and those that died young or unfed, are not in it.',
        definitionKeys: ['foodEnergy', 'maturityTicks'],
    }),
    bind({
        metric: 'eval.hunter_catches_per_1k_settled',
        type: 'event',
        unit: 'per 1k hunter agent-ticks',
        scope: 'hunter kills',
        inclusion: BURN_IN,
        denominator: 'per 1000 hunter ticks from burn-in',
        limitation: 'A run that loses its hunters has no rate, not a rate of zero.',
        companions: [
            has('hunter ticks in the last quarter', 'eval.hunter_ticks_last_quarter'),
            has('checkpoints with a hunter alive', 'eval.predator_presence'),
            lacks('hunter ticks from burn-in (the exposure)', 'fair-chase.md'),
        ],
    }),
]);

/**
 * @param {string} scene a scene name
 * @param {string} metric a metric name
 * @param {readonly Readonly<Binding>[]} [bindings] the table
 * @returns {Readonly<Binding> | undefined} the pair's binding; a detector with none is diagnostic
 */
export function bindingFor(scene, metric, bindings = SCENE_BINDINGS) {
    return bindings.find((b) => b.scene === scene && b.metric === metric);
}

/**
 * @param {{ type: string, status: string }} reading a binding's type and its metric's status
 * @returns {{ supports: boolean, reason: string | null }} whether the metric alone can carry a claim that the scene
 *   improved
 */
export function claimSupport({ type, status }) {
    if (status !== 'verified') {
        return { supports: false, reason: 'unverified detector' };
    }
    return type === 'proxy' ? { supports: false, reason: 'proxy alone' } : { supports: true, reason: null };
}
