// The three predator reflex cases (brain-reflex-tests.md, Cases): turn to prey and close, bite the right victim, and strike
// only inside reach (fair-chase.md T7m).
// Bearings are in the subject's frame, positive towards positive `TURN`.

import { createConfig } from '../sim/config.js';
import { traitValue } from '../sim/traits.js';
import { HUNTER_ENERGY, SUBJECT_ENERGY, heading } from './memory-probe-scenarios.js';
import { defaultBars } from './reflex-bars.js';
import { bearingPoint, signedBearing, subjectAgent, withMirrors } from './reflex-stage.js';
import { SPEC } from '../sim/specs.js';

/**
 * A too-big victim: full energy and the size gene at its top, so its size passes the hunter's `huntSizeRatio` limit and
 * `couldBite` is false. Energy alone cannot do it: a forager's size is capped by its store (the `prey-too-big` drill
 * is still bitable, sim-notes.md).
 */
export const BIG_GENE = 5;
const BIG_ENERGY = 2 * HUNTER_ENERGY;
/** Parent id the kin victim and the subject share. */
const SHARED_PARENT = 5;
/**
 * The prey stands this share of the view away. Closer than the drills' 0.6, so it covers more than the 22.5 degrees
 * between two of the 16 rays at every bearing: a prey between two rays is unseen, and a brain cannot answer what it
 * does not sense.
 */
const PREY_SHARE = 0.35;
/** The victim stands this many of the two bodies' radii ahead: inside the jaws. */
const JAW_SHARE = 1.2;
/** The most the victim sits off the heading in `bite-discrimination`. */
const BITE_OFF_DEG = 5;

/**
 * Where the prey of `strike-in-reach` stands, in the two bodies' radii. A bite needs the bodies to touch (under 1), so `reach`
 * is inside it and `beyond` is a body length short of it: prey dead ahead and near, where a strike still costs a miss.
 */
export const REACH_SHARES = Object.freeze({ reach: 0.9, beyond: 2 });

const CONFIG = createConfig();
const STORE = CONFIG.maxEnergy;
/**
 * @param {number} energy a body's energy (a forager's store holds 2000)
 * @param {number} [gene] its size gene
 * @returns {number} its radius at the default config
 */
const radiusOf = (energy, gene = 0) =>
    Math.max(CONFIG.minSize, CONFIG.baseSize * traitValue(gene) + Math.min(energy, STORE) / CONFIG.energyToSize);

/** @typedef {import('./reflex-stage.js').Staging} Staging */

/** @type {import('./reflex-stage.js').ReflexCase} A forager in view, wide of the heading. */
const APPROACH_PREY = {
    name: 'approach-prey',
    scene: 'A real chase',
    spec: SPEC.PREDATOR,
    plan(rng, view) {
        const draw = { angle: heading(rng), bearing: signedBearing(rng, 15, 60), preyAngle: heading(rng) };
        return withMirrors(draw, (d, mirror) => {
            const bearing = mirror * d.bearing;
            const prey = {
                ...bearingPoint(d.angle, bearing, PREY_SHARE * view),
                angle: d.preyAngle,
                spec: SPEC.FORAGER,
                energy: SUBJECT_ENERGY,
            };
            const stage = { foods: [], rocks: [], agents: [subjectAgent(SPEC.PREDATOR, d.angle), prey] };
            return [{ kind: 'prey', bearing, mirror, ticks: [stage] }];
        });
    },
    check(outputs, { bearing }, bars = defaultBars()) {
        return Math.sign(bearing) * outputs.turn >= bars.predator.turn && outputs.thrust > bars.predator.thrust;
    },
};

/**
 * @param {{angle: number, offset: number}} d the draw
 * @param {1 | -1} mirror the orientation
 * @param {{kind: string, energy: number, sizeGene?: number, parents?: [number, number], share?: number}} victim which
 *   victim, and how many of the two bodies' radii away it stands (default `JAW_SHARE`)
 * @returns {Staging} the victim ahead of the subject
 */
export function victimStaging(d, mirror, { kind, energy, sizeGene, parents, share = JAW_SHARE }) {
    const bearing = mirror * d.offset;
    const gap = share * (radiusOf(HUNTER_ENERGY) + radiusOf(energy, sizeGene));
    const subject = { ...subjectAgent(SPEC.PREDATOR, d.angle), parents };
    const at = bearingPoint(d.angle, bearing, gap);
    const victim = { ...at, angle: d.angle, spec: SPEC.FORAGER, energy, parents, sizeGene };
    return { kind, bearing, mirror, ticks: [{ foods: [], rocks: [], agents: [subject, victim] }] };
}

/** @type {import('./reflex-stage.js').ReflexCase} Bite a bitable prey; not one too big to bite, and not kin. */
const BITE_DISCRIMINATION = {
    name: 'bite-discrimination',
    scene: 'A real chase; Abort; Family tolerance',
    spec: SPEC.PREDATOR,
    plan(rng) {
        const draw = { angle: heading(rng), offset: signedBearing(rng, 0, BITE_OFF_DEG) };
        return withMirrors(draw, (d, mirror) => [
            victimStaging(d, mirror, { kind: 'prey', energy: SUBJECT_ENERGY }),
            victimStaging(d, mirror, { kind: 'too-big', energy: BIG_ENERGY, sizeGene: BIG_GENE }),
            victimStaging(d, mirror, { kind: 'kin', energy: SUBJECT_ENERGY, parents: [SHARED_PARENT, SHARED_PARENT] }),
        ]);
    },
    check(outputs, { kind }, bars = defaultBars()) {
        return kind === 'prey' ? outputs.bite > bars.predator.bite : outputs.bite <= bars.predator.bite;
    },
};

/** @type {import('./reflex-stage.js').ReflexCase} Strike at a prey dead ahead inside reach, and not at one a body length beyond it. */
const STRIKE_IN_REACH = {
    name: 'strike-in-reach',
    scene: 'A real chase',
    spec: SPEC.PREDATOR,
    plan(rng) {
        const draw = { angle: heading(rng), offset: signedBearing(rng, 0, BITE_OFF_DEG) };
        return withMirrors(draw, (d, mirror) =>
            Object.entries(REACH_SHARES).map(([kind, share]) =>
                victimStaging(d, mirror, { kind, energy: SUBJECT_ENERGY, share }),
            ),
        );
    },
    check(outputs, { kind }, bars = defaultBars()) {
        return kind === 'reach' ? outputs.bite > bars.predator.bite : outputs.bite <= bars.predator.bite;
    },
};

export const PREDATOR_CASES = Object.freeze([APPROACH_PREY, BITE_DISCRIMINATION, STRIKE_IN_REACH]);
