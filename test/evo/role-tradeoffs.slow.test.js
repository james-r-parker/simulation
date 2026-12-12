// The paired role fixtures of the menu audit (docs/designs/body-genes.md, "Phase 8 - Active menu audit"): per class one
// scripted encounter in the real sim, played with the subject's trait genes at 0, at each end of `traitGeneClamp` and
// with size and vision crossed, from the same seed, the same initial state and the same script. A script shows what a
// body can do, never what a brain does. An outcome the 1000 ticks do not reach is censored. The two sensitivity checks
// the plan pins (the hunter's catch share and the guard's posture) are at the end.

import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { scaleTimeout } from '../../scripts/lib/test-timeout.mjs';
import { arenaConfig, stageArena, ARENA_CENTRE } from '../../js/evo/chase-arena.js';
import { evaderBrain, pursuerBrain, steer } from '../../js/evo/chase-oracles.js';
import { nearestFood } from '../../js/evo/forage-oracles.js';
import { escortGap } from '../../js/evo/role-budget-escort.js';
import { matrix } from '../../js/evo/role-budget-matrix.js';
import { validateModel } from '../../js/evo/role-budget-model.js';
import { roleParams } from '../../js/evo/role-budget-params.js';
import { playDefence } from '../../js/evo/role-scenes-defence.js';
import { setEnergy } from '../../js/evo/role-scenes-thrive.js';
import { laneBases } from '../../js/sim/body-lanes.js';
import { TRAITS } from '../../js/sim/body-traits.js';
import { CH_FOOD, OUTPUT_COUNT, OUTPUT_INDEX, RAY_CHANNELS } from '../../js/sim/brain-layout.js';
import { configHash } from '../../js/sim/config.js';
import { detTanh } from '../../js/sim/det-math.js';
import { EFFECT, levelOf } from '../../js/sim/effects.js';
import { updateSize } from '../../js/sim/energy.js';
import { SEX } from '../../js/sim/sex.js';
import { step } from '../../js/sim/step.js';
import { applyGenes, visionOf } from '../../js/sim/traits.js';
import { hashWorld } from '../../js/sim/world-hash.js';

const TICKS = 1000;
const ADULT = 3100;
const CENSORED = 'censored';
const CONFIG = arenaConfig({ seed: 1, maxFood: 16, foodPatchCount: 0, foodRegrowPerArea: 0 });
const SPECS = /** @type {Record<string, any>} */ (CONFIG.specialisations);
/** The menu's three traits with a body lane; `learn` is `raw` and a scripted body has no weights to learn. */
const VARIED = /** @type {const} */ (['size', 'vision', 'childShare']);
const ZERO_SPAN = TRAITS.filter((t) => t.kind !== 'raw' && SPECS.forager.genes[t.name] === 0).map((t) => t.name);
const { x: X, y: Y } = ARENA_CENTRE;
/** An adult of a class, `dx` and `dy` from the arena's centre, heading +x unless said otherwise. */
/**
 * @param {string} spec the class
 * @param {number} dx x from the centre
 * @param {number} dy y from the centre
 * @param {Record<string, any>} [more] other fields of the body
 */
const adult = (spec, dx, dy, more = {}) => ({
    spec: SPECS[spec].index,
    x: X + dx,
    y: Y + dy,
    angle: 0,
    ageTicks: ADULT,
    ...more,
});

/**
 * A case is the gene of each trait it expresses, in clamps: -1, 0 or 1.
 * @typedef {Record<string, number>} Genes
 * @type {Record<string, Genes>}
 */
const CASES = {
    control: {},
    ...Object.fromEntries(VARIED.flatMap((t) => [-1, 1].map((end) => [`${t}${end}`, { [t]: end }]))),
    ...Object.fromEntries([-1, 1].flatMap((s) => [-1, 1].map((v) => [`size${s}vision${v}`, { size: s, vision: v }]))),
};

