import { describe, expect, it } from 'vitest';
import { createConfig, configHash, fitEventCapacity, rulesHash } from '../../js/sim/config.js';
import { DEFAULTS } from '../../js/sim/config-defaults.js';

/** @param {any} value */
function isDeepFrozen(value) {
    if (value === null || typeof value !== 'object') {
        return true;
    }
    return Object.isFrozen(value) && Object.values(value).every(isDeepFrozen);
}

describe('createConfig', () => {
    it('returns the defaults when given no overrides', () => {
        expect(createConfig()).toEqual(DEFAULTS);
    });

    it('applies a top-level override', () => {
        expect(createConfig({ seed: 7 }).seed).toBe(7);
    });

    it('deep-merges a nested object key by key', () => {
        const config = createConfig({ specialisations: { scout: { visionRange: 500 } } });
        expect(config.specialisations.scout.visionRange).toBe(500);
        expect(config.specialisations.scout.moveCostMultiplier).toBe(1);
    });

    it('replaces an array whole instead of merging it', () => {
        const season = { energyDrain: 1, temperatureModifier: 0 };
        const config = createConfig({ seasons: [season, season, season, season] });
        expect(config.seasons[3]).toEqual(season);
        expect(() => createConfig({ seasons: [season] })).toThrow(/seasons/);
    });

    it('returns a deeply frozen config', () => {
        expect(isDeepFrozen(createConfig())).toBe(true);
    });

    it('does not mutate DEFAULTS or the overrides', () => {
        const overrides = { specialisations: { scout: { visionRange: 500 } } };
        createConfig(overrides);
        expect(DEFAULTS.specialisations.scout.visionRange).toBe(400);
        expect(Object.isFrozen(overrides)).toBe(false);
    });
});

describe('configHash', () => {
    it('is 16 hex characters', () => {
        expect(configHash(createConfig())).toMatch(/^[0-9a-f]{16}$/);
    });

    it('is stable across key order', () => {
        const config = createConfig();
        const reversed = Object.fromEntries(Object.entries(config).reverse());
        expect(configHash(reversed)).toBe(configHash(config));
    });

    it('differs when a value changes', () => {
        expect(configHash(createConfig({ seed: 2 }))).not.toBe(configHash(createConfig()));
    });

    it('differs when a nested value changes', () => {
        const changed = createConfig({
            seasons: DEFAULTS.seasons.map((/** @type {any} */ s, /** @type {number} */ i) =>
                i === 0 ? { ...s, energyDrain: 2 } : s,
            ),
        });
        expect(configHash(changed)).not.toBe(configHash(createConfig()));
    });
});

describe('rulesHash', () => {
    it('ignores seed, population and checking keys', () => {
        const changed = createConfig({
            seed: 9,
            maxAgents: 400,
            initialAgents: 50,
            minAgents: 5,
            checkInvariants: true,
        });
        expect(rulesHash(changed)).toBe(rulesHash(createConfig()));
    });

    it('differs when a physics key changes', () => {
        expect(rulesHash(createConfig({ maxVelocity: 9 }))).not.toBe(rulesHash(createConfig()));
    });

    it('moved with the rally credit rule, whose version is in the rules and takes only 2 (status-effects T19a)', () => {
        const { rallyCreditVersion, ...before } = createConfig();
        expect(rallyCreditVersion).toBe(2);
        expect(rulesHash(createConfig())).not.toBe(rulesHash(before));
        for (const other of [1, 3, 0]) {
            expect(() => createConfig({ rallyCreditVersion: other })).toThrow(/rallyCreditVersion/);
        }
    });
});

describe('fitEventCapacity', () => {
    it('leaves the default world alone', () => {
        const overrides = { maxAgents: 500 };
        expect(fitEventCapacity(overrides)).toBe(overrides);
    });

    it('raises the capacity a bigger cap needs, so the config validates', () => {
        expect(() => createConfig({ maxAgents: 1000 })).toThrow(/eventCapacity/);
        const fitted = fitEventCapacity({ maxAgents: 1000 });
        expect(fitted.eventCapacity).toBeGreaterThan(DEFAULTS.eventCapacity);
        expect(createConfig(fitted).maxAgents).toBe(1000);
        expect(() => createConfig({ ...fitted, eventCapacity: fitted.eventCapacity - 1 })).toThrow(/eventCapacity/);
    });

    it('keeps a capacity the caller set, even one too small', () => {
        expect(fitEventCapacity({ maxAgents: 1000, eventCapacity: 64 }).eventCapacity).toBe(64);
    });
});
