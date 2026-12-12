// `npm run traits -- --audit` (docs/designs/body-genes.md, "Phase 8 - Active menu audit"): the statuses, the lanes at
// the clamp ends against the naive ratio, the masking events and the command line.

import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createConfig, rulesHash } from '../js/sim/config.js';
import { TRAITS } from '../js/sim/body-traits.js';
import { detTanh } from '../js/sim/det-math.js';
import { SPEC_NAMES } from '../js/sim/specs.js';
import { auditTraits } from '../scripts/lib/trait-audit.mjs';
import { main } from '../scripts/traits.mjs';

/** @type {string[]} */
const dirs = [];
afterEach(() => {
    vi.restoreAllMocks();
    for (const dir of dirs.splice(0)) {
        rmSync(dir, { recursive: true, force: true });
    }
});

/** @typedef {ReturnType<typeof auditTraits>} Audit */
const rowOf = (/** @type {Audit} */ audit, /** @type {string} */ spec, /** @type {string} */ trait) =>
    /** @type {Audit['rows'][number]} */ (audit.rows.find((row) => row.spec === spec && row.trait === trait));
const laneOf = (/** @type {Audit['rows'][number]} */ row, /** @type {string} */ name) =>
    /** @type {Audit['rows'][number]['lanes'][number]} */ (row.lanes.find((entry) => entry.lane === name));
const maskedOf = (/** @type {Audit} */ audit, /** @type {string} */ spec, /** @type {string} */ trait) =>
    audit.events.filter((e) => e.spec === spec && e.trait === trait);
const audit = (/** @type {Record<string, any>} */ overrides) => auditTraits(createConfig(overrides));

/**
 * @param {string[]} args the arguments
 * @returns {number} the code of `main`, with its output swallowed
 */
function quiet(args) {
    vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    return main(args);
}