/**
 * Sets the genes on a staged body's row and derives its lanes and size again, as a birth would have.
 * @param {Record<string, any>} world the world
 * @param {number} slot the body
 * @param {Genes} genes its genes
 */
function express(world, slot, genes) {
    const row = slot * world.layout.weightCount + world.layout.traitStart;
    for (const [name, end] of Object.entries(genes)) {
        const { index } = /** @type {(typeof TRAITS)[number]} */ (TRAITS.find((t) => t.name === name));
        world.weights[row + index] = end * world.config.traitGeneClamp;
    }
    applyGenes(world, slot);
    updateSize(world, slot);
}

/** @type {(world: Record<string, any>, slot: number) => Float32Array} */
const outputs = (world, slot) => world.outputs.subarray(slot * OUTPUT_COUNT, (slot + 1) * OUTPUT_COUNT);

/**
 * Writes one body's outputs: full thrust unless said otherwise, the rest off.
 * @param {Record<string, any>} world the world
 * @param {number} slot the body
 * @param {{thrust?: number, turn?: number, bite?: number, mate?: number}} [out] the outputs
 */
function drive(world, slot, { thrust = 1, turn = 0, bite = 0, mate = 0 } = {}) {
    const out = outputs(world, slot);
    out.fill(0);
    out[OUTPUT_INDEX.THRUST] = thrust;
    out[OUTPUT_INDEX.TURN] = turn;
    out[OUTPUT_INDEX.BITE] = bite;
    out[OUTPUT_INDEX.MATE] = mate;
}

/**
 * Stages a scene, expresses the subject's genes and plays it: `brain` writes every body's outputs, `after` reads the
 * world after each step and returns true to stop.
 * @param {{bodies: any[], foods?: {x: number, y: number}[], genes: Genes, subject?: number}} scene the scene
 * @param {{prepare?: (world: any) => unknown, brain: (world: any, t: number) => void,
 *   after: (world: any, t: number) => boolean}} script the script
 */
function play({ bodies, foods = [], genes, subject = 0 }, { prepare, brain, after }) {
    const { world, policy } = stageArena(CONFIG, bodies, { foods });
    express(world, subject, genes);
    const lanes = Object.fromEntries(Object.entries(world.lanes).map(([name, array]) => [name, array[subject]]));
    prepare?.(world);
    const initial = bodies.map((_, i) => [world.x[i], world.y[i], world.angle[i], world.energy[i]]);
    const trace = createHash('sha256');
    const bearing = { ...policy, childBrain() {} };
    for (let t = 1; t <= TICKS; t++) {
        step(world, bearing, {
            brain(w) {
                brain(w, t);
                trace.update(new Uint8Array(w.outputs.buffer, w.outputs.byteOffset, w.outputs.byteLength));
            },
        });
        if (after(world, t) === true) {
            break;
        }
    }
    return {
        lanes,
        initial,
        arena: configHash(world.config),
        world: hashWorld(world),
        trace: trace.digest('hex'),
    };
}

/** A body that costs: the energy it has lost since the scene began, everything that entered it counted out. */
/** @type {(world: Record<string, any>, slot: number, start: number) => number} */
const spent = (world, slot, start) => start + world.foodEnergy[slot] - world.energy[slot];

/**
 * Forager: a known route to a patch that is bare, then on to its replacement; it cuts the corner once it sees food.
 * Reads the tick it sees the replacement, the tick of its first meal and the energy the trip burnt.
 * @param {Genes} genes the genes
 */
