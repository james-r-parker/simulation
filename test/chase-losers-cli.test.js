import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { main, parseArgs, runChaseLosers } from '../scripts/chase-losers.mjs';

describe('chase-losers parseArgs', () => {
    it('reads the shared flags and --json', () => {
        const o = parseArgs('--seeds 1,2 --ticks 100 --burn-in 5 --json out.json'.split(' '));
        expect([o.seeds, o.ticks, o.burnIn, o.json]).toEqual([[1, 2], 100, 5, 'out.json']);
        expect(parseArgs(['--seed', '3', '--ticks', '9']).json).toBeNull();
    });
    it('needs seeds and ticks, and says its own usage', () => {
        expect(() => parseArgs(['--seeds', '1'])).toThrow(/usage: chase-losers/);
    });
});

describe('runChaseLosers', () => {
    it('runs a short world, prints the verdicts and writes the pooled tables', () => {
        const file = join(mkdtempSync(join(tmpdir(), 'chase-losers-')), 'out.json');
        const lines = /** @type {string[]} */ ([]);
        const out = runChaseLosers(['--seeds', '1', '--ticks', '30', '--burn-in', '0', '--json', file], (l) =>
            lines.push(l),
        );
        expect(out.verdicts).toHaveLength(2);
        expect(out.ledgerVerdicts).toHaveLength(3);
        expect(out.kickVerdicts).toHaveLength(3);
        expect(out.biteCostVerdicts).toHaveLength(3);
        expect(out.jawVerdicts).toHaveLength(4);
        expect(lines.filter((l) => /^A7-(inherits|recoils|pays|reach)( |:)/.test(l))).toHaveLength(4);
        expect(out.contrastVerdict).toBe('no verdict');
        expect(lines.filter((l) => /^B1-start( |:)/.test(l))).toHaveLength(1);
        expect(lines.filter((l) => /^ {2}hunter budget lives: .* every band reconciled$/.test(l))).toHaveLength(1);
        expect(lines.filter((l) => /^A6-(miss|hold|explains)( |:)/.test(l))).toHaveLength(3);
        expect(lines.filter((l) => /^\s*bite-cost split check:/.test(l))).toHaveLength(2);
        expect(lines.filter((l) => /^A5-(small|target|parent)( |:)/.test(l))).toHaveLength(3);
        expect(lines.filter((l) => /^\s*bite-kick reconstruction check:/.test(l))).toHaveLength(2);
        expect(lines.filter((l) => /^A4-(income|burn|start)( |:)/.test(l))).toHaveLength(3);
        expect(lines.some((l) => l.startsWith('pooled over 1 seeds'))).toBe(true);
        const json = JSON.parse(readFileSync(file, 'utf8'));
        expect(json.starved.chases).toHaveLength(4);
        expect(json.seeds.map((/** @type {any} */ s) => [s.seed, s.jaw.endTick])).toEqual([[1, 30]]);
        expect(json.kicks.check).toHaveProperty('matched');
        expect([json.kicks.starved.bites, json.kicks.lived.sums].map((a) => a.length)).toEqual([4, 48]);
        expect(json.biteCost.starved.sums).toHaveLength(24);
        expect(json.biteCost.lived.total).toHaveProperty('recoil');
        expect(json.kicks.starved.births).toHaveProperty('n');
        expect([json.ledger.starved.ticks, json.ledger.lived.terms].map((a) => a.length)).toEqual([4, 28]);
    });
    it('needs no --json, and main returns 1 on a bad command line', async () => {
        expect(runChaseLosers(['--seeds', '1', '--ticks', '5'], () => {}).verdicts).toHaveLength(2);
        expect(await main(['--ticks', '5'])).toBe(1);
    });
});