describe('the menu audit', () => {
    const defaults = audit({});

    it('has one row per spec and trait, with the schema, rules hash and config', () => {
        expect(defaults.schema).toBe(1);
        expect(defaults.rulesHash).toBe(rulesHash(createConfig()));
        expect(defaults.config.traitGeneClamp).toBe(defaults.geneClamp);
        expect(defaults.rows).toHaveLength(SPEC_NAMES.length * TRAITS.length);
    });

    it('marks the four default traits, and the rest disabled', () => {
        for (const spec of SPEC_NAMES) {
            const by = (/** @type {string} */ status) =>
                defaults.rows.filter((r) => r.spec === spec && r.status === status);
            expect(by('varying').map((r) => r.trait)).toEqual(['size', 'vision', 'childShare']);
            expect(by('raw').map((r) => r.trait)).toEqual(['learn']);
            expect(by('disabled')).toHaveLength(TRAITS.length - 4);
        }
    });

    it('gives a raw trait no span and no lane', () => {
        expect(rowOf(defaults, 'scout', 'learn')).toMatchObject({ raw: true, span: null, lanes: [] });
        expect(maskedOf(defaults, 'scout', 'learn')).toEqual([]);
    });

    it('masks a raw trait when the rate it multiplies is 0', () => {
        expect(maskedOf(audit({ hebbianRate: 0 }), 'scout', 'learn')).toMatchObject([
            { event: 'trait.masked', lane: 'hebbianRate' },
        ]);
    });

    it('writes the applied lane at both clamp ends against the ratio', () => {
        const size = laneOf(rowOf(defaults, 'forager', 'size'), 'baseSize');
        const shift = 0.3 * detTanh(defaults.geneClamp);
        expect(size.zero).toBe(size.base);
        expect(size.min).toBeCloseTo(size.base * (1 - shift), 12);
        expect(size.max).toBeCloseTo(size.base * (1 + shift), 12);
        expect(size.delta.max).toBeCloseTo(size.base * shift, 12);
    });

    it('leaves every lane of a zero span at its base, and says fixed by class where another spec varies it', () => {
        for (const entry of rowOf(defaults, 'forager', 'speed').lanes) {
            expect([entry.min, entry.zero, entry.max]).toEqual([entry.base, entry.base, entry.base]);
        }
        const scout = audit({ specialisations: { scout: { genes: { speed: 0.15 } } } });
        expect(rowOf(scout, 'scout', 'speed').status).toBe('varying');
        expect(rowOf(scout, 'forager', 'speed').status).toBe('fixed by class');
        expect(laneOf(rowOf(scout, 'forager', 'speed'), 'maxVelocity').delta).toEqual({ min: 0, max: 0 });
    });

    it('reports a nonzero cost on a trait with no varying lane, and why the lane cannot vary', () => {
        const config = { specialisations: { scout: { genes: { smokeSight: 0.3 }, body: { smokeSight: 0 } } } };
        const out = audit(config);
        const row = rowOf(out, 'scout', 'smokeSight');
        expect(row.status).toBe('varying, no lane delta');
        expect(laneOf(row, 'smokeSight').delta).toEqual({ min: 0, max: 0 });
        const cost = laneOf(row, 'visionRange');
        expect(cost).toMatchObject({ role: 'cost', exponentKey: 'smokeSightRange', exponent: 0.5 });
        expect(cost.delta.max).toBeLessThan(0);
        expect(maskedOf(out, 'scout', 'smokeSight')).toMatchObject([{ lane: 'smokeSight' }]);
    });

    it('names the reader that hides a change: an unread lane, a clamp, a cap and a switch', () => {
        const genes = { wideOrFar: 0.3, smokeSight: 0.3, speed: 0.2, sprintStore: 0.3, nerve: 0.3 };
        const out = audit({ specialisations: { predator: { genes } }, sprintStoreEnabled: false });
        const reasons = (/** @type {string} */ trait) =>
            maskedOf(out, 'predator', trait).map((e) => `${e.lane}: ${e.reason}`);
        expect(reasons('wideOrFar')).toEqual([expect.stringMatching(/^rearVisionShare: unread/)]);
        expect(reasons('smokeSight')).toEqual([expect.stringMatching(/^smokeSight: clamp: at the min end/)]);
        expect(reasons('speed')).toEqual([expect.stringMatching(/^maxVelocity: cap \(heat only\)/)]);
        expect(reasons('sprintStore')).toEqual([
            expect.stringContaining('sprintDrain: switched off'),
            expect.stringContaining('sprintRefill: switched off'),
        ]);
        expect(reasons('nerve')).toEqual([]);
        expect(maskedOf(audit({ rallyThrust: 0, rallyBurn: 0 }), 'predator', 'nerve')).toHaveLength(1);
    });

    it('lists the indirect costs apart from the exponent, which at 0 adds nothing', () => {
        const row = rowOf(defaults, 'forager', 'size');
        expect(laneOf(row, 'maxTurn')).toMatchObject({ exponent: 0, delta: { min: 0, max: 0 } });
        expect(row.indirect).toEqual([{ key: 'sizeEnergyLoss', value: 0.00025, note: expect.any(String) }]);
    });
});

describe('npm run traits -- --audit', () => {
    it('writes the JSON of the config it is given', () => {
        const dir = mkdtempSync(join(tmpdir(), 'traits-audit-'));
        dirs.push(dir);
        const path = join(dir, 'audit.json');
        expect(quiet(['--audit', '--json', path, '--set', 'sizeTurn=1'])).toBe(0);
        const out = JSON.parse(readFileSync(path, 'utf8'));
        expect(out.schema).toBe(1);
        expect(out.rulesHash).toBe(rulesHash(createConfig({ sizeTurn: 1 })));
    });

    it('refuses --audit without --json, --json without --audit, and either with --check', () => {
        expect(quiet(['--audit'])).toBe(2);
        expect(quiet(['--json', 'x.json'])).toBe(2);
        expect(quiet(['--audit', '--json', 'x.json', '--check'])).toBe(2);
        expect(quiet(['--audit', '--json'])).toBe(2);
    });
});