function forager(genes) {
    const patch = { x: X + 900, y: Y };
    const next = { x: X + 900, y: Y + 360 };
    /** @type {Record<string, any>} */
    const seen = { sighted: CENSORED, sightGap: CENSORED, intake: CENSORED, burn: CENSORED };
    /** @type {{x: number, y: number}} */
    let at = patch;
    let start = 0;
    const bodies = [adult('forager', 0, 0)];
    const run = play(
        { bodies, foods: [next], genes },
        {
            prepare: (world) => (start = world.energy[0]),
            brain(world, t) {
                const { food, gap } = nearestFood(world, 0, visionOf(world, 0));
                if (food >= 0 && seen.sighted === CENSORED) {
                    seen.sighted = t;
                    seen.sightGap = gap;
                }
                at = Math.hypot(patch.x - world.x[0], patch.y - world.y[0]) < 30 ? next : at;
                const to = food >= 0 ? next : at;
                const turn = steer(world, 0, { x: to.x - world.x[0], y: to.y - world.y[0] });
                drive(world, 0, { turn, bite: 1 });
            },
            after(world, t) {
                if (world.foodEnergy[0] <= 0) {
                    return false;
                }
                seen.intake = t;
                seen.burn = spent(world, 0, start);
                return true;
            },
        },
    );
    return { ...run, outcome: seen };
}

/**
 * Predator: the same straight-running prey at the same range, at low and at full reserves. Reads the closest the two
 * bodies came (0 or less is contact), the energy the bites cost and the tick of the kill, its next meal.
 * @param {Genes} genes the genes
 * @param {number} energyShare the hunter's reserve
 */
function hunt(genes, energyShare) {
    /** @type {Record<string, any>} */
    const seen = { margin: Infinity, biteCost: 0, meal: CENSORED, died: CENSORED };
    const bodies = [adult('predator', 0, 0, { energyShare }), adult('forager', 300, 0)];
    const chase = pursuerBrain({ pursuer: 0, evader: 1, sprint: true });
    const flee = evaderBrain({ pursuer: 0, evader: 1, sprint: true, jinkRange: 0 });
    const run = play(
        { bodies, genes },
        {
            brain(world) {
                chase(world);
                flee(world);
            },
            after(world, t) {
                // a dead body's rows are zeroed, so nothing is read from it
                if (world.alive[0] === 0) {
                    seen.died = t;
                    return true;
                }
                if (world.alive[1] === 1) {
                    const gap = Math.hypot(world.x[1] - world.x[0], world.y[1] - world.y[0]);
                    seen.margin = Math.min(seen.margin, gap - world.size[0] - world.size[1]);
                }
                seen.biteCost = world.ledgerBiteCost[0];
                seen.meal = world.ledgerKillEnergy[0] > 0 ? t : CENSORED;
                return seen.meal !== CENSORED || world.alive[1] === 0;
            },
        },
    );
    return { ...run, outcome: seen };
}

/**
 * Predator at low reserves, and at a full store, where the sim's satiation gate stops it biting.
 * @param {Genes} genes the genes
 */
function predator(genes) {
    const low = hunt(genes, 0.15);
    const full = hunt(genes, 1);
    return { ...low, outcome: { low: low.outcome, full: full.outcome } };
}

/**
 * Reproducer: a mother held at the same energy beside the same partner until she bears. Reads the child's starting
 * energy and what the mother keeps.
 * @param {Genes} genes the genes
 */
function reproducer(genes) {
    /** @type {Record<string, any>} */
    const seen = { born: CENSORED, child: CENSORED, kept: CENSORED };
    const bodies = [adult('reproducer', 0, 0), adult('reproducer', 120, 0)];
    const run = play(
        { bodies, genes },
        {
            prepare(world) {
                world.sex[0] = SEX.FEMALE;
                world.sex[1] = SEX.MALE;
            },
            brain(world) {
                drive(world, 0, { thrust: 0, mate: 1 });
                drive(world, 1, { thrust: 0, mate: 1 });
                if (seen.born === CENSORED) {
                    setEnergy(world, 0, 1500);
                    setEnergy(world, 1, 1000);
                }
            },
            after(world, t) {
                if (world.population < 3) {
                    return false;
                }
                seen.born = t;
                seen.child = world.energy[2];
                seen.kept = world.energy[0];
                return true;
            },
        },
    );
    return { ...run, outcome: seen };
}

/**
 * @param {Record<string, any>} world the world
 * @param {number} slot the body
 * @returns {boolean} whether any of the body's rays reads food this tick
 */
const seesFood = (world, slot) => {
    const at = slot * world.layout.rawInputCount;
    for (let k = 0; k < world.config.rayCount; k++) {
        if (world.inputs[at + k * RAY_CHANNELS + CH_FOOD] > 0) {
            return true;
        }
    }
    return false;
};

/**
 * Scout: food between its base ray length and the longest the vision gene gives (the ray meets the item's edge at 440
 * px, base 400, longest 519). It walks straight at it, or with `thrust` 0 stands. Reads the first tick a ray sees the
 * food, the tick it eats and the energy spent before that contact.
 * @param {Genes} genes the genes
 * @param {number} thrust 1 to walk, 0 to stand
 */
function look(genes, thrust) {
    /** @type {Record<string, any>} */
    const seen = { sighted: CENSORED, contact: CENSORED, loss: CENSORED };
    let start = 0;
    const bodies = [adult('scout', 0, 0)];
    const run = play(
        { bodies, foods: [{ x: X + 490, y: Y }], genes },
        {
            prepare: (world) => (start = world.energy[0]),
            brain(world, t) {
                seen.sighted = seen.sighted === CENSORED && seesFood(world, 0) ? t : seen.sighted;
                drive(world, 0, { thrust, bite: thrust > 0 ? 1 : 0 });
            },
            after(world, t) {
                if (world.foodEnergy[0] <= 0) {
                    return false;
                }
                seen.contact = t;
                seen.loss = spent(world, 0, start);
                return true;
            },
        },
    );
    return { ...run, outcome: seen };
}

/** @param {Genes} genes the genes */
function scout(genes) {
    const walking = look(genes, 1);
    return { ...walking, outcome: { walking: walking.outcome, standing: look(genes, 0).outcome } };
}

/**
 * The attack on a forager that flees from 300 px down the hunter's line, past a guard that holds `BITE` and does not
 * move, `offset` px off that line at its middle. A null offset is no guard. Reads the bites on the forager, the tick
 * it dies, the ticks the hunter is staggered and what the guard spent.
 * @param {Genes} genes the genes
 * @param {number | null} offset the guard's distance off the line
 */
function guard(genes, offset) {
    /** @type {Record<string, any>} */
    const seen = { bites: 0, kill: CENSORED, staggered: 0, cost: 0 };
    const bodies = [
        adult('predator', 0, 0, { energyShare: 0.15 }),
        adult('forager', 300, 0, { energyShare: 1 }),
        adult('defender', 150, offset ?? 4000, { angle: -Math.PI / 2 }),
    ];
    const chase = pursuerBrain({ pursuer: 0, evader: 1, sprint: true });
    let start = 0;
    let bitten = 0;
    const flee = evaderBrain({ pursuer: 0, evader: 1, sprint: true, jinkRange: 0 });
    const run = play(
        { bodies, genes, subject: 2 },
        {
            prepare: (world) => (start = world.energy[2]),
            brain(world) {
                chase(world);
                flee(world);
                drive(world, 2, { thrust: 0, bite: 1 });
            },
            after(world, t) {
                seen.kill = world.alive[1] === 0 ? t : CENSORED;
                seen.bites += world.biteEnergy[0] > bitten ? 1 : 0;
                bitten = world.biteEnergy[0];
                seen.staggered += levelOf(world, 0, EFFECT.STAGGERED) > 0 ? 1 : 0;
                seen.cost = spent(world, 2, start);
                return world.alive[1] === 0 || world.alive[0] === 0;
            },
        },
    );
    return { ...run, outcome: seen };
}

/** The guard's two offsets from the control bodies' sizes: just inside the hunter's path, and just clear of it. */
function guardOffsets() {
    const { world } = stageArena(CONFIG, [adult('predator', 0, 0, { energyShare: 0.15 }), adult('defender', 900, 0)]);
    const reach = world.size[0] + world.size[1];
    return { shove: reach - 5, outside: reach + 4 };
}

/** @param {Genes} genes the genes */
function defender(genes) {
    const { shove, outside } = guardOffsets();
    const alone = guard(genes, null).outcome;
    const near = guard(genes, shove);
    const far = guard(genes, outside);
    const read = (/** @type {ReturnType<typeof guard>} */ { outcome }) => ({
        ...outcome,
        prevented: alone.bites - outcome.bites,
    });
    return { ...near, outcome: { alone: alone.bites, shove: read(near), outside: read(far) } };
}

/** @type {Record<string, (genes: Genes) => any>} */
const ENCOUNTERS = { forager, predator, reproducer, scout, defender };

const memo = new Map();
/**
 * Every case of one class, each played once.
 * @param {string} spec the class
 * @returns {Record<string, any>}
 */
function casesOf(spec) {
    if (!memo.has(spec)) {
        const played = Object.entries(CASES).map(([name, genes]) => [name, ENCOUNTERS[spec](genes)]);
        memo.set(spec, Object.fromEntries(played));
    }
    return memo.get(spec);
}

/** @type {Record<string, string>} */
const LANE_OF = { size: 'baseSize', vision: 'visionRange', childShare: 'childEnergyShare' };
const shift = 0.3 * detTanh(CONFIG.traitGeneClamp);

describe.each(Object.keys(ENCOUNTERS))('the %s pairs', { timeout: scaleTimeout(300_000) }, (spec) => {
    const bases = laneBases(CONFIG, spec);

    it('start from one arena and one initial state, the genes aside', () => {
        const { control, ...rest } = casesOf(spec);
        for (const run of Object.values(rest)) {
            expect(run.arena).toBe(control.arena);
            expect(run.initial).toEqual(control.initial);
        }
    });

    it('holds the control at the bases and each clamp end at base x (1 +- span tanh clamp)', () => {
        const cases = casesOf(spec);
        for (const [name, genes] of Object.entries(CASES)) {
            for (const trait of VARIED) {
                const want = bases[LANE_OF[trait]] * (1 + (genes[trait] ?? 0) * shift);
                expect(cases[name].lanes[LANE_OF[trait]], `${name} ${trait}`).toBeCloseTo(want, 9);
            }
        }
    });

    it('replays the control exactly, and a zero-span mutation changes no lane and no outcome', () => {
        const { control } = casesOf(spec);
        const again = ENCOUNTERS[spec]({});
        expect([again.world, again.trace]).toEqual([control.world, control.trace]);
        const mutated = ENCOUNTERS[spec](Object.fromEntries(ZERO_SPAN.map((name) => [name, 1])));
        expect(mutated.lanes).toEqual(control.lanes);
        expect(mutated.outcome).toEqual(control.outcome);
    });
});

describe('what each class reads', { timeout: scaleTimeout(300_000) }, () => {
    /** @param {string} spec the class */
    const outcomes = (spec) =>
        Object.fromEntries(Object.entries(casesOf(spec)).map(([name, run]) => [name, run.outcome]));

    it('forager: a longer sight sees the replacement from the route and eats sooner', () => {
        const out = outcomes('forager');
        const lanes = casesOf('forager');
        for (const [name, o] of Object.entries(out)) {
            expect(o.sightGap, name).toBeLessThanOrEqual(lanes[name].lanes.visionRange);
        }
        expect(out['vision1'].intake).toBeLessThan(out.control.intake);
        expect(out['size1'].burn).not.toBe(out.control.burn);
    });

    it('predator: a full store waits for hunger, and a small or short-sighted hungry one gets no meal', () => {
        const out = outcomes('predator');
        expect(out.control.full.meal).toBeGreaterThan(out.control.low.meal);
        expect(out.control.full.biteCost).toBeGreaterThan(out.control.low.biteCost);
        for (const name of ['size-1', 'vision-1']) {
            expect(out[name].low.meal, name).toBe(CENSORED);
        }
        expect(out['vision-1'].full.meal).toBe(CENSORED);
    });

    it('reproducer: the child takes the mother share lane of her energy; a large mother finds no mate', () => {
        for (const [name, { outcome, lanes }] of Object.entries(casesOf('reproducer'))) {
            if (name.startsWith('size1')) {
                expect(outcome.born, name).toBe(CENSORED);
                continue;
            }
            const share = outcome.child / (outcome.child + outcome.kept);
            expect(share, name).toBeCloseTo(lanes.childEnergyShare, 2);
        }
    });

    it('scout: only a sight past the food reads it from a standstill, and seeing further costs more', () => {
        const out = outcomes('scout');
        expect(out.control.standing.sighted).toBe(CENSORED);
        expect(out['vision-1'].standing.sighted).toBe(CENSORED);
        expect(out['vision1'].standing.sighted).toBe(1);
        expect(out['vision1'].walking.sighted).toBeLessThan(out.control.walking.sighted);
        expect(out['vision1'].walking.loss).toBeGreaterThan(out.control.walking.loss);
    });

    it('defender: a shove delays the kill; a small guard misses the line a large one reaches from outside', () => {
        const out = outcomes('defender');
        expect(out.control.shove.prevented).toBeGreaterThan(0);
        expect(out.control.shove.kill).toBeGreaterThan(out.control.outside.kill);
        expect(out.control.shove.staggered).toBeGreaterThan(0);
        expect(out.control.outside.staggered).toBe(0);
        expect(out['size-1'].shove.staggered).toBe(0);
        expect(out['size1'].outside.prevented).toBeGreaterThan(0);
    });
});

describe('the hunter living against its catch share', () => {
    /** @param {number} catchShare the share */
    const netAt = (catchShare) => {
        const model = validateModel({ catchShare });
        return matrix(CONFIG, model, ['predator:living']).rows[0].detail.chase.net;
    };

    /** The catch share of no net, interpolated in the bracketing pair, or `unbracketed`. */
    /** @param {number[][]} points share and net pairs */
    const breakEven = (points) => {
        const at = points.findIndex((p, i) => i > 0 && points[i - 1][1] <= 0 && p[1] >= 0);
        if (at < 0) {
            return 'unbracketed';
        }
        const [[x0, y0], [x1, y1]] = [points[at - 1], points[at]];
        return x0 - (y0 * (x1 - x0)) / (y1 - y0);
    };

    const points = [0.25, 0.3, 0.35].map((share) => [share, netAt(share)]);

    it('rises with the share and changes sign: -47.6, -12.3 and +23.0 a chase', () => {
        expect(points.map(([, net]) => Math.round(net * 10) / 10)).toEqual([-47.6, -12.3, 23]);
    });

    it('breaks even between 0.3 and 0.35, and is unbracketed outside the sign change', () => {
        expect(breakEven(points)).toBeCloseTo(0.3174, 4);
        expect(breakEven(points.slice(0, 2))).toBe('unbracketed');
    });
});

describe('the guard posture against the reaction', () => {
    const [caller, guardBody] = ['forager', 'defender'].map((s) => roleParams(CONFIG, s));
    const side = escortGap(guardBody, caller, validateModel());
    /** @type {(posture: 'side' | 'between', reaction: number) => ReturnType<typeof playDefence>} */
    const defence = (posture, reaction) => playDefence(CONFIG, { reaction, threshold: 0.1, side, posture });

    it.each([0, 2, 5])('at %i reaction ticks the side guard loses the caller and the between guard holds it', (r) => {
        const pinned = r === 2 ? { kill: 27, intercept: 15 } : null;
        const beside = defence('side', r);
        const between = defence('between', r);
        expect(beside.outcome.killed).toBe(true);
        expect(beside.ticks.interceptTick).toBeNull();
        expect(between.outcome.killed).toBe(false);
        expect(between.ticks.interceptTick).not.toBeNull();
        expect(pinned && { kill: beside.ticks.killTick, intercept: between.ticks.interceptTick }).toEqual(pinned);
    });
});
